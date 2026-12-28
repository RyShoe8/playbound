// Read-only probe of an already-running, isolated SWAT 4 1.1 server.
// node tools/swat-private-smoke.mjs GAME_PORT QUERY_PORT SLOTS PLAYERS "VIP Escort"
// Run once empty, then with a known number of connected clients. Does not
// launch anything, store a roster, register rooms, or authorize rentals.
import dgram from "node:dgram";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const fields = new Set(["gamevariant", "gamever", "gametype", "mapname", "hostport", "numplayers", "maxplayers"]);
const packetLimit = 32;
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const decimal = value => /^(0|[1-9]\d{0,4})$/.test(value) ? Number(value) : NaN;

// GameSpy status and AdminMod frames from the SWAT4Stats protocol examples:
// https://github.com/sergeii/swat4stats/blob/master/tests/tracker/test_serverquery.py
// A statusresponse packet boundary can fall between a key and its value.
function frame(bytes) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > 2048) return null;
  const line = bytes.toString("latin1").replace(/\0$/, "");
  if (line.includes("\0") || !line.startsWith("\\")) return null;
  const admin = /^\\statusresponse\\(\d{1,2})(\\.*)\\eof\\$/.exec(line);
  if (admin) {
    const final = admin[2].endsWith("\\final\\");
    const body = admin[2].replace(/\\final\\$/, "").replace(/\\queryid\\AMv1$/, "");
    return { type: "admin", index: Number(admin[1]) + 1, body, final };
  }
  const standard = /^(.*?)(\\final\\)?\\queryid\\(\d{1,2}|1\.1|gs1)(\\final\\)?$/.exec(line);
  if (!standard || (standard[2] && standard[4])) return null;
  const single = ["gs1", "1.1"].includes(standard[3]);
  return {
    type: single ? "single" : "standard", index: single ? 1 : Number(standard[3]),
    body: standard[1], final: Boolean(standard[2] || standard[4]),
  };
}

// Unknown is distinct from an empty server. Never return player identifiers.
export function parseSwatStatus(packets, gamePort) {
  if (!integer(gamePort, 1, 65535) || !packets.length || packets.length > packetLimit) return null;
  const parts = new Map();
  let count, type;
  for (const packet of packets) {
    const part = frame(packet);
    if (!part || !integer(part.index, 1, packetLimit) || (type && type !== part.type)) return null;
    type = part.type;
    if (parts.has(part.index) && !parts.get(part.index).equals(packet)) return null;
    if (part.final) {
      if (count && count !== part.index) return null;
      count = part.index;
    }
    parts.set(part.index, packet);
  }
  if (!count || count !== parts.size) return null;
  let payload = "";
  for (let n = 1; n <= count; n++) {
    if (!parts.has(n)) return null;
    payload += frame(parts.get(n)).body;
  }
  const pairs = payload.split("\\").slice(1);
  if (pairs.length % 2) return null;
  const data = new Map();
  for (let n = 0; n < pairs.length; n += 2) {
    const key = pairs[n].toLowerCase();
    if (["queryid", "statusresponse", "final", "eof"].includes(key)) return null;
    if (!fields.has(key)) continue;
    if (data.has(key)) return null;
    data.set(key, pairs[n + 1]);
  }
  const players = decimal(data.get("numplayers")), slots = decimal(data.get("maxplayers"));
  const version = data.get("gamever"), mode = data.get("gametype"), map = data.get("mapname");
  if (data.get("gamevariant") !== "SWAT 4" || !["1.0", "1.1"].includes(version) ||
      decimal(data.get("hostport")) !== gamePort || !integer(slots, 1, 255) || !integer(players, 0, slots) ||
      ![map, mode].every(x => x?.trim() && x.length <= 128 && !/[\x00-\x1f\x7f]/.test(x))) return null;
  return { version, mode, map, players, slots };
}

export function querySwat(gamePort, queryPort, timeoutMs = 2000) {
  if (!integer(gamePort, 1, 65535) || !integer(queryPort, 1, 65535) || gamePort === queryPort ||
      !integer(timeoutMs, 1, 5000)) throw Error("Expected separate game and query ports and a bounded timeout");
  return new Promise(resolve => {
    const socket = dgram.createSocket("udp4");
    const packets = [];
    let finished = false;
    function finish(result) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      socket.close();
      resolve(result);
    }
    const timer = setTimeout(() => finish(null), timeoutMs);
    socket.on("error", () => finish(null));
    socket.on("message", bytes => {
      if (bytes.length > 2048) return finish(null);
      packets.push(bytes);
      const result = parseSwatStatus(packets, gamePort);
      if (result || packets.length >= packetLimit) finish(result);
    });
    socket.connect(queryPort, "127.0.0.1", () => {
      if (!finished) socket.send(Buffer.from("\\status\\"));
    });
  });
}

export async function checkSwatRoom(gamePort, queryPort, slots, players, mode) {
  if (!integer(slots, 1, 255) || !integer(players, 0, slots) || !mode?.trim())
    throw Error("Provide expected slots, current players and exact game mode");
  let first;
  for (let i = 0; i < 2; i++) {
    const status = await querySwat(gamePort, queryPort);
    if (!status) throw Error("No complete SWAT 4 status for this room");
    if (status.version !== "1.1" || status.mode !== mode || status.slots !== slots || status.players !== players)
      throw Error("Server version, mode, capacity or occupancy did not match the test");
    if (first && first.map !== status.map) throw Error("Map changed during the check");
    first = status;
    if (!i) await wait(300);
  }
  return { ...first, readings: 2 };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const [game, query, slots, players, mode] = process.argv.slice(2);
    console.log(JSON.stringify(await checkSwatRoom(decimal(game), decimal(query), decimal(slots), decimal(players), mode)));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
