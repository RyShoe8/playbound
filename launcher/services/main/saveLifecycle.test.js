"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { verifiedSaveLaunch, currentSaveLaunchArgs } = require("../saveLaunchContext");
const { createSaveOperations } = require("../saveOperations");
const { createSaveData } = require("../SaveData");
const { createSaveCatalogRefresh } = require("../saveCatalogRefresh");
const locations = require("../saveLocations");
const { mergeFixes } = require("../launchFixes/catalogFixes");
const source = fs.readFileSync(path.join(__dirname, "processes.js"), "utf8").replace(/\r\n/g, "\n");
function extract(name) {
  const start = source.indexOf(`function ${name}(`);
  return (source.slice(start - 6, start) === "async " ? "async " : "") + source.slice(start, source.indexOf("\n}", start) + 2);
}
function fixture(t, cloudSaves = {}, settings = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-main-save-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const directory = path.join(root, "game/appdata/savedgames");
  const executable = path.join(root, "game/bins/XR_3DA.exe");
  fs.mkdirSync(path.dirname(executable), { recursive: true }); fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(executable, "synthetic marker");
  fs.copyFileSync(path.join(__dirname, "../fixtures/lost-alpha-14007-fsgame.ltx"), path.join(root, "game/fsgame.ltx"));
  const fixes = structuredClone(require("../../../platform/scripts/catalog-waves/cloud-completion-lost-alpha.json").operations[0].set["launcherInstall.fixes"]);
  let state = { fixture: { editionSlug: "summary-other", editions: {
    enhanced: { exe: executable, dir: path.join(root, "game"), editionFixes: fixes, launchArgs: [] },
  } } };
  let entry = {};
  let remote = { installConfig: { playbound_installer: { fixes } } };
  let offline = false;
  const logs = [];
  const runtime = { loadState: () => structuredClone(state), ensureGameInstallRecord: value => value,
    DEFAULT_EDITION_SLUG: "official", path, fs, process, verifiedSaveLaunch, currentSaveLaunchArgs,
    app: { getPath: () => root }, console: { log: (...args) => logs.push(args), warn: (...args) => logs.push(args) } };
  vm.createContext(runtime); vm.runInContext(extract("saveContextFor") + "\n" + extract("snapshotSavesAfterPlay"), runtime);
  const contextFor = (slug, edition, launchInputs) => runtime.saveContextFor(slug, edition, { entry, launchInputs, platform: "win32" });
  locations.setCatalogResolver((_slug, context) => mergeFixes(entry.fixes, context.editionFixes));
  t.after(() => locations.setCatalogResolver(() => null));
  const operations = createSaveOperations({ saveData: createSaveData({ snapshotRoot: path.join(root, "history") }), cloudSaves, contextFor,
    loadSettings: () => settings, saveSettings(next) { Object.assign(settings, next); } });
  const refresh = createSaveCatalogRefresh({
    ensureCatalogEntry: async () => entry,
    resolveEditionForInstall: async () => { if (offline) throw new Error("synthetic offline"); return remote; },
    loadState: runtime.loadState, saveState: next => { state = next; }, ensureGameInstallRecord: value => value,
  });
  return { root, directory, executable, fixes, operations, contextFor, runtime, refresh, logs,
    remote: value => { remote = value; }, entry: value => { entry = value; }, offline: () => { offline = true; },
    info: () => state.fixture.editions.enhanced };
}

test("real processes context builds current args and routes after-play using tracked edition", async t => {
  const f = fixture(t);
  fs.writeFileSync(path.join(f.directory, "slot.sav"), "progress");
  const context = f.contextFor("fixture", "enhanced", { executable: f.executable, args: [], cwd: path.dirname(path.dirname(f.executable)) });
  assert.ok(context.verifiedLaunch);
  await f.operations.captureLaunch("fixture", "enhanced", context);
  const calls = [];
  await f.runtime.snapshotSavesAfterPlay("fixture", "enhanced", f.operations, (name, fn) => async (...args) => {
    calls.push([name, ...args.slice(1)]); return fn(...args);
  });
  assert.deepEqual(calls, [["after-play", "fixture", "enhanced"]]);
  assert.equal((await f.operations.list("fixture", "enhanced")).snapshots.length, 1);
  assert.equal(f.logs.some(args => String(args[0]).includes("failed")), false);
  await f.operations.captureLaunch("fixture", "enhanced", context);
  f.info().launchArgs = ["-fsltx", "custom.ltx"];
  assert.equal(f.contextFor("fixture", "enhanced").verifiedLaunch, null);
  await assert.rejects(f.operations.afterPlay("fixture", "enhanced"), /root changed/);
  assert.equal(f.contextFor("fixture", "missing").executable, null);
});

for (const removal of ["false", "deleted"]) {
  test(`manual refresh applies ${removal} edition recipe before first restore and retains revocation offline`, async t => {
    const f = fixture(t);
    fs.writeFileSync(path.join(f.directory, "slot.sav"), "original");
    const snapshot = await f.operations.snapshot("fixture", "enhanced");
    fs.writeFileSync(path.join(f.directory, "slot.sav"), "keep live progress");
    f.remote({ installConfig: { playbound_installer: removal === "false" ? { fixes: { saves: false } } : {} } });
    await f.refresh("fixture", "enhanced");
    assert.deepEqual(f.info().editionFixes, removal === "false" ? { saves: false } : null);
    await assert.rejects(f.operations.restore("fixture", "enhanced", snapshot.id), /No save folder/);
    f.offline(); await f.refresh("fixture", "enhanced");
    await assert.rejects(f.operations.restore("fixture", "enhanced", snapshot.id), /No save folder/);
    assert.equal(fs.readFileSync(path.join(f.directory, "slot.sav"), "utf8"), "keep live progress");
  });
}

test("virtual edition inherits current base; offline verified override remains usable", async t => {
  const f = fixture(t);
  fs.writeFileSync(path.join(f.directory, "slot.sav"), "progress");
  f.offline(); await f.refresh("fixture", "enhanced");
  assert.equal((await f.operations.snapshot("fixture", "enhanced")).status, "captured");
  // Exercise an online virtual row separately with the same real refresher.
  const state = { fixture: { editions: { official: { ...f.info() } } } };
  const refresh = createSaveCatalogRefresh({ ensureCatalogEntry: async () => ({ fixes: f.fixes }),
    resolveEditionForInstall: async () => ({ virtual: true, installConfig: { playbound_installer: {} } }),
    loadState: () => state, saveState() {}, ensureGameInstallRecord: value => value });
  await refresh("fixture", "official");
  assert.equal(state.fixture.editions.official.editionFixes, null);
  assert.deepEqual(mergeFixes(f.fixes, state.fixture.editions.official.editionFixes), f.fixes);
});

test("missing catalog/argv cannot invent a verified manual context", () => {
  const executable = path.resolve("package/bins/XR_3DA.exe");
  const inputs = { slug: "fixture", editionSlug: "official", executable, platform: "win32", info: {} };
  assert.equal(verifiedSaveLaunch(inputs), null);
  assert.equal(verifiedSaveLaunch({ ...inputs, entry: {}, launchInputs: { executable } }), null);
  assert.ok(verifiedSaveLaunch({ ...inputs, entry: {} }), "known Play defaults explicitly resolve to empty args");
  assert.equal(verifiedSaveLaunch({ ...inputs, entry: { launchArgs: ["-fsltx", "custom"] } }), null);
});

test("summary-only legacy install keeps its override without leaking it to another edition", () => {
  const fixes = { saves: false };
  const summary = { exe: path.resolve("legacy/game.exe"), dir: path.resolve("legacy"), editionSlug: "enhanced", editionFixes: fixes, launchArgs: ["legacy-arg"] };
  const runtime = { loadState: () => ({ legacy: summary }), ensureGameInstallRecord: game => ({ ...game, editions: { enhanced: { exe: game.exe, dir: game.dir } } }),
    DEFAULT_EDITION_SLUG: "official", path, fs, process, verifiedSaveLaunch, currentSaveLaunchArgs, app: { getPath: () => path.resolve("synthetic") } };
  vm.createContext(runtime); vm.runInContext(extract("saveContextFor"), runtime);
  const context = runtime.saveContextFor("legacy", "enhanced", { entry: {} });
  assert.deepEqual(context.editionFixes, fixes);
  assert.deepEqual(context.launchArgs, ["legacy-arg"]);
  assert.equal(context.installDir, summary.dir);
  const other = runtime.saveContextFor("legacy", "official", { entry: {} });
  assert.equal(other.executable, null);
  assert.equal(other.editionFixes, undefined);
  assert.equal(other.installDir, null);
});

test("after play uploads changed files once and preserves a newer remote or switched account", async t => {
  let uploaded = 0;
  let remoteId;
  const settings = { launcherToken: "fixture" };
  const f = fixture(t, {
    listRemote: async () => remoteId ? [{ snapshotId: remoteId }] : [],
    async upload(slug, edition, dir, options) {
      options.assertCurrent();
      remoteId = options.capturedSnapshot.id;
      assert.ok(fs.existsSync(path.join(options.capturedSnapshot.dir, "slot.sav")));
      uploaded++;
      return { status: "uploaded", snapshotId: remoteId };
    },
  }, settings);
  const capture = () => f.operations.captureLaunch("fixture", "enhanced", f.contextFor("fixture", "enhanced", {
    executable: f.executable, args: [], cwd: path.dirname(path.dirname(f.executable)),
  }));
  const exit = () => f.operations.afterPlay("fixture", "enhanced");
  const file = path.join(f.directory, "slot.sav");
  fs.writeFileSync(file, "first");
  await capture(); assert.equal((await exit()).cloudStatus, "uploaded");
  await capture(); assert.equal((await exit()).cloudStatus, "unchanged");
  fs.writeFileSync(file, "later");
  await capture(); assert.equal((await exit()).cloudStatus, "uploaded");
  remoteId = "another-device";
  fs.writeFileSync(file, "other");
  await capture(); assert.equal((await exit()).cloudStatus, "conflict");
  await capture(); settings.launcherToken = "second-user";
  assert.equal((await exit()).status, "captured");
  assert.equal(uploaded, 2);
});
