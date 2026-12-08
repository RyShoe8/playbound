const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createModRollbackControl } = require("./modRollbackControl");
const { snapshotModFiles, restoreModFiles } = require("./autoUpdate");

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mod-control-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const backups = path.join(root, "backups"), dir = path.join(backups, "fixture");
  fs.mkdirSync(dir, { recursive: true });
  const state = { __mods__: { fixture: { baseGameSlug: "base", version: "2", rollback: { dir, fromVersion: "1", toVersion: "2", accepted: true } } } };
  let busy = false, calls = 0, opened;
  let settle = () => { delete state.__mods__.fixture.rollback; return { status: "restored" }; };
  const control = createModRollbackControl({
    loadState: () => state, rollbackRoot: () => backups,
    isBusy: (slug, base) => { assert.equal(slug, "fixture"); assert.equal(base, "base"); return busy; },
    settle: (slug, restore, options) => { calls++; assert.equal(slug, "fixture"); assert.equal(restore, true); assert.deepEqual(options, { manual: true }); return settle(); },
    openPath: async folder => { opened = folder; return ""; },
  });
  return { root, dir, state, control, busy: value => { busy = value; }, settle: fn => { settle = fn; }, calls: () => calls, opened: () => opened };
}

test("accepted and pending backups are available; no backup is created by status", t => {
  const f = fixture(t);
  assert.equal(f.control.status("fixture").canRollback, true);
  delete f.state.__mods__.fixture.rollback.accepted;
  assert.equal(f.control.status("fixture").canRollback, true);
  delete f.state.__mods__.fixture.rollback;
  assert.equal(f.control.status("fixture").hasBackup, false);
  assert.throws(() => f.control.rollback("fixture"), /unavailable/);
  assert.equal(f.calls(), 0);
});

test("activity is checked again at action time, including opening backup", async t => {
  const f = fixture(t);
  assert.equal(f.control.status("fixture").canRollback, true);
  f.busy(true);
  assert.equal(f.control.status("fixture").canRollback, false);
  assert.throws(() => f.control.rollback("fixture"), /Close the game/);
  await assert.rejects(f.control.openBackup("fixture"), /Wait/);
  assert.equal(f.calls(), 0);
});

test("needsReview is inspection-only and paths come from trusted saved state", async t => {
  const f = fixture(t);
  f.state.__mods__.fixture.rollback.needsReview = true;
  assert.equal(f.control.status("fixture").canRollback, false);
  assert.throws(() => f.control.rollback("fixture"), /need review/);
  assert.deepEqual(await f.control.openBackup("fixture"), { opened: true });
  assert.equal(f.opened(), f.dir);
  assert.equal(f.calls(), 0);
});

test("invalid, missing and outside backup directories cannot be opened or restored", async t => {
  const f = fixture(t);
  assert.throws(() => f.control.status("../fixture"), /identity/);
  for (const dir of [f.root, path.join(f.root, "missing"), null]) {
    f.state.__mods__.fixture.rollback.dir = dir;
    assert.equal(f.control.status("fixture").available, false);
    assert.throws(() => f.control.rollback("fixture"), /unavailable/);
    await assert.rejects(f.control.openBackup("fixture"), /unavailable/);
  }
  assert.equal(f.calls(), 0);
});

test("backup junction cannot expose an unrelated directory", async t => {
  const f = fixture(t);
  fs.rmdirSync(f.dir);
  const elsewhere = path.join(f.root, "elsewhere");
  fs.mkdirSync(elsewhere);
  fs.symlinkSync(elsewhere, f.dir, process.platform === "win32" ? "junction" : "dir");
  assert.equal(f.control.status("fixture").available, false);
  await assert.rejects(f.control.openBackup("fixture"), /unavailable/);
  assert.throws(() => f.control.rollback("fixture"), /unavailable/);
});

test("settlement failures preserve backup status and are not reported as success", t => {
  const f = fixture(t);
  f.settle(() => { throw new Error("corrupt backup"); });
  assert.throws(() => f.control.rollback("fixture"), /corrupt/);
  assert.equal(f.control.status("fixture").hasBackup, true);
  f.settle(() => undefined);
  assert.throws(() => f.control.rollback("fixture"), /did not finish/);
});

for (const edited of [false, true]) test(`saved-file restore preserves edits=${edited} and consumes only a completed backup`, t => {
  const f = fixture(t);
  const target = path.join(f.root, "target"), incoming = path.join(f.root, "incoming");
  fs.mkdirSync(target); fs.mkdirSync(incoming);
  fs.writeFileSync(path.join(target, "mod.txt"), "old");
  fs.writeFileSync(path.join(incoming, "mod.txt"), "new");
  const backup = f.state.__mods__.fixture.rollback;
  Object.assign(backup, snapshotModFiles(incoming, target, {}, f.dir));
  // Mimic the update without exercising download/package installation.
  fs.copyFileSync(path.join(incoming, "mod.txt"), path.join(target, "mod.txt"));
  fs.writeFileSync(path.join(target, "player.txt"), "keep");
  if (edited) fs.writeFileSync(path.join(target, "mod.txt"), "mine");
  f.settle(() => {
    const result = restoreModFiles(backup, target);
    if (result.preserved) { backup.needsReview = true; return { status: "needs-review", ...result }; }
    f.state.__mods__.fixture.version = backup.fromVersion;
    fs.rmSync(f.dir, { recursive: true });
    delete f.state.__mods__.fixture.rollback;
    return { status: "restored", ...result };
  });
  const result = f.control.rollback("fixture");
  assert.equal(result.outcome, edited ? "needs-review" : "restored");
  assert.equal(fs.readFileSync(path.join(target, "mod.txt"), "utf8"), edited ? "mine" : "old");
  assert.equal(fs.readFileSync(path.join(target, "player.txt"), "utf8"), "keep");
  assert.equal(fs.existsSync(f.dir), edited);
  assert.equal(result.canRollback, false);
});
