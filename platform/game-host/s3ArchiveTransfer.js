import { createHash } from "node:crypto";
import { httpsGetStream } from "./downloadStream.js";

const PART_BYTES = 64 * 1024 * 1024;
const PART_ATTEMPTS = 5;
const PART_UPLOAD_TIMEOUT_MS = 10 * 60 * 1000;
/*
 * In whole-file streaming mode the source socket is paused while a 64 MB part
 * uploads to Ceph. With the default 60s stall guard, any part upload slower
 * than ~1 MB/s killed the source download and the job failed. The guard has
 * to outlast the longest part upload (all retries included) in that mode.
 */
const STREAM_STALL_TIMEOUT_MS = PART_ATTEMPTS * PART_UPLOAD_TIMEOUT_MS + 60_000;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function withRetries(label, fn, { attempts = PART_ATTEMPTS, delay = wait, baseDelayMs = 2_000 } = {}) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fn(attempt);
    } catch (error) {
      lastError = error;
      if (error?.permanent || attempt === attempts) break;
      await delay(baseDelayMs * attempt);
    }
  }
  const detail = lastError instanceof Error ? lastError.message : String(lastError || "unknown error");
  throw new Error(`${label} failed after ${attempts} attempts: ${detail}`);
}

function permanent(message) {
  const error = new Error(message);
  error.permanent = true;
  return error;
}

async function readAll(stream, limit) {
  const chunks = [];
  let length = 0;
  for await (const chunk of stream) {
    length += chunk.length;
    if (length > limit) {
      stream.destroy?.();
      throw new Error("Archive source returned more bytes than requested");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}

/**
 * Large public sources (multi-GB zips) are pulled one 64 MB byte range at a
 * time when the server honours Range requests. Each range is fully read
 * before its upload starts, so nothing idles on an open socket, and a dropped
 * connection only costs that one part instead of the whole transfer.
 */
async function probeRangeSupport(getStream, url, sizeBytes) {
  try {
    const { statusCode, headers, stream } = await getStream(url, { headers: { Range: "bytes=0-0" } });
    stream.resume?.();
    stream.destroy?.();
    if (statusCode !== 206) return false;
    const match = String(headers?.["content-range"] || "").match(/^bytes\s+0-0\/(\d+)$/i);
    return Boolean(match) && Number(match[1]) === sizeBytes;
  } catch {
    return false;
  }
}

/** Stream an approved HTTPS source through bounded multipart buffers to S3. */
export async function transferUrlToS3({
  key, url, sizeBytes, sha256, secret, site, onProgress, request = fetch, getStream = httpsGetStream,
  partBytes = PART_BYTES, delay = wait,
}) {
  if (!/^https:\/\//i.test(url) || !secret || !site || !Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) {
    throw new Error("Invalid S3 archive transfer request");
  }
  const control = async (action, fields = {}) => {
    const response = await request(`${site.replace(/\/+$/, "")}/api/internal/archive-transfer`, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
      body: JSON.stringify({ key, action, ...fields }),
      signal: AbortSignal.timeout(30_000),
    });
    const value = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`S3 transfer ${action} failed: HTTP ${response.status} ${value.error || ""}`);
    return value;
  };
  const hashUrl = async (target) => {
    const { statusCode, stream } = await getStream(target);
    if (statusCode !== 200) { stream.resume(); throw new Error(`Archive verification returned HTTP ${statusCode}`); }
    const hash = createHash("sha256");
    let count = 0;
    for await (const chunk of stream) { hash.update(chunk); count += chunk.length; }
    if (count !== sizeBytes) throw new Error("Archive verification size mismatch");
    return hash.digest("hex");
  };
  const existing = await control("get");
  if (existing.exists) {
    if (existing.sizeBytes !== sizeBytes) throw new Error("Existing S3 object has a different size; refusing overwrite");
    const sourceHash = await hashUrl(url);
    if (sha256 && sourceHash.toLowerCase() !== sha256.toLowerCase()) throw new Error("Archive source SHA-256 mismatch");
    if (await hashUrl(existing.url) !== sourceHash) throw new Error("Existing S3 object differs from source; refusing overwrite");
    const marked = await control("mark", { sha256: sourceHash, sizeBytes });
    return { sizeBytes, sha256: sourceHash, artifactMarked: Boolean(marked.artifactMarked) };
  }
  const ranged = sizeBytes > partBytes && await probeRangeSupport(getStream, url, sizeBytes);
  const started = await control("start");
  const uploadId = started.uploadId;
  if (!uploadId) throw new Error("Ceph did not return a multipart upload ID");
  let complete = false;
  try {
    const hash = createHash("sha256");
    const parts = [];
    let uploaded = 0;
    const uploadPart = async (body) => {
      const partNumber = parts.length + 1;
      const etag = await withRetries(`S3 part ${partNumber} upload`, async () => {
        // A fresh signed URL each attempt; the previous one may have expired.
        const signed = await control("part", { uploadId, partNumber });
        const response = await request(signed.url, {
          method: "PUT", body, headers: { "content-length": String(body.length) },
          signal: AbortSignal.timeout(PART_UPLOAD_TIMEOUT_MS),
        });
        const value = response.headers.get("etag");
        if (!response.ok || !value) throw new Error(`HTTP ${response.status}`);
        return value;
      }, { delay });
      parts.push({ partNumber, etag });
      uploaded += body.length;
      onProgress?.(uploaded, sizeBytes);
    };

    if (ranged) {
      for (let offset = 0; offset < sizeBytes; offset += partBytes) {
        const end = Math.min(sizeBytes, offset + partBytes) - 1;
        const expected = end - offset + 1;
        const body = await withRetries(`Archive source bytes ${offset}-${end}`, async () => {
          const { statusCode, headers, stream } = await getStream(url, { headers: { Range: `bytes=${offset}-${end}` } });
          if (statusCode !== 206) {
            stream.resume?.();
            const error = new Error(`source returned HTTP ${statusCode} for a byte range`);
            if (statusCode >= 400 && statusCode < 500 && statusCode !== 408 && statusCode !== 429) error.permanent = true;
            throw error;
          }
          const range = String(headers?.["content-range"] || "").match(/^bytes\s+(\d+)-(\d+)\/(\d+)$/i);
          if (!range || Number(range[1]) !== offset || Number(range[2]) !== end || Number(range[3]) !== sizeBytes) {
            stream.resume?.();
            throw permanent("Archive source changed or returned the wrong byte range");
          }
          const buffer = await readAll(stream, expected);
          if (buffer.length !== expected) throw new Error(`short byte range (${buffer.length} of ${expected})`);
          return buffer;
        }, { delay });
        hash.update(body);
        await uploadPart(body);
      }
    } else {
      const { statusCode, stream } = await getStream(url, { stallTimeoutMs: STREAM_STALL_TIMEOUT_MS });
      if (statusCode !== 200) {
        stream.resume();
        throw new Error(`Archive source returned HTTP ${statusCode}`);
      }
      let pending = [];
      let pendingBytes = 0;
      let received = 0;
      const flush = async () => {
        if (!pendingBytes) return;
        const body = Buffer.concat(pending, pendingBytes);
        pending = [];
        pendingBytes = 0;
        await uploadPart(body);
      };
      for await (const chunk of stream) {
        received += chunk.length;
        if (received > sizeBytes) throw new Error("Archive source exceeds expected byte length");
        hash.update(chunk);
        let offset = 0;
        while (offset < chunk.length) {
          const take = Math.min(partBytes - pendingBytes, chunk.length - offset);
          pending.push(chunk.subarray(offset, offset + take));
          pendingBytes += take;
          offset += take;
          if (pendingBytes === partBytes) await flush();
        }
      }
      if (received !== sizeBytes) throw new Error(`Archive size mismatch: expected ${sizeBytes}, received ${received}`);
      // Check before sending the final part so a bad source uploads nothing more.
      const streamedHash = hash.copy().digest("hex");
      if (sha256 && streamedHash.toLowerCase() !== sha256.toLowerCase()) throw new Error("Archive source SHA-256 mismatch");
      await flush();
    }
    const sourceHash = hash.digest("hex");
    if (sha256 && sourceHash.toLowerCase() !== sha256.toLowerCase()) throw new Error("Archive source SHA-256 mismatch");
    await control("complete", { uploadId, parts });
    complete = true;
    const destination = await control("get");
    if (!destination.exists || destination.sizeBytes !== sizeBytes) throw new Error("S3 object is missing or has the wrong size");
    const { statusCode: verifyStatus, stream: verifyStream } = await getStream(destination.url, { stallTimeoutMs: 120_000 });
    if (verifyStatus !== 200) {
      verifyStream.resume();
      throw new Error(`S3 verification GET returned HTTP ${verifyStatus}`);
    }
    const verifyHash = createHash("sha256");
    let verifiedBytes = 0;
    for await (const chunk of verifyStream) { verifyHash.update(chunk); verifiedBytes += chunk.length; }
    if (verifiedBytes !== sizeBytes || verifyHash.digest("hex") !== sourceHash) throw new Error("S3 copy failed full byte verification");
    const marked = await control("mark", { sha256: sourceHash, sizeBytes });
    return { sizeBytes, sha256: sourceHash, artifactMarked: Boolean(marked.artifactMarked) };
  } finally {
    if (!complete) await control("abort", { uploadId }).catch(() => {});
  }
}
