import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import vm from "node:vm";

test("Add Game shows detected titles without fetching or rendering the catalog picker", async () => {
  const source = fs.readFileSync(new URL("./views/library.js", import.meta.url), "utf8");
  const start = source.indexOf("async function toggleLibraryAddPanel(");
  const end = source.indexOf('/**', start);
  const elements = new Map();
  const listeners = new Map();
  const panel = { innerHTML: "", classList: { contains: () => true, remove() {}, add() {} }, replaceChildren() {}, querySelectorAll: () => [{ value: "custom-steam-99" }] };
  const inert = { value: "", addEventListener() {}, querySelector: () => inert };
  panel.querySelector = selector => elements.get(selector.replace(/^#/, "")) || inert;
  elements.set("library-add-panel", panel);
  for (const id of ["library-scan-list", "btn-add-scanned", "btn-add-custom-exe", "library-add-close"]) {
    elements.set(id, { innerHTML: "", addEventListener: (_type, fn) => listeners.set(id, fn) });
  }
  const messages = [];
  const context = {
    scanGeneration: 0, cacheInvalidate() {},
    document: { getElementById: (id) => elements.get(id) },
    window: { playbound: {
      getCatalog: () => { throw new Error("Catalog picker must not load"); },
      getInstalled: async () => [],
      getSettings: async () => ({}),
      scanLibraryCandidates: async () => ({ games: [{ slug: "custom-steam-99", title: "Found game" }] }),
      addScannedGames: async () => ({ added: [] }),
    } },
    isMacOS: () => false, executableNoun: () => "executable", escapeHtml: (s) => s,
    setStatus: (s) => messages.push(s), api: { renderLibraryView() {} },
  };
  vm.createContext(context);
  vm.runInContext(source.slice(start, end), context);
  await context.toggleLibraryAddPanel(true);
  assert.match(elements.get("library-scan-list").innerHTML, /Found game/);
  assert.doesNotMatch(panel.innerHTML, /Pick a catalog game|library-add-search|library-add-list/);
  assert.match(panel.innerHTML, /Add a missing game/);
  await listeners.get("btn-add-scanned")();
  assert.match(messages.at(-1), /Added 0 of 1/);
});
