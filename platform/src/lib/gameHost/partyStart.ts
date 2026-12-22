/**
 * What a party's server is doing between "asked for" and "ready".
 *
 * A large game can take longer to download than the website may wait for one
 * request. The agent carries on regardless, so the party's own polling picks up
 * the progress and, when that request is long gone, the finished room.
 */
import Party from "@/lib/models/Party";
import { getPartyHostableGame } from "./catalog";
import { listHostRooms, type InstallProgress } from "./client";
import type { PartyHostFields } from "./provision";

type Listing = Awaited<ReturnType<typeof listHostRooms>>;
const LISTING_MS = 2_000;
/** Longer than the website waits for a start, so a request in progress is never called lost. */
export const PARTY_START_LOST_MS = 6 * 60_000;
let cached: { at: number; listing: Promise<Listing> } | null = null;

/** Every member polls every second. One answer from the host serves them all. */
function sharedListing(): Promise<Listing> {
  if (!cached || Date.now() - cached.at > LISTING_MS) cached = { at: Date.now(), listing: listHostRooms() };
  return cached.listing;
}

/** Pure: what the host's answer says about a party whose server is pending. */
export function partyStartOutcome(partyId: string, hostSlug: string, hosted: PartyHostFields, listing: Listing, now = Date.now()):
  | { kind: "waiting"; install: InstallProgress | null }
  | { kind: "ready"; set: PartyHostFields }
  | { kind: "failed"; error: string } {
  const waiting = { kind: "waiting" as const, install: null };
  // An agent without start reports is handled by the original request alone.
  if (!listing.ok || !listing.starts) return waiting;
  const start = listing.starts[partyId];
  if (start?.status === "pending") return { kind: "waiting", install: start.install };
  const room = listing.rooms.find((row) => row.partyId === partyId && row.gameSlug === hostSlug);
  if (room?.host && room.port) {
    return { kind: "ready", set: { status: "ready", roomId: room.roomId, host: room.host, port: room.port, name: room.name || null, roomCode: room.roomCode || null, error: null } };
  }
  const since = hosted.pendingAt ? new Date(hosted.pendingAt).getTime() : 0;
  if (!since) return waiting;
  if (start?.status === "failed" && start.at > since) return { kind: "failed", error: start.error };
  return now - since > PARTY_START_LOST_MS
    ? { kind: "failed", error: "Starting the server was interrupted. Please try again." } : waiting;
}

/** The party as it should be shown, after saving a start that finished or failed on its own. */
export async function withPartyStart<T extends Record<string, unknown>>(doc: T): Promise<T> {
  const hosted = doc.hosted as PartyHostFields | null | undefined;
  if (hosted?.status !== "pending" || doc.status === "ended") return doc;
  try {
    const hostSlug = getPartyHostableGame(String(doc.gameSlug || ""), (doc.editionSlug as string) || null)?.slug;
    if (!hostSlug) return doc;
    const outcome = partyStartOutcome(String(doc._id), hostSlug, hosted, await sharedListing());
    if (outcome.kind === "waiting") return outcome.install ? { ...doc, hosted: { ...hosted, install: outcome.install } } : doc;
    const set: PartyHostFields = outcome.kind === "ready"
      ? { ...outcome.set, provisionedAt: new Date() } : { status: "failed", error: outcome.error };
    // Only settle the start that was read. The host may have changed games since.
    const saved = await Party.updateOne(
      { _id: doc._id, gameSlug: doc.gameSlug, "hosted.status": "pending", "hosted.pendingAt": hosted.pendingAt ?? null },
      { $set: Object.fromEntries(Object.entries(set).map(([key, value]) => [`hosted.${key}`, value])) }
    );
    return saved.modifiedCount ? { ...doc, hosted: { ...hosted, ...set } } : doc;
  } catch (error) {
    console.warn("[party] could not read server start progress:", error instanceof Error ? error.message : error);
    return doc;
  }
}
