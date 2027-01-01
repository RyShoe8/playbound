"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { conflictsWithCenter, describe, preferences, change, edges, reader, monitor } = require("./buttons");
const path = require("node:path");
const fs = require("node:fs");

test("first call joins with no background shortcuts, V is ready to enable", () => {
  assert.deepEqual(describe(preferences()), {
    talk: "V",
    mute: "Set button",
    deafen: "Set button",
    enabled: false,
    sounds: false,
  });
  assert.equal(typeof monitor("not-installed", preferences(), assert.fail), "function");
});
test("assignment covers keyboard, mouse, triggers and buttons and rejects collisions", () => {
  let settings = change(preferences(), "talk", 5);
  assert.equal(describe(settings).talk, "Mouse 4");
  settings = change(settings, "mute", 273);
  settings = change(settings, "deafen", 260);
  assert.equal(describe(settings).mute, "Pad RT");
  assert.equal(describe(settings).deafen, "Pad Start");
  assert.deepEqual(preferences(JSON.parse(JSON.stringify(settings))), settings);
  assert.equal(change(settings, "talk", 273), null);
  assert.equal(change(settings, "talk", 0), null);
  assert.equal(change(settings, "deafen", 27), null);
  assert.equal(change(settings, "mute", 0).mute, 0);
  assert.equal(change(settings, "talk", 1), null);
  assert.equal(describe(change(settings, "talk", 162)).talk, "Left Ctrl");
});
test("invalid storage and duplicate bindings cannot inject commands", () => {
  assert.deepEqual(
    preferences({ enabled: 1, talk: "A", mute: 86, deafen: -1, sounds: "true" }),
    preferences(),
  );
  assert.equal(change(preferences(), "constructor", 42), null);
});
test("no held key transmits on attach, no key repeat, release and simultaneous mute win", () => {
  const events = [];
  const update = edges((e) => events.push(e));
  [7, 7, 0, 1, 1, 1, 0, 3, 3, 0, 5, 0].forEach(update);
  assert.deepEqual(events, ["release", "talk", "release", "mute", "release", "deafen", "release"]);
});
test("loss of the input process fails closed", async () => {
  const result = await new Promise((resolve) =>
    monitor("nonexistent-playbound-voice-helper.exe", { ...preferences(), enabled: true }, resolve),
  );
  assert.equal(result, "unavailable");
});
const helper = path.resolve(__dirname, "../../../resources/scripts/PlayBound.VoiceButtons.exe");
test(
  "Windows helper responds and stops with the call",
  { skip: process.platform !== "win32" || !fs.existsSync(helper), timeout: 6000 },
  async () => {
    let stop;
    try {
      const first = await new Promise((resolve, reject) => {
        stop = reader(helper, [0, 0, 0], resolve, reject);
      });
      assert.equal(first, 0);
    } finally {
      stop?.();
    }
  },
);

test("Control Center cannot take an active voice shortcut in either setup order", () => {
  const voice = preferences({ talk:260, mute:261, deafen:262 });
  assert.equal(conflictsWithCenter(voice, 0), false);
  assert.equal(conflictsWithCenter(voice, 260), false);
  assert.equal(conflictsWithCenter({...voice, enabled:true}, 260), true);
  assert.equal(conflictsWithCenter(voice, 261), true);
  assert.equal(conflictsWithCenter(voice, 262), true);
  assert.equal(conflictsWithCenter(voice, 263), false);
  assert.equal(conflictsWithCenter(change(voice, "mute", 0), 261), false);
});
