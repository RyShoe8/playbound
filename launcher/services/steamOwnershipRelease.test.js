"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const steam = require("./steamAccountSaves");
const { createSaveData } = require("./SaveData");
const { createCloudSaves } = require("./CloudSaves");
const { createHash } = require("node:crypto");
const { createVerifiedLaunchContext, bindVerifiedLaunchRoot } = require("./verifiedLaunchRoot");
const { storageEditionFor, assertSteamSnapshotOwner } = require("./steamAccountSaves");

test("pre-capability resolver refuses Steam and projection selectors without falling back", () => {
  // Exact 18c375d1 source fixture: works in shallow CI without Git history.
  const filename = path.join(__dirname, "saveLocations.js");
  const source = fs.readFileSync(path.join(__dirname, "fixtures/saveLocations-pre-cloud-completion.txt"), "utf8");
  const legacy = new Module(filename, module);
  legacy.filename = filename;
  legacy.paths = Module._nodeModulePaths(__dirname);
  legacy._compile(source, filename);
  for (const directory of [
    { steamAccount: { appId: "632360", child: "remote/UserProfiles" } },
    { requires: "verified-launch-root", path: { marker: "bins/XR_3DA.exe", config: "fsgame.ltx",
      sha256: "698e7904e568d372c293e0cb0c36a8350ce6e49e63ecba2263c7a873af3c2b5f",
      child: "appdata/savedgames", maxParents: 1, launchContract: "xr-engine-default" } },
    ...["native-runtime", "quake-cvars", "json-fields"].map(requires => ({ requires, path: __dirname })),
  ]) {
    for (const savePath of [directory, { directory, files: ["*.xml"] }]) {
      const context = { platform: "win32", executable: path.join(__dirname, "game.exe"),
        installDir: __dirname, exeDir: __dirname,
        fixes: { saves: { path: savePath, verified: "Synthetic; not gameplay tested" } } };
      assert.equal(legacy.exports.saveDirFor("release-fixture", context), null);
    }
  }
});

// Same synthetic Steam layout/MostRecent selector as steamSaveIntegration.test.js.
// Keep this fixture independent so importing another test file cannot register
// or run its tests twice. No installed Steam files or real accounts are read.
function restoreRaceFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-owner-release-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const client = path.join(root, "client");
  fs.mkdirSync(path.join(client, "config"), { recursive: true });
  fs.writeFileSync(path.join(client, "steam.exe"), "marker");
  const dir = account => path.join(client, "userdata", String(account), "632360", "remote", "UserProfiles");
  for (const account of [1, 2]) {
    fs.mkdirSync(dir(account), { recursive: true });
    fs.writeFileSync(path.join(dir(account), "profile.xml"), `account-${account}-saved`);
    fs.writeFileSync(path.join(dir(account), "controls.cfg"), `account-${account}-controls`);
  }
  const select = account => fs.writeFileSync(path.join(client, "config", "loginusers.vdf"),
    `"users" { "76561197960265729" { "MostRecent" "${account === 1 ? 1 : 0}" } "76561197960265730" { "MostRecent" "${account === 2 ? 1 : 0}" } }`);
  select(1);
  const binding = steam.captureSteamAccount({ steamRoot: client, platform: "win32" });
  assert.equal(binding.accountId, "1");
  const rule = { appId: "632360", child: "remote/UserProfiles" };
  const resolved = steam.resolveSteamAccountSave(binding, rule, { platform: "win32" });
  const options = { owner: resolved.owner, assertCurrent() {
    const current = steam.resolveSteamAccountSave(binding, rule, { platform: "win32" });
    if (!current) throw new Error("Steam account changed during restore");
    steam.assertSteamSnapshotOwner(resolved.owner, current.owner);
  } };
  return { dir, select, options, rule, sd: createSaveData({ snapshotRoot: path.join(root, "snapshots") }) };
}

for (const mode of ["whole-directory", "selected-files", "filtered-files"]) {
  test(`${mode} restore refuses account change during staging before any live rename`, async t => {
    const f = restoreRaceFixture(t);
    const options = { ...f.options,
      ...(mode === "selected-files" ? { only: ["profile.xml"] } : {}),
      ...(mode === "filtered-files" ? { filter: { directory: { steamAccount: f.rule }, files: ["profile.xml"] } } : {}),
    };
    const snap = await f.sd.snapshot("ownership-fixture", "official", f.dir(1), options);
    fs.writeFileSync(path.join(f.dir(1), "profile.xml"), "account-1-live-before");
    const readAccount = account => Object.fromEntries(fs.readdirSync(f.dir(account)).sort()
      .map(name => [name, fs.readFileSync(path.join(f.dir(account), name), "utf8")]));
    const before = [readAccount(1), readAccount(2)];
    let switched = false;
    const liveRenames = [];
    const copyFile = fsp.copyFile;
    t.mock.method(fsp, "copyFile", async (source, destination, ...args) => {
      const result = await copyFile(source, destination, ...args);
      // Switch on the snapshot-to-staging copy, NOT the earlier safety snapshot.
      if (path.dirname(String(source)) === snap.dir && path.basename(String(source)) === "profile.xml") {
        assert.match(String(destination), /(?:playbound-restore-staging|\.pb-save-restore-|\.pb-filter-stage-)/);
        f.select(2);
        switched = true;
      }
      return result;
    });
    const rename = fsp.rename;
    t.mock.method(fsp, "rename", async (source, destination) => {
      if ([source, destination].some(value => [1, 2].some(account =>
        String(value) === f.dir(account) || String(value).startsWith(f.dir(account) + path.sep)))) {
        liveRenames.push([source, destination]);
      }
      return rename(source, destination);
    });
    let failure;
    try { await f.sd.restore("ownership-fixture", "official", f.dir(1), snap.id, options); }
    catch (error) { failure = error; }
    assert.equal(switched, true, "the staging race hook must actually run");
    assert.deepEqual(liveRenames, [], "an owner change must abort before the first live rename");
    assert.deepEqual([readAccount(1), readAccount(2)], before, "both owners' progress and controls must remain byte-identical");
    assert.match(failure?.message || "restore unexpectedly succeeded", /account changed/i);
  });
}

function verifiedRootFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-root-release-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const packageRoot = path.join(root, "package");
  const executable = path.join(packageRoot, "bins", "XR_3DA.exe");
  fs.mkdirSync(path.dirname(executable), { recursive: true });
  fs.writeFileSync(executable, "synthetic marker; never executed");
  const config = path.join(packageRoot, "fsgame.ltx");
  const shipped = fs.readFileSync(path.join(__dirname, "fixtures/lost-alpha-14007-fsgame.ltx"));
  fs.writeFileSync(config, shipped);
  const rule = { marker: "bins/XR_3DA.exe", config: "fsgame.ltx", sha256: createHash("sha256").update(shipped).digest("hex"),
    child: "appdata/savedgames", maxParents: 1, launchContract: "xr-engine-default" };
  let args = [];
  const context = () => ({ executable, platform: "win32", verifiedLaunch: createVerifiedLaunchContext({
    executable, platform: "win32", gameSlug: "stalker-lost-alpha", args,
  }) });
  const binding = bindVerifiedLaunchRoot(rule, context);
  assert.ok(binding);
  fs.mkdirSync(binding.directory, { recursive: true });
  const progress = path.join(binding.directory, "slot.sav");
  fs.writeFileSync(progress, "saved progress");
  fs.writeFileSync(path.join(binding.directory, "controls.cfg"), "local controls");
  const options = { filter: { directory: { requires: "verified-launch-root", path: rule }, files: ["*.sav"] },
    assertCurrent: binding.assertCurrent }; // Deliberately NO Steam owner.
  return { root, dir: binding.directory, progress, options,
    sd: createSaveData({ snapshotRoot: path.join(root, "snapshots") }),
    changeConfig: () => fs.appendFileSync(config, "\nchanged alias\n"),
    changeLaunch: () => { args = ["-fsltx", "other.ltx"]; } };
}

test("verified root requires and invokes its guard without a Steam owner before snapshot", async t => {
  const f = verifiedRootFixture(t);
  await assert.rejects(f.sd.snapshot("root-fixture", "official", f.dir, { filter: f.options.filter }), /recheck is required/i);
  f.changeConfig();
  await assert.rejects(f.sd.snapshot("root-fixture", "official", f.dir, f.options), /root changed/i);
  assert.equal(fs.existsSync(f.sd.gameRoot("root-fixture", "official")), false);
});

for (const change of ["changeConfig", "changeLaunch"]) {
  test(`verified root without Steam owner rejects ${change} during restore staging`, async t => {
    const f = verifiedRootFixture(t);
    const snap = await f.sd.snapshot("root-fixture", "official", f.dir, f.options);
    fs.writeFileSync(f.progress, "live progress");
    let switched = false;
    const copyFile = fsp.copyFile;
    t.mock.method(fsp, "copyFile", async (source, destination, ...args) => {
      const result = await copyFile(source, destination, ...args);
      if (path.dirname(String(source)) === snap.dir && path.basename(String(source)) === "slot.sav") {
        assert.match(String(destination), /\.pb-filter-stage-/);
        f[change](); switched = true;
      }
      return result;
    });
    await assert.rejects(f.sd.restore("root-fixture", "official", f.dir, snap.id, f.options), /root changed/i);
    assert.equal(switched, true);
    assert.equal(fs.readFileSync(f.progress, "utf8"), "live progress");
    assert.equal(fs.readFileSync(path.join(f.dir, "controls.cfg"), "utf8"), "local controls");
  });
}

test("cloud upload rechecks a verified root without Steam owner after archiving", async t => {
  const f = verifiedRootFixture(t);
  let networkCalls = 0;
  const cloud = createCloudSaves({ saveData: f.sd, apiBase: () => "https://api.invalid", tempDir: () => f.root, fsp, path,
    authedFetch: async () => { networkCalls++; throw new Error("network must not run"); },
    zipDir: async (_source, destination) => { await fsp.writeFile(destination, "synthetic archive"); f.changeConfig(); },
    unzip: async () => { throw new Error("unused"); },
  });
  await assert.rejects(cloud.upload("root-fixture", "official", f.dir, f.options), /root changed/i);
  assert.equal(networkCalls, 0);
  assert.equal(fs.readFileSync(f.progress, "utf8"), "saved progress");
});

test("cloud download forwards generic root guard to restore after extraction", async t => {
  const f = verifiedRootFixture(t);
  const snap = await f.sd.snapshot("root-fixture", "official", f.dir, f.options);
  fs.writeFileSync(f.progress, "live progress");
  t.mock.method(global, "fetch", async () => ({ ok: true, arrayBuffer: async () => Buffer.from("synthetic archive") }));
  const cloud = createCloudSaves({ saveData: f.sd, apiBase: () => "https://api.invalid", tempDir: () => f.root, fsp, path,
    authedFetch: async () => ({ ok: true, status: 200, json: async () => ({ downloadUrl: "https://storage.invalid/archive", snapshotId: snap.id }) }),
    zipDir: async () => { throw new Error("unused"); },
    unzip: async () => { f.changeLaunch(); }, // Existing synthetic snapshot supplies archive payload.
  });
  await assert.rejects(cloud.download("root-fixture", "official", f.dir, snap.id, f.options), /root changed/i);
  assert.equal(fs.readFileSync(f.progress, "utf8"), "live progress");
});

test("Steam storage namespaces fit the server and separate accounts, apps and editions", () => {
  const route = fs.readFileSync(path.resolve(__dirname,
    "../../platform/src/app/api/launcher/saves/[slug]/[edition]/route.ts"), "utf8");
  const regex = route.match(/const SLUG_RE = (\/[^\n]+\/[a-z]*);/);
  assert.ok(regex, "server validation contract must remain reviewable");
  const serverPattern = new RegExp(regex[1].slice(1, regex[1].lastIndexOf("/")), regex[1].slice(regex[1].lastIndexOf("/") + 1));
  const scopes = new Set();
  for (const accountId of ["1", "4294967295"]) {
    for (const appId of ["632360", "4294967295"]) {
      for (const edition of ["official", "alternate", "a".repeat(100)]) {
        const owner = { provider: "steam", accountId, appId };
        const scope = storageEditionFor(edition, owner);
        assert.ok(serverPattern.test(scope));
        assert.ok(scope.length <= 64);
        assert.ok(!scopes.has(scope));
        scopes.add(scope);
        assert.equal(storageEditionFor(edition, { ...owner }), scope);
        assert.throws(() => assertSteamSnapshotOwner(owner, { ...owner, accountId: accountId === "1" ? "2" : "1" }));
      }
    }
  }
  assert.equal(storageEditionFor(null, null), "official");
  assert.equal(storageEditionFor("alternate", null), "alternate");
});
