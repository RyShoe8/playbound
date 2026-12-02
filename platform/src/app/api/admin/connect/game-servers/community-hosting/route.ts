import { NextResponse } from "next/server";
import dbConnect from "@/lib/db";
import { requireAdminSession, requireAdminViewSession } from "@/lib/requireAdmin";
import CommunityHostingConfig from "@/lib/models/CommunityHostingConfig";
import CommunityServerProfile from "@/lib/models/CommunityServerProfile";
import CommunityServer from "@/lib/models/CommunityServer";
import CapacityReservation from "@/lib/models/CapacityReservation";
import { hostingSettingsSchema } from "@/lib/communityHosting/settings";
import { fetchGameHostHealth, fetchGameHostMetrics, listManagedHostRooms } from "@/lib/gameHost/client";
import CatalogGame from "@/lib/models/CatalogGame";
import Edition from "@/lib/models/Edition";
import { HOSTABLE_SLUG_ALIASES, getPartyHostableGame } from "@/lib/gameHost/catalog";
import { profileRecipeSlug } from "@/lib/communityHosting/profileRecipe";
import { communityRuntimeReservation, getEffectiveEnvelope, managedRoomSettings } from "@/lib/communityHosting/reconcile";
import { populationPeriods, populationReading } from "@/lib/communityHosting/population";
import { managedQueryKind, queryManagedOccupancy, type ManagedOccupancy } from "@/lib/communityHosting/playerQuery";
import { readyGameHostSlugs, readyPublishedHostableCatalog } from "@/lib/dedicatedHosting/hostableProfiles";
import { editions as seedEditions } from "@/lib/data/editions";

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
  const profileByKey = new Map(profiles.map((profile) => [profile.key, { ...profile, recipeSlug: profileRecipeSlug(profile) }]));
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
    const roomSettings = profile ? managedRoomSettings(profile.recipeSlug || profile.gameSlug, config || {}) : undefined;
    const storedMax = (server as unknown as { maxPlayerCount?: number }).maxPlayerCount;
    const fallbackMax = storedMax ?? roomSettings?.maxPlayers ?? null;
    const fallbackBots = roomSettings?.botFill ?? null;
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
      bots: occupancy?.bots ?? fallbackBots,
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
  // Community selection is drawn from the live catalog and VPS state, never
  // seed editions or profiles for unpublished / uninstalled games.
  const readySlugs = readyGameHostSlugs(health.configured ? health.health.gameStatus : undefined, HOSTABLE_SLUG_ALIASES);
  // An edition can carry its own server under its own recipe slug (RimWorld
  // Together runs as "rimworld-together"), so its parent game is not itself a
  // ready slug and has to be reached through the edition.
  const editionRows = await Edition.find({
    $or: [{ gameSlug: { $in: [...readySlugs] } }, { slug: { $in: [...readySlugs] } }],
    status: { $ne: "archived" },
    visibility: { $ne: "hidden" },
  }).select({ gameSlug: 1, slug: 1, name: 1, features: 1, isDefault: 1, suppressesSeed: 1 }).lean();
  const titleRows = await CatalogGame.find({ slug: { $in: [...new Set([...readySlugs, ...editionRows.map((e) => e.gameSlug), ...(readySlugs.has("quake-ii-original") ? ["quake-ii-enhanced"] : [])])] } })
    .select({ slug: 1, title: 1, status: 1, published: 1 }).lean();

  const original = seedEditions.find((e) => e.gameSlug === "quake-ii-enhanced" && e.slug === "original");
  const fallbackOriginal = original && readySlugs.has("quake-ii-original") && !editionRows.some((e) => e.gameSlug === original.gameSlug && e.slug === original.slug)
    ? [{ gameSlug: original.gameSlug, slug: original.slug, name: original.name, features: original.features || [], isDefault: false }] : [];
  const eligible = readyPublishedHostableCatalog(titleRows, [...editionRows.filter((e) => !e.suppressesSeed), ...fallbackOriginal], profiles, readySlugs);
  const titles: Record<string, string> = Object.fromEntries(eligible.games.map((g) => [g.slug, g.title]));
  const gameSlugs = Object.keys(titles);

  const allEditionsMap = new Map<string, { gameSlug: string; slug: string; name: string }>();
  for (const e of eligible.editions) {
    allEditionsMap.set(`${e.gameSlug}:${e.slug}`, { gameSlug: e.gameSlug, slug: e.slug, name: e.name || e.slug });
  }
  const editionNames = Object.fromEntries([...allEditionsMap.values()].map((e) => [`${e.gameSlug}:${e.slug}`, e.name]));

  // Index existing profiles by unique key
  const existingByKey = profileByKey;
  const finalProfilesMap = new Map<string, unknown>();

  for (const slug of gameSlugs) {
    const baseKey = `${slug}:base`;
    let baseProfile = existingByKey.get(baseKey) || profiles.find((p) => p.gameSlug === slug && (p.editionSlug === null || p.editionSlug === undefined));
    if (!baseProfile) {
      baseProfile = {
        key: baseKey,
        gameSlug: slug,
        editionSlug: null,
        recipeSlug: slug,
        verification: "testing",
        blockedReason: null,
        queryKind: "none",
        queryVerified: false,
        joinVerified: false,
        enabled: false,
        rotationEligible: false,
        weight: 1,
        minimumOnlineMinutes: null,
        idleMinutes: null,
        cooldownMinutes: null,
        envelope: { ...getEffectiveEnvelope(null, slug), measuredThroughPlayers: 0 },
        sampleCount: 0,
      } as unknown as (typeof profiles)[number];
    }
    // Games whose only server is an edition's (RimWorld Together, Deus Ex HX)
    // have no base recipe to host.
    if (getPartyHostableGame(slug, null)) finalProfilesMap.set(baseProfile.key, baseProfile);

    // Editions for this game
    for (const ed of allEditionsMap.values()) {
      if (ed.gameSlug !== slug) continue;
      const editionKey = `${slug}:${ed.slug}`;
      const existing = existingByKey.get(editionKey) || profiles.find((p) => p.gameSlug === slug && p.editionSlug === ed.slug);
      if (existing) {
        finalProfilesMap.set(existing.key, existing);
      } else {
        finalProfilesMap.set(editionKey, {
          key: editionKey,
          gameSlug: slug,
          editionSlug: ed.slug,
          recipeSlug: baseProfile.recipeSlug || slug,
          verification: baseProfile.verification === "verified" || baseProfile.verification === "testing" ? baseProfile.verification : "testing",
          blockedReason: baseProfile.blockedReason || null,
          queryKind: baseProfile.queryKind || "none",
          queryVerified: baseProfile.queryVerified ?? false,
          joinVerified: baseProfile.joinVerified ?? false,
          enabled: false,
          rotationEligible: false,
          weight: 1,
          minimumOnlineMinutes: baseProfile.minimumOnlineMinutes ?? null,
          idleMinutes: baseProfile.idleMinutes ?? null,
          cooldownMinutes: baseProfile.cooldownMinutes ?? null,
          envelope: baseProfile.envelope ? { ...baseProfile.envelope } : { ...getEffectiveEnvelope(null, slug), measuredThroughPlayers: 0 },
          sampleCount: 0,
        });
      }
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
