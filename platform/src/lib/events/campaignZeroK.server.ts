import type { Binding } from "./campaignReaders";
import { checkDuelSeats, springDuel } from "./campaignSpringDuel.server";

export function checkZeroKDuel(b: Binding, page: string, compressed: Buffer) {
  if (!/^[1-9]\d{0,9}$/.test(b.match)) throw Error("Invalid Zero-K match");
  checkDuelSeats(b);
  const demo = springDuel(compressed, "lobbyid");
  if (demo.build !== b.build || demo.map !== b.map || demo.start < b.startedAfter || demo.end > b.endedBy) {
    throw Error("Wrong Zero-K map, game version or time window");
  }
  // Only inspect the report above the forum. Never fetch a URL from the page
  // or use win probabilities, character names, awards or spectators as results.
  const report = page.split(/<div class=["']fleft battle_spec["']|<form[^>]+\/Forum\/SubmitPost/i)[0];
  const cell = (key: string) => {
    const values = [...report.matchAll(new RegExp("<td>\\s*" + key + ":\\s*</td>\\s*<td>\\s*([^<]+)</td>", "gi"))];
    if (values.length !== 1) throw Error("Missing or ambiguous battle field " + key);
    return values[0][1].trim();
  };
  if (cell("Battle ID") !== b.match || cell("Game version") !== demo.build || cell("Engine version") !== demo.engine ||
      cell("Players") !== "2" || cell("Bots") !== "False" || cell("Mission") !== "False" ||
      !/^[1-9]\d* (?:seconds?|minutes?|hours?)/.test(cell("Duration"))) throw Error("Wrong battle or unfinished duel");
  const filename = [...report.matchAll(/href=['"]\/replays\/(\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d)-\d{3}_([^/'"]+)\.sdfz['"]/g)];
  const stamp = new Date(demo.start).toISOString().slice(0,19).replace("T","_").replaceAll(":","-");
  if (filename.length !== 1 || filename[0][1] !== stamp || filename[0][2] !== demo.map + "_" + demo.engine) {
    throw Error("Battle links to a different replay");
  }
  const sides = [...report.matchAll(/<div class=['"]fleft battle_(winner|loser)['"]>([\s\S]*?)<\/div>/g)];
  let winner: string | undefined;
  const seen = new Set<string>();
  for (const [, kind, body] of sides) {
    const accounts = [...body.matchAll(/href=['"]\/Users\/Detail\/(\d+)['"]/g)];
    const account = accounts[0]?.[1];
    const seat = b.roster.find(p => p.account === account);
    const ally = demo.players.get(account);
    const won = kind === "winner";
    if (!seat || ally === undefined || seat.side !== ally || accounts.length !== 1 || seen.has(account) ||
        !body.includes("Team " + (Number(ally) + 1) + (won ? " Won!" : " Lost")) ||
        (demo.winner === ally) !== won) throw Error("Battle and replay disagree on the roster or result");
    seen.add(account);
    if (won) winner = seat.team;
  }
  if (!winner || seen.size !== 2) throw Error("Show both teams and winners on the battle page");
  return { match: b.match, gameId: demo.gameId, engine: demo.engine, reportedWinner: winner, matchedPlayers: 2,
    accountsVerified: false, attemptVerified: false, finishTimeVerified: false };
}
