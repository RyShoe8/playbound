import { z } from "zod";
import { observationPlans } from "./campaignObservations";
import { inspectEarthReplay } from "./campaignEarthReplay";
import { inspectSession } from "./campaignSessionReview";

const integer = z.number().int().nonnegative().safe();
const seats = integer.min(1).max(128);
const park = z.object({
  outcome: z.enum(["completed", "failed"]),
  connectedGuests: seats.min(2),
  accountsVerified: z.literal(false),
}).strict();
const ctf = z.object({
  mode: z.literal("ctf"),
  score: z.tuple([integer, integer]),
  limit: integer.positive(),
  winningTeam: z.union([z.literal(1), z.literal(2)]),
  seats: z.tuple([seats, seats]),
  accountsVerified: z.literal(false),
}).strict();

function payload(lines: string[], prefix: string): unknown {
  if (lines.length !== 1 || !lines[0].startsWith(prefix)) throw Error("Expected one observer line");
  try { return JSON.parse(lines[0].slice(prefix.length)); }
  catch { throw Error("Invalid observer JSON"); }
}

function source(lines: string[], swarm: boolean) {
  const begin = /^begin map=([a-zA-Z0-9_./-]{1,256}) connected=(\d+) time=(\d+)$/.exec(lines[0]);
  if (!begin) throw Error("Missing observer start");
  const [, map, count, start] = begin;
  const connected = seats.min(2).max(swarm ? 8 : 128).parse(Number(count));
  const began = integer.positive().parse(Number(start));
  let last = began;
  const rounds = [];
  for (const line of lines.slice(1, -1)) {
    const row = /^round=(\d+) LScr=(\d+) OScr=(\d+) LRnd=(\d+) TWinner=(\d+) time=(\d+)$/.exec(line);
    if (!row || swarm) throw Error("Unexpected event during observation");
    const [index, law, outlaw, round, winner, time] = row.slice(1).map(n => integer.parse(Number(n)));
    if (index !== rounds.length + 1 || time < last) throw Error("Out-of-order round");
    rounds.push({ law, outlaw, round, winner });
    last = time;
  }
  const end = /^(mission_success|mission_failed|game_end) map=(\S+)(?: rounds=(\d+))? connected=(\d+) time=(\d+)$/.exec(lines.at(-1)!);
  if (!end || end[2] !== map || end[4] !== count) throw Error("Missing or mismatched end event");
  if (swarm ? end[1] === "game_end" || end[3] !== undefined
    : end[1] !== "game_end" || !rounds.length || Number(end[3]) !== rounds.length) {
    throw Error("Wrong game or incomplete round history");
  }
  const ended = integer.parse(Number(end[5]));
  if (ended < last || ended <= began) throw Error("Invalid observation interval");
  // Keep raw round fields. TWinner identifies a single round only.
  return { event: end[1], connected, seconds: ended - began, ...(swarm ? {} : { rounds }) };
}

export function inspectObservation(game: string, edition: string, input: string | Uint8Array) {
  const plan = observationPlans.get(game);
  if (!plan || plan.edition !== edition) throw Error("Unknown observer or edition");
  const info = { game, edition, mode: "anonymous observation", stored: false, accountsVerified: false };
  if (plan.replay) {
    if (typeof input === "string") throw Error("Expected a binary replay");
    return { ...info, ...inspectEarthReplay(input) };
  }
  const text = typeof input === "string" ? input : new TextDecoder("utf-8", { fatal: true }).decode(input);
  const session = inspectSession(game,text.trim());
  if (session) return { ...info, ...session };
  // Accept a dedicated observer excerpt, never search through console/chat lines
  // for a marker. Reject discarded, duplicate and concatenated sessions.
  const lines = text.trim().split(/\r?\n/);
  if (lines.length > 1026 || lines.some(l => l.length > 2048)) throw Error("Observation too large");
  if (game === "rollercoaster-tycoon") {
    const result = park.parse(payload(lines, "PB_PARK_REVIEW "));
    return { ...info, outcome: result.outcome, connectedGuests: result.connectedGuests };
  }
  if (game === "openspades") {
    const result = ctf.parse(payload(lines, "PB_CTF_REVIEW "));
    const { score, limit, winningTeam } = result;
    if (score[winningTeam - 1] !== limit || score[2 - winningTeam] >= limit) {
      throw Error("Capture limit disagrees with winning team");
    }
    return { ...info, score, limit, winningTeam, seats: result.seats };
  }
  const prefix = "PB_SOURCE_REVIEW ";
  if (!["alien-swarm", "fistful-of-frags"].includes(game) ||
      !lines.every(l => l.startsWith(prefix))) throw Error("Expected SourceMod observer lines only");
  return { ...info, ...source(lines.map(l => l.slice(prefix.length)), game === "alien-swarm") };
}
