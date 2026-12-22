import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

vi.mock("@/lib/requireAdmin", () => ({ requireAdminSession: async () => ({ error: null }) }));
vi.mock("@/lib/db", () => ({ default: async () => mongoose }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));

import CatalogGame from "@/lib/models/CatalogGame";
import EditionModel from "@/lib/models/Edition";
import { editions } from "@/lib/data/editions";
import { POST } from "./route";

let mongod: MongoMemoryServer;
beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}, 120_000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

const run = async (body: object) =>
  (await POST(new Request("http://x", { method: "POST", body: JSON.stringify(body) }))).json();

it("moves every missing seed edition once and changes nothing that exists", async () => {
  const slugs = [...new Set(editions.map((e) => e.gameSlug))];
  await CatalogGame.collection.insertMany(slugs.map((slug) => ({ slug, title: slug, status: "testing" })));
  // Stored under its old slug, deleted through admin, and curated by hand.
  await EditionModel.collection.insertMany([
    { gameSlug: "holocure", slug: "playbound", name: "Old slug" },
    { gameSlug: "openra", slug: "openhv", name: "Deleted", suppressesSeed: true },
    { gameSlug: "freelancer", slug: "discovery", name: "Curated name" },
  ]);
  const before = await EditionModel.collection.find({}).toArray();
  const gamesBefore = await CatalogGame.collection.find({}).toArray();

  const preview = await run({ dryRun: true });
  expect(preview.created).toHaveLength(editions.length - 3);
  expect(await EditionModel.countDocuments()).toBe(3);

  const result = await run({});
  expect(result.created).toEqual(preview.created);
  expect(await EditionModel.countDocuments()).toBe(editions.length);
  const ids = before.map((d) => d._id);
  expect(await EditionModel.collection.find({ _id: { $in: ids } }).toArray()).toEqual(before);
  expect(await CatalogGame.collection.find({}).toArray()).toEqual(gamesBefore);
  expect(await EditionModel.countDocuments({ gameSlug: "holocure", slug: "multiplayer-mod" })).toBe(0);

  expect((await run({})).created).toEqual([]);
}, 60_000);
