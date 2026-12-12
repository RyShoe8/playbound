"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { contextFor } = require("./fixtures/modUpdateInterruption.cjs");
const { createModRollbackControl, isModRollbackPath } = require("./modRollbackControl");
const { cleanupModRollbackOrphans, RETENTION_MS } = require("./modRollbackCleanup");

test("restart cleanup retires an expired unpublished snapshot after process termination", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-unpublished-mod-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const child = spawnSync(process.execPath, [path.join(__dirname, "fixtures/modUpdateInterruption.cjs"), root, "before-publish"], { windowsHide: true, timeout: 15000, encoding: "utf8" });
  assert.equal(child.status, 37, child.stderr);
  const context = contextFor(root), state = context.loadState(), backups = context.modRollbackRoot();
  assert.equal(state.__mods__.mod.rollback, undefined);
  assert.equal(fs.readdirSync(backups).length, 1);
  assert.equal(cleanupModRollbackOrphans({ root: backups, state }).removed, 0);
  assert.equal(cleanupModRollbackOrphans({ root: backups, state, now: Date.now() + RETENTION_MS + 60000 }).removed, 1);
  assert.equal(fs.readFileSync(path.join(root, "game", "a.dll"), "utf8"), "a-v1");
  assert.equal(fs.readFileSync(path.join(root, "game", "player.sav"), "utf8"), "keep-progress");
  assert.deepEqual(context.loadState(), state);
});

for (const stage of ["before-merge", "partial-merge", "after-merge"]) test(`process exit ${stage} leaves a restartable recovery record`, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-interrupted-mod-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const child = spawnSync(process.execPath, [path.join(__dirname, "fixtures/modUpdateInterruption.cjs"), root, stage], { windowsHide: true, timeout: 15000, encoding: "utf8" });
  assert.equal(child.status, 37, child.stderr);
  const context = contextFor(root);
  const record = context.loadState().__mods__.mod;
  assert.equal(record.version, "1");
  assert.equal(record.rollback.interrupted, true);
  assert.ok(fs.existsSync(record.rollback.dir));
  const target = path.join(root, "game");
  assert.equal(fs.readFileSync(path.join(target, "a.dll"), "utf8"), stage === "before-merge" ? "a-v1" : "a-v2");
  await assert.rejects(context.playGameInner("base"), /interrupted update/);
  await assert.rejects(context.playMod("mod"), /interrupted/);
  assert.throws(() => context.settleModRollback("mod", false), /interrupted/);
  const control = createModRollbackControl({ loadState: context.loadState, rollbackRoot: context.modRollbackRoot,
    isBusy: () => false, settle: context.settleModRollback, openPath: async () => "" });
  assert.equal(control.status("mod").interrupted, true);
  assert.equal(control.status("mod").canRollback, true);
  assert.equal(control.rollback("mod").outcome, "restored");
  assert.equal(context.loadState().__mods__.mod.rollback, undefined);
  assert.equal(fs.readFileSync(path.join(target, "a.dll"), "utf8"), "a-v1");
  assert.equal(fs.readFileSync(path.join(target, "b.dll"), "utf8"), "b-v1");
  assert.equal(fs.existsSync(path.join(target, "new.dll")), false);
  assert.equal(fs.readFileSync(path.join(target, "player.sav"), "utf8"), "keep-progress");
});

test("versioned rollback paths cannot cross mods, roots, or accept arbitrary suffixes", () => {
  const root = path.resolve("backups");
  const id = "12345678-abcd-1234-abcd-123456789abc";
  assert.ok(isModRollbackPath(root, "mod", path.join(root, "mod")));
  assert.ok(isModRollbackPath(root, "mod", path.join(root, `mod.snapshot-${id}`)));
  for (const dir of [path.join(root, `other.snapshot-${id}`), path.join(root, "mod.snapshot-bad"), path.join(root, "child", "mod"), path.resolve("outside", "mod")]) {
    assert.equal(isModRollbackPath(root, "mod", dir), false);
  }
});

test("interrupted recovery preserves edits and can be retried after the player resolves them", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-interrupted-review-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const child = spawnSync(process.execPath, [path.join(__dirname, "fixtures/modUpdateInterruption.cjs"), root, "partial-merge"], { windowsHide: true, timeout: 15000, encoding: "utf8" });
  assert.equal(child.status, 37, child.stderr);
  const context = contextFor(root);
  const file = path.join(root, "game", "a.dll");
  fs.writeFileSync(file, "player modification");
  const control = createModRollbackControl({ loadState: context.loadState, rollbackRoot: context.modRollbackRoot,
    isBusy: () => false, settle: context.settleModRollback, openPath: async () => "" });
  assert.equal(control.rollback("mod").outcome, "needs-review");
  assert.equal(fs.readFileSync(file, "utf8"), "player modification");
  assert.equal(control.status("mod").canRollback, true);
  assert.equal(control.rollback("mod").outcome, "needs-review");
  assert.equal(fs.readFileSync(file, "utf8"), "player modification");
  // The player resolves the conflict by putting the saved original back.
  const backup = context.loadState().__mods__.mod.rollback;
  fs.copyFileSync(path.join(backup.dir, "a.dll"), file);
  assert.equal(control.rollback("mod").outcome, "restored");
  assert.equal(context.loadState().__mods__.mod.rollback, undefined);
});
