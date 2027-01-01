import { z } from "zod";
import type { Binding } from "./campaignReaders";
import { checkDuelSeats, springDuel } from "./campaignSpringDuel.server";

// A BAR player has an account, a player slot, a team and an ally team.
// Even in 1v1 the player's team number can be the OTHER ally team's number.
// https://api.bar-rts.com/replays/b2f7366b1edeb61087d16526a1d6e4ea
const positive = z.number().int().positive().safe();
const slot = z.number().int().nonnegative().safe();
const gameId = z.string().regex(/^[a-f0-9]{32}$/);
const reportSchema = z.object({
  id: gameId, preset: z.literal("duel"), gameEndedNormally: z.literal(true), hasBots: z.literal(false),
  reported: z.literal(false), gameVersion: z.string().startsWith("Beyond All Reason "),
  engineVersion: z.string().min(1), Map: z.object({ scriptName: z.string().min(1) }),
  startTime: z.string().datetime(), durationMs: positive, fullDurationMs: positive,
  spadsSettings: z.object({ forcestarted: z.literal("0") }),
  Spectators: z.array(z.object({ userId: positive, playerId: slot, demoId: gameId })),
  AllyTeams: z.array(z.object({
    id: positive, allyTeamId: slot, demoId: gameId, winningTeam: z.boolean(),
    AIs: z.array(z.unknown()).length(0),
    Players: z.array(z.object({
      userId: positive, playerId: slot, teamId: slot, allyTeamId: positive, handicap: z.literal(0),
    })).length(1),
  })).length(2),
});

// Operator review only. The reservation needs independent account links and
// an authoritative attempt ID before any such result can count for credit.
export function checkBarDuel(b: Binding, body: unknown, replay: Buffer) {
  checkDuelSeats(b);
  const report = reportSchema.parse(body);
  const demo = springDuel(replay, "accountid");
  if (b.match !== report.id || demo.gameId !== b.match || report.gameVersion !== b.build ||
      demo.build !== b.build || report.engineVersion !== demo.engine ||
      report.Map.scriptName !== b.map || demo.map !== b.map) {
    throw Error("Battle ID, game, engine or map differs");
  }
  if (demo.start !== Date.parse(report.startTime) || demo.end - demo.start !== report.fullDurationMs ||
      report.durationMs > report.fullDurationMs || demo.start < b.startedAfter || demo.end > b.endedBy) {
    throw Error("Battle times disagree or fall outside the reservation");
  }

  const seats = new Map(b.roster.map(seat => [seat.account, seat]));
  const slots = new Set<number>();
  const ids = new Set<number>();
  let winner: string | undefined;
  for (const ally of report.AllyTeams) {
    const [p] = ally.Players;
    const account = String(p.userId);
    const seat = seats.get(account);
    const position = demo.slots.get(account);
    if (!seat?.team || seat.side !== String(ally.allyTeamId) ||
        ally.demoId !== b.match || ids.has(ally.id) || ally.id !== p.allyTeamId ||
        slots.has(p.playerId) || position?.player !== p.playerId || position.team !== p.teamId ||
        demo.players.get(account) !== String(ally.allyTeamId)) {
      throw Error("Unexpected commander, player slot or alliance");
    }
    if (ally.winningTeam !== (String(ally.allyTeamId) === demo.winner)) {
      throw Error("Replay and report disagree on the winning side");
    }
    if (ally.winningTeam) winner = seat.team;
    seats.delete(account);
    slots.add(p.playerId);
    ids.add(ally.id);
  }
  if (!winner || seats.size || report.Spectators.some(s =>
    s.demoId !== b.match || slots.has(s.playerId) || demo.players.has(String(s.userId)))) {
    throw Error("Missing winner, incomplete duel or conflicting spectator");
  }
  return { match: b.match, engine: demo.engine, reportedWinner: winner, matchedPlayers: 2,
    accountsVerified: false, attemptVerified: false, finishTimeVerified: false };
}
