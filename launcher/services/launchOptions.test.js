"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const options = require("./launchOptions");
const writers = require("./launchFixes/writers");
const catalogFixes = require("./launchFixes/catalogFixes");

const widescreen = {
  id: "widescreen",
  label: "Widescreen",
  description: "Fills a 16:9 screen.",
  whenOn: [{ writer: "ini-set", path: "{installDir}/game.ini", params: { section: "Display", set: { Widescreen: 1 } } }],
  whenOff: [{ writer: "ini-set", path: "{installDir}/game.ini", params: { section: "Display", set: { Widescreen: 0 } } }],
};
const fps = {
  id: "highFps",
  label: "Unlock 60 FPS",
  description: "Raises the frame cap.",
  onlineSafe: false,
  platforms: ["win32"],
  whenOn: [{ writer: "ini-set", path: "{installDir}/game.ini", params: { section: "Display", set: { MaxFPS: 60 } } }],
};
const fixes = { options: [widescreen, fps] };

test("partially applied enhancements retain their off rules", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "option-partial-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const ini = path.join(dir, "game.ini");
  fs.writeFileSync(ini, "[Display]\nWidescreen=0\n");
  const partial = { options: [{ ...widescreen, whenOn: [...widescreen.whenOn, { writer: "unknown-writer" }] }] };
  const input = { fixes: partial, slug: "g", ctx: { info: { dir }, platform: "win32" } };
  let settings = await options.applyOptions({ ...input, settings: options.choose({}, "g", null, "widescreen", true) });
  assert.match(fs.readFileSync(ini, "utf8"), /Widescreen=1/);
  settings = options.choose(settings, "g", null, "widescreen", false);
  const restored = await options.applyOptions({ ...input, settings });
  assert.match(fs.readFileSync(ini, "utf8"), /Widescreen=0/);
  assert.deepEqual(restored.launchOptionsApplied, {});
});

test("failed real config writes retain reversal state and retry successfully", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "option-retry-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const ini = path.join(dir, "game.ini");
  fs.mkdirSync(ini); // Reading a directory as an INI fails on supported desktops.
  const settings = { launchOptionsApplied: { "g:*": { widescreen: true } } };
  const input = { fixes: { options: [widescreen] }, slug: "g", settings, ctx: { info: { dir }, platform: "win32" } };
  assert.equal(await options.applyOptions(input), null);
  assert.equal(settings.launchOptionsApplied["g:*"].widescreen, true);
  fs.rmdirSync(ini);
  fs.writeFileSync(ini, "[Display]\nWidescreen=1\nResX=1280\n");
  const result = await options.applyOptions(input);
  assert.deepEqual(result.launchOptionsApplied, {});
  assert.match(fs.readFileSync(ini, "utf8"), /Widescreen=0\nResX=1280/);
});

test("only tweaks for this platform are offered, all off by default", () => {
  assert.deepEqual(options.optionsFor(fixes, { platform: "linux" }).map((o) => o.id), ["widescreen"]);
  const shown = options.describe(fixes, {}, "g", null, "win32");
  assert.deepEqual(shown.map((o) => [o.id, o.on, o.onlineSafe]), [["widescreen", false, true], ["highFps", false, false]]);
  assert.deepEqual(options.optionsFor({ options: [{ id: "bad-id", whenOn: [{}] }] }), []);
});

test("an edition's choice wins over the game-wide one", () => {
  let settings = options.choose({}, "g", null, "widescreen", true);
  assert.equal(options.isOn(settings, "g", "classic", "widescreen"), true);
  settings = options.choose(settings, "g", "classic", "widescreen", false);
  assert.equal(options.isOn(settings, "g", "classic", "widescreen"), false);
  assert.equal(options.isOn(settings, "g", "remaster", "widescreen"), true);
});

test("switching a tweak on writes it, and off puts the setting back once", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "launch-options-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const ini = path.join(dir, "game.ini");
  fs.writeFileSync(ini, "[Display]\nResX=1920\nWidescreen=0\n");
  const ctx = { info: { dir }, platform: "linux" };
  const calls = [];
  const run = (f, c) => { calls.push(f.configs[0].params.set); return catalogFixes.runConfigs(f, c); };

  let settings = options.choose({}, "g", null, "widescreen", true);
  settings = await options.applyOptions({ fixes, slug: "g", editionSlug: "e", settings, ctx, run });
  assert.equal(fs.readFileSync(ini, "utf8"), "[Display]\nResX=1920\nWidescreen=1\n");
  assert.deepEqual(settings.launchOptionsApplied, { "g:e": { widescreen: true } });

  assert.equal(await options.applyOptions({ fixes, slug: "g", editionSlug: "e", settings, ctx, run }), null, "unchanged state is not saved again");

  settings = options.choose(settings, "g", null, "widescreen", false);
  settings = await options.applyOptions({ fixes, slug: "g", editionSlug: "e", settings, ctx, run });
  assert.equal(fs.readFileSync(ini, "utf8"), "[Display]\nResX=1920\nWidescreen=0\n");
  assert.deepEqual(settings.launchOptionsApplied, {});

  calls.length = 0;
  await options.applyOptions({ fixes, slug: "g", editionSlug: "e", settings, ctx, run });
  assert.deepEqual(calls, [], "nothing runs for a tweak that was never on");
});

test("ini-set keeps other lines, adds missing keys and sections, and leaves a missing file alone", async (t) => {
  assert.equal(
    writers.setIniKeys("a=1\r\n[Display]\r\nResX = 800\r\n[Sound]\r\nv=1\r\n", "display", { resx: 1920, Wide: 1 }),
    "a=1\r\n[Display]\r\nResX = 1920\r\nWide=1\r\n[Sound]\r\nv=1\r\n"
  );
  assert.equal(writers.setIniKeys("x=1\n", "Video", { W: 1 }), "x=1\n\n[Video]\nW=1\n");
  assert.equal(writers.setIniKeys("; x=2\nx=1\n[S]\n", null, { x: 5 }), "; x=2\nx=5\n[S]\n");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ini-set-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "missing.ini");
  await writers.get("ini-set")({ path: file, params: { set: { a: 1 } } }, { info: {} });
  assert.equal(fs.existsSync(file), false);
  await writers.get("ini-set")({ path: file, params: { set: { a: 1 }, createIfMissing: true } }, { info: {} });
  assert.equal(fs.readFileSync(file, "utf8"), "a=1\n");
});
