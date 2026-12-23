import { createHash } from "node:crypto";
import type { PartyDoc } from "@/lib/models/Party";
import type { GameServer } from "@/lib/servers/types";
import { launchSelection } from "./launchSelection";
import { pulseMod, supportsPulseSelection } from "@/lib/servers/pulseCoverage";
import { MAX_LATENCY_MS } from "@/lib/servers/pickBestServer";

export function canRequestPulse(doc: Record<string, unknown>) {
  const slug = String(doc.gameSlug || "");
  const edition = doc.editionSlug as string | null;
  const server = doc.publicServer as PartyDoc["publicServer"];
  const hosted = doc.hosted as PartyDoc["hosted"];
  return (doc.status === "forming" || doc.status === "ready") &&
    !doc.eventId && !doc.tournamentMatchId && !doc.savedWorldId && !doc.keepWorld &&
    !doc.importedSlug && !doc.subscriptionId && !hosted?.roomId && !hosted?.roomCode &&
    !server?.host && !server?.id && !server?.port && !server?.accessId && !server?.orbitMachine &&
    !server?.protected && !server?.mod && !server?.pulse &&
    !(doc.modSlugs as string[] | undefined)?.length &&
    (!doc.openRaMod || doc.openRaMod === pulseMod(slug, edition)) &&
    Array.isArray(doc.members) && doc.members.length >= 2 && doc.members.length <= 8 &&
    supportsPulseSelection(slug, edition);
}

export type Candidate = { id: string; host: string; port: number };
export type Summary = { id: string; ms: number };
export type PulseRound = {
  id: string;
  selection: string;
  roster: string[];
  candidates: Candidate[];
  reportUntil: number;
  expires: number;
};

export function pulseRoster(party: Pick<PartyDoc, "members">) {
  return party.members.map(m => String(m.userId) + "/" + m.joinedAt.toISOString());
}

export function sameRound(party: PartyDoc, round: PulseRound) {
  return round.expires > Date.now() && launchSelection(party) === round.selection &&
    JSON.stringify(pulseRoster(party)) === JSON.stringify(round.roster);
}

export function candidateId(server: GameServer) {
  return createHash("sha256").update(JSON.stringify([
    server.id, server.host, server.port, server.editionSlug, server.mod, server.gameVersion,
  ])).digest("hex").slice(0, 24);
}

export function parseSummary(raw: unknown, candidates: Candidate[]): Summary[] | null {
  if (!Array.isArray(raw) || raw.length > candidates.length || raw.length > 4) return null;
  const result: Summary[] = [];
  for (const item of raw) {
    if (!item || !candidates.some(c => c.id === item.id) || result.some(s => s.id === item.id) ||
        !Number.isInteger(item.ms) || item.ms < 0 || item.ms > 1200) return null;
    result.push({ id: item.id, ms: item.ms });
  }
  return result;
}

// Compare the same players on every endpoint. A missing launcher contributes
// no vote. A partial report rules out its unanswered endpoints, never lowers
// their worst ping. The shortlist order breaks ties using population.
export function rankForParty(candidates: Candidate[], summaries: Summary[][]) {
  const voters = summaries.filter(row => row.length);
  if (!voters.length) return [];
  const scores = [];
  for (const { id } of candidates) {
    const values = voters.flatMap(row => row.filter(s => s.id === id).map(s => s.ms));
    if (values.length !== voters.length || values.some(ms => ms > MAX_LATENCY_MS)) continue;
    values.sort((a, b) => a - b);
    const mid = Math.floor(values.length / 2);
    const median = values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
    scores.push({ id, worst: values[values.length - 1], median });
  }
  return scores.sort((a, b) => a.worst - b.worst || a.median - b.median).map(score => score.id);
}
