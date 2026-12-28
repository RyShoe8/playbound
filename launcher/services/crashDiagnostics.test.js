"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const vm = require("node:vm");
const { EventEmitter, once } = require("node:events");
const { spawn, describeError, activityTrail } = require("./crashDiagnostics");
const { createTelemetry } = require("../telemetry");

test("spawn UNKNOWN keeps the target and launcher caller without paths or arguments", t => {
  const error = Object.assign(new Error("spawn UNKNOWN"), { code: "UNKNOWN", errno: -4094, syscall: "spawn" });
  t.mock.method(require("node:child_process"), "spawn", () => { throw error; });
  assert.throws(() => spawn("C:\\Users\\Private\\Helper.exe", ["--password", "secret"]), e => e === error);
  const payload = describeError(error, "unhandledRejection");
  assert.equal(payload.code, "SPAWN_UNKNOWN");
  assert.equal(payload.exeBasename, "Helper.exe");
  assert.equal(payload.diagnostics.errno, -4094);
  assert.match(payload.diagnostics.frames[0], /^services\/crashDiagnostics\.test\.js:\d+:\d+$/);
  assert.doesNotMatch(JSON.stringify(payload), /Users|Private|password|secret|node:internal/);
});

test("simultaneous asynchronous failures keep independent origins and leave error handling intact", async () => {
  const errors = await Promise.all(["first", "second"].map(async name => {
    const child = spawn(path.join(os.tmpdir(), "missing-" + name + ".exe"), ["--secret"]);
    const [error] = await once(child, "error");
    return describeError(error, "uncaughtException");
  }));
  assert.deepEqual(errors.map(e => e.exeBasename), ["missing-first.exe", "missing-second.exe"]);
  for (const e of errors) {
    assert.ok(e.diagnostics.frames[0].includes("crashDiagnostics.test.js"));
    assert.doesNotMatch(JSON.stringify(e), /secret|node:internal/);
  }
});

test("only recent actions are kept, without arbitrary properties or user paths", t => {
  let now = 0;
  t.mock.method(process, "uptime", () => now);
  const trail = activityTrail();
  for (let i = 0; i < 10; i++) trail.note("play_requested", "game-" + i, "official");
  trail.note("install_scan", "C:\\Users\\Private");
  assert.equal(trail.recent().length, 8);
  assert.equal(trail.recent()[0], "0s ago  play_requested game-3 official");
  assert.equal(trail.recent().at(-1), "0s ago  install_scan");
  now = 301;
  assert.deepEqual(trail.recent(), []);
  for (const message of ["Command failed: app private", "Error at D:\\private\\game.exe",
    "Cannot find module '/private/foo'", "Network https://private/", "token=private"]) {
    assert.doesNotMatch(describeError(new Error(message)).message, /private/);
  }
});

function start(t, { missing = false, offline = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "launcher-reporter-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const events = [];
  const app = { getPath: () => root, getVersion: () => "0.3.317", isPackaged: true, isReady: () => true, quit() {} };
  const emitter = Object.assign(new EventEmitter(), { platform: "win32", arch: "x64" });
  const send = t.mock.method(global, "fetch", async (_, init) => {
    if (offline) throw new Error("offline");
    events.push(JSON.parse(init.body));
    return { ok: true };
  });
  const queueFile = path.join(root, "queue.json");
  const telemetry = createTelemetry({ getApiBase: () => "https://example.test",
    getAppVersion: app.getVersion, loadSettings: () => ({}), saveSettings() {}, queueFile });
  telemetry.note("launcher_ready");
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../bootstrap.js"), "utf8"), {
    console: { error() {} }, Error, process: emitter, fetch: send, AbortSignal,
    require(name) {
      if (name === "electron") return { app, dialog: { showErrorBox() {} } };
      if (name === "./services/preview") return { preview: false };
      if (name === "./services/crashDiagnostics") return require("./crashDiagnostics");
      if (name === "./main.js") {
        if (missing) throw new Error("Cannot find module 'C:\\private\\missing.js'");
        return telemetry;
      }
      return require(name);
    },
  });
  return { emitter, events, queueFile, record: () => JSON.parse(fs.readFileSync(path.join(root, "last-crash.json"))) };
}

test("bootstrap hands off to the runtime reporter once and does not replay a successful delivery", async t => {
  const { emitter, events, record } = start(t);
  const error = Object.assign(new Error("spawn UNKNOWN"), { code: "UNKNOWN" });
  emitter.emit("unhandledRejection", error);
  emitter.emit("unhandledRejection", error);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(events.length, 1);
  assert.equal(events[0].properties.crashId, record().crashId);
  assert.equal(events[0].properties.phase, "unhandledRejection");
  assert.ok(events[0].properties.diagnostics.activity[0].endsWith("launcher_ready"));
  assert.ok(record().stack);
  assert.equal(record().pending, false);
  assert.equal(events[0].properties.stack, undefined);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, "../main.js"), "utf8"),
    /process\.on\(["'](?:unhandledRejection|uncaughtException)["']/);
});

test("an offline runtime report has one queue owner", async t => {
  const { emitter, record, queueFile } = start(t, { offline: true });
  emitter.emit("uncaughtException", new Error("spawn UNKNOWN"));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(record().pending, false);
  const queue = JSON.parse(fs.readFileSync(queueFile));
  assert.equal(queue.length, 1);
  assert.equal(queue[0].properties.crashId, record().crashId);
});

test("an early module failure still reaches the fallback with canonical OS and no local stack", async t => {
  const { events, record } = start(t, { missing: true });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(events.length, 1);
  assert.equal(events[0].properties.platform, "windows");
  assert.equal(events[0].properties.code, "MODULE_NOT_FOUND");
  assert.equal(record().pending, false);
  assert.doesNotMatch(JSON.stringify(events), /private|stack/);
});

test("activity is cleared on account changes and an older queue flush cannot erase a new failure", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "launcher-offline-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const queueFile = path.join(root, "queue.json");
  const telemetry = createTelemetry({
    getApiBase: () => "https://example.test", loadSettings: () => ({}), saveSettings() {},
    getAppVersion: () => "0.3.317", queueFile,
  });
  telemetry.note("play_requested", "game");
  telemetry.clearActivity();
  assert.deepEqual(telemetry.recentActivity(), []);
  let finish;
  let count = 0;
  t.mock.method(global, "fetch", async () => {
    if (++count === 2) return new Promise(resolve => { finish = resolve; });
    throw new Error("offline");
  });
  await telemetry.error(describeError(new Error("first"), "uncaughtException"));
  const flushing = telemetry.flushQueue();
  const second = describeError(new Error("second"), "unhandledRejection");
  await telemetry.error(second);
  finish({ ok: true });
  assert.deepEqual(await flushing, { sent: 1, remaining: 1 });
  assert.equal(JSON.parse(fs.readFileSync(queueFile))[0].properties.crashId, second.crashId);
});

test("replay of a 0.3.317 crash extracts its stack without claiming current runtime metrics", () => {
  const raw = {
    code: "UNKNOWN", phase: "unhandledRejection", message: "spawn UNKNOWN", at: "2026-12-28T07:00:00.000Z",
    stack: "Error: spawn UNKNOWN\n    at Object.launch (" + path.resolve(__dirname, "../main.js") + ":100:33)",
  };
  const info = require("./crashDiagnostics").replayDetails(raw);
  assert.equal(info.code, "SPAWN_UNKNOWN");
  assert.deepEqual(info.diagnostics.frames, ["main.js:100:33"]);
  assert.equal(info.diagnostics.at, raw.at);
  assert.equal(info.diagnostics.uptimeSec, undefined);
  assert.equal(info.stack, undefined);
});
