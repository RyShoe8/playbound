import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose, { Types } from "mongoose";
import { GET, POST } from "@/app/api/campaigns/route";
import { campaignHost } from "@/lib/gameHost/client";
import EventRsvp from "@/lib/models/EventRsvp";
import Friend from "@/lib/models/Friend";
import Notification from "@/lib/models/Notification";
import User from "@/lib/models/User";
import { campaignSummary } from "./campaign";
import { newRunner } from "./campaignAutomation";
import { campaignOffer } from "./campaignJoin.server";
import { scheduleMissions } from "./campaignMissions";
import { campaignTable } from "./campaignStore";

const [ana, ben, cat] = [1, 2, 3].map(() => String(new Types.ObjectId()));
let viewer = ana;
let alone = true;
vi.mock("@/lib/db", () => ({ default: async () => { if (!mongoose.connection.db) throw Error("Test database disconnected"); } }));
vi.mock("@/lib/friendsAuth", () => ({ getFriendsUserId: async () => viewer }));
vi.mock("@/lib/gameHost/client", async original => ({ ...(await original<object>()), campaignHost: vi.fn() }));
vi.mock("./campaignAvailability.server", () => ({
  siteRoomsEnabled: () => true, startableGames: async () => ["mindustry"],
  openCampaigns: async () => ({ startable: ["mindustry"], solo: ["mindustry"], keys: { startable: ["series-mindustry"], solo: ["series-mindustry"] } }), guestSoloGames: async () => ({ games: [], keys: alone ? ["series-mindustry"] : [] }),
}));

let database: MongoMemoryServer;
let seats: unknown[] = [];
beforeAll(async () => {
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri("campaign_join"));
}, 60000);
afterAll(async () => { await mongoose.disconnect(); await database?.stop(); });
beforeEach(async () => {
  alone = true;
  await mongoose.connection.db!.dropDatabase();
  await User.collection.insertMany([[ana, "Ana"], [ben, "Ben"], [cat, "Cat"]].map(([id, username]) => ({ _id: new Types.ObjectId(id), username, email: username + "@example.test" })));
  vi.mocked(campaignHost).mockImplementation((async (input: Parameters<typeof campaignHost>[0]) => {
    if (input.action === "start") { seats = input.seats; return { host: "192.0.2.1", port: 6567 }; }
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
const saved = async (id: string) => (await (await campaignTable()).findOne({ _id: id }))!;
async function finish(user: string, id: string) {
  await (await campaignTable()).updateOne({ _id: id }, { $set: { "runner.pollAt": 0 } });
  return as(user, { action: "progress", id });
}
async function open(user: string) {
  const { id } = await as(user, { action: "solo", game: "mindustry" });
  const { path } = await as(user, { action: "invite", id });
  return { id: id as string, code: String(path).split("join=")[1] };
}

it("lets a second player join for mission 2 and keeps each mission's own players", async () => {
  const { id, code } = await open(ana);
  expect((await as(ana, { action: "invite", id })).path).toBe(`/events/${id}?join=${code}`);
  expect((await as(ben, { action: "invite", id })).status).toBe(403);
  expect((await as(ben, { action: "ready", id })).status).toBe(403);

  await as(ana, { action: "ready", id });
  // Nobody is added while a mission is being played.
  expect((await campaignOffer(id, code))!.playing).toContain("Mission 1 is being played");
  expect((await as(ben, { action: "enter", id, code })).status).toBe(409);
  expect(await finish(ana, id)).toMatchObject({ next: 1 });

  expect((await as(ben, { action: "enter", id, code: "0".repeat(24) })).status).toBe(404);
  expect(await as(ben, { action: "enter", id, code })).toMatchObject({ id });
  expect(await as(ben, { action: "enter", id, code })).toMatchObject({ id });
  expect((await saved(id)).campaign.players.map(p => p.name)).toEqual(["Ana", "Ben"]);
  expect(await EventRsvp.countDocuments({ eventId: id, userId: ben, status: "going" })).toBe(1);
  viewer = ben;
  expect((await (await GET(new Request("https://playbound.club/api/campaigns"))).json()).items).toMatchObject([{ id, next: 1 }]);

  expect(await as(ana, { action: "ready", id })).toMatchObject({ ready: true, available: false, waiting: ["Ben"] });
  expect(await as(ben, { action: "ready", id })).toMatchObject({ available: true });
  expect(seats).toHaveLength(2);
  expect(await finish(ben, id)).toMatchObject({ next: 2 });

  const { campaign } = await saved(id);
  expect(campaign.chapters.map(ch => ch.evidence?.players.map(p => p.id) ?? [])).toEqual([[ana], [ana, ben], []]);
  const story = campaignSummary(campaign, ben);
  expect(story.chapters.map(ch => ch.stats.map(p => p.name))).toEqual([["Ana"], ["Ana", "Ben"], []]);
  expect(story.totals.map(p => [p.name, p.played, p.wins])).toEqual([["Ana", 2, 2], ["Ben", 1, 1]]);
});

it("starts with whoever is ready, and a no-show plays the next one", async () => {
  const { id, code } = await open(ana);
  await as(ben, { action: "enter", id, code });
  await as(cat, { action: "enter", id, code });
  await as(ana, { action: "ready", id });
  expect(await as(cat, { action: "ready", id })).toMatchObject({ available: false, waiting: ["Ben"] });
  expect(await as(cat, { action: "ready", id, go: true })).toMatchObject({ available: true, seatCode: expect.any(String) });
  expect(seats).toHaveLength(2);
  const absent = await as(ben, { action: "join", id });
  expect(absent).toMatchObject({ sittingOut: true, available: false });
  expect(absent.connect).toBeUndefined();
  expect(absent.seatCode).toBeUndefined();
  await finish(ana, id);
  const { campaign } = await saved(id);
  expect(campaign.chapters[0].evidence!.players.map(p => p.id)).toEqual([ana, cat]);
  expect(campaignSummary(campaign, ben).totals.map(p => p.name)).toEqual(["Ana", "Cat"]);
  expect(await as(ben, { action: "progress", id })).toMatchObject({ next: 1, waiting: ["Ana", "Ben", "Cat"] });
});

it("only starts a group campaign for one person when the game server allows it", async () => {
  const { id, code } = await open(ana);
  await as(ben, { action: "enter", id, code });
  alone = false;
  expect((await as(ana, { action: "ready", id, go: true })).status).toBe(409);
  alone = true;
  expect(await as(ana, { action: "ready", id, go: true })).toMatchObject({ available: true });
});

it("finishes a mission that was already running before players could join later", async () => {
  const id = String(new Types.ObjectId());
  const campaign = scheduleMissions("mindustry", id, ana, [{ id: ana, name: "Ana" }, { id: ben, name: "Ben" }], new Date(Date.now() - 5000), 1);
  await (await campaignTable()).insertOne({ _id: id, campaign, runner: newRunner(id) });
  await mongoose.connection.db!.collection("platformevents").insertOne({ _id: new Types.ObjectId(id), eventType: "campaign", status: "published" });
  await as(ana, { action: "ready", id });
  await as(ben, { action: "ready", id });
  await (await campaignTable()).updateOne({ _id: id }, { $unset: { "runner.mission.crew": "" } });
  expect(await finish(ben, id)).toMatchObject({ next: 1 });
  expect((await saved(id)).campaign.chapters[0].evidence!.players).toHaveLength(2);
});

it("invites a friend once per mission, and never someone who blocked the organizer", async () => {
  const { id, code } = await open(ana);
  expect((await as(ana, { action: "invite", id, friendId: ben })).status).toBe(403);
  await Friend.create({ requesterId: ana, recipientId: ben, status: "accepted" });
  await as(ana, { action: "invite", id, friendId: ben });
  await as(ana, { action: "invite", id, friendId: ben });
  const notes = await Notification.find({ userId: ben }).lean();
  expect(notes).toHaveLength(1);
  expect(notes[0]).toMatchObject({ title: "Ana invited you to a campaign", href: `/events/${id}?join=${code}` });
  await Friend.create({ requesterId: cat, recipientId: ana, status: "blocked" });
  expect((await as(cat, { action: "enter", id, code })).status).toBe(403);
});

it("keeps two-sided campaigns closed, and stops at six players", async () => {
  const duel = String(new Types.ObjectId());
  const table = await campaignTable();
  await table.insertOne({ _id: duel, campaign: scheduleMissions("openra", duel, ana, [{ id: ana, name: "Ana" }, { id: ben, name: "Ben" }], new Date()), runner: newRunner(duel) });
  expect((await as(ana, { action: "invite", id: duel })).status).toBe(409);
  const { id, code } = await open(ana);
  const crowd = Array.from({ length: 7 }, (_, i) => ({ _id: new Types.ObjectId(), username: "P" + i, email: i + "@example.test" }));
  await User.collection.insertMany(crowd);
  for (const person of crowd) await as(String(person._id), { action: "enter", id, code });
  expect((await saved(id)).campaign.players).toHaveLength(6);
});
