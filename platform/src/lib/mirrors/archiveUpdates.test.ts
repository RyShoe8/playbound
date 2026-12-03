import { beforeEach, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ findOne: vi.fn(), exists: vi.fn(), updateOne: vi.fn(), findOneAndUpdate: vi.fn(), countDocuments: vi.fn() }));
vi.mock("@/lib/models/Artifact", () => ({ default: db }));
vi.mock("@/lib/models/MirrorEvent", () => ({ default: { create: vi.fn() } }));
vi.mock("./cacheManager", () => ({ refreshUploadingS3Artifacts: vi.fn() }));
vi.mock("./s3Archive", () => ({ s3ArchiveConfigured: () => true }));
vi.mock("@/lib/gameHost/client", () => ({ archiveArtifactToS3OnHost: vi.fn() }));
import { archiveUpdateCandidates, queueArchiveUpdates, processArchiveUpdates } from "./archiveUpdates";
import { archiveArtifactToS3OnHost } from "@/lib/gameHost/client";
const probe = { status: "updated" as const, detectedVersion: "v2", patch: { url: "https://example.org/game.zip", fileName: "game.zip" } };
beforeEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); db.exists.mockResolvedValue(null); });

it("does not archive the same verified CMS upload a second time", async () => {
  db.findOne.mockReturnValue({select:()=>({lean:async()=>({licenseStatus:'unknown'})})});
  db.exists.mockResolvedValue({_id:'uploaded-package'});
  await queueArchiveUpdates({slug:'game'},probe);
  expect(db.updateOne).not.toHaveBeenCalled();
  expect(db.exists).toHaveBeenCalledWith(expect.objectContaining({gameSlug:'game',artifactType:'game',s3ArchiveStatus:'verified',version:'v2',filename:'game.zip'}));
});

it("keeps each edition, version and platform package in a distinct key", () => {
  const result = archiveUpdateCandidates({ slug: "game", editionSlug: "expansion" }, { ...probe, patch: { ...probe.patch, urlMac: "https://example.org/game.dmg" } });
  expect(result).toHaveLength(2);
  expect(result[0].artifactId).toBe("game--expansion--v2--game.zip");
  expect(result[0].relativePath).toBe("games/game/editions/expansion/v2/game.zip");
  expect(result[1].relativePath).toBe("games/game/editions/expansion/v2/game.dmg");
});
it("respects pins and refuses failed probes, absent packages and non-HTTPS sources", () => {
  expect(archiveUpdateCandidates({ slug: "game", autoUpdate: false }, probe)).toEqual([]);
  expect(archiveUpdateCandidates({ slug: "game" }, { ...probe, status: "broken" })).toEqual([]);
  expect(archiveUpdateCandidates({ slug: "game" }, { ...probe, patch: undefined })).toEqual([]);
  expect(archiveUpdateCandidates({ slug: "game" }, { ...probe, patch: { url: "http://example.org/file.zip" } })).toEqual([]);
  expect(archiveUpdateCandidates({ slug: "game" }, { ...probe, patch: { url: "https://example.org/releases/latest" } })).toEqual([]);
});
it("does not opt unarchived families into copying", async () => {
  db.findOne.mockReturnValue({ select: () => ({ lean: async () => null }) });
  await queueArchiveUpdates({ slug: "game" }, probe);
  expect(db.updateOne).not.toHaveBeenCalled();
});
it("creates only missing version records and never overwrites an old archive", async () => {
  db.findOne.mockReturnValue({ select: () => ({ lean: async () => ({ licenseStatus: "unknown", mirrorEnabled: false, redistributionAllowed: false }) }) });
  await queueArchiveUpdates({ slug: "game", editionSlug: "expansion" }, probe);
  const [filter, update] = db.updateOne.mock.calls[0];
  expect(filter).toEqual({ artifactId: "game--expansion--v2--game.zip" });
  expect(Object.keys(update)).toEqual(["$setOnInsert"]);
  expect(update.$setOnInsert).toMatchObject({ s3ArchiveStatus: "missing", vpsStatus: "missing", sizeBytes: 0, sha256: "", redistributionAllowed: false });
  const lookup = db.findOne.mock.calls[0][0];
  expect(lookup.$or[0].artifactId.test("game--expansion--v1--game.zip")).toBe(true);
  expect(lookup.$or[0].artifactId.test("game--another-edition--v1--game.zip")).toBe(false);
  const [existingFilter, existingUpdate] = db.updateOne.mock.calls[1];
  expect(existingFilter).toMatchObject({ artifactId: filter.artifactId, autoArchiveSource: null, s3ArchiveStatus: { $in: ["missing", "failed"] } });
  expect(Object.keys(existingUpdate.$set).sort()).toEqual(["autoArchiveAttempts", "autoArchiveNextAttemptAt", "autoArchiveSource"]);
});
it("does not start more work when two archive transfers are active", async () => {
  db.countDocuments.mockResolvedValue(2);
  expect(await processArchiveUpdates()).toEqual({ queued: 0 });
  expect(db.findOneAndUpdate).not.toHaveBeenCalled();
});
it("marks a failed size check as failed, retains retry limits and never sends bytes", async () => {
  db.countDocuments.mockResolvedValue(0);
  const artifact = { artifactId: "new", filename: "game.zip", autoArchiveSource: probe.patch.url, save: vi.fn() };
  db.findOneAndUpdate.mockResolvedValue(artifact);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 403 })));
  expect(await processArchiveUpdates()).toEqual({ queued: 0, failed: "new" });
  expect(artifact).toMatchObject({ s3ArchiveStatus: "failed" });
  expect(archiveArtifactToS3OnHost).not.toHaveBeenCalled();
  expect(db.findOneAndUpdate.mock.calls[0][0]).toMatchObject({ autoArchiveAttempts: { $lt: 3 } });
});

it("queues the exact checksum and leaves verification to the host", async () => {
  db.countDocuments.mockResolvedValue(0);
  const artifact = { artifactId: "new", filename: "game.zip", relativePath: "games/game/v2/game.zip", sizeBytes: 123,
    sha256: "a".repeat(64), autoArchiveSource: probe.patch.url, save: vi.fn() };
  db.findOneAndUpdate.mockResolvedValue(artifact);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { headers: { "content-length": "123" } })));
  vi.mocked(archiveArtifactToS3OnHost).mockResolvedValue({ success: true });
  expect(await processArchiveUpdates()).toEqual({ queued: 1 });
  expect(archiveArtifactToS3OnHost).toHaveBeenCalledWith({ url: probe.patch.url, relativePath: artifact.relativePath, sizeBytes: 123, sha256: artifact.sha256 });
  expect(artifact).toMatchObject({ s3ArchiveStatus: "uploading" });
});
