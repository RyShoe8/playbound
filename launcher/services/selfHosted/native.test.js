const test = require("node:test");
const assert = require("node:assert/strict");
const { createLocalHost } = require("./control");
const { stagedMachine } = require("./gateway");
const { verify } = require("./nativePackage");

test("native and Ubuntu pilots bind test parties to their own responsive room", async () => {
  for (const native of [false, true]) {
    const port = native ? 27969 : 27960;
    const ip = native ? "127.0.0.1" : "172.20.1.2";
    let endpoint;
    let online = true;
    const machine = stagedMachine(
      {
        native,
        installed: async () => true,
        identity: async () => "test",
        command: async () => ({
          native,
          ip,
          maps: ["oa_dm1"],
          rooms: [
            { port, state: online ? "online" : "stopped", map: "oa_dm1" },
            { port: native ? 27960 : 27969, state: "online" },
          ],
        }),
      },
      {
        rpc: async (message) => {
          if (message.op === "request")
            return { key: "job", lease: "lease", payload: message.action };
          if (message.op === "ack") endpoint = message.host;
          if (message.op === "party") return { host: endpoint };
        },
      },
    );
    const { call } = createLocalHost(async () => machine);
    assert.equal((await call({ op: "overview" })).server.port, port);
    assert.equal((await call({ op: "overlay" })).status.port, port);
    assert.deepEqual(await call({ op: "party" }), { host: ip });
    await assert.rejects(
      call({ op: "change", map: "oa_dm1;quit" }),
      /installed map/,
    );
    online = false;
    await assert.rejects(call({ op: "party" }), /Start OpenArena/);
    assert.equal(endpoint, undefined);
  }
});

test("pilot rejects modified packages before extraction", async () => {
  await assert.rejects(
    verify(__filename, "0".repeat(64)),
    /failed verification/,
  );
});

test(
  "idle native Windows service confirms all maps and restores the initial room",
  {
    skip:
      process.platform !== "win32" || process.env.PLAYBOUND_NATIVE_LIVE !== "1",
  },
  async () => {
    const { command } = require("./native");
    const first = await command({ action: "status" });
    assert.equal(first.service, true);
    assert.equal(first.rooms[0].players, 0);
    assert.equal(first.rooms[0].state, "online");
    const room = async (action, map) =>
      (await command({ action, map })).rooms[0];
    try {
      await assert.rejects(room("map", "oa_dm2;quit"), /Invalid map/);
      for (const map of first.maps)
        assert.equal((await room("map", map)).map, map);
      assert.equal((await room("stop")).state, "stopped");
      await assert.rejects(room("map", "oa_dm2"), /Start the room first/);
    } finally {
      assert.equal(
        (await room("restart", first.rooms[0].map)).map,
        first.rooms[0].map,
      );
    }
  },
);

test("a damaged cache is replaced only after a successful verified transfer", async (t) => {
  const { ensurePackage } = require("./nativePackage");
  const fs = require("node:fs/promises"),
    path = require("node:path");
  const dir = await fs.mkdtemp(
    path.join(require("node:os").tmpdir(), "pb-test-"),
  );
  const file = path.join(dir, "package.zip");
  t.after(async () => {
    await fs.rm(file, { force: true });
    await fs.rmdir(dir);
  });
  const hash = require("node:crypto")
    .createHash("sha256")
    .update("good")
    .digest("hex");
  await fs.writeFile(file, "stale");
  await assert.rejects(
    ensurePackage(file, hash, async (tmp) => {
      await fs.writeFile(tmp, "partial");
      throw Error("network interrupted");
    }),
    /interrupted/,
  );
  await assert.rejects(
    ensurePackage(file, hash, (tmp) => fs.writeFile(tmp, "invalid")),
    /verification/,
  );
  assert.deepEqual(await fs.readdir(dir), ["package.zip"]);
  assert.equal(await fs.readFile(file, "utf8"), "stale");
  await ensurePackage(file, hash, (tmp) => fs.writeFile(tmp, "good"));
  await ensurePackage(file, hash, () =>
    assert.fail("downloaded a valid file twice"),
  );
  assert.equal(await fs.readFile(file, "utf8"), "good");
});

test("installer checks staging space before writes", async () => {
  const { ensureSpace } = require("./nativePackage");
  await assert.rejects(
    ensureSpace("D:/pilot", "C:/Program Files", async () => ({
      bavail: 1,
      bsize: 4096,
    })),
    /Free at least/,
  );
  await ensureSpace("D:/pilot", "C:/Program Files", async () => ({
    bavail: 3e6,
    bsize: 4096,
  }));
});

test("canceled Windows approval resets progress and allows a repair retry without starting a stopped room", async () => {
  let attempts = 0;
  const machine = {
    native: true,
    installed: async () => true,
    repair: async (update) => {
      update("Awaiting approval");
      if (!attempts++) throw Error("Setup was cancelled");
    },
    install: async () => assert.fail("reinstall"),
    command: async ({ action }) => {
      assert.equal(action, "status");
      return { native: true, rooms: [], maps: [], ip: "127.0.0.1" };
    },
  };
  const { call } = createLocalHost(async () => machine);
  await assert.rejects(call({ op: "repair" }), /cancelled/);
  assert.equal((await call({ op: "progress" })).progress, "");
  assert.equal((await call({ op: "repair" })).server.online, false);
  assert.equal(attempts, 2);
});

test("DDNet staging includes every map and matches the Windows installer manifest", () => {
  const { readFileSync } = require("node:fs");
  const path = require("node:path");
  const pkg = require("./nativePackage").packages.find(
    ([name]) => name === "ddnet.zip",
  );
  const manifest = readFileSync(
    path.resolve(__dirname, "../../../self-hosted/windows/Setup.cs"),
    "utf8",
  );
  const checks = Array.from(
    manifest.matchAll(/\[@"ddnet\\([^"]+)"\] = "[0-9A-F]{64}"/g),
    (match) => match[1].replaceAll("\\", "/"),
  );
  const members = pkg[3]
    .slice(2)
    .map((name) => name.slice(name.indexOf("/") + 1));
  assert.equal(pkg[4], "ddnet");
  assert.ok(members.includes("DDNet-Server.exe"));
  for (const level of require("./games.json")["teeworlds:ddnet"].maps)
    assert.ok(members.includes("data/maps/" + level + ".map"));
  assert.deepEqual(members.sort(), checks.sort());
});

test("Windows strategy downloads match every advertised strategy lobby", () => {
  const games = require("./games.json");
  const profiles = require("./windowsStrategy.json");
  assert.deepEqual(
    profiles.map((p) => p.slug).sort(),
    Object.keys(games)
      .filter((id) => games[id].mod && games[id].windows)
      .sort(),
  );
  for (const p of profiles) {
    assert.equal(p.mod, games[p.slug].mod);
    assert.equal(p.port, games[p.slug].port);
    assert.ok(games[p.slug].tcp && games[p.slug].lobby);
    assert.match(p.sha256, /^[a-f0-9]{64}$/i);
    assert.match(
      p.url,
      /^https:\/\/github\.com\/[^/]+\/[^/]+\/releases\/download\/.+\.zip$/,
    );
  }
  for (const key of ["mod", "port"])
    assert.equal(new Set(profiles.map((p) => p[key])).size, profiles.length);
});
