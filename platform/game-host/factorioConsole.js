import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { withLogLock } from "./managedLogs.js";

const relay = "/usr/local/libexec/playbound-customer-rimworld-console";

export async function factorioOccupancy(room, logDir, send = sendFactorioCommand) {
  try {
    const match = /^Online players: (\d+)$/.exec(await send(room, "/players online", logDir));
    const players = match ? Number(match[1]) : NaN;
    return Number.isSafeInteger(players) ? { players, bots: 0 } : null;
  } catch {
    // An unavailable console is never evidence that a room is empty.
    return null;
  }
}

export async function sendFactorioCommand(room, command, logDir, spawnFile = execFile) {
  const players = command === "/players online";
  if (!players && command !== "/server-save") throw new Error("Unsupported Factorio console command");
  if (room.gameSlug !== "factorio" || room.identityProfile !== "factorio-unix-v1" ||
      !/^[a-f0-9]{24}$/.test(room.communityServerId) || !Number.isInteger(room.pid) || room.pid <= 1 ||
      !/^[a-f0-9-]{36}:[0-9]+$/.test(room.processIdentity)) throw new Error("Invalid Factorio customer runtime");
  const filename = path.join(logDir, room.communityServerId + ".log");
  return withLogLock(filename, async () => {
    const file = await fs.open(filename, "r");
    try {
      let offset = (await file.stat()).size;
      await new Promise((resolve, reject) => {
        const args = ["-n", relay, players ? "factorio-players" : "factorio-save", room.communityServerId, String(room.pid), room.processIdentity];
        const proc = spawnFile("/usr/bin/sudo", args, { timeout: 6000, maxBuffer: 4096 }, (err, output) => {
          if (err || output.trim() !== '{"ok":true}') reject(new Error("The private Factorio console could not receive the command"));
          else resolve();
        });
        proc.stdin.end();
      });
      let tail = "";
      const buffer = Buffer.alloc(32768);
      const deadline = Date.now() + (players ? 5000 : 30000);
      while (Date.now() < deadline) {
        const { bytesRead } = await file.read(buffer, 0, buffer.length, offset);
        offset += bytesRead;
        tail += buffer.toString("utf8", 0, bytesRead);
        if (players) {
          const count = /^Online players \((\d+)\):\s*$/m.exec(tail);
          if (count) return "Online players: " + count[1];
        } else if (/Info AppManagerStates\.cpp:\d+: Saving finished(?:\r?\n|$)/.test(tail)) return "Factory saved.";
        tail = tail.slice(-512);
        if (bytesRead < buffer.length) await new Promise(resolve => setTimeout(resolve, 150));
      }
      throw new Error("The command was sent. Check the server log before retrying because the engine response timed out.");
    } finally { await file.close(); }
  });
}
