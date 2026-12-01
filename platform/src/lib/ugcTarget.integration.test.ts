import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { editionScopedUgcFilter, gameScopedUgcFilter } from "./ugcTarget";

vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: (...args: unknown[]) => unknown) => fn }));
import Review from "./models/Review";
import { getRatings } from "./ratingsData";

let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: "canonical-ugc-test" });
  // Raw fixtures also cover old records with absent scope fields.
  await Review.collection.insertMany([
    { gameSlug: "openra", title: "Legacy game", rating: 5 },
    { gameSlug: "openra", title: "Game", editionSlug: null, rating: 4 },
    { gameSlug: "openra", title: "Generated official", editionSlug: "official", rating: 3 },
    { gameSlug: "openra", title: "Edition", editionSlug: "combined-arms", rating: 2 },
    { gameSlug: "openra", title: "Mod", editionSlug: null, modSlug: "openra-combined-arms", rating: 1 },
    { gameSlug: "openra", title: "Mod with edition", editionSlug: "official", modSlug: "openra-combined-arms", rating: 1 },
    { gameSlug: "openra", title: "Gear", gearSlug: "controller", rating: 1 },
    { gameSlug: "another-game", title: "Other game", rating: 1 },
  ]);
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

describe("base page consolidation preserves community content boundaries", () => {
  it("includes legacy base/Official posts but excludes mods, named editions, gear and other games", async () => {
    const posts = await Review.find({ gameSlug: "openra", ...gameScopedUgcFilter() }).lean();
    expect(posts.map((post) => post.title).sort()).toEqual(["Game", "Generated official", "Legacy game"]);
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
