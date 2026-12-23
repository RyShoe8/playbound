import fs from "node:fs";
import { createRequire } from "node:module";
const MANUAL_UPDATES = createRequire(import.meta.url)("./manualInstallationUpdates.json");
import path from "node:path";
import crypto from "node:crypto";
import { fork, execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { INSTALLATION_TARGETS, installationDependencies, verifyInstallation } from "./installationTargets.js";
import { coldMaster, coldLayout, releaseLayout, masterReceipt, rememberEviction, remainingBytes, restoreMaster, restoreMasterFile } from "./coldMasterCache.js";
import { releaseSteamAssets, restoreSteamAssets } from "./steamMasterCache.js";
import { archivedSteamBuild } from "./provisionPrivateMaster.js";
import { linkedVolume } from "./volumeLinks.js";
import { hostingReadiness } from "./hostingReadiness.js";
import { isSameProcess, processIdentity } from "./managedRegistry.js";

const exec = promisify(execFile);
const TERMINAL = new Set(["completed", "failed", "cancelled"]);
const UUID = /^[a-f0-9-]{36}$/;
const RESTORING = "Restoring private installation files before update";

export function createInstallationStore(stateDir) {
  const directory = path.join(stateDir, "installation-updates");
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  function filename(id) {
    if (!UUID.test(id)) throw new Error("Invalid update ID");
    return path.join(directory, `${id}.json`);
  }
  return {
    read(id) { return JSON.parse(fs.readFileSync(filename(id), "utf8")); },
    all() {
      return fs.readdirSync(directory).filter((name) => UUID.test(name.replace(/\.json$/, "")) && name.endsWith(".json"))
        .map((name) => JSON.parse(fs.readFileSync(path.join(directory, name), "utf8")))
        .sort((a, b) => b.createdAt - a.createdAt);
    },
    write(job) {
      const destination = filename(job.id);
      const temp = `${destination}.${process.pid}.tmp`;
      fs.writeFileSync(temp, JSON.stringify({ ...job, updatedAt: Date.now() }), { mode: 0o600 });
      fs.renameSync(temp, destination);
    },
  };
}

const PUBLISHED = "This game runs from its published server files. It is updated by publishing a new package.";

// Root-owned read-only helper sees unmanaged processes too. No argv or secrets are returned.
export async function scanInstallation(key, gamesRoot = "/opt/playbound-host/games") {
  if (!INSTALLATION_TARGETS[key]) throw new Error("Unsupported installation");
  if (fs.realpathSync(gamesRoot) !== "/opt/playbound-host/games") throw new Error("Process scanner is not configured for this installation root");
  try {
    const { stdout } = await exec("/usr/bin/sudo", ["-n", "/usr/local/sbin/playbound-update-scan", key], { timeout: 5000, maxBuffer: 32_768 });
    const data = JSON.parse(stdout);
    if (data.ok !== true || !Number.isInteger(data.count) || data.count < 0) throw new Error();
    return data.count;
  } catch { throw new Error("Cannot verify installation processes; update remains paused"); }
}

// Only the trusted coordinator holds the archive credential. Restore both
// sides before forking the isolated worker; never pass that secret to SteamCMD.
async function prepareMasters(root, job) {
  // Two unpacked copies of these games do not fit on the disk, so make room for
  // the recovery copy by returning the current build's large files to the archive.
  if (job.rollbackId && INSTALLATION_TARGETS[job.key]?.archivedRollback) await releaseSteamAssets(root, job.key);
  else await restoreMaster(root, job.key);
  if (job.rollbackId) {
    if (!UUID.test(job.rollbackId) || !Object.hasOwn(INSTALLATION_TARGETS, job.key))
      throw Error("Invalid rollback identity");
    const rollback = path.join(root, ".pb-rollback-" + job.key + "-" + job.rollbackId);
    await restoreSteamAssets(rollback, restoreMasterFile);
  }
}

export function createInstallationCoordinator({ prepare = prepareMasters, stateDir, gamesRoot, rooms, gameSlugs = () => [], scan = scanInstallation, launch, sameProcess = isSameProcess }) {
  const store = createInstallationStore(stateDir);
  const pending = new Map();
  const cooling = new Set();
  let ticking = false;
  let metadataChecking = false;
  async function withMetadataCheck(check) {
    if (metadataChecking || ticking || store.all().some((job) => !TERMINAL.has(job.status) && job.status !== "waiting")) throw new Error("Installation maintenance is active");
    metadataChecking = true;
    try { return await check(); } finally { metadataChecking = false; }
  }
  const active = (key) => store.all().find((job) => job.key === key && !TERMINAL.has(job.status));
  function blockedReason(slug) {
    return installationDependencies(slug).some((key) => active(key) || cooling.has(key)) ? "Shared installation maintenance is queued or running; new starts are paused" : null;
  }
  function beginStart(slug) {
    const reason = blockedReason(slug);
    if (reason) throw new Error(reason);
    const keys = installationDependencies(slug);
    for (const key of keys) pending.set(key, (pending.get(key) || 0) + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      for (const key of keys) pending.set(key, Math.max(0, (pending.get(key) || 0) - 1));
    };
  }
  async function evict(key) {
    const receipt = masterReceipt(key);
    if (!receipt || receipt.slug !== key) throw Error("No verified server master for this installation");
    if (coldMaster(gamesRoot,key)) return;
    if (active(key) || cooling.has(key) || pending.get(key) || metadataChecking ||
        [...rooms()].some(room => installationDependencies(room.gameSlug).includes(key))) {
      throw Error("Installation is in use");
    }
    cooling.add(key);
    try {
      if (await scan(key,gamesRoot)) throw Error("A process is using this installation");
      const dir=path.join(gamesRoot,key), file=path.join(dir,receipt.relative);
      const verified=verifyInstallation(dir,key);
      if(verified.buildId!==receipt.build || fs.realpathSync(file)!==file) throw Error("Master needs refreshing");
      const before=fs.statSync(file);
      if(!before.isFile() || before.nlink!==1 || before.size!==receipt.bytes)throw Error("Installation differs from archived build");
      const hash=crypto.createHash("sha256");
      for await(const chunk of fs.createReadStream(file))hash.update(chunk);
      const after=fs.lstatSync(file);
      if(after.ino!==before.ino || after.ctimeMs!==before.ctimeMs || hash.digest("hex")!==receipt.sha256)
        throw Error("Installed file differs from verified master");
      rememberEviction(receipt, after);
      fs.unlinkSync(file);
    } finally { cooling.delete(key); }
  }
  async function evictDepot(key, rollbackId, layout=false) {
    if (!Object.hasOwn(INSTALLATION_TARGETS,key) || (rollbackId && !UUID.test(rollbackId))) throw Error("Invalid installation identity");
    if (active(key) || cooling.has(key) || pending.get(key) || metadataChecking ||
        [...rooms()].some(room => installationDependencies(room.gameSlug).includes(key))) throw Error("Installation in use");
    cooling.add(key);
    try {
      if (await scan(key,gamesRoot)) throw Error("A process is using this installation");
      const folder=rollbackId ? ".pb-rollback-"+key+"-"+rollbackId : key;
      if (layout) {
        if (rollbackId || coldLayout(gamesRoot,key))return 0;
        const build=coldMaster(gamesRoot,key)?.build ?? verifyInstallation(path.join(gamesRoot,key),key).buildId;
        return await releaseLayout(gamesRoot,key,build);
      }
      return await releaseSteamAssets(gamesRoot,folder);
    } finally { cooling.delete(key); }
  }
  function queue(key, action, actor) {
    if(cooling.has(key))throw Error("Installation cache maintenance in progress");
    if (!INSTALLATION_TARGETS[key] || !["update", "rollback"].includes(action)) throw new Error("Unsupported installation action");
    if (INSTALLATION_TARGETS[key].blockedReason) throw new Error(INSTALLATION_TARGETS[key].blockedReason);
    if (linkedVolume(gamesRoot, key)) throw new Error(PUBLISHED);
    const existing = active(key);
    if (existing) return existing; // Duplicate requests never dispatch a second worker.
    if (store.all().length >= 500) throw new Error("Update history needs operator archival before adding more jobs");
    // Files waiting in the archive are restored before the worker starts, so they are not missing.
    const archived = coldMaster(gamesRoot, key) || coldLayout(gamesRoot, key);
    const installed = archived ? { buildId: archived.build } : verifyInstallation(path.join(gamesRoot, key), key, { metadataOnly: true });
    let rollbackId;
    if (action === "rollback") {
      rollbackId = store.all().find((job) => job.key === key && job.status === "completed" && job.action === "update" && !job.rollbackConsumed && fs.existsSync(path.join(gamesRoot, `.pb-rollback-${key}-${job.id}`)))?.id;
      if (!rollbackId) throw new Error("No retained installation is available for rollback");
      verifyInstallation(path.join(gamesRoot, `.pb-rollback-${key}-${rollbackId}`), key, { metadataOnly: true });
    }
    const job = { id: crypto.randomUUID(), key, action, actor: String(actor || "admin").slice(0, 160), status: "waiting", createdAt: Date.now(), beforeBuild: installed.buildId, rollbackId };
    store.write(job);
    return job;
  }
  function cancel(id) {
    const job = store.read(id);
    if (job.status !== "waiting") throw new Error("Only a waiting update can be cancelled");
    store.write({ ...job, status: "cancelled" });
  }
  async function tick() {
    if (ticking || metadataChecking) return;
    ticking = true;
    try {
      for (let job of store.all().filter((row) => !TERMINAL.has(row.status))) {
        if (job.status !== "waiting") {
          if (job.status !== "interrupted" && !sameProcess(job.pid, job.identity)) {
            store.write({ ...job, status: "interrupted", message: "Update worker disappeared. New starts stay blocked; an operator must inspect the installation." });
          }
          continue;
        }
        const count = [...rooms()].filter((room) => installationDependencies(room.gameSlug).includes(job.key)).length + (pending.get(job.key) || 0);
        let message;
        if (count) message = `Waiting for ${count} affected server(s) or starts to stop. Existing games are preserved.`;
        else {
          try { if (await scan(job.key, gamesRoot)) message = "Waiting for an affected or unclassified process to stop; no running game will be interrupted"; }
          catch (error) { message = error.message; }
        }
        // Cancellation may have happened while the process scan was running.
        job = store.read(job.id);
        if (job.status !== "waiting") continue;
        if (message) { store.write({ ...job, message }); continue; }
        if (store.all().some((row) => row.id !== job.id && !TERMINAL.has(row.status) && row.status !== "waiting")) {
          store.write({ ...job, message: "Waiting for the other installation update or recovery to finish" });
          continue;
        }
        store.write({ ...job, message: RESTORING });
        try {
          await prepare(gamesRoot, job);
        } catch (error) {
          if (store.read(job.id).status !== "waiting") continue;
          const reason = String(error?.message || "");
          const detail = /^(Private server master signing failed: [0-9]{3}|Insufficient disk to restore this server installation|Private master unavailable|Private master download failed|Private master download was interrupted)$/.test(reason)
            ? reason : "Check archive availability and file integrity";
          store.write({ ...job, status: "failed", message: "Private installation restore failed. " + detail + ". The active build was preserved." });
          continue;
        }
        // Cancellation can race a long restore. Waiting jobs still block starts.
        job = store.read(job.id);
        if (job.status !== "waiting") continue;
        store.write({ ...job, status: "launching", message: "Starting isolated update worker" });
        try {
          if (launch) await launch(job, store);
          else {
            // The worker reports full failure details on stderr, which reaches the agent journal.
            const child = fork(fileURLToPath(new URL("./installationUpdateWorker.js", import.meta.url)), [], {
              detached: true, execArgv: [], stdio: ["ignore", "ignore", "inherit", "ipc"],
              env: { PATH: "/usr/local/bin:/usr/bin:/bin:/usr/games", HOME: process.env.HOME || "/var/lib/playbound-host", LANG: "C.UTF-8" },
            });
            const identity = processIdentity(child.pid);
            if (!identity) { child.kill(); throw new Error("Worker identity unavailable"); }
            store.write({ ...job, status: "launching", pid: child.pid, identity });
            child.on("error", () => {});
            child.send({ id: job.id, stateDir, gamesRoot });
            child.unref();
          }
        } catch {
          store.write({ ...job, status: "failed", message: "Could not launch update worker; installation was not changed" });
        }
      }
    } finally { ticking = false; }
  }
  function snapshot() {
    const jobs = store.all();
    return {
      gameSlugs: [...new Set(gameSlugs())].filter((slug) => typeof slug === "string" && /^[a-z0-9][a-z0-9-]{0,127}$/.test(slug)).sort(),
      targets: Object.entries(INSTALLATION_TARGETS).map(([key, target]) => {
        let installed, blocked = target.blockedReason;
        const archived = coldMaster(gamesRoot,key) || coldLayout(gamesRoot,key);
        // Reading through a link to a published volume could download the whole game.
        const linked = Boolean(linkedVolume(gamesRoot,key));
        if (linked) blocked = PUBLISHED;
        else try { installed = archived ? {buildId:archived.build} : verifyInstallation(path.join(gamesRoot, key), key, { metadataOnly: true }); } catch {
          if (key === "factorio") blocked = "Factorio requires an official-package integrity baseline and a compatible headless runtime before updates. Custom files require operator review.";
          if (["paired-runtime", "coordinated-open-fortress"].includes(target.strategy)) blocked = "This installation needs its reviewed package and a current full-verification record before maintenance. Existing servers remain online.";
        }
        const rollback = jobs.find((job) => job.key === key && job.status === "completed" && job.action === "update" && !job.rollbackConsumed && fs.existsSync(path.join(gamesRoot, `.pb-rollback-${key}-${job.id}`)));
        // Never hide a partial installation behind a good archived copy.
        const archivedBuild = !installed && !blocked && target.appId && !linked && !fs.existsSync(path.join(gamesRoot, key))
          ? archivedSteamBuild(key, target.appId) : undefined;
        return { archivedBuild, hostingReadiness:hostingReadiness(key), updateLimitation: Object.hasOwn(MANUAL_UPDATES,key) ? MANUAL_UPDATES[key] : undefined, key, name: target.name, installed: Boolean(installed || archived || linked), cold: Boolean(archived), buildId: installed?.buildId ?? archived?.build, branch: installed?.branch, rollbackAvailable: Boolean(rollback), blockedReason: blocked };
      }),
      jobs: [...jobs.filter((job) => !TERMINAL.has(job.status)), ...jobs.filter((job) => TERMINAL.has(job.status)).slice(0, 30)]
        .map(({ pid: _pid, identity: _identity, ...job }) => {
          const left = job.status === "waiting" && job.message === RESTORING ? remainingBytes(gamesRoot, job.key) : 0;
          return left ? { ...job, message: `${RESTORING} · ${(left / 1024 ** 3).toFixed(1)} GB left to download` } : job;
        }),
    };
  }
  return { evictDepot, evict, restore: key => restoreMaster(gamesRoot,key), blockedReason, beginStart, queue, cancel, tick, snapshot, withMetadataCheck };
}
