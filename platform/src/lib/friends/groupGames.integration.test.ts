import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import User from "@/lib/models/User";
import Friend from "@/lib/models/Friend";
import Library from "@/lib/models/LibraryEntry";
import { groupGames } from "./groupGames";

const fixtures = vi.hoisted(() => ({ limit: 4, locked: false, partyEdition: "" }));
vi.mock("@/lib/access/discover", () => ({
  listDiscoverableGames: async () => [
    {
      slug: "group-game",
      title: "Group Game",
      genres: [],
      maxPlayers: fixtures.limit,
      multiPassExclusive: fixtures.locked,
    },
  ],
}));
vi.mock("@/lib/access/tiers", async () => ({
  ...(await import("@/lib/access/tierMap")),
  gameAccessTiers: async () => ({}),
}));
vi.mock("@/lib/multiPass/store", () => ({ membership: async () => ({ active: false }) }));
vi.mock("@/lib/multiPass/access", () => ({ partyOwned: async () => [], exclusiveLibrary: async () => [] }));
vi.mock("@/lib/multiplayer/catalogParty", () => ({
  catalogParty: (_game: unknown, editions: { slug: string }[]) => ({
    launchable: !fixtures.partyEdition || editions.some((e) => e.slug === fixtures.partyEdition),
    state: "network",
  }),
  isPublicPartyEdition: () => true,
}));
vi.mock("@/lib/multiplayer/partyEditions.server", () => ({
  partyEditionsForGames: async () =>
    new Map([
      [
        "group-game",
        ["official", "a", "b", "c"].map((slug) => ({
          slug,
          name: slug === "official" ? "Official" : slug,
          features: ["Multiplayer"],
          isStandalone: true,
        })),
      ],
    ]),
}));
const ids = Array.from({ length: 4 }, () => new Types.ObjectId());
const [actor, ...friends] = ids.map(String);
let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await User.collection.insertMany(
    ids.map((_id, i) => ({ _id, username: "player" + i, email: "player" + i + "@example.test" })),
  );
  await Friend.insertMany(
    friends.map((recipientId) => ({ requesterId: actor, recipientId, status: "accepted" })),
  );
}, 120000);
beforeEach(async () => {
  fixtures.limit = 4;
  fixtures.locked = false;
  fixtures.partyEdition = "";
  await Library.deleteMany({});
  await Library.insertMany(
    ids.map((userId, i) => ({
      userId,
      gameSlug: "group-game",
      platform: "desktop",
      installed: true,
      installedEditions: [
        ["official", "a", "b"],
        ["official", "a"],
        ["official", "b"],
        ["official", "c"],
      ][i],
    })),
  );
  await User.updateMany({}, { $set: { "preferences.appearOffline": false } });
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});
it("intersects all builds before selecting, returning only aggregated game facts", async () => {
  expect(await groupGames(actor, friends.slice(0, 1))).toMatchObject([{ editionSlug: "a" }]);
  expect(await groupGames(actor, friends.slice(0, 2))).toMatchObject([{ edition: "Official" }]);
  const rows = await groupGames(actor, friends);
  expect(rows).toEqual([
    { slug: "group-game", editionSlug: undefined, edition: "Official", title: "Group Game", cover: null },
  ]);
  await Library.updateOne({ userId: friends[2] }, { $set: { installedEditions: ["c"] } });
  expect(await groupGames(actor, friends)).toEqual([]);
});
it("checks the actual common build even when multiplayer is declared only on an edition", async () => {
  fixtures.partyEdition = "official";
  expect(await groupGames(actor, friends)).toMatchObject([{ edition: "Official" }]);
  fixtures.partyEdition = "b";
  expect(await groupGames(actor, friends.slice(0, 1))).toEqual([]);
  expect(await groupGames(actor, [friends[1]])).toMatchObject([{ editionSlug: "b" }]);
});
it("excludes incompatible devices, low capacity and inaccessible titles", async () => {
  fixtures.limit = 3;
  expect(await groupGames(actor, friends)).toEqual([]);
  fixtures.limit = 4;
  fixtures.locked = true;
  expect(await groupGames(actor, friends)).toEqual([]);
  fixtures.locked = false;
  await Library.updateOne({ userId: friends[2] }, { $set: { platform: "android" } });
  expect(await groupGames(actor, friends)).toEqual([]);
});
it("stops for a repeated player, unknown relationship, hidden activity or a block between guests", async () => {
  expect(await groupGames(actor, [actor])).toBeNull();
  expect(await groupGames(actor, [String(new Types.ObjectId())])).toBeNull();
  await User.updateOne({ _id: friends[0] }, { $set: { "preferences.appearOffline": true } });
  expect(await groupGames(actor, friends)).toBeNull();
  await Friend.create({ requesterId: friends[1], recipientId: friends[2], status: "blocked" });
  expect(await groupGames(actor, friends.slice(1))).toBeNull();
});
