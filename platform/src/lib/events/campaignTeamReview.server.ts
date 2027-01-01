import { z } from "zod";
import type { Binding } from "./campaignReaders";

// These games do not put authenticated account IDs in their final score tables.
// The operator must supply an independent record covering the entire round.
// These diagnostics are deliberately separate from campaign result ingestion.
const key = z.string().min(1).max(160);
const number = z.number().int().min(0).max(65535);
const observation = z.object({
  map: key, build: key, attempt: key, match: key,
  started: z.number().int().positive().safe(), ended: z.number().int().positive().safe(),
  seats: z.array(z.object({ slot: number, account: key, team: key, bot: z.literal(false) })).min(2).max(128),
});

function observedSeats(b: Binding, data: unknown) {
  const o = observation.parse(data);
  if (o.map !== b.map || o.build !== b.build || o.match !== b.match || o.attempt !== b.attempt ||
      o.started < b.startedAfter || o.ended > b.endedBy || o.ended <= o.started) {
    throw Error("Different attempt, map, build or time window");
  }
  const teams = new Set(b.roster.map(p => p.team));
  const accounts = new Map(b.roster.map(p => [p.account, p.team]));
  const seats = new Map(o.seats.map(p => [p.slot, p.team]));
  if (b.roster.some(p => p.bot || !p.id || !p.account || !p.team) || teams.size < 2 ||
      b.roster.length !== o.seats.length || accounts.size !== b.roster.length ||
      new Set(b.roster.map(p => p.id)).size !== b.roster.length || seats.size !== o.seats.length ||
      o.seats.some(p => accounts.get(p.account) !== p.team || !accounts.delete(p.account))) {
    throw Error("Missing, duplicate or substituted human seat");
  }
  return { seats, teams, duration: o.ended - o.started };
}

function reviewed(b: Binding, winners: string[]) {
  return { match: b.match, reportedWinners: winners, matchedPlayers: b.roster.length,
    accountsVerified: false, attemptVerified: false, finishTimeVerified: false };
}

// Native Teeworlds 0.7.5 CSnapshot::Serialize, after demo decompression
// and delta reconstruction. Offsets are byte offsets into the item data.
// https://github.com/teeworlds/teeworlds/blob/0.7.5/src/engine/shared/snapshot.cpp
// https://github.com/teeworlds/teeworlds/blob/0.7.5/datasrc/network.py
function teeSnapshot(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const int = (pos: number) => view.getInt32(pos, true);
  if (view.byteLength < 12 || view.byteLength > 65536 || view.byteLength % 4)
    throw Error("Expected one uncompressed server snapshot");
  const size = int(0), count = int(4), start = 8 + count * 4;
  if (count < 1 || count > 1024 || size < count * 8 || size + start !== view.byteLength || int(8) !== 0)
    throw Error("Invalid snapshot header");
  const items = new Map<number, number[]>();
  for (let i = 0; i < count; i++) {
    const offset = int(8 + i * 4);
    const next = i + 1 === count ? size : int(12 + i * 4);
    if (offset < 0 || next > size || next - offset < 8 || next % 4) throw Error("Invalid snapshot offsets");
    const id = int(start + offset);
    if (id <= 0 || items.has(id)) throw Error("Invalid or duplicate snapshot item");
    items.set(id, Array.from({ length: (next - offset) / 4 - 1 }, (_, j) => int(start + offset + 4 + j * 4)));
  }
  function take(type: number, slot: number, length: number) {
    const id = (type << 16) | slot;
    const fields = items.get(id);
    if (fields?.length !== length) throw Error("Missing or malformed server snapshot item");
    items.delete(id);
    return fields;
  }
  return { items, take };
}

// The game log records slot changes but does not contain the final team
// totals. Match a clean debug roster to the server's own end-of-match frame.
export function checkTeeworldsFinal(b: Binding, data: unknown, frame: Uint8Array, rosterLog: string) {
  const { seats, teams, duration } = observedSeats(b, data);
  if (b.build !== "0.7.5" || teams.size !== 2 || !teams.has("red") || !teams.has("blue") ||
      [...seats.keys()].some(slot => slot > 63)) throw Error("Expected a 0.7.5 red/blue roster");
  const joined = new Set<number>();
  if (rosterLog.length > 65536) throw Error("Expected an isolated team log");
  for (const line of rosterLog.trimEnd().split(/\r?\n/)) {
    const match = /^team_join player='(0|[1-9]\d?):[^'\r\n]{1,32}' team=([01])$/.exec(line);
    if (!match || joined.has(+match[1]) || seats.get(+match[1]) !== (match[2] === "0" ? "red" : "blue"))
      throw Error("Unexpected player, disconnect or team change");
    joined.add(+match[1]);
  }
  if (joined.size !== seats.size) throw Error("Incomplete team log");
  const { items, take } = teeSnapshot(frame);
  const [startTick, state, elapsed] = take(6, 0, 3); // GameData
  const [red, blue] = take(7, 0, 2); // GameDataTeam
  const [mode] = take(14, 0, 5); // De_GameInfo
  // GAMEOVER, optionally SUDDENDEATH. ROUNDOVER is not the final.
  if (startTick < 0 || (state !== 8 && state !== 10) || elapsed <= 0 ||
      Math.abs(elapsed * 20 - duration) > 2000 || red === blue || (mode !== 1 && mode !== 3))
    throw Error("Expected a decisive final for this TDM or CTF match");
  if (mode === 3) take(8, 0, 4); // GameDataFlag
  for (const [slot, team] of seats) {
    const [flags] = take(11, slot, 3); // PlayerInfo
    const [local, side] = take(13, slot, 58); // De_ClientInfo
    if (local !== 0 || side !== (team === "red" ? 0 : 1) || (flags & ~63) !== 0)
      throw Error("Unexpected team, bot or client-side recording");
  }
  for (const id of items.keys()) {
    if ([6, 7, 8, 11, 13, 14].includes(id >>> 16)) throw Error("Extra player or conflicting match data");
  }
  return { ...reviewed(b, [red > blue ? "red" : "blue"]), gameMode: mode === 1 ? "TDM" : "CTF",
    scores: { red, blue }, mapVerified: false, buildVerified: false };
}

// Freeciv 3.2, decoded PACKET_ENDGAME_REPORT followed by PACKET_ENDGAME_PLAYER.
// The server sorts by points, which need not correspond to the winning team.
// https://github.com/freeciv/freeciv/blob/S3_2/server/report.c#L1743-L1764
const categories = z.number().int().min(1).max(32);
const score = z.number().int().min(-2147483648).max(2147483647);
const report = z.object({
  player_num: number, category_num: categories, category_name: z.array(key).max(32),
}).strict();
const player = z.object({
  player_id: number, winner: z.boolean(), score, category_num: categories, category_score: z.array(score).max(32),
}).strict();

export function checkFreecivFinal(b: Binding, data: unknown, packets: unknown) {
  const { seats, teams } = observedSeats(b, data);
  if (!Array.isArray(packets) || packets.length !== seats.size + 1) throw Error("Incomplete final report");
  const header = report.parse(packets[0]);
  if (header.player_num !== seats.size || header.category_num !== header.category_name.length) {
    throw Error("Wrong player or category count");
  }
  const outcomes = new Map<string, boolean>();
  for (const raw of packets.slice(1)) {
    const p = player.parse(raw);
    const team = seats.get(p.player_id);
    if (!team || p.category_num !== header.category_num || p.category_score.length !== p.category_num ||
        (outcomes.has(team) && outcomes.get(team) !== p.winner)) throw Error("Conflicting Freeciv result");
    seats.delete(p.player_id);
    outcomes.set(team, p.winner);
  }
  const winners = [...teams].filter(team => outcomes.get(team));
  if (!winners.length || winners.length === teams.size) throw Error("No decisive Freeciv outcome");
  return reviewed(b, winners);
}

function fields(value: string) {
  const parts = value.replace(/^\\/, "").split("\\");
  const values = new Map<string, string>();
  for (let i = 0; i < parts.length; i += 2) {
    const name = parts[i].toLowerCase();
    if (!name || values.has(name) || parts[i + 1] === undefined) throw Error("Ambiguous server fields");
    values.set(name, parts[i + 1]);
  }
  return values;
}

// JK2MV SDK G_LogPrintf, ClientUserinfoChanged and LogExit. Only review
// complete, timed team games with client info logging enabled and fixed seats.
// https://github.com/mvdevs/mvsdk/blob/master/code/game/g_main.c#L1714-L1751
export function checkOutcastFinal(b: Binding, data: unknown, log: string) {
  return checkTeamLog(b, data, log, "outcast");
}

// Retail baseq3 only. The shared log layout does not imply matching game
// types, winning conditions or mod support. See g_main.c LogExit and
// g_client.c ClientUserinfoChanged in id-Software/Quake-III-Arena.
export function checkQuake3Final(b: Binding, data: unknown, log: string) {
  return checkTeamLog(b, data, log, "baseq3");
}

function checkTeamLog(b: Binding, data: unknown, log: string, game: "baseq3" | "outcast") {
  const { seats, teams, duration } = observedSeats(b, data);
  const baseq3 = game === "baseq3";
  const deathmatch = baseq3 ? "3" : "5";
  const captureFlag = baseq3 ? "4" : "7";
  const killLimit = baseq3 ? "Exit: Fraglimit hit." : "Exit: Kill limit hit.";
  if (teams.size !== 2 || !teams.has("red") || !teams.has("blue") ||
      seats.size > 32 || [...seats.keys()].some(n => n > (baseq3 ? 63 : 31)) ||
      log.length > 1024 * 1024) throw Error("Expected a red/blue match");
  const connected = new Set<number>();
  const assigned = new Set<number>();
  const begun = new Set<number>();
  let started = -1, time = -1, mode = "", finished = -1;
  const lines = log.trim().split(/\r?\n/).map(line => {
    const m = /^ *(\d{1,3}):([0-5]\d) (.+)$/.exec(line);
    if (!m) throw Error("Missing log timestamp");
    const stamp = Number(m[1]) * 60 + Number(m[2]);
    if (stamp < time) throw Error("Clock reset");
    time = stamp;
    return { stamp, text: m[3] };
  });
  for (const [i, { stamp, text }] of lines.entries()) {
    if (i === 0) {
      if (!text.startsWith("InitGame: ")) throw Error("Missing map start");
      const info = fields(text.slice(10));
      mode = info.get("g_gametype") ?? "";
      if (info.get("mapname") !== b.map || ![deathmatch, captureFlag].includes(mode)) throw Error("Wrong map or mode");
      if (baseq3 && (info.get("gamename") !== "baseq3" ||
          !["", "baseq3"].includes(info.get("fs_game") ?? ""))) throw Error("Expected unmodified Quake III");
      started = stamp;
    } else if (text.startsWith("Exit: ")) {
      if (stamp <= started || (stamp - started) * 1000 > duration + 1000 ||
          !(text === "Exit: Timelimit hit." || text === (mode === captureFlag ? "Exit: Capturelimit hit." : killLimit))) {
        throw Error("Invalid team exit");
      }
      finished = i;
      break;
    } else if (/^(InitGame|ShutdownGame|ClientDisconnect|score|red):/.test(text)) {
      throw Error("Interrupted or mixed round");
    } else if (/^Client(?:Connect|Begin|UserinfoChanged):/.test(text)) {
      const row = /^Client(Connect|Begin|UserinfoChanged): (0|[1-9]\d?)(?: (.+))?$/.exec(text);
      const slot = Number(row?.[2]);
      if (!row || !seats.has(slot)) throw Error("Unreserved slot");
      if (row[1] === "Connect") {
        if (connected.has(slot)) throw Error("Reused client slot");
        connected.add(slot);
        continue;
      }
      if (!connected.has(slot)) throw Error("Unconnected client");
      if (row[1] === "Begin") {
        begun.add(slot);
        continue;
      }
      const info = fields(row[3] ?? "");
      if (info.has("skill") || !info.has("n")) throw Error("Unknown client or bot");
      if (info.get("t") === "3" && !assigned.has(slot)) continue;
      if (info.get("t") !== (seats.get(slot) === "red" ? "1" : "2")) throw Error("Team changed");
      assigned.add(slot);
    }
  }
  if (finished < 1 || lines.length !== finished + seats.size + 2 ||
      assigned.size !== seats.size || begun.size !== seats.size) throw Error("Incomplete team round");
  const end = lines[finished].stamp;
  const totals = /^red:(-?\d{1,9}) +blue:(-?\d{1,9})$/.exec(lines[finished + 1].text);
  if (!totals || lines[finished + 1].stamp !== end || Number(totals[1]) === Number(totals[2])) {
    throw Error("Missing or tied team scores");
  }
  for (const { stamp, text } of lines.slice(finished + 2)) {
    const row = /^score: -?\d{1,9} +ping: \d{1,3} +client: (0|[1-9]\d?) .+$/.exec(text);
    if (!row || stamp !== end || !seats.delete(Number(row[1]))) throw Error("Unexpected final score row");
  }
  return reviewed(b, [Number(totals[1]) > Number(totals[2]) ? "red" : "blue"]);
}
