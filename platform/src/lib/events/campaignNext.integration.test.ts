import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose, { Types } from "mongoose";
import { POST } from "@/app/api/campaigns/route";
import { campaignNextSteps } from "@/lib/admin/campaignAnalytics";
import { campaignHost } from "@/lib/gameHost/client";
import EventRsvp from "@/lib/models/EventRsvp";
import Friend from "@/lib/models/Friend";
import Notification from "@/lib/models/Notification";
import Party from "@/lib/models/Party";
import PlatformEvent from "@/lib/models/PlatformEvent";
import PlayAvailability from "@/lib/models/PlayAvailability";
import Presence from "@/lib/models/Presence";
import User from "@/lib/models/User";
import { dropOfflinePartyMembers, joinParty } from "@/lib/playTogether/party";
import { campaignTable } from "./campaignStore";
import { runEventsCron } from "./cron";

const [ana, ben, cat] = [1, 2, 3].map(() => String(new Types.ObjectId()));
const HOUR = 3600_000;
let viewer = ana;
vi.mock("@/lib/db", () => ({ default: async () => { if (!mongoose.connection.db) throw Error("Test database disconnected"); } }));
vi.mock("@/lib/friendsAuth", () => ({ getFriendsUserId: async () => viewer }));
vi.mock("@/lib/gameHost/client", async original => ({ ...(await original<object>()), campaignHost: vi.fn(), requestGameHostPreload: vi.fn() }));
vi.mock("@/lib/catalog", async original => ({ ...(await original<object>()), getGame: async (slug: string) => ({ slug, title: slug, multiplayer: true, launchMethods: [] }) }));
vi.mock("./discordEventProvision", () => ({ cleanupEventDiscordVoice: vi.fn(async () => false), provisionEventDiscordVoiceWithRetry: vi.fn(async () => false) }));
vi.mock("./campaignAvailability.server", () => ({
  siteRoomsEnabled: () => true, startableGames: async () => ["mindustry", "openra"],
  openCampaigns: async () => ({ startable: ["mindustry", "openra"], solo: ["mindustry"] }), guestSoloGames: async () => ["mindustry"],
}));

let database: MongoMemoryServer;
beforeAll(async () => {
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri("campaign_next"));
}, 60000);
afterAll(async () => { await mongoose.disconnect(); await database?.stop(); });
beforeEach(async () => {
  await mongoose.connection.db!.dropDatabase();
  await User.collection.insertMany([[ana, "Ana"], [ben, "Ben"], [cat, "Cat"]].map(([id, username]) => ({ _id: new Types.ObjectId(id), username, email: username + "@example.test" })));
  await Friend.create({ requesterId: ana, recipientId: cat, status: "accepted" });
  vi.mocked(campaignHost).mockImplementation((async (input: Parameters<typeof campaignHost>[0]) => {
    if (input.action === "start") return { host: "192.0.2.1", port: 6567 };
    if (input.action === "progress") return { running: true, report: { build: input.build, map: input.map, attempt: input.attempt,
      seats: input.seats, seconds: 1, value: { Fork: 5, Maze: 10, Fortress: 15 }[input.map] } };
    return {};
  }) as typeof campaignHost);
});

async function as(user: string, body: object) {
  viewer = user;
  const response = await POST(new Request("https://playbound.club/api/campaigns", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  return { status: response.status, ...(await response.json()) };
}
async function finish(user: string, id: string) {
  await as(user, { action: "ready", id, go: true });
  await (await campaignTable()).updateOne({ _id: id }, { $set: { "runner.pollAt": 0 } });
  return as(user, { action: "progress", id });
}
/** Ana has played Mission 1, and Ben joined for Mission 2. */
async function between() {
  const { id } = await as(ana, { action: "solo", game: "mindustry" });
  await finish(ana, id);
  const { path } = await as(ana, { action: "invite", id });
  await as(ben, { action: "enter", id, code: path.split("join=")[1] });
  return id as string;
}

it("plans mission 2, tells the other player, and reminds both once per reminder", async () => {
  const id = await between();
  const startsAt = new Date(Date.now() + 48 * HOUR).toISOString();
  expect((await as(cat, { action: "plan", id, startsAt })).status).toBe(403);
  expect((await as(ana, { action: "plan", id, startsAt: new Date(Date.now() - HOUR).toISOString() })).status).toBe(400);
  expect(await as(ana, { action: "plan", id, startsAt, usual: { timezone: "America/Chicago", day: 5, startMinute: 1380 } })).toMatchObject({ startsAt });
  const event = (await PlatformEvent.findOne({ "campaign.id": id }))!;
  expect(event).toMatchObject({ title: expect.stringContaining("Mission 2"), eventType: "party", visibility: "unlisted" });
  expect(await EventRsvp.countDocuments({ eventId: event._id, status: "going" })).toBe(2);
  expect(await Notification.find({ title: /picked a time/ }).distinct("userId")).toEqual([new Types.ObjectId(ben)]);
  expect((await PlayAvailability.findOne({ userId: ana }))!.weekly).toMatchObject([{ day: 5, startMinute: 1380, endMinute: 1440 }]);
  expect(await as(ben, { action: "next", id })).toMatchObject({ title: "Mission 2", mode: "coop", open: true, others: ["Ana"], planned: { startsAt, mine: false } });

  for (const [hours, title] of [[24, "is tomorrow"], [1, "starts in 1 hour"], [0, "is starting now"]] as const) {
    const now = new Date(Date.parse(startsAt) - hours * HOUR);
    await runEventsCron(now);
    await runEventsCron(now);
    const sent = await Notification.find({ title: new RegExp(title) }).lean();
    expect(sent.map(row => String(row.userId)).sort()).toEqual([ana, ben].sort());
    expect(sent.every(row => row.href === "/events/" + id)).toBe(true);
  }
});

it("moves the one planned time, and drops it when the mission is played early", async () => {
  const id = await between();
  await as(ana, { action: "plan", id, startsAt: new Date(Date.now() + 48 * HOUR).toISOString() });
  const later = new Date(Date.now() + 72 * HOUR).toISOString();
  await as(ben, { action: "plan", id, startsAt: later });
  expect(await PlatformEvent.countDocuments({ "campaign.id": id })).toBe(1);
  await as(ben, { action: "ready", id });
  await finish(ana, id);
  expect(await as(ana, { action: "next", id })).toMatchObject({ title: "Mission 3", planned: null });
  await runEventsCron(new Date(Date.parse(later) - HOUR));
  expect(await Notification.countDocuments({ title: /starts in 1 hour|is tomorrow/ })).toBe(0);
  expect((await PlatformEvent.findOne({ "campaign.id": id }))!.status).toBe("completed");
});

it("suggests times from saved weekly play times only", async () => {
  const id = await between();
  expect(await as(ana, { action: "next", id })).toMatchObject({ times: [], hasUsualTimes: false });
  const weekly = [1, 3, 5, 6].map(day => ({ day, startMinute: 1140, endMinute: 1320 }));
  await PlayAvailability.create({ userId: ana, timezone: "America/Chicago", weekly });
  await PlayAvailability.create({ userId: ben, timezone: "America/Chicago", weekly: weekly.map(slot => ({ ...slot, startMinute: 1155 })) });
  // Sunday noon in Chicago. During a saved slot, that day's suggestion starts an hour from now instead.
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-27T18:00:00Z"));
  const { times, hasUsualTimes } = await as(ana, { action: "next", id }).finally(() => clock.mockRestore());
  expect(hasUsualTimes).toBe(true);
  expect(times).toHaveLength(3);
  for (const time of times) expect(new Date(time).toLocaleTimeString("en-US", { timeZone: "America/Chicago", hour: "2-digit", minute: "2-digit" })).toBe("07:30 PM");
});

it("puts everyone in one room, friends join the campaign with it, and a locked phone keeps its place", async () => {
  const id = await between();
  const { partyId } = await as(ana, { action: "room", id });
  expect(await Notification.countDocuments({ title: "Ana is ready for Mission 2", userId: ben })).toBe(1);
  // Ben is not Ana's friend, but he is in the campaign.
  expect((await as(ben, { action: "room", id })).partyId).toBe(partyId);
  // Cat is Ana's friend, and not in the campaign yet.
  expect(await joinParty(partyId, cat)).toMatchObject({ status: 200 });
  expect(await as(cat, { action: "next", id })).toMatchObject({ others: ["Ana", "Ben"], room: { here: true, people: ["Ana", "Ben", "Cat"] } });
  expect((await (await campaignTable()).findOne({ _id: id }))!.campaign.players.map(p => p.name)).toEqual(["Ana", "Ben", "Cat"]);

  const quiet = async (minutes: number) => Presence.updateMany({}, { $set: { status: "offline", currentPartyId: null, lastHeartbeat: new Date(Date.now() - minutes * 60_000) } });
  await quiet(14);
  expect(await dropOfflinePartyMembers()).toEqual({ dropped: 0 });
  expect((await Party.findById(partyId))!.members).toHaveLength(3);
  await quiet(16);
  expect((await dropOfflinePartyMembers()).dropped).toBeGreaterThan(0);
});

it("finds an opponent in the same kind of room, which becomes the campaign", async () => {
  const { partyId } = await as(ana, { action: "room", game: "openra" });
  expect((await Party.findById(partyId))!.toObject().campaign).toEqual({ id: null });
  expect(await joinParty(partyId, cat)).toMatchObject({ status: 200 });
  const made = await as(ana, { action: "create", game: "openra" });
  expect(made).toMatchObject({ status: 200, id: partyId });
  expect((await Party.findById(partyId))!.toObject().campaign).toEqual({ id: partyId });
  expect(await as(cat, { action: "next", id: partyId })).toMatchObject({ title: "Mission 1", mode: "versus", others: ["Ana"], room: { id: partyId } });
});

it("turns the room back into an ordinary party when the campaign is over", async () => {
  const id = await between();
  const { partyId } = await as(ana, { action: "room", id });
  await finish(ana, id);
  expect((await Party.findById(partyId))!.toObject().campaign).toEqual({ id });
  await finish(ana, id);
  expect((await Party.findById(partyId))!.toObject().campaign).toBeUndefined();
});

it("counts each choice once, and who turned up", async () => {
  const id = await between();
  await as(ana, { action: "go", id });
  await as(ana, { action: "plan", id, startsAt: new Date(Date.now() + HOUR).toISOString() });
  await as(ben, { action: "room", id });
  await as(cat, { action: "go", id });
  expect(await campaignNextSteps(null, new Date(Date.now() + 2 * HOUR))).toEqual({ time: 1, room: 1, go: 0, times: 1, played: 0, rooms: 1, joined: 0 });
  await finish(ana, id);
  expect(await campaignNextSteps(null, new Date(Date.now() + 2 * HOUR))).toMatchObject({ times: 1, played: 1 });
});
