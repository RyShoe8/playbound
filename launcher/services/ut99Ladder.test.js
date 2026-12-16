const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { projectUt99Ladder: project, mergeUt99Ladder: merge, MAX_UT99_BYTES } = require("./ut99Ladder");
const { saveDirFor } = require("./saveLocations");
const { copyFiltered, restoreFiltered, validateFilter } = require("./filteredSaves");

const filter = { directory: { requires: "ut99-ladder", path: "{installDir}/System" }, files: ["User.ini"] };
// Public sample from steamcommunity.com/sharedfiles/filedetails/?id=3014645052
const slot = "1\\6\\6\\15\\3\\6\\0\\-1\\0\\-1\\0\\0\\M\\0\\1200";
const snapshot = "[UTMenu.SlotWindow]\nSaves[0]=" + slot + "\n[Botpack.Ladder]\nHasBeatenGame=True\n";
const prefs = "\xef\xbb\xbf[DefaultPlayer]\r\nName=Local\xff\r\n[Engine.Input]\r\nF=exec local.cfg\r\n";
const local = prefs + "[utmenu.slotwindow]\r\nsaves[0]=\r\nSaves[4]=" + slot + "\r\n[BotPack.Ladder]\r\nHasBeatenGame=False";
const expected = local.replace("saves[0]=", "saves[0]=" + slot).replace("False", "True");

test("exports only populated slots and completion, preserving other local bytes", () => {
  assert.equal(project(prefs + snapshot.replaceAll("\n", "\r\n")), snapshot);
  assert.equal(project(prefs + "[UTMenu.SlotWindow]\nSaves[2]=\n[Botpack.Ladder]\nHasBeatenGame=False"), "");
  assert.equal(merge(local, snapshot), expected);
  assert.equal(merge(expected, snapshot), expected);
  assert.equal(merge(prefs, snapshot), prefs + snapshot.replaceAll("\n", "\r\n"));
  assert.equal(merge("[UTMenu.SlotWindow]", snapshot), snapshot);
  assert.equal(merge("[Botpack.Ladder]\nHasBeatenGame=False", snapshot),
    "[Botpack.Ladder]\nHasBeatenGame=True\n[UTMenu.SlotWindow]\nSaves[0]=" + slot + "\n");
});

test("refuses ambiguous sections, bad fields, control bytes and non-projected snapshots", () => {
  for (const text of [snapshot + "[BOTPACK.LADDER]\n", snapshot + "hasbeatengame=False",
    snapshot.replace("Saves[0]", "Saves[5]"), snapshot.replace("Saves[0]", "+Saves[0]"),
    snapshot.replace(slot, slot + "\nsAVES[0]="), snapshot.replace(slot, "1\\0"),
    snapshot.replace(slot, "8" + slot.slice(1)), snapshot.replace("1200", "name?exec=evil"),
    snapshot.replace("1200", "name|quit"), snapshot.replace("True", "True;quit"),
    snapshot + "\0", snapshot + "\rOther=1", snapshot + "x".repeat(MAX_UT99_BYTES)]) {
    assert.throws(() => project(text), /UT99/);
    assert.throws(() => merge(text, snapshot), /UT99/);
  }
  for (const text of ["", prefs, snapshot + "Other=1\n", prefs + snapshot]) assert.throws(() => merge(local, text));
  assert.throws(() => merge("", snapshot));
  for (const extra of [{ files: ["*"] }, { xml: [] }, { directory: { ...filter.directory, path: "{installDir}" } }]) {
    assert.throws(() => validateFilter({ ...filter, ...extra }));
  }
});

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ut99-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const system = path.join(root, "System");
  const file = path.join(system, "User.ini");
  const exe = path.join(system, "UnrealTournament.exe");
  await fs.mkdir(system);
  await fs.writeFile(file, local, "latin1");
  return { root, system, file, exe, backup: path.join(root, "backup") };
}

test("only a unique, existing Windows game config can resolve", async t => {
  const { root, system, file, exe } = await fixture(t);
  const resolve = (extra = {}, slug = "unreal-tournament") => saveDirFor(slug, {
    platform: "win32", installDir: root, executable: exe,
    fixes: { saves: { win32: { path: filter, verified: "UT99 fixture" } } }, ...extra
  });
  await fs.writeFile(path.join(root, "UT_GOTY.exe"), "installer");
  assert.equal(resolve(), null);
  await fs.writeFile(exe, "game");
  assert.equal(resolve(), system);
  assert.equal(resolve({ installDir: system }), system);
  assert.equal(resolve({}, "other"), null);
  for (const arg of ["-USERINI=foo", "-sethomedir=C:/alt", "INI=other", "-mod=x"]) {
    assert.equal(resolve({ launchArgs: [arg] }), null);
  }
  const other = path.join(root, "System64");
  await fs.mkdir(other);
  await fs.writeFile(path.join(other, "User.ini"), local);
  assert.equal(resolve(), null);
  await fs.unlink(file);
  assert.equal(resolve(), null);
});

test("staged restore is selective and fails closed on injected content or missing config", async t => {
  const { system, file, exe, backup } = await fixture(t);
  await fs.writeFile(exe, "game");
  await fs.writeFile(file, prefs + snapshot, "latin1");
  await copyFiltered(system, backup, filter);
  const staged = path.join(backup, "User.ini");
  assert.equal(await fs.readFile(staged, "latin1"), snapshot);
  await fs.writeFile(file, local, "latin1");
  assert.equal(await restoreFiltered(backup, system, filter), 1);
  assert.equal(await fs.readFile(file, "latin1"), expected);
  await fs.appendFile(staged, "Other=evil\n");
  await assert.rejects(restoreFiltered(backup, system, filter));
  assert.equal(await fs.readFile(file, "latin1"), expected);
  await fs.writeFile(staged, snapshot);
  let calls = 0;
  await assert.rejects(restoreFiltered(backup, system, filter, async () => {
    if (++calls === 2) await fs.appendFile(file, "\r\nOther=changed");
  }), /changed/);
  assert.equal(await fs.readFile(file, "latin1"), expected + "\r\nOther=changed");
  await fs.unlink(file);
  await assert.rejects(restoreFiltered(backup, system, filter));
  await assert.rejects(fs.stat(file), { code: "ENOENT" });
});
