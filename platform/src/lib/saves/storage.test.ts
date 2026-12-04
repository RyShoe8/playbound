import { afterEach, expect, it, vi } from "vitest";
import { Readable } from "node:stream";
import { S3Client } from "@aws-sdk/client-s3";
import { migrateSave } from "./migration";
import { headSave, presignUpload, presignRoglyUpload, presignDownload, listRemoteSnapshots, assertSaveKey, saveStore, type Store } from "./storage";
import * as legacy from "./r2";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const key = "saves/user/game/default/snapshot.zip";
function configure() {
  for (const [k, v] of Object.entries({ S3_ARCHIVE_ENDPOINT: "https://s3.rogly.net", S3_ARCHIVE_BUCKET: "playbound", S3_ARCHIVE_REGION: "us-east-1", S3_ARCHIVE_ACCESS_KEY_ID: "test-id", S3_ARCHIVE_SECRET_ACCESS_KEY: "test-secret" })) vi.stubEnv(k, v);
}
it("signs new saves for private, path-style Rogly uploads", async () => {
  configure();
  const url = new URL(await presignRoglyUpload(key, 12));
  expect(url.origin).toBe("https://s3.rogly.net");
  expect(url.pathname).toBe(`/playbound/${key}`);
  expect(url.searchParams.get("X-Amz-SignedHeaders")).toContain("content-length");
  expect(url.searchParams.get("X-Amz-Expires")).toBe("900");
  expect(url.searchParams.get("x-amz-acl")).toBe("private");
});
it("hides pending migration copies without reading old R2 saves", async () => {
  configure();
  vi.spyOn(legacy, "r2Configured").mockReturnValue(true);
  const old = [{ key, snapshotId: "snapshot", bytes: 8, uploadedAt: "2026-01-01T00:00:00.000Z" }];
  vi.spyOn(legacy, "listRemoteSnapshots").mockResolvedValue(old);
  vi.spyOn(legacy, "presignDownload").mockResolvedValue("https://legacy.example/signed");
  vi.spyOn(S3Client.prototype, "send").mockImplementation(async (command: unknown) => {
    const name = (command as { constructor: { name: string } }).constructor.name;
    if (name === "ListObjectsV2Command") {
      const prefix = (command as { input: { Prefix: string } }).input.Prefix;
      return { Contents: [{ Key: prefix.startsWith("cloud-save-control/") ? prefix : key, Size: 8 }] };
    }
    return { ContentLength: 8, Metadata: { "migration-pending": "true" } };
  });
  expect(await listRemoteSnapshots({ userId: "user", gameSlug: "game", editionSlug: "default" })).toEqual([]);
  await expect(presignDownload(key)).rejects.toThrow("Snapshot not found");
  expect(legacy.listRemoteSnapshots).not.toHaveBeenCalled();
  expect(legacy.presignDownload).not.toHaveBeenCalled();
});
it("rejects non-save keys and does not turn storage outages into missing saves", async () => {
  expect(() => assertSaveKey("games/user.zip")).toThrow();
  expect(() => assertSaveKey("saves/../game/default/test.zip")).toThrow();
  configure();
  const store = saveStore();
  const send = vi.spyOn(store.client, "send").mockRejectedValue({ $metadata: { httpStatusCode: 403 } });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<Error><Code>AccessDenied</Code></Error>", { status: 403 })));
  await expect(headSave(store, key)).rejects.toMatchObject({ name: "AccessDenied", $metadata: { httpStatusCode: 403 } });
  send.mockRejectedValue({ $metadata: { httpStatusCode: 404 } });
  await expect(headSave(store, key)).resolves.toBeNull();
  store.client.destroy();
});
it("uses private signed range metadata when gateway HEAD is forbidden", async () => {
  configure();
  const store = saveStore();
  vi.spyOn(store.client, "send").mockRejectedValue({ $metadata: { httpStatusCode: 403 } });
  const fetcher = vi.fn().mockResolvedValue(new Response("x", { status: 206, headers: { "content-range": "bytes 0-0/1234", "last-modified": "Thu, 01 Jan 2026 00:00:00 GMT", "etag": "test", "x-amz-meta-migration-pending": "true" } }));
  vi.stubGlobal("fetch", fetcher);
  expect(await headSave(store, key)).toMatchObject({ ContentLength: 1234, ETag: "test", Metadata: { "migration-pending": "true" } });
  expect(new URL(fetcher.mock.calls[0][0]).origin).toBe("https://s3.rogly.net");
  expect(new URL(fetcher.mock.calls[0][0]).searchParams.has("x-amz-checksum-mode")).toBe(false);
  expect(new URL(fetcher.mock.calls[0][0]).searchParams.get("X-Amz-SignedHeaders")).toBe("host");
  expect(fetcher.mock.calls[0][1].headers.Range).toBe("bytes=0-0");
  store.client.destroy();
});
function fakeStore(initial?: string, corrupt = false) {
  let bytes = initial === undefined ? null : Buffer.from(initial);
  let metadata: Record<string, string> = {};
  const send = vi.fn(async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
    switch (command.constructor.name) {
      case "HeadObjectCommand":
        if (!bytes) throw { $metadata: { httpStatusCode: 404 } };
        return { ContentLength: bytes.length, LastModified: new Date("2026-01-01"), ETag: "etag", Metadata: metadata };
      case "GetObjectCommand": return { Body: Readable.from([bytes!]) };
      case "PutObjectCommand": {
        expect(command.input.IfNoneMatch).toBe("*");
        const chunks = [];
        for await (const chunk of command.input.Body as AsyncIterable<Uint8Array>) chunks.push(Buffer.from(chunk));
        bytes = corrupt ? Buffer.from("bad") : Buffer.concat(chunks);
        metadata = command.input.Metadata as Record<string, string>;
        return {};
      }
      case "CopyObjectCommand": metadata = command.input.Metadata as Record<string, string>; return {};
      default: throw Error("Unexpected mutation");
    }
  });
  return { store: { bucket: "test", client: { send } as unknown as S3Client } satisfies Store, send, metadata: () => metadata };
}
it("streams, checksum-verifies and publishes saves, preserving original time and source", async () => {
  const source = fakeStore("progress"), target = fakeStore();
  expect(await migrateSave(source.store, target.store, key)).toEqual({ copied: true, bytes: 8 });
  expect(target.metadata()).toEqual({ "original-uploaded-at": "2026-01-01T00:00:00.000Z" });
  expect(source.send.mock.calls.every(([c]) => ["HeadObjectCommand", "GetObjectCommand"].includes(c.constructor.name))).toBe(true);
  expect(await migrateSave(source.store, target.store, key)).toEqual({ copied: false, bytes: 8 });
});
it("does not publish a corrupt transfer or overwrite a different existing snapshot", async () => {
  const source = fakeStore("progress"), bad = fakeStore(undefined, true);
  await expect(migrateSave(source.store, bad.store, key)).rejects.toThrow(/verification failed/);
  expect(bad.metadata()["migration-pending"]).toBe("true");
  const different = fakeStore("other");
  await expect(migrateSave(source.store, different.store, key)).rejects.toThrow(/left untouched/);
  expect(different.send.mock.calls.some(([c]) => c.constructor.name === "PutObjectCommand")).toBe(false);
});

it("reports unverified storage without silently uploading to R2", async () => {
  configure();
  vi.spyOn(S3Client.prototype, "send").mockResolvedValue({ Contents: [] } as never);
  const old = vi.spyOn(legacy, "presignUpload").mockResolvedValue("https://legacy.example/upload");
  await expect(presignUpload(key, 12)).rejects.toThrow("awaiting verification");
  expect(old).not.toHaveBeenCalled();
});
