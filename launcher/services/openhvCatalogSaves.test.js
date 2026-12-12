const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const locations = require("./saveLocations");
const { createSaveData } = require("./SaveData");
const { mergeFixes } = require("./launchFixes/catalogFixes");
const wave = require("../../platform/scripts/catalog-waves/openhv-linux-saves-20261212.json");
const fixes = wave.operations[0].set["launcherInstall.fixes"];

test("OpenHV Linux follows support-root precedence before saves exist", t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "pb-openhv-roots-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const ctx = { home, platform: "linux", executable: path.join(home, "OpenHV.AppImage"), xdgConfigHome: "", fixes };
  const resolve = changes => locations.saveDirFor("openhv", { ...ctx, ...changes });
  const modern = path.join(home, ".config", "openra");
  const legacy = path.join(home, ".openra");
  const child = root => path.join(root, "Saves", "hv");
  assert.equal(resolve(), child(modern));
  assert.equal(fs.existsSync(modern), false);
  fs.mkdirSync(child(legacy), { recursive: true });
  assert.equal(resolve(), child(legacy));
  fs.mkdirSync(modern, { recursive: true });
  assert.equal(resolve(), child(modern), "modern support directory wins even with only legacy saves");
  const custom = path.join(home, "custom-config");
  assert.equal(resolve({ xdgConfigHome: custom }), child(legacy), "the engine uses legacy when the selected modern directory is absent");
  fs.mkdirSync(path.join(custom, "openra"), { recursive: true });
  assert.equal(resolve({ xdgConfigHome: custom }), child(path.join(custom, "openra")));
  assert.equal(resolve({ xdgConfigHome: "relative-config" }), null);
  assert.equal(resolve({ executable: path.join(home, "OpenHV.exe") }), null);
  assert.equal(resolve({ executable: undefined }), null);
  assert.equal(resolve({ fixes: mergeFixes(fixes, { saves: false }) }), null);
  assert.equal(resolve({ fixes: {} }), null, "removed catalog recipes cannot return from bundled data");
  fs.symlinkSync(legacy, path.join(modern, "Saves"), "junction");
  assert.equal(resolve(), null, "linked save children are refused");
});

test("OpenHV Linux restores only versioned saves and supports undo", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-openhv-restore-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const mode of ["default", "legacy", "custom", "both"]) {
    const home = path.join(root, mode);
    const xdgConfigHome = mode === "custom" ? path.join(home, "custom") : "";
    const support = mode === "legacy" ? path.join(home, ".openra") : path.join(xdgConfigHome || path.join(home, ".config"), "openra");
    fs.mkdirSync(support, { recursive: true });
    if (mode === "both") fs.mkdirSync(path.join(home, ".openra", "Saves", "hv"), { recursive: true });
    const ctx = { home, xdgConfigHome, platform: "linux", executable: path.join(home, "OpenHV.AppImage"), fixes };
    const dir = locations.saveDirFor("openhv", ctx);
    assert.equal(dir, path.join(support, "Saves", "hv"));
    const selected = ["20250725/Campaign.orasav", "20250725/nested/Skirmish.orasav"];
    const excluded = ["20250725/Replay.orarep", "20250725/debug.log", "../other-mod/Save.orasav", "../../settings.yaml"];
    for (const name of [...selected, ...excluded]) {
      const file = path.join(dir, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, selected.includes(name) ? "saved progress" : "local preferences");
    }
    const filter = locations.policyFor("openhv", ctx).filter;
    const saves = createSaveData({ snapshotRoot: path.join(home, "snapshots") });
    const snap = await saves.snapshot("openhv", "official", dir, { filter });
    assert.equal(snap.files, 2);
    for (const name of selected) fs.writeFileSync(path.join(dir, name), "new progress");
    const restored = await saves.restore("openhv", "official", dir, snap.id, { filter });
    for (const name of selected) assert.equal(fs.readFileSync(path.join(dir, name), "utf8"), "saved progress");
    await saves.restore("openhv", "official", dir, restored.safetySnapshot, { filter });
    for (const name of selected) assert.equal(fs.readFileSync(path.join(dir, name), "utf8"), "new progress");
    for (const name of excluded) assert.equal(fs.readFileSync(path.join(dir, name), "utf8"), "local preferences");
  }
});
