"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { recordFailure, recordSuccess, recoveryPrompt, WINDOW_MS, LIMIT } = require("./launchRecovery");
const id = { slug: "example", editionSlug: "official", version: "1.0" };

test("offers help once after two early failures, without counting unrelated failures", () => {
  const settings = {};
  assert.equal(recordFailure(settings, id, "EARLY_EXIT", 100), false);
  assert.equal(recordFailure(settings, id, "EARLY_EXIT", 101), true);
  assert.equal(recordFailure(settings, id, "EARLY_EXIT", 102), false);
  recordSuccess(settings, id);
  assert.equal(recordFailure(settings, id, "EARLY_EXIT", 103), false);
  assert.equal(recordFailure(settings, id, "JAVA_MISSING", 104), false);
  assert.equal(recordFailure(settings, id, "EARLY_EXIT", 105), false);
});
test("editions, installed versions and expiry isolate failure streaks", () => {
  const settings = {};
  recordFailure(settings, id, "EARLY_EXIT", 100);
  assert.equal(recordFailure(settings, { ...id, editionSlug: "community" }, "EARLY_EXIT", 101), false);
  assert.equal(recordFailure(settings, { ...id, version: "2.0" }, "EARLY_EXIT", 102), false);
  assert.equal(recordFailure(settings, id, "EARLY_EXIT", WINDOW_MS + 200), false);
});
test("normal handoffs and cancellations do not cause compatibility suggestions", () => {
  for (const code of ["STEAM_HANDOFF_TIMEOUT", "CANCELLED", "MORROWIND_DATA_MISSING", "DISK_FULL", "UNKNOWN"]) {
    const settings = {};
    recordFailure(settings, id, code, 100);
    assert.equal(recordFailure(settings, id, code, 101), false);
  }
});
test("failure history is bounded and ignores corrupted entries", () => {
  const settings = { launchRecovery: { bad: null, future: { at: 10000000 } } };
  for (let n = 0; n < 200; n++) recordFailure(settings, { ...id, slug: `game-${n}` }, "EARLY_EXIT", 100 + n);
  assert.equal(Object.keys(settings.launchRecovery).length, LIMIT);
  assert.equal(settings.launchRecovery.bad, undefined);
  assert.equal(settings.launchRecovery.future, undefined);
});
test("help never enables an untested wrapper or defaults to changing preferences", () => {
  const off = recoveryPrompt({ title: "Example", graphicsEnabled: false, hasFolder: true });
  assert.deepEqual(off.actions.map(a => a.id), ["open-folder", "cancel"]);
  const on = recoveryPrompt({ title: "Example", graphicsEnabled: true, hasFolder: false });
  assert.deepEqual(on.actions.map(a => a.id), ["disable-graphics", "cancel"]);
  assert.equal(on.spec.defaultId, on.spec.cancelId);
  assert.equal(on.spec.buttons[on.spec.cancelId], "Not now");
});

test("a second failure for the oldest retained game still offers recovery at capacity", () => {
  const settings = {};
  for (let i = 0; i < LIMIT; i++) recordFailure(settings, {...id, slug:String(i)}, "EARLY_EXIT", i);
  assert.equal(recordFailure(settings, {...id, slug:"0"}, "EARLY_EXIT", LIMIT), true);
});
