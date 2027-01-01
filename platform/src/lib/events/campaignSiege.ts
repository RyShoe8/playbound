import { z } from "zod";
import type { Binding } from "./campaignReaders";

// r6-dissect MatchReader.WriteJSON embeds each header directly in rounds[].
// A team's "won" flag is per round. Restrict this offline check to regulation
// Bomb matches so a side switch, partial export or overtime cannot award a win.
const side = z.union([z.literal(0), z.literal(1)]);
const round = z.object({
  matchID: z.string().uuid(),
  codeVersion: z.number().int().positive(),
  timestamp: z.string().datetime({offset:true}),
  matchType: z.object({name:z.literal("CustomGameOnline")}),
  gamemode: z.object({name:z.literal("Bomb")}),
  map: z.object({name:z.string().min(1)}),
  roundsPerMatch: z.literal(12),
  roundsPerMatchOvertime: z.literal(3),
  roundNumber: z.number().int().nonnegative(),
  overtimeRoundNumber: z.literal(0),
  teams: z.array(z.object({score:z.number().int().min(0).max(7), won:z.boolean()})).length(2),
  players: z.array(z.object({profileID:z.string().uuid(), teamIndex:side})).length(10),
});

export function checkSiegeRoster(b: Binding) {
  const seats = new Map(b.roster.map(p=>[p.account,p]));
  const sides = ["0","1"].map(index=>b.roster.filter(p=>p.side===index));
  if (b.roster.length !== 10 || seats.size !== 10 || new Set(b.roster.map(p=>p.id)).size !== 10 ||
      b.roster.some(p=>p.bot || !p.id || !p.team) ||
      sides.some(group=>group.length !== 5 || new Set(group.map(p=>p.team)).size !== 1) ||
      sides[0][0].team === sides[1][0].team) throw Error("Expected ten linked players on two teams");
  return {seats,sides};
}

export function checkSiegeReplay(b: Binding, body: unknown) {
  const { rounds } = z.object({rounds:z.array(round).min(7).max(12)}).parse(body);
  const {seats,sides} = checkSiegeRoster(b);
  const score = [0,0];
  let previous = -1;
  for (const [i,r] of rounds.entries()) {
    const time = Date.parse(r.timestamp);
    if (r.matchID !== b.match || String(r.codeVersion) !== b.build || r.map.name !== b.map ||
        !Number.isFinite(time) || time < b.startedAfter || time >= b.endedBy || time <= previous ||
        r.roundNumber !== i || score.includes(7)) throw Error("Unexpected match, build, map or round sequence");
    previous = time;
    if (new Set(r.players.map(p=>p.profileID)).size !== 10 ||
        r.players.some(p=>seats.get(p.profileID)?.side !== String(p.teamIndex))) throw Error("Replay roster changed");
    if (r.teams[0].won === r.teams[1].won) throw Error("Ambiguous round winner");
    score[r.teams[0].won ? 0 : 1]++;
    if (r.teams.some((t,index)=>t.score !== score[index])) throw Error("Inconsistent cumulative score");
  }
  const winner = score.indexOf(7);
  if (winner < 0) throw Error("No regulation match winner");
  // Round timestamps do not establish the match end. No Evidence or credits.
  return {matchedSeats:seats.size, rounds:rounds.length, score, winner:sides[winner][0].team};
}
