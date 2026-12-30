import { beforeEach, expect, it, vi } from "vitest";
import { editionForArtifact, editionPackage, isEditionRow, launcherEdition } from "./editionArtifact";
import { ensureArtifact } from "./ensureArtifact";
import { catalogArchiveSource } from "./cacheManager";

const mocks = vi.hoisted(() => ({
  created: vi.fn(), previous: vi.fn(), edition: vi.fn(), game: vi.fn(),
}));
vi.mock("@/lib/models/Artifact", () => ({ default: { findOne: mocks.previous, create: mocks.created } }));
vi.mock("@/lib/models/CatalogGame", () => ({ default: { findOne: mocks.game } }));
vi.mock("@/lib/models/Edition", () => ({ default: { findOne: mocks.edition } }));
vi.mock("@/lib/db", () => ({ default: vi.fn() }));

const main = {
  gameSlug: "far-cry", artifactType: "game" as const, filename: "assault-coop-3.0-beta.zip",
  version: "3.0 beta, patch 01", artifactId: "far-cry--assault-coop--3.0 beta, patch 01--assault-coop-3.0-beta.zip",
};
const patch = { ...main, filename: "patch-01.zip", artifactId: "far-cry--assault-coop--extra-1--1-patch-01.zip" };
const overlay = {
  versionLabel: main.version, overlayFileName: main.filename, checksumMd5: "1".repeat(32),
  overlayUrl: "https://www.moddb.com/mods/assault-coop/downloads/main",
  extraOverlays: [{ url: "https://www.moddb.com/mods/assault-coop/downloads/patch", fileName: patch.filename, checksumMd5: "2".repeat(32) }],
};
const config = { playbound_installer: overlay };
beforeEach(() => {
  vi.clearAllMocks();
  mocks.edition.mockReturnValue({ select: () => ({ lean: async () => ({ installMethod: "playbound_installer", installConfig: config }) }) });
});

it("uses the matching database edition for old launcher rows typed as base games", async () => {
  expect(await catalogArchiveSource(main)).toEqual({ url: overlay.overlayUrl, checksumMd5: overlay.checksumMd5 });
  expect(await catalogArchiveSource(patch)).toEqual({ url: overlay.extraOverlays[0].url, checksumMd5: "2".repeat(32) });
  expect(mocks.edition).toHaveBeenCalledWith({ gameSlug: main.gameSlug, slug: "assault-coop" });
  expect(mocks.game).not.toHaveBeenCalled();
});

it("refuses mismatched versions, stale patches and missing editions without fetching the base game", async () => {
  for (const row of [{ ...main, version: "v1" }, { ...main, filename: "other.zip" },
    { ...patch, version: "v1" }, { ...patch, artifactId: "far-cry--assault-coop--extra-2--2-patch-01.zip" },
    { ...patch, artifactId: "far-cry--assault-coop--extra-2--1-patch-01.zip" }]) {
    expect(isEditionRow(row)).toBe(true);
    expect(await catalogArchiveSource(row)).toBeUndefined();
  }
  for (const doc of [null, { installMethod: "manual", installConfig: config }]) {
    mocks.edition.mockReturnValueOnce({ select: () => ({ lean: async () => doc }) });
    expect(await catalogArchiveSource(main)).toBeUndefined();
  }
  expect(mocks.game).not.toHaveBeenCalled();
});

it("distinguishes uploaded, versioned and old version-only paths", () => {
  const row = { ...main, artifactType: "edition", artifactId: "uploaded-package--abc" };
  for (const relativePath of ["games/far-cry/editions/assault-coop/v3/game.zip",
    "launcher-packages/editions/far-cry/assault-coop/game.zip"]) {
    expect(editionForArtifact({ ...row, relativePath })).toBe("assault-coop");
  }
  expect(editionForArtifact({ ...row, relativePath: "games/far-cry/editions/v3/game.zip" })).toBeUndefined();
  expect(editionForArtifact({ ...row, relativePath: "launcher-packages/editions/another-game/assault-coop/game.zip" })).toBeUndefined();
  expect(launcherEdition({ ...main, artifactId: main.artifactId.replace("assault-coop", "official") })).toBeUndefined();
  expect(launcherEdition({ ...main, artifactType: "mod" })).toBeUndefined();
  expect(launcherEdition({ ...main, artifactId: main.artifactId.replace("assault-coop", "..") })).toBeUndefined();
});

it("preserves flat edition URLs only for the requested file and protocol", () => {
  const url = "https://example.com/files/" + main.filename;
  expect(editionPackage(main, { url })?.url).toBe(url);
  expect(editionPackage(main, { url: url + ".exe" })).toBeUndefined();
  expect(editionPackage(main, { url: url.replace("https", "http") })).toBeUndefined();
  expect(editionPackage(patch, { url })).toBeUndefined();
});

it("registers edition files separately on first download without moving existing archives", async () => {
  await ensureArtifact(main);
  await ensureArtifact(patch);
  expect(mocks.created).toHaveBeenNthCalledWith(1, expect.objectContaining({
    relativePath: "games/far-cry/editions/assault-coop/3.0%20beta%2C%20patch%2001/" + main.filename,
    artifactType: "edition", mirrorEnabled: false, redistributionAllowed: false,
  }));
  expect(mocks.created).toHaveBeenNthCalledWith(2, expect.objectContaining({
    relativePath: "games/far-cry/editions/assault-coop/extra-1/patch-01.zip", artifactType: "edition",
  }));
  const existing = { ...main, relativePath: "games/far-cry/old.zip", save: vi.fn() };
  mocks.previous.mockResolvedValueOnce(existing);
  expect(await ensureArtifact(main)).toBe(existing);
  expect(existing.save).not.toHaveBeenCalled();
  expect(mocks.created).toHaveBeenCalledTimes(2);
});
