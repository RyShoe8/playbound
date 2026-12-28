import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { coverSources, steamArt } from "../../platform/public/library-owned/owned.mjs";

const source = readFileSync(new URL("./views/library.js", import.meta.url), "utf8");
const artwork = readFileSync(new URL("./libraryArt.js", import.meta.url), "utf8");
const fallback = artwork.slice(artwork.indexOf("function bindCoverFallback"), artwork.indexOf("export async function recentArt"));

test("large shelf yields to input and filtering cancels stale cards", () => {
  const work = new Set();
  const ctx = { performance, setTimeout: fn => { work.add(fn); return fn; }, clearTimeout: fn => work.delete(fn) };
  vm.runInNewContext(source.slice(source.indexOf("const shelfTimers"), source.indexOf("function paintShelf(")), ctx);
  const list = { replaceChildren() { this.cells = []; }, append(...cells) { this.cells.push(...cells); } };
  const completions = [];
  const render = n => ctx.renderShelfBatches(list, Array.from({length:n}, (_, i) => i), i => i,
    () => completions.push(list.cells.length));
  render(10000);
  assert.ok(list.cells.length > 0 && list.cells.length <= 32);
  render(75);
  for (const task of work) { work.delete(task); task(); }
  assert.deepEqual(completions, [75]);
  assert.deepEqual(list.cells, Array.from({length:75}, (_, i) => i));
});

test("existing and new Steam imports retry exact app artwork on each cloned image", () => {
  globalThis.location = { protocol: "file:" };
  const slug = "custom-steam-620";
  const origin = "https://playbound.club";
  const route = origin + "/api/library/artwork/" + slug;
  const urls = coverSources({store:"Steam", id:"620", title:"Portal 2"});
  assert.deepEqual(urls, steamArt(slug, route + "?title=Portal", origin));
  assert.match(urls[0], /620\/library_600x900_2x.jpg$/);
  assert.equal(urls.at(-1), route);
  assert.match(steamArt(slug, null, origin, true)[0], /620\/library_hero_2x.jpg$/);
  assert.deepEqual(steamArt("custom-steam-620/1", null), []);
  const ctx = {};
  vm.runInNewContext(fallback, ctx);
  const thumb = { dataset: { sources: JSON.stringify(urls) } };
  for (let i = 0; i < 3; i++) {
    const img = { src:urls[0], remove() { this.removed = true; } };
    ctx.bindCoverFallback(img, thumb);
    for (const url of urls.slice(1)) { img.onerror(); assert.equal(img.src, url); }
    img.onerror();
    assert.equal(img.removed, true);
    assert.equal(img.onerror, null);
  }
  delete globalThis.location;
});

test("explicit covers win, then a cache miss resumes at the first Steam image", () => {
  const requests = [];
  const ctx = {
    window: { playbound: { steamLibraryArt() {} } },
    steamCovers: { observe(img, id, resume) { requests.push(id); resume(); } },
  };
  vm.runInNewContext(fallback, ctx);
  const img = {};
  const sources = ["explicit", ...steamArt("custom-steam-620")];
  ctx.bindCoverFallback(img, { dataset: { sources: JSON.stringify(sources), steamAppId: "620" } });
  assert.equal(img.src, "explicit");
  assert.deepEqual(requests, []);
  img.onerror();
  assert.deepEqual(requests, ["620"]);
  assert.equal(img.src, sources[1]);
  img.onerror();
  assert.equal(img.src, sources[2]);
});

test("slow cloud responses cannot overwrite a later import or force an identical repaint", async () => {
  const list = {closest: () => null}, paints = [];
  const ctx = {
    libraryRevision: 2, state: { currentView: "library" },
    document: { getElementById: () => list },
    CACHE_TTL: {}, cacheInvoke: async () => null,
    loadOwnedStoreGames: async () => ({ownedStore: [{ slug: "custom-steam-1" }], storeWarning: ""}),
    paintLibraryList: (_, data) => paints.push(data),
  };
  vm.runInNewContext(source.slice(source.indexOf("async function enrichLibraryList"), source.indexOf("async function loadOwnedStoreGames")), ctx);
  const local = { installed: [{slug:"local"}], installedMods: [] };
  await ctx.enrichLibraryList(list, local, 1);
  assert.equal(paints.length, 0);
  await ctx.enrichLibraryList(list, local, 2);
  assert.equal(paints.length, 1);
  ctx.loadOwnedStoreGames = async () => ({ownedStore: [], storeWarning: ""});
  await ctx.enrichLibraryList(list, local, 2);
  assert.equal(paints.length, 1);
  list.closest = selector => selector === ".library-show-owned" ? {} : null;
  ctx.cacheInvoke = async () => { throw new Error("Offline"); };
  await ctx.enrichLibraryList(list, local, 2);
  assert.equal(paints.length, 2);
  assert.equal(paints[1].installed, local.installed);
  assert.match(paints[1].storeWarning, /Refresh to try again/);
});
