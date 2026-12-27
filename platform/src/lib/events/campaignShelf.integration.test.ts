import { afterAll, beforeAll, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { ownedCampaignGames } from "./campaignShelf.server";

vi.mock("@/lib/db", () => ({ default: async () => {} }));
let db: MongoMemoryServer;
beforeAll(async () => { db = await MongoMemoryServer.create(); await mongoose.connect(db.getUri()); }, 120000);
afterAll(async () => { await mongoose.disconnect(); await db?.stop(); });

it("reads installs, saved editions, other computers and connected stores for one player only", async () => {
  const me = new mongoose.Types.ObjectId();
  const other = new mongoose.Types.ObjectId();
  const add = (name: string, rows: object[]) => mongoose.connection.collection(name).insertMany(rows);
  await add("libraryentries", [
    { userId: me, gameSlug: "openra", platform: "desktop", installed: true, source: "launcher" },
    { userId: me, gameSlug: "openra", platform: "android", saved: true, source: "manual" },
    // Sent to a store page. Nobody knows whether it was installed.
    { userId: me, gameSlug: "mindustry", platform: "android", installed: true, source: "store_redirect" },
    { userId: me, gameSlug: "freedoom", platform: "desktop", savedEditions: ["zandronum"] },
    { userId: me, gameSlug: "valorant", platform: "desktop", installed: false, saved: false },
    { userId: other, gameSlug: "dune-2000", platform: "desktop", installed: true, source: "launcher" },
  ]);
  await add("importeddevicelibraries", [{ userId: me, deviceId: "laptop", digest: "x", games: [{ slug: "battle-for-wesnoth", title: "Wesnoth" }, { slug: "not-a-campaign", title: "Other" }] }]);
  await add("cataloggames", [{ slug: "factorio", title: "Factorio", status: "published", steamAppId: "427520" }]);
  await add("ownedstorelibraries", [{ userId: me, source: "playnite", games: [{ store: "Steam", id: "427520", title: "Factorio" }] }]);
  const mine = await ownedCampaignGames(String(me));
  expect(mine.installed).toEqual(["openra"]);
  expect([...mine.owned].sort()).toEqual(["battle-for-wesnoth", "factorio", "freedoom", "mindustry"]);
  expect(await ownedCampaignGames(String(other))).toEqual({ installed: ["dune-2000"], owned: [] });
});
