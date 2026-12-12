"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { watchStoreLaunch } = require("./storeLaunchWatch");
function fixture() {
  let time = 0, running = false, ended = 0, cancelled = 0, tick;
  const stop = watchStoreLaunch({ isRunning: () => running, onEnd: () => ended++, now: () => time,
    schedule: callback => { tick = callback; return 1; }, cancel: () => cancelled++ });
  return { stop, step: (at, active) => { time = at; running = active; tick(); }, result: () => ({ ended, cancelled }) };
}
test("store controls tolerate startup and brief bootstrap gaps but end after exit", () => {
  const f = fixture();
  f.step(10000, false); f.step(30000, true); f.step(40000, false); f.step(42000, true);
  assert.equal(f.result().ended, 0);
  f.step(50000, false); f.step(53000, false); f.step(55000, false);
  assert.deepEqual(f.result(), { ended: 1, cancelled: 1 });
});
test("store controls stop when a protocol never starts the game", () => {
  const f = fixture(); f.step(120000, false);
  assert.equal(f.result().ended, 1);
});
test("switching games cancels the old watcher without ending the new controls", () => {
  const f = fixture(); f.step(1000, true); f.stop(); f.step(200000, false);
  assert.deepEqual(f.result(), { ended: 0, cancelled: 1 });
});
