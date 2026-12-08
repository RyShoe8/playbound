"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { EventEmitter } = require("node:events");
const { shouldRestoreAfterExit } = require("./updateLaunchOutcome");

test("early fault signals restore even though Node supplies a null exit code", () => {
  for (const signal of ["SIGSEGV", "SIGABRT", "SIGIOT", "SIGILL", "SIGBUS", "SIGFPE", "SIGTRAP", "SIGSYS"]) {
    assert.equal(shouldRestoreAfterExit(null, signal, 100, 15000), true, signal);
    assert.equal(shouldRestoreAfterExit(null, signal, 15000, 15000), false, signal + " at boundary");
    assert.equal(shouldRestoreAfterExit(null, signal, 16000, 15000), false, signal + " late");
  }
});

test("intentional termination and unknown signals are not classified as update crashes", () => {
  for (const signal of ["SIGTERM", "SIGINT", "SIGQUIT", "SIGHUP", "SIGKILL", "SIGUNKNOWN"]) {
    assert.equal(shouldRestoreAfterExit(null, signal, 100, 15000), false, signal);
    assert.equal(shouldRestoreAfterExit(1, signal, 100, 15000), false, signal + " with wrapper code");
  }
});

test("normal exit codes and the existing crash window retain their behavior", () => {
  for (const code of [1, -1, 3221225477]) {
    assert.equal(shouldRestoreAfterExit(code, null, 0, 15000), true);
    assert.equal(shouldRestoreAfterExit(code, undefined, 14999, 15000), true);
    assert.equal(shouldRestoreAfterExit(code, null, 15000, 15000), false);
  }
  for (const code of [0, null, undefined, "1", NaN]) {
    assert.equal(shouldRestoreAfterExit(code, null, 100, 15000), false);
  }
  for (const elapsed of [-1, NaN, Infinity]) {
    assert.equal(shouldRestoreAfterExit(null, "SIGSEGV", elapsed, 15000), false);
  }
});

// Execute just the actual watcher functions: no Electron startup or filesystem
// mutations. This catches a call-site regression that pure helper tests cannot.
for (const name of ["watchFirstLaunchAfterUpdate", "watchFirstLaunchAfterModUpdate"]) {
  test(`${name} passes signal exits to the helper and settles only once`, () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "main.js"), "utf8").replace(/\r\n/g, "\n");
    const start = source.indexOf(`function ${name}(`);
    assert.ok(start >= 0);
    const fn = source.slice(start, source.indexOf("\n}", start) + 2);
    for (const [code, signal, elapsed, expected] of [
      [null, "SIGSEGV", 100, true], [null, "SIGABRT", 100, true],
      [null, "SIGTERM", 100, false], [null, "SIGINT", 100, false],
      [null, "SIGKILL", 100, false], [0, null, 100, false],
      [1, null, 100, true], [null, "SIGSEGV", 15000, false],
    ]) {
      const child = new EventEmitter(), outcomes = [], timers = [];
      let now = 1000;
      const context = {
        Date: { now: () => now }, console,
        DEFAULT_EDITION_SLUG: "official", UPDATE_CRASH_WINDOW_MS: 15000, UPDATE_KEEP_AFTER_MS: 60000,
        loadState: () => ({ game: { editions: { official: { rollback: {} } } },
          __mods__: { mod: { baseGameSlug: "game", rollback: {} } } }),
        restoreRollback: () => outcomes.push(true), discardRollback: () => outcomes.push(false),
        settleModRollback: (_slug, restore) => outcomes.push(restore),
        setTimeout: callback => timers.push(callback),
        require: module => {
          assert.equal(module, "./services/updateLaunchOutcome");
          return { shouldRestoreAfterExit };
        },
      };
      vm.createContext(context);
      vm.runInContext(fn, context);
      if (name === "watchFirstLaunchAfterUpdate") context[name]("game", "official", child);
      else context[name]("game", child);
      now += elapsed;
      child.emit("exit", code, signal);
      child.emit("error", new Error("late error"));
      timers.forEach(callback => callback());
      assert.deepEqual(outcomes, [expected], `${code}/${signal} after ${elapsed}ms`);
    }
  });
}
