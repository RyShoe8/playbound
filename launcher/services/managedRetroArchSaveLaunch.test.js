"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { prepareManagedRetroArchSaveLaunch, currentManagedRetroArchSaveLaunch } = require("./managedRetroArchSaveLaunch");
const { createSaveOperations } = require("./saveOperations");
const { createSaveData } = require("./SaveData");
const { prepareRetroArchLaunch } = require("./retroArchLaunchConfig");
const locations = require("./saveLocations");
// The production managed binding deliberately supports Windows runtime routes only.
const windowsOnly = { skip: process.platform !== "win32" };

async function fixture(t, slug = "soccer-brawl", core = "fbneo", stem = "socbrawl") {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-ra-main-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const runtimeRoot = path.join(root, "runtime"), game = path.join(root, "game"), current = path.join(runtimeRoot, "current");
  fs.mkdirSync(path.join(current, "cores"), { recursive: true }); fs.mkdirSync(game);
  fs.mkdirSync(path.join(current, "saves"));
  const binary = path.join(current, "retroarch.exe"), corePath = path.join(current, "cores", core + "_libretro.dll");
  const rom = path.join(game, stem + (core === "fbneo" ? ".zip" : core === "snes9x" ? ".sfc" : ".gb"));
  for (const file of [binary, corePath, rom]) fs.writeFileSync(file, "synthetic metadata marker; never executed");
  const config = path.join(current, "retroarch.cfg");
  fs.writeFileSync(config, ['savefile_directory = ":/saves"', 'auto_overrides_enable = "false"',
    'sort_savefiles_enable = "true"', 'sort_savefiles_by_content_enable = "false"', 'savefiles_in_content_dir = "false"'].join("\n"));
  const append = await prepareRetroArchLaunch({ root: runtimeRoot, binary, core });
  const runtime = { root: () => runtimeRoot, runtimeBinary: () => binary, coreBinary: () => corePath };
  const fixes = require("../../platform/scripts/catalog-waves/cloud-completion-F4-retroarch.requires-launcher.json")
    .operations.find(op => op.key === slug)?.set["launcherInstall.fixes"];
  const selector = fixes?.saves.win32.path;
  const info = { exe: rom, launchArgs: [] };
  const currentLaunch = () => currentManagedRetroArchSaveLaunch({ slug, executable: info.exe, info, entry: {}, editionSlug: "official", runtime, platform: "win32" });
  const contextFor = () => ({ platform: "win32", executable: info.exe, retroArchLaunch: currentLaunch(), fixes });
  const saveData = createSaveData({ snapshotRoot: path.join(root, "history") });
  const operations = createSaveOperations({ saveData, cloudSaves: {}, contextFor, loadSettings: () => ({}), saveSettings() {} });
  return { root, runtimeRoot, binary, corePath, rom, config, append, runtime, selector, info, current: currentLaunch, contextFor, operations, saveData, slug };
}

for (const [slug, core, stem] of [["soccer-brawl", "fbneo", "socbrawl"], ["baseball-stars-2", "fbneo", "bstars2"], ["deadeus", "gambatte", "My licensed game"], ["hindstrike-homebrew-retroarch","snes9x","Hind Strike"],
  ...Object.entries(require("./arcadeContent").drivers).map(([id, driver]) => [id, "fbneo", driver])]) {
  test(`${slug}: actual managed descriptor and current manual context agree; after-play/restore select only resolver payload`, windowsOnly, async t => {
    const f = await fixture(t, slug, core, stem);
    const args = ["--appendconfig", f.append, "-L", f.corePath, f.rom, "-f", ...(require("./retroArchNetplay").getNetplayConfig(slug) ? ["-H"] : [])];
    const prepared = prepareManagedRetroArchSaveLaunch({ slug, romPath: f.rom, core, managedRoot: f.runtimeRoot, runtimeBinary: f.binary, corePath: f.corePath, args, platform: "win32" });
    assert.deepEqual(prepared.descriptor, f.current());
    assert.deepEqual(prepared.args.slice(0, 2), ["--config", f.config]);
    assert.equal(locations.saveDirFor(slug, f.contextFor()), null, "unbound selector cannot fall back");
    await f.operations.captureLaunch(slug, "official", { ...f.contextFor(), executable: f.binary, retroArchLaunch: prepared.descriptor });
    const dir = (await f.operations.list(slug)).saveDir;
    const payload = core === "fbneo" ? `${stem}.fs` : `${stem}.srm`;
    fs.writeFileSync(path.join(dir, payload), "captured progress");
    const card = path.join(dir, stem + ".memcard");
    if (core === "fbneo") fs.writeFileSync(card, "personal card");
    fs.writeFileSync(path.join(dir, "shared.memcard"), "shared unrelated card");
    fs.writeFileSync(path.join(dir, "other.srm"), "other ROM");
    const snapshot = await f.operations.afterPlay(slug);
    assert.equal(snapshot.files, core === "fbneo" ? 2 : 1);
    if (core === "fbneo") fs.writeFileSync(card, "new card");
    fs.writeFileSync(path.join(dir, payload), "new progress");
    await f.operations.restore(slug, "official", snapshot.id);
    if (core === "fbneo") assert.equal(fs.readFileSync(card, "utf8"), "personal card");
    assert.equal(fs.readFileSync(path.join(dir, payload), "utf8"), "captured progress");
    assert.equal(fs.readFileSync(path.join(dir, "shared.memcard"), "utf8"), "shared unrelated card");
    assert.equal(fs.readFileSync(path.join(dir, "other.srm"), "utf8"), "other ROM");
    await f.operations.captureLaunch(slug);
    fs.appendFileSync(f.config, '\n# changed while playing');
    await assert.rejects(f.operations.afterPlay(slug), /CONTEXT_CHANGED/);
  });
}

// Use two independent portable roots so a download cannot pass by reusing a
// local snapshot. Only the HTTP boundary is simulated. No player data or
// game binaries are required.
for (const [slug, core, stem] of [
  ["samurai-shodown-iv-amakusas-revenge", "fbneo", "samsho4"],
  ["the-last-blade-2", "fbneo", "lastbld2"],
  ["hindstrike-homebrew-retroarch", "snes9x", "Hind Strike"],
]) {
  test(slug + ": managed save survives a private cloud round trip, excluding other games", windowsOnly, async t => {
    const { createCloudSaves } = require("./CloudSaves");
    const { path7za } = require("7zip-bin");
    const run = require("node:util").promisify(require("node:child_process").execFile);
    const source = await fixture(t, slug, core, stem);
    const target = await fixture(t, slug, core, stem);
    let archive, snapshotId;
    t.mock.method(globalThis, "fetch", async (url, options) => {
      assert.equal(url, "https://store.invalid/snapshot");
      if (options?.method === "PUT") archive = Buffer.from(options.body);
      return new Response(options?.method === "PUT" ? null : archive);
    });
    function synced(f) {
      const settings = { launcherToken: "fixture" };
      const cloudSaves = createCloudSaves({
        saveData: f.saveData, fsp, path, tempDir: () => f.root, apiBase: () => "https://api.invalid",
        zipDir: (dir, dest) => run(path7za, ["a", "-tzip", dest, "."], { cwd: dir, windowsHide: true }),
        unzip: (zip, dir) => run(path7za, ["x", zip, "-o" + dir], { windowsHide: true }),
        async authedFetch(url, options) {
          const endpoint = "https://api.invalid/api/launcher/saves/" + slug + "/official";
          if (url === endpoint + "/download") return Response.json({ downloadUrl: "https://store.invalid/snapshot", snapshotId });
          assert.equal(url, endpoint);
          if (options.method === "GET") return Response.json({ snapshots: [] });
          snapshotId = JSON.parse(options.body).snapshotId;
          return Response.json({ uploadUrl: "https://store.invalid/snapshot" });
        },
      });
      return createSaveOperations({ saveData: f.saveData, cloudSaves, contextFor: f.contextFor,
        loadSettings: () => settings, saveSettings: values => Object.assign(settings, values) });
    }
    const a = synced(source), b = synced(target);
    const from = (await a.list(slug)).saveDir, to = (await b.list(slug)).saveDir;
    await a.captureLaunch(slug);
    const progress = core === "fbneo" ? [stem + ".fs", stem + ".memcard"] : [stem + ".srm"];
    for (const name of progress) fs.writeFileSync(path.join(from, name), "test-" + name);
    for (const name of ["shared.memcard", stem + ".state", "other.fs", "other.srm"]) {
      fs.writeFileSync(path.join(from, name), "private");
      fs.writeFileSync(path.join(to, name), "separate");
    }
    assert.equal((await a.afterPlay(slug)).cloudStatus, "uploaded");
    assert.equal((await b.download(slug)).status, "restored");
    const extracted = path.join(target.saveData.gameRoot(slug, "official"), snapshotId);
    assert.deepEqual(fs.readdirSync(extracted).filter(name => name !== ".playbound-snapshot.json").sort(), progress);
    for (const name of progress) assert.equal(fs.readFileSync(path.join(to, name), "utf8"), "test-" + name);
    assert.equal(fs.readFileSync(path.join(to, "shared.memcard"), "utf8"), "separate");
    target.info.exe = path.join(target.root, "NeoGeo.exe");
    assert.equal((await b.list(slug)).supported, false);
  });
}

test("effective RetroArch restore rejects config switch during staging and unknown/native-wrapper paths", windowsOnly, async t => {
  const f = await fixture(t);
  const dir = (await f.operations.list(f.slug)).saveDir;
  fs.writeFileSync(path.join(dir, "socbrawl.fs"), "old");
  const snapshot = await f.operations.snapshot(f.slug);
  fs.writeFileSync(path.join(dir, "socbrawl.fs"), "live");
  const copy = fsp.copyFile;
  t.mock.method(fsp, "copyFile", async (from, to, ...args) => {
    const result = await copy.call(fsp, from, to, ...args);
    if (to.includes(".pb-filter-stage-")) fs.appendFileSync(f.config, '\n# changed during staging');
    return result;
  });
  await assert.rejects(f.operations.restore(f.slug, "official", snapshot.id), /CONTEXT_CHANGED/);
  assert.equal(fs.readFileSync(path.join(dir, "socbrawl.fs"), "utf8"), "live");
  fs.unlinkSync(f.config);
  await assert.rejects(f.operations.snapshot(f.slug), /unavailable/);
  assert.equal(fs.existsSync(f.config), false, "never generates an unproven base config");
  f.info.exe = path.join(f.root, "unrelated-wrapper.exe");
  assert.equal(f.current(), null);
});
