/**
 * Schedules, daily world backups, down alerts and frozen servers, against a
 * real (in-memory) MongoDB. The game-host agent and the mail provider are faked.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

type Room = { roomId: string; host: string; port: number; communityServerId: string; gameSlug: string; unresponsiveSince?: number | null };
const host = vi.hoisted(() => ({
  rooms: new Map<string, unknown>(), calls: [] as string[], players: 0 as number | null, automatic: true, backupError: "", launchFails: false, spawns: 0, status: "", recipe: "", wipeError: "",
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
  sendRoomCommand: vi.fn(async (_room: string, command: string) => { if (command !== "status") host.calls.push(command); return { ok: true, response: command === "status" ? host.status : "" }; }),
  filesOnHost: vi.fn(async (_id: string, body: { action: string; blueprints?: boolean }) => {
    host.calls.push(`${body.action}:${Boolean(body.blueprints)}`);
    return host.wipeError ? { ok: false, error: host.wipeError } : { ok: true, data: {} };
  }),
  worldBackupOnHost: vi.fn(async (_id: string, body: { action: string; kind?: string }) => {
    if (body.action === "list") return { ok: true, backups: [], automatic: host.automatic };
    host.calls.push(`backup:${body.kind || "manual"}`);
    return host.backupError ? { ok: false, error: host.backupError } : { ok: true, backup: {} };
  }),
}));
vi.mock("@/lib/communityHosting/profileRecipe", async (original) => {
  const real = await original<typeof import("@/lib/communityHosting/profileRecipe")>();
  return { ...real, profileRecipeSlug: (p: Parameters<typeof real.profileRecipeSlug>[0]) => host.recipe || real.profileRecipeSlug(p) };
});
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
import { authorizeServer, grantAccess, listAccess, setRights } from "./access";
import { createBackup, listBackups, restoreBackup } from "./backups";
import { getInsights, saveInsights } from "./playerHistory";
import { ServerPlayerHour, ServerVisitor } from "@/lib/models/ServerPlayers";
import { reconcileDedicatedServers } from "./reconcile";
import { getMaintenance, saveMaintenance } from "./maintenance";
import { getSchedule, requestWipe, runScheduledWork, saveSchedule } from "./schedule";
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
  Object.assign(host, { status: "", recipe: "", wipeError: "", players: 0, automatic: true, backupError: "", launchFails: false });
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

describe("wipes", () => {
  const wipe = { action: "wipe", blueprints: true, nextMap: true };
  const run = async () => { const r = await requestWipe(owner, id, wipe); if ("error" in r) throw new Error(r.error); await r.finish(); };
  const steps = () => host.calls.filter((c) => c !== "status");
  beforeEach(() => { host.recipe = "rust"; });
  it("backs up, wipes and starts again on the next map", async () => {
    await run();
    expect(steps()).toEqual(["stop", "backup:automatic", "rust-wipe:true", "start"]);
    const server = await load();
    expect(server.settings.mapChoice).toBe("20262");
    expect(server.wipe).toMatchObject({ startedAt: null, result: "New world ready." });
  });
  it("keeps the old world when it could not be backed up, and tells the owner", async () => {
    host.backupError = "disk full";
    await run();
    expect(steps()).toEqual(["stop", "backup:automatic", "start"]);
    expect((await load()).settings?.mapChoice).toBeUndefined();
    expect(await Notification.countDocuments({ userId: owner })).toBe(1);
  });
  it("starts the server again when the wipe itself fails", async () => {
    host.wipeError = "no";
    await run();
    expect(steps().at(-1)).toBe("start");
    expect((await load()).wipe).toMatchObject({ startedAt: null, result: "Failed: no" });
  });
  it("runs from the schedule, keeping blueprints", async () => {
    expect(await save(task({ action: "wipe" }))).toEqual({ ok: true });
    await runScheduledWork(four());
    expect(steps()).toEqual(["stop", "backup:automatic", "rust-wipe:false", "start"]);
  });
  it("is only for Rust, and only for people who may replace the world", async () => {
    await grantAccess(id, owner, "Admin", "moderator");
    await setRights(id, owner, admin, ["server:configure", "server:restart"]);
    expect(await requestWipe(admin, id, wipe)).toMatchObject({ status: 403 });
    expect(await saveSchedule(admin, id, { timeZone: "UTC", tasks: [task({ action: "wipe" })] })).toMatchObject({ status: 403 });
    host.recipe = "";
    expect(await requestWipe(owner, id, wipe)).toMatchObject({ status: 400 });
    expect(await save(task({ action: "wipe" }))).toMatchObject({ status: 400 });
  });
});

describe("player history", () => {
  const row = (n: number, name: string, address: string) => `#${n}  ${name}   5   12:30\n   ${address}\n`;
  beforeEach(async () => { await ServerPlayerHour.deleteMany({}); await ServerVisitor.deleteMany({}); });
  const visit = async (at: Date, count: number, ...names: string[]) => {
    host.players = count;
    host.status = names.map((n, i) => row(i + 1, n, "9.9.9.9:26000")).join("") + row(9, "[BOT]Eureka", "botclient");
    await reconcileDedicatedServers(at);
  };
  it("collects nothing until it is turned on", async () => {
    await visit(new Date(), 2, "Ann", "Bo");
    expect(await ServerPlayerHour.countDocuments({}) + await ServerVisitor.countDocuments({})).toBe(0);
  });
  it("adds up time, visits and people, without bots or addresses, and deletes it all when turned off", async () => {
    expect(await saveInsights(owner, id, true)).toEqual({ ok: true });
    // Starts on the hour, so the three counts share a row.
    const from = new Date(Math.floor(Date.now() / 3600_000) * 3600_000 - 6 * 3600_000);
    await visit(from, 1, "Ann");
    await visit(minutes(from, 15), 2, "Ann", "Bo");
    await visit(minutes(from, 30), 2, "Ann", "Bo");
    await visit(minutes(from, 45), 0);
    await visit(minutes(from, 240), 1, "Ann");
    const seen = await getInsights(owner, id);
    if ("error" in seen) throw new Error(seen.error);
    expect(seen.hours).toEqual([{ at: from.toISOString(), peak: 2, minutes: 60 }, expect.objectContaining({ peak: 1, minutes: 0 })]);
    expect(seen.players).toEqual([expect.objectContaining({ name: "Ann", minutes: 30, visits: 2 }), expect.objectContaining({ name: "Bo", minutes: 15, visits: 1 })]);
    expect(seen).toMatchObject({ playerCount: 2, newPlayers: 2, names: true });
    expect(JSON.stringify(await ServerVisitor.find({}).lean())).not.toContain("9.9.9.9");
    await saveInsights(owner, id, false);
    expect(await ServerPlayerHour.countDocuments({}) + await ServerVisitor.countDocuments({})).toBe(0);
  });
  it("is hidden from people without the right", async () => {
    await grantAccess(id, owner, "Admin", "moderator");
    expect(await getInsights(admin, id)).toMatchObject({ canEdit: false });
    expect(await saveInsights(admin, id, true)).toMatchObject({ status: 403 });
    await setRights(id, owner, admin, ["server:start"]);
    expect(await getInsights(admin, id)).toMatchObject({ status: 403 });
  });
});

describe("rights per person", () => {
  const allowed = async (p: Parameters<typeof authorizeServer>[2]) => !("error" in await authorizeServer(admin, id, p));
  it("gives one person exactly what was chosen, and the role's rights again on reset", async () => {
    await grantAccess(id, owner, "Admin", "moderator");
    expect([await allowed("server:kick_players"), await allowed("server:restart")]).toEqual([true, false]);
    expect(await setRights(id, owner, admin, ["server:restart"])).toEqual({ ok: true });
    expect([await allowed("server:view"), await allowed("server:kick_players"), await allowed("server:restart")]).toEqual([true, false, true]);
    expect((await listAccess(await load())).at(-1)).toMatchObject({ custom: true, rights: ["server:restart"] });
    await setRights(id, owner, admin, []);
    expect([await allowed("server:view"), await allowed("server:restart")]).toEqual([true, false]);
    await setRights(id, owner, admin, null);
    expect([await allowed("server:kick_players"), await allowed("server:restart")]).toEqual([true, false]);
  });
  it("never hands out ownership, and only the owner hands out rights", async () => {
    await grantAccess(id, owner, "Admin", "administrator");
    for (const right of ["server:delete", "server:manage_access", "server:manage_subscription", "nonsense"]) expect(await setRights(id, owner, admin, [right])).toMatchObject({ status: 400 });
    expect(await setRights(id, owner, admin, "")).toMatchObject({ status: 400 });
    expect(await setRights(id, admin, admin, ["server:console"])).toMatchObject({ status: 403 });
    // Even a stored value that should not be there gives nothing.
    await CommunityServer.updateOne({ _id: id }, { $set: { "access.0.permissions": ["server:delete"] } });
    expect(await allowed("server:delete")).toBe(false);
  });
  it("limits what someone can schedule", async () => {
    await grantAccess(id, owner, "Admin", "administrator");
    await setRights(id, owner, admin, ["server:configure"]);
    expect(await saveSchedule(admin, id, { timeZone: "UTC", tasks: [task()] })).toMatchObject({ status: 403 });
    expect(await saveSchedule(admin, id, { worldBackups: { automatic: false } })).toMatchObject({ status: 403 });
  });
  it("survives a setup backup and restore", async () => {
    await grantAccess(id, owner, "Admin", "moderator");
    await setRights(id, owner, admin, ["server:restart"]);
    await createBackup(owner, id);
    await setRights(id, owner, admin, null);
    const list = await listBackups(owner, id);
    if ("error" in list) throw new Error(list.error);
    await restoreBackup(owner, id, list.backups[0].id);
    expect(await allowed("server:restart")).toBe(true);
  });
});
