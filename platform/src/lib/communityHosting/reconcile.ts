import communityBots from "../../../game-host/communityBots.json";
import { serverCapacity } from "@/lib/gameHost/serverCapacity";
import { knownRecipePlayerLimit, recipePlayerLimit } from "@/lib/gameHost/playerLimits";
import { randomUUID } from "node:crypto";
import dbConnect from "@/lib/db";
import CommunityHostingConfig from "@/lib/models/CommunityHostingConfig";
import CommunityHostingLease from "@/lib/models/CommunityHostingLease";
import CommunityServerProfile from "@/lib/models/CommunityServerProfile";
import CommunityServer from "@/lib/models/CommunityServer";
import CapacityReservation from "@/lib/models/CapacityReservation";
import PlatformEvent from "@/lib/models/PlatformEvent";
import AutomatedEventConfig from "@/lib/models/AutomatedEventConfig";
import { fetchGameHostHealth, fetchGameHostMetrics, listManagedHostRooms, requestManagedHostRoom, stopManagedHostRoom } from "@/lib/gameHost/client";
import {inspectRecipe,readyRecipes} from "@/lib/gameHost/readiness";
import { loadRotationCatalog } from "./loadRotationCatalog";
import { canRetireEmptyServer, canScaleDownEmptyServer, paidScaleDownRank, placementDecision, runningReservationEnvelope, type ResourceEnvelope } from "./capacity";
import { managedQueryKind, QUERY_BY_GAME, queryManagedOccupancy, expectedRegistryMod } from "./playerQuery";
import { recordResourceSample } from "./samples";
import { recordPopulationReading } from "./population";
import { rotationPriority } from "./rotation";
import { reservationUpsertUpdate } from "./reservationUpdate";
import { saveEvent } from "@/lib/telemetry/server/saveEvent";
import { paidReservedEnvelope } from "@/lib/dedicatedHosting/reconcile";

export const DEFAULT_COMMUNITY_SERVER_ENVELOPE: ResourceEnvelope = {
  cpuCores: 1.0,
  ramBytes: 1536 * 1024 * 1024, // 1.5 GB default baseline
};

const HEAVY_GAME_ENVELOPES: Record<string, ResourceEnvelope> = {
  "monster-hunter-frontier": { cpuCores: 2, ramBytes: 2048 * 1024 * 1024 },
  "renegade-x": { cpuCores: 2, ramBytes: 8192 * 1024 * 1024 },
  firestorm: { cpuCores: 2, ramBytes: 6144 * 1024 * 1024 },
  "arma-3": { cpuCores: 2, ramBytes: 4096 * 1024 * 1024 },
  // Live-test reservation, including the observed Unity startup peak and headroom.
  "aneurism-iv": { cpuCores: 3, ramBytes: 3072 * 1024 * 1024 },
  "counter-strike-2": { cpuCores: 2.0, ramBytes: 2560 * 1024 * 1024 },
  "morrowind": { cpuCores: 1.5, ramBytes: 2048 * 1024 * 1024 },
  "veloren": { cpuCores: 1.5, ramBytes: 2048 * 1024 * 1024 },
  "team-fortress-2": { cpuCores: 1.5, ramBytes: 2048 * 1024 * 1024 },
};

// Only recipes with a server-enforced admission limit belong here. Reporting a
// cap for another engine without enforcing it would mislead hosts and players.
export const PLAYER_LIMIT_RECIPES = new Set([
  "rust", "7-days-to-die", "project-zomboid", "satisfactory", "palworld", "ark-survival-evolved", "ark-survival-ascended", "enshrouded",
  "valheim",
  "monster-hunter-frontier",
  "renegade-x",
  "firestorm",
  "arma-3",
  "arma-cold-war-assault-remastered",
  "aneurism-iv",
  "counter-strike-2", "hypersomnia", "luanti", "morrowind", "teeworlds", "openttd",
  "assaultcube", "medal-of-honor-allied-assault", "warzone-2100", "bzflag", "mindustry", "hurry-curry", "deus-ex-goty-edition",
  "supertuxkart", "xonotic", "openarena", "openspades", "unreal-tournament", "fistful-of-frags", "no-more-room-in-hell", "star-wars-jedi-knight-ii", "0-ad", "0ad", "bombsquad",
  "wolfenstein-enemy-territory", "team-fortress-2", "tf2-classified", "unvanquished",
  "hedgewars", "freedoom", "veloren", "freeciv",
  // Paid Dedicated plan games (game-host/dedicatedRecipes.js).
  "battlefield-1942-anthology", "soldier-of-fortune-platinum-edition", "counter-strike-source", "goldeneye-source", "open-fortress", "terraria", "unturned", "rimworld-together", "core-keeper", "vintage-story", "factorio", "necesse", "dont-starve-together", "barotrauma", "trackmania", "quake-ii-original", "red-eclipse", "battlefield-1943-reborn",
]);

const BOT_FILL_RECIPES = new Set(Object.keys(communityBots.fill));

/** Bots to fill a server to: a share of its slots, always leaving one free for a person. */
export function botFillFor(maxPlayers: number, percent: number | undefined) {
  const pct = Math.max(0, Math.min(100, percent ?? 0));
  return Math.min(maxPlayers - 1, Math.round((pct / 100) * maxPlayers));
}

function supportedSize(recipe: string, requested: number) {
  // The stock Valheim server has no adjustable slot setting.
  if (recipe === "valheim") return knownRecipePlayerLimit(recipe)!;
  // Reborn rounds gaps UP. Never exceed the selected community default.
  if (recipe === "battlefield-1943-reborn" && requested > 24 && requested < 64) {
    return requested >= 32 ? 32 : 24;
  }
  return requested;
}

export function communitySlotOptions(recipe: string, cap: number | null) {
  if (cap == null) return [];
  return Array.from({ length: cap - 1 }, (_, index) => index + 2)
    .filter(size => supportedSize(recipe, size) === size);
}

export function communitySlotCap(recipeSlug: string, gameMaxPlayers?: number | null) {
  if (!PLAYER_LIMIT_RECIPES.has(recipeSlug)) return null;
  const reviewed = serverCapacity(recipeSlug);
  if (reviewed) return reviewed.communityMax;
  const recipeCap = knownRecipePlayerLimit(recipeSlug);
  const gameCap = gameMaxPlayers != null && Number.isSafeInteger(gameMaxPlayers) && gameMaxPlayers >= 2
    ? gameMaxPlayers : null;
  if (gameCap === null && recipeCap === null) return null;
  return Math.min(64, gameCap ?? Infinity, recipeCap ?? Infinity);
}

export function managedRoomSettings(
  recipeSlug: string,
  config: { maxPlayersPerServer?: number; botFillPercent?: number },
  profile?: { maxPlayersOverride?: number | null; gameMaxPlayers?: number | null } | null
): { maxPlayers: number; botFill?: number } | undefined {
  if (!PLAYER_LIMIT_RECIPES.has(recipeSlug)) return undefined;
  // Keep unverified games on the global default until their maximum is known.
  const cap = communitySlotCap(recipeSlug, profile?.gameMaxPlayers);
  const override = profile?.maxPlayersOverride;
  const maxPlayers = supportedSize(recipeSlug, Math.min(cap ?? 64, cap !== null && override != null && Number.isInteger(override) && override >= 2
    ? override : config.maxPlayersPerServer ?? 16));
  const botPercent = config.botFillPercent !== undefined ? config.botFillPercent : 50;
  return BOT_FILL_RECIPES.has(recipeSlug)
    ? { maxPlayers, botFill: botFillFor(maxPlayers, botPercent) }
    : { maxPlayers };
}

// These binaries only run under the agent's isolated room identity.
// Use the same allocation that the scheduler reserves for this community room.
export function communityIsolation(recipe: string, envelope?: { cpuCores?: number; ramBytes?: number } | null) {
  if (recipe !== "unreal-tournament" && recipe !== "fistful-of-frags" && recipe !== "tf2-classified") return {};
  const limits = getEffectiveEnvelope(envelope, recipe);
  return {
    customerOwned: true,
    identityProfile: `${recipe}-unix-v1`,
    resourceLimits: { cpuMillis: Math.ceil(limits.cpuCores * 1000), memoryMiB: Math.ceil(limits.ramBytes / 1048576) },
  } as const;
}

export function hasSettingsDrift(
  desiredSettings: { maxPlayers: number; botFill?: number } | undefined,
  roomSettings: Record<string, unknown> | undefined,
  serverSettings: Record<string, unknown> | undefined,
  serverMaxPlayerCount?: number | null
): boolean {
  if (!desiredSettings) return false;
  const currentMax = typeof roomSettings?.maxPlayers === "number"
    ? roomSettings.maxPlayers
    : (typeof serverSettings?.maxPlayers === "number"
        ? serverSettings.maxPlayers
        : (typeof serverMaxPlayerCount === "number" ? serverMaxPlayerCount : null));
  const currentBotFill = typeof roomSettings?.botFill === "number"
    ? roomSettings.botFill
    : (typeof serverSettings?.botFill === "number"
        ? serverSettings.botFill
        : 0);

  const maxPlayersDrift = currentMax !== null && currentMax !== desiredSettings.maxPlayers;
  const botFillDrift = desiredSettings.botFill !== undefined && currentBotFill !== desiredSettings.botFill;
  return maxPlayersDrift || botFillDrift;
}

/** Distinguish a missing agent setting from a server that accepted it but spawned no bots. */
export function botFillIssue(
  desiredFill: number | undefined,
  roomSettings: Record<string, unknown> | undefined,
  actualBots: number | null,
  roomStartedAt: number | undefined,
  now: Date
): "BOT_FILL_NOT_APPLIED" | "BOT_FILL_INACTIVE" | null {
  if (!desiredFill || actualBots === null) return null;
  if (typeof roomSettings?.botFill !== "number") return "BOT_FILL_NOT_APPLIED";
  if (roomSettings.botFill !== desiredFill || actualBots > 0) return null;
  // OpenMOHAA may spend time building navigation data after its port opens.
  // Wait for a settled room before reporting a broken fill as unhealthy.
  if (!roomStartedAt || now.getTime() - roomStartedAt < 5 * 60_000) return null;
  return "BOT_FILL_INACTIVE";
}

/**
 * The size a server is charged against the automatic-hosting budget.
 *
 * Recorded envelopes are already conservative: samples.ts pads CPU x1.5 (min
 * 0.25 cores) and RAM x1.3, and keeps the maximum ever observed. This used to
 * discard anything at or below 0.25 cores / 512 MB as a "dummy", which is
 * exactly what most real measurements are, and several callers omitted the
 * sample count, so every server was charged the 1 core / 1.5 GB fallback and
 * five idle servers "filled" a 4-core budget on a 5%-busy VPS.
 *
 * Now a measured envelope is used as recorded, with small floors. Games whose
 * load grows sharply with players keep half their heavy baseline as a CPU
 * floor. Only the exact legacy placeholder (0.25 cores and 512 MB) or no data
 * falls back to the defaults. The live CPU/RAM safety limits still apply.
 */
export function getEffectiveEnvelope(
  envelope?: { cpuCores?: number; ramBytes?: number } | null,
  gameSlug?: string,
  sampleCount?: number,
  phase: "startup" | "running" = "startup"
): ResourceEnvelope {
  const heavy = gameSlug ? HEAVY_GAME_ENVELOPES[gameSlug] : undefined;
  const fallback = heavy || DEFAULT_COMMUNITY_SERVER_ENVELOPE;
  const cpu = Number(envelope?.cpuCores);
  const ram = Number(envelope?.ramBytes);
  // New or occupied ANEURISM runtimes retain their measured startup peak.
  if (gameSlug === "aneurism-iv" && (phase === "startup" || (sampleCount || 0) < 3)) return {
    cpuCores: Math.max(fallback.cpuCores, Number.isFinite(cpu) ? cpu : 0),
    ramBytes: Math.max(fallback.ramBytes, Number.isFinite(ram) ? ram : 0),
  };
  const legacyPlaceholder = cpu === 0.25 && ram === 512 * 1024 * 1024;
  if (!Number.isFinite(cpu) || cpu <= 0 || !Number.isFinite(ram) || ram <= 0 || legacyPlaceholder) {
    return fallback;
  }
  return {
    cpuCores: Math.max(cpu, heavy ? heavy.cpuCores / 2 : 0.25),
    ramBytes: Math.max(ram, 256 * 1024 * 1024),
  };
}

/** Startup peaks reserve placement capacity, not a permanent idle allowance. */
export function communityRuntimeReservation(
  profile: { envelope?: { cpuCores?: number; ramBytes?: number }; sampleCount?: number } | null | undefined,
  room: { gameSlug: string; processStartedAt?: number; resources?: { available: boolean; cpuCores?: number | null; rssBytes?: number } },
  players: number | null,
  now: Date
): ResourceEnvelope {
  const settled = room.processStartedAt != null && now.getTime() - room.processStartedAt >= 5 * 60_000;
  const baseline = getEffectiveEnvelope(profile?.envelope, room.gameSlug, profile?.sampleCount,
    settled && players === 0 ? "running" : "startup");
  return runningReservationEnvelope({ baseline, players: settled ? players : null, observed: room.resources });
}

const LEASE_MS = 2 * 60_000;

/**
 * Wait before rotation retries a game whose last start failed: 30 minutes,
 * doubling to 8 hours. Without it, one broken game was started and stopped on
 * every pass, taking capacity from games that work.
 */
export function startRetryDelayMs(failures: number) {
  return Math.min(8 * 60, 30 * 2 ** (Math.max(1, failures) - 1)) * 60_000;
}

function noteFailedStart(server: { startFailures?: number | null; retryStartAt?: Date | null }, now: Date) {
  server.startFailures = (server.startFailures || 0) + 1;
  server.retryStartAt = new Date(now.getTime() + startRetryDelayMs(server.startFailures));
}

export function isAutomaticHostingCandidate(profile: { key: string; gameSlug: string; recipeSlug?: string; enabled: boolean; queryVerified?: boolean; queryKind?: string }) {
  if (!profile.enabled) return false;
  // One base-game identity shares the operator's Steam token. The normal real
  // player query now applies; no query-free enrollment exception is needed.
  if (profile.gameSlug === "aneurism-iv" && profile.key !== "aneurism-iv:base") return false;
  return Boolean((profile.queryVerified && profile.queryKind && profile.queryKind !== "none") || QUERY_BY_GAME[profile.recipeSlug || profile.gameSlug]);
}

// These methods are selected by the actual hosted game, then recorded on the
// profile only after a live response. A running process alone is not proof.

export function installationPaused(reason?: string | null) {
  return reason === "Shared installation maintenance is queued or running; new starts are paused";
}

async function recordHostingAction(event: string, server: { gameSlug: string; editionSlug?: string | null; profileKey: string; name?: string }, reason?: string | null) {
  try {
    if (event === "community_server_failed" && installationPaused(reason)) {
      event = "community_server_maintenance_wait";
      reason = "INSTALLATION_MAINTENANCE";
    }
    await saveEvent({ event, properties: {
      source: "website", area: "hosting", gameSlug: server.gameSlug,
      editionSlug: server.editionSlug || null, profileKey: server.profileKey,
      serverName: server.name || null,
      ...(reason ? { code: reason.slice(0, 80), message: reason.slice(0, 500), phase: "reconcile" } : {}),
    } });
  } catch (error) {
    // Observability must never change whether a server starts or stops.
    console.warn("[community-hosting] telemetry unavailable:", error instanceof Error ? error.message : error);
  }
}

async function acquireLease(now: Date): Promise<string | null> {
  const owner = randomUUID();
  try {
    const result = await CommunityHostingLease.findOneAndUpdate(
      { key: "fleet", $or: [{ leaseUntil: { $lt: now } }, { leaseUntil: null }] },
      { $set: { leaseUntil: new Date(now.getTime() + LEASE_MS), owner }, $setOnInsert: { key: "fleet" } },
      { returnDocument: "after", upsert: true }
    );
    return result?.owner === owner ? owner : null;
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) return null;
    throw error;
  }
}

export async function reserveEvent(event:{_id:unknown;startsAt:Date;endsAt?:Date|null},profile:{key:string;gameSlug:string;envelope?:{cpuCores?:number;ramBytes?:number}},regionKey:string,warmupHours:number,graceHours:number){
    const envelope = getEffectiveEnvelope(profile.envelope, profile.gameSlug);
    const sourceKey = `event:${event._id}`;

    const existingReservation = await CapacityReservation.findOne({ sourceKey }).select({ profileKey: 1, communityServerId: 1, state: 1 }).lean();
    const profileChanged = existingReservation && existingReservation.profileKey !== profile.key;
    const startsAt = new Date(event.startsAt);
    const endsAt = event.endsAt ? new Date(event.endsAt) : new Date(startsAt.getTime() + 2 * 3_600_000);
    await CapacityReservation.updateOne({ sourceKey }, reservationUpsertUpdate(
      existingReservation,
      profile.key,
      event._id,
      sourceKey,
      {
        profileKey: profile.key, regionKey, cpuCores: envelope.cpuCores,
        ramBytes: envelope.ramBytes,
        warmupAt: new Date(startsAt.getTime() - warmupHours * 3_600_000),
        protectedUntil: new Date(endsAt.getTime() + graceHours * 3_600_000),
      },
    ), { upsert: true });
    if(existingReservation?.communityServerId&&!profileChanged){
      await CommunityServer.updateOne({_id:existingReservation.communityServerId,linkedEventId:event._id},{$set:{protectedUntil:new Date(endsAt.getTime()+graceHours*3600000)}});
    }
    if (profileChanged && existingReservation.communityServerId) {
      await CommunityServer.updateOne(
        { _id: existingReservation.communityServerId, linkedEventId: event._id },
        { $set: { linkedEventId: null, protectedUntil: null } }
      );
    }
}

async function syncReservations(now: Date, regionKey: string, profiles: Array<{ key: string; gameSlug: string; editionSlug?: string | null; envelope?: { cpuCores?: number; ramBytes?: number } }>) {
  const expired = await CapacityReservation.find({ state: { $in: ["planned", "active"] }, protectedUntil: { $lt: now } }).select({ _id: 1, eventId: 1, communityServerId: 1 }).lean();
  for (const reservation of expired) {
    await CapacityReservation.updateOne({ _id: reservation._id }, { $set: { state: "released", decisionReason: "PROTECTION_ENDED" } });
    if (reservation.communityServerId) {
      await CommunityServer.updateOne({ _id: reservation.communityServerId, linkedEventId: reservation.eventId }, { $set: { linkedEventId: null, protectedUntil: null } });
    }
  }
  const nightly = await AutomatedEventConfig.findOne({ key: "global" }).select({ nightly: 1 }).lean();
  const warmupHours = nightly?.nightly?.warmupHours ?? 4;
  const graceHours = nightly?.nightly?.graceHours ?? 1;
  const events = await PlatformEvent.find({
    hostingMode: "hosted",
    eventType: { $in: ["party", "tournament", "campaign"] },
    startsAt: { $gte: new Date(now.getTime()-86400000), $lt: new Date(now.getTime() + 8 * 86_400_000) },
    status: { $nin: ["cancelled","completed","draft"] },
  }).select({ _id: 1, gameSlug: 1, editionSlug: 1, startsAt: 1, endsAt: 1 }).lean();
  const wanted = new Set<string>();
  for (const event of events) {
    if((event.endsAt?.getTime()??event.startsAt.getTime()+7200000)+graceHours*3600000<=now.getTime())continue;
    const profile = profiles.find((p) => p.gameSlug === event.gameSlug && (p.editionSlug || null) === (event.editionSlug || null));
    if (!profile) continue;
    wanted.add("event:"+event._id);
    await reserveEvent(event,profile,regionKey,warmupHours,graceHours);
  }
  const pending = await CapacityReservation.find({ state: { $in: ["planned", "active"] }, protectedUntil: { $gte: now } })
    .select({ sourceKey: 1, eventId: 1, communityServerId: 1, profileKey: 1 }).lean();
  for (const reservation of pending) {
    if (!wanted.has(reservation.sourceKey)) {
      const event = await PlatformEvent.findById(reservation.eventId).select({ status: 1, hostingMode:1, gameSlug: 1, editionSlug: 1 }).lean();
      const stillMatches = profiles.some((p) => p.key === reservation.profileKey && p.gameSlug === event?.gameSlug && (p.editionSlug || null) === (event?.editionSlug || null));
      if(event&&event.hostingMode!=="event"&&!["cancelled","draft","completed"].includes(event.status)&&!stillMatches){
        await CapacityReservation.updateOne({_id:reservation._id},{$set:{decisionReason:"PROFILE_NOT_VERIFIED"}});
        continue;
      }
      if (!event || event.hostingMode==="event" || ["cancelled","draft","completed"].includes(event.status)) {
        await CapacityReservation.updateOne({ _id: reservation._id }, { $set: { state: "released", decisionReason: !event || event.status === "cancelled" ? "EVENT_CANCELLED" : "PROFILE_CHANGED_OR_UNVERIFIED" } });
        if (reservation.communityServerId) {
          await CommunityServer.updateOne({ _id: reservation.communityServerId, linkedEventId: reservation.eventId }, { $set: { linkedEventId: null, protectedUntil: null } });
        }
      }
    }
  }
}

function nodePlacementMetrics(metrics: {
  collectedAt?: string;
  cpu?: { cores?: number; load1?: number; usagePercent?: number | null };
  memory?: { freeBytes?: number; totalBytes?: number };
}) {
  if (!metrics.cpu?.cores || metrics.memory?.freeBytes == null || !metrics.memory?.totalBytes) return null;
  const cpuPercent = metrics.cpu.usagePercent != null
    ? metrics.cpu.usagePercent
    : (metrics.cpu.load1 != null ? Math.min(100, Math.round((metrics.cpu.load1 / metrics.cpu.cores) * 100)) : 5);
  return {
    collectedAt: metrics.collectedAt || "",
    cpuCores: metrics.cpu.cores,
    cpuUsagePercent: cpuPercent,
    freeRamBytes: metrics.memory.freeBytes,
    totalRamBytes: metrics.memory.totalBytes,
  };
}

export async function reconcileCommunityHosting(now = new Date()): Promise<{ action: string; reason?: string }> {
  await dbConnect();
  const config = await CommunityHostingConfig.findOne({ key: "global" }).lean();
  if (!config?.enabled) return { action: "disabled" };
  // PlayBound Dedicated capacity is owed to paying customers whether or not
  // their servers are running; automatic Community Servers use what is left.
  let paid: ResourceEnvelope;
  try {
    paid = await paidReservedEnvelope(config.node.regionKey);
  } catch (error) {
    // Never let free servers take commercial capacity when the reservation
    // ledger cannot be read. Retry on the next scheduled pass.
    return { action: "waiting", reason: error instanceof Error ? error.message : "PAID_CAPACITY_UNAVAILABLE" };
  }
  config.budget = {
    cpuCores: Math.max(0, config.budget.cpuCores - paid.cpuCores),
    ramBytes: Math.max(0, config.budget.ramBytes - paid.ramBytes),
  };
  const owner = await acquireLease(now);
  if (!owner) return { action: "busy" };
  try {
    let [metricResult, agent] = await Promise.all([fetchGameHostMetrics(), listManagedHostRooms()]);
    // One slow VPS response should not turn a healthy node into an ops bug.
    // A planned agent restart can close the connection for about a second.
    // Wait for its listener to return before retrying only the failed reads;
    // each host request still has its own 12-second cap.
    if (!metricResult.ok || !agent.ok) {
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      const [metricsRetry, roomsRetry] = await Promise.all([
        metricResult.ok ? Promise.resolve(metricResult) : fetchGameHostMetrics(),
        agent.ok ? Promise.resolve(agent) : listManagedHostRooms(),
      ]);
      metricResult = metricsRetry;
      agent = roomsRetry;
    }
    if (!metricResult.ok || !agent.ok) {
      const reason = !metricResult.ok ? metricResult.error : (agent.ok ? "NO_HEALTHY_NODE" : agent.error);
      await saveEvent({
        event: "community_server_reconcile_failed",
        properties: {
          source: "website", area: "hosting", origin: "server",
          code: "NO_HEALTHY_NODE", message: reason || "Node metrics or agent unreachable", phase: "reconcile",
        },
      }).catch(() => undefined);
      return { action: "waiting", reason: "NO_HEALTHY_NODE" };
    }
    const metrics = metricResult.metrics;
    const [rawProfiles, health] = await Promise.all([
      CommunityServerProfile.find({ enabled: true }).lean(),
      fetchGameHostHealth(),
    ]);
    const readySlugs = readyRecipes(health.configured?health.health:undefined);
    const eligible = await loadRotationCatalog(rawProfiles, readySlugs);
    const profiles = rawProfiles.flatMap(profile => {
      const choice = eligible.get(profile.key);
      return choice?.ready ? [{ ...profile, recipeSlug: choice.recipeSlug, gameMaxPlayers: choice.gameMaxPlayers }] : [];
    });
    const profileByKey = new Map(profiles.map((p) => [p.key, p]));
    await syncReservations(now, config.node.regionKey, profiles);
    const active = await CommunityServer.find({
      regionKey: config.node.regionKey,
      // Customer servers are reconciled by dedicatedHosting/reconcile, never rotated here.
      ownerType: { $ne: "user" },
      $or: [
        { desiredState: "running" },
        { runtimeState: { $in: ["running", "pending", "starting"] } },
      ],
    });
    const managedById = new Map(agent.rooms.filter((r) => r.communityServerId).map((r) => [r.communityServerId!, r]));
    const lost: typeof active = [];
    let settingsRestarts = 0;
    for (const server of active) {
      const room = managedById.get(String(server._id));
      const profile = profileByKey.get(server.profileKey);
      if (!room) {
        const job = agent.jobs[String(server._id)];
        const prevRuntime = server.runtimeState;
        if (job?.status === "pending") {
          server.runtimeState = "pending";
          server.health = "unknown";
          server.playerCount = null;
          server.decisionReason = "STARTING_PENDING";
          await server.save();
        } else {
          // If the runtime is not on the host, mark it stopped so it does not stay stuck in pending
          server.desiredState = "stopped";
          server.runtimeState = "stopped";
          server.health = "unknown";
          server.playerCount = null;
          server.decisionReason = job?.error || (job?.status === "failed" ? "Failed to start" : "Stopped");
          if (job?.status === "failed" && !installationPaused(job.error)) noteFailedStart(server, now);
          await server.save();
          if (job?.status === "failed" || (prevRuntime === "running" && job?.status !== "stopped")) {
            await recordHostingAction("community_server_failed", server, job?.error || "Managed runtime missing from game-host agent; exit cause unknown");
          }
        }
        continue;
      }
      const queryKind = managedQueryKind(profile?.recipeSlug || server.gameSlug, profile);
      const occupancy = queryKind
        ? await queryManagedOccupancy({ queryKind, host: room.host, port: room.port, communityServerId: String(server._id), expectedMod: expectedRegistryMod(server.gameSlug,server.editionSlug) })
        : null;
      const players = occupancy?.players ?? null;
      const bots = occupancy?.bots ?? null;
      const maxPlayers = occupancy?.maxPlayers ?? null;
      if (players !== null && profile && !profile.queryVerified && queryKind) {
        await CommunityServerProfile.updateOne(
          { key: profile.key, queryVerified: false },
          { $set: { queryKind, queryVerified: true, lastVerifiedAt: now } }
        );
      }
      if (server.runtimeId !== room.roomId) {
        server.onlineSince = now;
        server.lastOccupiedAt = null;
      }
      server.runtimeId = room.roomId;
      server.host = room.host;
      server.port = room.port;
      server.desiredState = "running";
      server.runtimeState = room.status === "pending" ? "pending" : "running";
      server.steamServerId = room.join?.kind === "steam" ? room.join.serverId : null;
      server.health = players === null ? "unknown" : "healthy";
      server.playerCount = players;
      server.bots = bots;
      if (maxPlayers != null) server.maxPlayerCount = maxPlayers;
      server.playerCountCheckedAt = players === null ? null : now;
      if (players !== null && players > 0) server.lastOccupiedAt = now;
      if (!server.onlineSince) server.onlineSince = now;
      const recipeSlug = profile?.recipeSlug || server.gameSlug;
      const desiredSettings = managedRoomSettings(recipeSlug, config, profile);
      const botIssue = recipeSlug === "medal-of-honor-allied-assault"
        ? botFillIssue(desiredSettings?.botFill, room.settings, bots, room.processStartedAt ?? room.createdAt, now)
        : null;
      if (botIssue) server.health = "unhealthy";
      if (desiredSettings) {
        if (!server.settings) server.settings = {};
        const sSettings = server.settings as Record<string, unknown>;
        if (typeof sSettings.maxPlayers !== "number") {
          sSettings.maxPlayers = desiredSettings.maxPlayers;
        }
        if (server.maxPlayerCount == null) {
          server.maxPlayerCount = desiredSettings.maxPlayers;
        }
      }

      server.lastReconciledAt = now;
      server.decisionReason = botIssue || (room.status === "pending" ? "STARTING_PENDING" : players === null ? "PLAYER_QUERY_UNKNOWN" : "RUNNING");
      server.recoveryAttempts = 0;
      server.nextRecoveryAt = null;
      if (room.status !== "pending") {
        server.startFailures = 0;
        server.retryStartAt = null;
      }
      await server.save();
      if (profile && (server.gameSlug !== "aneurism-iv" || players !== null) && room.resources?.available && room.resources.cpuCores != null && room.resources.rssBytes) {
        await recordResourceSample({
          profileKey: profile.key, communityServerId: String(server._id), observedAt: new Date(room.resources.collectedAt || now),
          players, cpuCores: room.resources.cpuCores, ramBytes: room.resources.rssBytes,
          nodeCpuPercent: metrics.cpu?.usagePercent, nodeRamPercent: metrics.memory?.usedPercent,
          phase: players === null || players === 0 ? "idle" : "occupied", source: "live",
          sampleIntervalMs: room.resources.sampleIntervalMs, scope: room.resources.scope,
          nodeCpuCores: metrics.cpu?.cores,
          runtimeAgeMs: room.processStartedAt ? now.getTime() - room.processStartedAt : undefined,
        });
      }

      const settingsDrift = hasSettingsDrift(
        desiredSettings,
        room.settings as Record<string, unknown> | undefined,
        server.settings as Record<string, unknown> | undefined,
        server.maxPlayerCount
      );
      if (settingsDrift &&
          canScaleDownEmptyServer({ players, checkedAt: now, protectedUntil: server.protectedUntil }, now)) {
        const stopped = await stopManagedHostRoom(String(server._id));
        if (!stopped.ok) {
          await recordHostingAction("community_server_failed", server, `Could not apply player limit: ${stopped.error}`);
          continue;
        }
        const restarted = await requestManagedHostRoom({
          communityServerId: String(server._id), gameSlug: recipeSlug,
          ...communityIsolation(recipeSlug, profile?.envelope),
          editionSlug: profile?.editionSlug || server.editionSlug, mod: profile?.mod || server.mod,
          name: server.name, settings: desiredSettings,
        });
        server.settings = { ...((server.settings as Record<string, unknown>) || {}), ...desiredSettings };
        if (desiredSettings?.maxPlayers != null) server.maxPlayerCount = desiredSettings.maxPlayers;
        server.playerCount = null;
        server.playerCountCheckedAt = null;
        server.runtimeState = restarted.status === "failed" ? (installationPaused(restarted.error) ? "stopped" : "failed") : "pending";
        server.decisionReason = restarted.status === "failed" ? restarted.error : "APPLYING_PLAYER_LIMIT";
        if (restarted.status === "failed") server.desiredState = "stopped";
        await server.save();
        await recordHostingAction(restarted.status === "failed" ? "community_server_failed" : "community_server_start", server, server.decisionReason);
        if (restarted.status !== "failed") settingsRestarts++;
        // Keep accounting this restart at its full startup allowance, but do
        // not postpone the rest of the fleet for another 15 minutes.
        continue;
      }
    }

    const reservations = await CapacityReservation.find({
      state: { $in: ["planned", "active"] }, regionKey: config.node.regionKey,
      warmupAt: { $lte: new Date(now.getTime() + 6 * 3_600_000) }, protectedUntil: { $gte: now },
    }).sort({ warmupAt: 1 });
    const alreadyRunning = new Set(active.filter((s) => managedById.has(String(s._id))).map((s) => String(s._id)));
    const runningServers = active.filter((s) => alreadyRunning.has(String(s._id)));
    await recordPopulationReading(config.node.regionKey, runningServers, now).catch((error) => {
      console.warn("[community-hosting] population sample unavailable:", error instanceof Error ? error.message : error);
    });
    const runningManaged: ResourceEnvelope[] = runningServers.map((s) => {
      const p = profileByKey.get(s.profileKey);
      return communityRuntimeReservation(p, managedById.get(String(s._id))!, s.playerCount, now);
    });
    // Accepted asynchronous starts consume capacity before a room appears.
    const pendingEnvelopes = active.filter((s) => !alreadyRunning.has(String(s._id)) && s.runtimeState === "pending")
      .map((s) => getEffectiveEnvelope(profileByKey.get(s.profileKey)?.envelope, s.gameSlug));
    const plannedReservations = reservations.filter((r) => !r.communityServerId || !alreadyRunning.has(String(r.communityServerId)));

    // Paid capacity has already been removed from this budget. Empty community
    // rooms yield first; if necessary, a paid order also takes precedence over
    // occupied or event-protected community rooms. Never preempt for a free-only
    // rotation: in that case retain the existing empty/unprotected safeguard.
    let totalRunningCpu = runningManaged.reduce((sum, e) => sum + e.cpuCores, 0);
    let totalRunningRam = runningManaged.reduce((sum, e) => sum + e.ramBytes, 0);
    const previous = await CommunityServer.find({ regionKey: config.node.regionKey, ownerType: { $ne: "user" } }).select({ profileKey: 1, cooldownUntil: 1, manualPause: 1, onlineSince: 1, retryStartAt: 1 }).lean();

    const canRetire = (server: typeof active[number]) => {
      const profile = profileByKey.get(server.profileKey);
      return canRetireEmptyServer({
        players: server.playerCount, checkedAt: server.playerCountCheckedAt,
        protectedUntil: server.protectedUntil, onlineSince: server.onlineSince,
        lastOccupiedAt: server.lastOccupiedAt,
        minimumOnlineMinutes: profile?.minimumOnlineMinutes ?? config.rotation.minimumOnlineMinutes,
        idleMinutes: profile?.idleMinutes ?? config.rotation.idleMinutes,
      }, now);
    };

    if (totalRunningCpu > config.budget.cpuCores || totalRunningRam > config.budget.ramBytes) {
      const paidNeedsCapacity = paid.cpuCores > 0 || paid.ramBytes > 0;
      const candidatesToScaleDown = runningServers
        .filter((s) => paidNeedsCapacity || canRetire(s))
        .sort((a, b) => {
          if (paidNeedsCapacity) {
            const rankA = paidScaleDownRank({ players: a.playerCount, protectedUntil: a.protectedUntil }, now);
            const rankB = paidScaleDownRank({ players: b.playerCount, protectedUntil: b.protectedUntil }, now);
            if (rankA !== rankB) return rankA - rankB;
          }
          const profA = profileByKey.get(a.profileKey);
          const profB = profileByKey.get(b.profileKey);
          return rotationPriority(now, profA, previous) - rotationPriority(now, profB, previous);
        });

      for (const server of candidatesToScaleDown) {
        if (totalRunningCpu <= config.budget.cpuCores && totalRunningRam <= config.budget.ramBytes) break;
        const stopped = await stopManagedHostRoom(String(server._id));
        if (stopped.ok) {
          server.desiredState = "stopped";
          server.runtimeState = "stopped";
          server.decisionReason = "BUDGET_EXCEEDED";
          await server.save();
          await recordHostingAction("community_server_scaled_down", server, "Budget downsized");
          const idx = runningServers.findIndex((s) => String(s._id) === String(server._id));
          const env = idx !== -1 ? runningManaged[idx] : getEffectiveEnvelope(profileByKey.get(server.profileKey)?.envelope, server.gameSlug);
          totalRunningCpu -= env.cpuCores;
          totalRunningRam -= env.ramBytes;
          if (idx !== -1) {
            runningServers.splice(idx, 1);
            runningManaged.splice(idx, 1);
          }
          alreadyRunning.delete(String(server._id));
        }
      }
    }
    const verified = profiles.filter((p) => p.enabled&&p.verification!=="blocked");
    const due = reservations.find((r) => verified.some(p=>p.key===r.profileKey)&&r.warmupAt <= now && (!r.communityServerId || !alreadyRunning.has(String(r.communityServerId))));
    const rotationCandidates = verified.filter(isAutomaticHostingCandidate)
      .sort((a, b) => rotationPriority(now, b, previous) - rotationPriority(now, a, previous) || a.key.localeCompare(b.key));
    const bound = due?.communityServerId ? active.find((s) => String(s._id) === String(due.communityServerId)) : null;
    if (due) {
      const booking=await PlatformEvent.findById(due.eventId).select("status hostingMode gameSlug editionSlug maxParticipants").lean();
      if(!booking||booking.hostingMode==="event"||["cancelled","completed","draft"].includes(booking.status)||due.profileKey!==booking.gameSlug+":"+(booking.editionSlug||"base")||!verified.some(p=>p.key===due.profileKey))return {action:"waiting",reason:"EVENT_CHANGED_OR_UNAVAILABLE"};
      if (booking.hostingMode==="hosted") {
        const recipe = profileByKey.get(due.profileKey)!.recipeSlug;
        const evidence = inspectRecipe(health.configured ? health.health : undefined, recipe);
        const limit = managedRoomSettings(recipe, config, profileByKey.get(due.profileKey))?.maxPlayers
          ?? Math.min(recipePlayerLimit(recipe), config.maxPlayersPerServer ?? 16);
        const reason = !evidence.verified ? "STARTUP_TEST_REQUIRED" : booking.maxParticipants && booking.maxParticipants > limit ? "EVENT_PLAYER_LIMIT" : null;
        if (reason) {
          await CapacityReservation.updateOne({_id:due._id},{$set:{decisionReason:reason}});
          return {action:"waiting",reason};
        }
      }
      if (bound && !alreadyRunning.has(String(bound._id)) && (bound.recoveryAttempts >= 3 || (bound.nextRecoveryAt && new Date(bound.nextRecoveryAt) > now))) {
        await CapacityReservation.updateOne({ _id: due._id }, { $set: { decisionReason: "RUNTIME_RECOVERY_BACKOFF" } });
        if (bound.recoveryAttempts >= 3) {
          await recordHostingAction("community_server_recovery_exhausted", bound, `Recovery attempts exhausted (${bound.recoveryAttempts})`);
        }
        return { action: "waiting", reason: "RUNTIME_RECOVERY_BACKOFF" };
      }
      if (active.some((s) => s.profileKey === due.profileKey && s.linkedEventId && String(s.linkedEventId) !== String(due.eventId) && s.protectedUntil && new Date(s.protectedUntil) > now)) {
        await CapacityReservation.updateOne({ _id: due._id }, { $set: { decisionReason: "SERVER_PROTECTED_FOR_ANOTHER_EVENT" } });
        return { action: "waiting", reason: "SERVER_PROTECTED_FOR_ANOTHER_EVENT" };
      }
      // Limit to 1 community server per game.
      const dueGameSlug = profileByKey.get(due.profileKey)?.gameSlug;
      if (dueGameSlug && active.some((s) => s.gameSlug === dueGameSlug && s.profileKey!==due.profileKey && alreadyRunning.has(String(s._id)))) {
        await CapacityReservation.updateOne({ _id: due._id }, { $set: { decisionReason: "GAME_ALREADY_RUNNING" } });
        return { action: "waiting", reason: "GAME_ALREADY_RUNNING" };
      }
      const existingServer = active.find((s) => s.profileKey === due.profileKey && alreadyRunning.has(String(s._id)) &&
        (!s.linkedEventId || String(s.linkedEventId) === String(due.eventId) || !s.protectedUntil || new Date(s.protectedUntil) <= now));
      if (existingServer) {
        due.communityServerId = existingServer._id;
        due.state = "active";
        due.decisionReason = null;
        await due.save();
        existingServer.linkedEventId = due.eventId;
        existingServer.protectedUntil = due.protectedUntil;
        await existingServer.save();
        return { action: "reserved_existing" };
      }
      const dueProfile = verified.find((p) => p.key === due.profileKey);
      if (!dueProfile) {
        await CapacityReservation.updateOne({ _id: due._id }, { $set: { decisionReason: "PROFILE_NOT_VERIFIED" } });
        return { action: "waiting", reason: "PROFILE_NOT_VERIFIED" };
      }
      const envelope = getEffectiveEnvelope(dueProfile.envelope, dueProfile.gameSlug);
      const decision = placementDecision({
        now, nodeEnabled: config.node.enabled, draining: config.node.draining,
        requestedRegion: config.node.regionKey, nodeRegion: config.node.regionKey,
        profileVerified: true,
        metrics: nodePlacementMetrics(metrics),
        safety: config.safety, budget: config.budget,
        runningManaged: [...runningManaged, ...pendingEnvelopes], plannedReservations: plannedReservations.filter((r) => r.sourceKey !== due.sourceKey).map((r) => ({ cpuCores: r.cpuCores, ramBytes: r.ramBytes })),
        requested: { cpuCores: envelope.cpuCores, ramBytes: envelope.ramBytes },
      });
      if (!decision.allowed) {
        await CapacityReservation.updateOne({ _id: due._id }, { $set: { decisionReason: decision.reason } });
        await recordHostingAction("community_server_capacity_blocked", { gameSlug: dueProfile.gameSlug, editionSlug: dueProfile.editionSlug, profileKey: dueProfile.key }, decision.reason);
        return { action: "waiting", reason: decision.reason };
      }
      const warmupSettings = managedRoomSettings(dueProfile.recipeSlug || dueProfile.gameSlug, config, dueProfile);
      const slug = `pb-${dueProfile.key}-${config.node.regionKey}`;
      const server = await CommunityServer.findOneAndUpdate({ slug }, {
        $setOnInsert: {
          slug, gameSlug: dueProfile.gameSlug,
          editionSlug: dueProfile.editionSlug || null, mod: dueProfile.mod || null, regionKey: config.node.regionKey, profileKey: dueProfile.key,
        },
        $set: {
          name: "PlayBound.Club Community Server",
          desiredState: "running",
          runtimeState: "pending",
          decisionReason: "HOSTED_EVENT_WARMUP",
          lastReconciledAt: now,
          ...(warmupSettings ? { settings: warmupSettings, maxPlayerCount: warmupSettings.maxPlayers } : {}),
        },
      }, { upsert: true, returnDocument: "after" });
      const id = String(server._id);
      due.communityServerId = server._id;
      due.state = "active";
      due.decisionReason = null;
      await due.save();
      server.linkedEventId = due.eventId;
      server.protectedUntil = due.protectedUntil;
      await server.save();
      const previousAttempts = server.recoveryAttempts;
      if (bound && !alreadyRunning.has(String(bound._id))) {
        server.recoveryAttempts = (server.recoveryAttempts || 0) + 1;
        server.nextRecoveryAt = new Date(now.getTime() + Math.min(120, 15 * 2 ** (server.recoveryAttempts - 1)) * 60_000);
        await server.save();
      }
      const started = await requestManagedHostRoom({
        communityServerId: id,
        gameSlug: dueProfile.recipeSlug || dueProfile.gameSlug,
        ...communityIsolation(dueProfile.recipeSlug || dueProfile.gameSlug, dueProfile.envelope),
        editionSlug: dueProfile.editionSlug,
        mod: dueProfile.mod,
        name: server.name,
        settings: warmupSettings,
      });
      if (started.status === "failed" && installationPaused(started.error)) {
        server.runtimeState = "stopped";
        server.decisionReason = "INSTALLATION_MAINTENANCE";
        server.recoveryAttempts = previousAttempts;
        server.nextRecoveryAt = null;
        await server.save();
        await recordHostingAction("community_server_maintenance_wait", server, server.decisionReason);
        return { action: "waiting", reason: server.decisionReason };
      }
      if (started.status === "failed") {
        server.runtimeState = "failed";
        server.decisionReason = started.error;
        await server.save();
        await recordHostingAction("community_server_failed", server, started.error);
        return { action: "failed", reason: started.error };
      }
      await recordHostingAction("community_server_start", server);
      return { action: "starting", reason: `hosted event warmup: ${dueProfile.key}` };
    }

    // Limit to 1 community server per game: skip any profile whose gameSlug
    // already has a running server, not just the same profile key.
    const runningGameSlugs = new Set(active.filter((s) => s.desiredState === "running" || alreadyRunning.has(String(s._id))).map((s) => s.gameSlug));
    /*
     * Cooldown decides who goes first, not whether capacity may be used. It
     * exists so rotation does not swap the same games in and out; that is
     * enforced below, where only candidates *out* of cooldown can make a
     * running server stop. Here, a game still cooling down may take capacity
     * nobody else wants — it is tried after every other candidate. Excluding it
     * outright left a 6-core VPS at 8% CPU running two servers for two days
     * (cooldown 48h), because the only candidates not cooling were too big.
     */
    const coolingDown = (key: string) => previous.some((s) => s.profileKey === key && s.cooldownUntil && new Date(s.cooldownUntil) > now);
    const startBackoff = (key: string) => previous.some((s) => s.profileKey === key && s.retryStartAt && new Date(s.retryStartAt) > now);
    const candidateServers = rotationCandidates
      .filter((p) =>
        !active.some((s) => s.profileKey === p.key && (s.desiredState === "running" || alreadyRunning.has(String(s._id)))) &&
        !runningGameSlugs.has(p.gameSlug) &&
        !startBackoff(p.key) &&
        !previous.some((s) => s.profileKey === p.key && s.manualPause)
      )
      .sort((a, b) => Number(coolingDown(a.key)) - Number(coolingDown(b.key)));

    let startedCount = 0;
    const startedProfiles: string[] = [];
    let lastBlockedReason: string | undefined;

    for (const candidate of candidateServers) {
      const envelope = getEffectiveEnvelope(candidate.envelope, candidate.gameSlug, candidate.sampleCount);
      const decision = placementDecision({
        now, nodeEnabled: config.node.enabled, draining: config.node.draining,
        requestedRegion: config.node.regionKey, nodeRegion: config.node.regionKey,
        profileVerified: true,
        metrics: nodePlacementMetrics(metrics),
        safety: config.safety, budget: config.budget,
        runningManaged: [...runningManaged, ...pendingEnvelopes],
        plannedReservations: plannedReservations.map((r) => ({ cpuCores: r.cpuCores, ramBytes: r.ramBytes })),
        requested: { cpuCores: envelope.cpuCores, ramBytes: envelope.ramBytes },
      });
      if (!decision.allowed) {
        lastBlockedReason = decision.reason;
        continue;
      }
      const candidateSettings = managedRoomSettings(candidate.recipeSlug || candidate.gameSlug, config, candidate);
      const slug = `pb-${candidate.key}-${config.node.regionKey}`;
      const server = await CommunityServer.findOneAndUpdate({ slug }, {
        $setOnInsert: {
          slug, gameSlug: candidate.gameSlug,
          editionSlug: candidate.editionSlug || null, mod: candidate.mod || null, regionKey: config.node.regionKey, profileKey: candidate.key,
        },
        $set: {
          name: "PlayBound.Club Community Server",
          desiredState: "running",
          runtimeState: "pending",
          decisionReason: "ROTATION_START",
          lastReconciledAt: now,
          ...(candidateSettings ? { settings: candidateSettings, maxPlayerCount: candidateSettings.maxPlayers } : {}),
        },
      }, { upsert: true, returnDocument: "after" });
      const id = String(server._id);
      const started = await requestManagedHostRoom({
        communityServerId: id,
        gameSlug: candidate.recipeSlug || candidate.gameSlug,
        ...communityIsolation(candidate.recipeSlug || candidate.gameSlug, candidate.envelope),
        editionSlug: candidate.editionSlug,
        mod: candidate.mod,
        name: server.name,
        settings: candidateSettings,
      });
      if (started.status === "failed") {
        server.desiredState = "stopped";
        server.runtimeState = "stopped";
        server.decisionReason = started.error;
        if (!installationPaused(started.error) && !started.error?.includes("capacity")) noteFailedStart(server, now);
        await server.save();
        await recordHostingAction("community_server_failed", server, started.error);
        if (started.error?.includes("capacity")) {
          break;
        }
      } else {
        if (started.room) {
          server.runtimeState = started.room.status === "pending" ? "pending" : "running";
          server.steamServerId = started.room.join?.kind === "steam" ? started.room.join.serverId : null;
          server.runtimeId = started.room.roomId;
          server.host = started.room.host;
          server.port = started.room.port;
          server.decisionReason = "RUNNING";
          await server.save();
        }
        await recordHostingAction("community_server_start", server);
        runningManaged.push({ cpuCores: envelope.cpuCores, ramBytes: envelope.ramBytes });
        startedCount++;
        startedProfiles.push(candidate.key);
      }
    }

    if (startedCount > 0) {
      return { action: "starting", reason: `started ${startedCount} servers (${startedProfiles.join(", ")})` };
    }

    // Recover a missing runtime under its stable CommunityServer ID. Never
    // retry indefinitely or bypass the same capacity gates as a new room.
    for (const server of lost) {
      const recoveryProfile = profileByKey.get(server.profileKey);
      if (!recoveryProfile?.enabled) continue;
      if (server.recoveryAttempts >= 3) {
        await recordHostingAction("community_server_recovery_exhausted", server, `Recovery attempts exhausted (${server.recoveryAttempts})`);
        continue;
      }
      if (server.manualPause || (server.nextRecoveryAt && new Date(server.nextRecoveryAt) > now)) continue;
      const recoveryEnvelope = getEffectiveEnvelope(recoveryProfile.envelope);
      const decision = placementDecision({
        now, nodeEnabled: config.node.enabled, draining: config.node.draining,
        requestedRegion: server.regionKey, nodeRegion: config.node.regionKey,
        profileVerified: true,
        metrics: nodePlacementMetrics(metrics),
        safety: config.safety, budget: config.budget, runningManaged: [...runningManaged, ...pendingEnvelopes],
        plannedReservations: plannedReservations.filter((r) => String(r.communityServerId || "") !== String(server._id)).map((r) => ({ cpuCores: r.cpuCores, ramBytes: r.ramBytes })),
        requested: { cpuCores: recoveryEnvelope.cpuCores, ramBytes: recoveryEnvelope.ramBytes },
      });
      if (!decision.allowed) {
        server.decisionReason = decision.reason;
        await server.save();
        continue;
      }
      server.recoveryAttempts += 1;
      server.nextRecoveryAt = new Date(now.getTime() + Math.min(120, 15 * 2 ** (server.recoveryAttempts - 1)) * 60_000);
      server.runtimeState = "pending";
      server.decisionReason = "RECOVERING_RUNTIME";
      await server.save();
      const recoverySettings = managedRoomSettings(recoveryProfile.recipeSlug || recoveryProfile.gameSlug, config, recoveryProfile);
      if (recoverySettings) {
        server.settings = { ...((server.settings as Record<string, unknown>) || {}), ...recoverySettings };
        server.maxPlayerCount = recoverySettings.maxPlayers;
      }
      const result = await requestManagedHostRoom({
        communityServerId: String(server._id),
        gameSlug: recoveryProfile.recipeSlug || recoveryProfile.gameSlug,
        ...communityIsolation(recoveryProfile.recipeSlug || recoveryProfile.gameSlug, recoveryProfile.envelope),
        editionSlug: recoveryProfile.editionSlug,
        mod: recoveryProfile.mod,
        name: server.name,
        settings: recoverySettings,
      });
      if (result.status === "failed" && installationPaused(result.error)) {
        server.runtimeState = "stopped";
        server.decisionReason = "INSTALLATION_MAINTENANCE";
        server.recoveryAttempts = Math.max(0, server.recoveryAttempts - 1);
        server.nextRecoveryAt = null;
        await server.save();
        await recordHostingAction("community_server_maintenance_wait", server, server.decisionReason);
        return { action: "waiting", reason: server.decisionReason };
      }
      if (result.status === "failed") {
        server.runtimeState = "failed";
        server.decisionReason = result.error;
        await server.save();
        await recordHostingAction("community_server_failed", server, result.error);
      } else {
        await recordHostingAction("community_server_recovery", server);
      }
      return { action: "recovering", reason: result.status === "failed" ? result.error : undefined };
    }

    // Rotation is conservative: only stop a confirmed-empty, unprotected
    // server when another verified candidate is waiting for its capacity.
    const waiting = rotationCandidates.find((p) =>
      !active.some((s) => s.profileKey === p.key) &&
      !startBackoff(p.key) &&
      !previous.some((s) => s.profileKey === p.key && s.manualPause) &&
      !previous.some((s) => s.profileKey === p.key && s.cooldownUntil && new Date(s.cooldownUntil) > now)
    );
    if (waiting) {
      for (const server of active) {
        const profileForServer = profileByKey.get(server.profileKey);
        if (!canRetire(server)) continue;
        const stopped = await stopManagedHostRoom(String(server._id));
        if (!stopped.ok) {
          await recordHostingAction("community_server_stop_failed", server, stopped.error);
          return { action: "failed", reason: stopped.error };
        }
        server.desiredState = "stopped";
        server.runtimeState = "stopped";
        server.health = "unknown";
        server.playerCount = null;
        server.cooldownUntil = new Date(now.getTime() + (profileForServer?.cooldownMinutes ?? config.rotation.cooldownMinutes) * 60_000);
        server.decisionReason = "ROTATED_EMPTY";
        await server.save();
        await recordHostingAction("community_server_rotated", server);
        return { action: "rotated" };
      }
    }
    if (settingsRestarts) return { action: "starting", reason: `Applying settings to ${settingsRestarts} servers` };
    if (candidateServers.length > 0 && lastBlockedReason) {
      return { action: "waiting", reason: lastBlockedReason };
    }
    return { action: "unchanged" };
  } finally {
    await CommunityHostingLease.updateOne({ key: "fleet", owner }, { $set: { leaseUntil: new Date(0) } });
  }
}
