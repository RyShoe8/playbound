import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import DiscordConnection from "@/lib/models/DiscordConnection";
import DiscordPlay from "@/lib/models/DiscordPlay";
import Notification from "@/lib/models/Notification";
import Presence from "@/lib/models/Presence";
import PlayAvailability from "@/lib/models/PlayAvailability";
import { getLookingToPartyCounts } from "@/lib/playTogether/lookingToParty";
import Party from "@/lib/models/Party";
import User from "@/lib/models/User";
import { forwardPings, CANNOT_DM } from "../../../discord-bot/pings.js";
import { discordCards } from "./feed.server";
import { discordPlay, startDiscordPlay } from "./play.server";
import { notifyLeaderOfArrival } from "./pings.server";

vi.mock("@/lib/db", () => ({ default: async () => {} }));
vi.mock("@/lib/realtime/partyVersion", () => ({ bumpPartyVersion: vi.fn() }));
vi.mock("@/lib/events/service", () => ({ listPublicEvents: async () => [] }));
vi.mock("@/lib/catalog", () => ({ listGames: async () => [{ slug: "openra", title: "OpenRA", coverImage: "/covers/openra.png" }] }));
vi.mock("@/lib/playTogether/party", () => ({
  createParty: async (o: { userId: string; gameSlug: string; visibility: string; unlistedOnDiscord?: boolean }) => {
    const doc = await Party.create({ leaderId: o.userId, members: [{ userId: o.userId, role: "leader" }], gameSlug: o.gameSlug, visibility: o.visibility, status: "forming", unlistedOnDiscord: o.unlistedOnDiscord });
    return { party: { id: String(doc._id) }, status: 201 };
  },
  joinParty: async (id: string, userId: string) => {
    await Party.updateOne({ leaderId: userId, _id: { $ne: id } }, { $set: { status: "ended" } });
    await Party.updateOne({ _id: id }, { $push: { members: { userId, role: "member" } } });
    return { party: { id }, status: 200 };
  },
}));

let mongo: MongoMemoryServer;
let ids: string[];
const code = "abcdefghijklmnop";
const party = (over: Record<string, unknown> = {}, leader = 0) => Party.create({
  leaderId: ids[leader], members: [{ userId: ids[leader], role: "leader" }], gameSlug: "openra", visibility: "public", status: "forming", maxSize: 4, ...over });

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: "discord-test" });
  await Promise.all([Party.init(), Notification.init()]);
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });
beforeEach(async () => {
  for (const model of [User, Party, Notification, DiscordConnection, DiscordPlay, Presence, PlayAvailability]) await model.deleteMany({});
  const users = await User.collection.insertMany([{ username: "Alex", email: "a@example.test" }, { username: "Blake", email: "b@example.test" }]);
  ids = Object.values(users.insertedIds).map(String);
});

it("shows a public party by game and seats, and never a name", async () => {
  const doc = await party({ name: "Alex's secret club" });
  const cards = await discordCards();
  expect(cards).toHaveLength(1);
  expect(cards[0]).toMatchObject({ title: "OpenRA", text: "1 player waiting, 3 open seats", button: "Join" });
  expect(cards[0].url).toContain(`/party/${doc._id}?via=discord`);
  expect(JSON.stringify(cards)).not.toMatch(/Alex|secret/);
});
it.each([
  ["friends only", { visibility: "friends" }], ["password", { visibility: "password" }], ["invite only", { visibility: "invite_only" }],
  ["already playing", { status: "playing" }], ["full", { maxSize: 2, members: [{ userId: new Types.ObjectId() }, { userId: new Types.ObjectId() }] }],
  ["idle", { lastActivity: new Date(Date.now() - 3600_000) }], ["unpublished game", { gameSlug: "draft-game" }],
  ["opened from another server", { unlistedOnDiscord: true }],
])("hides a party that is %s", async (_why, over) => {
  await party(over);
  expect(await discordCards()).toEqual([]);
});
it("hides the party of someone who appears offline", async () => {
  await party();
  await User.updateOne({ _id: ids[0] }, { $set: { "preferences.appearOffline": true } }, { strict: false });
  expect(await discordCards()).toEqual([]);
});
it("names the player on the existing card, keeps public counts anonymous and removes expired listings", async () => {
  const now = Date.now();
  await Presence.create({
    userId: ids[0], lookingForPlayersUntil: new Date(now + 60_000),
    lookingForPlayersGameIds: ["openra", "draft-game"], lookingForPlayersDiscordName: true,
  });
  expect(await discordCards(now)).toEqual([expect.objectContaining({
    key: "looking", title: "Alex is looking to play", text: "OpenRA",
    url: expect.stringContaining("/looking-to-party?via=discord"), button: "Play together",
  })]);
  expect(await getLookingToPartyCounts()).toEqual({ total: 1, byGame: { openra: 1, "draft-game": 1 } });
  expect(await discordCards(now + 60_000)).toEqual([]);
});

it("combines manual and scheduled listings and counts older requests anonymously", async () => {
  const now = Date.now();
  const endsAt = new Date(now + 60_000);
  await PlayAvailability.create({ userId: ids[1], timezone: "UTC", publishLooking: true,
    window: { startsAt: new Date(now - 1000), endsAt } });
  await Presence.create({ userId: ids[0], lookingForPlayersUntil: endsAt });
  const title = async () => (await discordCards(now))[0].title;
  expect(await title()).toBe("2 people are looking to play");
  await PlayAvailability.updateOne({ userId: ids[1] }, { showNameOnDiscord: true });
  expect(await title()).toBe("Blake and 1 other are looking to play");
  await Presence.updateOne({ userId: ids[0] }, { lookingForPlayersDiscordName: true });
  expect(await title()).toBe("Alex and Blake are looking to play");
  await Presence.create({ userId: ids[1], lookingForPlayersUntil: endsAt });
  expect(await title()).toBe("Alex and 1 other are looking to play");
});

it.each(["preferences.appearOffline", "preferences.hideActivityFromFriends", "disabled"])(
  "keeps players with %s off the card even if they shared their name", async field => {
    await Presence.create({ userId: ids[0], lookingForPlayersUntil: new Date(Date.now() + 60_000), lookingForPlayersDiscordName: true });
    await User.collection.updateOne({ _id: new Types.ObjectId(ids[0]) }, { $set: { [field]: true } });
    expect(await discordCards()).toEqual([]);
  }
);

it("fits a busy group into one Discord title and includes international names", async () => {
  const users = await User.collection.insertMany(Array.from({ length: 10 }, (_, i) => ({
    username: i === 0 ? "Ana María" : `Player_${i.toString().padStart(13, "0")}`, email: `player${i}@example.test`,
  })));
  await Presence.insertMany(Object.values(users.insertedIds).map(userId => ({
    userId, lookingForPlayersUntil: new Date(Date.now() + 60_000), lookingForPlayersDiscordName: true,
  })));
  const cards = await discordCards();
  expect(cards).toHaveLength(1);
  expect(cards[0].title).toMatch(/^Ana María, .*and 2 others are looking to play$/);
  expect(cards[0].title.length).toBeLessThanOrEqual(256);
});

it.each(["@everyone", "pb_123456abcdef", "alex@example.test"])("keeps %s out of Discord titles", async username => {
  await User.collection.updateOne({ _id: new Types.ObjectId(ids[0]) }, { $set: { username } });
  await Presence.create({ userId: ids[0], lookingForPlayersUntil: new Date(Date.now() + 60_000), lookingForPlayersDiscordName: true });
  expect((await discordCards())[0]).toMatchObject({ title: "1 person is looking to play", text: "Up for anything" });
});

it("opens one party per Play button and sends everyone after that to it", async () => {
  await DiscordPlay.create({ _id: code, gameSlug: "openra" });
  const first = await startDiscordPlay(code, ids[0]);
  expect(first).toHaveProperty("partyId");
  expect(await startDiscordPlay(code, ids[1])).toEqual(first);
  expect(await Party.countDocuments()).toBe(1);
  expect(await discordCards()).toEqual([]);
  await Party.updateMany({}, { $set: { status: "ended" } });
  expect(await discordPlay(code)).toEqual({ gameSlug: "openra", partyId: null });
  expect(await startDiscordPlay(code, ids[1])).not.toEqual(first);
});
it("puts two people who press together in the same party", async () => {
  await DiscordPlay.create({ _id: code, gameSlug: "openra", home: true });
  const [a, b] = await Promise.all(ids.map((id) => startDiscordPlay(code, id)));
  expect(a).toEqual(b);
  expect(await Party.countDocuments({ status: "forming" })).toBe(1);
});
it("refuses an expired code and never pulls someone out of another party", async () => {
  expect(await startDiscordPlay("no-such-code-here", ids[0])).toMatchObject({ status: 404 });
  await DiscordPlay.create({ _id: code, gameSlug: "openra" });
  await party({ visibility: "friends" });
  expect(await startDiscordPlay(code, ids[0])).toMatchObject({ status: 409 });
  expect(await Party.countDocuments({ status: "forming" })).toBe(1);
});

const connect = (user: number, over = {}) => DiscordConnection.create({ userId: ids[user], discordId: `10000000000000000${user}`,
  username: "x", accessToken: "x", refreshToken: "x", expiresAt: new Date(), ...over });
const forward = (send: ReturnType<typeof vi.fn>) => forwardPings({ db: mongoose.connection.db!, send, siteUrl: "https://playbound.club" });

it("messages only people who turned it on, once each", async () => {
  await connect(0, { pings: true, pingsSince: new Date(Date.now() - 60_000) });
  await connect(1);
  const room = { id: "p1", gameTitle: "OpenRA", members: [{ userId: ids[1], username: "Blake" }, { userId: ids[0], username: "Alex" }] };
  await notifyLeaderOfArrival(ids[0], ids[1], room);
  await notifyLeaderOfArrival(ids[0], ids[1], room);
  await notifyLeaderOfArrival(ids[1], ids[0], room);
  expect(await Notification.countDocuments()).toBe(1);
  await Notification.create({ userId: ids[1], type: "party_invite", title: "For Blake" });
  await Notification.create({ userId: ids[0], type: "friend_request", title: "Not a ping" });
  const send = vi.fn();
  await forward(send);
  await forward(send);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0]).toBe("100000000000000000");
  expect(send.mock.calls[0][1].embeds[0].title).toBe("Blake joined your party");
});
it("stops when Discord refuses, and skips old, read and earlier notifications", async () => {
  await connect(0, { pings: true, pingsSince: new Date(Date.now() - 60_000) });
  const add = (over: object) => Notification.collection.insertOne({ userId: new Types.ObjectId(ids[0]), type: "play_invite", title: "Hi", readAt: null, createdAt: new Date(), ...over });
  await add({ readAt: new Date() });
  await add({ createdAt: new Date(Date.now() - 3600_000) });
  await add({ createdAt: new Date(Date.now() - 120_000) });
  const send = vi.fn(async () => { throw Object.assign(new Error("no"), { code: CANNOT_DM }); });
  await forward(send);
  expect(send).not.toHaveBeenCalled();
  await add({});
  await forward(send);
  await add({});
  await forward(send);
  expect(send).toHaveBeenCalledTimes(1);
  expect((await DiscordConnection.findOne({ userId: ids[0] }).lean())?.pingsBlockedAt).toBeTruthy();
});
