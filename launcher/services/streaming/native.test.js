"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs");
const net = require("node:net");
const { entry, parseReply, profile, stats, runOptions } = require("./nightjar");
const { credentials, listen, runBridge } = require("./bridge");
const { nativeStreaming, serverInfo, proof } = require("./native");
const host = crypto.randomUUID(),
  app = crypto.randomUUID(),
  client = crypto.randomUUID();

test("requires the right host version and binds the paired app to a fresh request", () => {
  const xml = `<root><RustHostVersion>8.3.1</RustHostVersion><uniqueid>${host}</uniqueid></root>`;
  assert.deepEqual(serverInfo(xml, 47989), { host, version: "8.3.1", consoleUrl: "https://localhost:47990/" });
  assert.equal(serverInfo(xml.replace("8.3.1", "8.3.0"), 47989), null);
  assert.equal(serverInfo(xml.replace(host, ""), 47989), null);
  const pair = { host, app };
  assert.equal(proof(pair, "a"), proof({ host: host.toUpperCase(), app }, "a"));
  assert.notEqual(proof(pair, "a"), proof(pair, "b"));
  assert.notEqual(proof(pair, "a"), proof({ ...pair, app: client }, "a"));
});
test("only the pinned interface and exact live PlayBound application qualify", () => {
  const result = parseReply(
    JSON.stringify({
      ok: true,
      interface: 1,
      nightjar: "8.3.1",
      live: true,
      games: [{ name: "PlayBound", uuid: app }],
    }),
  );
  assert.equal(entry(result), app);
  for (const data of [
    { ...result, nightjar: "8.3.0" },
    { ...result, interface: 2 },
    { ...result, ok: false },
  ]) {
    assert.throws(() => parseReply(JSON.stringify(data)));
  }
  assert.throws(() => entry({ ...result, live: false }));
  assert.throws(() => entry({ ...result, games: [...result.games, ...result.games] }));
  assert.throws(() => entry({ ...result, games: [{ name: "Desktop", uuid: app }] }));
  assert.throws(() => profile("--quit-after", app));
  const args = profile(host, app);
  assert.deepEqual(args.slice(-3), ["stream", host, app]);
  assert.ok(args.includes("--no-quit-after"));
  assert.equal(runOptions().shell, false);
  assert.equal(runOptions().env.PLAYBOUND_TOKEN, undefined);
});
test("summary keeps observed and requested frames separate and redacts identifiers", () => {
  const result = stats({
    host,
    game: app,
    game_name: "private",
    fps: 120,
    live: { shown_fps: 78.934, network_ms: 2 },
  });
  assert.equal(result.targetFps, 120);
  assert.equal(result.shownFps, 78.93);
  assert.equal(result.decodeMs, null);
  assert.ok(!JSON.stringify(result).includes("private"));
  assert.equal(stats({ fps: 60 }), null);
});
test(
  "Windows bridge admits one matching paired client and closes without a game process",
  { skip: process.platform !== "win32", timeout: 10000 },
  async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-bridge-"));
    const storage = {
      isEncryptionAvailable: () => true,
      encryptString: (v) => Buffer.from(v),
      decryptString: (b) => b.toString(),
    };
    const auth = credentials(dir, storage);
    const pipe = listen(auth, { client, app }, 5000);
    t.after(() => {
      pipe.close();
      fs.unlinkSync(path.join(dir, "remote-play.device"));
      fs.rmdirSync(dir);
    });
    const invalid = net.createConnection(auth.pipe);
    invalid.on("error", () => {});
    invalid.on("data", () => invalid.write(JSON.stringify({ client, app, mac: "wrong" }) + "\n"));
    await new Promise((resolve) => invalid.once("close", resolve));
    const vars = { SUNSHINE_CLIENT_UUID: client, APOLLO_APP_UUID: app, SUNSHINE_APP_NAME: "PlayBound" };
    for (const [key, value] of Object.entries(vars)) process.env[key] = value;
    t.after(() => {
      for (const key of Object.keys(vars)) delete process.env[key];
    });
    const done = new Promise((resolve) => runBridge({ getPath: () => dir, exit: resolve }, storage));
    const result = await pipe.ready;
    assert.equal(result.client, client);
    assert.equal(result.app, app);
    pipe.close();
    assert.equal(await done, 0);
  },
);
test("guest URLs require HTTPS, correct private token shape, explicit confirmation", async () => {
  const calls = [];
  const api = nativeStreaming({
    app: { getPath: () => "." },
    shell: { openExternal: async (href) => calls.push(href) },
    dialog: { showMessageBox: async () => ({ response: 1 }) },
  });
  for (const url of [
    "file:///guest",
    "https://example.com/guest#short",
    "https://example.com/login#1234",
    "http://example.com/guest/#" + "a".repeat(32),
  ]) {
    await assert.rejects(api.command("guest", { url }));
  }
  const link = "https://example.invalid:47991/guest/#" + "1".repeat(32);
  await api.command("guest", { url: link });
  assert.deepEqual(calls, [link]);
});
test(
  "multiple paired PCs stay separate across accounts and can be forgotten individually",
  { skip: process.platform !== "win32" },
  async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-pair-test-"));
    const file = path.join(dir, "stream-pairs.dat");
    t.after(() => {
      if (fs.existsSync(file)) fs.unlinkSync(file);
      fs.rmdirSync(dir);
    });
    const peers = [host, client].map((deviceId) => ({ deviceId, platform: "windows", name: "Test PC" }));
    const storage = {
      isEncryptionAvailable: () => true,
      encryptString: (v) => Buffer.from(v),
      decryptString: (b) => b.toString(),
    };
    let account = "one";
    const api = nativeStreaming({
      app: { getPath: () => dir, isPackaged: true },
      storage,
      settings: () => ({ localLibraryUser: account, launcherToken: "test" }),
      dialog: { showMessageBox: async () => ({ response: 1 }) },
      devices: async () => peers,
      register: async () => {},
      ownerBusy: () => false,
    });
    const nj = require("./nightjar");
    t.mock.method(nj, "bind", async (id) => ({ host: id, app, fingerprint: "test" }));
    t.mock.method(nj, "prepare", async () => "fake");
    for (const deviceId of [host, client]) await api.command("bind", { deviceId, host: deviceId });
    assert.equal((await api.prepare(host)).binding.host, host);
    account = "two";
    assert.equal(api.roles().nightjarClient, false);
    await assert.rejects(api.prepare(host));
    account = "one";
    await api.command("forget", { deviceId: client });
    await assert.rejects(api.prepare(client));
    assert.equal((await api.prepare(host)).binding.host, host);
  },
);
test("legacy media paths are absent from the active launcher", () => {
  const read = (name) => fs.readFileSync(path.resolve(__dirname, "../..", name), "utf8");
  assert.doesNotMatch(
    read("renderer/views/couch.js"),
    /addTrack\(|getDisplayMedia|captureStream|hostDisplayStream/,
  );
  assert.doesNotMatch(read("renderer/views/friends.js"), /ensureHostDisplayStream|pushHostDisplayToPeers/);
  assert.match(read("main.js"), /await playLocalGame\(row\.gameSlug,/);
  assert.doesNotMatch(read("main.js"), /openCouchGameViewWindow|couchGameViewWin/);
});
