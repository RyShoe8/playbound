"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const wave = require("../../platform/scripts/catalog-waves/cloud-testing-ready-TR-D.json");
const evidence = require("../../platform/scripts/catalog-waves/cloud-testing-ready-TR-D.research.json");
const inventory = require("../../platform/scripts/catalog-waves/cloud-testing-ready-inventory.json");
const { createSaveData } = require("./SaveData");
const locations = require("./saveLocations");
const { mergeFixes } = require("./launchFixes/catalogFixes");
const FIELD = "launcherInstall.fixes";
const wanted = ["sephiria", "loria", "wendyquest-legend-of-the-four-corner-stones", "the-legend-of-zelda-return-of-the-hylian", "the-legend-of-zelda-mystery-of-solarus-dx", "tung", "unfortunate-spacemen", "ironwolf"];
test("eight authenticated exact null guards change only saves and have evidence", () => {
  assert.deepEqual(wave.operations.map(x => x.key).sort(), [...wanted].sort());
  assert.deepEqual(evidence.outcomes.map(x => x.key).sort(), [...wanted].sort());
  for (const op of wave.operations) {
    assert.equal(op.kind, "game");
    assert.deepEqual(Object.keys(op.expected), [FIELD]);
    assert.deepEqual(Object.keys(op.set), [FIELD]);
    assert.equal(op.expected[FIELD], null);
    assert.equal(inventory.games.find(x => x.slug === op.key).expectedFixes, null);
    assert.deepEqual(Object.keys(op.set[FIELD]), ["saves"]);
    const outcome = evidence.outcomes.find(x => x.key === op.key);
    assert.ok(outcome.sources.length);
    for (const key of outcome.sources) assert.match(evidence.sources[key].url, /^https:\/\//);
    assert.deepEqual(Object.keys(outcome.platforms).sort(), ["darwin", "linux", "win32"]);
  }
  assert.deepEqual(inventory.editions.filter(x => wanted.includes(x.gameSlug)), [], "new real edition requires separate ownership review");
});
test("external DX and unresolved account-suffixed Spacemen payloads fail closed", () => {
  for (const key of ["the-legend-of-zelda-mystery-of-solarus-dx", "unfortunate-spacemen", "tung", "ironwolf"]) {
    const fixes = wave.operations.find(x => x.key === key).set[FIELD];
    assert.equal(fixes.saves, false);
    for (const platform of ["win32", "darwin", "linux"]) assert.equal(locations.saveDirFor(key, { fixes, platform }), null);
  }
});
for (const op of wave.operations.filter(x => x.set[FIELD].saves !== false)) {
  for (const [platform, rule] of Object.entries(op.set[FIELD].saves)) {
    if (!rule) continue;
    test(`${op.key}/${platform}: real filtered SaveData restore preserves separate local settings`, async t => {
      const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-trd-"));
      t.after(() => fs.rm(root, { recursive: true, force: true }));
      const ctx = { platform, fixes: op.set[FIELD], home: path.join(root, "home"), localAppData: path.join(root, "local"),
        appData: path.join(root, "roaming"), documents: path.join(root, "documents"), installDir: path.join(root, "install"),
        executable: path.join(root, platform === "win32" ? "game.exe" : "game") };
      const live = locations.saveDirFor(op.key, ctx);
      const expected = op.key === "sephiria" ? path.join(ctx.home, "Saved Games/Sephiria")
        : op.key === "loria" ? path.join(ctx.home, "AppData/LocalLow/Loria/Loria")
        : op.key.startsWith("wendyquest") ? path.join(ctx.installDir, "package.nw/save")
        : path.join(ctx.home, platform === "darwin" ? "Library/Application Support/Solarus/zelda_roth_se" : ".solarus/zelda_roth_se");
      assert.equal(live, expected);
      const files = rule.path.files.map(x => x.replace("*", x.includes("profile") ? "Save0" : "1"));
      const excluded = ["config.rmmzsave", "GameSettings.json", "settings.dat", "last_save.dat", "controls.cfg", "account.token", "Player.log", "nested/other.sav"];
      for (const file of [...files, ...excluded]) {
        await fs.mkdir(path.dirname(path.join(live, file)), { recursive: true });
        await fs.writeFile(path.join(live, file), files.includes(file) ? "progress-before" : "local-before");
      }
      const sd = createSaveData({ snapshotRoot: path.join(root, "snapshots") });
      const snap = await sd.snapshot(op.key, "official", live, { filter: rule.path });
      assert.equal(snap.status, "captured");
      assert.equal(snap.files, files.length);
      for (const file of excluded) await assert.rejects(fs.access(path.join(snap.dir, file)), { code: "ENOENT" });
      for (const file of [...files, ...excluded]) await fs.writeFile(path.join(live, file), "new local value");
      const restored = await sd.restore(op.key, "official", live, snap.id, { filter: rule.path });
      assert.ok(restored.safetySnapshot);
      for (const file of files) assert.equal(await fs.readFile(path.join(live, file), "utf8"), "progress-before");
      for (const file of excluded) assert.equal(await fs.readFile(path.join(live, file), "utf8"), "new local value");
      assert.deepEqual(await sd.list(op.key, "unrelated-edition"), []);
      assert.match(rule.verified, /not gameplay tested/);
      assert.ok(rule.path.notice.length <= 300);
      if (platform !== "win32") {
        assert.equal(rule.path.directory.requires, "native-runtime");
        assert.equal(locations.saveDirFor(op.key, { ...ctx, executable: path.join(root, "game.exe") }), null);
        assert.equal(locations.saveDirFor(op.key, { ...ctx, executable: undefined }), null);
      }
      assert.equal(locations.saveDirFor(op.key, { ...ctx, fixes: mergeFixes(ctx.fixes, { saves: false }) }), null);
      assert.equal(locations.saveDirFor(op.key, { ...ctx, fixes: {} }), null, "removed catalog rule cannot reappear from bundled fallback");
    });
  }
}
