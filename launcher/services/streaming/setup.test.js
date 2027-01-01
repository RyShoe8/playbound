"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { randomUUID, createHash } = require("node:crypto");
const setup = require("./setup");
const nj = require("./nightjar");
const bridge = require("./bridge");
const { nativeStreaming, proof } = require("./native");
const win = { skip: process.platform !== "win32" };
function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-setup-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test("only accept the pinned installer, blocking redirects off GitHub, short and oversized downloads", async (t) => {
  const dir = temp(t);
  const spec = { ...setup.releases.host, size: 3, sha: createHash("sha256").update("abc").digest("hex") };
  const get = (file, request) =>
    setup.download(spec, path.join(dir, file), () => {}, AbortSignal.timeout(5000), request);
  await get("ok", async (url) =>
    url === spec.url ? Response.redirect("https://release-assets.githubusercontent.com/ok") : new Response("abc"),
  );
  assert.equal(fs.readFileSync(path.join(dir, "ok"), "utf8"), "abc");
  for (const data of ["a", "abcd", "bad"])
    await assert.rejects(
      get(data, async () => new Response(data)),
      /verification|size/,
    );
  await assert.rejects(
    get("redirect", async () => Response.redirect("https://github.com.example.org/download")),
    /GitHub/,
  );
});
test(
  "standard profile helper preserves existing apps, backs up, refuses duplicates and custom paths",
  win,
  (t) => {
    const dir = temp(t);
    const folder = path.join(dir, "Butterpollo", "config");
    fs.mkdirSync(folder, { recursive: true });
    const file = path.join(folder, "apps.json");
    const entry = {
      uuid: setup.appId("sample"),
      name: "PlayBound",
      cmd: '"C:\\Friends\\O\\\'Neil\\PlayBound.exe" --playbound-stream',
    };
    function add() {
      const script = setup
        .applicationScript(entry, 47989)
        .replace("[Environment]::GetFolderPath('CommonApplicationData')", "$env:PB_PROFILE");
      assert.ok(script.includes("$env:PB_PROFILE"));
      execFileSync(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")],
        { env: { ...nj.runOptions().env, PB_PROFILE: dir }, windowsHide: true, stdio: "pipe" },
      );
    }
    add();
    assert.deepEqual(JSON.parse(fs.readFileSync(file)).apps, [entry]);
    const before = '{"apps":[{"name":"Desktop","cmd":null}],"other":9007199254740993}';
    fs.writeFileSync(file, before);
    add();
    const after = fs.readFileSync(file, "utf8");
    assert.ok(after.includes("9007199254740993"));
    assert.deepEqual(JSON.parse(after).apps, [entry, { name: "Desktop", cmd: null }]);
    const backup = fs.readdirSync(folder).find((f) => f.endsWith(".bak"));
    assert.equal(fs.readFileSync(path.join(folder, backup), "utf8"), before);
    add();
    assert.equal(fs.readFileSync(file, "utf8"), after);
    fs.writeFileSync(file, JSON.stringify({ apps: [{ ...entry, cmd: "do not overwrite" }] }));
    assert.throws(add);
    assert.equal(JSON.parse(fs.readFileSync(file)).apps[0].cmd, "do not overwrite");
    fs.writeFileSync(file, before);
    fs.writeFileSync(path.join(folder, "sunshine.conf"), "file_apps = other.json");
    assert.throws(add);
    assert.equal(fs.readFileSync(file, "utf8"), before);
  },
);
function fixture(t) {
  const dir = temp(t);
  const id = randomUUID(),
    deviceId = randomUUID(),
    host = randomUUID();
  const info = { host, consoleUrl: "https://localhost:47990/" };
  const storage = {
    isEncryptionAvailable: () => true,
    encryptString: (s) => Buffer.from(s),
    decryptString: (b) => b.toString(),
  };
  const approve = { response: 1 };
  const probe = async () => info;
  fs.writeFileSync(path.join(dir, "Local State"), JSON.stringify({ os_crypt: { encrypted_key: "test" } }));
  const api = nativeStreaming({
    app: { getPath: () => dir, isPackaged: true },
    selfId: () => id,
    storage,
    probe,
    settings: () => ({ launcherToken: "test", localLibraryUser: "one" }),
    dialog: { showMessageBox: async () => approve },
    ownerBusy: () => false,
    register: async () => {},
    shell: { openExternal: async () => {} },
    devices: async () => [{ deviceId, platform: "windows", name: "Laptop" }],
  });
  return { api, deviceId, host, id, approve };
}
test(
  "first real game verifies the selected host, entry and client before remembering, then reuses the pair",
  win,
  async (t) => {
    const { api, deviceId, host, id, approve } = fixture(t);
    const app = setup.appId(id),
      client = randomUUID();
    t.mock.method(setup, "addApplication", async (device) => setup.appId(device));
    const request = {
      clientDeviceId: deviceId,
      requestKey: "request",
      targetProof: proof({ host, app }, "request"),
    };
    const ticket = { request };
    await api.command("setupHost", { deviceId });
    assert.equal(api.roles().rubylightHost, true);
    await assert.rejects(api.preflight({ ...request, targetProof: "wrong" }, ticket), /HOST_NOT_PAIRED/);
    await api.preflight(request, ticket);
    let entry = randomUUID(),
      expected;
    t.mock.method(bridge, "listen", (_, binding) => {
      expected = binding;
      return { ready: Promise.resolve({ app: entry, client, socket: { once() {}, destroyed: false } }) };
    });
    await assert.rejects(
      api.accept(ticket, () => {}),
      /HOST_NOT_PAIRED/,
    );
    entry = app;
    approve.response = 0;
    await assert.rejects(
      api.accept(ticket, () => {}),
      /HOST_NOT_PAIRED/,
    );
    approve.response = 1;
    await api.accept(ticket, () => {});
    assert.equal(expected, null);
    approve.response = 0;
    await api.accept(ticket, () => {});
    assert.equal(expected.client, client);
    await api.command("forget", { deviceId });
    assert.equal(api.hostReady(deviceId), false);
  },
);
test("automatic discovery matches by entry ID even with duplicate PC names, never by order", win, async (t) => {
  const { api, host, deviceId } = fixture(t);
  t.mock.method(nj, "executable", () => "Nightjar.exe");
  t.mock.method(nj, "discover", async () => [
    { id: randomUUID(), name: "Laptop" },
    { id: host, name: "Laptop" },
  ]);
  t.mock.method(nj, "bind", async (id) => ({ host: id, app: id === host ? setup.appId(deviceId) : randomUUID() }));
  t.mock.method(nj, "prepare", async () => "Nightjar.exe");
  assert.ok((await api.command("connect", { deviceId })).linked);
  assert.equal((await api.prepare(deviceId)).binding.host, host);
});
test("declining install or cancelling pairing never binds or launches", win, async (t) => {
  const { api, approve, deviceId } = fixture(t);
  t.mock.method(nj, "executable", () => {
    throw Error("missing");
  });
  const install = t.mock.method(setup, "install", async () => {});
  approve.response = 0;
  assert.ok((await api.command("connect", { deviceId })).cancelled);
  assert.equal(install.mock.callCount(), 0);
  approve.response = 1;
  t.mock.method(nj, "discover", async () => []);
  t.mock.method(nj, "openPairing", async () => api.command("cancelSetup"));
  assert.ok((await api.command("connect", { deviceId })).cancelled);
  assert.equal(install.mock.callCount(), 1);
  assert.equal(api.roles().nightjarClient, false);
});
