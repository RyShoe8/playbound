import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readArtwork, saveArtwork } from "./storage";
import { POST as upload } from "@/app/api/admin/games/upload/route";
import { POST as refresh } from "@/app/api/admin/games/media/route";
import { uploadAdminMediaFile } from "@/lib/adminUploadHelper";

const mocks = vi.hoisted(() => ({ send: vi.fn(), destroy: vi.fn(), auth: vi.fn(), steam: vi.fn() }));
vi.mock("@/lib/mirrors/s3Archive", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/mirrors/s3Archive")>()),
  s3ArchiveClient: () => ({ send: mocks.send, destroy: mocks.destroy }),
}));
vi.mock("@/lib/requireAdmin", () => ({ requireAdminSession: mocks.auth }));
vi.mock("@/lib/fetchGameMedia", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/fetchGameMedia")>()),
  fetchSteamStoreMedia: mocks.steam,
}));
beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({});
  vi.stubEnv("S3_ARCHIVE_ENDPOINT", "https://s3.rogly.net");
  vi.stubEnv("S3_ARCHIVE_BUCKET", "playbound");
  vi.stubEnv("S3_ARCHIVE_ACCESS_KEY_ID", "test");
  vi.stubEnv("S3_ARCHIVE_SECRET_ACCESS_KEY", "test");
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function request() {
  const data = new FormData();
  data.set(
    "file",
    new File([new Uint8Array(readFileSync("public/icon.png"))], "cover.png", { type: "image/png" }),
  );
  data.set("slug", "../other");
  return new Request("https://playbound.club/api/admin/games/upload", { method: "POST", body: data });
}
it("writes only the decoded WebP to Rogly and serves a stable, cacheable URL", async () => {
  const response = await upload(request());
  expect(response.status).toBe(200);
  const { url } = await response.json();
  const filename = new URL(url).pathname.split("/").pop()!;
  expect(new URL(url).pathname).toMatch(/^\/media\/artwork\/[a-f0-9]{64}\.webp$/);
  const { Body, Key, ContentType, Bucket } = mocks.send.mock.calls[0][0].input;
  expect([Bucket, Key, ContentType]).toEqual(["playbound", "playbound/artwork/v1/" + filename, "image/webp"]);
  expect(Body.toString("ascii", 8, 12)).toBe("WEBP");
  mocks.send.mockResolvedValueOnce({
    Body: { transformToByteArray: async () => Body },
    ContentType,
    ContentLength: Body.length,
  });
  const result = await readArtwork(filename);
  expect(result.headers.get("Cache-Control")).toContain("immutable");
  expect(Buffer.from(await result.arrayBuffer())).toEqual(Body);
  expect(mocks.send.mock.calls[1][0].input).toEqual({ Bucket, Key });
  expect(mocks.destroy).toHaveBeenCalledTimes(2);
});
it("fails closed for other keys, bad bytes, unauthorized writes and missing storage", async () => {
  for (const value of ["../game.iso", "a".repeat(64) + ".svg", "folder/" + "a".repeat(64) + ".webp"]) {
    expect((await readArtwork(value)).status).toBe(404);
  }
  mocks.auth.mockResolvedValueOnce({ error: new Response(null, { status: 403 }) });
  expect((await upload(request())).status).toBe(403);
  expect(mocks.send).not.toHaveBeenCalled();
  const filename = "a".repeat(64) + ".webp";
  mocks.send.mockResolvedValueOnce({
    ContentType: "image/webp",
    ContentLength: 1,
    Body: { transformToByteArray: async () => Buffer.from("x") },
  });
  expect((await readArtwork(filename)).status).toBe(502);
  vi.stubEnv("S3_ARCHIVE_BUCKET", "other");
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "unused");
  expect((await readArtwork(filename)).status).toBe(503);
  expect((await upload(request())).status).toBe(503);
  await expect(
    saveArtwork({ contentType: "image/webp", extension: "webp", buffer: Buffer.from("x") }),
  ).rejects.toThrow(/Rogly/);
  expect(mocks.send).toHaveBeenCalledTimes(1);
});
it("refresh keeps direct links with both storage services disabled", async () => {
  vi.stubEnv("S3_ARCHIVE_BUCKET", undefined);
  const art = "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/630/header.jpg";
  mocks.steam.mockResolvedValue({ coverImage: art, screenshots: [art], videos: [] });
  const res = await refresh(
    new Request("https://playbound.club/api/admin/games/media", {
      method: "POST",
      body: JSON.stringify({ steamAppId: "630" }),
    }),
  );
  expect(await res.json()).toMatchObject({ coverImage: art, images: [art], rehosted: false });
  expect(mocks.send).not.toHaveBeenCalled();
});
it("the editor never falls back to a direct image upload token", async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(Response.json({ error: "Storage unavailable" }, { status: 503 }));
  vi.stubGlobal("fetch", fetchMock);
  const opts = { slug: "one" };
  await expect(uploadAdminMediaFile(new File(["x"], "image.jpg"), opts)).rejects.toThrow(
    "Storage unavailable",
  );
  await expect(
    uploadAdminMediaFile(
      new File([new Uint8Array(5 * 1024 * 1024)], "image.gif", { type: "image/gif" }),
      opts,
    ),
  ).rejects.toThrow("4 MB");
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["/api/admin/games/upload"]);
});
