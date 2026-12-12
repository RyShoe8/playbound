"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const vm = require("node:vm");
const { EventEmitter } = require("node:events");
const { snapshotModFiles, restoreModFiles, mergeModFiles } = require("./autoUpdate");
const outcome = require("./updateLaunchOutcome");

const plain = value => JSON.parse(JSON.stringify(value));
const source = fs.readFileSync(path.join(__dirname, "..", "main.js"), "utf8").replace(/\r\n/g, "\n");
function extract(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `Missing main.js function ${name}`);
  const end = source.indexOf("\n}", start);
  assert.ok(end > start, `Missing end of main.js function ${name}`);
  return source.slice(start, end + 2);
}

// Run actual main functions against real temporary files and the real snapshot/
// restore implementation. Only Electron/state persistence, timers and deferred
// cleanup are replaced, making the old async-delete/new-backup race deterministic.
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-mod-integration-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const target = path.join(root, "game"), incoming = path.join(root, "incoming");
  fs.mkdirSync(target); fs.mkdirSync(incoming);
  const write = (dir, name, bytes) => fs.writeFileSync(path.join(dir, name), bytes);
  write(target, "engine.dll", "engine-v1");
  write(target, "settings.cfg", "settings-v1");
  write(target, "progress.sav", "player-progress");
  write(incoming, "engine.dll", "engine-v2");
  write(incoming, "settings.cfg", "settings-v2");
  const stamps = Object.fromEntries(["engine.dll", "settings.cfg"].map(name => {
    const stat = fs.statSync(path.join(target, name));
    return [name, { size: stat.size, mtimeMs: stat.mtimeMs }];
  }));
  let state = { __mods__: { mod: { title: "Mod", baseGameSlug: "game", version: "1",
    dir: target, fileStamps: stamps, autoUpdateTriedTo: "2", unrelated: "keep" } } };
  const removals = [], timers = [], notices = [];
  let saves = 0;
  const localFs = Object.create(fs);
  localFs.rm = (dir, options, callback) => removals.push({ dir, options, callback });
  const context = {
    fs: localFs, path, crypto, app: { getPath: name => { assert.equal(name, "userData"); return root; } },
    snapshotModFiles, restoreModFiles,
    loadState: () => structuredClone(state), saveState: next => { state = structuredClone(next); saves++; },
    notifyUpdated: message => notices.push(message), entryTitleFor: () => "Game",
    console: { warn: () => {} }, Date,
    UPDATE_CRASH_WINDOW_MS: 15000, UPDATE_KEEP_AFTER_MS: 60000,
    setTimeout: (callback, delay) => { timers.push({ callback, delay }); return timers.length; },
    require: name => {
      if (name === "./services/modRollbackControl") return require("./modRollbackControl");
      assert.equal(name, "./services/updateLaunchOutcome"); return outcome;
    },
  };
  vm.createContext(context);
  vm.runInContext(["modRollbackRoot", "takeModRollback", "settleModRollback", "watchFirstLaunchAfterModUpdate"].map(extract).join("\n"), context);
  return {
    root, target, incoming, context, removals, timers, notices, write,
    get state() { return structuredClone(state); },
    get record() { return structuredClone(state.__mods__.mod); },
    get saves() { return saves; },
    read: (dir, name) => fs.readFileSync(path.join(dir, name), "utf8"),
    flushRemovals: () => {
      for (const { dir, options, callback } of removals.splice(0)) { fs.rmSync(dir, options); callback(null); }
    },
    installUpdate: () => {
      const record = state.__mods__.mod;
      const rollback = context.takeModRollback("mod", incoming, target, record, "2");
      const fileStamps = mergeModFiles(incoming, target, record.fileStamps);
      state.__mods__.mod = { ...record, version: "2", fileStamps, rollback: plain(rollback) };
      return plain(rollback);
    },
  };
}

test("successful startup retains an accepted backup and later launches do not settle it again", t => {
  const f = fixture(t), rollback = f.installUpdate(), child = new EventEmitter();
  f.context.watchFirstLaunchAfterModUpdate("game", child);
  assert.equal(f.timers.length, 1);
  assert.equal(f.timers[0].delay, 60000);
  f.timers[0].callback();
  assert.equal(f.record.rollback.accepted, true);
  assert.equal(f.record.version, "2");
  assert.equal(f.read(rollback.dir, "engine.dll"), "engine-v1");
  assert.equal(f.read(f.target, "engine.dll"), "engine-v2");
  assert.equal(f.removals.length, 0);
  child.emit("exit", null, "SIGSEGV");
  assert.equal(f.saves, 2, "late exit cannot undo acceptance");
  const later = new EventEmitter();
  f.context.watchFirstLaunchAfterModUpdate("game", later);
  assert.equal(later.listenerCount("exit"), 0);
  assert.equal(f.timers.length, 1);
});

test("failed staged snapshot preserves the previous accepted backup and state", t => {
  const f = fixture(t), rollback = f.installUpdate();
  f.context.settleModRollback("mod", false);
  const before = f.state;
  f.context.snapshotModFiles = (...args) => {
    snapshotModFiles(...args); // Fail after files and manifest were actually staged.
    throw new Error("injected snapshot failure");
  };
  assert.throws(() => f.context.takeModRollback("mod", f.incoming, f.target, f.record, "3"), /injected snapshot failure/);
  assert.deepEqual(f.state, before);
  assert.equal(f.read(rollback.dir, "engine.dll"), "engine-v1");
  assert.equal(f.read(f.target, "engine.dll"), "engine-v2");
  assert.deepEqual(fs.readdirSync(f.context.modRollbackRoot()), [path.basename(rollback.dir)]);
  assert.equal(f.removals.length, 0);
});

test("failed first snapshot removes only staging and never changes the installed files", t => {
  const f = fixture(t), before = f.state;
  f.context.snapshotModFiles = (...args) => { snapshotModFiles(...args); throw new Error("disk full"); };
  assert.throws(() => f.context.takeModRollback("mod", f.incoming, f.target, f.record, "2"), /disk full/);
  assert.deepEqual(f.state, before);
  assert.equal(f.read(f.target, "engine.dll"), "engine-v1");
  assert.deepEqual(fs.readdirSync(f.context.modRollbackRoot()), []);
});

test("failed staging promotion puts the previous accepted backup back at its original path", t => {
  const f = fixture(t), rollback = f.installUpdate();
  f.context.settleModRollback("mod", false);
  const before = f.state;
  f.context.fs.renameSync = (from, to) => {
    if (from.includes(".staging-")) throw new Error("injected promotion failure");
    fs.renameSync(from, to);
  };
  assert.throws(() => f.context.takeModRollback("mod", f.incoming, f.target, f.record, "3"), /injected promotion failure/);
  assert.deepEqual(f.state, before);
  assert.equal(f.read(rollback.dir, "engine.dll"), "engine-v1");
  assert.deepEqual(fs.readdirSync(f.context.modRollbackRoot()), [path.basename(rollback.dir)]);
  assert.equal(f.removals.length, 0);
});

test("next snapshot publishes its unique path before deleting the previous accepted backup", t => {
  const f = fixture(t), old = f.installUpdate();
  f.context.settleModRollback("mod", false);
  const next = f.context.takeModRollback("mod", f.incoming, f.target, f.record, "3");
  assert.notEqual(next.dir, old.dir);
  assert.equal(next.fromVersion, "2");
  assert.equal(next.toVersion, "3");
  assert.equal(f.removals.length, 1);
  const retired = f.removals[0].dir;
  assert.equal(retired, old.dir);
  assert.equal(f.read(retired, "engine.dll"), "engine-v1");
  assert.equal(f.read(next.dir, "engine.dll"), "engine-v2");
  f.flushRemovals();
  assert.equal(fs.existsSync(retired), false);
  assert.equal(f.read(next.dir, "engine.dll"), "engine-v2");
});

test("pending unaccepted backup blocks replacement before any snapshot is attempted", t => {
  const f = fixture(t), rollback = f.installUpdate(), before = f.state;
  f.context.snapshotModFiles = () => assert.fail("must not replace pending backup");
  assert.throws(() => f.context.takeModRollback("mod", f.incoming, f.target, f.record, "3"), /pending backup/);
  assert.deepEqual(f.state, before);
  assert.equal(f.read(rollback.dir, "engine.dll"), "engine-v1");
  assert.equal(f.removals.length, 0);
});

test("failed pre-merge state persistence leaves the previous accepted backup and game intact", t => {
  const f = fixture(t), rollback = f.installUpdate();
  f.context.settleModRollback("mod", false);
  const before = f.state;
  f.context.saveState = () => { throw new Error("state disk full"); };
  assert.throws(() => f.context.takeModRollback("mod", f.incoming, f.target, f.record, "3"), /state disk full/);
  assert.deepEqual(f.state, before);
  assert.equal(f.read(rollback.dir, "engine.dll"), "engine-v1");
  assert.equal(f.read(f.target, "engine.dll"), "engine-v2");
  assert.deepEqual(fs.readdirSync(f.context.modRollbackRoot()), [path.basename(rollback.dir)]);
  assert.equal(f.removals.length, 0);
});

test("interrupted updates cannot be accepted by first-launch monitoring", t => {
  const f = fixture(t);
  f.context.takeModRollback("mod", f.incoming, f.target, f.record, "2");
  const child = new EventEmitter();
  f.context.watchFirstLaunchAfterModUpdate("game", child);
  assert.equal(child.listenerCount("exit"), 0);
  assert.equal(f.timers.length, 0);
  assert.throws(() => f.context.settleModRollback("mod", false), /interrupted/);
  assert.equal(f.record.rollback.interrupted, true);
});

test("accepted backup needing review also blocks manual update replacement", t => {
  const f = fixture(t), rollback = f.installUpdate();
  f.context.settleModRollback("mod", false);
  const record = f.record;
  record.rollback.needsReview = true;
  f.context.snapshotModFiles = () => assert.fail("must preserve backup needing review");
  assert.throws(() => f.context.takeModRollback("mod", f.incoming, f.target, record, "3"), /needs review/);
  assert.equal(f.read(rollback.dir, "engine.dll"), "engine-v1");
  assert.equal(f.removals.length, 0);
});

test("manual restore retires the backup so delayed cleanup cannot delete the next backup", t => {
  const f = fixture(t), rollback = f.installUpdate();
  f.context.settleModRollback("mod", false);
  assert.deepEqual(plain(f.context.settleModRollback("mod", true, { manual: true })), { status: "restored" });
  assert.equal(f.record.version, "1");
  assert.deepEqual(f.record.fileStamps, rollback.fileStamps);
  assert.equal(f.record.autoUpdateTriedTo, "2");
  assert.equal(f.record.latestSeen, "2");
  assert.equal(f.record.unrelated, "keep");
  assert.equal(f.record.rollback, undefined);
  assert.equal(f.read(f.target, "engine.dll"), "engine-v1");
  assert.equal(f.read(f.target, "progress.sav"), "player-progress");
  assert.equal(fs.existsSync(rollback.dir), false);
  assert.equal(f.removals.length, 1);
  const retired = f.removals[0].dir;
  assert.ok(retired.startsWith(rollback.dir + ".retired-"));
  assert.equal(f.read(retired, "engine.dll"), "engine-v1");
  assert.match(f.notices.at(-1), /restored to 1/);
  assert.doesNotMatch(f.notices.at(-1), /stopped .* from starting/);
  const next = f.context.takeModRollback("mod", f.incoming, f.target, f.record, "3");
  f.flushRemovals();
  assert.equal(fs.existsSync(retired), false);
  assert.equal(f.read(next.dir, "engine.dll"), "engine-v1");
  assert.ok(fs.existsSync(path.join(next.dir, ".playbound-mod-rollback.json")));
});

test("restore conflicts preserve player edits and keep backup/state marked for review", t => {
  const f = fixture(t), rollback = f.installUpdate();
  f.context.settleModRollback("mod", false);
  const before = f.record;
  f.write(f.target, "settings.cfg", "player-edited-after-update");
  assert.deepEqual(plain(f.context.settleModRollback("mod", true, { manual: true })), { status: "needs-review", preserved: 1 });
  assert.equal(f.read(f.target, "settings.cfg"), "player-edited-after-update");
  assert.equal(f.read(f.target, "engine.dll"), "engine-v1");
  assert.equal(f.read(rollback.dir, "settings.cfg"), "settings-v1");
  assert.equal(f.record.rollback.needsReview, true);
  assert.equal(f.record.version, before.version);
  assert.deepEqual(f.record.fileStamps, before.fileStamps);
  assert.equal(f.record.autoUpdateTriedTo, before.autoUpdateTriedTo);
  assert.equal(f.removals.length, 0);
  assert.match(f.notices.at(-1), /kept 1 file/);
  const child = new EventEmitter();
  f.context.watchFirstLaunchAfterModUpdate("game", child);
  assert.equal(child.listenerCount("exit"), 0);
  assert.equal(f.timers.length, 0);
});

test("corrupt restore backup propagates failure without deleting backup or changing version state", t => {
  const f = fixture(t), rollback = f.installUpdate(), before = f.state;
  f.write(rollback.dir, "engine.dll", "corrupt-backup");
  assert.throws(() => f.context.settleModRollback("mod", true, { manual: true }), /Missing or corrupt/);
  assert.deepEqual(f.state, before);
  assert.equal(f.read(f.target, "engine.dll"), "engine-v2");
  assert.equal(fs.existsSync(rollback.dir), true);
  assert.equal(f.removals.length, 0);
  assert.equal(f.saves, 1);
});

test("failed rollback state persistence retains the backup and permits a safe retry", t => {
  const f = fixture(t), rollback = f.installUpdate(), before = f.state;
  const save = f.context.saveState;
  f.context.saveState = () => { throw new Error("state disk full"); };
  assert.throws(() => f.context.settleModRollback("mod", true, { manual: true }), /state disk full/);
  assert.deepEqual(f.state, before);
  assert.equal(fs.existsSync(rollback.dir), true);
  assert.equal(f.read(f.target, "engine.dll"), "engine-v1");
  assert.equal(f.removals.length, 0);
  assert.equal(f.notices.length, 0);
  f.context.saveState = save;
  assert.equal(f.context.settleModRollback("mod", true, { manual: true }).status, "restored");
  assert.equal(f.record.version, "1");
  assert.equal(f.record.rollback, undefined);
});

test("cleanup failure after persisted rollback keeps restored files and version", t => {
  const f = fixture(t), rollback = f.installUpdate();
  f.context.fs.renameSync = () => { throw new Error("backup directory locked"); };
  assert.equal(f.context.settleModRollback("mod", true, { manual: true }).status, "restored");
  assert.equal(f.record.version, "1");
  assert.equal(f.record.rollback, undefined);
  assert.equal(f.read(f.target, "engine.dll"), "engine-v1");
  assert.equal(fs.existsSync(rollback.dir), true);
  assert.equal(f.removals.length, 0);
  assert.match(f.notices.at(-1), /restored to 1/);
});
