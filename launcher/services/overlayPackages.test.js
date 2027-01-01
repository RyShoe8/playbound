"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { overlaySteps, applyOverlayPackage, installerRunner, findBaseRoot, assertExpectedPaths } = require("./overlayPackages");

const NSIS = Buffer.concat([Buffer.from("MZ stub"), Buffer.from("efbeadde4e756c6c736f6674496e7374", "hex")]);
const MD5 = "0123456789abcdef0123456789abcdef";

function sandbox(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "overlay-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("a RAR patch can replace a read-only file without touching other settings", async t => {
  const root = sandbox(t);
  const destDir = path.join(root, "Mods");
  const folder = path.join(destDir, "Mod", "Sound");
  const old = path.join(folder, "sample.wav");
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(old, "old", { mode: 0o444 });
  fs.writeFileSync(path.join(folder, "settings.ini"), "user");
  await applyOverlayPackage({
    file: "update.RAR", destDir,
    extractArchive: async (_, dir) => {
      assert.deepEqual(fs.readdirSync(dir), []);
      fs.mkdirSync(path.join(dir, "Mod", "Sound"), { recursive: true });
      fs.writeFileSync(path.join(dir, "Mod", "Sound", "sample.wav"), "new");
    },
  });
  assert.equal(fs.readFileSync(old, "utf8"), "new");
  assert.equal(fs.readFileSync(path.join(folder, "settings.ini"), "utf8"), "user");
  assert.deepEqual(fs.readdirSync(root), ["Mods"]);
});

test("a failed RAR extraction or file/folder collision leaves the existing folder intact", async t => {
  const root = sandbox(t);
  const destDir = path.join(root, "Mods");
  fs.mkdirSync(path.join(destDir, "Saves"), { recursive: true });
  const save = path.join(destDir, "Saves", "slot1");
  fs.writeFileSync(save, "keep");
  for (const fail of [true, false]) {
    await assert.rejects(applyOverlayPackage({
      file: "update.rar", destDir,
      extractArchive: async (_, dir) => {
        fs.writeFileSync(path.join(dir, "Saves"), "conflict");
        if (fail) throw Error("incomplete");
      },
    }), fail ? /incomplete/ : /conflicts/);
    assert.equal(fs.readFileSync(save, "utf8"), "keep");
    assert.deepEqual(fs.readdirSync(root), ["Mods"]);
  }
});

test("lists the main overlay first, then patches in catalog order", () => {
  const steps = overlaySteps({
    overlayUrl: "https://example.test/mod.zip", overlayDest: "Mods", checksumMd5: MD5,
    extraOverlays: [{ url: "https://example.test/p1.zip" }, { url: "https://example.test/p2.exe", dest: "Mods", installerName: "p2.exe" }],
  });
  assert.deepEqual(steps.map((s) => [s.url, s.dest, s.installerName]), [
    ["https://example.test/mod.zip", "Mods", null], ["https://example.test/p1.zip", "", null], ["https://example.test/p2.exe", "Mods", "p2.exe"],
  ]);
  assert.throws(() => overlaySteps({ extraOverlays: [{ url: "http://example.test/p.zip" }] }), /secure address/);
  assert.throws(() => overlaySteps({ overlayUrl: "https://a.test/a", archiveInstallerName: "..\\x.exe" }), /Unsafe/);
});

test("runs an installer only for a pinned locate-then-nsis recipe on Windows", () => {
  const pinned = { checksumMd5: MD5 };
  assert.equal(typeof installerRunner({ kind: "locate-then-nsis" }, pinned, "win32"), "function");
  assert.equal(installerRunner({ kind: "locate-then-nsis" }, {}, "win32"), null);
  assert.equal(installerRunner({ kind: "locate-then-zip" }, pinned, "win32"), null);
  assert.equal(installerRunner({ kind: "locate-then-nsis" }, pinned, "linux"), null);
});

test("finds a setup program inside an archive and refuses it without approval", async (t) => {
  const dir = sandbox(t);
  const file = path.join(dir, "mod.zip");
  fs.writeFileSync(file, "archive");
  const extractArchive = async (_file, dest) => {
    fs.mkdirSync(path.join(dest, "inner"), { recursive: true });
    fs.writeFileSync(path.join(dest, "inner", "Setup.exe"), NSIS);
  };
  const options = { file, destDir: path.join(dir, "game", "Mods"), installerName: "setup.exe", extractArchive };
  await assert.rejects(applyOverlayPackage(options), /not approved to run/);
  const runs = [];
  await applyOverlayPackage({ ...options, runInstaller: async (exe, dest) => runs.push([path.basename(exe), dest]) });
  assert.deepEqual(runs, [["Setup.exe", options.destDir]]);
  assert.equal(fs.existsSync(`${file}-unpacked`), false);
  await assert.rejects(applyOverlayPackage({ ...options, installerName: "other.exe" }), /does not contain/);
});

test("still hands ordinary packages to the archive extractor", async (t) => {
  const dir = sandbox(t);
  const seen = [];
  for (const name of ["mod.zip", "selfextract.exe"]) {
    const file = path.join(dir, name);
    fs.writeFileSync(file, "MZ plain");
    await applyOverlayPackage({ file, destDir: dir, extractArchive: async (f) => seen.push(path.basename(f)) });
  }
  assert.deepEqual(seen, ["mod.zip", "selfextract.exe"]);
});

test("finds the base root from its program folder, itself or the folder above", (t) => {
  const dir = sandbox(t);
  const root = path.join(dir, "Far Cry");
  fs.mkdirSync(path.join(root, "Bin32"), { recursive: true });
  fs.mkdirSync(path.join(root, "FCData"));
  const markers = ["Bin32", "FCData"];
  for (const start of [root, path.join(root, "Bin32"), dir]) assert.equal(findBaseRoot(start, markers), root);
  assert.equal(findBaseRoot(path.join(root, "Bin32"), ["Bin32", "Missing"]), null);
  assert.equal(findBaseRoot(dir, undefined), dir);
});

test("reports a mod that did not land in place", (t) => {
  const dir = sandbox(t);
  fs.writeFileSync(path.join(dir, "here.txt"), "");
  assertExpectedPaths(dir, ["here.txt"]);
  assertExpectedPaths(dir, undefined);
  assert.throws(() => assertExpectedPaths(dir, ["Mods/Example/ModDesc.txt"]), /did not install completely/);
  assert.throws(() => assertExpectedPaths(path.join(dir, "game"), ["../here.txt"]), /did not install completely/);
});

test("staged editions require the game and all selected content before launch discovery", t => {
  const root = sandbox(t);
  const expected = ["engine.exe", "campaign-1", "media-2"];
  const check = () => assertExpectedPaths(root, expected, { requireContent: true });
  fs.writeFileSync(path.join(root, "editor.exe"), "helper");
  assert.throws(check, /engine\.exe/);
  fs.writeFileSync(path.join(root, "engine.exe"), "");
  assert.throws(check, /engine\.exe has no content/);
  fs.writeFileSync(path.join(root, "engine.exe"), "game");
  fs.mkdirSync(path.join(root, "campaign-1"));
  assert.throws(check, /campaign-1 has no content/);
  fs.writeFileSync(path.join(root, "campaign-1", "missions.vp"), "missions");
  assert.throws(check, /media-2/);
  fs.mkdirSync(path.join(root, "media-2"));
  fs.writeFileSync(path.join(root, "media-2", "assets.vp"), "assets");
  assert.doesNotThrow(check);
  assert.doesNotThrow(() => assertExpectedPaths(root, undefined));
});

test("requires the original executable and nonempty game data before copying", (t) => {
  const dir = sandbox(t);
  const root = path.join(dir, "Original");
  const bin = path.join(root, "EXE");
  fs.mkdirSync(bin, { recursive: true });
  fs.mkdirSync(path.join(root, "DATA"));
  fs.writeFileSync(path.join(bin, "Uninstall.exe"), "other");
  const dirs = ["DATA", "EXE"];
  const files = ["EXE/Game.exe", "DATA\\Required.res"];
  assert.equal(findBaseRoot(root, dirs, files), null);
  fs.writeFileSync(path.join(bin, "Game.exe"), "game");
  fs.writeFileSync(path.join(root, "DATA", "Required.res"), "");
  assert.equal(findBaseRoot(root, dirs, files), null);
  fs.writeFileSync(path.join(root, "DATA", "Required.res"), "data");
  for (const start of [bin, root, dir]) assert.equal(findBaseRoot(start, dirs, files), root);
  assert.equal(findBaseRoot(root, ["Missing"], files), null);
  assert.equal(findBaseRoot(root, undefined, files), root);
  assert.equal(findBaseRoot(root, undefined, ["DATA"]), null);
  for (const invalid of ["", ".", "../EXE/Game.exe", "..\\EXE\\Game.exe", "/EXE/Game.exe", "C:/EXE/Game.exe"]) {
    assert.equal(findBaseRoot(root, undefined, [invalid]), null);
  }
});
