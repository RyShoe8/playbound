import fs from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { writeManagedConsole } from "./managedRegistry.js";

export async function queryNativeConsole(room, command, parse) {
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
    if (child?.stdin?.writable) child.stdin.write(command);
    else if (!writeManagedConsole(room, command)) return null;
    for (let i = 0; i < 15; i++) {
      await sleep(100);
      if (file) {
        const buffer = Buffer.alloc(8192);
        const read = await file.read(buffer, 0, buffer.length, offset);
        offset += read.bytesRead;
        capture(buffer.subarray(0, read.bytesRead));
      }
      const count = parse(output);
      if (count) return count;
    }
  } catch { /* A room may stop during a poll. */ }
  finally {
    child?.stdout?.off("data", capture);
    if (file) await file.close();
  }
  return null;
}
