import { sharedCacheGet, sharedCacheSet } from "@/lib/realtime/sharedCache";
import { readPartyStamp, signalPartyPulse } from "@/lib/realtime/partyVersion";
import type { PulseRound, Summary } from "./pulse";

const key = (partyId: string, id: string) => `party:pulse:${partyId}:${id}`;

export async function publishRound(partyId: string, round: PulseRound) {
  await sharedCacheSet(key(partyId, "active"), round, round.expires - Date.now());
  // Writes intentionally fail open. Do not ask clients to wait for a vote
  // unless the same cache can actually serve it to another function.
  if (!await readRound(partyId, round.id)) return false;
  await signalPartyPulse(partyId, round.id, round.reportUntil);
  return true;
}

export async function readRound(partyId: string, id: string) {
  const round = await sharedCacheGet<PulseRound>(key(partyId, "active"));
  return round?.id === id && round.expires > Date.now() ? round : null;
}

// Normal polls still cost just one cache read. Never send roster identities,
// measurements or even the shortlist to a non-member.
export async function partyStampForUser(partyId: string, userId: string) {
  const stamp = await readPartyStamp(partyId);
  if (!stamp || typeof stamp === "number") return { v: stamp };
  const round = await readRound(partyId, stamp.round);
  if (!round || round.reportUntil <= Date.now() || !round.roster.some(m => m.startsWith(userId + "/"))) {
    return { v: stamp.v };
  }
  const { id, selection, candidates } = round;
  return { v: stamp.v, pulse: { id, selection, candidates, remaining: round.reportUntil - Date.now() } };
}

export function storeSummary(partyId: string, round: PulseRound, userId: string, summary: Summary[]) {
  return sharedCacheSet(key(partyId, round.id) + ":" + userId, summary, round.expires - Date.now());
}

export async function readSummaries(partyId: string, round: PulseRound, leaderId: string) {
  const members = round.roster.map(m => m.split("/")[0]).filter(id => id !== leaderId);
  const votes = await Promise.all(members.map(id =>
    sharedCacheGet<Summary[]>(key(partyId, round.id) + ":" + id)
  ));
  return votes.filter((s): s is Summary[] => Array.isArray(s));
}
