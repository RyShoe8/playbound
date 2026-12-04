import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, type S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { s3ArchiveClient, s3ArchiveConfig } from "../mirrors/s3Archive";
import * as legacy from "./r2";

export { saveKey } from "./r2";
type Scope = { userId: string; gameSlug: string; editionSlug: string };
export type Store = { client: S3Client; bucket: string };
export function saveStorageConfigured() { return Boolean(s3ArchiveConfig()); }
export function saveStore(): Store {
  const config = s3ArchiveConfig();
  if (!config || config.endpoint !== "https://s3.rogly.net" || config.bucket !== "playbound") throw Error("Rogly save storage is not configured");
  const client = s3ArchiveClient(config);
  // Older S3-compatible gateways do not support the SDK's optional GET
  // checksum-mode parameter. Save migration verifies content with SHA-256.
  client.config.responseChecksumValidation = async () => "WHEN_REQUIRED";
  return { client, bucket: config.bucket };
}
export function legacyStore(): Store | null {
  return legacy.r2Configured() ? { client: legacy.legacySaveClient(), bucket: legacy.legacySaveBucket() } : null;
}
export const READY_KEY = "cloud-save-control/rogly-ready.json";
export async function roglyReady() {
  const store = saveStore();
  try {
    const page = await store.client.send(new ListObjectsV2Command({ Bucket: store.bucket, Prefix: READY_KEY, MaxKeys: 1 }));
    return page.Contents?.some(o => o.Key === READY_KEY) ?? false;
  } finally { store.client.destroy(); }
}
export function assertSaveKey(key: string) {
  if (!/^saves\/[a-z0-9_.-]+\/[a-z0-9_.-]+\/[a-z0-9_.-]+\/[a-z0-9_.-]+\.zip$/i.test(key) || key.split("/").some(s => s === "." || s === "..")) throw Error("Invalid save key");
}
export async function headSave(store: Store, key: string) {
  assertSaveKey(key);
  try { return await store.client.send(new HeadObjectCommand({ Bucket: store.bucket, Key: key })); }
  catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 404) return null;
    // The Rogly gateway rejects some header-authenticated object HEADs even
    // though signed object transfers work. Read only one byte using the same
    // private signed GET path used by launchers. Never interpret 403 as absent.
    if (status === 403) {
      const url = await getSignedUrl(store.client, new GetObjectCommand({ Bucket: store.bucket, Key: key }), { expiresIn: 60 });
      const response = await fetch(url, { headers: { Range: "bytes=0-0" }, signal: AbortSignal.timeout(15000) });
      if (response.status === 404) return null;
      if (!response.ok) {
        const code = (await response.text()).match(/<Code>([A-Za-z0-9_]{1,80})<\/Code>/)?.[1] || "StorageReadDenied";
        throw Object.assign(Error("Save metadata read failed"), { name: code, $metadata: { httpStatusCode: response.status } });
      }
      await response.body?.cancel();
      const range = response.headers.get("content-range");
      const size = response.status === 206 ? Number(range?.match(/\/(\d+)$/)?.[1]) : Number(response.headers.get("content-length"));
      const modified = response.headers.get("last-modified");
      const Metadata: Record<string, string> = {};
      response.headers.forEach((value, name) => { if (name.startsWith("x-amz-meta-")) Metadata[name.slice(11)] = value; });
      if (!Number.isFinite(size) || size <= 0 || !modified || !Number.isFinite(Date.parse(modified))) throw Error("Invalid save metadata response");
      return { ContentLength: size, ETag: response.headers.get("etag") ?? undefined, LastModified: new Date(modified), Metadata };
    }
    throw error;
  }
}
async function objects(store: Store, prefix: string) {
  const result = [];
  let token: string | undefined;
  do {
    const page = await store.client.send(new ListObjectsV2Command({ Bucket: store.bucket, Prefix: prefix, ContinuationToken: token }));
    result.push(...(page.Contents ?? []).filter(o => o.Key?.endsWith(".zip")));
    token = page.NextContinuationToken;
  } while (token);
  return result;
}
export async function listRemoteSnapshots(scope: Scope): Promise<legacy.RemoteSnapshot[]> {
  if (!(await roglyReady())) return legacy.listRemoteSnapshots(scope);
  const store = saveStore();
  try {
    const prefix = legacy.saveKey({ ...scope, snapshotId: "placeholder" }).replace(/placeholder\.zip$/, "");
    const listed = await objects(store, prefix);
    // Before migration, players retain access to R2. Once this game has Rogly
    // backups, never resurrect old R2 copies after retention prunes Rogly.
    const snapshots = await Promise.all(listed.map(async o => {
      const head = await headSave(store, o.Key!);
      if (!head || head.Metadata?.["migration-pending"] === "true") return null;
      return { key: o.Key!, snapshotId: o.Key!.slice(prefix.length, -4), bytes: Number(o.Size ?? 0),
        uploadedAt: head.Metadata?.["original-uploaded-at"] || (o.LastModified ?? new Date()).toISOString() };
    }));
    const readable = snapshots.filter((s): s is legacy.RemoteSnapshot => s !== null);
    if (!readable.length && legacy.r2Configured()) return legacy.listRemoteSnapshots(scope);
    return readable.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  } finally { store.client.destroy(); }
}
export async function usedBytesForUser(userId: string): Promise<number> {
  if (!(await roglyReady())) return legacy.usedBytesForUser(userId);
  const store = saveStore();
  try {
    const prefix = `saves/${userId.replace(/[^a-z0-9_.-]/gi, "_")}/`;
    return (await objects(store, prefix)).reduce((n, o) => n + Number(o.Size ?? 0), 0);
  } finally { store.client.destroy(); }
}
export async function presignUpload(key: string, contentLength: number) {
  assertSaveKey(key);
  if (!(await roglyReady())) return legacy.presignUpload(key, contentLength);
  return presignRoglyUpload(key, contentLength);
}
export async function presignRoglyUpload(key: string, contentLength: number) {
  assertSaveKey(key);
  const store = saveStore();
  try { return await getSignedUrl(store.client, new PutObjectCommand({ Bucket: store.bucket, Key: key, ContentType: "application/zip", ContentLength: contentLength, ACL: "private" }), { expiresIn: 900, signableHeaders: new Set(["content-length", "content-type"]) }); }
  finally { store.client.destroy(); }
}
export async function presignDownload(key: string) {
  assertSaveKey(key);
  if (!(await roglyReady())) return legacy.presignDownload(key);
  return presignRoglyDownload(key);
}
export async function presignRoglyDownload(key: string) {
  const store = saveStore();
  try {
    const head = await headSave(store, key);
    if (head && head.Metadata?.["migration-pending"] !== "true") return await getSignedUrl(store.client, new GetObjectCommand({ Bucket: store.bucket, Key: key }), { expiresIn: 900 });
    if (legacy.r2Configured()) return legacy.presignDownload(key);
    throw Error("Snapshot not found");
  } finally { store.client.destroy(); }
}
export async function statSnapshot(key: string): Promise<{ bytes: number } | null> {
  if (!(await roglyReady())) {
    const old = legacyStore();
    const head = old ? await headSave(old, key) : null;
    return head ? { bytes: Number(head.ContentLength ?? 0) } : null;
  }
  const store = saveStore();
  try {
    const head = await headSave(store, key);
    if (head && head.Metadata?.["migration-pending"] !== "true") return { bytes: Number(head.ContentLength ?? 0) };
    const old = legacyStore();
    const oldHead = old ? await headSave(old, key) : null;
    return oldHead ? { bytes: Number(oldHead.ContentLength ?? 0) } : null;
  } finally { store.client.destroy(); }
}
export async function deleteSnapshot(key: string) {
  assertSaveKey(key);
  if (!(await roglyReady())) return legacy.deleteSnapshot(key);
  return deleteRoglySnapshot(key);
}
export async function deleteRoglySnapshot(key: string) {
  assertSaveKey(key);
  const store = saveStore();
  try { await store.client.send(new DeleteObjectCommand({ Bucket: store.bucket, Key: key })); }
  finally { store.client.destroy(); }
}
