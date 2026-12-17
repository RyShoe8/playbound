/**
 * The achievements tab looks the same on the web and in the launcher.
 *
 * Checks that the launcher's badge artwork and stylesheet match the web's
 * exactly, that every glyph the badge list names exists, and that the
 * launcher view renders artwork (not emoji) grouped by section.
 *
 * Run: node --test renderer/achievementIcons.test.mjs
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ACHIEVEMENT_ICONS } from "./achievementIcons.js";

const here = new URL(".", import.meta.url);
const web = (path) => readFileSync(new URL(`../../platform/src/${path}`, here), "utf8");

function readWebMap() {
  const source = web("lib/gameActivity/achievementIcons.ts");
  const body = source.match(/export const ACHIEVEMENT_ICONS = \{([\s\S]*?)\n\} as const;/)[1];
  const map = {};
  for (const [, key, value] of body.matchAll(/^\s+(\w+): ("(?:[^"\\]|\\.)*"),?$/gm)) map[key] = JSON.parse(value);
  return map;
}

test("launcher and web achievement artwork are identical", () => {
  const map = readWebMap();
  assert.ok(Object.keys(map).length >= 20);
  assert.deepEqual(map, ACHIEVEMENT_ICONS);
});

test("launcher and web achievements stylesheets are identical", () => {
  assert.equal(readFileSync(new URL("achievements.css", here), "utf8"), web("app/achievements.css"));
  assert.match(readFileSync(new URL("index.html", here), "utf8"), /<link rel="stylesheet" href="achievements.css" \/>/);
});

test("every badge and section glyph has artwork", () => {
  const stats = web("lib/gameActivity/stats.ts");
  const glyphs = [
    ...stats.matchAll(/glyph: "(\w+)"/g),
    ...stats.matchAll(/\["(\w+)", "[^"]+", "(?:bronze|silver|gold|platinum)"/g),
  ].map((m) => m[1]);
  assert.ok(glyphs.length >= 18, `found ${glyphs.length} glyphs`);
  for (const g of glyphs) assert.ok(ACHIEVEMENT_ICONS[g], `missing artwork for ${g}`);
});

test("the launcher view draws medallions grouped by section", async () => {
  globalThis.window ??= { playbound: {} };
  globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
  const { achievementsHtml, nextAchievement } = await import("./gameActivity.js");
  const badges = [
    { glyph: "rocket", icon: "🚀", tier: "bronze", group: "firsts", name: "Newb", description: "Launch", value: 1, goal: 1, unlocked: true, progress: "" },
    { glyph: "hourglassMedium", icon: "⌛", tier: "bronze", group: "playtime", name: "Semi Newb", description: "10h", value: 7, goal: 10, unlocked: false, progress: "7 / 10 h" },
    { glyph: "crown", icon: "👑", tier: "platinum", group: "playtime", name: "Leet H4x", description: "500h", value: 7, goal: 500, unlocked: false, progress: "7 / 500 h" },
    { icon: "🍼", name: "Legacy", description: "Old API shape", value: 0, goal: 1, unlocked: false, progress: "" },
  ];
  assert.equal(nextAchievement(badges).name, "Semi Newb");
  const html = achievementsHtml({ personal: [["Sessions", "1"]], badges });
  assert.match(html, /class="ach-ring" style="--p:0.250"/);
  assert.match(html, /Next up[\s\S]*Semi Newb/);
  assert.match(html, /data-group="firsts"[\s\S]*data-group="playtime"/);
  assert.match(html, /data-state="earned" data-group="firsts" data-tier="bronze"/);
  assert.doesNotMatch(html, /🚀|🍼/);
  assert.match(html, /<b>1\/3<\/b> Bronze/);
  const signedOut = achievementsHtml({ personal: null, badges });
  assert.match(signedOut, /Sign in to track your progress/);
  assert.doesNotMatch(signedOut, /Next up/);
});
