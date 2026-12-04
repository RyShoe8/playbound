import { afterEach, expect, it, vi } from "vitest";
import { Readable } from "node:stream";
import { S3Client } from "@aws-sdk/client-s3";
import { migrateSave } from "./migration";
import { headSave, presignUpload, assertSaveKey, type Store } from "./storage";

afterEach(() => vi.unstubAllEnvs());
const key = "saves/user/game/default/snapshot.zip";
it("signs new saves for private, path-style Rogly uploads", async () => {
  for (const [k, v] of Object.entries({ S3_ARCHIVE_ENDPOINT: "https://s3.rogly.net", S3_ARCHIVE_BUCKET: "playbound", S3_ARCHIVE_REGION: "us-east-1", S3_ARCHIVE_ACCESS_KEY_ID: "test-id", S3_ARCHIVE_SECRET_ACCESS_KEY: "test-secret" })) vi.stubEnv(k, v);
  const url = new URL(await presignUpload(key, 12));
  expect(url.origin).toBe("https://s3.rogly.net");
  expect(url.pathname).toBe(`/playbound/${key}`);
  expect(url.searchParams.get("X-Amz-SignedHeaders")).toContain("content-length");
  expect(url.searchParams.get("X-Amz-Expires")).toBe("900");
  expect(url.searchParams.get("x-amz-acl")).toBe("private");
});
it("rejects non-save keys and does not turn storage outages into missing saves", async () => {
  expect(() => assertSaveKey("games/user.zip")).toThrow();
  expect(() => assertSaveKey("saves/../game/default/test.zip")).toThrow();
  const send = vi.fn().mockRejectedValue({ $metadata: { httpStatusCode: 403 } });
  const store = { bucket: "test", client: { send } as unknown as S3Client };
  await expect(headSave(store, key)).rejects.toMatchObject({ $metadata: { httpStatusCode: 403 } });
  send.mockRejectedValue({ $metadata: { httpStatusCode: 404 } });
  await expect(headSave(store, key)).resolves.toBeNull();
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
