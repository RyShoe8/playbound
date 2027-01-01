// Operation: Harsh Doorstop, stock Argonne, private staging only.
// Do not treat the requested slot count or an empty RCON reply as occupancy.
import { sendSourceRcon } from "../rcon.js";
import { catalogTrialsEnabled } from "../catalogTrials.js";

export function parseArgonneRoom(status, limit) {
  if (typeof status !== "string" || typeof limit !== "string") return null;
  const lines = status.trim().split(/\r?\n/);
  const only = pattern => lines.filter(line => pattern.test(line)).length === 1;
  if (!only(/^Local Address: (0\.0\.0\.0|127\.0\.0\.1):28670$/) ||
      !only(/^Map: Argonne \[Argonne\]$/) ||
      !only(/^Game Mode: Advance and Secure \[BP_HDGame_AdvanceAndSecure_C\]$/)) return null;
  const counts = lines.filter(line => line.includes("Human Players"));
  if (counts.length !== 1) return null;
  const roster = /^(\d+) Human Players, (\d+) Bots, (\d+) Spectators$/.exec(counts[0]);
  const cap = /^0\) HDGameSession \/Michael\/Maps\/Argonne\/GameplayLayers\/Argonne\.Argonne:PersistentLevel\.HDGameSession_\d+\.MaxPlayers = (\d+)$/.exec(limit.trim());
  if (!roster || !cap) return null;
  const [, humans, bots, spectators] = roster.map(Number);
  const maxPlayers = Number(cap[1]);
  // Spectator accounting is not verified. Do not classify those rooms as empty.
  if (spectators !== 0 || ![6,10].includes(maxPlayers) || humans + bots > maxPlayers) return null;
  return { players: humans, bots, maxPlayers };
}

export async function readArgonneRoom(password) {
  if (!catalogTrialsEnabled) throw Error("Private staging required");
  const read = command => sendSourceRcon({port:28672, password, command, requireReply:true, timeoutMs:6000});
  return parseArgonneRoom(await read("status"), await read("getall GameSession MaxPlayers"));
}
