import { gunzipSync } from "node:zlib";
import type { Binding } from "./campaignReaders";

// Offline review of official 1v1 battles only. A public demo and its battle
// page can agree without either pilot being the owner of a PlayBound account.
// Layout https://github.com/beyond-all-reason/spring/blob/BAR105/rts/System/LoadSave/demofile.h
export function springDuel(compressed: Buffer, accountKey: "lobbyid" | "accountid") {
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
  if (end > 8.64e15 || !Number.isSafeInteger(end) || !start || !word(312) || !word(316) ||
      /^0+$/.test(gameId) || !word(308) || word(348) !== 1 ||
      scriptEnd > 1024 * 1024 || outcome + 1 + word(324) + word(336) !== buf.length ||
      word(320) < 2 || word(324) !== word(320) * word(328) || !word(328)) {
    throw Error("Incomplete or undecided Spring replay");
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
    if (!/^(0|[1-9]\d*)$/.test(m[1]) || !Number.isSafeInteger(Number(m[1])) || teams.has(m[1])) {
      throw Error("Invalid or duplicate team");
    }
    teams.set(m[1], field(m[2], "allyteam"));
  }
  const players = new Map<string, string>();
  const occupied = new Set<number>();
  const slots = new Map<string, { player: number; team: number }>();
  for (const m of script.matchAll(/\[player(\d+)\]\s*\{([^{}]*)\}/gi)) {
    const player = Number(m[1]);
    if (!Number.isSafeInteger(player) || player >= word(320) || occupied.has(player)) {
      throw Error("Invalid or duplicate player slot");
    }
    occupied.add(player);
    const spectator = field(m[2], "spectator");
    if (spectator === "1") continue;
    const account = field(m[2], accountKey);
    const team = field(m[2], "team");
    const ally = teams.get(team);
    if (spectator !== "0" || !/^[1-9]\d*$/.test(account) || players.has(account) ||
        !ally || !/^[01]$/.test(ally)) throw Error("Invalid Spring player");
    players.set(account, ally);
    slots.set(account, { player, team: Number(team) });
  }
  if (teams.size !== 2 || players.size !== 2 || new Set(players.values()).size !== 2) {
    throw Error("Expected a Spring duel");
  }
  return { start, end, gameId, engine, players, slots, winner: String(buf[outcome]),
    build: field(script, "gametype"), map: field(script, "mapname") };
}

export function checkDuelSeats(b: Binding) {
  if (b.roster.length !== 2 ||
      b.roster.some(p => p.bot || !p.id || !p.team || !p.account) ||
      (["id", "account", "team"] as const).some(key =>
        new Set(b.roster.map(p => p[key])).size !== 2)) {
    throw Error("Reserve two distinct human opponents");
  }
}
