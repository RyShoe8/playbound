const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

// Exercise the real scheduler without touching an actual registry or game directory.
const source = fs.readFileSync(path.join(__dirname, "../main.js"), "utf8");
const scanCode = source.slice(source.indexOf("let activeInstallScan;"), source.indexOf("async function maybeResumePendingMod"));

function sample(overrides = {}) {
  const calls = { activity: [], folders: new Set(), registry: 0, settings: 0, installs: [] };
  const context = {
    telemetry: { note: action => calls.activity.push(action) },
    catalog: ["first", "second", "firestorm"].map(slug => ({ slug, title:slug, knownExePaths:["default"] })),
    process: { platform: "win32" }, performance, setImmediate, win: null,
    console: { warn(...args) { assert.fail(args.join(" ")); } },
    periodicWindowsInstallScan: async () => ({ rows: [], roots: ["GOG"] }),
    loadState: () => ({}), loadSettings() { calls.settings++; return { gamesDir:"Games" }; },
    exeOnDisk: record => record?.exe,
    findKnownPathOnly: () => null, findExeInSlugGamesDir: () => null,
    catalogFixes: { storeFolderNames: () => ["alternate"] }, fixesForEntry: () => null,
    findSteamInstallExe: () => null, findMacApplication: () => null,
    findExeInStoreTitleDirs(entry, roots, folders) {
      assert.equal(roots[0], "GOG");
      calls.folders.add(folders);
    },
    async listUninstallRegistryDump() { calls.registry++; return ["first", "second"]; },
    matchUninstallDump: (entry, dump) => dump.includes(entry.slug) ? entry.slug + ".exe" : null,
    isAllowedExecutablePath: file => file === "first.exe",
    acceptsKnownExecutable: () => true, resolveInstallDir: () => "GOG",
    markInstalled: slug => calls.installs.push(slug),
    ...overrides,
  };
  vm.runInNewContext(scanCode, context);
  return { context, calls };
}

test("concurrent passive discovery shares its registry lookup, folder cache and settings", async () => {
  const {context, calls} = sample();
  await Promise.all([context.scanKnownInstalls(), context.scanKnownInstalls()]);
  assert.deepEqual(calls.activity, ["install_scan"]);
  assert.equal(calls.registry, 1);
  assert.equal(calls.settings, 1);
  assert.equal(calls.folders.size, 1);
  assert.deepEqual(calls.installs, ["first"]);
});

test("automatic detection leaves unchecked first-run games out of the library",async () => {
  const {context,calls} = sample({loadSettings:()=>({gamesDir:"Games",setupExcludedInstalls:["first"]})});
  await context.scanKnownInstalls();
  assert.deepEqual(calls.installs, []);
});

test("a match starting during Windows discovery can defer the catalog pass", async () => {
  let playing = false;
  const {context,calls} = sample({
    async periodicWindowsInstallScan() { playing = true; return {rows:[],roots:["GOG"]}; },
  });
  await context.scanKnownInstalls(() => playing);
  assert.equal(calls.settings, 0);
  assert.equal(calls.registry, 0);
  assert.deepEqual(calls.installs, []);
  await context.scanKnownInstalls(() => false);
  assert.deepEqual(calls.installs, ["first"]);
});

test("a refreshed catalog supersedes an in-flight discovery without claiming a stale install", async () => {
  const {context,calls} = sample({
    async listUninstallRegistryDump() {
      context.catalog = [{slug:"new", title:"New", knownExePaths:["new.exe"]}];
      return ["first"];
    },
    findKnownPathOnly: entry => entry.slug === "new" ? "new.exe" : null,
  });
  await context.scanKnownInstalls();
  assert.deepEqual(calls.installs, ["new"]);
});

test("an installation that completed during the registry lookup wins", async () => {
  let current = {};
  const {context,calls} = sample({
    loadState: () => current,
    async listUninstallRegistryDump() { current = {first:{exe:"installed.exe"}}; return ["first"]; },
  });
  await context.scanKnownInstalls();
  assert.deepEqual(calls.installs, []);
});
