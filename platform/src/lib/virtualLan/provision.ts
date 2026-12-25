/**
 * Attach / release a party's overlay segment.
 *
 * Mirrors `gameHost/provision.ts` deliberately: same soft-fail contract, same
 * status vocabulary, so Join Game treats "the VPS is down" and "the overlay is
 * down" the same way — the party still forms, the game still launches, only
 * the automatic part is missing.
 */

import type { Document } from "mongoose";
import Party from "@/lib/models/Party";
import {
  createPartyNetwork,
  deletePartyNetwork,
  isVirtualLanConfigured,
  managementUrl,
  type NetBirdParty,
} from "./client";
import { getMultiplayerAdapter, getVirtualLanConfig, isVirtualLanGame } from "@/lib/multiplayer/adapters";
import { resolvedHostMode } from "@/lib/multiplayer/hostModes";
import {
  partyEventProps,
  trackPartyEvent,
  trackPartyFailure,
  trackPartyOk,
} from "@/lib/playTogether/partyTelemetry";

export type PartyLanStatus = "none" | "pending" | "ready" | "failed";

/** How long a pending overlay can sit before we treat the attempt as dead. */
const LAN_PENDING_STALE_MS = 45_000;

export type PartyLanFields = Partial<NetBirdParty> & {
  status?: PartyLanStatus;
  error?: string | null;
  provisionedAt?: Date | null;
  pendingAt?: Date | null;
};

type PartyLike = Document & {
  _id: { toString(): string };
  gameSlug: string;
  editionSlug?: string | null;
  /** Leader's OS, so these server-side events can be attributed. */
  leaderOs?: string | null;
  maxSize?: number;
  /** Where the room runs. A self-hosted room needs the overlay to be reachable. */
  hostMode?: string | null;
  lan?: PartyLanFields;
  save: () => Promise<unknown>;
};

function isLanPendingStale(lan?: PartyLanFields | null): boolean {
  if (!lan || lan.status !== "pending") return false;
  const started = lan.pendingAt ? new Date(lan.pendingAt).getTime() : 0;
  // Missing timestamp = leftover from before pendingAt existed; safe to retry.
  if (!started) return true;
  return Date.now() - started > LAN_PENDING_STALE_MS;
}

/** True when Ready/Join should kick provisioning again (including stale pending). */
export function partyLanNeedsProvision(lan?: PartyLanFields | null): boolean {
  const status = lan?.status || "none";
  return status === "none" || status === "failed" || isLanPendingStale(lan);
}

/**
 * Does this party need an overlay segment?
 *
 * Two reasons, not one. A virtual-lan game always needs it — the game finds
 * peers by LAN discovery and has no address to dial. A self-hosted room needs
 * it for a different reason: the host is behind their own NAT, and the overlay
 * is what makes them addressable to the rest of the party without port
 * forwarding. Gating solely on the game's adapter type, as this did, meant a
 * self-hosted room on any other game had no reachable path to the host.
 */
function partyNeedsOverlay(party: PartyLike, slug: string): boolean {
  return resolvedHostMode(slug, party.hostMode, null, party.editionSlug) === "self";
}

function ensureLan(party: PartyLike): PartyLanFields {
  if (!party.lan) {
    (party as { lan: PartyLanFields }).lan = {};
  }
  return party.lan!;
}

export async function provisionPartyLan(party: PartyLike): Promise<boolean> {
  const slug = String(party.gameSlug || "");
  if (!partyNeedsOverlay(party, slug)) return false;

  const lan = ensureLan(party);
  if (lan.status === "ready" && lan.setupKey) return true;
  if (lan.status === "pending" && !isLanPendingStale(lan)) return false;
  if (!isVirtualLanConfigured()) return false;

  const previousStatus = lan.status || "none";
  const previousPendingAt = lan.pendingAt || null;
  const pendingAt = new Date();
  const claimed = await Party.updateOne(
    {
      _id: party._id, hostMode: { $in: ["self", null] }, gameSlug: slug,
      "lan.status": previousStatus === "none" ? { $in: [null, "none"] } : previousStatus,
      ...(previousStatus === "pending" ? { "lan.pendingAt": previousPendingAt } : {}),
    },
    { $set: { "lan.status": "pending", "lan.pendingAt": pendingAt, "lan.error": null } }
  );
  if (!claimed.modifiedCount) return false;
  lan.status = "pending";
  lan.pendingAt = pendingAt;
  lan.error = null;

  const result = await createPartyNetwork({
    partyId: String(party._id),
    name: "PlayBound.club Party",
    maxPeers: Number(party.maxSize) || 8,
  });

  if ("error" in result) {
    const updated = await Party.updateOne(
      { _id: party._id, hostMode: { $in: ["self", null] }, gameSlug: slug, "lan.status": "pending", "lan.pendingAt": pendingAt },
      { $set: { "lan.status": "failed", "lan.error": result.error, "lan.pendingAt": null } }
    );
    if (!updated.modifiedCount) return false;
    lan.status = "failed";
    lan.error = result.error;
    lan.pendingAt = null;
    const netbirdStatus = /NetBird (\d+)/.exec(result.error)?.[1];
    trackPartyFailure("lan", {
      op: "provision",
      ...partyEventProps(party),
      gameSlug: slug,
      message: result.error,
      status: netbirdStatus ? Number(netbirdStatus) : undefined,
      code: netbirdStatus ? `NETBIRD_${netbirdStatus}` : "NETBIRD_PROVISION_FAILED",
    });
    trackPartyEvent("party_lan_failed", {
      ...partyEventProps(party),
      gameSlug: slug,
      message: result.error,
      code: netbirdStatus ? `NETBIRD_${netbirdStatus}` : "NETBIRD_PROVISION_FAILED",
      status: netbirdStatus ? Number(netbirdStatus) : undefined,
      htmlDashboardLeak: /dashboard HTML instead of JSON/i.test(result.error),
    });
    return false;
  }

  // A leader can switch back to Public or Dedicated while NetBird is creating
  // the segment. Commit only if this is still the same self-host attempt;
  // otherwise tear down the newly created resources instead of resurrecting it.
  let committed = false;
  try {
    const updated = await Party.updateOne(
      { _id: party._id, hostMode: { $in: ["self", null] }, gameSlug: slug, "lan.status": "pending", "lan.pendingAt": pendingAt },
      { $set: {
        "lan.status": "ready", "lan.groupId": result.groupId,
        "lan.policyId": result.policyId, "lan.setupKeyId": result.setupKeyId,
        "lan.setupKey": result.setupKey, "lan.error": null,
        "lan.pendingAt": null, "lan.provisionedAt": new Date(),
      } }
    );
    committed = Boolean(updated.modifiedCount);
  } finally {
    if (!committed) await deletePartyNetwork(result);
  }
  if (!committed) {
    return false;
  }
  lan.status = "ready";
  lan.groupId = result.groupId;
  lan.policyId = result.policyId;
  lan.setupKeyId = result.setupKeyId;
  lan.setupKey = result.setupKey;
  lan.error = null;
  lan.pendingAt = null;
  trackPartyOk("lan", { op: "provision", ...partyEventProps(party), gameSlug: slug });
  trackPartyEvent("party_lan_ready", {
    ...partyEventProps(party),
    gameSlug: slug,
    groupId: result.groupId,
  });
  return true;
}

/**
 * The credentials a member's launcher needs to enrol.
 *
 * Deliberately not part of the party payload: the setup key enrols a machine
 * onto the segment, so it goes out through one authenticated call to a
 * confirmed member rather than riding along on every party read.
 */
export function partyLanEnrollment(
  party: PartyLike
): { managementUrl: string; setupKey: string } | { error: string } {
  const lan = party.lan;
  if (!lan?.setupKey || lan.status !== "ready") {
    return { error: "This party has no virtual LAN" };
  }
  const url = managementUrl();
  if (!url) return { error: "Virtual LAN is not configured" };
  return { managementUrl: url, setupKey: lan.setupKey };
}

export async function releasePartyLan(party: PartyLike): Promise<void> {
  const lan = party.lan;
  if (!lan?.groupId && !lan?.setupKeyId) {
    if (lan) {
      lan.status = "none";
      lan.error = null;
    }
    return;
  }

  await deletePartyNetwork(lan);
  lan.groupId = null as unknown as undefined;
  lan.policyId = null as unknown as undefined;
  lan.setupKeyId = null as unknown as undefined;
  lan.setupKey = null as unknown as undefined;
  lan.status = "none";
  lan.error = null;
  lan.pendingAt = null;
}

/**
 * What the launcher and the party window need to show. Carries the in-game
 * steps with it, because on a virtual-LAN game the player always has some
 * clicking left to do and hiding that makes it look broken.
 *
 * No setup key here — see `partyLanEnrollment`.
 */
export function lanPayloadFromDoc(
  gameSlug: string,
  hostMode: string | null,
  lan?: PartyLanFields | null,
  editionSlug?: string | null
) {
  const resolvedMode = resolvedHostMode(gameSlug, hostMode, null, editionSlug);
  const needsOverlay = resolvedMode === "self";
  // Host-mode validation already established that this game's client can host.
  // Even an "official" multiplayer adapter still needs an overlay when the
  // leader explicitly chooses My computer instead of its public server.
  const config = needsOverlay ? getVirtualLanConfig(gameSlug) || {} : null;
  // Direct-IP self-hosted games use NetBird for reachability, but guests must
  // still wait for the host's actual game listener. Discovery-only LAN games
  // have no listener to probe and can join once the party is in flight.
  const requiresHostReady = resolvedMode === "self" && !isVirtualLanGame(gameSlug);
  const adapter = getMultiplayerAdapter(gameSlug);
  const hostPort = needsOverlay
    ? adapter.virtualLan?.hostPort || adapter.selfHost?.port || adapter.host?.port || null
    : null;
  if (!config) {
    return {
      enabled: false,
      requiresHostReady: false,
      hostPort: null,
      configured: isVirtualLanConfigured(),
      status: "none" as PartyLanStatus,
      adapterFile: null,
      steps: [],
      error: null,
    };
  }
  return {
    enabled: true,
    requiresHostReady,
    hostPort,
    /*
     * Whether an overlay could ever be provisioned, as opposed to not having
     * been yet. Without this the launcher cannot tell "still setting up" from
     * "this deployment has no NetBird credentials", so it told players to try
     * again in a moment for something that was never going to become ready —
     * and refused to launch the game while it waited.
     */
    configured: isVirtualLanConfigured(),
    status: (lan?.status as PartyLanStatus) || "none",
    // The launcher writes the overlay adapter's name here so the player can
    // take the "use saved adapter" path instead of hunting a dropdown.
    adapterFile: config.adapterFile || null,
    steps: gameSlug === "arma-3" && editionSlug === "cold-war-rearmed-iii"
      ? ["Load the host's Cold War Rearmed III preset, required items and Missions pack before joining.", ...(config.inGameSteps || [])]
      : config.inGameSteps || [],
    error: lan?.error || null,
  };
}
