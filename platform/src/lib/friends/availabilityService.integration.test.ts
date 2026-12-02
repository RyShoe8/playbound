import { afterAll, beforeAll, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/lib/catalog", () => ({ listGamesForJoin: async () => [{ slug: "test-game", title: "Test Game" }] }));

import { availabilityForFriends } from "./availabilityService";
import User from "@/lib/models/User";
import Friend from "@/lib/models/Friend";
import LibraryEntry from "@/lib/models/LibraryEntry";
import PlayAvailability from "@/lib/models/PlayAvailability";
import Presence from "@/lib/models/Presence";

let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: "availability-isolated", monitorCommands: true });
  await Promise.all([User.init(), Friend.init(), LibraryEntry.init(), PlayAvailability.init(), Presence.init()]);
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

it("shares one library read across friends and public matches while retaining privacy and edition matching", async () => {
  const names = ["viewer", "friend", "stranger", "blocked", "offline", "differentEdition"];
  const ids = Object.fromEntries(names.map(name => [name, new mongoose.Types.ObjectId()]));
  await User.collection.insertMany(names.map(name => ({
    _id: ids[name], username: name, email: `${name}@example.test`,
    preferences: { appearOffline: name === "offline" },
  })));
  await Friend.collection.insertMany([
    { requesterId: ids.viewer, recipientId: ids.friend, status: "accepted" },
    { requesterId: ids.viewer, recipientId: ids.offline, status: "accepted" },
    { requesterId: ids.viewer, recipientId: ids.blocked, status: "blocked" },
  ]);
  await PlayAvailability.collection.insertMany(names.map(name => ({
    userId: ids[name], publishLooking: true, timezone: "UTC", weekly: [],
    window: { startsAt: new Date(Date.now() - 1000), endsAt: new Date(Date.now() + 3600_000) },
  })));
  await LibraryEntry.collection.insertMany(names.map(name => ({
    userId: ids[name], gameSlug: "test-game", installed: true, platform: "desktop",
    installedEditions: [name === "differentEdition" ? "other-edition" : "same-edition"],
  })));
  await Presence.collection.insertOne({ userId: ids.friend, status: "online", lastHeartbeat: new Date() });
  const libraryQueries: unknown[] = [];
  const listener = (event: { commandName: string; command: { find?: string; filter?: unknown } }) => {
    if (event.commandName === "find" && event.command.find === LibraryEntry.collection.name) libraryQueries.push(event.command.filter);
  };
  mongoose.connection.getClient().on("commandStarted", listener);
  try {
    const result = await availabilityForFriends(String(ids.viewer));
    expect(result.friends.map(user => user.username)).toEqual(["friend"]);
    expect(result.friends[0]).toMatchObject({ online: true, sharedGames: [{ slug: "test-game", editionSlug: "same-edition" }] });
    expect(result.matchCandidates.map(user => user.username).sort()).toEqual(["differentEdition", "friend", "stranger"]);
    expect(result.matchCandidates.find(user => user.username === "stranger")?.sharedGames).toHaveLength(1);
    expect(result.matchCandidates.find(user => user.username === "differentEdition")?.sharedGames).toEqual([]);
    // One viewer query + one batched peers query, instead of two of each.
    expect(libraryQueries).toHaveLength(2);
    expect(libraryQueries[0]).toEqual({ userId: ids.viewer, installed: true });
  } finally { mongoose.connection.getClient().off("commandStarted", listener); }
});
