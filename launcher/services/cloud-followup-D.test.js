"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { createSaveData } = require("./SaveData");
const locations = require("./saveLocations");
const wave = require("../../platform/scripts/catalog-waves/cloud-followup-D.json");
const prior = require("../../platform/scripts/catalog-waves/cloud-testing-ready-TR-D.json");
const research = require("../../platform/scripts/catalog-waves/cloud-followup-D.research.json");
const field = "launcherInstall.fixes";
const operation = wave.operations[0];
test("follow-up guards exact live TR-D policy without changing unrelated games or fixes", () => {
  assert.equal(wave.operations.length, 1);
  assert.equal(operation.key, "sephiria");
  assert.equal(operation.kind, "game");
  assert.deepEqual(Object.keys(operation.expected), [field]);
  assert.deepEqual(Object.keys(operation.set), [field]);
  assert.deepEqual(operation.expected[field], prior.operations.find(x => x.key === "sephiria").set[field]);
  assert.deepEqual(Object.keys(operation.set[field]), ["saves"]);
  assert.equal(operation.set[field].saves.linux, false);
  assert.equal(research.outcomes.length, 6);
  assert.equal(research.packageAttempts.length, 5);
  assert.ok(research.outcomes.every(x => x.change || (x.newEvidence && x.needed)));
});
for (const platform of ["win32", "darwin"]) {
  test(`${platform}: profile and mid-run companions restore together; settings and alternate root remain local`, async t => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-followup-d-"));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    const home = path.join(root, "home");
    const documents = path.join(root, "redirected-documents");
    const ctx = { platform, home, documents, executable: path.join(root, platform === "win32" ? "Sephiria.exe" : "Sephiria"), fixes: operation.set[field] };
    const live = locations.saveDirFor("sephiria", ctx);
    const alternate = path.join(platform === "win32" ? home : documents, "Saved Games/Sephiria");
    assert.equal(live, path.join(platform === "win32" ? documents : home, "Saved Games/Sephiria"));
    await fs.mkdir(live, { recursive: true });
    await fs.mkdir(alternate, { recursive: true });
    await fs.writeFile(path.join(alternate, "SLOT1.sav"), "alternate unchanged");
    assert.equal(locations.saveDirFor("sephiria", ctx), live, "existing alternate root must not take precedence");
    const filter = ctx.fixes.saves[platform].path;
    const expected = ["SLOT1.sav", "SLOT2.sav", "SLOT3.sav", "SLOT1TMP.sav", "SLOT2TMP.sav", "SLOT3TMP.sav"];
    assert.deepEqual(filter.files, expected);
    const excluded = ["settings.sav", "config.json", "SLOT1backup_20261208.sav", "Player.log", "account.token", "Mods/support.log"];
    for (const file of [...expected, ...excluded]) {
      await fs.mkdir(path.dirname(path.join(live, file)), { recursive: true });
      await fs.writeFile(path.join(live, file), `before:${file}`);
    }
    const sd = createSaveData({ snapshotRoot: path.join(root, "snapshots") });
    const snap = await sd.snapshot("sephiria", "official", live, { filter });
    assert.equal(snap.status, "captured");
    assert.equal(snap.files, 6);
    for (const file of excluded) await assert.rejects(fs.access(path.join(snap.dir, file)), { code: "ENOENT" });
    for (const file of [...expected, ...excluded]) await fs.writeFile(path.join(live, file), "new local state");
    const restored = await sd.restore("sephiria", "official", live, snap.id, { filter });
    assert.ok(restored.safetySnapshot);
    for (const file of expected) assert.equal(await fs.readFile(path.join(live, file), "utf8"), `before:${file}`);
    for (const file of excluded) assert.equal(await fs.readFile(path.join(live, file), "utf8"), "new local state");
    assert.equal(await fs.readFile(path.join(alternate, "SLOT1.sav"), "utf8"), "alternate unchanged");
    assert.deepEqual(await sd.list("sephiria", "other-edition"), []);
    assert.equal(locations.saveDirFor("sephiria", { ...ctx, fixes: { saves: false } }), null);
    assert.equal(locations.saveDirFor("sephiria", { ...ctx, fixes: {} }), null);
    assert.match(ctx.fixes.saves[platform].verified, /not gameplay tested/);
    if (platform === "darwin") assert.equal(locations.saveDirFor("sephiria", { ...ctx, executable: path.join(root, "Sephiria.exe") }), null);
  });
}
