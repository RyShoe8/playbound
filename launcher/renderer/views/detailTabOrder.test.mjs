// The game and edition page subnavs keep one fixed order, matching the web
// game page (platform/src/app/games/[slug]/page.tsx, GAME_NAV_ORDER):
// Overview, Editions, Mods, Media, Controls, Install, Reviews, Achievements,
// then the rest.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const DETAIL = readFileSync(new URL("./detail.js", import.meta.url), "utf8");

function tabOrder(navId) {
  const start = DETAIL.indexOf(`<nav class="detail-tabs" id="${navId}">`);
  assert.ok(start > -1, `${navId} nav exists`);
  const block = DETAIL.slice(start, DETAIL.indexOf("</nav>", start));
  return [...block.matchAll(/data-tab="(\w+)"/g)].map((m) => m[1]);
}

test("game page subnav order", () => {
  assert.deepEqual(tabOrder("detail-tabs"), [
    "overview", "editions", "mods", "media", "controls", "install", "reviews", "achievements",
    "servers", "guides", "news", "discussion",
  ]);
});

test("edition page subnav keeps the same order", () => {
  assert.deepEqual(tabOrder("edition-detail-tabs"), [
    "overview", "mods", "media", "install", "reviews", "achievements",
    "servers", "guides", "news", "discussion",
  ]);
});
