/** Persistent managed-runtime manifest. No party room is stored here. */
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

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

const managedConsoleCommands = new Map([
  ["minecraft-java", ["stop\n"]],
  ["minecraft-bedrock", ["list\n", "stop\n"]],
  ["project-zomboid", ["players\n", "quit\n"]],
]);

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

/**
 * Processes started in one Wine folder. Wine's helpers leave the room's process
 * group and outlive both the game and wineserver, so a group stop misses them.
 */
export function winePrefixMembers(prefix) {
  const members = [];
  if (!prefix || !path.isAbsolute(prefix)) return members;
  let names = [];
  try { names = fs.readdirSync("/proc"); } catch { /* non-Linux test environment */ }
  for (const name of names) {
    if (!/^\d+$/.test(name) || Number(name) === process.pid) continue;
    const identity = processIdentity(Number(name));
    if (!identity) continue;
    try {
      // Only this user's processes are readable. Rentals run as other users.
      if (fs.readFileSync(`/proc/${name}/environ`, "utf8").split("\0").includes("WINEPREFIX=" + prefix)) {
        members.push({ pid: Number(name), identity });
      }
    } catch { /* process exited, or another user's */ }
  }
  return members;
}

export function endProcesses(members) {
  for (const { pid, identity } of members) {
    if (!isSameProcess(pid, identity)) continue;
    try { process.kill(pid, "SIGKILL"); } catch { /* already dead */ }
  }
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
