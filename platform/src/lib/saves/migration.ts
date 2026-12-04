import { createHash, randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { CopyObjectCommand, GetObjectCommand, HeadBucketCommand, ListObjectsV2Command, PutObjectCommand } from "@aws-sdk/client-s3";
import { assertSaveKey, headSave, legacyStore, saveStore, roglyReady, READY_KEY, type Store } from "./storage";

async function hashObject(store: Store, key: string) {
  const object = await store.client.send(new GetObjectCommand({ Bucket: store.bucket, Key: key }));
  if (!object.Body) throw Error("Missing object body");
  const hash = createHash("sha256");
  let bytes = 0;
  for await (const chunk of object.Body as AsyncIterable<Uint8Array>) { hash.update(chunk); bytes += chunk.length; }
  return { hash: hash.digest("hex"), bytes };
}

/** Copies one immutable snapshot. Never deletes the source or replaces a target. */
export async function migrateSave(source: Store, target: Store, key: string) {
  assertSaveKey(key);
  const before = await headSave(source, key);
  if (!before || !before.ETag || !before.LastModified) throw Error("Source snapshot metadata unavailable");
  const existing = await headSave(target, key);
  const publish = async () => {
    const checked = await headSave(target, key);
    if (!checked?.ETag) throw Error("Destination metadata unavailable");
    await target.client.send(new CopyObjectCommand({ Bucket: target.bucket, Key: key, CopySource: `${target.bucket}/${key}`, CopySourceIfMatch: checked.ETag, MetadataDirective: "REPLACE", Metadata: { "original-uploaded-at": before.LastModified!.toISOString() }, ContentType: "application/zip", ACL: "private" }));
  };
  if (existing) {
    const [a, b] = await Promise.all([hashObject(source, key), hashObject(target, key)]);
    if (a.bytes !== b.bytes || a.hash !== b.hash) throw Error("Existing destination differs; left untouched");
    if (existing.Metadata?.["migration-pending"] === "true") await publish();
    return { copied: false, bytes: a.bytes };
  }
  const object = await source.client.send(new GetObjectCommand({ Bucket: source.bucket, Key: key, IfMatch: before.ETag }));
  if (!object.Body) throw Error("Missing source body");
  const hash = createHash("sha256");
  let bytes = 0;
  const body = Readable.from((async function* () {
    for await (const chunk of object.Body as AsyncIterable<Uint8Array>) { hash.update(chunk); bytes += chunk.length; yield chunk; }
  })());
  await target.client.send(new PutObjectCommand({ Bucket: target.bucket, Key: key, Body: body,
    ContentLength: before.ContentLength, ContentType: "application/zip", ACL: "private", IfNoneMatch: "*",
    Metadata: { "original-uploaded-at": before.LastModified.toISOString(), "migration-pending": "true" } }));
  const expected = hash.digest("hex");
  const actual = await hashObject(target, key);
  if (bytes !== before.ContentLength || actual.bytes !== bytes || actual.hash !== expected) throw Error("Destination verification failed; R2 source retained");
  await publish();
  return { copied: true, bytes };
}

export async function storageStatus() {
  const target = saveStore(), source = legacyStore();
  try {
    await target.client.send(new HeadBucketCommand({ Bucket: target.bucket }));
    const count = async (store: Store) => {
      let token: string | undefined, objects = 0, bytes = 0;
      do {
        const page = await store.client.send(new ListObjectsV2Command({ Bucket: store.bucket, Prefix: "saves/", ContinuationToken: token }));
        for (const o of page.Contents ?? []) if (o.Key?.endsWith(".zip")) { objects++; bytes += Number(o.Size ?? 0); }
        token = page.NextContinuationToken;
      } while (token);
      return { objects, bytes };
    };
    return { destination: "Rogly S3", activeBackend: await roglyReady() ? "Rogly S3" : "Unavailable (awaiting successful private probe)", bucket: target.bucket, prefix: "saves/", target: await count(target), source: source ? await count(source) : null };
  } finally { target.client.destroy(); }
}

export async function migratePage(cursor?: string) {
  const target = saveStore(), source = legacyStore();
  try {
    if (!source) return { copied: 0, verified: 0, bytes: 0, cursor: null, complete: true };
    const page = await source.client.send(new ListObjectsV2Command({ Bucket: source.bucket, Prefix: "saves/", MaxKeys: 1, ContinuationToken: cursor }));
    let copied = 0, verified = 0, bytes = 0;
    for (const o of page.Contents ?? []) {
      if (!o.Key?.endsWith(".zip")) continue;
      const result = await migrateSave(source, target, o.Key);
      copied += Number(result.copied); verified++; bytes += result.bytes;
    }
    return { copied, verified, bytes, cursor: page.NextContinuationToken ?? null, complete: !page.IsTruncated };
  } finally { target.client.destroy(); }
}

/** Verify private access and the exact signed upload path used by launchers. */
export async function probeSaveStorage() {
  const { presignRoglyUpload: presignUpload, presignRoglyDownload: presignDownload, deleteRoglySnapshot: deleteSnapshot } = await import("./storage");
  const key = `saves/storage-probe/check/default/${randomUUID()}.zip`;
  const body = Buffer.from("PlayBound cloud-save storage probe");
  let stage = "sign-upload", uploaded = false;
  try {
    const uploadUrl = await presignUpload(key, body.length);
    stage = "upload";
    const upload = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": "application/zip", "Content-Length": String(body.length) }, body });
    if (!upload.ok) throw Object.assign(Error("Signed upload failed"), { status: upload.status });
    uploaded = true;
    stage = "sign-download";
    const downloadUrl = await presignDownload(key);
    stage = "download";
    const download = await fetch(downloadUrl);
    if (!download.ok || !Buffer.from(await download.arrayBuffer()).equals(body)) throw Error("Signed download verification failed");
    stage = "privacy";
    const unsigned = await fetch(`https://s3.rogly.net/playbound/${key}`);
    if (unsigned.status !== 403 && unsigned.status !== 404) throw Error("Storage privacy check failed");
    stage = "cleanup";
    await deleteSnapshot(key);
    uploaded = false;
    stage = "activate";
    const store = saveStore();
    try {
      await store.client.send(new PutObjectCommand({ Bucket: store.bucket, Key: READY_KEY, Body: JSON.stringify({ verifiedAt: new Date().toISOString() }), ContentType: "application/json", ACL: "private" }));
    } finally { store.client.destroy(); }
    return { upload: true, download: true, private: true };
  } catch (error) {
    const err = error as { name?: string; status?: number; $metadata?: { httpStatusCode?: number } };
    throw Object.assign(Error("Storage probe failed"), { name: err.name, stage, status: err.status ?? err.$metadata?.httpStatusCode });
  } finally {
    if (uploaded) await deleteSnapshot(key).catch(() => {});
  }
}
