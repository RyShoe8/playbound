"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), fsp = require("node:fs/promises"), path = require("node:path"), os = require("node:os"), vm = require("node:vm");
const { DatabaseSync } = require("node:sqlite");
const { createSaveData } = require("../SaveData");
const { createCloudSaves } = require("../CloudSaves");

test("actual Luanti local/cloud IPC uses sanitized adapter and preserves live credentials", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-luanti-ipc-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  // Synthetic executable only. Production hash proof has its own independent tests.
  t.mock.method(require("../luantiPortableIdentity"), "assertReviewedExecutable", () => {});
  for (const dir of ["bin", "builtin", "worlds/one", "games/test/mods/base"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
  for (const file of ["bin/luanti.exe", "builtin/init.lua", "games/test/game.conf", "games/test/mods/base/init.lua"]) fs.writeFileSync(path.join(root, file), "synthetic");
  fs.writeFileSync(path.join(root, "games/test/mods/base/mod.conf"), "name = base\n");
  const world = path.join(root, "worlds/one"), database = path.join(world, "map.sqlite");
  const metadata = "gameid = test\nbackend = sqlite3\nplayer_backend = sqlite3\nmod_storage_backend = sqlite3\nauth_backend = sqlite3\ncreative_mode = true\n";
  fs.writeFileSync(path.join(world, "world.mt"), metadata);
  fs.writeFileSync(path.join(world, "auth.sqlite"), "PRIVATE_AUTH_SENTINEL");
  fs.writeFileSync(path.join(world, "minetest.conf"), "password=PRIVATE_AUTH_SENTINEL");
  for (const name of require("../luantiWorldSaves").DATABASES) {
    const db = new DatabaseSync(path.join(world, name)); db.exec("CREATE TABLE progress(value TEXT); INSERT INTO progress VALUES ('original')"); db.close();
  }
  const foreignWorld = path.join(root, "worlds/other-edition");
  fs.cpSync(world, foreignWorld, { recursive: true });
  fs.cpSync(path.join(root, "games/test"), path.join(root, "games/other"), { recursive: true });
  fs.writeFileSync(path.join(foreignWorld, "world.mt"), metadata.replace("gameid = test", "gameid = other"));
  const otherDb = new DatabaseSync(path.join(foreignWorld, "map.sqlite"));
  otherDb.exec("UPDATE progress SET value='other-edition-progress'"); otherDb.close();
  const treeBytes = dir => Object.fromEntries(fs.readdirSync(dir, { recursive: true }).filter(name => fs.statSync(path.join(dir, name)).isFile())
    .map(name => [name, fs.readFileSync(path.join(dir, name)).toString("base64")]));
  const foreignBefore = treeBytes(foreignWorld);
  const change = value => { const db = new DatabaseSync(database); db.prepare("UPDATE progress SET value=?").run(value); db.close(); };
  const read = () => { const db = new DatabaseSync(database, { readOnly: true }); try { return db.prepare("SELECT value FROM progress").get().value; } finally { db.close(); } };
  const wave = require("../../../platform/scripts/catalog-waves/cloud-completion-G3-luanti.requires-launcher.json");
  const fixes = wave.operations.find(op => op.kind === "game").set["launcherInstall.fixes"];
  const context = { platform: "win32", executable: path.join(root, "bin/luanti.exe"), launchArgs: ["--gameid", "test"], fixes };
  const saveData = createSaveData({ snapshotRoot: path.join(root, "snapshots") });
  const objects = new Map(); let remoteId, settings = { launcherToken: "synthetic" }, refreshes = 0, running = false;
  let archiveCount = 0, extractCount = 0, downloadCount = 0, releaseUpload, reachedUpload;
  const uploading = new Promise(resolve => { reachedUpload = resolve; });
  const uploadGate = new Promise(resolve => { releaseUpload = resolve; });
  const guard = require("../saveOperationGuard").createSaveOperationGuard({ isRunning: () => running });
  const response = body => ({ ok: true, status: 200, json: async () => body });
  const cloudSaves = createCloudSaves({ saveData, fsp, path, apiBase: () => "https://api.invalid", tempDir: () => root,
    authedFetch: async (url, init = {}) => {
      if (init.method === "POST") { remoteId = JSON.parse(init.body).snapshotId; return response({ uploadUrl: `https://storage.invalid/${remoteId}` }); }
      if (url.includes("/download")) return response({ downloadUrl: `https://storage.invalid/${remoteId}`, snapshotId: remoteId });
      return response({ snapshots: remoteId ? [{ snapshotId: remoteId, uploadedAt: new Date().toISOString() }] : [] });
    },
    zipDir: async (source, dest) => {
      archiveCount++;
      const files = {};
      for (const name of fs.readdirSync(source, { recursive: true })) if (fs.statSync(path.join(source, name)).isFile()) files[name] = fs.readFileSync(path.join(source, name)).toString("base64");
      assert.ok(Object.keys(files).every(name => !/auth.sqlite|minetest.conf/.test(name)));
      assert.ok(Object.values(files).every(value => !Buffer.from(value, "base64").includes("PRIVATE_AUTH_SENTINEL")));
      await fsp.writeFile(dest, JSON.stringify(files));
    },
    unzip: async (source, dest) => {
      extractCount++;
      for (const [name, value] of Object.entries(JSON.parse(await fsp.readFile(source, "utf8")))) {
        await fsp.mkdir(path.dirname(path.join(dest, name)), { recursive: true }); await fsp.writeFile(path.join(dest, name), Buffer.from(value, "base64"));
      }
    },
  });
  t.mock.method(global, "fetch", async (url, init = {}) => {
    if (init.method === "PUT") { objects.set(url, Buffer.from(init.body)); reachedUpload(); await uploadGate; return { ok: true }; }
    downloadCount++;
    return { ok: objects.has(url), status: 200, arrayBuffer: async () => objects.get(url) };
  });
  const handlers = new Map(), source = fs.readFileSync(path.resolve(__dirname, "../../main.js"), "utf8");
  const start = source.indexOf("function saveContextFor(slug, editionSlug, launchInputs)");
  const runtime = {
    require: name => name.endsWith("saveCatalogRefresh") ? { createSaveCatalogRefresh: () => async () => { refreshes++; } }
      : name.endsWith("probeWindowsImages") ? { probeWindowsImages: () => ({ certain: true, running: false }) }
      : name.endsWith("saveReporting") ? { createSaveReporter: () => (_name, handler) => handler } : require(path.resolve(__dirname, "../..", name)),
    saveData, cloudSaves, saveLocations: require("../saveLocations"), loadSettings: () => settings, saveSettings: value => { settings = value; }, shell: { openPath() {} },
    buildSaveContext: () => context, catalogEntry: () => ({ fixes }), catalogFixes: require("../launchFixes/catalogFixes"), telemetry: {}, console,
    ensureCatalogEntry() {}, resolveEditionForInstall() {}, loadState() {}, saveState() {}, ensureGameInstallRecord() {},
    app: { getPath: () => root }, requireTrustedIpc() {}, DEFAULT_EDITION_SLUG: "official",
    activeLaunches: { has: () => running }, probeImagesRunning: () => ({ certain: true, running: false }),
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) }, saveOperationGuard: guard,
  };
  vm.createContext(runtime);
  vm.runInContext(source.slice(start, source.indexOf('ipcMain.handle("uninstall-mod"', start)), runtime);
  const call = (name, id) => handlers.get(`saves-${name}`)(null, "luanti", "official", id);
  const snapshot = await call("snapshot"); assert.equal(snapshot.status, "captured");
  assert.equal(fs.existsSync(path.join(snapshot.dir, "other-edition")), false, "local snapshot must isolate actual --gameid");
  change("newer"); await call("restore", snapshot.id); assert.equal(read(), "original");
  assert.equal((await call("list")).supported, true);
  const pendingUpload = call("upload");
  await uploading;
  // One slug-level guard covers the base and all five Luanti edition recipes.
  const editions = ["official", ...wave.operations.filter(op => op.kind === "edition").map(op => op.key.split("/").at(-1))];
  assert.equal(editions.length, 6);
  for (const edition of editions) await assert.rejects(handlers.get("saves-snapshot")(null, "luanti", edition), { code: "SAVE_OPERATION_BUSY" });
  assert.throws(() => guard.beginLaunch("luanti"), { code: "SAVE_OPERATION_BUSY" });
  releaseUpload();
  const uploaded = await pendingUpload; assert.equal(uploaded.status, "uploaded");
  assert.equal(objects.size, 1);
  const remoteFiles = JSON.parse([...objects.values()][0].toString("utf8"));
  const remoteNames = Object.keys(remoteFiles).map(name => name.replaceAll("\\", "/"));
  assert.ok(remoteNames.includes("one/map.sqlite"));
  assert.ok(remoteNames.includes("one/world.mt"));
  assert.ok(remoteNames.every(name => !name.startsWith("other-edition/")), "remote snapshot must isolate actual --gameid");
  assert.ok(remoteNames.every(name => !/auth\.sqlite|minetest\.conf/.test(name)));
  assert.ok(Object.values(remoteFiles).every(value => !Buffer.from(value, "base64").includes("PRIVATE_AUTH_SENTINEL")));
  // Remove the local upload cache: restore must use downloaded remote bytes.
  fs.rmSync(path.join(saveData.gameRoot("luanti", "official"), uploaded.snapshotId), { recursive: true, force: true });
  change("newest"); await call("download", uploaded.snapshotId); assert.equal(read(), "original");
  assert.deepEqual([archiveCount, downloadCount, extractCount], [1, 1, 1]);
  assert.equal((await call("sync-status")).supported, true);
  assert.equal(fs.readFileSync(path.join(world, "auth.sqlite"), "utf8"), "PRIVATE_AUTH_SENTINEL");
  assert.equal(fs.readFileSync(path.join(world, "world.mt"), "utf8"), metadata);
  assert.equal(fs.readFileSync(path.join(world, "minetest.conf"), "utf8"), "password=PRIVATE_AUTH_SENTINEL");
  assert.equal(refreshes, 4);
  assert.deepEqual(treeBytes(foreignWorld), foreignBefore, "other edition remains byte-identical after local/cloud restores");
  // A remote archive cannot smuggle another game's world into this edition.
  const hostileFiles = { ...remoteFiles };
  for (const name of [...require("../luantiWorldSaves").DATABASES, "world.mt"]) {
    hostileFiles[`other-edition/${name}`] = fs.readFileSync(path.join(foreignWorld, name)).toString("base64");
  }
  objects.set(`https://storage.invalid/${uploaded.snapshotId}`, Buffer.from(JSON.stringify(hostileFiles)));
  change("keep-selected-progress");
  const selectedBefore = treeBytes(world);
  await assert.rejects(call("download", uploaded.snapshotId), /Luanti/i);
  assert.deepEqual(treeBytes(world), selectedBefore, "foreign incoming world must reject before selected world mutation");
  assert.deepEqual(treeBytes(foreignWorld), foreignBefore, "foreign incoming world must not mutate other edition");
  runtime.launchContext = { ...context, launchArgs: [...context.launchArgs, "--name", "SyntheticPlayer"] };
  await vm.runInContext('saveOperations.captureLaunch("luanti", "official", launchContext)', runtime);
  const afterPlay = await vm.runInContext('saveOperations.afterPlay("luanti", "official")', runtime);
  assert.equal(afterPlay.status, "captured", "actual dynamic name must not break prelaunch/exit binding");
  running = true; await assert.rejects(call("restore", snapshot.id), { code: "SAVE_GAME_RUNNING" }); assert.equal(read(), "keep-selected-progress");
});
