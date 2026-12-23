import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
globalThis.window = { playbound: {} };
const { bindSoundtrack, soundtrackHtml } = await import("./soundtrack.js");
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\r\n/g, "\n");

test("a game without soundtrack data shows nothing", () => {
  for (const data of [undefined, null, {}, { composers: [], links: [] }]) assert.equal(soundtrackHtml("Game", data), "");
});

test("links credits and groups the places to get the music", () => {
  const html = soundtrackHtml("Mech <3>", {
    composers: ["Duane Decker", "John Broomhall (opening movie)"],
    composerLinks: [{ composer: "John Broomhall (opening movie)", url: "https://johnbroomhall.co.uk/" }],
    summary: "Loud & hot.",
    includedWithGame: true,
    links: [
      { kind: "video", label: "Heat Warning", url: "https://example.com/v" },
      { kind: "paid", label: "Steam: The Album", url: "https://example.com/a", price: "$9.99" },
      { kind: "free", label: "Bad", url: "javascript:alert(1)" },
    ],
  });
  assert.match(html, /<span class="soundtrack-person">Duane Decker<\/span>/);
  assert.match(html, /href="https:\/\/johnbroomhall\.co\.uk\/"[^>]*>John Broomhall<small>opening movie/);
  assert.match(html, /Included with the game/);
  assert.match(html, /<b>The Album<\/b><small>Steam<\/small>/);
  assert.ok(html.indexOf("Buy the album") < html.indexOf("Music videos"));
  assert.match(html, /Mech &lt;3&gt;/);
  assert.doesNotMatch(html, /javascript:|Free download/);
});

test("links open in the player's browser", () => {
  let click;
  const link = { href: "https://example.com/a", addEventListener: (_type, fn) => { click = fn; } };
  const opened = [];
  bindSoundtrack({ querySelectorAll: () => [link] }, (...args) => opened.push(args), { campaign: "x" });
  let stopped = false;
  click({ preventDefault: () => { stopped = true; } });
  assert.ok(stopped);
  assert.deepEqual(opened, [["https://example.com/a", { campaign: "x" }]]);
});

test("the website and launcher share one stylesheet", () => {
  assert.equal(read("./soundtrack.css"), read("../../platform/src/app/soundtrack.css"));
  assert.match(read("./index.html"), /href="soundtrack\.css"/);
});
