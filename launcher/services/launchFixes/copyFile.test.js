"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const writers = require("./writers");

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-copyfile-"));
  const exe = path.join(dir, "StardewModdingAPI.exe");
  fs.writeFileSync(exe, "");
  fs.writeFileSync(path.join(dir, "Stardew Valley.deps.json"), '{"v":1}');
  return { dir, ctx: { slug: "stardew-valley", platform: process.platform, info: { exe, dir } } };
}

const rule = { path: "{exeDir}/StardewModdingAPI.deps.json", params: { from: "{exeDir}/Stardew Valley.deps.json" } };

test("copy-file copies a missing target and refreshes it when the source changes", async () => {
  const { dir, ctx } = setup();
  const copy = writers.get("copy-file");
  await copy(rule, ctx);
  const target = path.join(dir, "StardewModdingAPI.deps.json");
  assert.equal(fs.readFileSync(target, "utf8"), '{"v":1}');
  fs.writeFileSync(path.join(dir, "Stardew Valley.deps.json"), '{"v":22}');
  await copy(rule, ctx);
  assert.equal(fs.readFileSync(target, "utf8"), '{"v":22}');
});

test("copy-file never reads or writes outside the install folder", async () => {
  const { dir, ctx } = setup();
  const outside = path.join(os.tmpdir(), `pb-outside-${process.pid}.json`);
  fs.writeFileSync(outside, "secret");
  await writers.get("copy-file")({ path: "{exeDir}/leak.json", params: { from: outside } }, ctx);
  assert.equal(fs.existsSync(path.join(dir, "leak.json")), false);
  await writers.get("copy-file")({ path: outside + ".copy", params: { from: "{exeDir}/Stardew Valley.deps.json" } }, ctx);
  assert.equal(fs.existsSync(outside + ".copy"), false);
});
