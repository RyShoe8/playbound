/**
 * The left nav uses one icon set on the web and in the launcher.
 *
 * Checks that the launcher's map matches the web's map exactly, and that every
 * icon drawn statically in index.html is the current artwork from the map, so
 * neither app can drift back to its old icons.
 *
 * Run: node --test renderer/navIcons.test.mjs
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { NAV_ICONS, navIconSvg } from "./navIcons.js";

const here = new URL(".", import.meta.url);
const html = readFileSync(new URL("index.html", here), "utf8");

function readWebMap() {
  const source = readFileSync(new URL("../../platform/src/components/shell/navIcons.ts", here), "utf8");
  const body = source.match(/export const NAV_ICONS = \{([\s\S]*?)\n\} as const;/)[1];
  const map = {};
  for (const [, key, value] of body.matchAll(/^\s+(\w+): ("(?:[^"\\]|\\.)*"),?$/gm)) map[key] = JSON.parse(value);
  return map;
}

test("launcher and web nav icon sets are identical", () => {
  assert.deepEqual(readWebMap(), NAV_ICONS);
});

test("every sidebar icon in index.html comes from the shared set", () => {
  const icons = [...html.matchAll(/<svg class="nav-icon" data-nav-icon="([\w-]+)"[^>]*>([\s\S]*?)<\/svg>/g)];
  assert.ok(icons.length >= 15, `expected the sidebar icons, found ${icons.length}`);
  for (const [whole, name] of icons) {
    assert.ok(NAV_ICONS[name], `unknown nav icon ${name}`);
    assert.equal(whole, navIconSvg(name), `index.html icon ${name} is out of date`);
  }
});

test("no sidebar nav button keeps an old stroke icon", () => {
  const sidebar = html.slice(html.indexOf('<nav id="sidebar">'), html.indexOf("</nav>", html.indexOf('<nav id="sidebar">')));
  assert.doesNotMatch(sidebar, /<svg class="nav-icon" viewBox="0 0 24 24"/);
});
