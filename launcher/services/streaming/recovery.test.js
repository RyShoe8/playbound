"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createClient } = require("../main/remotePlayCoordinator");
const { measurements } = require("./measurements");
const { verifyLiveTarget } = require("./nightjar");
const { randomUUID } = require("node:crypto");
test(
  "portable host command uses the stable executable instead of its temporary extraction",
  { skip: process.platform !== "win32" },
  () => {
    const { bridgeCommand } = require("./native");
    const exe = "D:/My Games/PlayBound-Launcher-Portable-0.3.319.exe";
    assert.equal(bridgeCommand({ isPackaged: true }, exe), '"' + exe + '" --playbound-stream');
    assert.throws(() => bridgeCommand({ isPackaged: true }, 'app.exe" --argument "app.exe'));
  },
);

test("controller readiness ignores old pads, rejects multiple new slots and honours cancellation", async () => {
  const { waitForController } = require("./controller");
  const slots = [1, 1, 5];
  await waitForController(
    1,
    async () => slots.shift(),
    () => false,
    async () => {},
  );
  assert.equal(slots.length, 0);
  await assert.rejects(
    waitForController(
      1,
      async () => 7,
      () => false,
    ),
    /UNAVAILABLE/,
  );
  await assert.rejects(
    waitForController(
      1,
      async () => 1,
      () => false,
      async () => {},
    ),
    /UNAVAILABLE/,
  );
  await assert.rejects(
    waitForController(
      1,
      async () => 3,
      () => true,
    ),
    /CANCELLED/,
  );
});
test("a restart can only resume the matching, still-running app", () => {
  const binding = { host: randomUUID(), app: randomUUID() };
  const result = {
    host: binding.host,
    live: true,
    games: [{ name: "PlayBound", uuid: binding.app, running: true }],
  };
  assert.doesNotThrow(() => verifyLiveTarget(result, binding, true));
  assert.throws(() => verifyLiveTarget(result, binding, false));
  assert.throws(() => verifyLiveTarget({ ...result, host: randomUUID() }, binding, true));
  assert.throws(() => verifyLiveTarget({ ...result, live: false }, binding, true));
  result.games[0].running = false;
  assert.throws(() => verifyLiveTarget(result, binding, true));
  assert.doesNotThrow(() => verifyLiveTarget(result, binding, false));
});

test("rollups are bounded, omit missing measurements and reset on profile changes", () => {
  const samples = measurements();
  for (let n = 0; n < 25; n++) samples.add({ width: 1920, shownFps: n, decodeMs: n < 24 ? null : 4 });
  const summary = samples.take();
  assert.equal(summary.samples, 20);
  assert.equal(summary.shownFps, 14.5);
  assert.equal(summary.decodeMs, 4);
  assert.equal(summary.rttMs, null);
  assert.equal(samples.take(), null);
  samples.add({ width: 1920, shownFps: 1 });
  samples.add({ width: 1280, shownFps: 60 });
  assert.equal(samples.take().shownFps, 60);
});

function setup(options = {}) {
  const row = { protocol: 2, provider: "nightjar", id: "id", generation: "same" };
  let time = 0;
  const calls = [];
  const client = createClient({
    create: async () => {
      calls.push("create");
      return row;
    },
    now: () => time,
    wait: async (ms) => {
      time += ms;
      if (client.current()?.opened && !options.black) await client.frame();
    },
    progress() {},
    open: async () => {
      calls.push("open");
      if (!calls.includes("interrupt")) await client.frame();
    },
    recover: async () => {
      time += options.delay || 0;
      return true;
    },
    report: (_, reason) => calls.push(reason),
    api: async (_, message) => {
      if (message) calls.push(message.action);
      if (calls.includes("interrupt"))
        return { ...row, phase: "interrupted", generation: options.generation || "same", reconnectable: true };
      return calls.includes("open") ? { ...row, status: "ready" } : { ...row, phase: "claimed" };
    },
  });
  return { client, calls, advance: (ms) => (time += ms) };
}
test("a desktop sample during preparation cannot confirm the game's picture", async () => {
  const { client, calls } = setup({ black: true });
  assert.equal((await client.run({})).ok, false);
  assert.deepEqual(calls, ["create", "open", "NO_PICTURE", "leave"]);
});
test("a recovered picture reuses the reservation without a second game launch", async () => {
  const { client, calls } = setup();
  assert.ok((await client.run({})).ok);
  await client.lost(client.current(), "dropped");
  assert.ok(!client.current().playing);
  await client.frame();
  assert.ok(client.current().playing);
  assert.deepEqual(calls, ["create", "open", "frame", "interrupt", "open", "resume"]);
});
test("changed ownership and stale sessions cannot restart a player", async () => {
  for (const opts of [{ generation: "other" }, { delay: 61000 }]) {
    const { client, calls } = setup(opts);
    await client.run({});
    await client.lost(client.current(), "dropped");
    assert.deepEqual(calls, ["create", "open", "frame", "interrupt", "RECONNECT_FAILED", "leave"]);
  }
});
