"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { bindSolarusSaveRoot, hashFile } = require("./solarusSaveRoot");
const { resolveLaunch } = require("./launchFixes");
const sha = data => crypto.createHash("sha256").update(data).digest("hex");
const tree = files => sha(Object.keys(files).sort().map(name => `${name}\0${sha(files[name])}\n`).join(""));
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-solarus-bind-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const engine = { "solarus-run.exe": "fixture runner", "libsolarus.dll": "fixture engine", "libphysfs.dll": "fixture filesystem" };
  const quest = { "quest.dat": 'quest{\n  write_dir = "zsdx",\n}\n', "main.lua": "-- fixture quest\n" };
  fs.mkdirSync(path.join(root, "data"));
  for (const [name, bytes] of Object.entries(engine)) fs.writeFileSync(path.join(root, name), bytes);
  for (const [name, bytes] of Object.entries(quest)) fs.writeFileSync(path.join(root, "data", name), bytes);
  const descriptor = { version: 1, platform: "win32", executableSha256: sha(engine["solarus-run.exe"]), runtimeTreeSha256: tree(engine), questTreeSha256: tree(quest), questDatSha256: sha(quest["quest.dat"]), writeDir: "zsdx" };
  const resolved = resolveLaunch("the-legend-of-zelda-mystery-of-solarus-dx", { launchPath: path.join(root, "solarus-run.exe"), args: [], info: { dir: root } });
  const context = { platform: "win32", executable: resolved.launchPath, installDir: root, args: resolved.args, cwd: root, gameClosed: true };
  return { root, descriptor, context };
}
test("the existing located DX resolver supplies the exact verifiable CLI quest", { skip: process.platform !== "win32" }, t => {
  const f = fixture(t);
  const binding = bindSolarusSaveRoot(f.descriptor, () => f.context);
  assert.ok(binding);
  assert.equal(binding.directory, path.join(os.userInfo().homedir, ".solarus", "zsdx"));
  assert.deepEqual(binding.filter, { files: ["save1.dat", "save2.dat", "save3.dat"] });
  assert.ok(Object.isFrozen(binding.filter.files));
  binding.assertCurrent();
  fs.writeFileSync(path.join(f.root, "error.txt"), "engine-generated log");
  binding.assertCurrent();
  f.descriptor.writeDir = "other-quest";
  binding.assertCurrent(); // Captured descriptor cannot be mutated by its caller.
});
test("browser handoff, GUI, wrong quest, CWD and unknown flags fail closed", { skip: process.platform !== "win32" }, t => {
  const f = fixture(t);
  const bad = [null, {}, { ...f.context, executable: "https://www.solarus-games.org/" },
    { ...f.context, executable: path.join(f.root, "solarus-launcher.exe") },
    { ...f.context, args: undefined }, { ...f.context, args: [] },
    { ...f.context, args: ["-suspend-unfocused=no", "other-quest"] },
    { ...f.context, args: ["-lua-console=yes", ...f.context.args] },
    { ...f.context, cwd: path.dirname(f.root) }, { ...f.context, platform: "linux" }];
  for (const ctx of bad) assert.equal(bindSolarusSaveRoot(f.descriptor, () => ctx), null);
  assert.equal(bindSolarusSaveRoot({ ...f.descriptor, writeDir: "other" }, () => f.context), null);
  assert.equal(bindSolarusSaveRoot({ ...f.descriptor, unknown: true }, () => f.context), null);
});
for (const file of ["solarus-run.exe", "libsolarus.dll", "libphysfs.dll", "data/quest.dat", "data/main.lua"]) {
  test(`changed ${file} invalidates a previously valid binding`, { skip: process.platform !== "win32" }, t => {
    const f = fixture(t), binding = bindSolarusSaveRoot(f.descriptor, () => f.context);
    assert.ok(binding);
    fs.appendFileSync(path.join(f.root, file), "changed");
    assert.throws(() => binding.assertCurrent(), { code: "SAVE_ROOT_CHANGED" });
    assert.equal(bindSolarusSaveRoot(f.descriptor, () => f.context), null);
  });
}
test("new injected files and changed effective arguments invalidate the binding", { skip: process.platform !== "win32" }, t => {
  const f = fixture(t), binding = bindSolarusSaveRoot(f.descriptor, () => f.context);
  f.context.args = ["-suspend-unfocused=no", path.join(f.root, "data"), "-lua-console=yes"];
  assert.throws(() => binding.assertCurrent(), { code: "SAVE_ROOT_CHANGED" });
  f.context.args.pop();
  fs.writeFileSync(path.join(f.root, "lua51.dll"), "unreviewed module");
  assert.equal(bindSolarusSaveRoot(f.descriptor, () => f.context), null);
});
test("junctioned quest fails even when content hashes match", { skip: process.platform !== "win32" }, t => {
  const f = fixture(t), other = path.join(f.root, "real-quest");
  fs.renameSync(path.join(f.root, "data"), other);
  fs.symlinkSync(other, path.join(f.root, "data"), "junction");
  assert.equal(bindSolarusSaveRoot(f.descriptor, () => f.context), null);
});
test("bounded file hashing refuses growth past its cap", t => {
  const f = fixture(t), file = path.join(f.root, "sample");
  fs.writeFileSync(file, "12345");
  assert.throws(() => hashFile(file, 4), /size/);
  assert.equal(hashFile(file, 5).hash, sha("12345"));
});
test("every bind and recheck requires a positively closed game", { skip: process.platform !== "win32" }, t => {
  const f = fixture(t);
  for (const value of [false, undefined, 1]) {
    f.context.gameClosed = value;
    assert.equal(bindSolarusSaveRoot(f.descriptor, () => f.context), null);
  }
  f.context.gameClosed = true;
  const binding = bindSolarusSaveRoot(f.descriptor, () => f.context);
  assert.ok(binding);
  f.context.gameClosed = false;
  assert.throws(() => binding.assertCurrent(), { code: "SAVE_ROOT_CHANGED" });
});
test("cached recheck reads names and strong identities but never rereads package bytes", { skip: process.platform !== "win32" }, t => {
  const f = fixture(t), binding = bindSolarusSaveRoot(f.descriptor, () => f.context);
  assert.ok(binding);
  const read = t.mock.method(fs, "readSync", () => { throw new Error("Unexpected full rehash"); });
  binding.assertCurrent();
  f.context.home = path.join(f.root, "invented-home");
  binding.assertCurrent(); // The reviewed Windows writer uses the process token.
  assert.equal(read.mock.callCount(), 0);
  const file = path.join(f.root, "libsolarus.dll"), old = fs.statSync(file);
  fs.writeFileSync(file, "different dll ");
  fs.utimesSync(file, old.atime, old.mtime);
  assert.throws(() => binding.assertCurrent(), { code: "SAVE_ROOT_CHANGED" });
});
test("growth during bounded reads cannot consume beyond cap plus one byte", t => {
  const f = fixture(t), file = path.join(f.root, "growing");
  fs.writeFileSync(file, "1234");
  const original = fs.readSync;
  let readBytes = 0, grown = false;
  t.mock.method(fs, "readSync", function(...args) {
    const count = original.apply(this, args);
    readBytes += count;
    if (!grown) { grown = true; fs.appendFileSync(file, "567890"); }
    return count;
  });
  assert.throws(() => hashFile(file, 4), /grew/);
  assert.equal(readBytes, 5);
});
