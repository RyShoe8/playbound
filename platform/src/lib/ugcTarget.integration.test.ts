import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { editionScopedUgcFilter, gameScopedUgcFilter } from "./ugcTarget";

vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: (...args: unknown[]) => unknown) => fn }));
vi.mock("@/lib/instanceMemo", () => ({ instanceMemo: (_key: string, _ttl: number, read: () => unknown) => read() }));
import Review from "./models/Review";
import Edition from "./models/Edition";
import { getRatings } from "./ratingsData";
import { resolvedGameUgcFilter } from "./gameUgcScope";
import { hasSyntheticOfficialEdition } from "./editions";

let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: "canonical-ugc-test" });
  // Raw fixtures also cover old records with absent scope fields.
  await Edition.collection.insertMany([
    { gameSlug: "ugc-real", slug: "official", name: "Actual edition", listed: true },
    { gameSlug: "openra", slug: "official", suppressesSeed: true },
    { gameSlug: "ugc-hidden", slug: "official", name: "Hidden actual edition", visibility: "hidden" },
    { gameSlug: "ugc-community-only", slug: "community", name: "Only installable edition", visibility: "public", status: "active" },
  ]);
  const fixtures = [
    { gameSlug: "openra", title: "Legacy game", rating: 5 },
    { gameSlug: "openra", title: "Game", editionSlug: null, rating: 4 },
    { gameSlug: "openra", title: "Generated official", editionSlug: "official", rating: 3 },
    { gameSlug: "openra", title: "Edition", editionSlug: "combined-arms", rating: 2 },
    { gameSlug: "openra", title: "Mod", editionSlug: null, modSlug: "openra-combined-arms", rating: 1 },
    { gameSlug: "openra", title: "Mod with edition", editionSlug: "official", modSlug: "openra-combined-arms", rating: 1 },
    { gameSlug: "openra", title: "Gear", gearSlug: "controller", rating: 1 },
    { gameSlug: "another-game", title: "Other game", rating: 1 },
  ];
  await Review.collection.insertMany([
    ...fixtures,
    ...fixtures.filter((r) => r.gameSlug === "openra").map((r) => ({ ...r, gameSlug: "ugc-real" })),
  ].map((row) => ({ ...row, userId: new mongoose.Types.ObjectId() })));
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

describe("base page consolidation preserves community content boundaries", () => {
  it("redirects only a confirmed virtual Official, including an admin tombstone", async () => {
    expect(await hasSyntheticOfficialEdition({ browserPlayable: false, slug: "openra", installSteps: [{ platform: "all", text: "Download" }] })).toBe(true);
    expect(await hasSyntheticOfficialEdition({ browserPlayable: false, slug: "ugc-real" })).toBe(false);
    expect(await hasSyntheticOfficialEdition({ browserPlayable: false, slug: "ugc-hidden" })).toBe(false);
    expect(await hasSyntheticOfficialEdition({ browserPlayable: false, slug: "ugc-community-only" })).toBe(false);
    expect(await hasSyntheticOfficialEdition({ browserPlayable: false, slug: "holocure" })).toBe(false); // Real seed Official still exists.
    expect(await hasSyntheticOfficialEdition({ browserPlayable: false, slug: "ugc-no-editions" })).toBe(true);
  });

  it("never infers a permanent redirect from an edition read failure", async () => {
    const spy = vi.spyOn(Edition, "find").mockImplementationOnce(() => { throw new Error("Unavailable"); });
    await expect(hasSyntheticOfficialEdition({ browserPlayable: false, slug: "openra" })).rejects.toThrow("Unavailable");
    spy.mockRestore();
  });
  it("includes legacy base/Official posts but excludes mods, named editions, gear and other games", async () => {
    const posts = await Review.find({ gameSlug: "openra", ...await resolvedGameUgcFilter("openra") }).lean();
    expect(posts.map((post) => post.title).sort()).toEqual(["Game", "Generated official", "Legacy game"]);
  });

  it("keeps a real stored Official edition separate even though the slug is official", async () => {
    const posts = await Review.find({ gameSlug: "ugc-real", ...await resolvedGameUgcFilter("ugc-real") }).lean();
    expect(posts.map((post) => post.title).sort()).toEqual(["Game", "Legacy game"]);
    expect((await getRatings("ugc-real")).community.count).toBe(2);
    expect((await getRatings("ugc-real", "official")).community.count).toBe(1);
  });

  it("defaults to the narrow scope and does not merge reviews on a catalog failure", async () => {
    expect(gameScopedUgcFilter().editionSlug).toBeNull();
    const spy = vi.spyOn(Edition, "find").mockImplementationOnce(() => { throw new Error("Unavailable"); });
    expect((await resolvedGameUgcFilter("openra")).editionSlug).toBeNull();
    spy.mockRestore();
  });

  it("leaves named edition discussions and reviews in their own scope", async () => {
    const posts = await Review.find({ gameSlug: "openra", ...editionScopedUgcFilter("combined-arms") }).lean();
    expect(posts.map((post) => post.title)).toEqual(["Edition"]);
  });

  it("uses those same boundaries for rating totals", async () => {
    expect((await getRatings("openra")).community.count).toBe(3);
    expect((await getRatings("openra", "official", { baseGame: true })).community.count).toBe(3);
    expect((await getRatings("openra", "combined-arms")).community.count).toBe(1);
    expect((await getRatings("openra", "official")).community.count).toBe(1);
  });
});
