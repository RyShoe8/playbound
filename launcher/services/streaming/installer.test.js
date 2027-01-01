"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { provision } = require("./installer");

test("only a dedicated installed Windows setup launch provisions tools before the regular launcher starts", async () => {
  const source = require("node:fs").readFileSync(
    require("node:path").join(__dirname, "../../bootstrap.js"),
    "utf8",
  );
  const flag = "--playbound-install-streaming";
  async function start(args, env = {}, isPackaged = true) {
    const process = Object.assign(new (require("node:events").EventEmitter)(), {
      platform: "win32",
      argv: ["app.exe", ...args],
      env,
    });
    const actions = [];
    const app = {
      isPackaged,
      disableHardwareAcceleration() {},
      whenReady: async () => {},
      getPath: (key) => key,
      exit: (code) => actions.push(code),
    };
    require("node:vm").runInNewContext(source, {
      process,
      require(name) {
        if (name === "electron") return { app };
        if (name === "./services/preview") return { preview: false };
        if (name === "./services/streaming/installer")
          return {
            provision: async (dir) => {
              actions.push(dir);
              return 2;
            },
          };
        if (name === "./main.js") {
          actions.push("main");
          return {};
        }
        return require(name);
      },
    });
    await new Promise((resolve) => setImmediate(resolve));
    return actions;
  }
  assert.deepEqual(await start([flag]), ["temp", 2]);
  assert.deepEqual(await start([flag], { PORTABLE_EXECUTABLE_FILE: "portable.exe" }), ["main"]);
  assert.deepEqual(await start([flag], {}, false), ["main"]);
  assert.deepEqual(await start(["--updated"]), ["main"]);
  assert.deepEqual(await start(["playbound://games", flag]), ["main"]);
});

function fixture(initial = [], failures = [], registered = []) {
  const installed = new Set(initial);
  const calls = [];
  return {
    calls,
    run: () =>
      provision("temporary", {
        exists: async (role) => registered.includes(role),
        client: () => installed.has("client"),
        host: async () => (installed.has("host") ? { host: "pc" } : null),
        install: async (role, dir, progress, signal) => {
          assert.equal(dir, "temporary");
          assert.equal(signal.aborted, false);
          progress("working");
          calls.push(role);
          if (failures.includes(role)) throw Error("declined or offline");
          installed.add(role);
        },
        wait: async () => {},
      }),
  };
}
test("fresh setup provisions both roles without reinstalling either on retry", async () => {
  const f = fixture();
  assert.equal(await f.run(), 0);
  assert.deepEqual(f.calls, ["client", "host"]);
  assert.equal(await f.run(), 0);
  assert.deepEqual(f.calls, ["client", "host"]);
});
test("a driver refusal keeps the receiver and a failed receiver does not block hosting", async () => {
  for (const [roles, code] of [
    [["host"], 2],
    [["client"], 1],
    [["client", "host"], 3],
  ]) {
    const f = fixture([], roles);
    assert.equal(await f.run(), code);
    assert.deepEqual(f.calls, ["client", "host"]);
  }
});
test("leave a stopped service and custom receiver untouched", async () => {
  const f = fixture([], [], ["client", "host"]);
  assert.equal(await f.run(), 3);
  assert.deepEqual(f.calls, []);
  const host = fixture(["host"]);
  assert.equal(await host.run(), 0);
  assert.deepEqual(host.calls, ["client"]);
});
test("verify startup and skip another host version", async () => {
  const installed = [];
  const common = {
    client: () => true,
    exists: async () => false,
    install: async (role) => installed.push(role),
    wait: async () => {},
  };
  assert.equal(await provision("dir", { ...common, host: async () => ({ unsupported: true }) }), 2);
  assert.deepEqual(installed, []);
  assert.equal(await provision("dir", { ...common, host: async () => null }), 2);
  assert.deepEqual(installed, ["host"]);
  let probes = 0;
  assert.equal(
    await provision("dir", { ...common, host: async () => (++probes === 4 ? { host: "pc" } : null) }),
    0,
  );
});
