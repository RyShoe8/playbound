import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { queryA2sOccupancy } from "./a2sQuery.js";

export function queryEnshrouded(port) {
  return queryA2sOccupancy(port, { appId: 1203620, zeroAppFolder: "Enshrouded" });
}

// Steam can answer while the world is still loading. Require evidence from
// this process's own game log before making the room joinable.
export async function worldRunning(room) {
  if (!room.cwd || !Number.isFinite(room.processStartedAt)) return false;
  let log;
  try {
    log = await fs.promises.open(path.join(room.cwd, "logs", "enshrouded_server.log"),
      fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    const stat = await log.stat();
    if (!stat.isFile() || stat.mtimeMs < room.processStartedAt) return false;
    const buf = Buffer.alloc(Math.min(stat.size, 131072));
    const { bytesRead } = await log.read(buf, 0, buf.length, stat.size - buf.length);
    return /\[game_server\] Switching state from LoadEcsScene to Run\b/.test(buf.toString("utf8", 0, bytesRead));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return false;
  } finally { await log?.close(); }
}

export async function waitForEnshrouded(room, child, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (child.exitCode === null && !child.signalCode && Date.now() < deadline) {
    const status = await worldRunning(room) && await queryEnshrouded(room.port);
    if (status?.maxPlayers > 0 && status.maxPlayers <= 16) return true;
    await sleep(1000);
  }
  return false;
}

// The Windows server writes configuration alongside its executable. Share only
// immutable depot data. Never link saves, credentials or a Wine prefix.
export function prepareEnshrouded(master, dir, port, name, slots) {
  if (!Number.isInteger(slots) || slots < 1) throw Error("Invalid Enshrouded player limit");
  for (const part of [".wine", "logs", "savegame"]) {
    const info = fs.lstatSync(path.join(dir, part), { throwIfNoEntry: false });
    if (info && !info.isDirectory()) throw Error("Unsafe Enshrouded runtime directory");
  }
  const entries = fs.readdirSync(master, { withFileTypes: true });
  const files = entries.filter(e => e.isFile() && /^(?:enshrouded_server(?:\.exe|\.kfc(?:_resources)?|_\d{3}\.dat)|steam_appid\.txt|[a-z0-9_]+\.dll)$/i.test(e.name));
  for (const required of ["enshrouded_server.exe", "enshrouded_server.kfc", "enshrouded_server_000.dat", "steam_api64.dll"]) {
    if (!files.some(f => f.name === required)) throw Error("Incomplete Enshrouded staging depot");
  }
  for (const { name: file } of files) {
    const src = path.join(master, file), dst = path.join(dir, file);
    if (file.endsWith(".exe")) {
      const tmp = dst + "." + randomBytes(8).toString("hex");
      fs.copyFileSync(src, tmp, fs.constants.COPYFILE_EXCL);
      fs.renameSync(tmp, dst);
    } else {
      const existing = fs.lstatSync(dst, { throwIfNoEntry: false });
      if (!existing) fs.symlinkSync(src, dst);
      else if (!existing.isSymbolicLink() || fs.readlinkSync(dst) !== src) throw Error("Unexpected Enshrouded runtime file");
    }
  }
  const config = path.join(dir, "enshrouded_server.json");
  const info = fs.lstatSync(config, { throwIfNoEntry: false });
  if (info && (!info.isFile() || info.nlink !== 1 || info.size > 262144)) throw Error("Unsafe Enshrouded configuration");
  const previous = info ? JSON.parse(fs.readFileSync(config, "utf8")) : {};
  const tmp = config + "." + randomBytes(8).toString("hex");
  fs.writeFileSync(tmp, JSON.stringify({ ...previous, name, queryPort: port, slotCount: Math.min(16, Math.max(1, slots)),
    ip: "0.0.0.0", saveDirectory: "./savegame", logDirectory: "./logs" }, null, 2), { flag: "wx", mode: 0o600 });
  fs.renameSync(tmp, config);
}
