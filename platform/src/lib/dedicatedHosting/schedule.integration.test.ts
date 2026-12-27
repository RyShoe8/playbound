/**
 * Schedules, daily world backups, down alerts and frozen servers, against a
 * real (in-memory) MongoDB. The game-host agent and the mail provider are faked.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

type Room = { roomId: string; host: string; port: number; communityServerId: string; gameSlug: string; unresponsiveSince?: number | null };
const host = vi.hoisted(() => ({
  rooms: new Map<string, unknown>(), calls: [] as string[], players: 0 as number | null, automatic: true, backupError: "", launchFails: false, spawns: 0,
}));
const mail = vi.hoisted(() => vi.fn(async () => undefined));
const rooms = host.rooms as Map<string, Room>;
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/mailer", () => ({ sendMail: mail }));
vi.mock("@/lib/gameHost/client", () => ({
  requestManagedHostRoom: vi.fn(async (o: { communityServerId: string; gameSlug: string }) => {
    host.calls.push("start");
    if (host.launchFails) return { status: "failed", error: "spawn failed" };
    host.rooms.set(o.communityServerId, { roomId: `room-${++host.spawns}`, host: "1.2.3.4", port: 26000, communityServerId: o.communityServerId, gameSlug: o.gameSlug });
    return { status: "running" };
  }),
  stopManagedHostRoom: vi.fn(async (id: string) => { host.calls.push("stop"); host.rooms.delete(id); return { ok: true }; }),
  listManagedHostRooms: vi.fn(async () => ({ ok: true, rooms: [...host.rooms.values()], jobs: {} })),
  sendRoomCommand: vi.fn(async (_room: string, command: string) => { if (command !== "status") host.calls.push(command); return { ok: true, response: "" }; }),
  worldBackupOnHost: vi.fn(async (_id: string, body: { action: string; kind?: string }) => {
    if (body.action === "list") return { ok: true, backups: [], automatic: host.automatic };
    host.calls.push(`backup:${body.kind || "manual"}`);
    return host.backupError ? { ok: false, error: host.backupError } : { ok: true, backup: {} };
  }),
}));
vi.mock("@/lib/communityHosting/playerQuery", () => ({
  managedQueryKind: () => "agent-local",
  queryManagedOccupancy: async () => host.players === null ? null : { players: host.players, maxPlayers: 8 },
}));

import CommunityServer from "@/lib/models/CommunityServer";
import DedicatedSubscription from "@/lib/models/DedicatedSubscription";
import Notification from "@/lib/models/Notification";
import ServerActivity from "@/lib/models/ServerActivity";
import User from "@/lib/models/User";
import { createServer, startServer, stopServer } from "./servers";
import { grantAccess } from "./access";
import { reconcileDedicatedServers } from "./reconcile";
import { getMaintenance, saveMaintenance } from "./maintenance";
import { getSchedule, runScheduledWork, saveSchedule } from "./schedule";
import { getTier, saveTier } from "./tier";

let mongo: MongoMemoryServer;
let owner = "", admin = "", id = "";
const EVERY = [0, 1, 2, 3, 4, 5, 6];
const task = (over = {}) => ({ enabled: true, action: "restart", hour: 4, minute: 0, days: EVERY, whenBusy: "wait", message: "", ...over });
const minutes = (from: Date, n: number) => new Date(from.getTime() + n * 60_000);
/** 04:00 UTC tomorrow: always after a task saved now. */
const four = () => { const d = new Date(Date.now() + 86400_000); d.setUTCHours(4, 5, 0, 0); return d; };
const load = async () => (await CommunityServer.findById(id))!;
const save = (...tasks: unknown[]) => saveSchedule(owner, id, { timeZone: "UTC", tasks });

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: "schedule-test" });
  const tier = await getTier();
  await saveTier("basic", { games: [...tier.games, ...["xonotic", "openttd", "teeworlds"].map((g) => ({ ...tier.games[0], profileKey: `${g}:base` }))].filter((g, i, all) => all.findIndex((x) => x.profileKey === g.profileKey) === i).map((g) => ({ ...g, enabled: true })) });
  for (const name of ["Owner", "Admin"]) {
    const u = await User.create({ username: name, usernameNormalized: name.toLowerCase(), email: `${name}@example.com`, password: "x".repeat(20) });
    if (name === "Owner") owner = String(u._id); else admin = String(u._id);
  }
  await Notification.init();
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

beforeEach(async () => {
  for (const model of [CommunityServer, DedicatedSubscription, Notification, ServerActivity]) await model.deleteMany({});
  await DedicatedSubscription.create({ userId: owner, tier: "basic", regionKey: "us-central", slotCapacity: 16 });
  const made = await createServer(owner, { profileKey: "xonotic:base", slots: 8, name: "Arena" });
  if ("error" in made) throw new Error(made.error);
  id = String(made.server._id);
  // An older saved server, whose world can be copied while it runs.
  await CommunityServer.collection.updateOne({ _id: new Types.ObjectId(id) }, { $unset: { privateRuntime: "" } });
  Object.assign(host, { players: 0, automatic: true, backupError: "", launchFails: false });
  rooms.clear();
  await startServer(owner, id);
  await reconcileDedicatedServers(new Date());
  host.calls.length = 0;
  mail.mockClear();
});

describe("scheduled tasks", () => {
  it("restarts an empty server once, however often the timer runs", async () => {
    expect(await save(task())).toEqual({ ok: true });
    const now = four();
    await Promise.all([runScheduledWork(now), runScheduledWork(now)]);
    await runScheduledWork(minutes(now, 15));
    expect(host.calls.filter((c) => c === "stop" || c === "start")).toEqual(["stop", "start"]);
    const view = await getSchedule(owner, id);
    expect("tasks" in view && view.tasks[0]).toMatchObject({ result: "Restarted." });
  });
  it("waits for players, and restarts when they leave", async () => {
    await save(task());
    const now = four();
    host.players = 3;
    await runScheduledWork(now);
    host.players = null;
    await runScheduledWork(minutes(now, 15));
    expect(host.calls).not.toContain("stop");
    host.players = 0;
    await runScheduledWork(minutes(now, 30));
    expect(host.calls).toContain("stop");
  });
  it("warns players in chat a quarter of an hour before going ahead", async () => {
    await save(task({ whenBusy: "warn" }));
    const now = four();
    host.players = 3;
    await runScheduledWork(now);
    expect(host.calls).toEqual([expect.stringMatching(/^say This server restarts/)]);
    await runScheduledWork(minutes(now, 5));
    expect(host.calls).toHaveLength(1);
    await runScheduledWork(minutes(now, 15));
    expect(host.calls).toContain("stop");
  });
  it("sends messages while people play, and skips a stopped server", async () => {
    await save(task({ action: "message", message: "Event soon!" }));
    host.players = 5;
    await runScheduledWork(four());
    expect(host.calls).toEqual(["say Event soon!"]);
    await stopServer(owner, id);
    host.calls.length = 0;
    await runScheduledWork(minutes(four(), 24 * 60));
    expect(host.calls).toEqual([]);
    expect((await load()).schedule.tasks[0].result).toContain("stopped");
  });
  it("copies a running world without stopping it, and stops it only for games that need that", async () => {
    await save(task({ action: "world-backup" }));
    await runScheduledWork(four());
    expect(host.calls).toEqual(["backup:automatic"]);
    host.calls.length = 0;
    await CommunityServer.collection.updateOne({ _id: new Types.ObjectId(id) }, { $set: { privateRuntime: "xonotic" } });
    await runScheduledWork(minutes(four(), 24 * 60));
    expect(host.calls.slice(0, 3)).toEqual(["stop", "backup:automatic", "start"]);
  });
  it("starts the server again and tells the owner when the backup fails", async () => {
    await CommunityServer.collection.updateOne({ _id: new Types.ObjectId(id) }, { $set: { privateRuntime: "xonotic" } });
    await save(task({ action: "world-backup" }));
    host.backupError = "disk full";
    await runScheduledWork(four());
    expect(host.calls.slice(0, 3)).toEqual(["stop", "backup:automatic", "start"]);
    expect(await Notification.countDocuments({ userId: owner, type: "server_alert", title: /backup failed/ })).toBe(1);
  });
  it("keeps a task's history when only another task changes", async () => {
    await save(task());
    await runScheduledWork(four());
    const saved = (await load()).schedule.tasks[0];
    await save({ ...task(), id: String(saved._id) }, task({ action: "message", message: "hi", hour: 12 }));
    const [first, second] = (await load()).schedule.tasks;
    expect(first).toMatchObject({ lastKey: saved.lastKey, result: "Restarted." });
    expect(String(first._id)).toBe(String(saved._id));
    expect(second.lastKey).toBeNull();
  });
  it("takes over from the old weekly window", async () => {
    await saveMaintenance(owner, id, { enabled: true, hourUTC: 7, daysUTC: [1] });
    const view = await getSchedule(owner, id);
    expect(view).toMatchObject({ timeZone: "UTC", tasks: [{ action: "restart", hour: 7, days: [1] }] });
    await save(task());
    expect(await getMaintenance(owner, id)).toMatchObject({ enabled: false });
    expect(await saveMaintenance(owner, id, { enabled: true, hourUTC: 7 })).toMatchObject({ status: 409 });
  });
  it("lets administrators schedule, but only the owner change alerts", async () => {
    await grantAccess(id, owner, "Admin", "administrator");
    expect(await saveSchedule(admin, id, { timeZone: "UTC", tasks: [task()] })).toEqual({ ok: true });
    expect(await saveSchedule(admin, id, { alerts: { enabled: false, email: false } })).toMatchObject({ status: 403 });
    await grantAccess(id, owner, "Admin", "moderator");
    expect(await saveSchedule(admin, id, { timeZone: "UTC", tasks: [] })).toMatchObject({ status: 403 });
    expect(await saveSchedule(String(new Types.ObjectId()), id, { timeZone: "UTC", tasks: [] })).toMatchObject({ status: 404 });
  });
});

describe("daily world backup", () => {
  const played = (at: Date) => CommunityServer.updateOne({ _id: id }, { $set: { lastOccupiedAt: at } });
  it("backs up once a day, only when somebody played", async () => {
    const now = new Date();
    await runScheduledWork(now);
    expect(host.calls).toEqual([]);
    await played(now);
    await runScheduledWork(now);
    await runScheduledWork(minutes(now, 120));
    expect(host.calls).toEqual(["backup:automatic"]);
    await runScheduledWork(minutes(now, 25 * 60));
    expect(host.calls).toHaveLength(1);
    await played(minutes(now, 60));
    await runScheduledWork(minutes(now, 25 * 60));
    expect(host.calls).toHaveLength(2);
  });
  it("never stops a server people are on, and can be turned off", async () => {
    await CommunityServer.collection.updateOne({ _id: new Types.ObjectId(id) }, { $set: { privateRuntime: "xonotic" } });
    const now = new Date();
    await played(now);
    for (const players of [2, null]) { host.players = players; await runScheduledWork(now); }
    expect(host.calls).toEqual([]);
    host.players = 0;
    await saveSchedule(owner, id, { worldBackups: { automatic: false } });
    await runScheduledWork(now);
    expect(host.calls).toEqual([]);
  });
  it("does nothing on a host that would mix it with the owner's own backups", async () => {
    host.automatic = false;
    await played(new Date());
    await runScheduledWork(new Date());
    expect(host.calls).toEqual([]);
    expect(await Notification.countDocuments({})).toBe(0);
  });
  it("tells the owner after three failures, once", async () => {
    host.backupError = "disk full";
    const now = new Date();
    await played(now);
    for (let i = 0; i < 5; i++) await runScheduledWork(minutes(now, i * 61));
    expect(await Notification.countDocuments({ title: /backups are failing/ })).toBe(1);
  });
});

describe("down alerts and frozen servers", () => {
  const down = async (from: Date) => { rooms.clear(); host.launchFails = true; for (const m of [0, 15, 30, 45]) await reconcileDedicatedServers(minutes(from, m)); };
  it("tells the owner once that it stayed down, and once that it is back", async () => {
    const now = new Date();
    await down(now);
    expect(await Notification.find({}).distinct("title")).toEqual(["Arena is down"]);
    expect(mail).toHaveBeenCalledTimes(1);
    host.launchFails = false;
    await reconcileDedicatedServers(minutes(now, 90));
    await reconcileDedicatedServers(minutes(now, 105));
    await reconcileDedicatedServers(minutes(now, 120));
    expect((await Notification.find({}).distinct("title")).sort()).toEqual(["Arena is back online", "Arena is down"]);
    expect(mail).toHaveBeenCalledTimes(2);
  });
  it("stays quiet about a quick recovery, and when alerts or emails are off", async () => {
    rooms.clear();
    await reconcileDedicatedServers(new Date());
    await reconcileDedicatedServers(minutes(new Date(), 15));
    expect(await Notification.countDocuments({})).toBe(0);
    await saveSchedule(owner, id, { alerts: { enabled: true, email: false } });
    await down(minutes(new Date(), 30));
    expect(await Notification.countDocuments({})).toBe(1);
    expect(mail).not.toHaveBeenCalled();
  });
  it("says nothing when the owner stopped it", async () => {
    await stopServer(owner, id);
    await down(new Date());
    expect(await Notification.countDocuments({})).toBe(0);
  });
  it("restarts a server that stopped answering, at most once an hour", async () => {
    const now = new Date();
    const freeze = () => { rooms.get(id)!.unresponsiveSince = now.getTime() - 300_000; };
    freeze();
    await reconcileDedicatedServers(now);
    expect(host.calls.filter((c) => c !== "status")).toEqual(["stop", "start"]);
    expect(await ServerActivity.countDocuments({ detail: /stopped answering/ })).toBe(1);
    freeze();
    await reconcileDedicatedServers(minutes(now, 15));
    expect(host.calls.filter((c) => c === "stop")).toHaveLength(1);
  });
});
