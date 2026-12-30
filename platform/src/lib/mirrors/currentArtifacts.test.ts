import { beforeEach, expect, it, vi } from "vitest";
import { filterCurrentArtifacts } from "./currentArtifacts";

const catalog = vi.hoisted(() => ({ rows: [] as Array<Record<string, unknown>> }));
vi.mock("@/lib/models/CatalogGame", () => ({ default: {
  find: () => ({ select: () => ({ lean: async () => catalog.rows }) }),
} }));
vi.mock("@/lib/data/games", () => ({ games: [] }));
vi.mock("@/lib/data/launcherInstall", () => ({ launcherInstallBySlug: {} }));

const addon = {
  artifactId: "addon", gameSlug: "stalker-lost-alpha", version: "1.4007", filename: "LAR_v.1.0.7z",
};

it("keeps earlier edition telemetry separate from the current base game", async () => {
  catalog.rows = [{ slug: "far-cry", launcherInstall: { versionLabel: "1" } }];
  const base = { artifactId: "far-cry", gameSlug: "far-cry", artifactType: "game", version: "1", filename: "base.exe" };
  const edition = { ...base, artifactId: "far-cry--addon-mod--1--extra.zip", filename: "extra.zip" };
  expect(await filterCurrentArtifacts([edition, base])).toEqual([edition, base]);
});
const fullGame = { ...addon, artifactId: "standalone", filename: "lostalphadc14007.zip" };
beforeEach(() => {
  catalog.rows = [{ slug: addon.gameSlug, launcherInstall: {
    versionLabel: "1.4007", fileName: fullGame.filename,
  } }];
});

it("shows the full catalog package even when an older add-on shares its version", async () => {
  expect(await filterCurrentArtifacts([addon, fullGame])).toEqual([fullGame]);
  expect(await filterCurrentArtifacts([fullGame, addon])).toEqual([fullGame]);
});

it("does not substitute an add-on when the current full package has no artifact record", async () => {
  expect(await filterCurrentArtifacts([addon])).toEqual([]);
});

it("keeps failed automatic updates visible alongside the previous catalog package", async () => {
  const update = { ...fullGame, artifactId: "new-release", filename: "new.zip", autoArchiveSource: "https://example.org/new.zip", s3ArchiveStatus: "failed" };
  expect(await filterCurrentArtifacts([fullGame, update])).toEqual([fullGame, update]);
});

it("keeps version matching for recipes that do not specify a filename", async () => {
  catalog.rows = [{ slug: addon.gameSlug, launcherInstall: { versionLabel: "1.4007" } }];
  expect(await filterCurrentArtifacts([fullGame])).toEqual([fullGame]);
});

it("prefers the current release over old telemetry with the same filename", async () => {
  const old = {...fullGame,artifactId:'old',version:'1.0',s3ArchiveStatus:'verified'};
  const current = {...fullGame,artifactId:'current',s3ArchiveStatus:'verified'};
  expect(await filterCurrentArtifacts([old,current])).toEqual([current]);
});
it("shows the verified uploaded copy instead of an unarchived duplicate of the same release", async () => {
  const uploaded = {...fullGame,artifactId:'uploaded-package',s3ArchiveStatus:'verified'};
  expect(await filterCurrentArtifacts([fullGame,uploaded])).toEqual([uploaded]);
});
