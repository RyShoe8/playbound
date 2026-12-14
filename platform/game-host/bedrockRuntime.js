import { writeManagedConsole } from "./managedRegistry.js";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

export function prepareBedrock(master, dir, port, name, slots) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const entry of ["behavior_packs", "resource_packs", "data", "definitions", "profanity_filter.wlist"]) {
    const src = path.join(master, entry);
    const dst = path.join(dir, entry);
    fs.accessSync(src, fs.constants.R_OK);
    const existing = fs.lstatSync(dst, { throwIfNoEntry: false });
    if (!existing) fs.symlinkSync(src, dst);
    else if (!existing.isSymbolicLink() || fs.readlinkSync(dst) !== src) throw new Error("Unexpected Bedrock room asset");
  }
  for (const entry of ["allowlist.json", "permissions.json", "packetlimitconfig.json", "config"]) {
    const dst = path.join(dir, entry);
    if (!fs.existsSync(dst)) fs.cpSync(path.join(master, entry), dst, { recursive: true });
  }
  const safeName = String(name).replace(/[\r\n\x00-\x1f]/g, " ").trim().slice(0, 64);
  fs.writeFileSync(path.join(dir, "server.properties"), [
    "server-name=" + safeName, "level-name=PlayBound", "server-port=" + port, "server-udp-ports=" + port,
    "enable-lan-visibility=false", "online-mode=true", "allow-list=true", "max-players=" + slots, "",
  ].join("\n"), { mode: 0o600 });
}

export function parseBedrockList(text) {
  const match = /^\[[^\]\r\n]+ INFO\] There are (\d+)\/(\d+) players online[.:]?\s*$/m.exec(text);
  if (!match) return null;
  const players = Number(match[1]), maxPlayers = Number(match[2]);
  return maxPlayers > 0 && players <= maxPlayers ? { players, maxPlayers, bots: 0 } : null;
}

export async function bedrockConsoleCount(room) {
  const child = room.child;
  if (child && (child.exitCode !== null || child.signalCode)) return null;
  if (!child?.stdin?.writable && !room.consoleIdentity) return null;
  let output = "";
  let file;
  let offset = 0;
  const capture = chunk => { output = (output + chunk.toString()).slice(-8192); };
  try {
    if (child?.stdout) child.stdout.on("data", capture);
    else {
      if (!/^[a-f0-9]{24}$/i.test(room.communityServerId || "")) return null;
      const logs = process.env.GAME_HOST_MANAGED_LOG_DIR || "/var/lib/playbound-host/managed-logs";
      file = await fs.promises.open(path.join(logs, room.communityServerId + ".log"), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
      const stat = await file.stat();
      if (!stat.isFile() || stat.nlink !== 1) return null;
      offset = stat.size;
    }
    if (child?.stdin?.writable) child.stdin.write("list\n");
    else if (!writeManagedConsole(room, "list\n")) return null;
    for (let i = 0; i < 15; i++) {
      await sleep(100);
      if (file) {
        const buffer = Buffer.alloc(8192);
        const read = await file.read(buffer, 0, buffer.length, offset);
        offset += read.bytesRead;
        capture(buffer.subarray(0, read.bytesRead));
      }
      const count = parseBedrockList(output);
      if (count) return count;
    }
  } catch { /* A room may stop during a poll. */ }
  finally {
    child?.stdout?.off("data", capture);
    if (file) await file.close();
  }
  return null;
}
