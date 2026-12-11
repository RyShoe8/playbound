import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { transferUrlToS3 } from "./s3ArchiveTransfer.js";

function fixture(source = Buffer.from("game bytes")) {
  const calls = [];
  let exists = false;
  let uploaded = null;
  const request = async (url, options) => {
    if (url === "https://signed.example/part") {
      uploaded = Buffer.from(options.body);
      return new Response(null, { status: 200, headers: { etag: '"d41d8cd98f00b204e9800998ecf8427e"' } });
    }
    const input = JSON.parse(options.body);
    calls.push(input.action);
    if (input.action === "get") return Response.json(exists
      ? { exists: true, sizeBytes: uploaded.length, url: "https://signed.example/get" }
      : { exists: false });
    if (input.action === "start") return Response.json({ uploadId: "2~test" });
    if (input.action === "part") return Response.json({ url: "https://signed.example/part" });
    if (input.action === "complete") { exists = true; return Response.json({ complete: true }); }
    if (input.action === "mark") return Response.json({ verified: true, artifactMarked: true });
    if (input.action === "abort") return Response.json({ aborted: true });
    throw new Error(`Unexpected ${input.action}`);
  };
  const getStream = async (url) => ({ statusCode: 200, stream: Readable.from([url.includes("signed.example") ? uploaded : source]) });
  return { calls, request, getStream, source, get uploaded() { return uploaded; } };
}

test("direct S3 archive verifies source and complete destination before marking", async () => {
  const f = fixture();
  const sha256 = createHash("sha256").update(f.source).digest("hex");
  const result = await transferUrlToS3({
    key: "games/example/file.zip", url: "https://mirror.playbound.club/games/example/file.zip",
    sizeBytes: f.source.length, sha256, secret: "test", site: "https://playbound.club",
    request: f.request, getStream: f.getStream,
  });
  assert.equal(result.sha256, sha256);
  assert.deepEqual(f.uploaded, f.source);
  assert.deepEqual(f.calls, ["get", "start", "part", "complete", "get", "mark"]);
});

test("bad source checksum aborts multipart upload before completion", async () => {
  const f = fixture();
  await assert.rejects(transferUrlToS3({
    key: "games/example/file.zip", url: "https://mirror.playbound.club/games/example/file.zip",
    sizeBytes: f.source.length, sha256: "0".repeat(64), secret: "test", site: "https://playbound.club",
    request: f.request, getStream: f.getStream,
  }), /SHA-256 mismatch/);
  assert.deepEqual(f.calls, ["get", "start", "abort"]);
});

test("a retry verifies matching existing bytes and never overwrites them", async () => {
  const f = fixture();
  const input = {
    key: "games/example/file.zip", url: "https://mirror.playbound.club/games/example/file.zip",
    sizeBytes: f.source.length, secret: "test", site: "https://playbound.club",
    request: f.request, getStream: f.getStream,
  };
  await transferUrlToS3(input);
  f.calls.length = 0;
  const retried = await transferUrlToS3(input);
  assert.equal(retried.sha256, createHash("sha256").update(f.source).digest("hex"));
  assert.deepEqual(f.calls, ["get", "mark"]);
});

function rangedFixture(source, { failRanges = 0, failPuts = 0 } = {}) {
  const calls = [];
  const parts = new Map();
  let exists = false;
  let rangeFailures = failRanges;
  let putFailures = failPuts;
  const assembled = () => Buffer.concat([...parts.keys()].sort((a, b) => a - b).map((n) => parts.get(n)));
  const request = async (url, options) => {
    if (url.startsWith("https://signed.example/part/")) {
      if (putFailures > 0) { putFailures -= 1; return new Response(null, { status: 503 }); }
      parts.set(Number(url.split("/").pop()), Buffer.from(options.body));
      return new Response(null, { status: 200, headers: { etag: '"d41d8cd98f00b204e9800998ecf8427e"' } });
    }
    const input = JSON.parse(options.body);
    calls.push(input.action);
    if (input.action === "get") return Response.json(exists
      ? { exists: true, sizeBytes: assembled().length, url: "https://signed.example/get" }
      : { exists: false });
    if (input.action === "start") return Response.json({ uploadId: "2~test" });
    if (input.action === "part") return Response.json({ url: `https://signed.example/part/${input.partNumber}` });
    if (input.action === "complete") { exists = true; return Response.json({ complete: true }); }
    if (input.action === "mark") return Response.json({ verified: true, artifactMarked: true });
    if (input.action === "abort") return Response.json({ aborted: true });
    throw new Error(`Unexpected ${input.action}`);
  };
  const getStream = async (url, options = {}) => {
    if (url.includes("signed.example")) return { statusCode: 200, headers: {}, stream: Readable.from([assembled()]) };
    const range = options.headers?.Range?.match(/^bytes=(\d+)-(\d+)$/);
    if (!range) return { statusCode: 200, headers: {}, stream: Readable.from([source]) };
    const start = Number(range[1]);
    const end = Number(range[2]);
    if (start > 0 && rangeFailures > 0) {
      rangeFailures -= 1;
      // A connection dropped mid-range delivers only part of the bytes.
      return { statusCode: 206, headers: { "content-range": `bytes ${start}-${end}/${source.length}` },
        stream: Readable.from([source.subarray(start, start + 1)]) };
    }
    return { statusCode: 206, headers: { "content-range": `bytes ${start}-${end}/${source.length}` },
      stream: Readable.from([source.subarray(start, end + 1)]) };
  };
  return { calls, request, getStream, assembled };
}

test("large sources are copied one byte range per part and retry dropped ranges and parts", async () => {
  const source = Buffer.from("0123456789abcdefghijklmnopqrstuvwxyz");
  const f = rangedFixture(source, { failRanges: 2, failPuts: 1 });
  const progress = [];
  const result = await transferUrlToS3({
    key: "games/example/file.zip", url: "https://mirror.playbound.club/games/example/file.zip",
    sizeBytes: source.length, sha256: createHash("sha256").update(source).digest("hex"),
    secret: "test", site: "https://playbound.club", request: f.request, getStream: f.getStream,
    partBytes: 10, delay: async () => {}, onProgress: (bytes) => progress.push(bytes),
  });
  assert.deepEqual(f.assembled(), source);
  assert.equal(result.sha256, createHash("sha256").update(source).digest("hex"));
  assert.deepEqual(progress, [10, 20, 30, 36]);
  assert.equal(f.calls.filter((c) => c === "complete").length, 1);
  assert.ok(!f.calls.includes("abort"));
});

test("a source that ignores Range falls back to one streamed download", async () => {
  const source = Buffer.from("0123456789abcdefghijklmnopqrstuvwxyz");
  const f = rangedFixture(source);
  const plain = async (url, options = {}) => url.includes("signed.example")
    ? f.getStream(url, options)
    : { statusCode: 200, headers: {}, stream: Readable.from([source]) };
  await transferUrlToS3({
    key: "games/example/file.zip", url: "https://mirror.playbound.club/games/example/file.zip",
    sizeBytes: source.length, secret: "test", site: "https://playbound.club",
    request: f.request, getStream: plain, partBytes: 10, delay: async () => {},
  });
  assert.deepEqual(f.assembled(), source);
});

test("a source that keeps failing a range aborts the multipart upload", async () => {
  const source = Buffer.from("0123456789abcdefghijklmnopqrstuvwxyz");
  const f = rangedFixture(source, { failRanges: 99 });
  await assert.rejects(transferUrlToS3({
    key: "games/example/file.zip", url: "https://mirror.playbound.club/games/example/file.zip",
    sizeBytes: source.length, secret: "test", site: "https://playbound.club",
    request: f.request, getStream: f.getStream, partBytes: 10, delay: async () => {},
  }), /bytes 10-19 failed after 5 attempts/);
  assert.equal(f.calls.at(-1), "abort");
});
