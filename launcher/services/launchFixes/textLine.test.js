"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { runConfigs, undoAfterPlay } = require("./catalogFixes");

const LINE = "mod my_mod_db.pack;";
const utf16 = (text) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]);

function setup(t, params = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-textline-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "scripts", "user.script.txt");
  const fixes = { configs: [{ writer: "text-line", path: "{installDir}/scripts/user.script.txt", editions: ["my-mod"],
    params: { line: LINE, encoding: "utf16le", whilePlaying: true, ...params } }] };
  const ctx = { slug: "game", editionSlug: "my-mod", platform: process.platform, info: { dir, exe: path.join(dir, "Play.exe") } };
  const put = (buf) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, buf); };
  return { file, fixes, ctx, put };
}

test("text-line creates the list in the asked encoding and deletes it again after play", async (t) => {
  const { file, fixes, ctx } = setup(t);
  await runConfigs(fixes, ctx);
  assert.deepEqual(fs.readFileSync(file), utf16(`${LINE}\r\n`));
  await runConfigs(fixes, ctx);
  assert.deepEqual(fs.readFileSync(file), utf16(`${LINE}\r\n`), "not added twice");
  await undoAfterPlay(fixes, ctx);
  assert.equal(fs.existsSync(file), false);
});

test("text-line keeps the player's other lines and the file's own encoding", async (t) => {
  for (const encode of [utf16, (text) => Buffer.from(text)]) {
    const { file, fixes, ctx, put } = setup(t);
    const original = encode("mod other.pack;\r\ngfx_fps 60;\r\n");
    put(original);
    await runConfigs(fixes, ctx);
    assert.deepEqual(fs.readFileSync(file), encode(`${LINE}\r\nmod other.pack;\r\ngfx_fps 60;\r\n`));
    await undoAfterPlay(fixes, ctx);
    assert.deepEqual(fs.readFileSync(file), original);
  }
});

test("text-line leaves other editions alone, and stays put without whilePlaying", async (t) => {
  const other = setup(t);
  await runConfigs(other.fixes, { ...other.ctx, editionSlug: "official" });
  assert.equal(fs.existsSync(other.file), false);
  const kept = setup(t, { whilePlaying: false });
  await runConfigs(kept.fixes, kept.ctx);
  await undoAfterPlay(kept.fixes, kept.ctx);
  assert.equal(fs.existsSync(kept.file), true);
});
