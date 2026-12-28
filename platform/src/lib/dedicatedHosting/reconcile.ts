/**
 * Keep customer servers where their owners asked them to be.
 *
 * Runs on the same VPS timer as the Community Server reconcile but separately
 * from it: that pass rotates, idles and downsizes free servers, and exits
 * early when automatic hosting is off. Paid servers stay up except for
 * games without an enforceable player cap after 30 verified empty minutes. A
 * server whose owner wants it online is restarted if its room is gone; one
 * they stopped is stopped; a subscription that can no longer run takes its
 * servers down; and slots follow the rooms that actually exist.
 */
import dbConnect from "@/lib/db";
import CommunityServer from "@/lib/models/CommunityServer";
import CommunityServerProfile from "@/lib/models/CommunityServerProfile";
import { profileRecipeSlug } from "@/lib/communityHosting/profileRecipe";
import DedicatedSubscription from "@/lib/models/DedicatedSubscription";
import DedicatedCapacityHold from "@/lib/models/DedicatedCapacityHold";
import { listManagedHostRooms, sendRoomCommand, stopManagedHostRoom } from "@/lib/gameHost/client";
import { managedQueryKind, queryManagedOccupancy } from "@/lib/communityHosting/playerQuery";
import { reconcileAllocations, releaseEndedPartySlots, releaseSlots, RUNNABLE_STATUSES } from "./entitlement";
import { launchRoom } from "./servers";
import { recordActivity } from "./access";
import { noteServerDown, noteServerUp } from "./ownerAlerts";
import { playerNames, recordPlayers } from "./playerHistory";
import { applyLiveState } from "./liveControl";
import { automaticBackups } from "./backups";
import { runMaintenance } from "./maintenance";
import { parseCurrentMap } from "@/lib/serverControl/rcon";
import { getServerSettingProfile } from "@/lib/serverControl/settings";
import {unitEnvelope} from "./resourceEnvelope";
import { getTier, slotCapEnforced } from "./tier";
import { reconcileDedicatedCapacityReservations } from "./reservations";
import { isPendingDedicatedProfile } from "./pendingGames";

const MAX_BACKOFF_MINUTES = 30;
const UNBOUNDED_IDLE_MS = 30 * 60_000;
const FROZEN_RETRY_MS = 60 * 60_000;

/** Never infer idleness from a failed/unknown player query. */
export function shouldStopUnboundedIdleServer(input: {
  capEnforced: boolean; players: number | null; lastOccupiedAt: Date | null; onlineSince: Date | null; now: Date;
}) {
  if (input.capEnforced || input.players !== 0 || !input.onlineSince) return false;
  const latestActivity = Math.max(input.onlineSince.getTime(), input.lastOccupiedAt?.getTime() || 0);
  return input.now.getTime() - latestActivity >= UNBOUNDED_IDLE_MS;
}

export async function reconcileDedicatedServers(now = new Date()) {
  await dbConnect();
  // Parties on a plan's slots give them back when they end, whatever ended them.
  await releaseEndedPartySlots().catch((error) => {
    console.warn("[dedicated-hosting] party slot release failed:", error instanceof Error ? error.message : error);
  });
  await reconcileDedicatedCapacityReservations(now).catch((error) => {
    // The subscription is still counted directly by inventory and free-hosting
    // reservation logic. A mirror write failure must not stop paid recovery.
    console.warn("[dedicated-hosting] reservation reconciliation failed:", error instanceof Error ? error.message : error);
  });
  const agent = await listManagedHostRooms();
  if (!agent.ok) return { action: "waiting", reason: agent.error };
  const rooms = new Map(agent.rooms.filter((r) => r.communityServerId).map((r) => [r.communityServerId!, r]));

  const servers = await CommunityServer.find({
    ownerType: "user",
    $or: [{ desiredState: "running" }, { slotsHeld: true }, { runtimeState: { $in: ["running", "pending"] } }, { "maintenance.enabled": true, "maintenance.action": "configuration-backup" }],
  });
  if (!servers.length) {
    await reconcileAllocations();
    return { action: "idle" };
  }
  const subIds = [...new Set(servers.map((s) => String(s.dedicatedSubscriptionId)))];
  const subs = await DedicatedSubscription.find({ _id: { $in: subIds } }).lean();
  const subById = new Map(subs.map((s) => [String(s._id), s]));
  const profiles = await CommunityServerProfile.find({ key: { $in: [...new Set(servers.map((s) => s.profileKey))] } }).lean();
  const profileByKey = new Map(profiles.map((p) => [p.key, p]));
  const tiers=new Map<string,Awaited<ReturnType<typeof getTier>>>();
  for(const sub of subs)if(!tiers.has(sub.tier))tiers.set(sub.tier,await getTier(sub.tier));

  let recovered = 0;
  let stopped = 0;
  for (const server of servers) {
    const id = String(server._id);
    const room = rooms.get(id);
    const sub = subById.get(String(server.dedicatedSubscriptionId));
    const runnable = Boolean(sub && (RUNNABLE_STATUSES as readonly string[]).includes(String(sub.status)));
    const planned = isPendingDedicatedProfile(server.profileKey);
    const wantOnline = server.desiredState === "running" && runnable && !tiers.get(sub?.tier)?.startsDisabled && !planned;

    if (!wantOnline) {
      server.downSince = null;
      server.downAlertedAt = null;
      if (room) {
        const res = await stopManagedHostRoom(id);
        if (!res.ok) continue; // Try again next pass; keep the slots until the room is gone.
      }
      // Only a stop PlayBound decided is logged here; an owner's stop was logged when they asked.
      const forced = server.desiredState === "running";
      if (forced) {
        server.desiredState = "stopped";
        server.decisionReason = planned ? "GAME_NOT_READY" : runnable ? "STARTS_DISABLED" : "SUBSCRIPTION_INACTIVE";
      }
      server.runtimeState = "stopped";
      server.playerCount = null;
      server.host = null;
      server.port = null;
      server.steamServerId = null;
      server.onlineSince = null;
      await server.save();
      await releaseSlots(id);
      if (runnable && server.maintenance?.enabled && server.maintenance.action === "configuration-backup") await runMaintenance(id, now).catch(error => {
        console.warn("[dedicated-hosting] scheduled backup failed:", error instanceof Error ? error.message : error);
      });
      if (forced) {
        await recordActivity(server._id, { kind: "system" }, "server_stopped", planned ? "This game is not ready for Dedicated hosting" : runnable ? "Server starts are paused" : "Hosting subscription is not active");
      }
      stopped += 1;
      continue;
    }

    // The agent saw this game answer and then go silent for minutes. Once an hour at
    // most, so a game that cannot recover is left for the owner to look at.
    if (room?.unresponsiveSince && (!server.frozenRestartAt || now.getTime() - server.frozenRestartAt.getTime() > FROZEN_RETRY_MS)) {
      const result = await stopManagedHostRoom(id);
      if (!result.ok) continue;
      const launched = await launchRoom(server);
      server.frozenRestartAt = now;
      server.runtimeState = launched.status === "failed" ? "failed" : "pending";
      server.health = "unhealthy";
      server.playerCount = null;
      server.decisionReason = "FROZEN";
      server.downSince = now;
      await server.save();
      await recordActivity(server._id, { kind: "system" }, "server_recovered", `The game stopped answering at ${new Date(room.unresponsiveSince).toISOString().slice(11, 16)} UTC; restarting it`);
      recovered += 1;
      continue;
    }

    if (room) {
      const profile = profileByKey.get(server.profileKey);
      const capEnforced = slotCapEnforced(profileRecipeSlug({ gameSlug: server.gameSlug, editionSlug: server.editionSlug, recipeSlug: profile?.recipeSlug }));
      const queryKind = managedQueryKind(server.gameSlug, profile);
      const occupancy = queryKind
        ? await queryManagedOccupancy({ queryKind, host: room.host, port: room.port, communityServerId: id }).catch(() => null)
        : null;
      // Require a continuous run of confirmed zero-player samples.
      if(!server.stopWhenEmpty || occupancy?.players!==0 || server.runtimeId!==room.roomId ||
        !server.playerCountCheckedAt || now.getTime()-server.playerCountCheckedAt.getTime()>15*60000)server.emptySince=null;
      if(server.stopWhenEmpty && occupancy?.players===0 && !server.emptySince)server.emptySince=now;
      if ((server.emptySince && now.getTime()-server.emptySince.getTime()>=UNBOUNDED_IDLE_MS) || shouldStopUnboundedIdleServer({
        capEnforced, players: occupancy?.players ?? null,
        lastOccupiedAt: server.lastOccupiedAt,
        onlineSince: server.runtimeId === room.roomId ? server.onlineSince : now,
        now,
      })) {
        const result = await stopManagedHostRoom(id);
        if (!result.ok) continue;
        server.desiredState = "stopped";
        server.runtimeState = "stopped";
        server.decisionReason = "IDLE_30_MINUTES";
        server.playerCount = 0;
        server.host = null;
        server.port = null;
        server.steamServerId = null;
        server.onlineSince = null;
        await server.save();
        await releaseSlots(id);
        await recordActivity(server._id, { kind: "system" }, "server_stopped", "No players for 30 minutes");
        stopped += 1;
        continue;
      }
      if (server.runtimeId !== room.roomId) server.onlineSince = now;
      server.runtimeId = room.roomId;
      server.host = room.host;
      server.port = room.port;
      server.steamServerId = room.join?.kind === "steam" ? room.join.serverId : null;
      server.runtimeState = room.join?.kind === "steam" && !room.join.serverId ? "pending" : "running";
      server.playerCount = occupancy?.players ?? null;
      server.bots = occupancy?.bots ?? null;
      server.maxPlayerCount = capEnforced ? server.allocatedSlots : null;
      server.health = occupancy ? "healthy" : "unknown";
      const countedBefore = server.playerCountCheckedAt;
      server.playerCountCheckedAt = occupancy ? now : null;
      if ((occupancy?.players ?? 0) > 0) server.lastOccupiedAt = now;
      await noteServerUp(server);
      server.recoveryAttempts = 0;
      server.nextRecoveryAt = null;
      server.lastReconciledAt = now;
      // What it is playing, for listings and the public page.
      const channel = getServerSettingProfile(server.gameSlug)?.controlChannel;
      let status: Awaited<ReturnType<typeof sendRoomCommand>> | null = null;
      if (channel) {
        status = await sendRoomCommand(room.roomId, "status").catch(() => null);
        if (status?.ok) server.currentMap = parseCurrentMap(channel, status.response) || server.currentMap;
      }
      if (server.playerHistory?.enabled && occupancy?.players) {
        await recordPlayers(server._id, occupancy.players, playerNames(channel, status?.ok ? status.response : null), now, countedBefore)
          .catch((error) => console.warn("[dedicated-hosting] player history not saved:", error instanceof Error ? error.message : error));
      }
      // A new room has not had this server's bans and rotation yet.
      if (server.liveStateRoomId !== room.roomId && (await applyLiveState(server, room.roomId).catch(() => false))) {
        server.liveStateRoomId = room.roomId;
      }
      await server.save();
      if (server.maintenance?.enabled) await runMaintenance(id, now).catch((error) => {
        console.warn("[dedicated-hosting] maintenance failed:", error instanceof Error ? error.message : error);
      });
      continue;
    }

    if (agent.jobs[id]?.status === "pending") {
      server.runtimeState = "pending";
      // A first start can download for a long time. Only one that follows an outage counts as down.
      if (server.downSince) await noteServerDown(server, now);
      await server.save();
      continue;
    }

    // Wanted online, no room: it crashed or the host restarted. Bring it back, with backoff.
    await noteServerDown(server, now);
    if (server.nextRecoveryAt && server.nextRecoveryAt > now) { await server.save(); continue; }
    const attempts = (server.recoveryAttempts || 0) + 1;
    const result = await launchRoom(server);
    server.recoveryAttempts = attempts;
    server.nextRecoveryAt = new Date(now.getTime() + Math.min(2 ** attempts, MAX_BACKOFF_MINUTES) * 60_000);
    server.runtimeState = result.status === "failed" ? "failed" : "pending";
    server.health = "unhealthy";
    server.decisionReason = result.status === "failed" ? `RECOVERY_FAILED: ${result.error || "unknown"}` : "RECOVERING";
    await server.save();
    await recordActivity(server._id, { kind: "system" }, "server_recovered", result.status === "failed" ? `Restart attempt ${attempts} failed: ${result.error || "unknown"}` : `Server was down; restarting (attempt ${attempts})`);
    recovered += 1;
  }

  const fixed = await reconcileAllocations();
  const backups = await automaticBackups(now).catch((err) => {
    console.warn("[dedicated-hosting] automatic backups failed:", err instanceof Error ? err.message : err);
    return 0;
  });
  return { action: "reconciled", recovered, stopped, allocationFixes: fixed, backups };
}

/**
 * CPU/RAM owed to paid subscriptions in a region, whether or not their servers
 * are running. Automatic Community Servers get only what is left: paid
 * capacity is reserved capacity.
 */
export async function paidReservedEnvelope(regionKey: string): Promise<{ cpuCores: number; ramBytes: number }> {
  await dbConnect();
  const [subs, holds] = await Promise.all([DedicatedSubscription.find({ regionKey, status: { $in: ["active", "past_due", "suspended"] } })
    .select({ _id: 1, slotCapacity: 1, tier: 1, status: 1 })
    .lean(), DedicatedCapacityHold.find({ regionKey, state: "held", expiresAt: { $gt: new Date() } }).select({ slots: 1,tier:1 }).lean()]);
  if (!subs.length && !holds.length) return { cpuCores: 0, ramBytes: 0 };
  const suspendedIds = subs.filter((s) => s.status === "suspended").map((s) => s._id);
  const activeSuspendedRooms = suspendedIds.length ? await CommunityServer.find({
    regionKey, ownerType: "user", dedicatedSubscriptionId: { $in: suspendedIds },
    $or: [{ slotsHeld: true }, { runtimeState: { $in: ["pending", "running"] } }],
  }).select({ dedicatedSubscriptionId: 1 }).lean() : [];
  const activeSuspendedIds = new Set(activeSuspendedRooms.map((s) => String(s.dedicatedSubscriptionId)));
  const owedSubs = subs.filter((s) => s.status !== "suspended" || activeSuspendedIds.has(String(s._id)));
  const tiers=new Map<string,Awaited<ReturnType<typeof getTier>>>();
  let cpuCores=0,ramBytes=0;
  for(const item of [...owedSubs.map(s=>({tier:s.tier,slots:s.slotCapacity})),...holds]){
    const key=item.tier||"basic";
    if(!tiers.has(key))tiers.set(key,await getTier(key));
    const cost=unitEnvelope(tiers.get(key)!,item.slots);
    cpuCores+=cost.cpuCores;
    ramBytes+=cost.ramBytes;
  }
  return {cpuCores,ramBytes};
}
