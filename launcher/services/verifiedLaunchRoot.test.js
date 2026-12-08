"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { createVerifiedLaunchContext, resolveVerifiedLaunchRoot, bindVerifiedLaunchRoot, validRule } = require("./verifiedLaunchRoot");
const { xrEngineWorkingDirectory, xrEngineDefaultArgs } = require("./xrEngineLaunch");
const { createSaveData } = require("./SaveData");
const { mergeFixes } = require("./launchFixes/catalogFixes");
const locations = require("./saveLocations");
const { verifiedSaveLaunch } = require("./saveLaunchContext");
const wave = require("../../platform/scripts/catalog-waves/cloud-completion-lost-alpha.json");
const fixes = wave.operations[0].set["launcherInstall.fixes"];
const profile = fixes.saves.win32;
const rule = profile.path.directory.path;
const shipped = fs.readFileSync(path.join(__dirname, "fixtures/lost-alpha-14007-fsgame.ltx"));

function fixture(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "pb-verified-root-"));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const root = path.join(temp, "package");
  fs.mkdirSync(path.join(root, "bins"), { recursive: true });
  const executable = path.join(root, "bins", "XR_3DA.exe");
  fs.writeFileSync(executable, "synthetic marker; never executed");
  for (const dir of [root, path.join(root, "bins")]) fs.writeFileSync(path.join(dir, "fsgame.ltx"), shipped);
  const inputs = { platform: "win32", executable, gameSlug: "stalker-lost-alpha", args: [] };
  const ctx = { platform: "win32", executable, verifiedLaunch: createVerifiedLaunchContext(inputs) };
  return { temp, root, executable, inputs, ctx, dir: path.join(root, "appdata", "savedgames") };
}

test("shipped root hash and duplicate bins marker resolve the actual launch cwd", t => {
  const f = fixture(t);
  assert.equal(crypto.createHash("sha256").update(shipped).digest("hex"), rule.sha256);
  assert.equal(f.ctx.verifiedLaunch.cwd, xrEngineWorkingDirectory(f.executable, f.inputs.gameSlug));
  assert.deepEqual(f.ctx.verifiedLaunch.args, xrEngineDefaultArgs(f.executable, f.inputs.gameSlug));
  assert.equal(resolveVerifiedLaunchRoot(rule, f.ctx), f.dir);
  assert.equal(fs.existsSync(f.dir), false, "resolution does not create directories");
  fs.writeFileSync(path.join(f.root, "bins", "fsgame.ltx"), "irrelevant inactive config");
  assert.equal(resolveVerifiedLaunchRoot(rule, f.ctx), f.dir);
});

test("missing/current executable and manual launch context must be proven", t => {
  const f = fixture(t);
  for (const ctx of [{}, { ...f.ctx, verifiedLaunch: null }, { ...f.ctx, executable: null },
    { ...f.ctx, platform: "linux" }, { ...f.ctx, platform: "darwin" },
    { ...f.ctx, executable: path.join(f.root, "Lost Alpha Configurator.exe") },
    { ...f.ctx, verifiedLaunch: { ...f.ctx.verifiedLaunch, args: [] } },
    { ...f.ctx, verifiedLaunch: { ...f.ctx.verifiedLaunch, cwd: undefined } },
    { ...f.ctx, verifiedLaunch: { ...f.ctx.verifiedLaunch, cwd: path.join(f.root, "bins") } }]) {
    assert.equal(resolveVerifiedLaunchRoot(rule, ctx), null);
  }
  assert.equal(createVerifiedLaunchContext({ ...f.inputs, args: undefined }), null);
  assert.equal(createVerifiedLaunchContext({ ...f.inputs, cwd: false }), null);
  assert.equal(createVerifiedLaunchContext({ ...f.inputs, cwd: path.join(f.root, "bins") }), null);
  assert.equal(createVerifiedLaunchContext({ ...f.inputs, platform: "linux" }), null);
  for (const args of [["-fsltx", "other.ltx"], ["-overlaypath", "D:/elsewhere"], ["-wf", "other"], ["-start", "load"], ["-noprefetch", "-noprefetch"], [42]]) {
    assert.equal(createVerifiedLaunchContext({ ...f.inputs, args }), null);
  }
  assert.ok(createVerifiedLaunchContext({ ...f.inputs, args: ["-noprefetch"] }));
});

test("root/config/child syntax and parent bounds fail closed", t => {
  const f = fixture(t);
  for (const field of ["marker", "config", "child"]) {
    for (const value of ["", "../escape", "/absolute", "C:/other", "x/./y", "x//y", "x\\..\\y", "x\0y", "*.ltx", "x.", "x "]) {
      assert.equal(resolveVerifiedLaunchRoot({ ...rule, [field]: value }, f.ctx), null, `${field}: ${value}`);
    }
  }
  for (const extra of [{ maxParents: 0 }, { maxParents: 5 }, { maxParents: -1 }, { maxParents: 1.5 },
    { sha256: "a" }, { launchContract: "anything" }, { fallback: "elsewhere" }, { marker: "bins/other.exe" }]) {
    assert.equal(resolveVerifiedLaunchRoot({ ...rule, ...extra }, f.ctx), null);
  }
  assert.ok(validRule(rule));
});

test("custom alias, oversized config, missing config or marker cannot select a default root", t => {
  const f = fixture(t), file = path.join(f.root, "fsgame.ltx");
  for (const bytes of [Buffer.from(shipped.toString().replace("appdata\\", "external\\")),
    Buffer.concat([shipped, Buffer.from("\n$app_data_root$ = false|false|C:\\other\n")]), Buffer.alloc(65537)]) {
    fs.writeFileSync(file, bytes); assert.equal(resolveVerifiedLaunchRoot(rule, f.ctx), null);
  }
  fs.unlinkSync(file); assert.equal(resolveVerifiedLaunchRoot(rule, f.ctx), null);
  fs.writeFileSync(file, shipped); fs.unlinkSync(f.executable);
  assert.equal(resolveVerifiedLaunchRoot(rule, f.ctx), null);
});

test("junctions in marker, payload, package ancestors and final file symlinks are rejected", t => {
  const f = fixture(t);
  const outside = path.join(f.temp, "outside"); fs.mkdirSync(outside);
  fs.renameSync(path.join(f.root, "bins"), path.join(outside, "bins"));
  fs.symlinkSync(path.join(outside, "bins"), path.join(f.root, "bins"), process.platform === "win32" ? "junction" : "dir");
  assert.equal(resolveVerifiedLaunchRoot(rule, f.ctx), null);
  fs.unlinkSync(path.join(f.root, "bins")); fs.renameSync(path.join(outside, "bins"), path.join(f.root, "bins"));
  fs.symlinkSync(outside, path.join(f.root, "appdata"), process.platform === "win32" ? "junction" : "dir");
  assert.equal(resolveVerifiedLaunchRoot(rule, f.ctx), null);
  fs.unlinkSync(path.join(f.root, "appdata"));
  const original = fs.lstatSync;
  t.mock.method(fs, "lstatSync", function(filename, ...args) {
    const st = original.call(fs, filename, ...args);
    if (filename === path.join(f.root, "fsgame.ltx")) return { ...st, isSymbolicLink: () => true, isFile: () => true };
    return st;
  });
  assert.equal(resolveVerifiedLaunchRoot(rule, f.ctx), null);
  t.mock.restoreAll();
  const alias = path.join(f.temp, "alias"); fs.symlinkSync(f.root, alias, process.platform === "win32" ? "junction" : "dir");
  const executable = path.join(alias, "bins", "XR_3DA.exe");
  const context = { ...f.ctx, executable, verifiedLaunch: createVerifiedLaunchContext({ ...f.inputs, executable }) };
  assert.equal(resolveVerifiedLaunchRoot(rule, context), null);
});

test("binding revalidates active config and authoritative manual launch settings", t => {
  const f = fixture(t); let inputs = f.inputs;
  const contextFor = () => ({ ...f.ctx, verifiedLaunch: createVerifiedLaunchContext(inputs) });
  const bound = bindVerifiedLaunchRoot(rule, contextFor);
  assert.equal(bound.directory, f.dir); bound.assertCurrent();
  inputs = { ...inputs, args: ["-fsltx", "other.ltx"] };
  assert.throws(bound.assertCurrent, { code: "SAVE_ROOT_CHANGED" });
  inputs = f.inputs; bound.assertCurrent();
  fs.writeFileSync(path.join(f.root, "fsgame.ltx"), "changed");
  assert.throws(bound.assertCurrent, { code: "SAVE_ROOT_CHANGED" });
});

test("production manual context rebuilds current edition/catalog arguments; actual launch cwd wins", t => {
  const f = fixture(t);
  const inputs = { slug: f.inputs.gameSlug, editionSlug: "official", platform: "win32", executable: f.executable,
    info: { exe: f.executable }, entry: { fixes } };
  const manual = verifiedSaveLaunch(inputs);
  assert.equal(resolveVerifiedLaunchRoot(rule, { ...f.ctx, verifiedLaunch: manual }), f.dir);
  assert.equal(verifiedSaveLaunch({ ...inputs, entry: null }), null);
  assert.equal(verifiedSaveLaunch({ ...inputs, info: { ...inputs.info, launchArgs: ["-fsltx", "custom.ltx"] } }), null);
  assert.equal(verifiedSaveLaunch({ ...inputs, entry: { fixes: { args: [{ add: ["-overlaypath", "elsewhere"] }] } } }), null);
  assert.equal(verifiedSaveLaunch({ ...inputs, info: { ...inputs.info, editionFixes: { args: [{ add: ["-fsltx", "custom.ltx"] }] } } }), null);
  assert.equal(verifiedSaveLaunch({ ...inputs, launchInputs: { executable: f.executable, args: [], cwd: path.join(f.root, "bins") } }), null);
  const launch = verifiedSaveLaunch({ ...inputs, launchInputs: { executable: f.executable, args: [], cwd: f.root } });
  assert.deepEqual(launch, manual);
});

test("real SaveData synthetic roundtrip preserves preferences/auth, restores slots and supports safety undo", async t => {
  const f = fixture(t);
  const bound = bindVerifiedLaunchRoot(rule, () => f.ctx);
  fs.mkdirSync(f.dir, { recursive: true });
  const write = (name, data) => fs.writeFileSync(path.join(f.dir, name), data);
  write("slot.sav", "old campaign"); write("slot.dds", "old preview");
  write("preferences.ini", "local preference"); write("account.token", "local auth");
  fs.writeFileSync(path.join(f.root, "appdata", "user.ltx"), "local controls");
  const sd = createSaveData({ snapshotRoot: path.join(f.temp, "snapshots") });
  const options = { filter: profile.path, assertCurrent: bound.assertCurrent };
  bound.assertCurrent();
  const snapshot = await sd.snapshot("stalker-lost-alpha", "official", bound.directory, options);
  assert.equal(snapshot.status, "captured"); assert.equal(snapshot.files, 2);
  write("slot.sav", "new campaign"); write("slot.dds", "new preview");
  write("preferences.ini", "changed local preference"); write("account.token", "changed local auth");
  bound.assertCurrent();
  const restored = await sd.restore("stalker-lost-alpha", "official", bound.directory, snapshot.id, options);
  assert.equal(fs.readFileSync(path.join(f.dir, "slot.sav"), "utf8"), "old campaign");
  assert.equal(fs.readFileSync(path.join(f.dir, "slot.dds"), "utf8"), "old preview");
  assert.equal(fs.readFileSync(path.join(f.dir, "preferences.ini"), "utf8"), "changed local preference");
  assert.equal(fs.readFileSync(path.join(f.dir, "account.token"), "utf8"), "changed local auth");
  assert.equal(fs.readFileSync(path.join(f.root, "appdata", "user.ltx"), "utf8"), "local controls");
  const safety = (await sd.list("stalker-lost-alpha", "official")).find(s => s.id === restored.safetySnapshot);
  assert.ok(safety); await sd.restore("stalker-lost-alpha", "official", bound.directory, safety.id, options);
  assert.equal(fs.readFileSync(path.join(f.dir, "slot.sav"), "utf8"), "new campaign");
});

test("wave changes saves only; integrated resolver works and opt-out/removal stays disabled", t => {
  const f = fixture(t), op = wave.operations[0];
  assert.equal(op.key, "stalker-lost-alpha");
  assert.deepEqual(op.expected, { "launcherInstall.fixes": { saves: false } });
  assert.deepEqual(Object.keys(fixes), ["saves"]);
  assert.equal(locations.saveDirFor(op.key, { ...f.ctx, fixes }), f.dir);
  for (const merged of [mergeFixes(fixes, { saves: false }), {}]) {
    assert.equal(locations.saveDirFor(op.key, { ...f.ctx, fixes: merged }), null);
  }
  assert.equal(fixes.saves.darwin, false); assert.equal(fixes.saves.linux, false);
  assert.match(profile.verified, /not gameplay tested/);
});

test("frozen pre-cloud-completion resolver rejects the new capability rather than ignoring content assertions", t => {
  const f = fixture(t);
  const Module = require("node:module");
  const filename = path.join(__dirname, "saveLocations.js");
  const source = fs.readFileSync(path.join(__dirname, "fixtures", "saveLocations-pre-cloud-completion.txt"), "utf8");
  const old = new Module(filename, module); old.filename = filename; old.paths = module.paths;
  old._compile(source, filename);
  assert.equal(old.exports.saveDirFor("stalker-lost-alpha", { ...f.ctx, fixes }), null);
});
