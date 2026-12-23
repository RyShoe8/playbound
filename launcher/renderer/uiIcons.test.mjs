/**
 * Every icon shares the menu's illustrated style, on the web and in the launcher.
 *
 * Run: node --test renderer/uiIcons.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { uiIcon } from "./uiIcons.js";

const here = new URL(".", import.meta.url);
const read = (path) => readFileSync(new URL(path, here), "utf8");
const files = (dir, ext) =>
  readdirSync(new URL(dir, here), { recursive: true })
    .map((name) => dir + String(name).replaceAll("\\", "/"))
    .filter((name) => ext.test(name) && !/\.test\./.test(name) && !/^\.\/(vendor|fonts)\//.test(name));

// Rebuilt with its own icons in the hosting page rework.
const PENDING = new Set(["./views/workspace.js"]);
// Emoji and symbols that stand in for an icon. Plain text arrows are fine.
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{231A}\u{231B}\u{23E9}-\u{23FF}\u{2B50}]/u;

test("web and launcher artwork are identical", () => {
  assert.equal(read("iconArt.js"), read("../../platform/src/components/icons/art.ts"));
});

test("menu names and own names both draw; unknown names fail loudly", () => {
  assert.match(uiIcon("games"), /viewBox="0 0 256 256"/);
  assert.match(uiIcon("check", "big", 20), /class="ui-icon big" data-icon="check" width="20"/);
  assert.throws(() => uiIcon("nope"), /Unknown icon/);
});

test("every icon named in launcher code exists", () => {
  for (const file of files("./", /\.js$/)) {
    for (const [, name] of read(file).matchAll(/uiIcon\(["'](\w+)["']/g)) assert.doesNotThrow(() => uiIcon(name), file);
  }
});

test("icons in static HTML are the current artwork", () => {
  for (const file of files("./", /\.html$/)) {
    for (const [whole, cls, name, size] of read(file).matchAll(/<svg class="ui-icon ?([\w -]*)" data-icon="(\w+)" width="([\w.]+)"[\s\S]*?<\/svg>/g)) {
      assert.equal(whole, uiIcon(name, cls, size), `${file}: ${name} is out of date`);
    }
  }
});

test("no launcher screen draws a line icon or an emoji icon", () => {
  for (const file of files("./", /\.(js|html)$/)) {
    if (PENDING.has(file)) continue;
    const code = read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    assert.doesNotMatch(code, /<svg[^>]*viewBox="0 0 24 24"/, `${file} has a hand-written icon; use uiIcon()`);
    const emoji = code.match(EMOJI);
    assert.equal(emoji, null, `${file} uses ${emoji} as an icon; use uiIcon()`);
  }
});
