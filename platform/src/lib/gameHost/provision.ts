/**
 * Attach / release a VPS dedicated room on a party document.
 * Soft-fails so parties still work if the host box is down.
 */

import { partyBrowserName } from "./partyLimits";
import type { Document } from "mongoose";
import User from "@/lib/models/User";
import CommunityHostingConfig from "@/lib/models/CommunityHostingConfig";
import { getHostedInGameSteps } from "@/lib/multiplayer/adapters";
import { createHostRoom, deleteHostRoom, isGameHostConfigured, listHostRooms, type InstallProgress } from "./client";
import {
  emptyHostedPayload,
  getPartyHostableGame,
  PARTY_DEDICATED_GAMES,
  partyDedicatedPlayerLimit,
  type HostedStatus,
} from "./catalog";
import { defaultHostMode } from "@/lib/multiplayer/hostModes";
import { openRaEditionAllowsStockModPicker } from "@/lib/multiplayer/openRaMod";
import { coerceSettingValues } from "@/lib/serverControl/settings";
import { resolvePartyWorld } from "@/lib/savedWorlds";
import {
  partyEventProps,
  trackPartyEvent,
  trackPartyFailure,
  trackPartyOk,
} from "@/lib/playTogether/partyTelemetry";

export type PartyHostFields = {
  roomId?: string | null;
  status?: HostedStatus;
  host?: string | null;
  port?: number | null;
  name?: string | null;
  error?: string | null;
  roomCode?: string | null;
  provisionedAt?: Date | null;
  pendingAt?: Date | null;
  /** Never stored. Added while a pending start is read; see partyStart.ts. */
  install?: InstallProgress | null;
  /** What the host chose before the room was asked for. See serverControl. */
  settings?: Record<string, unknown> | null;
  /**
   * Party leader PlayBound username — TES3MP admin allowlist. Kept on the
   * hosted payload so a settings restart can re-inject without another User lookup.
   */
  leaderUsername?: string | null;
};

type PartyLike = Document & {
  _id: { toString(): string };
  gameSlug: string;
  leaderId?: string | null;
  name?: string | null;
  /** Leader's OS, so these server-side events can be attributed. */
  leaderOs?: string | null;
  editionSlug?: string | null;
  openRaMod?: string | null;
  modSlugs?: string[];
  maxSize?: number;
  hosted?: PartyHostFields;
  members?: Array<{ userId: unknown }>;
  savedWorldId?: unknown;
  hostingSource?: string | null;
  keepWorld?: boolean | null;
  save: () => Promise<unknown>;
};

/** Pure: should this party's room run on (and create) a saved world? */
export function keepsPartyWorld(party: { hostingSource?: string | null; keepWorld?: boolean | null; savedWorldId?: unknown }): boolean {
  if (party.hostingSource !== "subscription") return true;
  return party.keepWorld === true || Boolean(party.savedWorldId);
}

function ensureHosted(party: PartyLike): PartyHostFields {
  if (!party.hosted) {
    (party as { hosted: PartyHostFields }).hosted = {};
  }
  return party.hosted!;
}

/** Clear Mongo hosted state when the VPS room is gone (crash, idle timeout, redeploy). */
export async function reconcilePartyHostAlive(party: PartyLike): Promise<void> {
  const hosted = party.hosted;
  if (!hosted?.roomId || hosted.status !== "ready") return;
  if (!isGameHostConfigured()) return;

  const listed = await listHostRooms();
  if (!listed.ok) return;

  const alive = listed.rooms.some((room) => room.roomId === hosted.roomId);
  if (alive) return;

  hosted.roomId = null;
  hosted.status = "none";
  hosted.host = null;
  hosted.port = null;
  hosted.name = null;
  hosted.error = null;
  hosted.roomCode = null;
  await party.save();
}

export async function provisionPartyHost(party: PartyLike): Promise<boolean> {
  const slug = String(party.gameSlug || "");
  const recipe = getPartyHostableGame(slug, party.editionSlug);
  if (!recipe) return false;

  await reconcilePartyHostAlive(party);
  const hosted = ensureHosted(party);
  if (hosted.status === "ready" && hosted.host && hosted.port) return true;

  if (!isGameHostConfigured()) {
    hosted.status = "failed";
    hosted.error = "PlayBound game host is not configured on this deployment.";
    await party.save();
    return false;
  }

  hosted.status = "pending";
  hosted.pendingAt = new Date();
  hosted.error = null;
  await party.save();

  let name = typeof party.name === "string" && party.name.trim() ? party.name.trim() : "";
  let leaderUsername: string | null = null;
  if (party.leaderId) {
    try {
      const leader = await User.findById(party.leaderId).select("username").lean();
      if (leader?.username) {
        leaderUsername = String(leader.username);
        if (!name) name = `${leader.username}'s Server`;
      }
    } catch {
      /* ignore db lookup failures, fallback to default below */
    }
  }
  if (!name) name = "PlayBound Server";
  // The MWLL browser is the join path. Match the server's ASCII and length
  // constraints and keep two parties with the same name distinguishable.
  if (recipe.slug === "mechwarrior-living-legends") {
    name = partyBrowserName(name, String(party._id));
  }
  /*
   * The agent keys its recipes by its own slug, which is not always the
   * catalog's — 0 A.D. is `0ad` here and `0-ad` on the box. Sending the
   * catalog slug would have the agent look up a recipe it does not have.
   */
  const hostSlug = recipe.slug;
  /*
   * Start it as the host asked for it.
   *
   * Settings chosen before the room existed are stored on the party (see the
   * pre-launch phase in serverControl/partyServer.ts). Sending them here is
   * what makes that choice free: without it the only way to change a map was
   * to start a room on the wrong one and restart it, which drops the party.
   *
   * Re-coerced rather than trusted, because the profile may have changed since
   * they were saved — anything the game no longer declares is dropped instead
   * of being handed to the agent.
   */
  const planned = coerceSettingValues(hostSlug, (hosted.settings as Record<string, unknown>) || {});
  if (PARTY_DEDICATED_GAMES[hostSlug]) {
    const config = await CommunityHostingConfig.findOne({ key: "global" }).select({ maxPlayersPerServer: 1 }).lean();
    planned.values.maxPlayers = partyDedicatedPlayerLimit(hostSlug, Number(config?.maxPlayersPerServer ?? 16));
  }
  /*
   * Only pass party.openRaMod for Official OpenRA. Fixed-mod editions (CA,
   * RA2, OpenE2140, …) must not let a stale stock-mod choice override the
   * edition-implied Game.Mod on the VPS recipe.
   */
  const stockOpenRaMod =
    slug === "openra" && openRaEditionAllowsStockModPicker(party.editionSlug || null)
      ? party.openRaMod || null
      : null;
  // Persistent world for games that keep saves; created on first start.
  // A party on a hosting plan keeps a world only when the leader opted in.
  let saveKey: string | null = null;
  try {
    saveKey = keepsPartyWorld(party) ? await resolvePartyWorld(party) : null;
    if (saveKey && String(party.savedWorldId || "") !== saveKey) party.savedWorldId = saveKey;
  } catch (err) {
    console.warn("[provision] saved world lookup failed:", err);
  }
  // Saved before the wait, because a long download can outlive this request.
  hosted.leaderUsername = leaderUsername;
  await party.save();
  const result = await createHostRoom({
    gameSlug: hostSlug,
    partyId: String(party._id),
    name,
    editionSlug: party.editionSlug || null,
    mod: slug === "arma-cold-war-assault-remastered" ? (party.modSlugs || []).join(";") : stockOpenRaMod,
    settings: Object.keys(planned.values).length ? planned.values : undefined,
    leaderUsername,
    saveKey,
  });

  if ("error" in result && result.interrupted) {
    // Only the wait ended. The host is still fetching the game, and the party's
    // polling shows its progress and picks up the finished server.
    const listed = await listHostRooms();
    if (listed.ok && listed.starts?.[String(party._id)]?.status === "pending") return false;
  }
  if ("error" in result) {
    hosted.status = "failed";
    hosted.error = result.error;
    await party.save();
    trackPartyFailure("host", {
      op: "provision",
      ...partyEventProps(party),
      gameSlug: slug,
      message: result.error,
    });
    trackPartyEvent("party_hosted_failed", {
      ...partyEventProps(party),
      gameSlug: slug,
      message: result.error,
    });
    return false;
  }

  hosted.status = "ready";
  hosted.roomId = result.roomId;
  hosted.host = result.host;
  hosted.port = result.port;
  hosted.name = result.name || name;
  hosted.roomCode = result.roomCode || null;
  hosted.error = null;
  hosted.provisionedAt = new Date();
  try {
    await party.save();
  } catch (err) {
    await deleteHostRoom(result.roomId);
    throw err;
  }
  trackPartyOk("host", { op: "provision", ...partyEventProps(party), gameSlug: slug });
  trackPartyEvent("party_hosted_ready", {
    ...partyEventProps(party),
    gameSlug: slug,
    host: result.host,
    port: result.port,
  });
  return true;
}

export async function releasePartyHost(party: PartyLike): Promise<void> {
  const hosted = party.hosted;
  if (!hosted?.roomId) {
    if (hosted && getPartyHostableGame(String(party.gameSlug || ""), party.editionSlug)) {
      hosted.status = "none";
      hosted.host = null;
      hosted.port = null;
      hosted.error = null;
      hosted.roomCode = null;
    }
    return;
  }

  const deleted = await deleteHostRoom(hosted.roomId);
  if (!deleted) {
    hosted.status = "release-pending";
    hosted.error = "Failed to release host room; retry later";
    return;
  }
  hosted.roomId = null;
  hosted.status = "none";
  hosted.host = null;
  hosted.port = null;
  hosted.name = null;
  hosted.error = null;
  hosted.roomCode = null;
}

export function hostedPayloadFromDoc(
  gameSlug: string,
  hostMode: string | null,
  hosted?: PartyHostFields | null,
  editionSlug?: string | null
) {
  const resolvedMode = hostMode || defaultHostMode(gameSlug, editionSlug);
  const isDedicated = resolvedMode === "dedicated";
  const base = emptyHostedPayload(gameSlug);
  const recipe = getPartyHostableGame(gameSlug, editionSlug);
  const enabled = isDedicated && Boolean(recipe);
  /*
   * Same reasoning as the virtual-LAN payload: without this the launcher
   * cannot tell "the room is still starting" from "this deployment has no game
   * host configured", so it blocked the launch and told the player to retry
   * something that would never become ready.
   */
  const configured = isGameHostConfigured();
  const ready = hosted?.status === "ready" && Boolean(hosted.host && hosted.port);
  const steps = enabled
    ? getHostedInGameSteps(recipe!.slug, editionSlug, gameSlug, ready ? hosted?.name : null)
    : [];
  if (!hosted) return { ...base, enabled, configured, steps };
  return {
    enabled,
    configured,
    status: (hosted.status as HostedStatus) || "none",
    // Never disclose or launch against an allocated address while its game
    // process is still loading. The agent only marks ready after port bind.
    host: ready ? hosted.host || null : null,
    port: ready && typeof hosted.port === "number" ? hosted.port : null,
    name: ready ? hosted.name || null : null,
    error: hosted.error || null,
    roomCode: ready ? hosted.roomCode || null : null,
    ...(hosted.status === "pending" && hosted.install ? { install: hosted.install } : {}),
    steps,
  };
}

/**
 * Join Game already speaks `hosted.host:hosted.port`. Mapping a picked public
 * server into that shape means existing launchers connect without a rebuild
 * that understands `publicServer`.
 *
 * `configured: true` is load-bearing: the launcher treats configured=false as
 * "this deployment has no game host", which is the VPS path, not a community
 * list.
 */
export function hostedPayloadForPublicServer(server?: {
  host?: string | null;
  port?: number | null;
  name?: string | null;
} | null) {
  const host = typeof server?.host === "string" && server.host.trim() ? server.host.trim() : null;
  const port = typeof server?.port === "number" && server.port > 0 ? server.port : null;
  const picked = Boolean(host && port);
  return {
    enabled: true,
    configured: true,
    status: (picked ? "ready" : "none") as HostedStatus,
    host: picked ? host : null,
    port: picked ? port : null,
    name: picked ? server?.name || null : null,
    error: picked ? null : "Pick a public server to play on.",
    roomCode: null as string | null,
    steps: [] as string[],
  };
}
