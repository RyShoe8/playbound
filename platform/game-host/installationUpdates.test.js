import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { restoreSteamAssets } from "./steamMasterCache.js";
import { createInstallationCoordinator, createInstallationStore } from "./installationJobs.js";
import { INSTALLATION_TARGETS, verifyInstallation, prepareInstallationLinks, restoreInstallationLinks, installationKey, installationDependencies } from "./installationTargets.js";
import { runInstallationUpdate, runCommand, steamCommandFailure, pruneOlderRollbacks } from "./installationUpdateWorker.js";

test("old completed rollback copies are pruned while the newest recovery point stays", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-rollback-prune-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const oldId = "11111111-1111-4111-8111-111111111111";
  const latestId = "22222222-2222-4222-8222-222222222222";
  const otherId = "33333333-3333-4333-8333-333333333333";
  const oldPath = path.join(root, `.pb-rollback-team-fortress-2-${oldId}`);
  const latestPath = path.join(root, `.pb-rollback-team-fortress-2-${latestId}`);
  const otherPath = path.join(root, `.pb-rollback-core-keeper-${otherId}`);
  for (const dir of [oldPath, latestPath, otherPath]) fs.mkdirSync(dir);
  const jobs = [
    { id: oldId, key: "team-fortress-2", action: "update", status: "completed" },
    { id: latestId, key: "team-fortress-2", action: "update", status: "completed" },
    { id: otherId, key: "core-keeper", action: "update", status: "completed" },
  ];
  pruneOlderRollbacks({ all: () => jobs, write: (job) => Object.assign(jobs.find((entry) => entry.id === job.id), job) }, root, "team-fortress-2", latestId);
  assert.equal(fs.existsSync(oldPath), false);
  assert.equal(fs.existsSync(latestPath), true);
  assert.equal(fs.existsSync(otherPath), true);
  assert.equal(jobs[0].rollbackConsumed, true);
});
import { isAgentGetPath } from "./agentRoutes.js";
import { prepareBarotraumaRuntime } from "./barotraumaRuntime.js";

const key = "team-fortress-2";
test("Steam update errors retain actionable categories without exposing raw command output", () => {
  assert.match(steamCommandFailure("secret=hidden Access Denied"), /authorization was denied/);
  assert.match(steamCommandFailure("No connection https://private.example"), /could not connect/);
  assert.doesNotMatch(steamCommandFailure("secret=hidden unknown failure"), /hidden|secret/);
});
function installation(directory, build = "100") {
  fs.mkdirSync(path.join(directory, "steamapps"), { recursive: true });
  fs.writeFileSync(path.join(directory, "steamapps/appmanifest_232250.acf"), `"appid" "232250"\n"StateFlags" "4"\n"buildid" "${build}"`);
  fs.writeFileSync(path.join(directory, "srcds_linux64"), "fixture executable");
  fs.chmodSync(path.join(directory, "srcds_linux64"), 0o755);
}
function fixture(t, overrides = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-updates-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const gamesRoot = path.join(root, "games");
  const stateDir = path.join(root, "state");
  const current = path.join(gamesRoot, key);
  installation(current);
  const running = [];
  const launches = [];
  const coordinator = createInstallationCoordinator({ gamesRoot, stateDir, rooms: () => running, scan: async () => 0,
    launch: async (job, store) => { launches.push(job); store.write({ ...job, status: "downloading", pid: 123, identity: "fixture" }); },
    sameProcess: () => true, ...overrides,
  });
  return { gamesRoot, stateDir, current, running, launches, coordinator, store: createInstallationStore(stateDir) };
}
function fakeCommands({ failDownload = false } = {}) {
  return async (command, args) => {
    if (command.endsWith("du")) return "1024\tfixture";
    if (command.endsWith("cp")) {
      fs.cpSync(args.at(-2), args.at(-1), { recursive: true, dereference: false, verbatimSymlinks: true });
      return "";
    }
    if (failDownload) throw new Error("Update command failed");
    installation(args[1], "200");
    return "Success! App '232250' fully installed.";
  };
}
const disk = () => ({ free: 100 * 1024 ** 3, reserve: 8 * 1024 ** 3 });

test("Steam updates preserve the installed beta channel and reject a branch switch", async (t) => {
  for (const preserve of [true, false]) {
    const f = fixture(t);
    fs.appendFileSync(path.join(f.current, "steamapps/appmanifest_232250.acf"), '\n"BetaKey" "preview"');
    const job = f.coordinator.queue(key, "update", "fixture-admin"); f.store.write({ ...job, status: "launching" });
    const commands = fakeCommands();
    await runInstallationUpdate({ ...f, id: job.id }, { scan: async () => 0, disk, run: async (command, args, options) => {
      if (command === "/usr/games/steamcmd") {
        assert.deepEqual(args.slice(-3), ["-beta", "preview", "+quit"]);
        installation(args[1], "200");
        if (preserve) fs.appendFileSync(path.join(args[1], "steamapps/appmanifest_232250.acf"), '\n"BetaKey" "preview"');
        return "Success! App '232250' fully installed.";
      }
      return commands(command, args, options);
    } });
    assert.equal(f.store.read(job.id).status, preserve ? "completed" : "failed");
    assert.equal(verifyInstallation(f.current, key).buildId, preserve ? "200" : "100");
  }
});

test("both 0 A.D. recipe aliases hold the same managed installation", () => {
  for (const slug of ["0ad", "0-ad"]) {
    assert.equal(installationKey(slug), "0ad");
    assert.deepEqual(installationDependencies(slug), ["0ad"]);
  }
});

test("update inventory contains recipe slugs only, not runtime data or duplicate aliases", (t) => {
  const f = fixture(t, { gameSlugs: () => ["unturned", "aneurism-iv", "unturned", "../private", { secret: "never returned" }] });
  assert.deepEqual(f.coordinator.snapshot().gameSlugs, ["aneurism-iv", "unturned"]);
  assert.equal(f.coordinator.blockedReason("future-game"), null);
  assert.throws(() => f.coordinator.queue("future-game", "update", "admin"), /Unsupported/);
});

test("Barotrauma worker inventories legacy copies before any depot mutation", async (t) => {
  const f = fixture(t);
  const current = path.join(f.gamesRoot, "barotrauma");
  fs.mkdirSync(path.join(current, "steamapps"), { recursive: true });
  fs.writeFileSync(path.join(current, "steamapps/appmanifest_1026340.acf"), '"appid" "1026340" "StateFlags" "4" "buildid" "100"');
  fs.writeFileSync(path.join(current, "DedicatedServer"), "old binary", { mode: 0o755 });
  const hostHome = path.join(path.dirname(f.gamesRoot), "home");
  const home = path.join(hostHome, "barotrauma-servers/pb-legacy");
  fs.mkdirSync(home, { recursive: true });
  fs.cpSync(current, path.join(home, "runtime"), { recursive: true });
  fs.writeFileSync(path.join(home, "runtime/serversettings.xml"), "private settings");
  const job = f.coordinator.queue("barotrauma", "update", "admin");
  f.store.write({ ...job, status: "launching" });
  await runInstallationUpdate({ ...f, id: job.id }, { hostHome, scan: async () => 0, disk, run: async (command, args) => {
    assert.ok(fs.existsSync(path.join(home, "runtime/.pb-runtime.json")));
    if (command.endsWith("du")) return "1024 fixture";
    if (command.endsWith("cp")) { fs.cpSync(args.at(-2), args.at(-1), { recursive: true }); return ""; }
    fs.writeFileSync(path.join(args[1], "steamapps/appmanifest_1026340.acf"), '"appid" "1026340" "StateFlags" "4" "buildid" "200"');
    fs.writeFileSync(path.join(args[1], "DedicatedServer"), "new binary", { mode: 0o755 });
    return "Success! App '1026340' fully installed.";
  } });
  assert.equal(f.store.read(job.id).status, "completed");
  assert.equal(fs.readFileSync(path.join(home, "runtime/DedicatedServer"), "utf8"), "old binary");
  prepareBarotraumaRuntime(current, home, { disk: () => ({ bavail: 100 * 1024 ** 3, bsize: 1, blocks: 200 * 1024 ** 3 }) });
  assert.equal(fs.readFileSync(path.join(home, "runtime/DedicatedServer"), "utf8"), "new binary");
  assert.equal(fs.readFileSync(path.join(home, "runtime/serversettings.xml"), "utf8"), "private settings");
});

test("queued update gates new starts, preserves occupied rooms and is idempotent", async (t) => {
  const f = fixture(t);
  f.running.push({ gameSlug: key });
  const first = f.coordinator.queue(key, "update", "admin-1");
  assert.equal(f.coordinator.queue(key, "update", "admin-1").id, first.id);
  assert.throws(() => f.coordinator.beginStart("open-fortress"), /paused/);
  assert.equal(f.coordinator.blockedReason("luanti"), null);
  await f.coordinator.tick();
  assert.equal(f.launches.length, 0);
  assert.match(f.store.read(first.id).message, /Waiting for 1/);
  assert.equal(f.running.length, 1);
  f.running.length = 0;
  await Promise.all([f.coordinator.tick(), f.coordinator.tick()]);
  assert.equal(f.launches.length, 1);
});

test("pending starts and unmanaged processes prevent worker dispatch", async (t) => {
  let unmanaged = 1;
  const f = fixture(t, { scan: async () => unmanaged });
  const release = f.coordinator.beginStart(key);
  f.coordinator.queue(key, "update", "admin");
  await f.coordinator.tick();
  assert.equal(f.launches.length, 0);
  release();
  await f.coordinator.tick();
  assert.equal(f.launches.length, 0);
  unmanaged = 0;
  await f.coordinator.tick();
  assert.equal(f.launches.length, 1);
});

test("unknown process state fails closed and waiting cancellation releases gate", async (t) => {
  const f = fixture(t, { scan: async () => { throw new Error("Cannot verify processes"); } });
  const job = f.coordinator.queue(key, "update", "admin");
  await f.coordinator.tick();
  assert.equal(f.launches.length, 0);
  assert.match(f.store.read(job.id).message, /Cannot verify/);
  f.coordinator.cancel(job.id);
  assert.equal(f.coordinator.blockedReason(key), null);
});

test("cancellation during scan never dispatches a stale queued request", async (t) => {
  let scanComplete;
  const f = fixture(t, { scan: () => new Promise((resolve) => { scanComplete = resolve; }) });
  const job = f.coordinator.queue(key, "update", "admin");
  const tick = f.coordinator.tick();
  f.coordinator.cancel(job.id);
  scanComplete(0);
  await tick;
  assert.equal(f.launches.length, 0);
});

test("lost worker after restart blocks starts for operator inspection", async (t) => {
  const f = fixture(t);
  const job = f.coordinator.queue(key, "update", "admin");
  await f.coordinator.tick();
  const recovered = createInstallationCoordinator({ ...f, rooms: () => [], sameProcess: () => false });
  await recovered.tick();
  assert.equal(f.store.read(job.id).status, "interrupted");
  assert.match(recovered.blockedReason(key), /paused/);
  assert.throws(() => recovered.cancel(job.id), /Only a waiting/);
});

test("staged update and rollback preserve old files and customer save links", async (t) => {
  const f = fixture(t);
  const save = path.join(path.dirname(f.gamesRoot), "customer-save");
  fs.mkdirSync(save);
  fs.writeFileSync(path.join(save, "world.txt"), "original save");
  if (process.platform !== "win32") fs.symlinkSync(save, path.join(f.current, "Servers"));
  const job = f.coordinator.queue(key, "update", "admin");
  f.store.write({ ...job, status: "launching" });
  await runInstallationUpdate({ ...f, id: job.id }, { run: fakeCommands(), disk, scan: async () => 0 });
  assert.equal(f.store.read(job.id).status, "completed");
  assert.equal(verifyInstallation(f.current, key).buildId, "200");
  assert.equal(verifyInstallation(path.join(f.gamesRoot, `.pb-rollback-${key}-${job.id}`), key).buildId, "100");
  assert.equal(fs.readFileSync(path.join(save, "world.txt"), "utf8"), "original save");
  if (process.platform !== "win32") assert.equal(fs.readlinkSync(path.join(f.current, "Servers")), save);
  const rollback = f.coordinator.queue(key, "rollback", "admin");
  f.store.write({ ...rollback, status: "launching" });
  await runInstallationUpdate({ ...f, id: rollback.id }, { disk, scan: async () => 0 });
  assert.equal(f.store.read(rollback.id).status, "completed");
  assert.equal(verifyInstallation(f.current, key).buildId, "100");
  assert.equal(f.store.read(job.id).rollbackConsumed, true);
});

test("a previous rollback is retired only when its space is needed for staging", async (t) => {
  const f = fixture(t);
  const first = f.coordinator.queue(key, "update", "admin");
  f.store.write({ ...first, status: "launching" });
  await runInstallationUpdate({ ...f, id: first.id }, { run: fakeCommands(), disk, scan: async () => 0 });
  assert.equal(f.store.read(first.id).status, "completed");
  const oldBackup = path.join(f.gamesRoot, `.pb-rollback-${key}-${first.id}`);
  assert.equal(fs.existsSync(oldBackup), true);

  const second = f.coordinator.queue(key, "update", "admin");
  f.store.write({ ...second, status: "launching" });
  await runInstallationUpdate({ ...f, id: second.id }, {
    run: fakeCommands(), scan: async () => 0,
    disk: () => ({ free: fs.existsSync(oldBackup) ? 400 : 100 * 1024 ** 3, reserve: 1 }),
  });
  assert.equal(f.store.read(second.id).status, "completed");
  assert.equal(fs.existsSync(oldBackup), false);
  assert.equal(f.store.read(first.id).rollbackConsumed, true);
  const newBackup = path.join(f.gamesRoot, `.pb-rollback-${key}-${second.id}`);
  assert.equal(fs.existsSync(newBackup), true);

  const third = f.coordinator.queue(key, "update", "admin");
  f.store.write({ ...third, status: "launching" });
  await runInstallationUpdate({ ...f, id: third.id }, {
    run: fakeCommands(), scan: async () => 0,
    disk: () => ({ free: 0, reserve: 1 }),
  });
  assert.match(f.store.read(third.id).message, /Not enough free disk/);
  assert.equal(fs.existsSync(newBackup), true);
});

test("failed download leaves running installation untouched", async (t) => {
  const f = fixture(t);
  const job = f.coordinator.queue(key, "update", "admin");
  f.store.write({ ...job, status: "launching" });
  await runInstallationUpdate({ ...f, id: job.id }, { run: fakeCommands({ failDownload: true }), disk, scan: async () => 0 });
  assert.equal(f.store.read(job.id).status, "failed");
  assert.equal(verifyInstallation(f.current, key).buildId, "100");
  assert.equal(f.coordinator.blockedReason(key), null);
});

test("disk headroom is checked before copying and late process arrival prevents activation", async (t) => {
  const f = fixture(t);
  const job = f.coordinator.queue(key, "update", "admin");
  f.store.write({ ...job, status: "launching" });
  await runInstallationUpdate({ ...f, id: job.id }, { run: fakeCommands(), disk: () => ({ free: 0, reserve: 1 }), scan: async () => 0 });
  assert.match(f.store.read(job.id).message, /Not enough free disk/);
  assert.equal(verifyInstallation(f.current, key).buildId, "100");
  const next = f.coordinator.queue(key, "update", "admin");
  f.store.write({ ...next, status: "launching" });
  let scans = 0;
  await runInstallationUpdate({ ...f, id: next.id }, { run: fakeCommands(), disk, scan: async () => ++scans > 1 ? 1 : 0 });
  assert.match(f.store.read(next.id).message, /activation was refused/);
  assert.equal(verifyInstallation(f.current, key).buildId, "100");
});

test("incomplete manifests and unsupported targets cannot be queued; update GET is private", (t) => {
  const f = fixture(t);
  assert.throws(() => f.coordinator.queue("../luanti", "update", "admin"), /Unsupported/);
  fs.writeFileSync(path.join(f.current, "steamapps/appmanifest_232250.acf"), '"appid" "232250" "StateFlags" "6" "buildid" "100"');
  assert.throws(() => f.coordinator.queue(key, "update", "admin"), /incomplete/);
  assert.equal(isAgentGetPath("/updates"), true);
});

test("staging redirects absolute internal links and detaches external links during downloads", { skip: process.platform === "win32" }, (t) => {
  const f = fixture(t);
  const stage = path.join(f.gamesRoot, "stage");
  fs.cpSync(f.current, stage, { recursive: true });
  fs.symlinkSync(path.join(f.current, "srcds_linux64"), path.join(stage, "internal"));
  fs.symlinkSync("/var/lib/playbound-host/customer-data", path.join(stage, "external"));
  const links = prepareInstallationLinks(stage, f.current, true);
  assert.equal(fs.realpathSync(path.join(stage, "internal")), path.join(stage, "srcds_linux64"));
  assert.throws(() => fs.lstatSync(path.join(stage, "external")), { code: "ENOENT" });
  restoreInstallationLinks(links);
  assert.equal(fs.readlinkSync(path.join(stage, "external")), "/var/lib/playbound-host/customer-data");
});

test("Linux staging uses real low-priority copy commands without touching production installations", { skip: process.platform === "win32" }, async (t) => {
  const f = fixture(t);
  const job = f.coordinator.queue(key, "update", "fixture-admin");
  f.store.write({ ...job, status: "launching" });
  await runInstallationUpdate({ ...f, id: job.id }, {
    disk, scan: async () => 0,
    run: async (command, args, options) => command.endsWith("steamcmd")
      ? fakeCommands()(command, args) : runCommand(command, args, options),
  });
  assert.equal(f.store.read(job.id).status, "completed");
  assert.equal(verifyInstallation(f.current, key).buildId, "200");
});

test("real detached worker completes IPC startup on Node 20 and records a fail-closed result", { skip: process.platform === "win32" }, async (t) => {
  const f = fixture(t, { launch: undefined });
  const job = f.coordinator.queue(key, "update", "fixture-admin");
  await f.coordinator.tick();
  // A temporary games root cannot pass the production scanner. No Steam
  // command or real installation is reached, but the real worker must run.
  const deadline = Date.now() + 5000;
  while (f.store.read(job.id).status === "launching" && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.equal(f.store.read(job.id).status, "failed");
  assert.equal(verifyInstallation(f.current, key).buildId, "100");
});

for (const [game, target] of Object.entries(INSTALLATION_TARGETS)) {
  if (target.strategy) continue; // Non-Steam fixtures exercise their distinct verification and release paths.
  if (target.blockedReason) {
    test(`${game}: refuses updates when runtime migration is unimplemented`, (t) => {
      const f = fixture(t);
      assert.throws(() => f.coordinator.queue(game, "update", "admin"), /private runtime copies/);
      assert.match(f.coordinator.snapshot().targets.find((row) => row.key === game).blockedReason, /private runtime copies/);
    });
    continue;
  }
  test(`${game}: fixed depot, required files, staged update and rollback`, async (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-depot-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const gamesRoot = path.join(root, "games"), stateDir = path.join(root, "state");
    function installed(directory, build) {
      if (game === "aneurism-iv") {
        const assets = path.join(directory, "aniv_server_Data/StreamingAssets");
        fs.mkdirSync(assets, { recursive: true });
        fs.writeFileSync(path.join(assets, "aneurism-build-manifest.json"), JSON.stringify({
          gameId: game, buildRole: "community-dedicated", schemaVersion: 2, databaseSchemaVersion: 1,
          networkProtocolVersion: 4, directoryContractVersion: 1, releaseChannel: "public",
        }));
      }
      fs.mkdirSync(path.join(directory, "steamapps"), { recursive: true });
      fs.writeFileSync(path.join(directory, "steamapps", `appmanifest_${target.appId}.acf`), `"appid" "${target.appId}" "StateFlags" "4" "buildid" "${build}"`);
      for (const file of [...target.binaries, ...(target.files || [])]) {
        const filename = path.join(directory, file);
        fs.mkdirSync(path.dirname(filename), { recursive: true });
        fs.writeFileSync(filename, "fixture", { mode: target.binaries.includes(file) ? 0o755 : 0o644 });
      }
    }
    const current = path.join(gamesRoot, game);
    installed(current, "100");
    fs.writeFileSync(path.join(root, game + ".json"), JSON.stringify({ directory: game, builds: [[`appmanifest_${target.appId}.acf`, "100"]], files: [] }));
    const store = createInstallationStore(stateDir);
    const coordinator = createInstallationCoordinator({ gamesRoot, stateDir, rooms: () => [], scan: async () => 0 });
    const update = coordinator.queue(game, "update", "fixture-admin");
    store.write({ ...update, status: "launching" });
    await runInstallationUpdate({ id: update.id, gamesRoot, stateDir }, { hostHome: root, receiptDir: root, disk, scan: async () => 0, run: async (command, args) => {
      if (command.endsWith("du")) return "1024 fixture";
      if (command.endsWith("cp")) { fs.cpSync(args.at(-2), args.at(-1), { recursive: true }); return ""; }
      assert.equal(command, "/usr/games/steamcmd");
      assert.deepEqual(args.slice(-3), ["+app_update", String(target.appId), "+quit"]);
      assert.equal(args[3], "anonymous");
      installed(args[1], "200");
      return game === "aneurism-iv" ? `Success! App '${target.appId}' already up to date.` : `Success! App '${target.appId}' fully installed.`;
    } });
    assert.equal(store.read(update.id).status, "completed");
    assert.equal(verifyInstallation(current, game).buildId, "200");
    const rollback = coordinator.queue(game, "rollback", "fixture-admin");
    store.write({ ...rollback, status: "launching" });
    await runInstallationUpdate({ id: rollback.id, gamesRoot, stateDir }, { hostHome: root, scan: async () => 0 });
    assert.equal(store.read(rollback.id).status, "completed", store.read(rollback.id).message);
    assert.equal(verifyInstallation(current, game).buildId, "100");
  });
}

test("pre-activation failures name a system error code but never its path", async () => {
  const { failureCode } = await import("./installationUpdateWorker.js");
  assert.equal(failureCode(Object.assign(new Error("ENOENT: no such file, open '/srv/games/x'"), { code: "ENOENT" })), " (ENOENT)");
  assert.equal(failureCode(new Error("plain")), "");
  assert.equal(failureCode({ code: "/srv/private path" }), "");
});

// Counter-Strike 2 does not fit on the disk twice, so its recovery copy leaves
// the large files in the archive.
function archivedFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-archived-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const gamesRoot = path.join(root, "games"), stateDir = path.join(root, "state"), game = "counter-strike-2";
  const current = path.join(gamesRoot, game);
  const put = (rel, text, mode = 0o644) => {
    fs.mkdirSync(path.dirname(path.join(current, rel)), { recursive: true });
    fs.writeFileSync(path.join(current, rel), text, { mode });
  };
  const manifest = (dir, build) => fs.writeFileSync(path.join(dir, "steamapps/appmanifest_730.acf"), `"appid" "730"\n"StateFlags" "4"\n"buildid" "${build}"`);
  put("game/bin/linuxsteamrt64/cs2", "engine 100", 0o755);
  put("game/csgo/cfg/server.cfg", "ours");
  put("game/csgo/a.vpk", "pack a, build 100");
  put("game/csgo/b.vpk", "pack b, build 100");
  fs.mkdirSync(path.join(current, "steamapps"));
  manifest(current, "100");
  const contents = {};
  const files = ["game/csgo/a.vpk", "game/csgo/b.vpk"].map(rel => {
    const bytes = fs.readFileSync(path.join(current, rel)), sha256 = createHash("sha256").update(bytes).digest("hex");
    contents[rel] = bytes;
    return { path: rel, sha256, bytes: bytes.length, key: `artifacts/server-masters/v1/steam/${sha256.slice(0, 2)}/${sha256}` };
  });
  const receipt = (build) => fs.writeFileSync(path.join(root, game + ".json"), JSON.stringify({ directory: game, builds: [["appmanifest_730.acf", build]], files }));
  receipt("100");
  const store = createInstallationStore(stateDir);
  const coordinator = createInstallationCoordinator({ gamesRoot, stateDir, rooms: () => [], scan: async () => 0 });
  const update = async (steam, extra = {}) => {
    const job = coordinator.queue(game, "update", "admin");
    store.write({ ...job, status: "launching" });
    await runInstallationUpdate({ id: job.id, gamesRoot, stateDir }, { hostHome: root, receiptDir: root, disk, scan: async () => 0,
      run: async (command, args) => {
        if (command.endsWith("du")) return "1024 fixture";
        assert.equal(command, "/usr/games/steamcmd"); // No second full copy.
        return steam(args[1]);
      }, ...extra });
    return store.read(job.id);
  };
  const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), "utf8");
  return { gamesRoot, stateDir, root, game, current, contents, store, coordinator, update, read, manifest, receipt,
    leftovers: () => fs.readdirSync(gamesRoot).filter(name => name.startsWith(".pb-")) };
}
const steamUpdate = f => stage => {
  assert.equal(fs.existsSync(f.current), false);
  fs.writeFileSync(path.join(stage, "game/csgo/a.vpk"), "pack a, build 200");
  f.manifest(stage, "200");
  return "Success! App '730' fully installed.";
};

test("an archived-rollback game updates without a second full copy and rolls back from the archive", async t => {
  const f = archivedFixture(t);
  const done = await f.update(steamUpdate(f));
  assert.equal(done.status, "completed", done.message);
  assert.equal(verifyInstallation(f.current, f.game).buildId, "200");
  assert.equal(f.read(f.current, "game/csgo/a.vpk"), "pack a, build 200");
  const backup = path.join(f.gamesRoot, `.pb-rollback-${f.game}-${done.id}`);
  assert.equal(f.read(backup, "game/csgo/cfg/server.cfg"), "ours");
  assert.equal(fs.existsSync(path.join(backup, "game/csgo/a.vpk")), false);
  const fetched = [];
  await restoreSteamAssets(backup, async (file, row) => { fetched.push(row.path); fs.writeFileSync(file, f.contents[row.path]); });
  assert.deepEqual(fetched, Object.keys(f.contents));
  const rollback = f.coordinator.queue(f.game, "rollback", "admin");
  f.store.write({ ...rollback, status: "launching" });
  await runInstallationUpdate({ id: rollback.id, gamesRoot: f.gamesRoot, stateDir: f.stateDir }, { hostHome: f.root, scan: async () => 0 });
  assert.equal(f.store.read(rollback.id).status, "completed", f.store.read(rollback.id).message);
  assert.equal(verifyInstallation(f.current, f.game).buildId, "100");
  assert.equal(f.read(f.current, "game/csgo/a.vpk"), "pack a, build 100");
});

test("a failed in-place download restores the previous build and refetches only changed files", async t => {
  const f = archivedFixture(t);
  const failed = await f.update(stage => {
    steamUpdate(f)(stage);
    fs.writeFileSync(path.join(stage, "game/bin/linuxsteamrt64/cs2"), "half");
    throw new Error("Update stopped to preserve free disk space");
  });
  assert.equal(failed.status, "failed");
  assert.match(failed.message, /preserve free disk/);
  assert.equal(verifyInstallation(f.current, f.game).buildId, "100");
  assert.equal(f.read(f.current, "game/bin/linuxsteamrt64/cs2"), "engine 100");
  assert.equal(f.read(f.current, "game/csgo/b.vpk"), "pack b, build 100");
  assert.deepEqual(f.leftovers(), []);
  assert.equal(f.coordinator.blockedReason(f.game), null);
  const fetched = [];
  await restoreSteamAssets(f.current, async (file, row) => { fetched.push(row.path); fs.writeFileSync(file, f.contents[row.path]); });
  assert.deepEqual(fetched, ["game/csgo/a.vpk"]);
});

test("an archived-rollback game is not touched without a current archive record, space or an idle host", async t => {
  const f = archivedFixture(t);
  const never = () => assert.fail("SteamCMD must not run");
  let scans = 0;
  assert.match((await f.update(never, { scan: async () => ++scans > 1 ? 1 : 0 })).message, /no files were changed/);
  assert.match((await f.update(never, { disk: () => ({ free: 0, reserve: 1 }) })).message, /Not enough free disk/);
  f.receipt("99");
  assert.match((await f.update(never)).message, /for another build/);
  fs.rmSync(path.join(f.root, f.game + ".json"));
  assert.match((await f.update(never)).message, /not recorded/);
  assert.equal(f.read(f.current, "game/csgo/a.vpk"), "pack a, build 100");
  assert.deepEqual(f.leftovers(), []);
});

test("an update is queued before its archived files come back and shows how much is left", async (t) => {
  let finish;
  const f = fixture(t, { prepare: () => new Promise((resolve) => { finish = resolve; }) });
  const dir = path.join(f.gamesRoot, key);
  const files = [{ path: "tf/pak01_000.vpk", bytes: 3 * 1024 ** 3 }];
  fs.mkdirSync(path.join(dir, "tf"));
  fs.writeFileSync(path.join(dir, ".pb-rogly-depot.json"), JSON.stringify({ builds: [["appmanifest_232250.acf", "100"]], files }));
  const job = f.coordinator.queue(key, "update", "admin");
  assert.equal(job.status, "waiting");
  assert.throws(() => f.coordinator.beginStart(key), /maintenance is queued/);
  const running = f.coordinator.tick();
  while (!finish) await new Promise((resolve) => setImmediate(resolve));
  assert.match(f.coordinator.snapshot().jobs[0].message, /3\.0 GB left to download$/);
  assert.doesNotMatch(f.store.read(job.id).message, /left/);
  finish();
  await running;
  assert.equal(f.store.read(job.id).status, "downloading");
});
