"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createCoordinator, createClient, canQuit } = require("./remotePlayCoordinator");

const row = { id: "1", generation: "g", protocol: 2, provider: "nightjar", gameSlug: "game", editionSlug: "gold" };
function fixture(overrides = {}) {
  const events = [];
  const host = createCoordinator({
    api: async (r, data) => {
      events.push(data?.action || "read");
      return {};
    },
    busy: () => false,
    allowed: () => true,
    openSession: async () => {
      events.push("open");
    },
    launch: async (t) => events.push("launch:" + t.request.editionSlug),
    stopSession: async () => events.push("stop"),
    onError: () => events.push("failure"),
    ...overrides,
  });
  return { events, host };
}
test("simultaneous requests enter only one launch and hold the host through cleanup", async () => {
  const { events, host } = fixture();
  await Promise.all([host.accept(row), host.accept(row), host.accept({ ...row, id: "2" })]);
  assert.deepEqual(events, ["claim", "decline", "open", "prepare", "launch:gold", "ready"]);
  assert.equal(host.lock.take("local"), null);
  await Promise.all([host.finish(), host.finish()]);
  assert.deepEqual(events.slice(6), ["stop", "finish"]);
  const local = host.lock.take("local");
  await host.accept(row);
  assert.equal(events.at(-1), "decline");
  assert.equal(host.lock.current(), local);
});
test("failed pairing or failed prepare releases resources before next launch", async () => {
  for (const overrides of [
    {
      openSession: async () => {
        throw Error("not paired");
      },
    },
    {
      api: async (_, m) => {
        if (m.action === "prepare") throw Error("cancelled");
      },
    },
  ]) {
    const { events, host } = fixture(overrides);
    await host.accept(row);
    assert.equal(events.filter((x) => x === "stop").length, 1);
    assert.ok(!events.includes("launch:gold"));
    assert.ok(host.lock.take("couch"));
  }
});
test("exit during session creation waits for provider then cleans up once", async () => {
  let resolve;
  const { events, host } = fixture({
    openSession: () =>
      new Promise((r) => {
        resolve = r;
      }),
  });
  const p = host.accept(row);
  await new Promise(setImmediate);
  const closing = host.finish();
  resolve("url");
  await Promise.all([closing, p]);
  assert.equal(events.filter((x) => x === "stop").length, 1);
  assert.ok(!events.includes("launch:gold"));
});
test("cancellation while waiting for the bridge releases the host without launching", async () => {
  const { events, host } = fixture({
    api: async (_, body) => (body ? {} : { status: "ended", intent: "cancel" }),
    openSession: (t) =>
      new Promise((_, reject) => {
        t.bridge = { close: () => reject(Error("closed")) };
      }),
  });
  const pending = host.accept(row);
  await new Promise(setImmediate);
  await host.tick();
  await pending;
  assert.deepEqual(events, ["stop"]);
  assert.equal(host.lock.current(), undefined);
});
test("a terminal write racing a client heartbeat stops the viewer immediately", async () => {
  let clock = 0;
  const client = createClient({
    progress() {},
    now: () => clock,
    create: async () => row,
    wait: async () => {
      if (client.current()?.opened) await client.frame();
    },
    api: async (_, body) => {
      if (body?.action === "watch") throw Object.assign(Error("ended"), { status: 409 });
      if (clock > 0) return { status: "ended" };
      return client.current()?.opening
        ? { ...row, status: "ready" }
        : { ...row, status: "requested", phase: "claimed" };
    },
    open: async () => {},
  });
  assert.ok((await client.run({})).ok);
  clock = 21000;
  await client.frame();
  assert.equal(await client.watch(), "ended");
});
test("simulated 90 minutes keep a single lease and a leave never sets quit", async () => {
  let clock = 0,
    ended = false,
    renewals = 0,
    quit;
  const { host } = fixture({
    now: () => clock,
    api: async (_, data) => {
      if (data?.action === "heartbeat") renewals++;
      return ended ? { status: "ended", intent: "leave" } : { status: "streaming" };
    },
    stopSession: async (t) => {
      quit = t.quit;
    },
  });
  await host.accept(row);
  for (clock = 4000; clock <= 5400000; clock += 4000) await host.tick();
  assert.equal(renewals, 270);
  ended = true;
  await host.tick();
  assert.equal(quit, false);
  assert.equal(host.active(), null);
});
test("only an explicit quit for the same live child with start time qualifies", () => {
  const launch = { child: { pid: 7, exitCode: null } };
  const t = { launch, quit: true, birth: "123456789012345678" };
  assert.ok(canQuit(t, launch));
  assert.ok(!canQuit(t, { ...launch }));
  assert.ok(!canQuit({ ...t, quit: false }, launch));
  launch.child.exitCode = 0;
  assert.ok(!canQuit(t, launch));
});
test("cancel during request creation still cancels its eventual result", async () => {
  let resolve;
  const actions = [];
  const client = createClient({
    create: () =>
      new Promise((r) => {
        resolve = r;
      }),
    progress() {},
    api: async (_, m) => actions.push(m.action),
  });
  const pending = client.run({});
  await client.stop("cancel");
  resolve(row);
  assert.ok((await pending).cancelled);
  assert.deepEqual(actions, ["cancel"]);
});
test("a timeout and a failed viewer both cancel the remote request", async () => {
  for (const ready of [false, true]) {
    let clock = 0;
    const actions = [];
    const client = createClient({
      now: () => clock,
      wait: async (ms) => {
        clock += ms;
      },
      progress() {},
      create: async () => row,
      api: async (_, m) => {
        if (m) actions.push(m.action);
        return ready ? { ...row, phase: "claimed", status: "requested" } : { ...row, status: "requested" };
      },
      open: async () => {
        throw Error("closed");
      },
    });
    assert.equal((await client.run({})).ok, false);
    assert.equal(clock, ready ? 1500 : 45000);
    assert.deepEqual(actions, ["cancel"]);
  }
});
test("opening a window alone never acknowledges a picture", async () => {
  const actions = [];
  let n = 0;
  const client = createClient({
    progress() {},
    create: async () => row,
    wait: async () => {
      if (client.current()?.opened) {
        assert.deepEqual(actions, []);
        await client.frame();
      }
    },
    api: async (_, m) => {
      if (m) actions.push(m.action);
      return n++ ? { ...row, status: "ready" } : { ...row, status: "requested", phase: "claimed" };
    },
    open: async () => ({ ok: true }),
  });
  await client.run({});
  assert.deepEqual(actions, ["frame"]);
  await client.frame();
  await client.frame();
  await client.stop();
  assert.deepEqual(actions, ["frame", "leave"]);
});
