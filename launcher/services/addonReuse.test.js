"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { canReuse, reuseAddon, extractReusable, baseFileFilter, mergeInto } = require("./addonReuse");

const pack = { id: "pack", name: "Pack", url: "https://example.test/p.7z", fileName: "p.7z",
  sha256: "a".repeat(64), extract: true, reuse: true, dest: "Pack-1.0" };

function room(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "addon-reuse-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return (name) => {
    const dir = path.join(root, name);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  };
}
const unpack = (files) => async (_archive, dir) => {
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
};
async function install(root, addon = pack, files = { "a.vp": "one", "data/b.tbl": "two" }) {
  const target = path.join(root, addon.dest || "");
  fs.mkdirSync(target, { recursive: true });
  await extractReusable(addon, "archive", root, target, unpack(files));
  return target;
}

test("only extracted, checksummed add-ons marked reuse are shared", () => {
  assert.equal(canReuse(pack), true);
  for (const change of [{ reuse: false }, { extract: false }, { sha256: undefined }]) {
    assert.equal(canReuse({ ...pack, ...change }), false);
  }
});

test("a second install takes the files from the first without a download", async (t) => {
  const dir = room(t);
  const first = dir("first"), second = dir("second");
  await install(first);
  const target = path.join(second, pack.dest);
  assert.equal(await reuseAddon(pack, second, target, [first]), true);
  assert.equal(fs.readFileSync(path.join(target, "data/b.tbl"), "utf8"), "two");
  assert.equal(fs.statSync(path.join(target, "a.vp")).ino, fs.statSync(path.join(first, "Pack-1.0/a.vp")).ino);
  // Removing the first leaves the second whole, and it can be the donor from now on.
  fs.rmSync(first, { recursive: true });
  const third = dir("third");
  assert.equal(await reuseAddon(pack, third, path.join(third, pack.dest), [first, second]), true);
  assert.equal(fs.readFileSync(path.join(third, "Pack-1.0/a.vp"), "utf8"), "one");
});

test("a damaged, missing or different copy is downloaded again", async (t) => {
  const dir = room(t);
  const first = dir("first"), second = dir("second");
  await install(first);
  const target = path.join(second, pack.dest);
  assert.equal(await reuseAddon({ ...pack, sha256: "b".repeat(64) }, second, target, [first]), false);
  fs.writeFileSync(path.join(first, "Pack-1.0/a.vp"), "changed size");
  assert.equal(await reuseAddon(pack, second, target, [first]), false);
  fs.rmSync(path.join(first, "Pack-1.0/a.vp"));
  assert.equal(await reuseAddon(pack, second, target, [first]), false);
});

test("a tampered record cannot read outside the donor", async (t) => {
  const dir = room(t);
  const first = dir("first"), second = dir("second");
  fs.writeFileSync(path.join(dir("secret"), "x"), "hi");
  fs.writeFileSync(path.join(first, ".playbound-addons.json"),
    JSON.stringify({ [pack.sha256]: { dest: "", files: [{ path: "../secret/x", size: 2 }] } }));
  assert.equal(await reuseAddon(pack, second, path.join(second, "p"), [first]), false);
});

test("two packs can fill the same folder", async (t) => {
  const root = room(t)("game");
  await install(root);
  await install(root, { ...pack, sha256: "c".repeat(64) }, { "data/c.tbl": "three" });
  assert.deepEqual(fs.readdirSync(path.join(root, "Pack-1.0/data")).sort(), ["b.tbl", "c.tbl"]);
  assert.equal(fs.existsSync(path.join(root, ".playbound-addon")), false);
});

test("the base game is copied out of an edition without its add-ons", async (t) => {
  const dir = room(t);
  const root = dir("edition"), copy = dir("copy");
  fs.writeFileSync(path.join(root, "FS2.exe"), "exe");
  await install(root);
  fs.writeFileSync(path.join(root, "Pack-1.0/cache"), "made by the game");
  await install(root, { ...pack, dest: "", sha256: "d".repeat(64) }, { "loose.txt": "x" });
  await fs.promises.cp(root, copy, { recursive: true, filter: baseFileFilter(root) });
  assert.deepEqual(fs.readdirSync(copy), ["FS2.exe"]);
});

test("merging keeps other files and replaces same-named ones", async (t) => {
  const dir = room(t);
  const from = dir("from"), to = dir("to");
  fs.mkdirSync(path.join(from, "m")); fs.mkdirSync(path.join(to, "m"));
  fs.writeFileSync(path.join(from, "m/new"), "new"); fs.writeFileSync(path.join(from, "same"), "new");
  fs.writeFileSync(path.join(to, "m/old"), "old"); fs.writeFileSync(path.join(to, "same"), "old");
  await mergeInto(from, to);
  assert.deepEqual(fs.readdirSync(path.join(to, "m")).sort(), ["new", "old"]);
  assert.equal(fs.readFileSync(path.join(to, "same"), "utf8"), "new");
  assert.equal(fs.existsSync(from), false);
});
