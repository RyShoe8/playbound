import { NextResponse } from "next/server";
import dbConnect from "@/lib/db";
import { requireAdminSession, requireAdminViewSession } from "@/lib/requireAdmin";
import CommunityHostingConfig from "@/lib/models/CommunityHostingConfig";
import CommunityServerProfile from "@/lib/models/CommunityServerProfile";
import CommunityServer from "@/lib/models/CommunityServer";
import CapacityReservation from "@/lib/models/CapacityReservation";
import { hostingSettingsSchema } from "@/lib/communityHosting/settings";
import { fetchGameHostHealth, fetchGameHostMetrics, listManagedHostRooms } from "@/lib/gameHost/client";
import { loadRotationCatalog } from "@/lib/communityHosting/loadRotationCatalog";
import { HOSTABLE_SLUG_ALIASES } from "@/lib/gameHost/catalog";
import { profileRecipeSlug } from "@/lib/communityHosting/profileRecipe";
import { communitySlotCap, communitySlotOptions, communityRuntimeReservation, getEffectiveEnvelope, managedRoomSettings } from "@/lib/communityHosting/reconcile";
import { populationPeriods, populationReading } from "@/lib/communityHosting/population";
import { managedQueryKind, queryManagedOccupancy, type ManagedOccupancy } from "@/lib/communityHosting/playerQuery";
import {readyRecipes} from "@/lib/gameHost/readiness";


export async function GET() {
  const { error } = await requireAdminViewSession();
  if (error) return error;
  await dbConnect();

  const aliasSlugs = Object.keys(HOSTABLE_SLUG_ALIASES);

  const [config, profiles, servers, reservations, metrics, agent, health] = await Promise.all([
    CommunityHostingConfig.findOne({ key: "global" }).lean(),
    CommunityServerProfile.find({ gameSlug: { $nin: aliasSlugs } }).sort({ gameSlug: 1 }).lean(),
    // Keep stopped/failed fleet identities visible so an admin can resume a
    // paused server. Customer-owned stopped servers belong in My Servers.
    CommunityServer.find({
      $or: [
        { desiredState: "running", runtimeState: { $in: ["running", "pending", "starting"] } },
        { ownerType: { $ne: "user" }, runtimeState: { $in: ["stopped", "failed"] } },
      ],
    }).sort({ updatedAt: -1 }).limit(50).lean(),
    CapacityReservation.find({ state: { $in: ["planned", "active", "missed"] } }).sort({ warmupAt: 1 }).limit(100).lean(),
    fetchGameHostMetrics(), listManagedHostRooms(), fetchGameHostHealth(),
  ]);
  const asOf = new Date();
  const population = await populationPeriods(config?.node?.regionKey || "us-central", asOf);
  const readySlugs = readyRecipes(health.configured?health.health:undefined);
  const choices = await loadRotationCatalog(profiles, readySlugs);
  const profileByKey = new Map(profiles.map((profile) => {
    const choice = choices.get(profile.key);
    return [profile.key, { ...profile, recipeSlug: choice?.recipeSlug ?? profileRecipeSlug(profile), gameMaxPlayers: choice?.gameMaxPlayers }];
  }));
  const serverById = new Map(servers.map((server) => [String(server._id), server]));
  const liveCounts = new Map<string, ManagedOccupancy | null>();
  if (agent.ok) {
    await Promise.all(agent.rooms.map(async (room) => {
      const id = String(room.communityServerId || "");
      const server = serverById.get(id);
      const profile = server ? profileByKey.get(server.profileKey) : null;
      const queryKind = managedQueryKind(server?.gameSlug || room.gameSlug, profile);
      const occupancy = queryKind ? await queryManagedOccupancy({
        queryKind, host: room.host, port: room.port, communityServerId: id,
        expectedMod: server?.gameSlug === "earth-2140-trilogy" ? "e2140" : undefined,
      }) : null;
      liveCounts.set(id, occupancy);
    }));
  }
  const visibleServers = servers.map((server) => {
    const room = agent.ok ? agent.rooms.find((room) => room.communityServerId === String(server._id)) : undefined;
    const occupancy = liveCounts.get(String(server._id));
    const profile = profileByKey.get(server.profileKey);
    const players = occupancy?.players;
    // When the live query succeeds, use its values; when it fails/times out
    // (occupancy === null), derive the cap from the same settings the
    // reconciler passed to the game-host when it started the server.
    const roomSettings = profile && server.ownerType !== "user" ? managedRoomSettings(profile.recipeSlug || profile.gameSlug, config || {}, profile) : undefined;
    const storedMax = (server as unknown as { maxPlayerCount?: number }).maxPlayerCount;
    const fallbackMax = storedMax ?? roomSettings?.maxPlayers ?? null;
    return {
      ...server,
      // Reconciliation runs every 15 minutes. An already-restarted process
      // must not remain displayed as pending until the next scheduled pass.
      runtimeState: room ? room.status === "pending" ? "pending" : "running" : server.runtimeState,
      decisionReason: room && room.status !== "pending" && server.runtimeState === "pending" ? "RUNNING" : server.decisionReason,
      resources: room?.resources || null,
      reservedEnvelope: room ? communityRuntimeReservation(profile, room, players ?? null, asOf) : null,
      playerCount: players ?? null,
      maxPlayers: occupancy?.maxPlayers ?? fallbackMax,
      bots: occupancy?.bots ?? server.bots ?? null,
      playerCountCheckedAt: players == null ? null : asOf,
    };
  });
  population.current = agent.ok && agent.rooms.every((room) => serverById.has(String(room.communityServerId || "")))
    ? populationReading(visibleServers, asOf) : null;
  const runningReservations = agent.ok ? agent.rooms.map((room) => {
    const server = serverById.get(String(room.communityServerId || ""));
    const profile = server ? profileByKey.get(server.profileKey) : null;
    return communityRuntimeReservation(profile, room, liveCounts.get(String(room.communityServerId || ""))?.players ?? null, asOf);
  }) : [];
  const budgetUsage = {
    cpuCores: runningReservations.reduce((sum, envelope) => sum + envelope.cpuCores, 0),
    ramBytes: runningReservations.reduce((sum, envelope) => sum + envelope.ramBytes, 0),
  };
  const defaults = new CommunityHostingConfig({ key: "global" }).toObject();
  const titles: Record<string, string> = {};
  const editionNames: Record<string, string> = {};
  const finalProfilesMap = new Map<string, unknown>();
  for (const choice of choices.values()) {
    const { key, gameSlug, editionSlug, recipeSlug, ready } = choice;
    titles[gameSlug] = choice.title;
    if (editionSlug) editionNames[key] = choice.name;
    const current = profileByKey.get(key);
    const base = profileByKey.get(gameSlug + ":base");
    const profile = current ?? {
      key, gameSlug, editionSlug, enabled: false, rotationEligible: false, weight: 1,
      verification: "testing", blockedReason: null, queryKind: "none",
      queryVerified: false, joinVerified: false, sampleCount: 0,
      envelope: base?.envelope ?? getEffectiveEnvelope(null, recipeSlug),
    };
    const slotCap = communitySlotCap(recipeSlug, choice.gameMaxPlayers);
    finalProfilesMap.set(key, {
      ...profile, recipeSlug, slotCap, slotOptions: communitySlotOptions(recipeSlug, slotCap),
      defaultSlots: managedRoomSettings(recipeSlug, config || {}, choice)?.maxPlayers,
      waitingFor: !ready ? "Waiting for VPS readiness" :
        !managedQueryKind(recipeSlug, profile) ? "Automatic starts need player counts" : null,
    });
  }

  // Eligibility controls additions. A selected profile must remain removable
  // if its game is unpublished or the VPS no longer reports it as ready.
  for (const profile of profiles) {
    if (profile.enabled && !finalProfilesMap.has(profile.key)) {
      finalProfilesMap.set(profile.key, { ...profile, removalOnly: true });
    }
  }

  return NextResponse.json({
    asOf: asOf.toISOString(),
    config: config || defaults, profiles: [...finalProfilesMap.values()], servers: visibleServers, reservations, titles, editionNames,
    metrics: metrics.ok ? metrics.metrics : null, population, budgetUsage,
    agent: agent.ok ? agent : { ok: false, error: agent.error },
  });
}

export async function PUT(req: Request) {
  const { session, error } = await requireAdminSession();
  if (error) return error;
  const body = await req.json().catch(() => null);
  const parsed = hostingSettingsSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid settings" }, { status: 400 });
  await dbConnect();
  const config = await CommunityHostingConfig.findOneAndUpdate(
    { key: "global" },
    { $set: { ...parsed.data, updatedBy: session!.user.id } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );
  return NextResponse.json({ ok: true, config });
}
