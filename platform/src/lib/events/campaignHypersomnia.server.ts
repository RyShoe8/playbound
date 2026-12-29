import { createPublicKey, verify } from "node:crypto";
import { z } from "zod";
import type { Binding } from "./campaignReaders";

// Hypersomnia's tournament_page.h and run_tournament.cpp. Only a two-team
// final can fit one reservation. A tournament winner alone can be a walkover.
const team = z.array(z.object({account:z.string().min(1).max(160)})).min(1).max(5);
const score = z.number().int().min(0).max(65535);
const final = z.object({
  name:z.string().min(1), state:z.literal("FINISHED"), now:z.number().int().positive(),
  config:z.object({
    who_participates:z.literal("rosters by accounts"), team_size:z.number().int().min(1).max(5),
    teams:z.literal(2), maps:z.array(z.string().min(1)).length(1),
  }),
  winner_team:team,
  rounds:z.array(z.object({
    state:z.literal("PLAYED"), map:z.string().min(1), byes:z.array(z.never()).max(0),
    matches:z.array(z.object({
      status:z.literal("done"), winner:z.literal("a"), team_a:team, team_b:team,
      score_a:score, score_b:score,
    })).length(1),
  })).length(1),
});

// The public key must come from the reserved server's configuration, never
// from a key supplied alongside a result. Verify the original bytes first.
export function checkHypersomniaFinal(b:Binding, pinnedKey:string, body:Buffer, signature:string) {
  if (!/^[a-f0-9]{64}$/i.test(pinnedKey) || !/^[a-f0-9]{128}$/i.test(signature) ||
      body.length === 0 || body.length > 256*1024) throw Error("Invalid tournament key, signature or report size");
  const key = createPublicKey({format:"jwk",key:{
    kty:"OKP", crv:"Ed25519", x:Buffer.from(pinnedKey,"hex").toString("base64url"),
  }});
  if (!verify(null,body,key,Buffer.from(signature,"hex"))) throw Error("Tournament signature mismatch");
  const report = final.parse(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(body)));
  const [round] = report.rounds;
  const [match] = round.matches;
  const size = report.config.team_size;
  const time = report.now * 1000;
  if (b.match !== b.attempt || report.name !== b.attempt || round.map !== b.map || report.config.maps[0] !== b.map ||
      !Number.isSafeInteger(time) || time < b.startedAfter || time > b.endedBy)
    throw Error("Unexpected tournament, map or report time");
  const seats = new Map(b.roster.map(p=>[p.account,p]));
  const teams = new Set(b.roster.map(p=>p.team));
  if (teams.size !== 2 || seats.size !== size*2 || b.roster.length !== seats.size ||
      new Set(b.roster.map(p=>p.id)).size !== seats.size || b.roster.some(p=>p.bot || !p.id || !p.team || !p.account))
    throw Error("Expected two distinct teams of linked players");
  // Completed rounds are reordered with the winner first. Recover the actual
  // team from the booked accounts even if the visiting team won.
  function bookedTeam(players: z.infer<typeof team>) {
    const ids = new Set(players.map(p=>p.account));
    const members = new Set(players.map(p=>seats.get(p.account)?.team));
    const [name] = members;
    if (players.length !== size || ids.size !== size || members.size !== 1 || !name)
      throw Error("Unexpected tournament roster");
    return name;
  }
  const winner = bookedTeam(match.team_a);
  if (winner === bookedTeam(match.team_b) || winner !== bookedTeam(report.winner_team) || match.score_a <= match.score_b)
    throw Error("Inconsistent tournament result");
  // 'now' is the report time. No build or precise match interval is signed.
  return {winner,matchedSeats:seats.size,winnerScore:match.score_a,loserScore:match.score_b};
}
