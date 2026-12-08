"use strict";
// Independent integration regressions: execute the current adapter and the
// actual process-context function without booting Electron or needing Git history.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const vm = require("node:vm");
const locations = require("./saveLocations");
const { createSaveOperations } = require("./saveOperations");

function temp(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-save-routing-review-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  locations.setCatalogResolver((_slug, context) => context.fixes);
  t.after(() => locations.setCatalogResolver(() => null));
  return root;
}
function adapter(contextFor, snapshot, restore, extra = {}) {
  return createSaveOperations({ contextFor, saveData: { snapshot, restore, prune: async () => {} },
    cloudSaves: {}, loadSettings: () => ({}), saveSettings() {}, ...extra });
}

test("missing requested edition cannot restore into the selected edition's install-relative saves", async t => {
  const root = temp(t);
  const source = fs.readFileSync(path.join(__dirname, "main/processes.js"), "utf8").replace(/\r\n/g, "\n");
  const start = source.indexOf("function saveContextFor(");
  assert.ok(start >= 0);
  const runtime = { fs, path, process, DEFAULT_EDITION_SLUG: "official", verifiedSaveLaunch: () => null,
    currentSaveLaunchArgs: require("./saveLaunchContext").currentSaveLaunchArgs,
    app: { getPath: () => root }, ensureGameInstallRecord: value => value,
    loadState: () => ({ fixture: { editionSlug: "selected", dir: root, exe: path.join(root, "game.exe"),
      editions: { selected: { dir: root, exe: path.join(root, "game.exe") } } } }) };
  vm.createContext(runtime);
  vm.runInContext(source.slice(start, source.indexOf("\n}", start) + 2), runtime);
  const contextFor = (slug, edition) => ({ ...runtime.saveContextFor(slug, edition, { platform: "win32" }),
    fixes: { saves: { win32: { path: "{installDir}/save", verified: "Synthetic; not gameplay tested" } } } });
  let restores = 0;
  const ops = adapter(contextFor, null, async () => { restores++; return { status: "restored" }; });
  await assert.rejects(ops.restore("fixture", "missing", "synthetic-snapshot"), /No save folder|edition|install/i);
  assert.equal(restores, 0, "must reject before handing the other edition's directory to SaveData");
});

for (const filtered of [false, true]) {
  for (const changed of [false, true]) {
    test(`${filtered ? "filtered" : "standalone"} Steam selector ${changed ? "change during play rejects stale recipe" : "stable during play retains pinned owner"}`, async t => {
      const root = temp(t);
      const oldDir = path.join(root, "old");
      const newDir = path.join(root, "new");
      fs.mkdirSync(oldDir); fs.mkdirSync(newDir);
      function context(child) {
        const selector = { steamAccount: { appId: "632360", child } };
        return { platform: "win32", executable: path.join(root, "game.exe"),
          fixes: { saves: { win32: { path: filtered ? { directory: selector, files: ["*.sav"] } : selector,
            verified: "Synthetic; not gameplay tested" } } } };
      }
      let current = context("old");
      const binding = { synthetic: true };
      const resolve = (_binding, rule) => ({ directory: rule.child === "old" ? oldDir : newDir,
        owner: { provider: "steam", accountId: "1", appId: rule.appId } });
      // The directory resolver uses the same synthetic account resolution as
      // the adapter; real policy/selector parsing is retained.
      const routing = { ...locations, saveDirFor: (slug, ctx) => resolve(binding, locations.steamAccountRuleFor(slug, ctx)).directory };
      const snapshots = [];
      const ops = adapter(() => structuredClone(current), async (_slug, _edition, directory, options) => {
        options.assertCurrent(); snapshots.push(directory); return { status: "captured" };
      }, null, { locations: routing, captureSteamAccount: () => binding, resolveSteamAccountSave: resolve });
      await ops.captureLaunch("fixture", "official");
      if (changed) current = context("new");
      if (changed) {
        await assert.rejects(ops.afterPlay("fixture", "official"), /recipe changed|root changed/i);
        assert.deepEqual(snapshots, []);
      } else {
        assert.equal((await ops.afterPlay("fixture", "official")).status, "captured");
        assert.deepEqual(snapshots, [oldDir]);
      }
    });
  }
}
