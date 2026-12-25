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
