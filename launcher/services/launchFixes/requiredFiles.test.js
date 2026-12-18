"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const requiredFiles = require("./requiredFiles");

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-required-"));
  const exeDir = path.join(root, "game");
  const downloads = path.join(root, "Downloads");
  fs.mkdirSync(exeDir, { recursive: true });
  fs.mkdirSync(downloads, { recursive: true });
  const fixes = {
    requiredFiles: [{
      id: "pack",
      label: "asset pack",
      fileName: "\\.galleanpack$",
      downloadName: "galleanpack.*\\.zip$|\\.galleanpack$",
      searchDirs: ["{exeDir}/Assets", "{exeDir}"],
      dest: "{exeDir}/Assets",
      pageUrl: "https://example.com/pack",
    }],
  };
  const calls = { ask: 0, opened: [], picked: 0 };
  const ctx = {
    platform: process.platform,
    exeDir,
    installDir: exeDir,
    downloadsDir: downloads,
    title: "Gallean",
    ask: async () => { calls.ask += 1; return { response: calls.answer ?? 0 }; },
    openUrl: async (url) => { calls.opened.push(url); },
    pickFile: async () => { calls.picked += 1; return calls.pickPath ?? null; },
    extractZip: async (zip, dest) => {
      const inner = path.join(dest, "pack");
      fs.mkdirSync(inner, { recursive: true });
      fs.writeFileSync(path.join(inner, "assets.galleanpack"), fs.readFileSync(zip));
    },
  };
  return { root, exeDir, downloads, fixes, ctx, calls };
}

test("an installed file lets the launch go on without asking", async () => {
  const { exeDir, fixes, ctx, calls } = setup();
  fs.mkdirSync(path.join(exeDir, "Assets"));
  fs.writeFileSync(path.join(exeDir, "Assets", "a.galleanpack"), "x");
  assert.deepEqual(await requiredFiles.ensure(fixes, ctx), { ok: true });
  assert.equal(calls.ask, 0);
});

test("a missing file with nothing downloaded opens the page and stops the launch", async () => {
  const { fixes, ctx, calls } = setup();
  const result = await requiredFiles.ensure(fixes, ctx);
  assert.equal(result.ok, false);
  assert.match(result.note, /press Play again/);
  assert.deepEqual(calls.opened, ["https://example.com/pack"]);
});

test("a finished zip in Downloads is unpacked into dest and the download is kept", async () => {
  const { exeDir, downloads, fixes, ctx, calls } = setup();
  fs.writeFileSync(path.join(downloads, "assets.galleanpack.zip.crdownload"), "partial");
  const zip = path.join(downloads, "assets.galleanpack.zip");
  fs.writeFileSync(zip, "pack-bytes");
  assert.deepEqual(await requiredFiles.ensure(fixes, ctx), { ok: true });
  assert.equal(calls.ask, 0);
  assert.equal(fs.readFileSync(path.join(exeDir, "Assets", "assets.galleanpack"), "utf8"), "pack-bytes");
  assert.ok(fs.existsSync(zip));
  assert.deepEqual(fs.readdirSync(path.join(exeDir, "Assets")), ["assets.galleanpack"]);
});

test("a bare file can be chosen with the picker and is copied into dest", async () => {
  const { root, exeDir, fixes, ctx, calls } = setup();
  const chosen = path.join(root, "my.galleanpack");
  fs.writeFileSync(chosen, "pack");
  calls.answer = 1; // "Choose file…"
  calls.pickPath = chosen;
  assert.deepEqual(await requiredFiles.ensure(fixes, ctx), { ok: true });
  assert.equal(fs.readFileSync(path.join(exeDir, "Assets", "my.galleanpack"), "utf8"), "pack");
  assert.ok(fs.existsSync(chosen));
});

test("cancel and a wrong file never launch", async () => {
  const { root, fixes, ctx, calls } = setup();
  calls.answer = 2;
  assert.equal((await requiredFiles.ensure(fixes, ctx)).ok, false);
  const wrong = path.join(root, "readme.txt");
  fs.writeFileSync(wrong, "nope");
  calls.answer = 1;
  calls.pickPath = wrong;
  await assert.rejects(requiredFiles.ensure(fixes, ctx), /not the asset pack/);
});

test("rules for other platforms or editions are ignored", async () => {
  const { fixes, ctx, calls } = setup();
  const other = process.platform === "win32" ? "linux" : "win32";
  const scoped = { requiredFiles: [{ ...fixes.requiredFiles[0], platforms: [other] }] };
  assert.deepEqual(await requiredFiles.ensure(scoped, ctx), { ok: true });
  const edition = { requiredFiles: [{ ...fixes.requiredFiles[0], editions: ["gallean"] }] };
  assert.deepEqual(await requiredFiles.ensure(edition, { ...ctx, editionSlug: "official" }), { ok: true });
  assert.equal(calls.ask, 0);
  assert.deepEqual(await requiredFiles.ensure(null, ctx), { ok: true });
});
