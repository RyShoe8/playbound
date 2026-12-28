/**
 * Runs each server's schedule, and its daily world backup.
 *
 * This is the slow half of hosting upkeep: a world copy can take two minutes.
 * The hosting timer runs it after reconcile has answered, one job at a time,
 * and starts nothing new near the end of its time. Every job is claimed in the
 * database first, so two passes never do the same work.
 */
import dbConnect from "@/lib/db";
import CommunityServer from "@/lib/models/CommunityServer";
import CommunityServerProfile from "@/lib/models/CommunityServerProfile";
import { listManagedHostRooms } from "@/lib/gameHost/client";
import { managedQueryKind, queryManagedOccupancy } from "@/lib/communityHosting/playerQuery";
import { profileRecipeSlug } from "@/lib/communityHosting/profileRecipe";
import { authorizeServer, recordActivity, type Fail, type Permission } from "./access";
import { createBackup } from "./backups";
import { announce, canAnnounce } from "./control";
import { alertOwner } from "./ownerAlerts";
import { restartServer } from "./servers";
import { backUpWorldNow, backupRequiresStop, hasWorldBackups, wipeWorldNow } from "./worldBackups";
import { dueOccurrence, legacyTask, nextRun, parseSchedule, sameRun, type ScheduleAction, type ScheduleTask } from "./schedulePolicy";

/** The timer visits every 15 minutes, so a warning given on one visit is acted on at the next. */
const WARNING_MS = 10 * 60_000;
const DAY_MS = 24 * 3600_000;
const RETRY_MS = 3600_000;

const ACTION_PERMISSION: Record<ScheduleAction, Permission> = {
  restart: "server:restart", "world-backup": "server:create_backup", "configuration-backup": "server:create_backup", message: "server:console", wipe: "server:restore_backup",
};
const ACTION_NAME: Record<ScheduleAction, string> = {
  restart: "Restart", "world-backup": "World backup", "configuration-backup": "Setup backup", message: "Chat message", wipe: "New world",
};

type StoredTask = Omit<ScheduleTask, "id"> & {
  _id: unknown; changedAt?: Date | null; lastKey?: string | null; lastRunAt?: Date | null; result?: string | null;
  warnedKey?: string | null; warnedAt?: Date | null;
};
type ServerRow = NonNullable<Awaited<ReturnType<typeof CommunityServer.findOne>>>;

const plain = (t: StoredTask): ScheduleTask => ({
  id: String(t._id), enabled: t.enabled, action: t.action, hour: t.hour, minute: t.minute, days: [...t.days], whenBusy: t.whenBusy, message: t.message || "",
});

async function runtimeOf(server: ServerRow) {
  const profile = await CommunityServerProfile.findOne({ key: server.profileKey }).lean();
  return {
    recipe: profileRecipeSlug({ gameSlug: server.gameSlug, editionSlug: server.editionSlug, recipeSlug: profile?.recipeSlug }),
    queryKind: managedQueryKind(server.gameSlug, profile),
  };
}

export async function getSchedule(userId: string, serverId: string) {
  const auth = await authorizeServer(userId, serverId, "server:view");
  if ("error" in auth) return auth;
  const { server, role, permissions } = auth;
  const { recipe, queryKind } = await runtimeOf(server);
  const worlds = hasWorldBackups(recipe);
  const now = new Date();
  const stored: StoredTask[] = server.schedule?.tasks || [];
  const legacy = server.schedule ? null : legacyTask(server.maintenance);
  return {
    timeZone: server.schedule?.timeZone || (legacy ? "UTC" : null),
    tasks: legacy ? [{ ...legacy, nextRun: nextRun(legacy, "UTC", now), lastRunAt: null, result: null }] : stored.map((t) => ({
      ...plain(t), nextRun: nextRun(t, server.schedule.timeZone, now), lastRunAt: t.lastRunAt?.toISOString() || null, result: t.result || null,
    })),
    actions: (Object.keys(ACTION_PERMISSION) as ScheduleAction[]).filter((a) => a === "wipe" ? recipe === "rust" : a === "world-backup" ? worlds : a === "message" ? canAnnounce(server) : true),
    canWarn: canAnnounce(server),
    countsPlayers: Boolean(queryKind),
    worldBackups: worlds ? {
      automatic: server.worldBackups?.automatic !== false,
      restarts: backupRequiresStop(recipe, server.privateRuntime),
      lastAt: server.worldBackups?.lastAutomaticAt?.toISOString() || null,
      result: server.worldBackups?.lastResult || null,
    } : null,
    wipe: recipe === "rust" ? {
      canWipe: permissions.includes("server:restore_backup"), running: Boolean(server.wipe?.startedAt),
      lastAt: server.wipe?.lastAt?.toISOString() || null, result: server.wipe?.result || null,
    } : null,
    alerts: { enabled: server.alerts?.enabled !== false, email: server.alerts?.email !== false, canEdit: role === "owner" },
    status: 200 as const,
  };
}

/** Save any of the tab's three parts: { timeZone, tasks }, { worldBackups }, { alerts }. */
export async function saveSchedule(userId: string, serverId: string, input: unknown): Promise<{ ok: true } | Fail> {
  const auth = await authorizeServer(userId, serverId, "server:configure");
  if ("error" in auth) return auth;
  const { server, role, permissions } = auth;
  const body = (input && typeof input === "object" ? input : {}) as { tasks?: unknown; worldBackups?: { automatic?: unknown }; alerts?: { enabled?: unknown; email?: unknown } };
  const set: Record<string, unknown> = {};
  const log: string[] = [];

  if (body.alerts) {
    if (role !== "owner") return { error: "Only the owner can change their alerts.", status: 403 };
    if (typeof body.alerts.enabled !== "boolean" || typeof body.alerts.email !== "boolean") return { error: "Choose which alerts you want.", status: 400 };
    set["alerts.enabled"] = body.alerts.enabled;
    set["alerts.email"] = body.alerts.email;
  }
  if (body.worldBackups) {
    if (typeof body.worldBackups.automatic !== "boolean") return { error: "Turn daily world backups on or off.", status: 400 };
    if (!permissions.includes("server:create_backup")) return { error: "You don't have permission to change backups.", status: 403 };
    set["worldBackups.automatic"] = body.worldBackups.automatic;
    log.push(`Daily world backups ${body.worldBackups.automatic ? "on" : "off"}`);
  }
  if (body.tasks !== undefined) {
    const parsed = parseSchedule(body);
    if ("error" in parsed) return { error: parsed.error, status: 400 };
    const before = new Map<string, StoredTask>((server.schedule?.tasks || []).map((t: StoredTask) => [String(t._id), t]));
    const sameZone = server.schedule?.timeZone === parsed.timeZone;
    const { recipe } = await runtimeOf(server);
    const now = new Date();
    const tasks = [];
    for (const { id, ...task } of parsed.tasks) {
      const old = before.get(id);
      const unchanged = old && sameZone && sameRun(plain(old), { id, ...task });
      if (!old || JSON.stringify(plain(old)) !== JSON.stringify({ id, ...task })) {
        if (!permissions.includes(ACTION_PERMISSION[task.action])) return { error: "You don't have permission to schedule that.", status: 403 };
        if (task.action === "world-backup" && !hasWorldBackups(recipe)) return { error: "This game has no world to back up.", status: 400 };
        if (task.action === "wipe" && recipe !== "rust") return { error: "Only Rust servers can be wiped.", status: 400 };
        if ((task.action === "message" || task.whenBusy === "warn") && !canAnnounce(server)) return { error: "PlayBound can't send chat messages in this game.", status: 400 };
      }
      tasks.push({
        ...task, ...(old ? { _id: old._id } : {}), changedAt: unchanged ? old.changedAt : now,
        ...(unchanged ? { lastKey: old.lastKey, warnedKey: old.warnedKey, warnedAt: old.warnedAt } : {}),
        lastRunAt: old?.lastRunAt || null, result: old?.result || null,
      });
    }
    set.schedule = { timeZone: parsed.timeZone, tasks };
    // The old single window would otherwise run beside its replacement.
    set["maintenance.enabled"] = false;
    log.push(`${tasks.filter((t) => t.enabled).length} scheduled task(s) on`);
  }
  if (!Object.keys(set).length) return { error: "Nothing to save.", status: 400 };
  await CommunityServer.updateOne({ _id: server._id, ownerType: "user" }, { $set: set }, { runValidators: true });
  if (log.length) await recordActivity(server._id, { id: userId }, "maintenance_changed", log.join("; "));
  return { ok: true };
}

/** Start a wipe the owner asked for. `finish` does the slow part after the answer is sent. */
export async function requestWipe(userId: string, serverId: string, input: unknown): Promise<{ ok: true; finish: () => Promise<void> } | Fail> {
  const auth = await authorizeServer(userId, serverId, "server:restore_backup");
  if ("error" in auth) return auth;
  const { server } = auth;
  const body = (input && typeof input === "object" ? input : {}) as { action?: unknown; blueprints?: unknown; nextMap?: unknown };
  if (body.action !== "wipe" || typeof body.blueprints !== "boolean" || typeof body.nextMap !== "boolean") return { error: "Choose what to wipe.", status: 400 };
  if ((await runtimeOf(server)).recipe !== "rust") return { error: "Only Rust servers can be wiped.", status: 400 };
  const options = { blueprints: body.blueprints, nextMap: body.nextMap };
  return { ok: true, finish: async () => {
    const wiped = await wipeWorldNow(serverId, options).catch(() => ({ ok: false as const, reason: "The wipe did not finish." }));
    if (wiped.ok) await recordActivity(server._id, { id: userId }, "world_wiped", options.blueprints ? "Blueprints too" : "Blueprints kept");
    else await alertOwner(server, { key: `wipe-failed:${Date.now()}`, title: `${server.name}: the wipe failed`, body: `The new world was not made. ${wiped.reason}` });
  } };
}

/** Who is on right now: 0 means confirmed empty, null means nobody can say. */
async function playersOn(server: ServerRow, queryKind: string | null): Promise<{ running: boolean; players: number | null }> {
  const agent = await listManagedHostRooms();
  const room = agent.ok ? agent.rooms.find((r) => r.communityServerId === String(server._id) && r.status !== "pending") : null;
  if (!room) return { running: false, players: null };
  const occupancy = queryKind ? await queryManagedOccupancy({ queryKind, host: room.host, port: room.port, communityServerId: String(server._id) }).catch(() => null) : null;
  return { running: true, players: occupancy?.players ?? null };
}

async function runTask(serverId: string, taskId: string, now: Date) {
  const server = await CommunityServer.findOne({ _id: serverId, ownerType: "user" });
  const task: StoredTask | undefined = server?.schedule?.tasks?.find((t: StoredTask) => String(t._id) === taskId);
  const run = server && task ? dueOccurrence(task, server.schedule.timeZone, now) : null;
  if (!server || !task || !run) return;
  const mine = { _id: server._id, ownerType: "user", "schedule.tasks": { $elemMatch: { _id: task._id, enabled: true, lastKey: { $ne: run.key } } } };
  const note = (fields: Record<string, unknown>) => CommunityServer.updateOne(mine, { $set: Object.fromEntries(Object.entries(fields).map(([k, v]) => [`schedule.tasks.$.${k}`, v])) });
  const { recipe, queryKind } = await runtimeOf(server);
  const wanted = server.desiredState === "running";
  const interrupts = wanted && (task.action === "restart" || task.action === "wipe" || (task.action === "world-backup" && backupRequiresStop(recipe, server.privateRuntime)));

  if (!wanted && (task.action === "restart" || task.action === "message")) {
    await note({ lastKey: run.key, lastRunAt: now, result: "Skipped: the server was stopped." });
    return;
  }
  if (interrupts || task.action === "message") {
    const { running, players } = await playersOn(server, queryKind);
    if (!running) { await note({ result: "Waiting for the server to be online." }); return; }
    if (interrupts && players !== 0) {
      if (task.whenBusy !== "warn") {
        await note({ result: players === null ? "Waiting: this server can't say whether anyone is playing." : "Waiting for players to leave." });
        return;
      }
      if (task.warnedKey !== run.key) {
        const sent = await announce(server, task.action === "wipe" ? "This server gets a new map in about 15 minutes." : "This server restarts in about 15 minutes. Please get somewhere safe.").then(() => true, () => false);
        await note(sent ? { warnedKey: run.key, warnedAt: now, result: "Players were warned. Restarting soon." } : { result: "Waiting: the warning could not be sent." });
        return;
      }
      if (task.warnedAt && now.getTime() - task.warnedAt.getTime() < WARNING_MS) return;
    }
  }

  const claimed = await CommunityServer.updateOne(mine, { $set: { "schedule.tasks.$.lastKey": run.key, "schedule.tasks.$.lastRunAt": now, "schedule.tasks.$.result": "Running…" } });
  if (!claimed.modifiedCount) return;
  let result: string;
  try {
    if (task.action === "message") {
      await announce(server, task.message);
      result = "Message sent.";
    } else if (task.action === "configuration-backup") {
      const saved = await createBackup(String(server.ownerId), serverId, "Scheduled");
      if ("error" in saved) throw new Error(saved.error);
      result = "Setup saved.";
    } else if (task.action === "world-backup") {
      const saved = await backUpWorldNow(serverId);
      if (!saved.ok) throw new Error(saved.reason);
      await CommunityServer.updateOne({ _id: server._id }, { $set: { "worldBackups.lastAutomaticAt": now, "worldBackups.failures": 0 } });
      result = "World saved.";
    } else if (task.action === "wipe") {
      const wiped = await wipeWorldNow(serverId, { blueprints: false, nextMap: true });
      if (!wiped.ok) throw new Error(wiped.reason);
      result = "New world ready.";
    } else {
      const saved = await createBackup(String(server.ownerId), serverId, "Before scheduled restart");
      if ("error" in saved) throw new Error(saved.error);
      const restarted = await restartServer(String(server.ownerId), serverId);
      if ("error" in restarted) throw new Error(restarted.error);
      result = "Restarted.";
    }
  } catch (error) {
    result = `Failed: ${error instanceof Error ? error.message : "unknown error"}`;
    if (task.action === "wipe") await alertOwner(server, { key: `task-failed:${taskId}:${run.key}`, title: `${server.name}: the scheduled wipe failed`, body: `The new world was not made. ${result}` });
    if (task.action === "world-backup") await alertOwner(server, { key: `task-failed:${taskId}:${run.key}`, title: `${server.name}: world backup failed`, body: `The scheduled world backup did not finish. ${result}` });
  }
  await CommunityServer.updateOne({ _id: server._id, "schedule.tasks._id": task._id }, { $set: { "schedule.tasks.$.result": result.slice(0, 300) } });
  await recordActivity(server._id, { kind: "system" }, "maintenance_ran", `${ACTION_NAME[task.action]}: ${result}`);
}

/** One world backup a day for a server that was played since its last one, without anyone asking. */
async function runDailyWorldBackup(serverId: string, now: Date) {
  const server = await CommunityServer.findOne({ _id: serverId, ownerType: "user" });
  if (!server || server.worldBackups?.automatic === false) return;
  if (server.schedule?.tasks?.some((t: StoredTask) => t.enabled && t.action === "world-backup")) return;
  const last: Date | null = server.worldBackups?.lastAutomaticAt || null;
  const { recipe, queryKind } = await runtimeOf(server);
  if (!hasWorldBackups(recipe)) return;
  // A game that can't count players counts as played whenever it was online.
  const played: Date | null = queryKind ? server.lastOccupiedAt : server.lastReconciledAt;
  if (!played || (last && played <= last)) return;
  if (server.desiredState === "running" && backupRequiresStop(recipe, server.privateRuntime)) {
    // Only a confirmed empty server is briefly stopped for this.
    if ((await playersOn(server, queryKind)).players !== 0) return;
  }
  const claimed = await CommunityServer.updateOne(
    { _id: server._id, $or: [{ "worldBackups.lastAttemptAt": null }, { "worldBackups.lastAttemptAt": { $lte: new Date(now.getTime() - RETRY_MS) } }] },
    { $set: { "worldBackups.lastAttemptAt": now } });
  if (!claimed.modifiedCount) return;
  const saved = await backUpWorldNow(serverId);
  if (saved.ok) {
    await CommunityServer.updateOne({ _id: server._id }, { $set: { "worldBackups.lastAutomaticAt": now, "worldBackups.lastResult": "World saved.", "worldBackups.failures": 0 } });
    await recordActivity(server._id, { kind: "system" }, "world_backup_created", "Daily backup");
    return;
  }
  // An agent that has not been updated yet is ours to fix, not a failure to report.
  const failures = saved.unsupported ? 0 : (server.worldBackups?.failures || 0) + 1;
  await CommunityServer.updateOne({ _id: server._id }, { $set: { "worldBackups.lastResult": saved.reason.slice(0, 300), "worldBackups.failures": failures } });
  if (failures === 3) await alertOwner(server, {
    key: `backup-failed:${(last || new Date(0)).toISOString()}`, title: `${server.name}: world backups are failing`,
    body: `PlayBound has tried three times to back up this server's world and could not. ${saved.reason} The last good backup is ${last ? `from ${last.toISOString().slice(0, 10)}` : "none yet"}.`,
  });
}

export async function runScheduledWork(now = new Date(), budgetMs = 150_000) {
  await dbConnect();
  const started = Date.now();
  const timeLeft = () => Date.now() - started < budgetMs;
  let tasks = 0;
  const scheduled = await CommunityServer.find({ ownerType: "user", "schedule.tasks.enabled": true }).select({ schedule: 1 }).lean();
  for (const server of scheduled) for (const task of (server.schedule?.tasks || []) as StoredTask[]) {
    if (!dueOccurrence(task, server.schedule.timeZone, now)) continue;
    if (!timeLeft()) return { tasks, postponed: true };
    tasks += 1;
    await runTask(String(server._id), String(task._id), now).catch((error) => console.warn("[dedicated-hosting] scheduled task failed:", error instanceof Error ? error.message : error));
  }
  const dayAgo = new Date(now.getTime() - DAY_MS);
  const due = await CommunityServer.find({
    ownerType: "user", "worldBackups.automatic": { $ne: false },
    $and: [
      { $or: [{ "worldBackups.lastAutomaticAt": null }, { "worldBackups.lastAutomaticAt": { $lte: dayAgo } }] },
      { $or: [{ "worldBackups.lastAttemptAt": null }, { "worldBackups.lastAttemptAt": { $lte: new Date(now.getTime() - RETRY_MS) } }] },
    ],
  }).sort({ "worldBackups.lastAutomaticAt": 1 }).select({ _id: 1 }).lean();
  for (const server of due) {
    if (!timeLeft()) return { tasks, postponed: true };
    await runDailyWorldBackup(String(server._id), now).catch((error) => console.warn("[dedicated-hosting] daily world backup failed:", error instanceof Error ? error.message : error));
  }
  return { tasks, postponed: false };
}
