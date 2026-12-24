import { afterAll, beforeAll, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

const viewer = new mongoose.Types.ObjectId();
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/lib/friendsAuth", () => ({ getFriendsUserId: async () => String(viewer) }));
vi.mock("@/lib/catalog", () => ({
  listGames: async () => [
    { slug: "racer", title: "Racer", genres: ["Racing"] },
    { slug: "karts", title: "Karts", genres: ["Racing"] },
  ],
}));

import User from "@/lib/models/User";
import Friend from "@/lib/models/Friend";
import LibraryEntry from "@/lib/models/LibraryEntry";
import { GET } from "./route";

let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: "discover-isolated" });
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

it("lists only players who chose to be found, even behind many who did not", async () => {
  const found = { findableByGames: true };
  const people: Record<string, object> = {
    ...Object.fromEntries(Array.from({ length: 60 }, (_, i) => ["private" + i, {}])),
    offline: { preferences: { ...found, appearOffline: true } },
    hidden: { preferences: { ...found, hideActivityFromFriends: true } },
    disabled: { preferences: found, disabled: true },
    blocked: { preferences: found },
    open: { preferences: found },
    both: { preferences: found },
  };
  const ids = Object.fromEntries(Object.keys(people).map(name => [name, new mongoose.Types.ObjectId()]));
  await User.collection.insertMany(Object.entries(people).map(([username, fields]) => ({
    _id: ids[username], username, email: `${username}@example.test`, ...fields,
  })));
  await Friend.collection.insertOne({ requesterId: ids.blocked, recipientId: viewer, status: "blocked" });
  await LibraryEntry.collection.insertMany([
    ...Object.values(ids).map(userId => ({ userId, gameSlug: "racer", saved: true, platform: "desktop" })),
    { userId: ids.both, gameSlug: "karts", installed: true, platform: "desktop" },
    { userId: ids.open, gameSlug: "secret", installed: true, platform: "desktop" },
  ]);

  const names = async (query: string) => {
    const { users } = await (await GET(new Request("http://test/api/friends/discover?" + query))).json();
    return users as { username: string; sharedGames: string[]; friendStatus: string; email?: string }[];
  };
  const byGame = await names("game=racer");
  expect(byGame.map(u => u.username).sort()).toEqual(["both", "open"]);
  expect(byGame[0].friendStatus).toBe("none");
  expect(byGame[0]).not.toHaveProperty("email");
  const byGenre = await names("genre=Racing");
  expect(byGenre.map(u => u.username)).toEqual(["both", "open"]);
  expect(byGenre[0].sharedGames.sort()).toEqual(["Karts", "Racer"]);
  expect(byGenre[1].sharedGames).toEqual(["Racer"]);
});
