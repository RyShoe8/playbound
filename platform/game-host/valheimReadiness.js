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
