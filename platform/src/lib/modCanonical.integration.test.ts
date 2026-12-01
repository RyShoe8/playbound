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
  ]);
  await CatalogGame.collection.insertMany([
    { slug: "public-game", status: "published", previousSlugs: ["renamed-game"] },
    { slug: "private-game", status: "playtest", published: true },
  ]);
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

describe("non-destructive catalog consolidation", () => {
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
