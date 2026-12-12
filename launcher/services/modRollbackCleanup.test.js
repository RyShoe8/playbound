"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { cleanupModRollbackOrphans, RETENTION_MS } = require("./modRollbackCleanup");

function fixture(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "pb-mod-cleanup-"));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const root = path.join(temp, "mod-rollbacks");
  fs.mkdirSync(root);
  const now = Date.now();
  const old = new Date(now - RETENTION_MS - 60000);
  const state = { __mods__: { mod: { dir: path.join(temp, "game"), version: "1" } } };
  function snapshot(suffix = "", slug = "mod") {
    const dir = path.join(root, `${slug}.snapshot-${crypto.randomUUID()}${suffix ? `.${suffix}-${crypto.randomUUID()}` : ""}`);
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "original.bin"), "original game data");
    fs.utimesSync(path.join(dir, "original.bin"), old, old);
    fs.utimesSync(dir, old, old);
    return dir;
  }
  return { temp, root, state, now, old, snapshot, run: () => cleanupModRollbackOrphans({ root, state, now }) };
}

test("cleans only expired unreferenced snapshots, staging and retired copies", t => {
  const f = fixture(t);
  const removed = [f.snapshot(), f.snapshot("staging"), f.snapshot("retired")];
  const unknown = f.snapshot("", "uninstalled-mod");
  const legacy = path.join(f.root, "mod"); fs.mkdirSync(legacy);
  const foreign = path.join(f.root, "my-backup"); fs.mkdirSync(foreign);
  assert.equal(f.run().removed, 3);
  for (const dir of removed) assert.equal(fs.existsSync(dir), false);
  for (const dir of [unknown, legacy, foreign]) assert.equal(fs.existsSync(dir), true);
});

for (const flag of ["accepted", "interrupted", "needsReview"]) test(`preserves the referenced ${flag} backup`, t => {
  const f = fixture(t), dir = f.snapshot();
  f.state.__mods__.mod.rollback = { dir, [flag]: true };
  assert.equal(f.run().removed, 0);
  assert.equal(fs.readFileSync(path.join(dir, "original.bin"), "utf8"), "original game data");
});

test("recent nested edits and fresh empty snapshots survive cleanup", t => {
  const f = fixture(t), edited = f.snapshot(), fresh = f.snapshot();
  const sub = path.join(edited, "nested"); fs.mkdirSync(sub);
  fs.writeFileSync(path.join(sub, "player-save"), "new progress");
  fs.utimesSync(sub, f.old, f.old); fs.utimesSync(edited, f.old, f.old);
  fs.utimesSync(fresh, new Date(f.now), new Date(f.now));
  assert.equal(f.run().removed, 0);
  assert.equal(fs.readFileSync(path.join(sub, "player-save"), "utf8"), "new progress");
});

test("missing or ambiguous state preserves every snapshot", t => {
  const f = fixture(t), dir = f.snapshot();
  for (const state of [{}, { __mods__: [] }, { __mods__: { mod: null } },
    { __mods__: { mod: { dir: f.temp, rollback: { dir: "relative" } } } }]) {
    assert.equal(cleanupModRollbackOrphans({ root: f.root, state, now: f.now }).removed, 0);
    assert.ok(fs.existsSync(dir));
  }
});

test("references from other mods, nested references and install directories protect copies", t => {
  const f = fixture(t), dir = f.snapshot();
  f.state.__mods__.other = { dir: path.join(f.temp, "other"), rollback: { dir: path.join(dir, "nested") } };
  assert.equal(f.run().removed, 0);
  delete f.state.__mods__.other;
  f.state.__mods__.mod.dir = dir;
  assert.equal(f.run().removed, 0);
  assert.ok(fs.existsSync(dir));
});

test("root and nested junctions never redirect cleanup outside the backup tree", t => {
  const f = fixture(t), dir = f.snapshot();
  const outside = path.join(f.temp, "outside"); fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, "keep"), "player data");
  fs.symlinkSync(outside, path.join(dir, "linked"), process.platform === "win32" ? "junction" : "dir");
  fs.utimesSync(dir, f.old, f.old);
  assert.equal(f.run().removed, 0);
  const linkedRoot = path.join(f.temp, "redirected");
  fs.symlinkSync(f.root, linkedRoot, process.platform === "win32" ? "junction" : "dir");
  assert.equal(cleanupModRollbackOrphans({ root: linkedRoot, state: f.state, now: f.now }).removed, 0);
  assert.equal(fs.readFileSync(path.join(outside, "keep"), "utf8"), "player data");
});

test("each startup removes at most twenty expired folders", t => {
  const f = fixture(t);
  for (let i = 0; i < 23; i++) f.snapshot();
  assert.equal(f.run().removed, 20);
  assert.equal(fs.readdirSync(f.root).length, 3);
});
