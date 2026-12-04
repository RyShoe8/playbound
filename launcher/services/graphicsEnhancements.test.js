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
