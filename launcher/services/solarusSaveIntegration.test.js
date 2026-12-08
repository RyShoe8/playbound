"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const vm = require("node:vm");
const Module = require("node:module");
const { createSaveData } = require("./SaveData");
const { createSaveOperations } = require("./saveOperations");
const launchFixes = require("./launchFixes");
const slug = "the-legend-of-zelda-mystery-of-solarus-dx";
const sha = data => crypto.createHash("sha256").update(data).digest("hex");
const tree = files => sha(Object.keys(files).sort().map(n => `${n}\0${sha(files[n])}\n`).join(""));
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-solarus-ops-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const install = path.join(root, "install"), home = path.join(root, "home");
  fs.mkdirSync(path.join(install, "data"), { recursive: true });
  const engine = { "solarus-run.exe": "synthetic runner", "libsolarus.dll": "synthetic engine" };
  const quest = { "quest.dat": 'quest{\nwrite_dir = "zsdx",\n}\n', "main.lua": "-- synthetic quest" };
  for (const [n, b] of Object.entries(engine)) fs.writeFileSync(path.join(install, n), b);
  for (const [n, b] of Object.entries(quest)) fs.writeFileSync(path.join(install, "data", n), b);
  const rule = { version: 1, platform: "win32", executableSha256: sha(engine["solarus-run.exe"]), runtimeTreeSha256: tree(engine), questTreeSha256: tree(quest), questDatSha256: sha(quest["quest.dat"]), writeDir: "zsdx" };
  t.mock.method(os, "userInfo", () => ({ homedir: home })); // Never touch the user's save directory.
  const live = path.join(home, ".solarus/zsdx"); fs.mkdirSync(live, { recursive: true });
  fs.writeFileSync(path.join(live, "save1.dat"), "original slot");
  fs.writeFileSync(path.join(live, "settings.dat"), "local settings");
  const executable = path.join(install, "solarus-run.exe");
  const context = { platform: "win32", executable, installDir: install,
    nativeSaveLaunch: { platform: "win32", executable, installDir: install, cwd: install, args: ["-suspend-unfocused=no", path.join(install, "data")] },
    fixes: { saves: { win32: { path: { directory: { requires: "solarus-root", path: rule }, files: ["save1.dat", "save2.dat", "save3.dat"] }, verified: "Synthetic integration; not gameplay tested" } } } };
  let running = false, beforeRestore = () => {};
  const sd = createSaveData({ snapshotRoot: path.join(root, "snapshots") });
  const operations = createSaveOperations({ saveData: { ...sd, restore(...args) { beforeRestore(); return sd.restore(...args); } }, cloudSaves: {},
    contextFor: () => context, loadSettings: () => ({}), saveSettings: () => {},
    assertNativeSaveClosed: () => { if (running) throw new Error("Game running"); } });
  return { root, install, live, context, operations, running: value => { running = value; }, beforeRestore: callback => { beforeRestore = callback; } };
}
test("main derives manual Solarus quest arguments with the real launch resolver; final launch inputs win", t => {
  const f = fixture(t);
  const source = fs.readFileSync(path.join(__dirname, "../main.js"), "utf8");
  const start = source.indexOf("function saveContextFor(slug, editionSlug, launchInputs)");
  const end = source.indexOf("function assertLuantiWorldsClosed", start);
  assert.ok(start > 0 && end > start);
  const runtime = { catalogEntry: () => ({}), launchFixes,
    buildSaveContext: (_slug, _edition, { launchInputs }) => ({ executable: f.context.executable, installDir: f.install, launchArgs: launchInputs?.args || [] }),
    saveLocations: { nativeSaveRuleFor: () => ({ requires: "solarus-root" }), effectiveRetroArchRuleFor: () => null },
    GameLauncher: { resolveWorkingDirectory: () => f.install }, app: { getPath: () => f.root }, process: { platform: "win32", env: {} } };
  vm.createContext(runtime); vm.runInContext(source.slice(start, end), runtime);
  const manual = runtime.saveContextFor(slug, "official").nativeSaveLaunch;
  assert.deepEqual(Array.from(manual.args), ["-suspend-unfocused=no", path.join(f.install, "data")]);
  assert.equal(manual.installDir, f.install);
  const actual = runtime.saveContextFor(slug, "official", { args: ["actual-final-args"], cwd: f.root }).nativeSaveLaunch;
  assert.deepEqual(Array.from(actual.args), ["actual-final-args"]); assert.equal(actual.cwd, f.root);
  fs.unlinkSync(path.join(f.install, "data/quest.dat"));
  assert.equal(runtime.saveContextFor(slug, "official").nativeSaveLaunch.args, null);
});
test("SaveOperations capture/restore uses fixed slots and preserves settings", { skip: process.platform !== "win32" }, async t => {
  const f = fixture(t);
  await f.operations.captureLaunch(slug, "official");
  const snapshot = await f.operations.afterPlay(slug, "official");
  assert.equal(snapshot.status, "captured"); assert.equal(snapshot.files, 1);
  fs.writeFileSync(path.join(f.live, "save1.dat"), "changed");
  await f.operations.restore(slug, "official", snapshot.id);
  assert.equal(fs.readFileSync(path.join(f.live, "save1.dat"), "utf8"), "original slot");
  assert.equal(fs.readFileSync(path.join(f.live, "settings.dat"), "utf8"), "local settings");
});
test("running game or runtime change between preparation and restore prevents mutation", { skip: process.platform !== "win32" }, async t => {
  const f = fixture(t);
  const snapshot = await f.operations.snapshot(slug, "official");
  fs.writeFileSync(path.join(f.live, "save1.dat"), "destination retained");
  f.beforeRestore(() => f.running(true));
  await assert.rejects(f.operations.restore(slug, "official", snapshot.id));
  assert.equal(fs.readFileSync(path.join(f.live, "save1.dat"), "utf8"), "destination retained");
  f.running(false); f.beforeRestore(() => fs.appendFileSync(path.join(f.install, "libsolarus.dll"), "changed"));
  await assert.rejects(f.operations.restore(slug, "official", snapshot.id), { code: "SAVE_ROOT_CHANGED" });
  assert.equal(fs.readFileSync(path.join(f.live, "save1.dat"), "utf8"), "destination retained");
});
test("recipe removal and unknown quest arguments cannot retain a previous launch binding", { skip: process.platform !== "win32" }, async t => {
  const f = fixture(t);
  await f.operations.captureLaunch(slug, "official");
  f.context.nativeSaveLaunch.args.push("-lua-console=yes");
  await assert.rejects(f.operations.afterPlay(slug, "official"), { code: "SAVE_ROOT_CHANGED" });
  f.context.nativeSaveLaunch.args.pop(); await f.operations.captureLaunch(slug, "official");
  f.context.fixes.saves = false;
  assert.equal((await f.operations.afterPlay(slug, "official")).status, "unsupported");
});
test("deferred wave uses exact false guard and old clients reject its capability", () => {
  const wave = require("../../platform/scripts/catalog-waves/cloud-followup-D-solarus.requires-launcher.json");
  const op = wave.operations[0];
  assert.equal(op.key, slug);
  assert.deepEqual(op.expected, { "launcherInstall.fixes": { saves: false } });
  const filename = path.join(__dirname, "saveLocations.js"), old = new Module(filename, module);
  old.filename = filename; old.paths = module.paths;
  old._compile(fs.readFileSync(path.join(__dirname, "fixtures/saveLocations-pre-cloud-completion.txt"), "utf8"), filename);
  assert.equal(old.exports.saveDirFor(slug, { platform: "win32", fixes: op.set["launcherInstall.fixes"] }), null);
});
