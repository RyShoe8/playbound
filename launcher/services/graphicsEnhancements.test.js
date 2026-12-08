const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { prepare, reconcile, recipe, isEnabled } = require("./graphicsEnhancements");

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-graphics-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const exe = path.join(dir, "game.exe");
  const bytes = Buffer.alloc(128);
  bytes.write("MZ"); bytes.writeUInt32LE(64, 60); bytes.writeUInt32LE(0x4550, 64); bytes.writeUInt16LE(332, 68);
  fs.writeFileSync(exe, bytes);
  return { dir, exe };
}
const fixes = { graphics: { linux: { wrapper: "dxvk", api: "d3d9", arch: "x86" } } };

test("platform gating and explicit edition opt-out", () => {
  assert.equal(recipe(fixes, "win32"), null);
  assert.equal(recipe(fixes, "linux").wrapper, "dxvk");
  assert.equal(recipe({ graphics: { wrapper: "dgvoodoo", api: "d3d9", arch: "x64" } }, "win32"), null);
  const settings = { graphicsEnhancements: { "game:*": true, "game:other": false } };
  assert.equal(isEnabled(settings, "game", "default"), true);
  assert.equal(isEnabled(settings, "game", "other"), false);
});

test("enable, offline repeat, disable, and catalog removal are reversible", async t => {
  const { dir, exe } = fixture(t);
  const options = { fixes, exe, enabled: true, platform: "linux", loadPackage: async () => ({ "d3d9.dll": Buffer.from("wrapper") }) };
  assert.deepEqual(await prepare(options), { WINEDLLOVERRIDES: "d3d9=n,b" });
  await prepare(options);
  assert.equal(fs.readFileSync(path.join(dir, "d3d9.dll"), "utf8"), "wrapper");
  await prepare({ ...options, enabled: false });
  assert.equal(fs.existsSync(path.join(dir, "d3d9.dll")), false);
  await prepare(options);
  await prepare({ ...options, fixes: {} });
  assert.equal(fs.existsSync(path.join(dir, "d3d9.dll")), false);
});

test("existing DLLs block the whole apply before changing any file", t => {
  const { dir } = fixture(t);
  fs.writeFileSync(path.join(dir, "D3D9.DLL"), "player wrapper");
  assert.throws(() => reconcile(dir, { "d3d8.dll": Buffer.from("new"), "d3d9.dll": Buffer.from("new") }), /kept it unchanged/);
  assert.equal(fs.existsSync(path.join(dir, "d3d8.dll")), false);
  assert.equal(fs.readFileSync(path.join(dir, "D3D9.DLL"), "utf8"), "player wrapper");
});

test("player changes survive removal and wrong architecture never downloads", async t => {
  const { dir, exe } = fixture(t);
  reconcile(dir, { "d3d9.dll": Buffer.from("wrapper") });
  fs.writeFileSync(path.join(dir, "d3d9.dll"), "modified");
  reconcile(dir, {});
  assert.equal(fs.readFileSync(path.join(dir, "d3d9.dll"), "utf8"), "modified");
  await assert.rejects(prepare({ exe, enabled: true, platform: "linux", fixes: { graphics: { wrapper: "dxvk", api: "d3d9", arch: "x64" } }, loadPackage: () => assert.fail("must not download") }), /does not match/);
});

test("tampered ownership record cannot remove files outside the game", t => {
  const { dir } = fixture(t);
  fs.writeFileSync(path.join(dir, ".playbound-graphics.json"), JSON.stringify({ files: { "../other.dll": "a".repeat(64) } }));
  assert.throws(() => reconcile(dir, {}), /invalid/);
});

test("explicit platform removal overrides a default recipe without downloading", async t => {
  const { dir, exe } = fixture(t);
  reconcile(dir, { "d3d9.dll": Buffer.from("wrapper") });
  const removed = { graphics: { default: fixes.graphics.linux, linux: null } };
  assert.equal(recipe(removed, "linux"), null);
  await prepare({ fixes: removed, enabled: true, exe, platform: "linux", loadPackage: () => assert.fail("removed recipes must not download") });
  assert.equal(fs.existsSync(path.join(dir, "d3d9.dll")), false);
});

test("invalid packages fail before any ownership record or DLL is changed", t => {
  const { dir } = fixture(t);
  for (const files of [{ "../escape.dll": Buffer.from("bad") }, { "d3d9.dll": "not bytes" }, { "d3d9.dll": Buffer.alloc(0) }]) {
    assert.throws(() => reconcile(dir, files), /Invalid graphics package/);
    assert.deepEqual(fs.readdirSync(dir), ["game.exe"]);
  }
});

test("package members must match the selected API before installation", async t => {
  const { dir, exe } = fixture(t);
  await assert.rejects(prepare({ fixes, enabled: true, exe, platform: "linux", loadPackage: async () => ({ "dxgi.dll": Buffer.from("wrong API") }) }), /Invalid graphics package/);
  assert.deepEqual(fs.readdirSync(dir), ["game.exe"]);
});

test("renamed owned DLLs update and remove without leaving a second case variant", t => {
  const { dir } = fixture(t);
  reconcile(dir, { "d3d9.dll": Buffer.from("old") });
  fs.renameSync(path.join(dir, "d3d9.dll"), path.join(dir, "renaming.tmp"));
  fs.renameSync(path.join(dir, "renaming.tmp"), path.join(dir, "D3D9.DLL"));
  reconcile(dir, { "d3d9.dll": Buffer.from("new") });
  assert.equal(fs.readFileSync(path.join(dir, "D3D9.DLL"), "utf8"), "new");
  assert.equal(fs.readdirSync(dir).filter(n => /d3d9.dll/i.test(n)).length, 1);
  reconcile(dir, {});
  assert.equal(fs.readdirSync(dir).filter(n => /d3d9.dll/i.test(n)).length, 0);
});

test("linked graphics directories are rejected without modifying their targets", t => {
  const { dir } = fixture(t);
  const outside = path.join(dir, "outside");
  fs.mkdirSync(outside);
  const linked = path.join(dir, "linked");
  fs.symlinkSync(outside, linked, process.platform === "win32" ? "junction" : "dir");
  assert.throws(() => reconcile(linked, { "d3d9.dll": Buffer.from("wrapper") }), /Unsafe graphics directory/);
  assert.deepEqual(fs.readdirSync(outside), []);
});

test("atomic updates preserve hardlinked player files", t => {
  const { dir } = fixture(t);
  reconcile(dir, { "d3d9.dll": Buffer.from("old") });
  const player = path.join(dir, "player-backup.dll");
  fs.linkSync(path.join(dir, "d3d9.dll"), player);
  reconcile(dir, { "d3d9.dll": Buffer.from("new") });
  assert.equal(fs.readFileSync(player, "utf8"), "old");
});

test("unknown executable architecture never loads a graphics package", async t => {
  const { exe } = fixture(t);
  fs.writeFileSync(exe, "not a PE executable");
  await assert.rejects(prepare({ fixes, exe, enabled: true, platform: "linux", loadPackage: () => assert.fail("must not load") }), /does not match/);
});

test("linked DLL entries cannot be overwritten and survive recipe removal", t => {
  const { dir } = fixture(t);
  reconcile(dir, { "d3d9.dll": Buffer.from("wrapper") });
  fs.unlinkSync(path.join(dir, "d3d9.dll"));
  const outside = path.join(dir, "outside");
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, "settings"), "player");
  fs.symlinkSync(outside, path.join(dir, "d3d9.dll"), process.platform === "win32" ? "junction" : "dir");
  assert.throws(() => reconcile(dir, { "d3d9.dll": Buffer.from("new") }), /kept it unchanged/);
  reconcile(dir, {});
  assert.equal(fs.lstatSync(path.join(dir, "d3d9.dll")).isSymbolicLink(), true);
  assert.equal(fs.readFileSync(path.join(outside, "settings"), "utf8"), "player");
});

test("non-file and null ownership records fail without installing wrappers", t => {
  const { dir } = fixture(t);
  const record = path.join(dir, ".playbound-graphics.json");
  fs.writeFileSync(record, "null");
  assert.throws(() => reconcile(dir, { "d3d9.dll": Buffer.from("wrapper") }), /invalid/);
  fs.unlinkSync(record);
  fs.mkdirSync(record);
  assert.throws(() => reconcile(dir, { "d3d9.dll": Buffer.from("wrapper") }), /regular file/);
  assert.equal(fs.existsSync(path.join(dir, "d3d9.dll")), false);
});

test("linked DXVK cache roots fail before downloading or writing outside the cache", async t => {
  const { dir, exe } = fixture(t);
  const outside = path.join(dir, "outside");
  const cache = path.join(dir, "cache");
  fs.mkdirSync(outside);
  fs.mkdirSync(cache);
  fs.symlinkSync(outside, path.join(cache, "dxvk"), process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(prepare({ fixes, exe, enabled: true, platform: "linux", cacheDir: cache }), /Unsafe graphics directory/);
  assert.deepEqual(fs.readdirSync(outside), []);
});

test("interrupted replacement records remain removable", t => {
  const { dir } = fixture(t);
  reconcile(dir, { "d3d9.dll": Buffer.from("old") });
  const record = path.join(dir, ".playbound-graphics.json");
  const old = JSON.parse(fs.readFileSync(record)).files["d3d9.dll"];
  fs.writeFileSync(record, JSON.stringify({ files: { "d3d9.dll": [old, "a".repeat(64)] } }));
  reconcile(dir, {});
  assert.equal(fs.existsSync(path.join(dir, "d3d9.dll")), false);
});
