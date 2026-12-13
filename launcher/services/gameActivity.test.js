const assert = require("node:assert/strict");
const test = require("node:test");
const os = require("node:os");
const fs = require("node:fs/promises");
const path = require("node:path");
const { installedBytes } = require("./installedBytes");
const { watchStoreLaunch } = require("./storeLaunchWatch");

test("counts only files in the managed tree and skips symlinks", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-size-"));
  const game = path.join(root, "one");
  try {
    await fs.mkdir(game);
    await fs.writeFile(path.join(game, "a"), "abc");
    await fs.writeFile(path.join(root, "other"), "outside");
    await fs.symlink(root, path.join(game, "loop"), "junction");
    assert.equal(await installedBytes(root, game), 3);
    assert.equal(await installedBytes(root, root), null);
    assert.equal(await installedBytes(root, path.dirname(root)), null);
  } finally {
    await fs.rm(root, { recursive: true });
  }
});

test("store handoff opens only after a process appears, once", () => {
  let tick,
    running = false,
    started = 0;
  watchStoreLaunch({
    isRunning: () => running,
    onStart: () => started++,
    onEnd: () => {},
    schedule: (f) => {
      tick = f;
    },
  });
  tick();
  assert.equal(started, 0);
  running = true;
  tick();
  tick();
  assert.equal(started, 1);
});

test("per-play IDs, screen lock overlapping sleep, account changes, install bytes and exit status", async (t) => {
  const { createTelemetry } = require("../telemetry");
  const calls = [];
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  t.mock.method(global, "fetch", async (url, opts) => {
    calls.push({ auth: opts.headers.authorization, ...JSON.parse(opts.body) });
    return { ok: true };
  });
  const settings = { launcherToken: "one", analyticsId: "test-device" };
  const telemetry = createTelemetry({
    loadSettings: () => settings,
    saveSettings: () => {},
    getApiBase: () => "https://example.test",
    getAuthHeaders: () => ({ authorization: settings.launcherToken }),
    getAppVersion: () => "test",
    measureInstall: async () => 123,
  });
  const game = { gameSlug: "test", editionSlug: "official" };
  await telemetry.editionLaunched(game);
  now = 1500;
  telemetry.pausePlay("lock", true);
  now = 1700;
  telemetry.pausePlay("sleep", true);
  now = 2000;
  telemetry.pausePlay("sleep", false);
  now = 2500;
  telemetry.pausePlay("lock", false);
  settings.launcherToken = "two";
  now = 3000;
  await telemetry.editionExited({ ...game, exitCode: 3 });
  await telemetry.editionLaunched(game);
  await telemetry.flushOpenSessions();
  await telemetry.editionInstalled(game);
  assert.equal(calls[0].auth, "one");
  assert.equal(calls[1].auth, undefined);
  assert.equal(calls[1].properties.durationMs, 1000);
  assert.deepEqual(calls[1].properties.breaks, [[500, 1500]]);
  assert.equal(calls[1].properties.exitStatus, "nonzero");
  assert.equal(calls[1].properties.gameplaySessionId, calls[0].properties.gameplaySessionId);
  assert.notEqual(calls[2].properties.gameplaySessionId, calls[0].properties.gameplaySessionId);
  assert.equal(calls[3].properties.incomplete, true);
  assert.equal(calls[4].properties.installedBytes, 123);
});
