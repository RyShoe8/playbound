const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { createSaveOperations } = require("./saveOperations");
const { createSaveData } = require("./SaveData");
const known = require("./windowsSavedGames");

test("Saved Games redirection during restore staging fails before live mutation", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-knownfolder-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const a = path.join(root, "a"), b = path.join(root, "b");
  for (const dir of [a, b]) { fs.mkdirSync(path.join(dir, "Example"), { recursive: true }); fs.writeFileSync(path.join(dir, "Example/slot.sav"), dir === a ? "original" : "other destination"); }
  let current = a, calls = 0;
  t.mock.method(known, "windowsSavedGames", () => { calls++; if (!current) throw new Error("Cannot resolve Windows Saved Games folder"); return current; });
  const contextFor = () => ({ platform: "win32", fixes: { saves: { win32: { path: { directory: "%SAVEDGAMES%/Example", files: ["*.sav"] }, verified: "synthetic" } } } });
  const operations = createSaveOperations({ saveData: createSaveData({ snapshotRoot: path.join(root, "history") }), cloudSaves: {}, contextFor, loadSettings: () => ({}), saveSettings() {} });
  const snapshot = await operations.snapshot("example");
  assert.ok(calls > 1, "no cached known-folder resolution");
  fs.writeFileSync(path.join(a, "Example/slot.sav"), "keep live");
  const copy = fsp.copyFile;
  t.mock.method(fsp, "copyFile", async (from, to, ...args) => {
    const result = await copy.call(fsp, from, to, ...args);
    if (to.includes(".pb-filter-stage-")) current = b;
    return result;
  });
  await assert.rejects(operations.restore("example", "official", snapshot.id), /destination changed/);
  assert.equal(fs.readFileSync(path.join(a, "Example/slot.sav"), "utf8"), "keep live");
  assert.equal(fs.readFileSync(path.join(b, "Example/slot.sav"), "utf8"), "other destination");
  current = null;
  await assert.rejects(operations.snapshot("example"), /Cannot resolve/);
});

test("an unresolvable Saved Games folder still lists history but blocks backups", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-knownfolder-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const live = path.join(root, "live");
  fs.mkdirSync(path.join(live, "Example"), { recursive: true });
  fs.writeFileSync(path.join(live, "Example/slot.sav"), "data");
  let current = live;
  t.mock.method(known, "windowsSavedGames", () => {
    if (!current) throw Object.assign(new Error("Cannot resolve Windows Saved Games folder"), { code: "SAVED_GAMES_UNKNOWN" });
    return current;
  });
  const contextFor = () => ({ platform: "win32", fixes: { saves: { win32: { path: { directory: "%SAVEDGAMES%/Example", files: ["*.sav"] }, verified: "synthetic" } } } });
  const operations = createSaveOperations({ saveData: createSaveData({ snapshotRoot: path.join(root, "history") }), cloudSaves: {}, contextFor, loadSettings: () => ({}), saveSettings() {} });
  const snapshot = await operations.snapshot("example");
  current = null;
  const listed = await operations.list("example");
  assert.equal(listed.saveDirUnknown, true);
  assert.equal(listed.saveDir, null);
  assert.deepEqual(listed.snapshots.map(s => s.id), [snapshot.id]);
  await assert.rejects(operations.snapshot("example"), /Cannot resolve/);
  await assert.rejects(operations.restore("example", "official", snapshot.id), /Cannot resolve/);
});
