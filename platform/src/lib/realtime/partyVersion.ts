import { sharedCacheGet, sharedCacheSet } from "@/lib/realtime/sharedCache";

/**
 * A per-party change marker, so members learn about a change within a second
 * or two without re-reading the whole party.
 *
 * Every write to a Party document stamps `party:v:<id>` in the shared cache
 * (see the hooks in models/Party.ts). Clients poll /api/parties/:id/version —
 * one cache read, no party serialization — and run their full refresh only
 * when the stamp moves. Fail open like the rest of the shared cache: with no
 * cache configured the stamp reads null and clients keep their regular poll.
 */
const TTL_MS = 12 * 60 * 60 * 1000;

const key = (partyId: string) => `party:v:${partyId}`;

export function bumpPartyVersion(partyId: unknown, keepRound = false): void {
  const id = partyId == null ? "" : String(partyId);
  if (!/^[a-f0-9]{24}$/i.test(id)) return;
  if (keepRound) {
    void readPartyStamp(id).then(stamp => {
      if (stamp && typeof stamp === "object") return signalPartyPulse(id, stamp.round, stamp.until);
      return sharedCacheSet(key(id), Date.now(), TTL_MS);
    });
    return;
  }
  void sharedCacheSet(key(id), Date.now(), TTL_MS);
}

// Piggyback a short-lived invitation on the existing single cache read. Keep
// the roster, shortlist and replies out of the stamp (and off idle polls).
type PulseStamp = { v: number; round: string; until: number };

export async function signalPartyPulse(partyId: string, round: string, until: number) {
  const stamp: PulseStamp = { v: Date.now(), round, until };
  await sharedCacheSet(key(partyId), stamp, TTL_MS);
}

export async function readPartyStamp(partyId: string): Promise<PulseStamp | number | null> {
  if (!/^[a-f0-9]{24}$/i.test(partyId)) return null;
  const stamp = await sharedCacheGet<number | PulseStamp>(key(partyId));
  if (stamp && typeof stamp === "object" && Number.isFinite(stamp.v) &&
      typeof stamp.round === "string" && stamp.until > Date.now()) return stamp;
  const v = typeof stamp === "object" ? stamp?.v : stamp;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export async function readPartyVersion(partyId: string): Promise<number | null> {
  const stamp = await readPartyStamp(partyId);
  return stamp && typeof stamp === "object" ? stamp.v : stamp;
}
