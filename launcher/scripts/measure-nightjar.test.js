"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { trial, summarize } = require("./measure-nightjar.cjs");
function reply(changes = {}) {
  return JSON.stringify({
    ok: true,
    nightjar: "8.3.1",
    interface: 1,
    stream: {
      host: "private-id",
      game: "private-app",
      game_name: "PlayBound",
      host_name: "private-pc",
      width: 1920,
      height: 1080,
      fps: 60,
      codec: "H.264",
      live: { shown_fps: 59.3, network_ms: 8 },
      ...changes,
    },
  });
}
test("reports only measurements and distinguishes unobserved metrics from zero", () => {
  const sample = trial();
  sample.add(reply({ live: null }));
  sample.add(reply());
  sample.add(reply({ live: { shown_fps: 0 } }));
  const report = sample.report();
  assert.equal(report.missing, 1);
  assert.equal(report.measurements.shownFps.median, 29.65);
  assert.equal(report.measurements.rttMs.observations, 1);
  assert.equal(report.measurements.decodeMs, null);
  assert.ok(!JSON.stringify(report).includes("private"));
  assert.equal(summarize(Array.from({ length: 100 }, (_, i) => i + 1)).p95, 95);
});
test("never mixes sessions or profiles", () => {
  const sample = trial();
  sample.add(reply());
  for (const change of [{ width: 1280 }, { host: "other" }, { game: "other" }, { game_name: "Desktop" }])
    assert.throws(() => sample.add(reply(change)));
});
