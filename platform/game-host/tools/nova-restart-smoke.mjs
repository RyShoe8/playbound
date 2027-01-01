// Two boots of a single disposable world. Never use a customer Servers directory.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { catalogTrialsEnabled } from "../catalogTrials.js";
import { resolveRecipe } from "../recipes.js";
import { queryRoomOccupancy } from "../playerQueries.js";
import { isLinuxPortBound } from "../portReadiness.js";

assert.ok(catalogTrialsEnabled);
const gameSlug = "nova-life-amboise";
const { recipe, binary } = resolveRecipe(gameSlug);
const port = recipe.portStart;
assert.equal(recipe.privateTrial, true);
const root = path.join(recipe.cwd(), "Servers");
assert.match(root, /^\/opt\/playbound-host\/staging\/[\w-]+\/games\/nova-life-amboise\/Servers$/);
assert.equal(fs.realpathSync(root), root);
assert.ok(fs.readFileSync("/proc/self/mountinfo", "utf8").split("\n").some(line =>
  line.split(" ")[4] === root && line.includes(" - tmpfs ")), "Mask Servers with a private tmpfs");
assert.deepEqual(fs.readdirSync(root), []);
const ctx = { gameSlug, port, testSpawn:true, settings:{ maxPlayers:6 } };
const peakFile = path.join("/sys/fs/cgroup", fs.readFileSync("/proc/self/cgroup","utf8").trim().split("::")[1], "memory.peak");

// Record a unique marker only in this test's freshly generated SQLite file.
// The game must have opened that same file and left it intact after shutdown.
function verifyDatabase(file, stage, marker) {
  assert.equal(fs.realpathSync(file), file);
  assert.ok(fs.lstatSync(file).isFile());
  execFileSync("/usr/bin/python3", ["-I", "-c", `
import sqlite3, sys
file, stage, marker = sys.argv[1:]
db = sqlite3.connect("file:" + file + "?mode=rw", uri=True)
with db:
    if db.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
        raise RuntimeError("Unhealthy trial database")
    if stage == "write":
        if not db.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall():
            raise RuntimeError("Empty trial database")
        db.execute("CREATE TABLE pb_trial_marker (value TEXT NOT NULL)")
        db.execute("INSERT INTO pb_trial_marker VALUES (?)", (marker,))
    elif db.execute("SELECT value FROM pb_trial_marker").fetchall() != [(marker,)]:
        raise RuntimeError("Lost marker on restart")
db.close()
`, file, stage, marker]);
}

async function cycle(database) {
  const started = Date.now();
  const child = spawn(binary, recipe.args(port, ctx), {
    cwd:recipe.cwd(), env:{ PATH:"/usr/bin:/bin", ...recipe.spawnEnv(port, ctx) }, stdio:"ignore",
  });
  await once(child, "spawn");
  ctx.child = child;
  try {
    assert.ok(await recipe.waitReady(ctx, child, 110000, queryRoomOccupancy));
    await wait(3200);
    const count = await queryRoomOccupancy(ctx);
    assert.equal(count?.players, 0);
    assert.equal(count?.maxPlayers, 6);
    const fds = "/proc/" + child.pid + "/fd";
    assert.ok(fs.readdirSync(fds).some(fd => {
      try { return fs.readlinkSync(path.join(fds, fd)) === database; }
      catch { return false; }
    }), "The running world did not open its own life.db");
    console.log({ count, startupMs: Date.now() - started, peakBytes:Number(fs.readFileSync(peakFile, "utf8")) });
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exit = once(child, "exit");
      child.kill("SIGTERM");
      const deadline = setTimeout(() => child.kill("SIGKILL"), 15000);
      try { await exit; } finally { clearTimeout(deadline); }
    }
  }
  assert.ok(child.exitCode === 0 || child.signalCode === "SIGTERM");
  for (let p = port; p < port + recipe.portSpan; p++) assert.equal(isLinuxPortBound(p, "both"), false);
}

try {
  await recipe.prepareSpawn(port, ctx);
  const home = path.dirname(ctx.novaReadout);
  const database = path.join(home, "life.db");
  const marker = path.basename(home);
  await cycle(database);
  verifyDatabase(database, "write", marker);
  const inode = fs.statSync(database).ino;
  fs.unlinkSync(ctx.novaReadout);
  await cycle(database);
  assert.equal(fs.statSync(database).ino, inode);
  verifyDatabase(database, "read", marker);
  console.log("Private world reopened life.db, retained its test marker and passed SQLite quick_check");
} finally {
  recipe.cleanupTestConfig();
}
