const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { createSaveData } = require("./SaveData");
const { validateFilter, sanitizeXml, selectedFiles, restoreFiltered } = require("./filteredSaves");
const locations = require("./saveLocations");

test("recursive filters never inspect unrelated shared-root directories", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-filter-prefix-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const name of ["Publisher/Game/Saves/slot/deep", "Publisher/Other", "Private"]) {
    await fs.mkdir(path.join(root, name), { recursive: true });
  }
  for (const name of ["Publisher/Game/Saves/direct.sav", "Publisher/Game/Saves/slot/deep/progress.sav", "Private/secret.sav"]) {
    await fs.writeFile(path.join(root, name), "fixture");
  }
  const read = fs.readdir.bind(fs);
  t.mock.method(fs, "readdir", async (dir, options) => {
    if (["Private", "Other"].includes(path.basename(dir))) throw Object.assign(new Error("unrelated access"), { code: "EACCES" });
    return read(dir, options);
  });
  assert.deepEqual((await selectedFiles(root, { files: ["Publisher/Game/Saves/**/*.sav"] })).sort(), [
    "Publisher/Game/Saves/direct.sav", "Publisher/Game/Saves/slot/deep/progress.sav",
  ]);
  assert.deepEqual(await selectedFiles(root, { files: ["Publisher/Gam?/Saves/**/deep/*.sav"] }), [
    "Publisher/Game/Saves/slot/deep/progress.sav",
  ]);
});

test("sync timestamps ignore unrelated game files and logs", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-sync-filter-"));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    await fs.rm(root, { recursive: true, force: true });
  });
  await fs.mkdir(path.join(root, "profiles"));
  await fs.writeFile(path.join(root, "profiles", "progress.sav"), "progress");
  await fs.utimes(path.join(root, "profiles", "progress.sav"), 1000, 1000);
  await fs.writeFile(path.join(root, "recent.log"), "not progress");
  const { newestMtime } = require("./CloudSaves");
  const filter = { files: ["profiles/*.sav"] };
  assert.equal(await newestMtime(fs, path, root, { filter }), new Date(1000000).toISOString());
  await fs.rm(path.join(root, "profiles", "progress.sav"));
  assert.equal(await newestMtime(fs, path, root, { filter }), null);
});

const xml = { file: "players.xml", element: "player", attributes: [{ name: "saved-token", value: "" }, { name: "saved-session", value: "false" }] };
test("XML sanitizing preserves progress and escaped names, clears every player's session", () => {
  const result = sanitizeXml('<players><player name="A &amp; B" saved-token="secret" saved-session="true"><story score="123"/></player><player saved-token="other"/></players>', xml);
  assert.doesNotMatch(result, /secret|other/);
  assert.match(result, /score="123"/);
  assert.match(result, /A &amp; B/);
  assert.equal((result.match(/saved-session="false"/g) || []).length, 2);
  for (const bad of ['<players><player></players>', '<!DOCTYPE players><players/>', '<players/>']) assert.throws(() => sanitizeXml(bad, xml));
});
test("filters reject traversal and XML wildcard rules", () => {
  for (const file of ["../save", "/save", "a//b", "C:/save", "a\\b"]) assert.throws(() => validateFilter({ files: [file] }));
  assert.throws(() => validateFilter({ files: ["*.xml"], xml: [{ ...xml, file: "*.xml" }] }));
});
test("filtered backup and restore preserve logs/assets, sanitize copies and remain undoable", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-filter-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const game = path.join(root, "game");
  await fs.mkdir(path.join(game, "profiles", "player"), { recursive: true });
  await fs.writeFile(path.join(game, "profiles", "player", "progress.level"), "old");
  await fs.writeFile(path.join(game, "profiles", "chat.log"), "private chat");
  await fs.writeFile(path.join(game, "game.exe"), "asset");
  const players = '<players><player saved-token="secret" saved-session="true"><story score="123"/></player></players>';
  await fs.writeFile(path.join(game, "players.xml"), players);
  const filter = { directory: "{installDir}", files: ["profiles/*/*.level", "players.xml"], xml: [xml] };
  const saves = createSaveData({ snapshotRoot: path.join(root, "snapshots") });
  const snap = await saves.snapshot("game", "edition", game, { filter });
  assert.equal(snap.files, 2);
  assert.equal(await fs.readFile(path.join(game, "players.xml"), "utf8"), players);
  assert.doesNotMatch(await fs.readFile(path.join(snap.dir, "players.xml"), "utf8"), /secret/);
  assert.doesNotMatch(await fs.readFile(path.join(snap.dir, ".playbound-snapshot.json"), "utf8"), /source/);
  await fs.writeFile(path.join(game, "profiles", "player", "progress.level"), "new");
  const result = await saves.restore("game", "edition", game, snap.id, { filter });
  assert.equal(await fs.readFile(path.join(game, "profiles", "player", "progress.level"), "utf8"), "old");
  assert.equal(await fs.readFile(path.join(game, "profiles", "chat.log"), "utf8"), "private chat");
  assert.equal(await fs.readFile(path.join(game, "game.exe"), "utf8"), "asset");
  assert.ok(result.safetySnapshot);
  await saves.restore("game", "edition", game, result.safetySnapshot, { filter });
  assert.equal(await fs.readFile(path.join(game, "profiles", "player", "progress.level"), "utf8"), "new");
  assert.equal(locations.saveDirFor("game", { installDir: game, fixes: { saves: { path: filter, verified: "Source-confirmed community rollout" } } }), game);
  assert.equal(locations.saveDirFor("game", { fixes: { saves: false } }), null);
  const before = await fs.readFile(path.join(game, "players.xml"), "utf8");
  await fs.writeFile(path.join(snap.dir, "players.xml"), "<bad>");
  await assert.rejects(saves.restore("game", "edition", game, snap.id, { filter }));
  assert.equal(await fs.readFile(path.join(game, "players.xml"), "utf8"), before);
});
test("nested selection skips links and refuses empty restores", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-filter-empty-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const dest = path.join(root, "dest");
  await fs.mkdir(dest);
  await fs.writeFile(path.join(dest, "progress.sav"), "keep");
  const filter = { files: ["*.sav"] };
  assert.deepEqual(await selectedFiles(path.join(root, "missing"), filter), []);
  await assert.rejects(restoreFiltered(root, dest, filter), /no matching/);
  assert.equal(await fs.readFile(path.join(dest, "progress.sav"), "utf8"), "keep");
  const outside = path.join(root, "outside");
  const incoming = path.join(root, "incoming");
  await fs.mkdir(outside);
  await fs.mkdir(path.join(incoming, "linked"), { recursive: true });
  await fs.writeFile(path.join(outside, "progress.sav"), "private");
  await fs.writeFile(path.join(incoming, "linked", "progress.sav"), "replacement");
  await fs.symlink(outside, path.join(dest, "linked"), process.platform === "win32" ? "junction" : "dir");
  assert.deepEqual(await selectedFiles(dest, { files: ["linked/*.sav"] }), []);
  await assert.rejects(restoreFiltered(incoming, dest, { files: ["linked/*.sav"] }), /Symlink/);
  assert.equal(await fs.readFile(path.join(outside, "progress.sav"), "utf8"), "private");
});
