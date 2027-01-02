import { palworldOccupancy } from "./palworldStaging.js";
import { join as joinPath } from "node:path";
/**
 * Player counts for managed rooms, asked of each server on its local port.
 *
 * Every function resolves to { players, maxPlayers } or null. null means
 * "unknown" and must never be read as an empty server: rotation only retires
 * servers confirmed empty.
 */
import { queryEnshrouded } from "./enshroudedStaging.js";
import { queryValheimLog } from "./valheimReadiness.js";
import { DST_PLAYERS, isSameProcess } from "./managedRegistry.js";
import { queryNativeConsole } from "./nativeConsoleQuery.js";
import { isLinuxPortBound } from "./portReadiness.js";
import {
  catalogTrialsEnabled, managedTrialQuery, consoleTrials, idTechTrials, parseNwnTrialStatus, parseTrialConsole,
  parseUT2004Info, parseZombiePanicStatus, querySoldat, readCs2dStatus, readNovaTrial,
} from "./catalogTrials.js";
import { querySatisfactoryOccupancy } from "./satisfactoryReadiness.js";
import { parseZomboidPlayers } from "./projectZomboidStaging.js";
import { bedrockConsoleCount } from "./bedrockRuntime.js";
import dgram from "node:dgram";
import { randomBytes } from "node:crypto";
import net from "node:net";
import fs from "node:fs";
import path from "node:path";
import { queryMinecraftJava } from "./minecraftJavaQuery.js";
import { networkInterfaces } from "node:os";
import { queryA2sOccupancy } from "./a2sQuery.js";
import { PARTY_GAMES, isPartyGame, queryPartyGame } from "./partyGames.js";
import { rimworldOccupancy } from "./rimworldControl.js";
import { queryAnivOccupancy } from "./anivControl.js";
import { queryArmaCwr } from "./armaCwrQuery.js";
import { isSofBase } from "./sofRuntime.js";

const TIMEOUT_MS = 2500;

function validCount(n) {
  return Number.isInteger(n) && n >= 0 ? n : null;
}

function validMax(n) {
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Send one UDP datagram (loopback by default) and resolve with the first reply (or null). */
function udpRequest(port, payload, { timeoutMs = TIMEOUT_MS, accept = () => true, requirePeerMatch = false, host = "127.0.0.1" } = {}) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) return Promise.resolve(null);
  return new Promise((resolve) => {
    const socket = dgram.createSocket("udp4");
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket.close(); } catch { /* already closed */ }
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    socket.on("error", () => finish(null));
    socket.on("message", (packet, peer) => {
      if (requirePeerMatch && (peer.address !== host || peer.port !== port)) return;
      if (accept(packet)) finish(packet);
    });
    socket.send(payload, port, host, (error) => { if (error) finish(null); });
  });
}

// Chocolate Doom net_defs.h / net_structrw.c: big-endian QUERY_RESPONSE,
// NUL-terminated version, five one-byte fields, then a terminated description.
export function parseChocolateDoomStatus(packet) {
  if (!Buffer.isBuffer(packet) || packet.length < 9 || packet.length > 4096 || packet.readUInt16BE(0) !== 14) return null;
  const versionEnd = packet.indexOf(0, 2);
  if (versionEnd < 3 || versionEnd > 130 || versionEnd + 6 >= packet.length) return null;
  const state = packet[versionEnd + 1], players = packet[versionEnd + 2], maximum = packet[versionEnd + 3];
  if (state > 2 || players > 8 || maximum > 8 || (maximum > 0 && players > maximum) || packet.indexOf(0, versionEnd + 6) < 0) return null;
  return { players, maxPlayers: validMax(maximum), bots: 0 };
}

export async function queryChocolateDoom(port) {
  const reply = await udpRequest(port, Buffer.from([0, 13]), { requirePeerMatch: true, accept: packet => parseChocolateDoomStatus(packet) !== null });
  return reply ? parseChocolateDoomStatus(reply) : null;
}

// HX's published Ports.txt declares its GameSpy-style query on gameplay + 1.
// Require a complete info reply, the HX game type and the exact gameplay port;
// an adjacent room or a partial response must never certify an empty server.
export function parseHxInfo(packet, gamePort) {
  if (!Number.isInteger(gamePort) || gamePort < 1 || gamePort >= 65535 || !Buffer.isBuffer(packet) || packet.length > 8192) return null;
  const text = packet.toString('latin1');
  if (!text.startsWith('\\') || !text.endsWith('\\final\\')) return null;
  const parts = text.slice(1,-7).split('\\'), fields = Object.create(null);
  if (parts.length % 2 || parts.length > 128) return null;
  for (let i=0;i<parts.length;i+=2) {
    const key=parts[i].toLowerCase();
    if (!key || Object.hasOwn(fields,key)) return null;
    fields[key]=parts[i+1];
  }
  if (fields.gametype !== 'HXGameInfo' || fields.hostport !== String(gamePort) || !/^\d{1,8}\.1$/.test(fields.queryid || '')
    || !/^\d{1,2}$/.test(fields.numplayers || '') || !/^\d{1,2}$/.test(fields.maxplayers || '')) return null;
  const players=Number(fields.numplayers), maxPlayers=Number(fields.maxplayers);
  return maxPlayers>=2 && maxPlayers<=8 && players<=maxPlayers ? {players,maxPlayers,bots:0} : null;
}

export async function queryHxOccupancy(gamePort) {
  if (!Number.isInteger(gamePort) || gamePort < 1 || gamePort >= 65535) return null;
  const reply = await udpRequest(gamePort+1, Buffer.from('\\info\\'), {requirePeerMatch:true,accept:packet=>parseHxInfo(packet,gamePort)!==null});
  return reply ? parseHxInfo(reply,gamePort) : null;
}

/** Red Eclipse 2.0.0 replies on game port + 1 using Cube's signed putint
 * encoding. The first byte echoes our query; the next values are connected
 * players, attribute count, then 15 attributes (max slots is the fifth).
 * Source: redeclipse/base v2.0.0 src/game/server.cpp queryreply(). */
export function parseRedEclipseStatus(packet) {
  if (!Buffer.isBuffer(packet) || packet.length < 20 || packet.length > 4096 || packet[0] !== 1) return null;
  let offset = 1;
  const readInt = () => {
    if (offset >= packet.length) throw new Error("short Red Eclipse status");
    const head = packet.readInt8(offset++);
    if (head === -128) {
      if (offset + 2 > packet.length) throw new Error("short Red Eclipse status");
      const value = packet.readInt16LE(offset);
      offset += 2;
      return value;
    }
    if (head === -127) {
      if (offset + 4 > packet.length) throw new Error("short Red Eclipse status");
      const value = packet.readInt32LE(offset);
      offset += 4;
      return value;
    }
    return head;
  };
  try {
    const players = readInt();
    if (readInt() !== 15) return null;
    const attributes = Array.from({ length: 15 }, readInt);
    // The native query includes connected spectators in its total, so the
    // maximum must include the extra spectator slot too.
    const maxPlayers = attributes[4];
    if (attributes[8] !== 2 || attributes[9] !== 0 || attributes[10] !== 0 ||
      !Number.isInteger(players) || players < 0 || !Number.isInteger(maxPlayers) ||
      maxPlayers < 1 || maxPlayers > 17 || players > maxPlayers) return null;
    return { players, maxPlayers, bots: 0 };
  } catch {
    return null;
  }
}

export async function queryRedEclipse(gamePort) {
  if (!Number.isInteger(gamePort) || gamePort < 1 || gamePort >= 65535) return null;
  const reply = await udpRequest(gamePort + 1, Buffer.from([1]), {
    requirePeerMatch: true,
    accept: (packet) => parseRedEclipseStatus(packet) !== null,
  });
  return reply ? parseRedEclipseStatus(reply) : null;
}

/** Platinum 1.07f and openMERC both answer GameSpy info on gameplay port + 1. */
export function parseOpenMercInfo(packet, gamePort) {
  if (!Buffer.isBuffer(packet) || packet.length > 4096 || !Number.isInteger(gamePort)) return null;
  const text = packet.toString("latin1");
  if (!text.startsWith("\\hostname\\") || !text.includes("\\final\\") || !/\\queryid\\\d+\.\d+$/.test(text)) return null;
  const field = (name) => {
    const matches = [...text.matchAll(new RegExp(`\\\\${name}\\\\([^\\\\]*)`, "g"))];
    return matches.length === 1 ? matches[0][1] : null;
  };
  const port = field("hostport"), players = field("numplayers"), maximum = field("maxplayers");
  if (port !== String(gamePort) || !/^\d{1,2}$/.test(players || "") || !/^\d{1,2}$/.test(maximum || "")) return null;
  const count = Number(players), maxPlayers = Number(maximum);
  return maxPlayers >= 2 && maxPlayers <= 32 && count <= maxPlayers ? { players: count, maxPlayers, bots: 0 } : null;
}

/** Crysis Wars, the MechWarrior: Living Legends engine, answers GameSpy's binary
 * query on the game port: a zero byte, our four-byte stamp, then key/value pairs. */
export function parseCrysisWarsInfo(packet, stamp, gamePort) {
  if (!Buffer.isBuffer(packet) || packet.length > 8192 || packet[0] !== 0 || !packet.subarray(1, 5).equals(stamp)) return null;
  const parts = packet.toString("latin1", 5).split("\0"), fields = Object.create(null);
  for (let i = 0; i + 1 < parts.length && parts[i]; i += 2) {
    if (Object.hasOwn(fields, parts[i])) return null;
    fields[parts[i]] = parts[i + 1];
  }
  if (fields.gamename !== "crysiswars" || fields.hostport !== String(gamePort)
    || !/^\d{1,3}$/.test(fields.numplayers || "") || !/^\d{1,3}$/.test(fields.maxplayers || "")) return null;
  const players = Number(fields.numplayers), maxPlayers = Number(fields.maxplayers);
  return maxPlayers > 0 && players <= maxPlayers ? { players, maxPlayers, bots: 0 } : null;
}

export async function queryCrysisWars(gamePort) {
  const stamp = randomBytes(4);
  const reply = await udpRequest(gamePort, Buffer.concat([Buffer.from([0xfe, 0xfd, 0]), stamp, Buffer.from([0xff, 0xff, 0xff])]), {
    requirePeerMatch: true,
    accept: packet => parseCrysisWarsInfo(packet, stamp, gamePort) !== null,
  });
  return reply ? parseCrysisWarsInfo(reply, stamp, gamePort) : null;
}

export async function queryOpenMerc(gamePort) {
  if (!Number.isInteger(gamePort) || gamePort < 1 || gamePort >= 65535) return null;
  const reply = await udpRequest(gamePort + 1, Buffer.from("\\info\\"), {
    requirePeerMatch: true,
    accept: packet => parseOpenMercInfo(packet, gamePort) !== null,
  });
  return reply ? parseOpenMercInfo(reply, gamePort) : null;
}

/* â”€â”€ Quake 3 family: getstatus â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

const Q3_GETSTATUS = Buffer.concat([Buffer.from([0xff, 0xff, 0xff, 0xff]), Buffer.from("getstatus\n")]);
// MOHAA (and OpenMOHAA) put a direction byte after the 0xFF header: 0x02 on
// requests, 0x01 on replies. Without it the server ignores the query.
const MOHAA_GETSTATUS = Buffer.concat([Buffer.from([0xff, 0xff, 0xff, 0xff, 0x02]), Buffer.from("getstatus\n")]);

function q3Body(packet) {
  const body = packet.subarray(4);
  return body[0] === 0x01 ? body.subarray(1) : body;
}

/**
 * Parse a Quake 3-style statusResponse: an info string of \key\value pairs,
 * then one line per client ("score ping \"name\""). Bots report ping 0 in
 * ioquake3 and DarkPlaces, so they are not counted as players.
 */
export function parseQuake3Status(packet, { mohaa = false, expectedMap } = {}) {
  if (!Buffer.isBuffer(packet) || packet.length < 20 || packet.readInt32LE(0) !== -1) return null;
  const text = q3Body(packet).toString("latin1");
  if (!/^statusResponse/i.test(text)) return null;
  const lines = text.split("\n");
  const info = lines[1] || "";
  const parts = info.split("\\");
  const vars = {};
  for (let i = 1; i + 1 < parts.length; i += 2) vars[parts[i].toLowerCase()] = parts[i + 1];
  if (expectedMap && vars.mapname !== expectedMap) return null;
  let players = 0;
  let bots = 0;
  for (const line of lines.slice(2)) {
    // OpenMOHAA sends `ping "name"` (no score), and its network status only
    // includes human clients. Its internal bots are not network clients.
    if (mohaa) {
      if (/^\s*-?\d+\s+"[^"]*"/.test(line)) players++;
      continue;
    }
    const m = line.match(/^\s*-?\d+\s+(-?\d+)/);
    if (!m) continue;
    if (Number(m[1]) > 0) players++;
    else bots++;
  }
  const max = Number(vars.sv_maxclients ?? vars.maxplayers);
  return { players, maxPlayers: validMax(max), bots };
}

// A real Urban Terror client on loopback regularly reports zero ping.
// Its server browser counts all connected seats and bots separately.
export function parseUrbanTerrorInfo(packet, challenge) {
  if (!Buffer.isBuffer(packet) || packet.length < 20 || packet.readInt32LE(0) !== -1) return null;
  const lines = packet.toString("latin1", 4).replace(/\0$/, "").split("\n");
  if (lines[0] !== "infoResponse" || !lines[1]?.startsWith("\\") || lines.slice(2).some(Boolean)) return null;
  const parts = lines[1].slice(1).split("\\"), info = Object.create(null);
  if (parts.length % 2) return null;
  for (let i = 0; i < parts.length; i += 2) {
    if (!parts[i] || Object.hasOwn(info, parts[i])) return null;
    info[parts[i]] = parts[i+1];
  }
  if (!challenge || info.challenge !== challenge || info.game !== "q3ut4" ||
      info.protocol !== "68" || info.mapname !== "ut4_casa") return null;
  if (![info.clients, info.bots, info.sv_maxclients].every(n => /^\d{1,2}$/.test(n))) return null;
  const total = Number(info.clients), bots = Number(info.bots), maxPlayers = Number(info.sv_maxclients);
  if (!maxPlayers || maxPlayers > 64 || bots > total || total > maxPlayers) return null;
  return {players:total - bots, bots, maxPlayers};
}

async function queryUrbanTerror(port) {
  const challenge = randomBytes(6).toString("hex");
  const request = Buffer.concat([Buffer.alloc(4, 255), Buffer.from("getinfo " + challenge + "\n")]);
  const response = await udpRequest(port, request, {
    requirePeerMatch:true, accept: p => parseUrbanTerrorInfo(p, challenge) !== null,
  });
  return parseUrbanTerrorInfo(response, challenge);
}

export async function queryQuake3(port, { mohaa = false, expectedMap } = {}) {
  const packet = await udpRequest(port, mohaa ? MOHAA_GETSTATUS : Q3_GETSTATUS, {
    accept: (p) => p.length > 4 && p.readInt32LE(0) === -1 && /^statusResponse/i.test(q3Body(p).subarray(0, 16).toString("latin1")),
  });
  return packet ? parseQuake3Status(packet, { mohaa, expectedMap }) : null;
}

/** OpenMOHAA's native fill runs every frame but its UDP status omits bots. */
export function openMohaaBotCount(humanPlayers, configuredFill) {
  if (!Number.isInteger(humanPlayers) || humanPlayers < 0) return null;
  if (!Number.isInteger(configuredFill) || configuredFill <= 0) return 0;
  // The recipe sets sv_minPlayers to configuredFill and leaves sv_numbots at
  // zero. G_SpawnBots therefore keeps (minimum - humans) bots in the match.
  return Math.max(0, configuredFill - humanPlayers);
}

/* â”€â”€ Mindustry: discovery ping â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

/** Mindustry's host info: UTF strings are a length byte then bytes; ints are big-endian. */
export function parseMindustryPing(packet) {
  if (!Buffer.isBuffer(packet) || packet.length < 12) return null;
  let o = 0;
  const str = () => {
    if (o >= packet.length) throw new Error("short");
    const len = packet[o++];
    const s = packet.subarray(o, o + len).toString("utf8");
    o += len;
    return s;
  };
  const int = () => {
    if (o + 4 > packet.length) throw new Error("short");
    const v = packet.readInt32BE(o);
    o += 4;
    return v;
  };
  try {
    str(); // name
    str(); // map
    const players = int();
    int(); // wave
    int(); // version
    str(); // version type
    o += 1; // gamemode
    const limit = int();
    return { players: validCount(players), maxPlayers: limit > 0 ? limit : null };
  } catch {
    return null;
  }
}

export async function queryMindustry(port) {
  const packet = await udpRequest(port, Buffer.from([0xfe, 0x01]));
  const parsed = packet ? parseMindustryPing(packet) : null;
  return parsed && parsed.players !== null ? parsed : null;
}

/* â”€â”€ AssaultCube: info query on port + 1 â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

/** Cube 2-era compressed int: one byte, or 0x80 + int16 LE, or 0x81 + int32 LE. */
function cubeInt(buf, state) {
  if (state.o >= buf.length) throw new Error("short");
  const c = buf.readInt8(state.o++);
  if (c === -128) { const v = buf.readInt16LE(state.o); state.o += 2; return v; }
  if (c === -127) { const v = buf.readInt32LE(state.o); state.o += 4; return v; }
  return c;
}

function cubeString(buf, state) {
  const end = buf.indexOf(0, state.o);
  if (end < 0) throw new Error("short");
  const s = buf.subarray(state.o, end).toString("latin1");
  state.o = end + 1;
  return s;
}

/**
 * Reply to a plain ping: echoed millis, protocol, mode, numclients,
 * minutes remaining, map, description, maxclients.
 */
export function parseAssaultCubeInfo(packet) {
  if (!Buffer.isBuffer(packet) || packet.length < 6) return null;
  const state = { o: 0 };
  try {
    cubeInt(packet, state); // echoed millis
    cubeInt(packet, state); // protocol
    cubeInt(packet, state); // mode
    const players = cubeInt(packet, state);
    cubeInt(packet, state); // minutes remaining
    cubeString(packet, state); // map
    cubeString(packet, state); // description
    const max = cubeInt(packet, state);
    return validCount(players) === null ? null : { players, maxPlayers: validMax(max) };
  } catch {
    return null;
  }
}

export async function queryAssaultCube(port) {
  const packet = await udpRequest(port + 1, Buffer.from([0x01]));
  return packet ? parseAssaultCubeInfo(packet) : null;
}

// Sauerbraten 2020 (protocol 260) sends an attribute vector before its
// strings, unlike AssaultCube. An idle dedicated server may have no map.
export function parseSauerbratenInfo(packet, echo) {
  if (!Buffer.isBuffer(packet)) return null;
  const state = { o: 0 };
  const read = () => cubeInt(packet, state);
  try {
    if (read() !== echo) return null;
    const players = read(), attributes = read();
    if (![5, 7].includes(attributes) || read() !== 260) return null;
    read(); // mode
    read(); // time remaining
    const maxPlayers = read();
    for (let i = 4; i < attributes; i++) read();
    cubeString(packet, state);
    cubeString(packet, state);
    if (players < 0 || players > maxPlayers || maxPlayers < 1 || maxPlayers > 128) return null;
    return { players, maxPlayers };
  } catch { return null; }
}

async function querySauerbraten(port) {
  const echo = 1 + Math.floor(Math.random() * 126);
  const packet = await udpRequest(port + 1, Buffer.from([echo]), { requirePeerMatch: true });
  return parseSauerbratenInfo(packet, echo);
}

// SRB2 2.2.15, netcode/protocol.h. The timestamp in PT_ASKINFO is
// echoed by the server, so an unrelated UDP reply cannot pass the probe.
function srbChecksum(packet) {
  let sum = 0x1234567;
  for (let i = 4; i < packet.length; i++) sum += packet[i] * (i - 3);
  return sum >>> 0;
}

export function parseSrb2Info(packet, stamp) {
  if (!Buffer.isBuffer(packet) || packet.length < 107 || packet.length > 1400 ||
      packet[6] !== 13 || packet[8] !== 255 || packet[9] !== 5 ||
      packet.toString("latin1", 10, 15) !== "SRB2\0" || packet[26] !== 202 || packet[27] !== 15 ||
      packet.readUInt32LE(59) !== stamp || packet.readUInt32LE(0) !== srbChecksum(packet)) return null;
  const players = packet[28], maxPlayers = packet[29];
  if (maxPlayers < 2 || maxPlayers > 32 || players > maxPlayers || packet.toString("latin1", 99, 102) !== "MAP") return null;
  return { players, maxPlayers };
}

// Ring Racers v2.4 adds four revision bytes to serverinfo and reports
// connection capacity separately from the runtime race limit.
export function parseRingRacersInfo(packet, stamp) {
  if (!Buffer.isBuffer(packet) || packet.length < 136 || packet.length > 1400 ||
      packet[6] !== 13 || packet[8] !== 255 || packet[9] !== 0 ||
      packet.toString("latin1", 10, 21) !== "RingRacers\0" || packet[26] !== 2 || packet[27] !== 4 ||
      packet.readUInt32LE(63) !== stamp || packet.readUInt32LE(0) !== srbChecksum(packet) ||
      !packet[103]) return null;
  const players = packet[32], maxPlayers = packet[33];
  if (maxPlayers < 2 || maxPlayers > 15 || players > maxPlayers || packet[34] > 2) return null;
  return { players, maxPlayers };
}

async function querySrb2(port, ringRacers = false) {
  const stamp = Date.now() >>> 0;
  const request = Buffer.alloc(13);
  request[6] = 12;
  request[8] = ringRacers ? 2 : 202;
  request.writeUInt32LE(stamp, 9);
  request.writeUInt32LE(srbChecksum(request), 0);
  const packet = await udpRequest(port, request, { requirePeerMatch: true, accept: p => p[6] === 13 });
  return ringRacers ? parseRingRacersInfo(packet, stamp) : parseSrb2Info(packet, stamp);
}

/* â”€â”€ OpenTTD: TCP game info â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

/**
 * PACKET_SERVER_GAME_INFO. Version-1 fields always come last: use_password,
 * clients_max, clients_on, spectators_on, map_width(u16), map_height(u16),
 * landscape, dedicated â€” so they are read from the end, whatever newer
 * versions add before them.
 */
export function parseOpenTtdGameInfo(packet) {
  if (!Buffer.isBuffer(packet) || packet.length < 16) return null;
  const size = packet.readUInt16LE(0);
  if (packet[2] !== 6 || size > packet.length || size < 16) return null;
  const end = size;
  const clientsMax = packet[end - 9];
  const clientsOn = packet[end - 8];
  if (clientsOn > clientsMax && clientsMax > 0) return null;
  return { players: clientsOn, maxPlayers: validMax(clientsMax) };
}

function tcpRequest(port, payload, { host = "127.0.0.1", until = () => false } = {}) {
  return new Promise((resolve) => {
    let data = Buffer.alloc(0);
    let done = false;
    const socket = net.connect(port, host, () => socket.write(payload));
    const finish = () => { if (done) return; done = true; clearTimeout(timer); socket.destroy(); resolve(data.length ? data : null); };
    const timer = setTimeout(finish, TIMEOUT_MS);
    socket.on("data", (chunk) => { data = Buffer.concat([data, chunk]); if (until(data)) finish(); });
    socket.on("error", finish);
    socket.on("close", finish);
  });
}

export async function queryOpenTtd(port) {
  const reply = await tcpRequest(port, Buffer.from([0x03, 0x00, 0x07]), {
    until: (d) => d.length >= 2 && d.length >= d.readUInt16LE(0),
  });
  return reply ? parseOpenTtdGameInfo(reply) : null;
}

/* â”€â”€ BZFlag: handshake + MsgQueryGame â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

/**
 * After "BZFS0221\0", the MsgQueryGame reply ("qg"): u16 len, u16 code, then
 * big-endian u16 gameType, options, maxPlayers, maxShots, and six team sizes
 * (rogue, red, green, blue, purple, observer) which sum to players online.
 */
export function parseBzflagQueryGame(buf) {
  if (!Buffer.isBuffer(buf)) return null;
  const at = buf.indexOf(Buffer.from([0x71, 0x67]), 0);
  if (at < 2 || at + 2 + 22 > buf.length) return null;
  const body = at + 2;
  const maxPlayers = buf.readUInt16BE(body + 4);
  let players = 0;
  for (let i = 0; i < 6; i++) players += buf.readUInt16BE(body + 8 + i * 2);
  return { players, maxPlayers: validMax(maxPlayers) };
}

export async function queryBzflag(port) {
  const reply = await tcpRequest(port, Buffer.concat([Buffer.from("BZFLAG\r\n\r\n"), Buffer.from([0, 0, 0x71, 0x67])]), {
    until: (d) => { const at = d.indexOf(Buffer.from([0x71, 0x67])); return at >= 2 && d.length >= at + 24; },
  });
  return reply ? parseBzflagQueryGame(reply) : null;
}

/* â”€â”€ Teeworlds 0.7: token handshake, then gie3 â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

/** Teeworlds' packed int: 6 data bits + sign in the first byte, 7 per continuation byte. */
function twInt(buf, state) {
  let b = buf[state.o++];
  const sign = (b >> 6) & 1;
  let v = b & 0x3f;
  let shift = 6;
  while (b & 0x80) {
    b = buf[state.o++];
    v |= (b & 0x7f) << shift;
    shift += 7;
  }
  return sign ? ~v : v;
}

function twString(buf, state) {
  const end = buf.indexOf(0, state.o);
  if (end < 0) throw new Error("short");
  const s = buf.subarray(state.o, end).toString("utf8");
  state.o = end + 1;
  return s;
}

/**
 * "inf3" reply: token, version, name, hostname, map, gametype (strings),
 * flags, skill level, then num players, max players, num clients, max clients.
 */
export function parseTeeworldsInfo(data) {
  const at = data.indexOf(Buffer.from("inf3"));
  if (at < 0) return null;
  const state = { o: at + 4 };
  try {
    twInt(data, state); // token
    for (let i = 0; i < 5; i++) twString(data, state); // version, name, hostname, map, gametype
    twInt(data, state); // flags
    twInt(data, state); // skill
    const players = twInt(data, state);
    const maxPlayers = twInt(data, state);
    return validCount(players) === null ? null : { players, maxPlayers: validMax(maxPlayers) };
  } catch {
    return null;
  }
}

// DDNet uses decimal strings instead of Teeworlds 0.7 packed integers.
// Request extended info because the vanilla 0.6 reply caps capacity at 16.
const ddnetRequest = Buffer.from("786500000000ffffffff6769653301", "hex");
const ddnetHeader = Buffer.concat([Buffer.alloc(10, 0xff), Buffer.from("iext1\0")]);

export function parseDDNetInfo(packet) {
  if (!Buffer.isBuffer(packet) || !packet.subarray(0, ddnetHeader.length).equals(ddnetHeader)) return null;
  const fields = packet.toString("utf8", ddnetHeader.length).split("\0");
  // version, name, map, CRC, size, game type, flags, players, capacity, clients, client limit
  if (fields.length < 12 || !fields.slice(7, 11).every(value => /^\d{1,2}$/.test(value))) return null;
  const [players, maxPlayers, clients, maxClients] = fields.slice(7, 11).map(Number);
  if (!maxPlayers || players > maxPlayers || players > clients || clients > maxClients ||
      maxPlayers > maxClients || maxClients > 64) return null;
  return { players, maxPlayers };
}

export async function queryDDNet(port, { host = "127.0.0.1" } = {}) {
  if (typeof host !== "string" || !net.isIPv4(host)) return null;
  return parseDDNetInfo(await udpRequest(port, ddnetRequest, {
    host, requirePeerMatch: true, accept: parseDDNetInfo,
  }));
}

export async function queryTeeworlds(port, { host = "127.0.0.1" } = {}) {
  if (!Number.isInteger(port) || port < 1 || port > 65535 || typeof host !== "string" || !net.isIPv4(host)) return null;
  const myToken = Buffer.from([0x13, 0x37, 0x42, 0x24]);
  return new Promise((resolve) => {
    const socket = dgram.createSocket("udp4");
    let settled = false;
    const finish = (v) => { if (settled) return; settled = true; clearTimeout(timer); try { socket.close(); } catch { /* closed */ } resolve(v); };
    const timer = setTimeout(() => finish(null), TIMEOUT_MS * 2);
    socket.on("error", () => finish(null));
    socket.on("message", (m, peer) => {
      if (peer.address !== host || peer.port !== port) return;
      // Control packet carrying the server's token: flags, ack, chunks, token(4), ctrl=5, token(4).
      if ((m[0] & 0x04) && m.length >= 12 && m[7] === 5) {
        const serverToken = m.subarray(8, 12);
        const req = Buffer.concat([
          Buffer.from([0x21]), serverToken, myToken,
          Buffer.from([0xff, 0xff, 0xff, 0xff]), Buffer.from("gie3"), Buffer.from([0x01]),
        ]);
        socket.send(req, port, host);
        return;
      }
      const parsed = parseTeeworldsInfo(m);
      if (parsed) finish(parsed);
    });
    // Token request: control flag, no ack, no chunks, NET_TOKEN_NONE, ctrl 5 + our token, padded to 512.
    const tokenRequest = Buffer.alloc(7 + 1 + 4 + 507);
    Buffer.from([0x04, 0x00, 0x00, 0xff, 0xff, 0xff, 0xff, 0x05]).copy(tokenRequest, 0);
    myToken.copy(tokenRequest, 8);
    socket.send(tokenRequest, port, host);
  });
}

/* â”€â”€ Veloren: Prometheus metrics (loopback, game port + 1) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

/**
 * veloren-server-cli serves Prometheus metrics on 127.0.0.1:14005 by
 * default, including `players_connected`. (Its UDP query server did not
 * answer the documented request on the VPS build, so metrics are used.)
 * The cap comes from the server's settings.ron `max_players`.
 */
export function parseVelorenMetrics(text) {
  const m = String(text || "").match(/^players_connected\s+(\d+)/m);
  return m ? validCount(Number(m[1])) : null;
}

export async function queryVeloren(gamePort, { settingsFile = null } = {}) {
  try {
    const res = await fetch(`http://127.0.0.1:${gamePort + 1}/metrics`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return null;
    const players = parseVelorenMetrics(await res.text());
    if (players === null) return null;
    let maxPlayers = null;
    if (settingsFile) {
      try {
        const cap = fs.readFileSync(settingsFile, "utf8").match(/max_players:\s*(\d+)/);
        if (cap) maxPlayers = validMax(Number(cap[1]));
      } catch { /* cap unknown */ }
    }
    return { players, maxPlayers };
  } catch {
    return null;
  }
}

/* â”€â”€ SuperTuxKart: LAN discovery ("stk-server" on 2757) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

/**
 * Reply: u32 server version, u8-length name, u8 max players, u8 connected
 * players, u16 game port, â€¦ The discovery port is shared by every STK server
 * on the host, so a reply only counts when its game port is this room's.
 */
export function parseStkDiscovery(m, expectedPort) {
  if (!Buffer.isBuffer(m) || m.length < 14 || m.length > 2048 ||
      !Number.isInteger(expectedPort) || expectedPort < 1 || expectedPort > 65535) return null;
  const nameLen = m[4];
  const o = 5 + nameLen;
  // Difficulty, mode, password/race flags and the trailing track string are
  // part of the response too. A truncated packet cannot certify emptiness.
  if (o + 9 > m.length) return null;
  const maxPlayers = m[o];
  const players = m[o + 1];
  const port = m.readUInt16BE(o + 2);
  const difficulty=m[o+4],mode=m[o+5],password=m[o+6],started=m[o+7],trackBytes=m[o+8];
  if (port !== expectedPort || maxPlayers < 1 || players > maxPlayers ||
      difficulty > 3 || ![0,1,2,3,4,5,6,7,8].includes(mode) || password > 1 || started > 1 ||
      o + 9 + trackBytes !== m.length) return null;
  return { players, maxPlayers: validMax(maxPlayers) };
}

export function stkDiscoveryPort(roomPort, identityProfile) {
  if (identityProfile !== "supertuxkart-unix-v1") return 2757;
  if (!Number.isInteger(roomPort) || roomPort < 2759 || roomPort > 2777 || roomPort % 2 !== 1) throw new Error("Invalid STK discovery allocation");
  return roomPort + 1;
}

export async function querySuperTuxKart(roomPort, identityProfile) {
  const packet = await udpRequest(stkDiscoveryPort(roomPort, identityProfile), Buffer.concat([Buffer.from([10]), Buffer.from("stk-server")]), {
    requirePeerMatch: true, accept: reply => parseStkDiscovery(reply,roomPort) !== null,
  });
  return packet ? parseStkDiscovery(packet, roomPort) : null;
}

/* â”€â”€ FlightGear (fgms): telnet status on game port + 1 â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

export function parseFgmsStatus(text) {
  const m = String(text || "").match(/#\s*(\d+)\s+pilot\(s\)\s+online/i);
  return m ? { players: Number(m[1]), maxPlayers: null } : null;
}

export async function queryFlightGear(port) {
  const reply = await tcpRequest(port + 1, Buffer.from("\n"), {
    until: (d) => /pilot\(s\) online/i.test(d.toString("latin1")),
  });
  return reply ? parseFgmsStatus(reply.toString("latin1")) : null;
}

/* â”€â”€ TCP games without a query protocol: count connected clients â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

/**
 * Established TCP connections whose local port is the room's port, from the
 * kernel's own tables. Each connected player holds one, so for TCP-based
 * games (Freeciv, Wesnoth, TripleA, Hedgewars, Warzone, YSoccer) this is the
 * player count without speaking the game's protocol. Loopback peers are
 * excluded so local probes are never counted as players.
 */
export function countEstablishedTcp(tables, port) {
  const hexPort = port.toString(16).toUpperCase().padStart(4, "0");
  let count = 0;
  let listening = false;
  for (const table of tables) {
    for (const line of String(table || "").split("\n").slice(1)) {
      const cols = line.trim().split(/\s+/);
      if (cols.length < 4) continue;
      const [local, remote, state] = [cols[1], cols[2], cols[3]];
      if (!local.endsWith(`:${hexPort}`)) continue;
      if (state === "0A") { listening = true; continue; } // LISTEN
      if (state !== "01") continue; // ESTABLISHED
      const remoteIp = remote.split(":")[0];
      if (remoteIp === "0100007F" || /^0{24}01000000$/.test(remoteIp) || /^0{20}FFFF00000100007F$/i.test(remoteIp)) continue;
      count++;
    }
  }
  // No listener means the server is not up: unknown, never "empty".
  return listening ? count : null;
}

export function queryTcpClients(port) {
  if (!Number.isInteger(port)) return null;
  try {
    const tables = ["/proc/net/tcp", "/proc/net/tcp6"].map((f) => {
      try { return fs.readFileSync(f, "utf8"); } catch { return ""; }
    });
    if (!tables.some(Boolean)) return null;
    const players = countEstablishedTcp(tables, port);
    return players === null ? null : { players, maxPlayers: null };
  } catch {
    return null;
  }
}

/* â”€â”€ Zandronum (Freedoom): launcher protocol â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

/*
 * Replies are Huffman-coded with Skulltag's fixed tree (src/huffman/huffman.cpp,
 * "compatible_huffman_tree"), bits read MSB-first after reversing each byte.
 * A first byte of 0xFF means "not encoded", which is also how requests are
 * sent here, so no encoder is needed.
 */
const ZAN_TREE = [0,0,0,1,128,0,0,0,3,38,34,2,1,80,3,110,144,67,0,2,1,74,3,243,142,37,2,3,124,58,182,0,0,1,36,0,3,221,131,3,245,163,1,35,3,113,85,0,1,41,1,77,3,199,130,0,1,206,3,185,153,3,70,118,0,3,3,5,0,0,1,24,0,2,3,198,190,63,2,3,139,186,75,0,1,44,2,3,240,218,56,3,40,39,0,0,2,2,3,244,247,81,65,0,3,9,125,3,68,60,0,0,1,25,3,191,138,3,86,17,0,1,23,3,220,178,2,3,165,194,14,1,0,2,2,0,0,2,1,208,3,150,157,181,1,222,2,3,216,230,211,0,2,2,3,252,141,10,42,0,2,3,134,135,104,1,103,3,187,225,95,32,0,0,0,0,0,0,1,57,1,61,3,183,237,0,0,3,233,234,3,246,203,2,3,250,147,79,1,129,0,1,7,3,143,136,1,20,3,179,148,0,0,0,3,28,106,3,101,87,1,66,0,3,180,219,3,227,241,0,1,26,1,251,3,229,214,3,54,69,0,0,0,0,0,3,231,212,3,156,176,3,93,83,0,3,96,253,3,30,13,0,0,2,3,175,254,94,3,159,27,2,1,8,3,204,226,78,0,0,0,3,107,88,1,31,3,137,169,2,2,3,215,145,6,4,1,127,0,1,99,3,209,217,0,3,213,238,3,177,170,1,132,0,0,0,2,3,22,12,114,2,2,3,158,197,97,45,0,1,46,1,112,3,174,249,0,3,224,102,2,3,171,151,193,0,0,0,3,15,16,3,2,168,1,49,3,91,146,0,1,48,3,173,29,0,3,19,126,3,92,242,0,0,0,0,0,0,3,205,192,2,3,235,149,255,2,3,223,184,248,0,0,3,108,236,3,111,90,2,3,117,115,71,0,0,3,11,50,0,3,188,119,1,122,3,167,162,1,160,1,133,3,123,21,0,0,2,1,59,2,3,155,154,98,43,0,3,76,51,2,3,201,116,72,2,0,2,3,109,100,121,2,3,195,232,18,1,0,2,0,1,164,2,3,120,189,73,0,1,196,3,239,210,3,64,62,89,0,0,1,33,2,3,228,161,55,2,3,84,152,47,0,0,2,3,207,172,140,3,82,166,0,3,53,105,1,52,3,202,200];

function buildZanTree() {
  let i = 0;
  const build = () => {
    const desc = ZAN_TREE[i++];
    const node = [null, null];
    for (let b = 0; b < 2; b++) {
      if ((desc & (1 << b)) === 0) node[b] = build();
      else node[b] = { value: ZAN_TREE[i++] };
    }
    return node;
  };
  return build();
}
let zanRoot = null;

function reverseByte(b) {
  let r = 0;
  for (let i = 0; i < 8; i++) { r = (r << 1) | (b & 1); b >>= 1; }
  return r;
}

export function zandronumDecode(input) {
  if (!Buffer.isBuffer(input) || input.length < 1) return null;
  if (input[0] === 0xff) return input.subarray(1);
  zanRoot ||= buildZanTree();
  let bits = ((input.length - 1) << 3) - input[0];
  const out = [];
  let node = zanRoot;
  for (let r = 1; r < input.length && bits > 0; r++) {
    let byte = reverseByte(input[r]);
    for (let k = 0; k < 8 && bits > 0; k++, bits--) {
      node = node[(byte >> 7) & 1];
      byte = (byte << 1) & 0xff;
      if (!node) return null;
      if (node.value !== undefined) { out.push(node.value); node = zanRoot; }
    }
  }
  return Buffer.from(out);
}

const SQF_MAXPLAYERS = 0x20;
const SQF_NUMPLAYERS = 0x80000;

/** Decoded reply: i32 5660023, i32 time, version string, i32 flags, u8 maxplayers, u8 numplayers. */
export function parseZandronumReply(data) {
  if (!Buffer.isBuffer(data) || data.length < 12 || data.readInt32LE(0) !== 5660023) return null;
  const end = data.indexOf(0, 8);
  if (end < 0 || end + 1 + 4 + 2 > data.length) return null;
  const flags = data.readInt32LE(end + 1);
  if ((flags & (SQF_MAXPLAYERS | SQF_NUMPLAYERS)) !== (SQF_MAXPLAYERS | SQF_NUMPLAYERS)) return null;
  const maxPlayers = data[end + 5];
  const players = data[end + 6];
  return { players, maxPlayers: validMax(maxPlayers) };
}

export async function queryZandronum(port) {
  const req = Buffer.alloc(1 + 12);
  req[0] = 0xff; // unencoded
  req.writeInt32LE(199, 1);
  req.writeInt32LE(SQF_MAXPLAYERS | SQF_NUMPLAYERS, 5);
  req.writeInt32LE(Date.now() & 0x7fffffff, 9);
  let packet = await udpRequest(port, req, { timeoutMs: 1200 });
  if (!packet) {
    packet = await udpRequest(port, req.subarray(1), { timeoutMs: 1200 });
  }
  const decoded = packet ? (packet[0] === 0xff ? packet.subarray(1) : zandronumDecode(packet)) : null;
  return decoded ? parseZandronumReply(decoded) : null;
}

/* â”€â”€ BombSquad (Ballistica): host query V2 â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

/**
 * BA_PACKET_HOST_QUERY_V2 (38) + 4-byte id + JSON â†’ 39 + id + JSON with
 * "sz" (party size) and "szx" (max party size). A dedicated server counts
 * itself as a party member, so players = sz - 1 and the cap = szx - 1.
 */
export function parseBombSquadResponse(m) {
  if (!Buffer.isBuffer(m) || m.length < 6 || m[0] !== 39) return null;
  try {
    const info = JSON.parse(m.subarray(5).toString("utf8"));
    const size = validCount(info?.sz);
    if (size === null || size < 1) return null;
    const max = Number.isInteger(info?.szx) ? info.szx - 1 : null;
    return { players: size - 1, maxPlayers: validMax(max) };
  } catch {
    return null;
  }
}

export async function queryBombSquad(port) {
  const req = Buffer.concat([Buffer.from([38, 0x50, 0x42, 0x51, 0x31]), Buffer.from(JSON.stringify({ b: 22998, v: 1 }))]);
  const packet = await udpRequest(port, req, { accept: (p) => p[0] === 39 });
  return packet ? parseBombSquadResponse(packet) : null;
}

/* â”€â”€ Space Station 14: HTTP status â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

export async function querySpaceStation14(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/status`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return null;
    const data = await res.json();
    const players = validCount(data?.players);
    return players === null ? null : { players, maxPlayers: validMax(data?.soft_max_players) };
  } catch {
    return null;
  }
}

/* â”€â”€ TES3MP: the PlayBound admin hook's online snapshot â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

/**
 * playboundAdmin.lua writes playbound-online.json on its first tick and again
 * whenever the online set changes (it polls once a second), so while the
 * room's process is alive the file is the current player list.
 *
 * The max-player cap lives in the TES3MP server config, written to
 * `$HOME/.config/openmw/tes3mp-server.cfg` by prepareSpawn where `$HOME` is
 * `room.cwd`. Read the General â†’ maximumPlayers value from that file so the
 * admin panel can show a real cap instead of "?".
 */
function tes3mpMaxPlayers(room) {
  if (!room?.cwd) return null;
  for (const base of [room.cwd, room.home || ""]) {
    if (!base) continue;
    try {
      const cfg = fs.readFileSync(path.join(base, ".config", "openmw", "tes3mp-server.cfg"), "utf8");
      const m = cfg.match(/maximumPlayers\s*=\s*(\d+)/);
      if (m) return validMax(Number(m[1]));
    } catch { /* try next */ }
  }
  return null;
}

export function queryTes3mp(room) {
  if (!room?.cwd) return null;
  for (const dir of [path.join(room.cwd, "server", "data"), path.join(room.home || "", "server", "data")]) {
    try {
      const doc = JSON.parse(fs.readFileSync(path.join(dir, "playbound-online.json"), "utf8"));
      if (Array.isArray(doc?.players)) return { players: doc.players.length, maxPlayers: tes3mpMaxPlayers(room) };
    } catch { /* try next */ }
  }
  return null;
}

/* â”€â”€ Dispatch â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

const QUAKE3_GAMES = new Set([
  "xonotic", "openarena", "star-wars-jedi-knight-ii", "wolfenstein-enemy-territory", "unvanquished", "medal-of-honor-allied-assault",
]);
// Unturned's first UDP port is its server-list query port (the next port is
// gameplay). It responds to Steam server queries despite not being a Source game.
import { sendRoomRcon } from "./rcon.js";
import { tournamentOccupancy } from "./ut99.js";
import { openSpadesOccupancy } from "./openSpades.js";
import { parseSourcePlayers } from "./sourceRooms.js";

const A2S_GAMES = new Set(["unfortunate-spacemen", "alien-swarm-reactive-drop", "tf2-classified", "arma-3", "counter-strike-2", "counter-strike-source", "team-fortress-2", "unturned", "goldeneye-source", "open-fortress", "core-keeper"]);
// TCP games with no usable query protocol: counted by established connections.
const TCP_CLIENT_GAMES = new Set(["openrct2","freeciv", "battle-for-wesnoth", "triplea", "hedgewars", "warzone-2100", "ysoccer", "terraria"]);

export const PRIVATE_QUERY_GAMES = new Set([
  "nova-life-amboise",
  "neverwinter-nights-enhanced-edition",
  "unreal-tournament-2004",
  "cube-2-sauerbraten", "srb2", "dr-robotniks-ring-racers", "urban-terror", "soldat", "cs2d",
  "nazi-zombies-portable", ...consoleTrials.keys(), ...idTechTrials.keys(),
]);

/** Games this module can answer for, so the platform knows to ask. */
export const LOCAL_QUERY_GAMES = new Set([
  "dont-starve-together",
  ...(catalogTrialsEnabled ? PRIVATE_QUERY_GAMES : []),
  "enshrouded", "minecraft-java", "minecraft-bedrock", "minecraft", "7-days-to-die", "palworld", "satisfactory", "project-zomboid", "valheim", "rust", "ark-survival-evolved", "red-eclipse", "battlefield-1943-reborn",
  "deus-ex-goty-edition",
  "mechwarrior-living-legends", ...Object.keys(PARTY_GAMES),
  "soldier-of-fortune-platinum-edition",
  ...QUAKE3_GAMES, ...A2S_GAMES, "unreal-tournament", "openspades", "fistful-of-frags", "no-more-room-in-hell", "mindustry", "assaultcube", "space-station-14", "morrowind",
  "openttd", "bzflag", "teeworlds", "ddnet", "veloren", "supertuxkart", "flightgear", "freedoom", "bombsquad",
  ...TCP_CLIENT_GAMES,
  "rimworld-together",
]);

const BEDROCK_MAGIC = Buffer.from("00ffff00fefefefefdfdfdfd12345678", "hex");

export function bedrockPong(packet, stamp) {
  if (packet.length < 35 || packet[0] !== 0x1c || !packet.subarray(1, 9).equals(stamp) ||
      !packet.subarray(17, 33).equals(BEDROCK_MAGIC) || packet.readUInt16BE(33) !== packet.length - 35) return null;
  const fields = packet.toString("utf8", 35).split(";");
  if (fields[0] !== "MCPE" || !/^\d{1,9}$/.test(fields[4]) || !/^\d{1,9}$/.test(fields[5])) return null;
  const players = Number(fields[4]), maxPlayers = Number(fields[5]);
  return maxPlayers > 0 && players <= maxPlayers ? { players, maxPlayers, bots: 0 } : null;
}

async function queryMinecraftBedrock(port) {
  const stamp = Buffer.alloc(8);
  stamp.writeBigInt64BE(BigInt(Date.now()));
  const request = Buffer.concat([Buffer.from([1]), stamp, BEDROCK_MAGIC, randomBytes(8)]);
  const response = await udpRequest(port, request, { requirePeerMatch: true, accept: packet => bedrockPong(packet, stamp) !== null });
  return response ? bedrockPong(response, stamp) : null;
}

export async function sevenDaysOccupancy(room, home = process.env.HOME || "/var/lib/playbound-host") {
  const id = room.communityServerId || room.partyId;
  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id) || !Number.isInteger(room.pid)) return null;
  const area = room.customerOwned ? "seven-days-servers" : "seven-days-servers-rooms";
  const dir = path.join(home, area, "pb-" + id.slice(-24));
  let handle;
  try {
    if (await fs.promises.realpath(dir) !== dir) return null;
    handle = await fs.promises.open(path.join(dir, "occupancy"),
      fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    const st = await handle.stat();
    const age = Date.now() - st.mtimeMs;
    if (!st.isFile() || st.nlink !== 1 || st.size > 32 || age < -1000 || age > 15000) return null;
    const buffer = Buffer.alloc(33);
    // Node 18 can default to a zero-byte read when only a buffer is supplied.
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    const match = /^(\d+) (\d{1,4})$/.exec(buffer.toString("ascii", 0, bytesRead));
    if (!match || Number(match[1]) !== room.pid || !isSameProcess(room.pid, room.processIdentity)) return null;
    return { players: Number(match[2]), maxPlayers: null, bots: 0 };
  } catch { return null; }
  finally { await handle?.close(); }
}

import { rebornOccupancy } from "./battlefield1943.js";

export function parseDstPlayers(output) {
  // Require the whole reply. The game also echoes the submitted command.
  const match = /^\[\d+:\d{2}:\d{2}\]: PB_DST_COUNT\t(\d+)\t(\d+)\t?\r?\n/m.exec(output);
  if (!match) return null;
  const players = Number(match[1]), maxPlayers = Number(match[2]);
  if (!Number.isSafeInteger(maxPlayers) || !maxPlayers || players > maxPlayers) return null;
  return { players, maxPlayers, bots: 0 };
}

// Vril uses NetQuake's CCREP_SERVER_INFO. The address in the reply can be
// non-routable in a namespace. Check the UDP peer, port, trial name and map.
export function parseNzpTrialInfo(packet, port) {
  if (!Buffer.isBuffer(packet) || packet.length < 16 || packet.length > 256 ||
      packet.readUInt32BE(0) !== 0x80000000 + packet.length || packet[4] !== 0x83) return null;
  const fields = packet.toString("latin1", 5, packet.length - 3).split("\0");
  if (fields.length !== 4 || !fields[0].endsWith(":" + port) ||
      fields[1] !== "PBTest" || fields[2] !== "ndu" || fields[3] !== "") return null;
  const [players, maxPlayers, protocol] = packet.subarray(-3);
  if (protocol !== 3 || maxPlayers < 2 || maxPlayers > 4 || players > maxPlayers) return null;
  return {players, maxPlayers};
}

export async function queryRoomOccupancy(room) {
  if (room?.gameSlug === "battlefield-1943-reborn") return rebornOccupancy(room);
  if (!room || !Number.isInteger(room.port)) return null;
  const slug = room.gameSlug;
  if (isPartyGame(slug) && !catalogTrialsEnabled) return queryPartyGame(room);
  if (PRIVATE_QUERY_GAMES.has(slug) && (!catalogTrialsEnabled || (!room.testSpawn && !managedTrialQuery(room)))) return null;
  if (slug === "nazi-zombies-portable") {
    const request = Buffer.from("8000000c025155414b450003", "hex");
    const reply = await udpRequest(room.port, request, {
      requirePeerMatch: true, accept: p => parseNzpTrialInfo(p, room.port) !== null,
    });
    return parseNzpTrialInfo(reply, room.port);
  }
  if (slug === "unreal-tournament-2004") {
    const packet = await udpRequest(room.port + 1, Buffer.from([121, 0, 0, 0, 0]), {requirePeerMatch:true});
    return parseUT2004Info(packet, room.port);
  }
  if (slug === "neverwinter-nights-enhanced-edition") {
    if ((!room.child && !managedTrialQuery(room)) || !isLinuxPortBound(room.port, "udp")) return null;
    return queryNativeConsole(room, "status\n", text => parseNwnTrialStatus(text, room.port));
  }
  if (slug === "nova-life-amboise") {
    if (!isLinuxPortBound(room.port, "tcp") || !isLinuxPortBound(room.port+1, "udp")) return null;
    return readNovaTrial(room.novaReadout, room.port);
  }
  if (slug === "cs2d") {
    const request = Buffer.concat([Buffer.from([1, 0, 250]), randomBytes(4)]);
    const reply = await udpRequest(room.port, request, { requirePeerMatch: true, accept: p => request.equals(p) });
    const file = managedTrialQuery(room)
      ? joinPath(process.env.HOME, "cs2d", room.communityServerId, "pb-status.txt")
      : room.cs2dReadout;
    return reply ? readCs2dStatus(file) : null;
  }
  if (slug === "urban-terror") return queryUrbanTerror(room.port);
  if (idTechTrials.has(slug)) return queryQuake3(room.port, {expectedMap: idTechTrials.get(slug).map});
  if (consoleTrials.has(slug)) {
    if (room.rcon === "source" && room.rconPassword) {
      if (slug === "zombie-panic-source") {
        try {
          const map = await sendRoomRcon(room, "host_map");
          const users = await sendRoomRcon(room, "users");
          const limit = await sendRoomRcon(room, "maxplayers");
          return parseZombiePanicStatus(map, users, limit);
        } catch { return null; }
      }
      const text = await sendRoomRcon(room, "status").catch(() => "");
      return parseTrialConsole(slug, text);
    }
    return queryNativeConsole(room, "status\n", text => parseTrialConsole(slug, text));
  }
  if (slug === "soldat") return querySoldat(room);
  if (slug === "7-days-to-die") return sevenDaysOccupancy(room);
  if (slug === "palworld") return palworldOccupancy(room);
  if (slug === "satisfactory") return querySatisfactoryOccupancy(room);
  if (slug === "project-zomboid") return queryNativeConsole(room, "players\n", parseZomboidPlayers);
  if (slug === "dont-starve-together") return queryNativeConsole(room, DST_PLAYERS, parseDstPlayers);
  if (slug === "minecraft-java" || (slug === "minecraft" && room.editionSlug === "java")) return queryMinecraftJava(room.port);
  if (slug === "minecraft-bedrock" || (slug === "minecraft" && room.editionSlug === "bedrock")) return await bedrockConsoleCount(room) ?? queryMinecraftBedrock(room.port);
  if (slug === "rust" || slug === "ark-survival-evolved") {
    const rust = slug === "rust";
    const options = rust ? { appId: 252490, zeroAppFolder: "rust" } : { appId: 346110, zeroAppFolder: "ark_survival_evolved" };
    const queryPort = room.port + (rust ? 1 : 2);
    const addresses = Object.values(networkInterfaces()).flat().filter(ip => ip?.family === "IPv4" && !ip.internal);
    for (const host of [...addresses.map(ip => ip.address), "127.0.0.1"]) {
      const result = await queryA2sOccupancy(queryPort, { ...options, host });
      if (result) return result;
    }
    return null;
  }
  if (slug === "enshrouded") return queryEnshrouded(room.port);
  if (slug === "valheim") return await queryValheimLog(room) ?? queryA2sOccupancy(room.port + 1, { appId: 892970 });
  if (slug === "red-eclipse") return queryRedEclipse(room.port);
  if (slug === "unfortunate-spacemen") return queryA2sOccupancy(room.port+1, {appId:408900,zeroAppFolder:"UnfortunateSpacemen"});
  // The stock dedicated server reports ID 0 and folder Arma3 in its waiting lobby.
  if (slug === "arma-3") return queryA2sOccupancy(room.port + 1, { appId: 107410, zeroAppFolder: "Arma3" });
  if (slug === "arma-cold-war-assault-remastered") return queryArmaCwr(room.port);
  if (slug === "deus-ex-goty-edition") return !room.editionSlug || ["hx-coop", "playbound-hx-coop"].includes(room.editionSlug) ? queryHxOccupancy(room.port) : null;
  if (slug === "soldier-of-fortune-platinum-edition") return (isSofBase(room) || room.editionSlug === "openmerc") ? queryOpenMerc(room.port) : null;
  if (slug === "mechwarrior-living-legends") return queryCrysisWars(room.port);
  if (slug === "aneurism-iv") return queryAnivOccupancy(room);
  if (slug === "rimworld-together") {
    const snapshot = await rimworldOccupancy(room);
    return snapshot ? { players: snapshot.players.length, maxPlayers: snapshot.maxPlayers, bots: 0 } : null;
  }
  if (slug === "unreal-tournament") return tournamentOccupancy(room.port);
  if (slug === "openspades") return openSpadesOccupancy(room.port);
  if (slug === "fistful-of-frags" || slug === "no-more-room-in-hell") {
    // Private Source rooms can ignore loopback A2S queries.
    if (room.rcon === "source" && room.rconPassword) {
      const counts = await sendRoomRcon(room, "status").then(parseSourcePlayers).catch(() => null);
      if (counts) return counts;
    }
    return queryA2sOccupancy(room.port, { anyApp: true });
  }
  if (A2S_GAMES.has(slug)) {
    const anyApp = slug !== "counter-strike-2";
    const queryPort = slug === "core-keeper" ? room.port + 1 : room.port;
    return (await queryA2sOccupancy(queryPort, { anyApp })) ||
      (room.host ? queryA2sOccupancy(queryPort, { anyApp, host: room.host }) : null);
  }
  if (slug === "medal-of-honor-allied-assault") {
    const status = await queryQuake3(room.port, { mohaa: true });
    if (!status) return null;
    return { ...status, bots: openMohaaBotCount(status.players, room.settings?.botFill) };
  }
  if (QUAKE3_GAMES.has(slug)) return queryQuake3(room.port);
  if (slug === "mindustry") return queryMindustry(room.port);
  if (slug === "assaultcube") return queryAssaultCube(room.port);
  if (slug === "cube-2-sauerbraten") return querySauerbraten(room.port);
  if (slug === "srb2") return querySrb2(room.port);
  if (slug === "dr-robotniks-ring-racers") return querySrb2(room.port, true);
  if (slug === "space-station-14") return querySpaceStation14(room.port);
  if (slug === "morrowind") return queryTes3mp(room);
  if (slug === "openttd") return queryOpenTtd(room.port);
  if (slug === "bzflag") return queryBzflag(room.port);
  if (slug === "teeworlds" || slug === "ddnet") {
    const query = slug === "ddnet" ? queryDDNet : queryTeeworlds;
    return room.networkProfile === "public-game-v1" ? query(room.port, { host: room.host || "" }) : query(room.port);
  }
  if (slug === "supertuxkart") return querySuperTuxKart(room.port, room.identityProfile);
  if (slug === "flightgear") return queryFlightGear(room.port);
  if (slug === "freedoom") {
    const edition = String(room.editionSlug || "").toLowerCase();
    if (edition.includes("odamex")) return null; // Requires its own protocol adapter.
    if (edition.includes("chocolate") || edition.includes("crispy")) return queryChocolateDoom(room.port);
    if (edition && edition !== "zandronum") return null;
    return queryZandronum(room.port);
  }
  if (slug === "bombsquad") return queryBombSquad(room.port);
  if (TCP_CLIENT_GAMES.has(slug)) return queryTcpClients(room.port);
  if (slug === "veloren") {
    return queryVeloren(room.port, {
      settingsFile: room.cwd ? path.join(room.cwd, "userdata", "server", "server_config", "settings.ron") : null,
    });
  }
  return null;
}
