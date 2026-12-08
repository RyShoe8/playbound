import { test } from "node:test";
import assert from "node:assert/strict";
import { createModRollbackController } from "./modRollback.js";

const ready = { hasBackup: true, available: true, canRollback: true, canOpenBackup: true, accepted: true };
function setup(overrides = {}) {
  const frames = [], messages = [];
  let calls = 0, opens = 0;
  const api = {
    getModRollbackStatus: async () => ready,
    rollbackMod: async () => { calls++; return { needsReview: true }; },
    openModRollbackBackup: async () => { opens++; }, ...overrides,
  };
  const control = createModRollbackController({ slug: "fixture", api, confirm: async spec => { assert.match(spec.body, /preserved/); return true; }, changed: data => frames.push(data), notify: (...args) => messages.push(args) });
  return { control, api, frames, messages, calls: () => calls, opens: () => opens };
}
test("unknown, busy and review states do not invoke rollback", async () => {
  const f = setup();
  await f.control.rollback();
  for (const state of [{ ...ready, busy: true, canRollback: false, canOpenBackup: false }, { ...ready, needsReview: true, canRollback: false }]) {
    f.api.getModRollbackStatus = async () => state;
    await f.control.refresh(); await f.control.rollback();
  }
  assert.equal(f.calls(), 0);
  await f.control.openBackup();
  assert.equal(f.opens(), 1);
});
test("double click is ignored while confirming and changed-file review is explained", async () => {
  const f = setup();
  await f.control.refresh();
  await Promise.all([f.control.rollback(), f.control.rollback()]);
  assert.equal(f.calls(), 1);
  assert.match(f.messages[0][0], /preserved/);
  assert.ok(f.frames.some(frame => frame.pending));
});
test("status failures disable stale actions and mutation errors are surfaced", async () => {
  const f = setup({ rollbackMod: async () => { throw Error("Game is starting"); } });
  await f.control.refresh(); await f.control.rollback();
  assert.deepEqual(f.messages[0], ["Game is starting", true]);
  f.api.getModRollbackStatus = async () => { throw Error("offline"); };
  await f.control.refresh();
  assert.equal(f.frames.at(-1).status, null);
});
test("late reads and disposed controls cannot resurrect stale actions", async () => {
  let resolve;
  const f = setup();
  await f.control.refresh();
  f.api.getModRollbackStatus = () => new Promise(r => { resolve = r; });
  const refresh = f.control.refresh();
  const count = f.frames.length;
  f.control.dispose(); resolve(ready); await refresh;
  await f.control.rollback();
  assert.equal(f.frames.length, count); assert.equal(f.calls(), 0);
});
