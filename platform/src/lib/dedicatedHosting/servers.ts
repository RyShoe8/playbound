import { frontierEnabled } from "./frontierEnabled";
import { serverEditionIndex } from "../gameHost/serverEditions";
import { requiresRentalToken, sealToken } from "./rentalToken";
import { privateRuntimeFor, workerRuntimeFor } from "./privateRuntimes";
import { MIN_RENTAL_PLAYERS, rentalPlayerLimit } from "@/lib/gameHost/playerLimits";
/**
 * A customer's saved PlayBound Dedicated servers.
 *
 * Saved servers are CommunityServer rows with `ownerType: "user"` — the same
 * object automatic Community Servers use, so discovery, one-click join, the
 * agent's managed rooms and player queries all work unchanged. A stopped
 * server costs no slots and keeps its configuration; starting one claims its
 * slots through the entitlement service first.
 */
import { randomBytes } from "crypto";
import { Types } from "mongoose";
import dbConnect from "@/lib/db";
import CommunityServer from "@/lib/models/CommunityServer";
import CommunityServerProfile from "@/lib/models/CommunityServerProfile";
import { profileRecipeSlug } from "@/lib/communityHosting/profileRecipe";
import DedicatedSubscription from "@/lib/models/DedicatedSubscription";
import CatalogGame from "@/lib/models/CatalogGame";
import Edition from "@/lib/models/Edition";
import { availablePrivateWorkers, claimPrivateHostRoom, listManagedHostRooms, requestManagedHostRoom, stopManagedHostRoom } from "@/lib/gameHost/client";
import { allocateSlots, releaseSlots, RUNNABLE_STATUSES } from "./entitlement";
import { authorizeServer, recordActivity } from "./access";
import { applyLiveState } from "./liveControl";
import { forgetPlayers } from "./playerHistory";
import { validPark } from "./park";
import { allowedSlotSizes, getTier, OPENRA_HOSTED_EDITIONS, slotCapEnforced, tierGame, type HostingTier } from "./tier";
import { getHostableGame } from "@/lib/gameHost/catalog";
import { isPendingDedicatedProfile, rentalProfileAllowed } from "./pendingGames";
import { customerRuntimeAllocation } from "./runtimeAllocation";

export type Fail = { error: string; status: 400 | 403 | 404 | 409 | 503 };
const fail = (error: string, status: Fail["status"] = 400): Fail => ({ error, status });

export const VISIBILITIES = ["public", "unlisted", "private"] as const;
export type Visibility = (typeof VISIBILITIES)[number];
export const SERVER_NAME_MAX = 60;
export const DESCRIPTION_MAX = 300;

export function cleanServerName(raw: unknown): string | null {
  const name = String(raw ?? "").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > SERVER_NAME_MAX) return null;
  return name;
}

function cleanDescription(raw: unknown): string {
  return String(raw ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, DESCRIPTION_MAX);
}

/** The customer's current subscription for a tier (newest not yet expired). */
export async function currentSubscription(userId: string, tier?: string) {
  await dbConnect();
  if (!Types.ObjectId.isValid(userId)) return null;
  return DedicatedSubscription.findOne({ userId, ...(tier ? {tier}:{}), status: { $ne: "expired" } }).sort({ createdAt: -1 });
}

export async function listCustomerServers(subscriptionId: string) {
  await dbConnect();
  return CommunityServer.find({ ownerType: "user", dedicatedSubscriptionId: subscriptionId }).sort({ createdAt: 1 }).lean();
}

/** Servers other owners have given this user a role on. */
export async function sharedServers(userId: string) {
  await dbConnect();
  if (!Types.ObjectId.isValid(userId)) return [];
  const subs = await DedicatedSubscription.find({ "admins.userId": userId, status: { $ne: "expired" } }).select({ _id: 1 }).lean();
  const adminIds = subs.map((s) => s._id);
  const rows = await CommunityServer.find({ ownerType: "user", ownerId: { $ne: userId }, $or: [
    { "access.userId": userId }, { dedicatedSubscriptionId: { $in: adminIds } },
  ] }).sort({ name: 1 }).lean();
  const adminSet = new Set(adminIds.map(String));
  return rows.map((r) => ({
    ...r,
    role: adminSet.has(String(r.dedicatedSubscriptionId)) ? "administrator" :
      ((r.access as Array<{ userId: unknown; role: string }>) || []).find((a) => String(a.userId) === userId)?.role || "moderator",
  }));
}

/** Games this tier offers for new servers in a region, with their allowed sizes. */
export async function offeredGames(tier: HostingTier, regionKey: string, purchasedSlots: number) {
  const openraEditions = tier.arenaRevision ? [] : await Edition.find({ gameSlug: "openra", slug: { $in: [...OPENRA_HOSTED_EDITIONS] }, status: { $ne: "archived" }, visibility: { $ne: "hidden" }, suppressesSeed: { $ne: true } })
    .select("gameSlug slug name").lean();
  const visibleEditions = new Set(openraEditions.map(e => "openra:" + e.slug));
  const games = [...tier.games, ...openraEditions.map((edition) => tierGame(tier, `openra:${edition.slug}`))
    .filter((game): game is NonNullable<typeof game> => Boolean(game))]
    .filter(g => tier.arenaRevision || !g.profileKey.startsWith("openra:") || g.profileKey === "openra:base" || visibleEditions.has(g.profileKey))
    .filter((game, index, all) => all.findIndex((other) => other.profileKey === game.profileKey) === index)
    .filter((g) => g.enabled && g.newServerCreationEnabled && rentalProfileAllowed(g.profileKey) && (!g.supportedRegions.length || g.supportedRegions.includes(regionKey)));
  const profiles = await CommunityServerProfile.find({ key: { $in: games.map((g) => g.profileKey) } })
    .select({ key: 1, gameSlug: 1, editionSlug: 1, recipeSlug: 1, blockedReason: 1, verification: 1 })
    .lean();
  const byKey = new Map(profiles.map((p) => [p.key, p]));
  const catalog = await CatalogGame.find({ slug: { $in: games.map((g) => g.profileKey.split(":")[0]) } })
    .select("slug title maxPlayers").lean() as Array<{ slug: string; title?: string; maxPlayers?: number | null }>;
  const editions = await Edition.find({ gameSlug: { $in: catalog.map(g => g.slug) } }).select("gameSlug slug name").lean();
  const editionNames = serverEditionIndex(editions);
  const gameNames = new Map(catalog.map(g => [g.slug, g.title]));
  const gameCaps = new Map(catalog.map((row) => [row.slug, row.maxPlayers]));
  const capacity = games.some(g => workerRuntimeFor(g.profileKey)) ? await availablePrivateWorkers() : [];
  return games.map((g) => {
    const [gameSlug, edition] = g.profileKey.split(":");
    const profile = byKey.get(g.profileKey);
    const slug = profile?.gameSlug || gameSlug;
    const privateGame = workerRuntimeFor(g.profileKey);
    const limit = privateGame ? Math.max(0, ...capacity.filter(w => w.game === privateGame && w.region === regionKey)
      .map(w => w.maxSlots)) : Infinity;
    return {
      profileKey: g.profileKey,
      gameSlug: slug,
      gameTitle: gameNames.get(slug) || getHostableGame(slug)?.title || slug.replace(/-/g, " "),
      editionTitle: editionNames.get(`${slug}:${profile?.editionSlug ?? edition}`)?.name || (edition === "base" ? null : edition?.replace(/-/g, " ")),
      editionSlug: profile?.editionSlug ?? (edition === "base" ? null : edition),
      capEnforced: slotCapEnforced(profileRecipeSlug({ gameSlug: slug, editionSlug: profile?.editionSlug ?? (edition === "base" ? null : edition), recipeSlug: profile?.recipeSlug })),
      sizes: allowedSlotSizes(tier, g, purchasedSlots, gameCaps.get(slug)).filter(slots => slots <= limit),
    };
  }).filter((g) => g.sizes.length).sort((a, b) => a.gameTitle.localeCompare(b.gameTitle, undefined, { sensitivity: "base" }) || (a.editionTitle || "").localeCompare(b.editionTitle || ""));
}

export async function createServer(
  userId: string,
  input: { park?: unknown; token?: unknown; profileKey: string; name: unknown; description?: unknown; visibility?: unknown; slots: number; settings?: Record<string, unknown> }
) {
  const sub = await currentSubscription(userId);
  if (!sub) return fail("You need a PlayBound Dedicated subscription to create servers.", 403);
  const tier = await getTier(sub.tier);
  const game = tierGame(tier, String(input.profileKey || ""));
  if (input.profileKey === "re-volt-rvgl:base") return fail("Choose the Re-Volt Community Online edition for a dedicated server.");
  if (isPendingDedicatedProfile(String(input.profileKey || ""))) return fail("This game is planned for Dedicated Basic but is not ready to host yet.");
  if (!game || !game.enabled || !game.newServerCreationEnabled) return fail("That game isn't available for new servers.");
  if (game.supportedRegions.length && !game.supportedRegions.includes(sub.regionKey)) {
    return fail("That game isn't available in your hosting region.");
  }
  const slots = Number(input.slots);
  const gameSlug = game.profileKey.split(":")[0];
  const [, editionSlug] = game.profileKey.split(":");
  if (!tier.arenaRevision && gameSlug === "openra" && editionSlug !== "base" && !(await Edition.exists({ gameSlug, slug: editionSlug, status: { $ne: "archived" }, visibility: { $ne: "hidden" }, suppressesSeed: { $ne: true } }))) {
    return fail("That OpenRA edition isn't available for hosting.");
  }
  const catalogGame = await CatalogGame.findOne({ slug: gameSlug }).select("maxPlayers").lean();
  if (!allowedSlotSizes(tier, game, sub.slotCapacity, catalogGame?.maxPlayers).includes(slots)) return fail("That server size isn't available for this game.");
  if (slots > sub.slotCapacity) return fail(`Your plan has ${sub.slotCapacity} slots; this server needs ${slots}.`);
  const name = cleanServerName(input.name);
  if (!name) return fail(`Server name must be 2–${SERVER_NAME_MAX} characters.`);
  const visibility = VISIBILITIES.includes(input.visibility as Visibility) ? (input.visibility as Visibility) : "public";
  if (gameSlug === "battlefield-1943" && (editionSlug !== "reborn" || visibility !== "public")) {
    return fail("Select Battlefield 1943 Reborn and Public. Reborn has no server password.");
  }
  if (gameSlug === "soldier-of-fortune-platinum-edition" && visibility !== "public") {
    return fail("Soldier of Fortune currently supports public PlayBound hosting only; private access is not configured yet.");
  }
  const saved = await CommunityServer.countDocuments({ ownerType: "user", dedicatedSubscriptionId: sub._id });
  if (saved >= tier.maxSavedServers) {
    return fail(`You can save up to ${tier.maxSavedServers} servers. Delete one you no longer need first.`, 409);
  }
  const profile = await CommunityServerProfile.findOne({ key: game.profileKey }).lean();
  const [, edition] = game.profileKey.split(":");
  let _id = new Types.ObjectId();
  let sealedToken = sealToken(gameSlug,String(_id),input.token);
  if (requiresRentalToken(gameSlug) && !sealedToken) return fail(gameSlug === "valheim" ? "Use 8–32 letters, numbers, underscores or hyphens for your world password." : "Enter a valid private token for this game.");
  const needsPark = game.profileKey === "rollercoaster-tycoon:openrct2";
  if (needsPark && !validPark(input.park)) return fail("Choose a park or scenario up to 3 MiB.");
  // Validate the entire request before consuming a one-use worker. The token is bound to the final ID.
  const workerGame = workerRuntimeFor(game.profileKey);
  const assignment = workerGame ? await claimPrivateHostRoom(workerGame, sub.regionKey, slots) : null;
  if (workerGame && !assignment) return fail("No prepared worker is available for this game and region.", 409);
  if (assignment) {
    _id = new Types.ObjectId(assignment.id);
    if (sealedToken) sealedToken = sealToken(gameSlug, String(_id), input.token);
  }
  const server = await CommunityServer.create({
    ...(assignment ? { privateWorkerMaxSlots: assignment.maxSlots } : {}),
    ...(needsPark ? { startingPark: input.park } : {}),
    _id, ...(sealedToken ? {sealedToken} : {}),
    // Permanent identity: never derived from the editable name.
    slug: `${gameSlug}-${randomBytes(4).toString("hex")}`,
    name,
    description: cleanDescription(input.description),
    visibility,
    gameSlug: profile?.gameSlug || gameSlug,
    editionSlug: profile?.editionSlug ?? (edition === "base" ? null : edition),
    mod: profile?.mod || null,
    regionKey: sub.regionKey,
    profileKey: game.profileKey,
    privateRuntime: privateRuntimeFor(game.profileKey),
    settings: input.settings && typeof input.settings === "object" ? input.settings : {},
    desiredState: "stopped",
    runtimeState: "stopped",
    ownerType: "user",
    ownerId: userId,
    dedicatedSubscriptionId: sub._id,
    allocatedSlots: slots,
    slotsHeld: false,
  });
  const created = server.toObject();
  delete created.sealedToken;
  delete created.startingPark;
  return { server: created, status: 201 as const };
}

export async function updateServer(
  userId: string,
  serverId: string,
  input: { name?: unknown; description?: unknown; visibility?: unknown; slots?: unknown; stopWhenEmpty?:unknown }
) {
  const auth = await authorizeServer(userId, serverId, "server:configure");
  if ("error" in auth) return auth;
  const server = auth.server;
  const changes: string[] = [];
  let restartNeeded = false;
  if(input.stopWhenEmpty!==undefined){
    if(typeof input.stopWhenEmpty!=="boolean")return fail("Invalid idle preference");
    if(input.stopWhenEmpty!==server.stopWhenEmpty){
      server.stopWhenEmpty=input.stopWhenEmpty;
      server.emptySince=null;
      changes.push(input.stopWhenEmpty?"Enabled idle shutdown":"Disabled idle shutdown");
    }
  }
  if (input.name !== undefined) {
    const name = cleanServerName(input.name);
    if (!name) return fail(`Server name must be 2–${SERVER_NAME_MAX} characters.`);
    if (name !== server.name) {
      changes.push(`renamed "${server.name}" → "${name}"`);
      server.name = name;
      // The in-game name is set when the server starts.
      restartNeeded = server.desiredState === "running";
    }
  }
  if (input.description !== undefined) server.description = cleanDescription(input.description);
  if (input.visibility !== undefined) {
    if (!VISIBILITIES.includes(input.visibility as Visibility)) return fail("Unknown visibility");
    if (server.gameSlug === "battlefield-1943" && input.visibility !== "public") {
      return fail("Reborn supports public hosting only. It has no server password.");
    }
    if (server.gameSlug === "soldier-of-fortune-platinum-edition" && input.visibility !== "public") {
      return fail("Soldier of Fortune currently supports public PlayBound hosting only; private access is not configured yet.");
    }
    if (server.visibility !== input.visibility) changes.push(`visibility ${server.visibility} → ${input.visibility}`);
    server.visibility = input.visibility;
  }
  if (input.slots !== undefined) {
    const slots = Number(input.slots);
    if (slots !== server.allocatedSlots) {
      if (server.privateWorkerMaxSlots && slots > server.privateWorkerMaxSlots) return fail(`This room supports up to ${server.privateWorkerMaxSlots} players.`);
      if (server.slotsHeld || server.desiredState === "running") return fail("Stop the server before changing its size.", 409);
      const sub = await DedicatedSubscription.findById(server.dedicatedSubscriptionId).lean();
      const tier = await getTier(sub?.tier || "basic");
      const game = tierGame(tier, server.profileKey);
      const catalogGame = await CatalogGame.findOne({ slug: server.gameSlug }).select("maxPlayers").lean();
      if (!game || !allowedSlotSizes(tier, game, sub?.slotCapacity || 0, catalogGame?.maxPlayers).includes(slots)) return fail("That server size isn't available for this game.");
      changes.push(`size ${server.allocatedSlots} → ${slots} slots`);
      server.allocatedSlots = slots;
    }
  }
  await server.save();
  if (changes.length) await recordActivity(server._id, { id: userId }, "server_updated", changes.join("; "));
  return { server: server.toObject(), restartNeeded, status: 200 as const };
}

export async function replaceRentalToken(userId: string, serverId: string, token: unknown) {
  const auth = await authorizeServer(userId, serverId, "server:configure");
  if ("error" in auth) return auth;
  const server = auth.server;
  if (String(server.ownerId) !== userId || !requiresRentalToken(server.gameSlug) || server.privateRuntime !== server.gameSlug)
    return fail("Only the owner of a private token-based server can update its token.",403);
  const sealedToken = sealToken(server.gameSlug,String(server._id),token);
  if (!sealedToken) return fail(server.gameSlug === "valheim" ? "Use 8–32 letters, numbers, underscores or hyphens for your world password." : "Enter a valid private server token.");
  const result = await CommunityServer.updateOne({
    _id:server._id, ownerId:userId, ownerType:"user", desiredState:"stopped", slotsHeld:{$ne:true},
  }, {$set:{sealedToken}});
  if (!result.matchedCount) return fail("Stop the server before changing its credentials.",409);
  return {ok:true, status:200};
}

/** Claim the server's slots, then ask the agent for its room. Releases the slots if the start is refused. */
export async function rentalBlock(server:{_id:unknown;profileKey:string;dedicatedSubscriptionId?:unknown}){
  const policy=await (await import("./arenaStore")).activePolicy();
  if(!policy)return null;
  const sub=await DedicatedSubscription.findById(server.dedicatedSubscriptionId).lean();
  if(!sub||!(RUNNABLE_STATUSES as readonly string[]).includes(String(sub.status)))return "Subscription unavailable";
  const {canStart}=await import("./arenaPolicy");
  if(!canStart(policy,{server:String(server._id),subscription:String(sub._id),key:server.profileKey,tier:sub.tier}))return "Server starts disabled for this option";
  const {catalogSnapshot}=await import("../gameHost/catalogSnapshot");
  const snapshot=await catalogSnapshot();
  const row=snapshot.describe(server.profileKey);
  const regionLimits = policy.rules.find(r=>r.key===server.profileKey)?.limits[sub.tier as keyof typeof policy.rules[number]["limits"]]?.supportedRegions;
  if(snapshot.stale || snapshot.degraded)return "VPS health unavailable. Try again shortly.";
  if(snapshot.region!==sub.regionKey || (regionLimits?.length && !regionLimits.includes(sub.regionKey)))return "Check server region";
  if(!row.ready)return row.reason;
  if((await getTier(sub.tier)).startsDisabled)return "Server starts temporarily paused";
  return null;
}
export async function startServer(userId: string, serverId: string) {
  const auth = await authorizeServer(userId, serverId, "server:start");
  if ("error" in auth) return auth;
  const server = auth.server;
  const sub = await DedicatedSubscription.findById(server.dedicatedSubscriptionId).lean();
  if (!sub) return fail("Subscription not found", 404);
  if (!(RUNNABLE_STATUSES as readonly string[]).includes(String(sub.status))) return fail("Your hosting subscription is not active.", 403);
  const tier = await getTier(sub.tier);
  if (tier.startsDisabled) return fail("Server starts are temporarily paused. Please try again later.", 503);
  const game = tierGame(tier, server.profileKey);
  if (isPendingDedicatedProfile(server.profileKey)) return fail("This game is planned for Dedicated Basic but is not ready to host yet.", 503);
  if(tier.arenaRevision){
    const blocked=await rentalBlock(server);
    if(blocked)return fail(blocked,503);
  }else if (!game || !game.enabled || !game.existingServerStartEnabled) return fail("This game is temporarily unavailable for hosting.", 503);

  const held = await allocateSlots(String(sub._id), String(server._id), server.allocatedSlots);
  if(!held.ok && held.code==="ALREADY_HELD")return server.desiredState==="running"?{ok:true as const,status:200 as const}:fail("Server is starting. Refresh to see its status.",409);
  if (!held.ok) return fail(held.error, held.code === "INSUFFICIENT_SLOTS" ? 409 : 403);

  const result = await launchRoom(server);
  if (result.status === "failed") {
    await releaseSlots(String(server._id));
    await CommunityServer.updateOne({ _id: server._id }, { $set: { desiredState: "stopped", runtimeState: "failed", decisionReason: result.error || "Start failed" } });
    return fail(result.error || "The server couldn't be started.", 503);
  }
  await CommunityServer.updateOne(
    { _id: server._id },
    { $set: { desiredState: "running", runtimeState: result.status === "running" ? "running" : "pending", decisionReason: "OWNER_START", recoveryAttempts: 0 } }
  );
  await recordActivity(server._id, { id: userId }, "server_started", `${server.allocatedSlots} slots`);
  await applyLiveStateNow(server);
  return { ok: true as const, status: 200 as const };
}

/** Best effort: bans and rotation onto the room that just started. Reconcile retries if this misses. */
async function applyLiveStateNow(server: { _id: unknown; gameSlug: string; bans?: Array<{ address: string }>; mapRotation?: string[] }) {
  try {
    const listed = await listManagedHostRooms();
    if (!listed.ok) return;
    const r = listed.rooms.find((x) => x.communityServerId === String(server._id));
    if (r && (await applyLiveState(server, r.roomId))) {
      await CommunityServer.updateOne({ _id: server._id }, { $set: { liveStateRoomId: r.roomId } });
    }
  } catch {
    /* reconcile applies it on its next pass */
  }
}

/** Ask the agent for this server's room, with its slot count as the enforced player cap. */
export async function launchRoom(server: {
  visibility?: string;
  _id: unknown; gameSlug: string; editionSlug?: string | null; mod?: string | null; name: string;
  privateRuntime?: string | null; privateWorkerMaxSlots?: number | null; profileKey: string; allocatedSlots: number; dedicatedSubscriptionId?: unknown; settings?: Record<string, unknown> | null;
}) {
  if (isPendingDedicatedProfile(server.profileKey)) {
    return { status: "failed" as const, error: "This game is planned for Dedicated Basic but is not ready to host yet." };
  }
  const block=await rentalBlock(server);
  if(block)return {status:"failed" as const,error:block};
  const catalogGame = await CatalogGame.findOne({ slug: server.gameSlug }).select("maxPlayers").lean();
  const max = rentalPlayerLimit(server.profileKey, catalogGame?.maxPlayers);
  if (!Number.isInteger(server.allocatedSlots) || server.allocatedSlots < MIN_RENTAL_PLAYERS || server.allocatedSlots > max) {
    return { status: "failed" as const, error: `Choose between ${MIN_RENTAL_PLAYERS} and ${max} players for this server before starting.` };
  }
  const profile = await CommunityServerProfile.findOne({ key: server.profileKey }).select({ recipeSlug: 1 }).lean();
  const recipeSlug = profileRecipeSlug({ gameSlug: server.gameSlug, editionSlug: server.editionSlug, recipeSlug: profile?.recipeSlug });
  if ((server.gameSlug === "battlefield-1943" || recipeSlug === "battlefield-1943-reborn") &&
      (recipeSlug !== "battlefield-1943-reborn" || server.profileKey !== "battlefield-1943:reborn" ||
       server.editionSlug !== "reborn" || server.visibility !== "public")) {
    return { status: "failed" as const, error: "Only public Reborn servers are supported for Battlefield 1943." };
  }
  if ((server.gameSlug === "arma-3" || recipeSlug === "arma-3") &&
      (recipeSlug !== "arma-3" || server.gameSlug !== "arma-3" || server.profileKey !== "arma-3:base" ||
       server.mod || (server.editionSlug && !["base", "official"].includes(server.editionSlug)))) {
    return { status: "failed" as const, error: "Only the base Arma 3 server is supported." };
  }
  if ([recipeSlug,server.gameSlug,server.profileKey.split(":")[0]].includes("monster-hunter-frontier") &&
      (recipeSlug !== "monster-hunter-frontier" || server.gameSlug !== recipeSlug ||
       server.profileKey !== "monster-hunter-frontier:base" || server.mod || server.editionSlug ||
       server.allocatedSlots > 8 || !frontierEnabled())) {
    return {status:"failed" as const,error:"Frontier requires a secure host connection and a base room with up to eight hunters."};
  }
  const privateGame = server.privateRuntime;
  const expectedRuntime = privateRuntimeFor(server.profileKey);
  if ((server.gameSlug === "renegade-x" || recipeSlug === "renegade-x" || expectedRuntime === "renegade-x") &&
      (recipeSlug !== "renegade-x" || server.gameSlug !== recipeSlug || privateGame !== recipeSlug ||
       server.profileKey !== "renegade-x:base" || server.mod || server.allocatedSlots > 8 ||
       (server.editionSlug && !["base", "official"].includes(server.editionSlug)))) {
    return { status: "failed" as const, error: "Select the base Renegade X server with up to eight players." };
  }
  if ((server.gameSlug === "firestorm" || recipeSlug === "firestorm" || expectedRuntime === "firestorm") &&
      (recipeSlug !== "firestorm" || server.gameSlug !== recipeSlug || privateGame !== recipeSlug ||
       server.profileKey !== "firestorm:base" || server.mod || server.allocatedSlots > 16 ||
       (server.editionSlug && !["base", "official"].includes(server.editionSlug)))) {
    return { status: "failed" as const, error: "Select the base Firestorm server with up to 16 players." };
  }
  if (recipeSlug === "unfortunate-spacemen" && (privateGame !== recipeSlug || server.gameSlug !== recipeSlug || server.mod ||
      (server.editionSlug && !["base","official"].includes(server.editionSlug)))) {
    return {status:"failed" as const,error:"Select the base Unfortunate Spacemen server and save its own Steam token."};
  }
  if (recipeSlug === "aneurism-iv" && privateGame !== recipeSlug) return {status:"failed" as const,error:"Private ANEURISM room identity required."};
  if (privateGame && (recipeSlug !== privateGame || expectedRuntime !== privateGame)) {
    return { status: "failed" as const, error: "Saved private runtime does not match this server profile." };
  }
  const settings: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(server.settings || {})) {
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") settings[k] = v;
  }
  // RVGL's host client owns the lobby limit. The isolated runtime accepts no
  // unverified settings; purchased slots still set its resource envelope.
  if (recipeSlug === "renegade-x") settings.map = "CNC-Canyon";
  if (recipeSlug !== "re-volt-rvgl") settings.maxPlayers = server.allocatedSlots;
  let resourceLimits;
  try { resourceLimits = await customerRuntimeAllocation(server, recipeSlug); }
  catch (error) { return { status: "failed" as const, error: error instanceof Error ? error.message : "Invalid resource allocation" }; }
  let sealedToken: string | undefined;
  if (privateGame && requiresRentalToken(privateGame)) {
    const record = await CommunityServer.findOne({_id:server._id,ownerType:"user",privateRuntime:privateGame}).select("+sealedToken").lean();
    if (!record?.sealedToken) return {status:"failed" as const,error:"Save the private server token in My Servers before starting."};
    sealedToken = record.sealedToken;
  }
  const startingPark = recipeSlug === "openrct2" ? (await CommunityServer.findOne({
    _id: server._id, ownerType: "user", profileKey: "rollercoaster-tycoon:openrct2",
  }).select("+startingPark").lean())?.startingPark : undefined;
  if (recipeSlug === "openrct2" && !validPark(startingPark)) return {status:"failed" as const,error:"Missing starting park."};
  return requestManagedHostRoom({
    ...(startingPark ? { startingPark } : {}),
    ...(sealedToken ? {sealedToken} : {}),
    communityServerId: String(server._id),
    gameSlug: recipeSlug,
    editionSlug: server.editionSlug || null,
    mod: server.mod || null,
    name: server.name,
    settings: recipeSlug === "monster-hunter-frontier" ? {maxPlayers:server.allocatedSlots} : settings,
    customerOwned: true,
    ...(server.privateWorkerMaxSlots ? { privateWorker: true } : {}),
    // ANEURISM uses the Steam namespace supervisor with its own UID per room.
    ...(privateGame && expectedRuntime && expectedRuntime !== "aneurism-iv" ? { identityProfile: `${expectedRuntime}-unix-v1` as const } : {}),
    ...(recipeSlug === "arma-3" || recipeSlug === "tf2-classified" || recipeSlug === "alien-swarm-reactive-drop" || recipeSlug === "ddnet" || recipeSlug === "openrct2" ? {identityProfile: `${recipeSlug}-unix-v1` as const} : {}),
    ...(recipeSlug === "openspades" ? { identityProfile: "openspades-unix-v1" as const } : {}),
    ...(recipeSlug === "unreal-tournament" ? { identityProfile: "unreal-tournament-unix-v1" as const } : {}),
    ...(recipeSlug === "fistful-of-frags" ? { identityProfile: "fistful-of-frags-unix-v1" as const } : {}),
    ...(recipeSlug === "no-more-room-in-hell" ? { identityProfile: "no-more-room-in-hell-unix-v1" as const } : {}),
    ...(recipeSlug === "star-wars-jedi-knight-ii" ? { identityProfile: "star-wars-jedi-knight-ii-unix-v1" as const } : {}),
    ...(recipeSlug === "arma-cold-war-assault-remastered" ? { identityProfile: "arma-cold-war-assault-remastered-unix-v1" as const } : {}),
    ...(recipeSlug === "re-volt-rvgl" ? { identityProfile: "re-volt-rvgl-unix-v1" as const } : {}),
    ...(resourceLimits ? { resourceLimits } : {}),
  });
}

/** Stop the room; slots come back only once the agent confirms it has stopped. */
export async function stopServer(userId: string, serverId: string) {
  const auth = await authorizeServer(userId, serverId, "server:stop");
  if ("error" in auth) return auth;
  const server = auth.server;
  await recordActivity(server._id, { id: userId }, "server_stopped");
  await CommunityServer.updateOne({ _id: server._id }, { $set: { desiredState: "stopped", decisionReason: "OWNER_STOP" } });
  const stopped = await stopManagedHostRoom(String(server._id));
  if (!stopped.ok) {
    // Reconcile releases the slots once the room is confirmed gone.
    return fail(`Stop requested; the host didn't confirm yet (${stopped.error}).`, 503);
  }
  await CommunityServer.updateOne(
    { _id: server._id },
    { $set: { runtimeState: "stopped", health: "unknown", playerCount: null, host: null, port: null, steamServerId: null, onlineSince: null } }
  );
  await releaseSlots(String(server._id));
  return { ok: true as const, status: 200 as const };
}

/**
 * Restart in place. The slots stay held throughout — stopping and starting
 * through the entitlement would open a gap in which another server could take
 * them. If the relaunch fails the server stays wanted-online and reconcile
 * brings it back.
 */
export async function restartServer(userId: string, serverId: string) {
  const auth = await authorizeServer(userId, serverId, "server:restart");
  if ("error" in auth) return auth;
  const server = auth.server;
  if (isPendingDedicatedProfile(server.profileKey)) return fail("This game is planned for Dedicated Basic but is not ready to host yet.", 503);
  if (server.desiredState !== "running" || !server.slotsHeld) return startServer(userId, serverId);
  const blocked=await rentalBlock(server);
  if(blocked)return fail(blocked,503);
  await recordActivity(server._id, { id: userId }, "server_restarted");
  const stopped = await stopManagedHostRoom(String(server._id));
  if (!stopped.ok) return fail(`The host didn't confirm the stop (${stopped.error}).`, 503);
  const result = await launchRoom(server);
  await CommunityServer.updateOne(
    { _id: server._id },
    { $set: { runtimeState: result.status === "failed" ? "failed" : result.status === "running" ? "running" : "pending", host: null, port: null, steamServerId: null, playerCount: null, decisionReason: result.status === "failed" ? `RESTART_FAILED: ${result.error || ""}` : "OWNER_RESTART" } }
  );
  if (result.status === "failed") return fail(result.error || "The server didn't come back up; PlayBound will keep trying.", 503);
  await applyLiveStateNow(server);
  return { ok: true as const, status: 200 as const };
}

export async function deleteServer(userId: string, serverId: string) {
  const auth = await authorizeServer(userId, serverId, "server:delete");
  if ("error" in auth) return auth;
  const server = auth.server;
  if (server.desiredState === "running" || server.slotsHeld) return fail("Stop the server before deleting it.", 409);
  await CommunityServer.deleteOne({ _id: server._id, slotsHeld: { $ne: true } });
  await forgetPlayers(server._id);
  return { ok: true as const, status: 200 as const };
}
