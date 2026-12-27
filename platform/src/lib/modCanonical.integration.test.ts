import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: () => unknown) => fn }));
vi.mock("@/lib/instanceMemo", () => ({ instanceMemo: (_key: string, _ttl: number, read: () => unknown) => read() }));
import CatalogMod from "./models/CatalogMod";
import { listMods, getMod, toInstallMeta } from "./mods";
import { modCanonicalContext } from "./modCanonical.server";
import { catalogRouteExists, catalogRouteInventory } from "./catalogRoutes.server";
import CatalogGame from "./models/CatalogGame";
import Edition from "./models/Edition";

let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: "mod-canonical-test" });
  const base = { baseGameSlug: "canonical-fixture", title: "Project", status: "published", published: true, downloadKind: "direct-zip", directUrl: "https://example.com/original.zip", installRelativePath: "mods", developerName: "Actual creator", developerSlug: "creator", description: "Specific copy", tagline: "Fixture" };
  await CatalogMod.collection.insertMany([
    { ...base, slug: "old-mod", canonicalModSlug: "current-mod" },
    { ...base, slug: "current-mod" },
    { ...base, slug: "unrelated-mod" },
    { ...base, slug: "hidden-mod", status: "draft" },
    { ...base, slug: "unverified-mod", sourceReviewStatus: "unverified", sourceReviewNote: "This is an engine feature, not a separate package." },
  ]);
  await CatalogGame.collection.insertMany([
    { slug: "public-game", status: "published", previousSlugs: ["renamed-game"] },
    { slug: "private-game", status: "playtest", published: true },
  ]);
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

describe("non-destructive catalog consolidation", () => {
  it("removes a duplicate from public and launcher lists only while the edition is listed", async () => {
    vi.stubEnv("MONGODB_URI", mongo.getUri());
    try {
      const baseGameSlug = "edition-fixture";
      const slug = "edition-fixture-rebuilt";
      const item = { baseGameSlug, published: true, status: "published", downloadKind: "external" };
      await CatalogMod.collection.insertMany([
        { ...item, slug, title: "Rebuilt" },
        { ...item, slug: "rebuilt-fixes", title: "Rebuilt fixes", editionSlug: "rebuilt" },
      ]);
      const project = { gameSlug: baseGameSlug, slug: "rebuilt", name: "Rebuilt", type: "mod" };
      await Edition.collection.insertOne({ ...project, visibility: "public" });
      for (const includeAliases of [false, true]) {
        expect((await listMods({ baseGameSlug, includeAliases, view: "card" })).map(m => m.slug)).toEqual(["rebuilt-fixes"]);
      }
      expect((await listMods({ baseGameSlug, includeEditionRecords: true })).map(m => m.slug)).toContain(slug);
      expect((await listMods({ baseGameSlug, includeUnpublished: true })).map(m => m.slug)).toContain(slug);
      expect((await getMod(slug))?.title).toBe("Rebuilt");
      for (const change of [{ visibility: "hidden" }, { visibility: "public", status: "archived" }]) {
        await Edition.collection.updateOne({ gameSlug: baseGameSlug }, { $set: change });
        expect((await listMods({ baseGameSlug })).map(m => m.slug)).toContain(slug);
      }
    } finally { vi.unstubAllEnvs(); }
  });
  it("does not revive a seed installer when Mongo cannot confirm its review status", async () => {
    const query = vi.spyOn(CatalogMod, "findOne").mockImplementationOnce(() => { throw new Error("Database unavailable"); });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await expect(getMod("openlara-first-person")).rejects.toThrow("Database unavailable");
    } finally { query.mockRestore(); log.mockRestore(); }
  });
  it("blocks an unverified download without deleting its identity or library visibility", async () => {
    const mod = (await getMod("unverified-mod"))!;
    expect(mod.sourceReviewStatus).toBe("unverified");
    expect(toInstallMeta(mod)).toBeNull();
    expect((await listMods({ baseGameSlug: "canonical-fixture", includeAliases: true })).map(m => m.slug)).toContain(mod.slug);
    expect((await listMods({ baseGameSlug: "canonical-fixture" })).map(m => m.slug)).not.toContain(mod.slug);
    expect(await catalogRouteExists(`/mods/${mod.slug}`)).toBe(true);
    expect(await CatalogMod.countDocuments({ slug: mod.slug, status: "published" })).toBe(1);
  });
  it("lists one public project but retains the old installed-library identity and installer", async () => {
    expect((await listMods({ baseGameSlug: "canonical-fixture" })).map((m) => m.slug)).toEqual(["current-mod", "unrelated-mod"]);
    expect((await listMods({ baseGameSlug: "canonical-fixture", includeAliases: true })).map((m) => m.slug)).toContain("old-mod");
    const old = (await getMod("old-mod"))!;
    expect(toInstallMeta(old)).toMatchObject({ slug: "old-mod", url: "https://example.com/original.zip", installRelativePath: "mods" });
    expect(old.developerName).toBe("Actual creator");
    expect(await CatalogMod.countDocuments({ slug: "old-mod" })).toBe(1);
  });
  it("exposes legacy community posts from either page without changing their IDs", async () => {
    for (const slug of ["old-mod", "current-mod"]) {
      const context = await modCanonicalContext((await getMod(slug))!);
      expect(context.canonical.slug).toBe("current-mod");
      expect(context.communitySlugs.sort()).toEqual(["current-mod", "old-mod"]);
    }
  });
  it("recognizes game renames, hides private games, and keeps legacy mod routes alive", async () => {
    const inventory = await catalogRouteInventory();
    for (const path of ["/games/public-game", "/games/renamed-game", "/mods/old-mod", "/mods/current-mod"]) {
      expect(inventory).toContain(path);
      expect(await catalogRouteExists(path)).toBe(true);
    }
    for (const path of ["/games/private-game", "/mods/hidden-mod", "/mods/absent-mod"]) {
      expect(inventory).not.toContain(path);
      expect(await catalogRouteExists(path)).toBe(false);
    }
  });
});
