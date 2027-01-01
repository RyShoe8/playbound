"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { hasManifest, carryPlayerFiles, preserveEditionData, mergeModFiles, modUpdateAction, restoreModFiles, snapshotModFiles, shouldUpdateEdition, writeManifest } = require("./autoUpdate");

test("a manual repair of a legacy install never edits another edition's shared preferences", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "edition-settings-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const previous = path.join(root, "previous"), staged = path.join(root, "staged");
  fs.mkdirSync(previous);
  fs.mkdirSync(staged);
  const donor = path.join(root, "defaults.ini");
  fs.writeFileSync(donor, "original");
  fs.linkSync(donor, path.join(staged, "options.ini"));
  fs.writeFileSync(path.join(previous, "options.ini"), "customized");
  fs.writeFileSync(path.join(previous, "unrelated.json"), "ignore");
  preserveEditionData(previous, staged);
  assert.equal(fs.readFileSync(donor, "utf8"), "original");
  assert.equal(fs.readFileSync(path.join(staged, "options.ini"), "utf8"), "customized");
  assert.ok(!fs.existsSync(path.join(staged, "unrelated.json")));
});

test("rollback keeps shipped files updateable and pre-update player edits protected", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-mod-restamp-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const target = path.join(root, "target"), incoming = path.join(root, "incoming");
  fs.mkdirSync(target); fs.mkdirSync(incoming);
  const oldTime = new Date("2020-01-01T00:00:00Z");
  const stamps = {};
  for (const name of ["mod.json", "settings.ini", "removed.txt"]) {
    const file = path.join(target, name);
    fs.writeFileSync(file, "old");
    fs.utimesSync(file, oldTime, oldTime);
    const stat = fs.statSync(file);
    stamps[name] = { size: stat.size, mtimeMs: stat.mtimeMs };
  }
  fs.writeFileSync(path.join(target, "settings.ini"), "player custom settings");
  fs.writeFileSync(path.join(incoming, "mod.json"), "new");
  fs.writeFileSync(path.join(incoming, "settings.ini"), "new defaults");
  const dir = path.join(root, "backup");
  const backup = { dir, ...snapshotModFiles(incoming, target, stamps, dir) };
  mergeModFiles(incoming, target, stamps);
  restoreModFiles(backup, target);
  assert.equal(fs.readFileSync(path.join(target, "mod.json"), "utf8"), "old");
  mergeModFiles(incoming, target, stamps);
  assert.equal(fs.readFileSync(path.join(target, "mod.json"), "utf8"), "new");
  assert.equal(fs.existsSync(path.join(target, "removed.txt")), false);
  assert.equal(fs.readFileSync(path.join(target, "settings.ini"), "utf8"), "player custom settings");
});

test("editions update once per new, comparable release", () => {
  assert.equal(shouldUpdateEdition({ fromVersion: "v0.5.5", toVersion: "0.5.7" }), true);
  assert.equal(shouldUpdateEdition({ fromVersion: "0.5.7", toVersion: "v0.5.7" }), false);
  assert.equal(shouldUpdateEdition({ fromVersion: "1.0", toVersion: "Latest release" }), false);
  assert.equal(shouldUpdateEdition({ fromVersion: "", toVersion: "1.0" }), false);
  assert.equal(shouldUpdateEdition({ fromVersion: "1.0", toVersion: "1.1", triedVersion: "v1.1" }), false);
});

test("mods compare tags, or remember a first value they cannot compare", () => {
  const github = { downloadKind: "github-zip", latestVersion: "v2" };
  assert.equal(modUpdateAction({ ...github, record: { version: "v1" } }), "update");
  assert.equal(modUpdateAction({ ...github, record: { version: "v2" } }), "none");
  assert.equal(modUpdateAction({ ...github, record: { version: "v1", autoUpdateTriedTo: "v2" } }), "none");
  const direct = { downloadKind: "direct-zip", latestVersion: "etag-b" };
  assert.equal(modUpdateAction({ ...direct, record: { version: "file.zip" } }), "remember");
  assert.equal(modUpdateAction({ ...direct, record: { latestSeen: "etag-b" } }), "none");
  assert.equal(modUpdateAction({ ...direct, record: { latestSeen: "etag-a" } }), "update");
  assert.equal(modUpdateAction({ downloadKind: "external", latestVersion: "1", record: {} }), "none");
  assert.equal(modUpdateAction({ ...github, record: { version: "v1", installerManagedExternally: true } }), "none");
  assert.equal(modUpdateAction({ downloadKind: "github-zip", latestVersion: null, record: { version: "v1" } }), "none");
});

test("an update keeps saves and edited settings but takes the new program files", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-carry-"));
  const oldDir = path.join(root, "old");
  const newDir = path.join(root, "new");
  const write = (dir, rel, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  };
  write(oldDir, "saves/slot1.sav", "progress");
  write(oldDir, "config.ini", "edited");
  write(oldDir, "defaults.dat", "old default");
  write(oldDir, "game.exe", "old exe");
  write(newDir, "config.ini", "shipped");
  write(newDir, "defaults.dat", "new default");
  write(newDir, "game.exe", "new exe");

  const now = Date.now();
  const installedAt = now - 60 * 60 * 1000;
  const longAgo = new Date(installedAt - 1000);
  fs.utimesSync(path.join(oldDir, "defaults.dat"), longAgo, longAgo);

  carryPlayerFiles(oldDir, newDir, installedAt);
  const read = (rel) => fs.readFileSync(path.join(newDir, rel), "utf8");
  assert.equal(read("saves/slot1.sav"), "progress");
  assert.equal(read("config.ini"), "edited");
  assert.equal(read("defaults.dat"), "new default");
  assert.equal(read("game.exe"), "new exe");
  fs.rmSync(root, { recursive: true, force: true });
});

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-update-"));
  const write = (rel, text, ageMs = 0) => {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, text);
    if (ageMs) {
      const when = new Date(Date.now() - ageMs);
      fs.utimesSync(full, when, when);
    }
  };
  return { root, write, read: (rel) => fs.readFileSync(path.join(root, rel), "utf8"), has: (rel) => fs.existsSync(path.join(root, rel)) };
}

test("v1 to v2 with a manifest: removed files go, player files stay, code is new", () => {
  const { root, write, read, has } = fixture();
  const HOUR = 60 * 60 * 1000;
  for (const [rel, text] of [["game.exe", "v1"], ["data/defaults.dat", "v1"], ["data/dropped.dat", "v1"], ["config.ini", "shipped"], ["engine.dll", "v1"]]) {
    write(`old/${rel}`, text, HOUR);
  }
  writeManifest(path.join(root, "old"));
  write("old/saves/slot1.sav", "progress");
  write("old/config.ini", "player edit");
  write("old/engine.dll", "tampered");
  for (const [rel, text] of [["game.exe", "v2"], ["data/defaults.dat", "v2"], ["config.ini", "shipped v2"], ["engine.dll", "v2"]]) {
    write(`new/${rel}`, text);
  }
  writeManifest(path.join(root, "new"));

  carryPlayerFiles(path.join(root, "old"), path.join(root, "new"), NaN);
  assert.equal(read("new/saves/slot1.sav"), "progress");
  assert.equal(read("new/config.ini"), "player edit");
  assert.equal(read("new/game.exe"), "v2");
  assert.equal(read("new/engine.dll"), "v2");
  assert.equal(read("new/data/defaults.dat"), "v2");
  assert.equal(has("new/data/dropped.dat"), false);
  fs.rmSync(root, { recursive: true, force: true });
});

test("a mod update keeps edits and removes what the release dropped", () => {
  const { root, write, read, has } = fixture();
  const target = path.join(root, "target");
  write("target/game-file.dat", "not the mod's");
  write("v1/mod/settings.cfg", "default");
  write("v1/mod/old.dat", "v1");
  write("v1/mod/main.dat", "v1");
  const stamps = mergeModFiles(path.join(root, "v1"), target, null);
  const later = new Date(Date.now() + 60 * 1000);
  fs.writeFileSync(path.join(target, "mod/settings.cfg"), "player edit");
  fs.utimesSync(path.join(target, "mod/settings.cfg"), later, later);
  write("v2/mod/settings.cfg", "new default");
  write("v2/mod/main.dat", "v2");
  mergeModFiles(path.join(root, "v2"), target, stamps);
  assert.equal(read("target/mod/settings.cfg"), "player edit");
  assert.equal(read("target/mod/main.dat"), "v2");
  assert.equal(has("target/mod/old.dat"), false);
  assert.equal(read("target/game-file.dat"), "not the mod's");
  fs.rmSync(root, { recursive: true, force: true });
});

test("a mod update can be undone exactly", () => {
  const { root, write, read, has } = fixture();
  const target = path.join(root, "target");
  write("target/game-file.dat", "base game's");
  write("v1/mod/main.dat", "v1");
  write("v1/mod/old.dat", "v1");
  write("v1/game-file.dat", "v1 replaces it");
  const stamps = mergeModFiles(path.join(root, "v1"), target, null);
  write("v2/mod/main.dat", "v2");
  write("v2/mod/new.dat", "v2");
  const rollback = { dir: path.join(root, "rollback") };
  Object.assign(rollback, snapshotModFiles(path.join(root, "v2"), target, stamps, rollback.dir));
  mergeModFiles(path.join(root, "v2"), target, stamps);
  assert.equal(has("target/mod/old.dat"), false);
  restoreModFiles(rollback, target);
  assert.equal(read("target/mod/main.dat"), "v1");
  assert.equal(read("target/mod/old.dat"), "v1");
  assert.equal(read("target/game-file.dat"), "v1 replaces it");
  assert.equal(has("target/mod/new.dat"), false);
  fs.rmSync(root, { recursive: true, force: true });
});

test("mod rollback without trustworthy metadata refuses changes", () => {
  const { root, write, read } = fixture();
  write("outside.dat", "keep");
  write("target/x.dat", "x");
  assert.throws(() => restoreModFiles({ dir: path.join(root, "rb"), saved: [], added: ["../outside.dat", "/etc/passwd"] }, path.join(root, "target")));
  assert.equal(read("outside.dat"), "keep");
  fs.rmSync(root, { recursive: true, force: true });
});

test("an install is only exact once it has a file record", () => {
  const { root, write } = fixture();
  write("game.exe", "v1");
  assert.equal(hasManifest(root), false);
  writeManifest(root);
  assert.equal(hasManifest(root), true);
  fs.rmSync(root, { recursive: true, force: true });
});

test("auto-update never goes backwards, and orders only plain versions", () => {
  const { compareVersions } = require("./autoUpdate");
  // HyperDisc Arena: a stale 0.2.0 label must not reinstall over v0.2.12.
  assert.equal(shouldUpdateEdition({ fromVersion: "v0.2.12", toVersion: "0.2.0" }), false);
  assert.equal(shouldUpdateEdition({ fromVersion: "v0.2.0", toVersion: "0.2.12" }), true);
  assert.equal(compareVersions("v0.2.12", "0.2.0"), 1);
  assert.equal(compareVersions("1.5", "1.5.0"), 0);
  // Unorderable labels still update on change, as before.
  assert.equal(compareVersions("release-20250330", "1.5"), null);
  assert.equal(shouldUpdateEdition({ fromVersion: "release-20240101", toVersion: "release-20250330" }), true);
});

function rollbackFixture(t) {
  const f = fixture();
  t.after(() => fs.rmSync(f.root, { recursive: true, force: true }));
  f.write("target/changed.cfg", "old!");
  f.write("target/deleted.cfg", "old!");
  f.write("target/dropped.cfg", "old!");
  f.write("incoming/changed.cfg", "new!");
  f.write("incoming/deleted.cfg", "new!");
  f.write("incoming/added.cfg", "new!");
  const target = path.join(f.root, "target");
  const incoming = path.join(f.root, "incoming");
  const stamps = {};
  for (const rel of ["changed.cfg", "deleted.cfg", "dropped.cfg"]) {
    const stat = fs.statSync(path.join(target, rel));
    stamps[rel] = { size: stat.size, mtimeMs: stat.mtimeMs };
  }
  const rollback = { dir: path.join(f.root, "rollback") };
  Object.assign(rollback, snapshotModFiles(incoming, target, stamps, rollback.dir));
  return { ...f, target, incoming, stamps, rollback };
}

test("rollback preserves same-size post-update edits, new files, and player deletions", t => {
  const f = rollbackFixture(t);
  mergeModFiles(f.incoming, f.target, f.stamps);
  const stat = fs.statSync(path.join(f.target, "changed.cfg"));
  f.write("target/changed.cfg", "edit");
  fs.utimesSync(path.join(f.target, "changed.cfg"), stat.atime, stat.mtime);
  f.write("target/added.cfg", "edit");
  f.write("target/unrelated.sav", "progress");
  fs.unlinkSync(path.join(f.target, "deleted.cfg"));
  const result = restoreModFiles(f.rollback, f.target);
  assert.equal(result.preserved, 3);
  assert.equal(f.read("target/changed.cfg"), "edit");
  assert.equal(f.read("target/added.cfg"), "edit");
  assert.equal(f.has("target/deleted.cfg"), false);
  assert.equal(f.read("target/dropped.cfg"), "old!");
  assert.equal(f.read("target/unrelated.sav"), "progress");
});

for (const damage of ["missing", "corrupt", "metadata", "missing metadata"]) {
  test(`rollback preflights ${damage} backups before deleting or restoring any target`, t => {
    const f = rollbackFixture(t);
    mergeModFiles(f.incoming, f.target, f.stamps);
    if (damage === "missing") fs.unlinkSync(path.join(f.rollback.dir, "dropped.cfg"));
    if (damage === "corrupt") f.write("rollback/dropped.cfg", "oops");
    if (damage === "metadata") f.write("rollback/.playbound-mod-rollback.json", "{}");
    if (damage === "missing metadata") fs.unlinkSync(path.join(f.rollback.dir, ".playbound-mod-rollback.json"));
    assert.throws(() => restoreModFiles(f.rollback, f.target));
    assert.equal(f.read("target/changed.cfg"), "new!");
    assert.equal(f.read("target/added.cfg"), "new!");
    assert.equal(f.has("target/dropped.cfg"), false);
  });
}

test("rollback supports a partial merge and repeat restore", t => {
  const f = rollbackFixture(t);
  f.write("target/changed.cfg", "new!");
  restoreModFiles(f.rollback, f.target);
  assert.equal(f.read("target/changed.cfg"), "old!");
  assert.deepEqual(restoreModFiles(f.rollback, f.target), { restored: 0, preserved: 0 });
});

for (const phase of ["update", "restore"]) {
  test(`${phase} refuses a locked destination without deleting the installed file`, t => {
    const f = rollbackFixture(t);
    if (phase === "restore") mergeModFiles(f.incoming, f.target, f.stamps);
    const originalRename = fs.renameSync;
    const locked = path.join(f.target, "changed.cfg");
    const rename = t.mock.method(fs, "renameSync", (source, dest) => {
      if (dest === locked) throw Object.assign(new Error("locked destination"), { code: "EPERM" });
      return originalRename(source, dest);
    });
    assert.throws(() => phase === "update" ? mergeModFiles(f.incoming, f.target, f.stamps)
      : restoreModFiles(f.rollback, f.target), /locked destination/);
    rename.mock.restore();
    assert.equal(f.read("target/changed.cfg"), phase === "update" ? "old!" : "new!");
    assert.equal(restoreModFiles(f.rollback, f.target).preserved, 0);
    assert.ok(!fs.readdirSync(f.target).some(name => name.startsWith(".playbound-mod-write-")));
  });
  test(`${phase} copy failure leaves whole files so rollback remains retryable`, t => {
    const f = rollbackFixture(t);
    if (phase === "restore") mergeModFiles(f.incoming, f.target, f.stamps);
    const originalCopy = fs.copyFileSync;
    const failingSource = path.join(phase === "update" ? f.incoming : f.rollback.dir, "changed.cfg");
    const copy = t.mock.method(fs, "copyFileSync", (source, dest, ...args) => {
      if (source === failingSource) {
        fs.writeFileSync(dest, "partial bytes");
        throw Object.assign(new Error("injected disk full"), { code: "ENOSPC" });
      }
      return originalCopy(source, dest, ...args);
    });
    assert.throws(() => phase === "update"
      ? mergeModFiles(f.incoming, f.target, f.stamps)
      : restoreModFiles(f.rollback, f.target), /injected disk full/);
    copy.mock.restore();
    assert.equal(f.read("target/changed.cfg"), phase === "update" ? "old!" : "new!");
    assert.equal(restoreModFiles(f.rollback, f.target).preserved, 0);
    assert.equal(f.read("target/changed.cfg"), "old!");
    assert.deepEqual(restoreModFiles(f.rollback, f.target), { restored: 0, preserved: 0 });
    assert.ok(!fs.readdirSync(f.target).some(name => name.startsWith(".playbound-mod-write-")));
  });
}

for (const rel of ["../outside.cfg", "nested/../../outside.cfg", "C:/outside.cfg", "C:outside.cfg", "file:stream", "dir./file", "dir /file"]) {
  test(`mod snapshot and merge reject unsafe saved path ${rel}`, t => {
    const f = rollbackFixture(t);
    f.write("outside.cfg", "keep");
    const stamps = { [rel]: { size: 4, mtimeMs: Date.now() } };
    assert.throws(() => snapshotModFiles(f.incoming, f.target, stamps, path.join(f.root, "bad-backup")));
    assert.throws(() => mergeModFiles(f.incoming, f.target, stamps));
    assert.equal(f.read("outside.cfg"), "keep");
    assert.equal(f.read("target/changed.cfg"), "old!");
  });
}

for (const location of ["target", "rollback"]) {
  test(`rollback rejects a ${location} directory junction before mutation`, t => {
    const f = rollbackFixture(t);
    mergeModFiles(f.incoming, f.target, f.stamps);
    f.write("outside/changed.cfg", "keep");
    const dir = path.join(f.root, location);
    fs.renameSync(dir, dir + "-original");
    fs.symlinkSync(path.join(f.root, "outside"), dir, "junction");
    assert.throws(() => restoreModFiles(f.rollback, f.target), /Unsafe mod file/);
    assert.equal(f.read("outside/changed.cfg"), "keep");
    assert.equal(f.read("target" + (location === "target" ? "-original" : "") + "/added.cfg"), "new!");
  });
}

test("merge and snapshot reject nested target junctions", t => {
  const f = rollbackFixture(t);
  f.write("outside/file.cfg", "keep");
  f.write("incoming/nested/file.cfg", "replace");
  fs.symlinkSync(path.join(f.root, "outside"), path.join(f.target, "nested"), "junction");
  assert.throws(() => snapshotModFiles(f.incoming, f.target, f.stamps, path.join(f.root, "backup2")), /Unsafe mod file/);
  assert.throws(() => mergeModFiles(f.incoming, f.target, f.stamps), /Unsafe mod file/);
  assert.equal(f.read("outside/file.cfg"), "keep");
  assert.equal(f.read("target/changed.cfg"), "old!");
});

test("missing files from an old mod record do not invalidate a new snapshot", t => {
  const f = rollbackFixture(t);
  f.stamps["already-missing.cfg"] = { size: 4, mtimeMs: Date.now() };
  Object.assign(f.rollback, snapshotModFiles(f.incoming, f.target, f.stamps, f.rollback.dir));
  mergeModFiles(f.incoming, f.target, f.stamps);
  restoreModFiles(f.rollback, f.target);
  assert.equal(f.read("target/changed.cfg"), "old!");
  assert.equal(f.has("target/already-missing.cfg"), false);
});

test("snapshot refuses backup directories that overlap game or incoming files", t => {
  const f = rollbackFixture(t);
  for (const dir of [f.target, path.join(f.target, "backup"), f.root, f.incoming]) {
    assert.throws(() => snapshotModFiles(f.incoming, f.target, f.stamps, dir), /overlap/);
  }
  assert.equal(f.read("target/changed.cfg"), "old!");
});

test("rollback preflights tampered traversal metadata before touching valid entries", t => {
  const f = rollbackFixture(t);
  mergeModFiles(f.incoming, f.target, f.stamps);
  f.write("outside.cfg", "keep");
  const file = path.join(f.rollback.dir, ".playbound-mod-rollback.json");
  const manifest = JSON.parse(fs.readFileSync(file));
  manifest.files["../outside.cfg"] = { before: null, after: "a".repeat(64) };
  fs.writeFileSync(file, JSON.stringify(manifest));
  f.rollback.added.push("../outside.cfg");
  assert.throws(() => restoreModFiles(f.rollback, f.target), /Unsafe mod path/);
  assert.equal(f.read("outside.cfg"), "keep");
  assert.equal(f.read("target/changed.cfg"), "new!");
  assert.equal(f.read("target/added.cfg"), "new!");
});


test("rollback hashes multi-chunk assets with bounded reads and the exact SHA-256 digest", t => {
  const f = rollbackFixture(t);
  const data = Buffer.alloc(3 * 64 * 1024 + 17);
  for (let i = 0; i < data.length; i++) data[i] = i % 251;
  fs.writeFileSync(path.join(f.target, "large.pak"), data);
  fs.writeFileSync(path.join(f.incoming, "large.pak"), data);
  const read = fs.readSync.bind(fs);
  let calls = 0;
  let maxLength = 0;
  t.mock.method(fs, "readSync", (fd, buffer, offset, length, position) => {
    maxLength = Math.max(maxLength, length);
    calls++;
    // Exercise short reads too: these are not EOF.
    return read(fd, buffer, offset, Math.min(length, 8191), position);
  });
  snapshotModFiles(f.incoming, f.target, f.stamps, f.rollback.dir);
  assert.ok(calls > 6);
  assert.ok(maxLength <= 64 * 1024);
  t.mock.restoreAll();
  const metadata = JSON.parse(fs.readFileSync(path.join(f.rollback.dir, ".playbound-mod-rollback.json")));
  const expected = require("node:crypto").createHash("sha256").update(data).digest("hex");
  assert.equal(metadata.files["large.pak"].before, expected);
  assert.equal(metadata.files["large.pak"].after, expected);
});

test("rollback hash closes the asset descriptor and propagates a read failure", t => {
  const f = rollbackFixture(t);
  const open = fs.openSync.bind(fs);
  const close = fs.closeSync.bind(fs);
  const opened = [];
  const closed = [];
  t.mock.method(fs, "openSync", (...args) => { const fd = open(...args); opened.push(fd); return fd; });
  t.mock.method(fs, "closeSync", fd => { closed.push(fd); return close(fd); });
  t.mock.method(fs, "readSync", () => { throw Object.assign(new Error("injected read failure"), { code: "EIO" }); });
  assert.throws(() => snapshotModFiles(f.incoming, f.target, f.stamps, f.rollback.dir), /injected read failure/);
  assert.equal(opened.length, 1);
  assert.deepEqual(closed, opened);
  t.mock.restoreAll();
  assert.equal(f.read("target/changed.cfg"), "old!");
});


for (const downloadKind of ["direct-zip", "github-zip"]) {
  test(`${downloadKind} mod updates reject numeric downgrades without ordering opaque tags`, () => {
    const record = downloadKind === "github-zip" ? { version: "v2.12" } : { version: "archive.zip", latestSeen: "v2.12" };
    assert.equal(modUpdateAction({ downloadKind, record, latestVersion: "2.9" }), "none");
    assert.equal(modUpdateAction({ downloadKind, record, latestVersion: "2.13" }), "update");
    assert.equal(modUpdateAction({ downloadKind, record, latestVersion: "release-20240101" }), "update");
    const opaque = { ...record, latestSeen: "release-20260101" };
    assert.equal(modUpdateAction({ downloadKind, record: opaque, latestVersion: "release-20240101" }), "update");
    assert.equal(modUpdateAction({ downloadKind, record: opaque, latestVersion: "1.0" }), "update");
  });
}
