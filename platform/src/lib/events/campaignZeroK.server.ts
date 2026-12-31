import { gunzipSync } from "node:zlib";
import type { Binding } from "./campaignReaders";

// Offline review of official 1v1 battles only. A public demo and its battle
// page can agree without either pilot being the owner of a PlayBound account.
// Layout https://github.com/beyond-all-reason/spring/blob/BAR105/rts/System/LoadSave/demofile.h
function duelReplay(compressed: Buffer) {
  const buf = gunzipSync(compressed, { maxOutputLength: 64 * 1024 * 1024 });
  const word = (offset: number) => buf.readUInt32LE(offset);
  if (buf.length < 352 || buf.toString("latin1", 0, 16) !== "spring demofile\0" ||
      word(16) !== 5 || word(20) !== 352) throw Error("Unsupported Spring replay");
  const engine = buf.toString("utf8", 24, 280).split("\0")[0];
  const gameId = buf.subarray(280, 296).toString("hex");
  const start = Number(buf.readBigUInt64LE(296)) * 1000;
  const scriptEnd = 352 + word(304);
  const outcome = scriptEnd + word(308);
  const end = start + word(316) * 1000;
  // A crash can leave the stream size zero. The single winning ally byte
  // precedes the player and team statistics. Draws are not duel wins.
  if (!Number.isSafeInteger(end) || !start || !word(312) || !word(316) ||
      /^0+$/.test(gameId) || !word(308) || word(348) !== 1 ||
      scriptEnd > 1024 * 1024 || outcome + 1 + word(324) + word(336) !== buf.length ||
      word(320) < 2 || word(324) !== word(320) * word(328) || !word(328)) {
    throw Error("Incomplete or undecided Zero-K replay");
  }
  const script = new TextDecoder("utf8", { fatal: true }).decode(buf.subarray(352, scriptEnd));
  if (/^\s*\[ai\d+\]/im.test(script)) throw Error("Bot game");
  const field = (text: string, name: string) => {
    const found = [...text.matchAll(new RegExp("^\\s*" + name + "=([^;\\r\\n]+);", "gmi"))];
    if (found.length !== 1) throw Error("Missing or ambiguous replay field " + name);
    return found[0][1];
  };
  const teams = new Map<string, string>();
  for (const m of script.matchAll(/\[team(\d+)\]\s*\{([^{}]*)\}/gi)) {
    if (teams.has(m[1])) throw Error("Duplicate team");
    teams.set(m[1], field(m[2], "allyteam"));
  }
  const players = new Map<string, string>();
  for (const m of script.matchAll(/\[player\d+\]\s*\{([^{}]*)\}/gi)) {
    const spectator = field(m[1], "spectator");
    if (spectator === "1") continue;
    const account = field(m[1], "lobbyid");
    const ally = teams.get(field(m[1], "team"));
    if (spectator !== "0" || !/^[1-9]\d*$/.test(account) || players.has(account) ||
        !ally || !/^[01]$/.test(ally)) throw Error("Invalid Zero-K player");
    players.set(account, ally);
  }
  if (teams.size !== 2 || players.size !== 2 || new Set(players.values()).size !== 2) {
    throw Error("Expected a Zero-K duel");
  }
  return { start, end, gameId, engine, players, winner: String(buf[outcome]),
    build: field(script, "gametype"), map: field(script, "mapname") };
}

export function checkZeroKDuel(b: Binding, page: string, compressed: Buffer) {
  if (!/^[1-9]\d{0,9}$/.test(b.match) || b.roster.length !== 2 ||
      b.roster.some(p => p.bot || !p.id || !p.team || !p.account) ||
      (["id", "account", "team"] as const).some(key =>
        new Set(b.roster.map(p => p[key])).size !== 2)) {
    throw Error("Reserve two distinct human opponents");
  }
  const demo = duelReplay(compressed);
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
    if (!seat || ally === undefined || accounts.length !== 1 || seen.has(account) ||
        !body.includes("Team " + (Number(ally) + 1) + (won ? " Won!" : " Lost")) ||
        (demo.winner === ally) !== won) throw Error("Battle and replay disagree on the roster or result");
    seen.add(account);
    if (won) winner = seat.team;
  }
  if (!winner || seen.size !== 2) throw Error("Show both teams and winners on the battle page");
  return { match: b.match, gameId: demo.gameId, engine: demo.engine, reportedWinner: winner, matchedPlayers: 2,
    accountsVerified: false, attemptVerified: false, finishTimeVerified: false };
}
