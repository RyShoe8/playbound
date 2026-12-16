import {constants} from "node:fs";
import {open} from "node:fs/promises";
import path from "node:path";
import { isSameProcess } from "./managedRegistry.js";
import { setTimeout as sleep } from "node:timers/promises";
import { readCapturedLogFile } from "./managedLogs.js";
import { isLinuxPortBound } from "./portReadiness.js";

export async function waitForValheim(room, child, timeoutMs) {
  const arg = child.spawnargs?.indexOf("-logFile") ?? -1;
  if (arg < 0) return false;
  const filename = child.spawnargs[arg + 1];
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && child.exitCode === null && !child.signalCode) {
    const { lines } = await readCapturedLogFile(filename, [], false);
    if (lines.some(line => /: Game server connected$/.test(line)) && isLinuxPortBound(room.port, "udp")) return true;
    await sleep(Math.min(500, Math.max(0, deadline - Date.now())));
  }
  return false;
}

const SUMMARY = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2}):\s+Connections (\d{1,3})\s+ZDOS:\d+\s+sent:\d+(?:\.\d+)?\s+recv:\d+(?:\.\d+)?\s*$/;
const CONNECTION_CHANGE = /:\s+(?:Got connection|Got handshake|Got character ZDOID|Closing socket|Socket closed|New connection|Server: New peer|Game server disconnect|Shutting down)/i;

export function valheimLogOccupancy(lines, now = Date.now(), started = 0) {
  for (let i = lines.length - 1; i >= 0; i--) {
    if (CONNECTION_CHANGE.test(lines[i])) return null;
    const m = SUMMARY.exec(lines[i]);
    if (!m) continue;
    const [, month, day, year, hour, minute, second, count] = m.map(Number);
    const stamp = new Date(year, month - 1, day, hour, minute, second).getTime();
    if (stamp < started - 1000 || stamp > now + 1000 || now - stamp > 60000) return null;
    return { players: count, maxPlayers: null, bots: 0 };
  }
  return null;
}

export async function queryValheimLog(room) {
  if (!room.cwd || !isSameProcess(room.pid, room.processIdentity)) return null;
  const id = room.communityServerId || room.partyId;
  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) return null;
  const root = process.env.HOME || "/var/lib/playbound-host";
  const folder = room.customerOwned ? "valheim-servers" : "valheim-servers-rooms";
  const logfile = path.join(root, folder, "pb-" + id.slice(-24), "server.log");
  try {
    const { lines } = await readCapturedLogFile(logfile, [], false);
    return valheimLogOccupancy(lines, Date.now(), Number(room.processStartedAt) || 0);
  } catch { return null; }
}

// Called only by the assigned single-room agent, never exported in inventory.
export async function valheimJoinPassword(room, id, home = process.env.HOME || "/var/lib/playbound-host") {
  if (!/^[a-f0-9]{24}$/.test(id) || room?.communityServerId !== id ||
      room.gameSlug !== "valheim" || room.customerOwned !== true || process.platform !== "linux") return null;
  try {
    const file = await open(path.join(home, "valheim-servers", "pb-" + id, "join-password"),
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const st = await file.stat();
      if (!st.isFile() || st.uid !== process.getuid() || st.nlink !== 1 || st.size !== 32 || st.mode & 0o077) return null;
      const value = await file.readFile("utf8");
      return /^[a-f0-9]{32}$/.test(value) ? value : null;
    } finally { await file.close(); }
  } catch { return null; }
}
