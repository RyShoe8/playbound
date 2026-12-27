import {createDiscovery, reviewScan, imported} from "./libraryDiscovery.js";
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
  const panel = {
    innerHTML: "", isConnected: true, hidden: true,
    classList: { contains: () => panel.hidden, remove() { panel.hidden = false; }, add() { panel.hidden = true; } },
    getAttribute() {}, setAttribute() {}, removeAttribute() {}, replaceChildren() {},
    insertAdjacentHTML(_where, html) { this.innerHTML += html; },
    querySelectorAll: () => [{ value: "custom-steam-99" }],
  };
  const inert = { value: "", remove() {}, addEventListener() {}, querySelector: () => inert };
  panel.querySelector = selector => elements.get(selector.replace(/^#/, "")) || inert;
  elements.set("library-add-panel", panel);
  for (const id of ["library-scan-list", "btn-add-scanned", "btn-add-custom-exe", "library-add-close"]) {
    elements.set(id, { innerHTML: "", addEventListener: (_type, fn) => listeners.set(id, fn) });
  }
  const messages = [];
  const context = {
    scanGeneration: 0, cacheInvalidate() {}, showConnectedAccounts() {}, toggleOwnedImportPanel() {}, state: { currentView: "library" },
    document: { getElementById: (id) => elements.get(id) },
    window: { playbound: {
      getCatalog: () => { throw new Error("Catalog picker must not load"); },
      getInstalled: async () => [],
      getSettings: async () => ({}),
      scanLibraryCandidates: async () => ({ games: [{ slug: "custom-steam-99", title: "Found game" }] }),
      addScannedGames: async (_slugs, progress) => {
        const button = elements.get("btn-add-scanned");
        assert.equal(button.disabled, true);
        assert.equal(button.textContent, "Checking 0 of 1…");
        progress(1, 1);
        assert.equal(button.textContent, "Saving library…");
        return { added: [] };
      },
    } },
    isMacOS: () => false, executableNoun: () => "executable", escapeHtml: (s) => s,
    setStatus: (s) => messages.push(s), api: { renderLibraryView() {} },
  };
  vm.createContext(context);
  Object.assign(context, {librarySnapshot:null, reviewScan, imported,
    discovery:createDiscovery(folder=>context.window.playbound.scanLibraryCandidates(folder))});
  vm.runInContext(source.slice(source.indexOf("function closeLibraryScan("), source.indexOf("async function showConnectedAccounts(")), context);
  vm.runInContext(source.slice(start, end), context);
  await context.toggleLibraryAddPanel(true);
  assert.match(elements.get("library-scan-list").innerHTML, /Found game/);
  assert.doesNotMatch(panel.innerHTML, /Pick a catalog game|library-add-search|library-add-list/);
  assert.match(panel.innerHTML, /Add manually/);
  assert.doesNotMatch(panel.innerHTML, /pb-store-imports|Sign in to Steam/);
  assert.equal(elements.get("btn-add-scanned").textContent, "Add 1 game");
  await listeners.get("btn-add-scanned")();
  assert.match(messages.at(-1), /Added 0 of 1/);
  context.window.playbound.getInstalled = async () => [{slug: "game", exe: "game.exe", editions: [{editionSlug: "base", exe: "game.exe"}]}];
  context.window.playbound.scanLibraryCandidates = async () => ({ games: [
    { slug: "game", title: "New edition", editionSlugs: ["new"] },
    { slug: "file", title: "Unconfirmed file", review: true },
  ] });
  await context.toggleLibraryAddPanel(true, false, true);
  const rows = elements.get("library-scan-list").innerHTML;
  assert.match(rows, /value="game" checked/);
  assert.match(rows, /Unconfirmed file/);
  assert.doesNotMatch(rows, /value="file" checked/);
  assert.equal(elements.get("btn-add-scanned").textContent, "Add 1 game");
});

test("batch progress is scoped to the import and removed on both success and failure", async () => {
  const { EventEmitter } = await import("node:events");
  const ipcRenderer = new EventEmitter();
  const preload = fs.readFileSync(new URL("../preload.js", import.meta.url), "utf8");
  const handler = preload.slice(preload.indexOf("  addScannedGames:"), preload.indexOf("  addCustomGame:"));
  const run = vm.runInNewContext("let importRequest = 0; ({" + handler + "}).addScannedGames", { ipcRenderer });
  const updates = [];
  ipcRenderer.invoke = async (_, slugs, id) => {
    ipcRenderer.emit("library-import-progress", {}, id + 1, 1, 2);
    ipcRenderer.emit("library-import-progress", {}, id, 2, 2);
    if (!slugs.length) throw Error("invalid scan");
  };
  const event = "library-import-progress";
  await run(["a","b"], (...args) => updates.push(args));
  assert.deepEqual(updates, [[2, 2]]);
  assert.equal(ipcRenderer.listenerCount(event), 0);
  await assert.rejects(run([]), /invalid scan/);
  assert.equal(ipcRenderer.listenerCount(event), 0);
});

test("setup and Library share a pending scan and hide added games until an explicit rescan", async () => {
  let requests=0;
  const scans=createDiscovery(async()=>({localScan:++requests,games:[{slug:"one"},{slug:"two",review:true}]}));
  const first=scans.read();
  assert.equal(first,scans.read());
  imported(await first,{added:[{slug:"one"}]});
  assert.equal((await scans.read()).games[0].slug,"two");
  assert.equal(requests,1);
  assert.equal((await scans.read(false,true)).localScan,2);
  scans.clear();
  assert.equal((await scans.read()).localScan,3);
});
