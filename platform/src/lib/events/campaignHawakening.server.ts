import { z } from "zod";
import type { Binding } from "./campaignReaders";

const guid = z.string().regex(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i)
  .transform(value => value.toLowerCase()).refine(value => !/^0{8}-(?:0{4}-){3}0{12}$/.test(value));
const matchId = z.string().regex(/^[0-9a-f]{32}$/i);
const side = z.union([z.literal(0), z.literal(1)]);
const modes = { siege: 0, tdm: 2, "missile-assault": 4 } as const;
const history = z.object({ items: z.array(z.object({ _id: matchId }).passthrough()).max(20) });
const result = z.object({
  GameModeID: z.number().int(), MapID: z.string(), createdAt: z.string().datetime(),
  WinningTeam: side,
  Players: z.array(z.object({ Guid: guid, Team: side })).min(2).max(32),
});

export function checkHawakeningReservation(b: Binding) {
  matchId.parse(b.match);
  const mode = z.enum(["siege", "tdm", "missile-assault"]).parse(b.goal?.objective);
  const accounts = new Map<string, string>();
  const teams = new Map<string, string>();
  const ids = new Set<string>();
  for (const seat of b.roster) {
    const account = guid.parse(seat.account);
    if (seat.bot || !seat.id || !seat.team || !["0", "1"].includes(seat.side) ||
        ids.has(seat.id) || accounts.has(account) || (teams.has(seat.side) && teams.get(seat.side) !== seat.team))
      throw Error("Invalid Hawakening team or pilot");
    ids.add(seat.id);
    accounts.set(account, seat.side);
    teams.set(seat.side, seat.team);
  }
  if (new Set(teams.values()).size !== 2 || accounts.size > 32 || b.endedBy <= b.startedAfter)
    throw Error("Expected two Hawakening teams and a time window");
  return { accounts, teams, mode };
}

// Public history includes other modes, including FFA where WinningTeam can
// be a player number. Read only the requested team game, never rank or kills.
export function checkHawakeningHistory(b: Binding, body: unknown) {
  const { accounts, teams, mode } = checkHawakeningReservation(b);
  const matches = history.parse(body).items.filter(row => row._id === b.match);
  if (matches.length !== 1) throw Error("Expected one matching Hawakening game on this page");
  const row = result.parse(matches[0]);
  const recorded = Date.parse(row.createdAt);
  if (row.GameModeID !== modes[mode] || row.MapID !== b.map ||
      !Number.isFinite(recorded) || recorded < b.startedAfter || recorded > b.endedBy)
    throw Error("Hawakening game outside the expected mode, map or time window");
  for (const player of row.Players) {
    if (accounts.get(player.Guid) !== String(player.Team)) throw Error("Unexpected Hawakening pilot or side");
    accounts.delete(player.Guid);
  }
  if (accounts.size) throw Error("Incomplete Hawakening roster");
  return {
    gameMode: mode, reportedWinner: teams.get(String(row.WinningTeam))!, matchedPilots: row.Players.length,
    accountsVerified: false, buildVerified: false, attemptVerified: false, finishTimeVerified: false,
  };
}

// One read for a roster member. Never enumerate public profiles or treat
// provider record creation as proof of a reserved private match.
export async function lookupHawakening(b: Binding) {
  const { accounts } = checkHawakeningReservation(b);
  const pilot = accounts.keys().next().value;
  const response = await fetch("https://hawakening.com/api/matches/" + pilot + "?page=1&limit=20", {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000), headers: { Accept: "application/json" },
  });
  if (!response.ok) throw Error("Hawakening returned HTTP " + response.status);
  return checkHawakeningHistory(b, await response.json());
}
