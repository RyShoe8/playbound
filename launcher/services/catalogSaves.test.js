const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const os = require("os");
const locations = require("./saveLocations");
const { createCloudSaves } = require("./CloudSaves");
const { createSaveData } = require("./SaveData");

test("catalog saves cover new games, editions, platform opt-outs, and rollback", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-catalog-saves-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const rule = { path: "{installDir}/progress", verified: "Save and restore tested on Windows", include: ["slot1.sav"] };
  const ctx = { installDir: dir, platform: "win32", fixes: { saves: { win32: rule } } };
  assert.equal(locations.supportsCloudSaves("new-game", ctx), true);
  assert.equal(locations.saveDirFor("new-game", ctx), path.join(dir, "progress"));
  assert.deepEqual(locations.policyFor("new-game", ctx).only, ["slot1.sav"]);
  assert.equal(locations.supportsCloudSaves("new-game", { ...ctx, platform: "linux" }), false);
  assert.equal(locations.saveDirFor("new-game", { ...ctx, fixes: {} }), null);
  assert.equal(locations.supportsCloudSaves("0ad", { fixes: { saves: false } }), false);
  assert.equal(locations.saveDirFor("0ad", { fixes: { saves: false } }), null);
  assert.equal(locations.supportsCloudSaves("0ad", { fixes: {} }), false);
  assert.equal(locations.supportsCloudSaves("luanti", { fixes: {} }), true);
});

test("cloud uploads pass the save allowlist into snapshotting", async () => {
  let options;
  const cloud = createCloudSaves({
    apiBase: () => "https://example.invalid", authedFetch: () => assert.fail("empty snapshot must not upload"),
    saveData: { snapshot: async (_slug, _edition, _dir, opts) => { options = opts; return { status: "no-saves" }; } },
    path,
  });
  await cloud.upload("game", "edition", "/game", { only: ["progress.sav"], maxSnapshotMb: 250 });
  assert.deepEqual(options.only, ["progress.sav"]);
  assert.equal(options.maxSnapshotMb, 250);
});

test("allowlisted saves round-trip without removing game assets and count only save bytes", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-save-roundtrip-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, "game");
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, "game.exe"), Buffer.alloc(2 * 1024 * 1024, 7));
  fs.writeFileSync(path.join(dir, "progress.sav"), "old progress");
  const saves = createSaveData({ snapshotRoot: path.join(root, "snapshots") });
  const snap = await saves.snapshot("game", "edition", dir, { only: ["progress.sav"], maxSnapshotMb: 1 });
  assert.equal(snap.status, "captured");
  assert.equal(fs.existsSync(path.join(snap.dir, "game.exe")), false);
  fs.writeFileSync(path.join(dir, "progress.sav"), "new progress");
  fs.writeFileSync(path.join(dir, "settings.ini"), "player settings");
  const restored = await saves.restore("game", "edition", dir, snap.id);
  assert.equal(fs.readFileSync(path.join(dir, "progress.sav"), "utf8"), "old progress");
  assert.equal(fs.statSync(path.join(dir, "game.exe")).size, 2 * 1024 * 1024);
  assert.equal(fs.readFileSync(path.join(dir, "settings.ini"), "utf8"), "player settings");
  await saves.restore("game", "edition", dir, restored.safetySnapshot);
  assert.equal(fs.readFileSync(path.join(dir, "progress.sav"), "utf8"), "new progress");
  await assert.rejects(saves.restore("game", "edition", dir, snap.id, { only: ["../other"] }), /Invalid save file/);
  fs.writeFileSync(path.join(dir, "slot2.sav"), "second slot");
  const wildcard = await saves.snapshot("game", "edition", dir, { only: ["*.sav"], maxSnapshotMb: 1 });
  assert.equal(wildcard.files, 2);
  fs.writeFileSync(path.join(dir, "slot3.sav"), "new slot");
  await saves.restore("game", "edition", dir, wildcard.id, { only: ["*.sav"] });
  assert.equal(fs.existsSync(path.join(dir, "slot3.sav")), false);
  assert.equal(fs.existsSync(path.join(dir, "game.exe")), true);
});
