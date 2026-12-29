"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { script } = require("./windowsZip");

test("Windows ZIP fallback loads its own module and propagates extraction errors", {
  skip: process.platform !== "win32",
}, t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-zip-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ps = path.join(root, "extract.ps1");
  const zip = path.join(root, "edition [1].zip");
  const dest = path.join(root, "installed game");
  fs.writeFileSync(ps, script);
  const run = (...args) => spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive",
    "-ExecutionPolicy", "Bypass", ...args], { cwd: root, encoding: "utf8", windowsHide: true, timeout: 30000 });
  const extract = () => run("-File", ps, "-Zip", zip, "-Dest", dest);
  fs.mkdirSync(dest);
  fs.writeFileSync(zip, "broken");
  const bad = extract();
  assert.ok(bad.status > 0, bad.stderr);
  fs.unlinkSync(zip);
  fs.mkdirSync(path.join(root, "content"));
  fs.writeFileSync(path.join(root, "content", "test.txt"), "data");
  const made = run("-Command", "Add-Type -AssemblyName System.IO.Compression.FileSystem; " +
    "[IO.Compression.ZipFile]::CreateFromDirectory((Join-Path $PWD 'content'),(Join-Path $PWD 'edition [1].zip'))");
  assert.equal(made.status, 0, made.stderr);
  const good = extract();
  assert.equal(good.status, 0, good.stderr);
  assert.equal(fs.readFileSync(path.join(dest, "test.txt"), "utf8"), "data");
});
