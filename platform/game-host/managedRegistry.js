/** Persistent managed-runtime manifest. No party room is stored here. */
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { managedTrialEnabled } from "./catalogTrials.js";

const DEFAULT_STATE_DIR = "/var/lib/playbound-host/state";

export function processIdentity(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return null;
  try {
    const bootId = fs.readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim();
    const stat = fs.readFileSync(`/proc/${pid}/stat`, "utf8");
    const close = stat.lastIndexOf(")");
    const fields = stat.slice(close + 2).trim().split(/\s+/);
    const startedTick = fields[19]; // Linux proc field 22; remainder begins at field 3.
    if (!bootId || !startedTick) return null;
    return `${bootId}:${startedTick}`;
  } catch {
    return null;
  }
}

export function isSameProcess(pid, identity) {
  return Boolean(identity && processIdentity(pid) === identity);
}

// The game holds a blocking FIFO as stdin. Unlink it before spawning so
// only the running process retains it when the agent exits.
export function createManagedConsoleInput() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-console-"));
  const file = path.join(dir, "stdin");
  try {
    execFileSync("/usr/bin/mkfifo", ["-m", "600", file]);
    return fs.openSync(file, fs.constants.O_RDWR | fs.constants.O_NOFOLLOW);
  } finally {
    fs.rmSync(file, { force: true });
    fs.rmdirSync(dir);
  }
}

export function consoleIdentity(fd) {
  const stat = fs.fstatSync(fd, { bigint: true });
  return stat.isFIFO() ? stat.dev + ":" + stat.ino : null;
}

// GetClientTable includes the dedicated process, even on an empty shard.
export const DST_PLAYERS = 'print("PB_DST_COUNT",TheNet:GetPlayerCount(),TheNet:GetServerMaxPlayers())\n';
export const DST_SHUTDOWN = "c_shutdown(true)\n";

const managedConsoleCommands = new Map([
  ["dont-starve-together", [DST_PLAYERS, DST_SHUTDOWN]],
  ["enshrouded", ["stop\n"]],
  ["minecraft-java", ["stop\n"]],
  ["minecraft-bedrock", ["list\n", "stop\n"]],
  ["project-zomboid", ["players\n", "quit\n"]],
]);
for (const slug of ["sven-co-op", "neverwinter-nights-enhanced-edition"]) {
  if (managedTrialEnabled(slug)) managedConsoleCommands.set(slug, ["status\n", "quit\n"]);
}

export function hasManagedConsole(gameSlug) {
  return managedConsoleCommands.has(gameSlug);
}

export function writeManagedConsole(room, command) {
  if (!room.consoleIdentity || !managedConsoleCommands.get(room.gameSlug)?.includes(command) || !isSameProcess(room.pid, room.processIdentity)) return false;
  let fd;
  try {
    fd = fs.openSync(`/proc/${room.pid}/fd/0`, fs.constants.O_WRONLY | fs.constants.O_NONBLOCK);
    return consoleIdentity(fd) === room.consoleIdentity && fs.writeSync(fd, command) === Buffer.byteLength(command);
  } catch { return false; }
  finally { if (fd !== undefined) fs.closeSync(fd); }
}

export function missingManagedRuntimeReason(savedIdentity, currentIdentity) {
  const boot = (identity) => typeof identity === "string" && /^[0-9a-f-]{36}:[0-9]+$/.test(identity)
    ? identity.slice(0, 36) : null;
  const savedBoot = boot(savedIdentity);
  const currentBoot = boot(currentIdentity);
  return savedBoot && currentBoot && savedBoot !== currentBoot
    ? "Managed runtime is unavailable after the VPS reboot"
    : "Managed runtime was no longer running when the game-host agent restarted";
}

/** A recovered managed room has no ChildProcess exit event to clear it. */
export function recoveredManagedRoomExited(room, sameProcess = isSameProcess) {
  return Boolean(room.communityServerId && !room.child && !sameProcess(room.pid, room.processIdentity));
}

export function processGroupMembers(leaderPid, { includeDescendants = false } = {}) {
  const children = new Map();
  const members = [];
  try {
    for (const name of fs.readdirSync('/proc')) {
      if (!/^\d+$/.test(name)) continue;
      const pid = Number(name);
      try {
        const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
        const fields = stat.slice(stat.lastIndexOf(')') + 2).trim().split(/\s+/);
        const ownsGroup = Number(fields[2]) === leaderPid;
        if (!ownsGroup && !includeDescendants) continue;
        const identity = processIdentity(pid);
        if (!identity || identity.split(":")[1] !== fields[19]) continue;
        const member = { pid, identity, inGroup: ownsGroup };
        if (ownsGroup) members.push(member);
        if (includeDescendants) {
          const parent = Number(fields[1]);
          if (!children.has(parent)) children.set(parent, []);
          children.get(parent).push(member);
        }
      } catch { /* process exited */ }
    }
  } catch { /* non-Linux test environment */ }
  if (includeDescendants) {
    const pending = [leaderPid];
    const seen = new Set(pending);
    while (pending.length) {
      for (const child of children.get(pending.pop()) || []) {
        if (seen.has(child.pid)) continue;
        seen.add(child.pid);
        pending.push(child.pid);
        if (!child.inGroup) members.push(child);
      }
    }
  }
  return members;
}

export function rehydrateManagedRoom(saved) {
  return {
    ...saved, processIdentity: saved.identity, partyId: null, child: null,
    lastActivityAt: Date.now(), restarts: 0,
  };
}

function createRoomRegistry(fileName, valid, stateDir = process.env.GAME_HOST_STATE_DIR || DEFAULT_STATE_DIR) {
  const file = path.join(stateDir, fileName);
  function read() {
    try {
      const data = JSON.parse(fs.readFileSync(file, "utf8"));
      return Array.isArray(data) ? data.filter(valid) : [];
    } catch (error) {
      if (error?.code === "ENOENT") return [];
      throw error; // A corrupt manifest must not be mistaken for an empty fleet.
    }
  }
  function write(rooms) {
    fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    const temp = `${file}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(temp, JSON.stringify(rooms), { mode: 0o600 });
      fs.renameSync(temp, file);
    } finally {
      try { fs.unlinkSync(temp); } catch (error) { if (error?.code !== "ENOENT") throw error; }
    }
  }
  return { read, write };
}

export function createManagedRegistry(stateDir) {
  return createRoomRegistry("managed-rooms.json", (r) => r && typeof r.communityServerId === "string", stateDir);
}

export function createPartyRegistry(stateDir) {
  return createRoomRegistry("party-rooms.json", (r) => r && typeof r.partyId === "string", stateDir);
}

/** Keep stop/failure evidence across agent restarts, without runtime credentials. */
export function createManagedJobs(stateDir) {
  const registry = createRoomRegistry("managed-jobs.json", (r) => r && typeof r.communityServerId === "string", stateDir);
  const jobs = new Map(registry.read().map(({ communityServerId, ...job }) => [communityServerId,
    job.status === "pending" ? { ...job, status: "failed", error: "Provisioning interrupted by agent restart", at: Date.now() } : job]));
  jobs.set = function (id, job) {
    const identityProfile = this.get(id)?.identityProfile;
    if (identityProfile) {
      if (job.identityProfile !== undefined && job.identityProfile !== identityProfile) throw new Error("Customer identity profile cannot be downgraded");
      job = { ...job, identityProfile };
    }
    Map.prototype.set.call(this, id, job);
    registry.write([...this].map(([communityServerId, value]) => ({
      communityServerId, status: value.status, error: value.error, at: value.at,
      gameSlug: value.gameSlug, startedAt: value.startedAt,
      identityProfile: value.identityProfile,
    })));
    return this;
  };
  return jobs;
}
