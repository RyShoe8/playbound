import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

const dataCache = vi.hoisted(() => new Map<string, { tags: string[]; value: Promise<unknown> }>());
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/lib/instanceMemo", () => ({ instanceMemo: (_key: string, _ttl: number, read: () => unknown) => read() }));
// Model tag eviction, including cached absence, without relying on a Next server.
vi.mock("next/cache", () => ({
  unstable_cache: (read: (...args: unknown[]) => Promise<unknown>, keys: string[], options: { tags: string[] }) =>
    (...args: unknown[]) => {
      const key = JSON.stringify([read.toString(), keys, args]);
      if (!dataCache.has(key)) dataCache.set(key, { tags: options.tags, value: read(...args) });
      return dataCache.get(key)!.value;
    },
  revalidateTag: (tag: string) => {
    for (const [key, entry] of dataCache) if (entry.tags.includes(tag)) dataCache.delete(key);
  },
}));

import CatalogGame from "./models/CatalogGame";
import { getGame, gamesFor, listGames } from "./catalog";
import { revalidateCatalog } from "./revalidateCatalog";
import scenes from "./artwork/scenes.json";

let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: "catalog-cache-isolated" });
}, 120_000);
beforeEach(async () => {
  dataCache.clear();
  await CatalogGame.deleteMany({});
  await CatalogGame.collection.insertMany(["alpha", "bravo"].map(slug => ({
    slug, title: slug, description: "Fixture", status: "published", published: true,
    platforms: ["Windows"], features: [], genres: ["Action"], tags: [], launchMethods: [],
    art: { from: "#000000", to: "#000000", icon: "Gamepad2" },
  })));
});
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

it("projects current artwork from warm list and detail caches without new database reads", async () => {
  const scene = scenes.opents;
  const screenshots = Array<string>(scene.index).fill("/other.webp").concat(scene.wide.url);
  await CatalogGame.collection.updateOne({ slug: "alpha" }, {
    $set: { slug: "opents", title: scene.gameTitle, screenshots, coverImage: scene.gameCover },
  });
  const find = vi.spyOn(CatalogGame, "find");
  const findOne = vi.spyOn(CatalogGame, "findOne");
  const read = async () => [
    (await getGame("opents"))?.linkedArt,
    (await listGames()).find(game => game.slug === "opents")?.linkedArt,
  ];
  try {
    vi.stubEnv("PLAYBOUND_WIDE_ART", "0");
    expect(await read()).toEqual([undefined, undefined]);
    find.mockClear();
    findOne.mockClear();
    vi.stubEnv("PLAYBOUND_WIDE_ART", "1");
    const art = { wide: scene.wide.url, scene: "game" };
    expect(await read()).toEqual([art, art]);
    vi.stubEnv("PLAYBOUND_WIDE_ART", "0");
    expect(await read()).toEqual([undefined, undefined]);
    expect(find).not.toHaveBeenCalled();
    expect(findOne).not.toHaveBeenCalled();
  } finally {
    find.mockRestore();
    findOne.mockRestore();
    vi.unstubAllEnvs();
  }
});

it("refreshes edited details, multi-game lists and shared listings without re-reading unrelated details", async () => {
  const findOne = vi.spyOn(CatalogGame, "findOne");
  try {
    await getGame("alpha");
    await getGame("bravo");
    await gamesFor(["alpha", "bravo"]);
    await listGames();
    expect(findOne).toHaveBeenCalledTimes(2);
    await CatalogGame.updateOne({ slug: "alpha" }, { $set: { title: "Updated Alpha" } });
    revalidateCatalog(["alpha"]);
    expect((await getGame("alpha"))?.title).toBe("Updated Alpha");
    expect((await getGame("bravo"))?.title).toBe("bravo");
    expect(findOne).toHaveBeenCalledTimes(3);
    expect((await gamesFor(["alpha", "bravo"]))[0].title).toBe("Updated Alpha");
    expect((await listGames()).find(game => game.slug === "alpha")?.title).toBe("Updated Alpha");
    await CatalogGame.updateOne({ slug: "bravo" }, { $set: { title: "Bulk Bravo" } });
    revalidateCatalog();
    expect((await getGame("bravo"))?.title).toBe("Bulk Bravo");
    expect(findOne).toHaveBeenCalledTimes(4);
  } finally { findOne.mockRestore(); }
});

it("refreshes negative results, status visibility and both sides of a slug rename", async () => {
  expect(await getGame("new-slug")).toBeUndefined();
  await getGame("alpha");
  await CatalogGame.updateOne({ slug: "alpha" }, { $set: { slug: "new-slug" } });
  revalidateCatalog(["alpha", "new-slug"]);
  expect(await getGame("alpha")).toBeUndefined();
  expect((await getGame("new-slug"))?.title).toBe("alpha");
  await CatalogGame.updateOne({ slug: "new-slug" }, { $set: { status: "testing", published: false } });
  revalidateCatalog(["new-slug"]);
  expect(await getGame("new-slug")).toBeUndefined();
  expect((await getGame("new-slug", { includeTesting: true }))?.title).toBe("alpha");
  await CatalogGame.updateOne({ slug: "new-slug" }, { $set: { status: "published", published: true } });
  revalidateCatalog(["new-slug"]);
  expect((await getGame("new-slug"))?.title).toBe("alpha");
});
