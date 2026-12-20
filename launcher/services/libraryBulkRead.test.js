const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("a thousand Steam games share one state read across the shelf and edition save checks", () => {
  const source = fs.readFileSync(path.join(__dirname, "../main.js"), "utf8");
  const processes = fs.readFileSync(path.join(__dirname, "main/processes.js"), "utf8");
  const state = {};
  for (let id = 1; id <= 1000; id++) {
    const slug = "custom-steam-" + id;
    const edition = { exe: "/games/" + id + "/game.exe", editionSlug: "default" };
    state[slug] = { ...edition, custom: true, title: slug, editions: { default: edition } };
  }
  let reads = 0;
  const context = {
    process: { platform: "win32", env: {} }, path, require: name => require(name.replace("./services/", "./")),
    loadSettings: () => ({}), loadState() { reads++; return state; },
    ensureGameInstallRecord: record => record, syncGameInstallSummary() {},
    importUninstallAvailable: record => record.custom,
    playableExePath: record => record.exe, catalogEntry: () => null,
    listEditionEntries: game => Object.values(game.editions), maybeDiscoverBaseGameInEditionDir() {},
    resolveMediaUrl: url => url, app: { getPath: () => "" },
    currentSaveLaunchArgs: () => [], verifiedSaveLaunch: () => null,
    saveLocations: {
      nativeSaveRuleFor: () => null, effectiveRetroArchRuleFor: () => null,
      supportsCloudSaves: (slug, ctx) => ctx.executable === state[slug].exe,
    },
  };
  vm.createContext(context);
  function extract(text, name) {
    const start = text.indexOf("function " + name + "(");
    assert.ok(start >= 0);
    return text.slice(start, text.indexOf("\n}", start) + 2);
  }
  vm.runInContext(extract(processes, "saveContextFor").replace("function saveContextFor", "function buildSaveContext"), context);
  for (const name of ["saveContextFor", "resolveSaveContext", "libraryCloudSavesSupported", "installedEditionsPayload", "listInstalledGames"]) {
    vm.runInContext(extract(source, name), context);
  }
  const games = context.listInstalledGames();
  assert.equal(games.length, 1000);
  assert.ok(games.every(game => game.canUninstall));
  assert.ok(games.every(game => game.cloudSavesSupported && game.installedEditions[0].cloudSavesSupported));
  assert.equal(reads, 1);
  context.saveContextFor("custom-steam-1", "default");
  assert.equal(reads, 2, "live operations get fresh state");
});
