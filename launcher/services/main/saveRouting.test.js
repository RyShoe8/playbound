"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.resolve(__dirname, "../../main.js"), "utf8").replace(/\r\n/g, "\n");
function extract(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0);
  return (source.slice(start - 6, start) === "async " ? "async " : "") + source.slice(start, source.indexOf("\n}", start) + 2);
}
const plain = value => JSON.parse(JSON.stringify(value));

test("actual main save IPC registrations delegate all nine guarded channels with normalized edition", async () => {
  const calls = [], handlers = new Map(), guards = [];
  const methods = { list: "list", snapshot: "snapshot", restore: "restore", "sync-status": "syncStatus", upload: "upload", download: "download", "open-folder": "openFolder" };
  const operations = Object.fromEntries([...Object.values(methods), "choose", "setEnabled"].map(method => [method, async (...args) => { calls.push([method, ...args]); return method; }]));
  const start = source.indexOf("function saveContextFor(slug, editionSlug, launchInputs)");
  const end = source.indexOf('ipcMain.handle("uninstall-mod"', start);
  vm.runInNewContext(source.slice(start, end), {
    require: name => name.endsWith("luantiInstalledDependencies") ? { validateInstalledLuantiDependencies() {} }
      : name.endsWith("saveOperations") ? { createSaveOperations: () => operations }
      : name.endsWith("saveCatalogRefresh") ? { createSaveCatalogRefresh: () => async (...args) => calls.push(["refresh", ...args]) }
        : { createSaveReporter: () => (_name, handler) => handler },
    saveData: {}, cloudSaves: {}, loadSettings() {}, saveSettings() {}, shell: { openPath() {} },
    buildSaveContext() {}, catalogEntry() {}, catalogFixes: {}, telemetry: {}, console,
    ensureCatalogEntry() {}, resolveEditionForInstall() {}, loadState() {}, saveState() {}, ensureGameInstallRecord() {},
    app: { getPath: () => "synthetic-temp" },
    requireTrustedIpc: event => { if (event === "untrusted") throw new Error("untrusted"); },
    DEFAULT_EDITION_SLUG: "official", ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    saveOperationGuard: { wrap: (name, handler) => { guards.push(name); return handler; } },
  });
  assert.equal(handlers.size, 9);
  assert.ok(guards.includes("set-enabled"));
  await handlers.get("saves-set-enabled")(null,"game",null,false);
  assert.deepEqual(calls.at(-1),["setEnabled","game","official",false]);
  assert.ok(guards.includes("choose-world"));
  await handlers.get("saves-choose-world")(null, "freetrain", null, "pick");
  assert.deepEqual(calls.at(-1), ["choose","freetrain","official","pick"]);
  for (const handler of handlers.values()) assert.throws(() => handler("untrusted", "game"), /untrusted/);
  for (const [channel, method] of Object.entries(methods)) {
    assert.ok(guards.includes(channel));
    await handlers.get(`saves-${channel}`)(null, "game", null, "snapshot-id");
    assert.deepEqual(calls.at(-1), [method, "game", "official", ...(["restore", "download"].includes(method) ? ["snapshot-id"] : [])]);
    if (["snapshot", "restore", "upload", "download"].includes(method)) assert.deepEqual(calls.at(-2), ["refresh", "game", "official"]);
    await handlers.get(`saves-${channel}`)(null, "game", "other", "snapshot-id");
    assert.equal(calls.at(-1)[2], "other");
  }
  await assert.rejects(handlers.get("saves-restore")(null, "game", "other"), /No snapshot chosen/);
});

test("actual tracked spawn awaits capture with resolved executable/args/cwd and effective edition", async () => {
  let release;
  const ready = new Promise(resolve => { release = resolve; });
  const calls = [];
  const context = {
    clearLaunchTracking() {}, isAllowedExecutablePath: () => true, ensureUnixExecutable: value => value,
    loadState: () => ({ game: { editionSlug: "summary-wrong" } }), DEFAULT_EDITION_SLUG: "official",
    normalizeProcessImageName: value => value, path, process,
    saveContextFor: (slug, edition, inputs) => { calls.push(["context", slug, edition, plain(inputs)]); return inputs; },
    saveOperations: { captureLaunch: async (...args) => { calls.push(["capture", ...args]); await ready; } },
    GameLauncher: { resolveWorkingDirectory: () => "resolved-cwd", spawnGame: () => { calls.push(["spawn"]); throw new Error("synthetic-stop-after-spawn-boundary"); } },
    catalogFixes: { mergeFixes: () => ({}) }, catalogEntry: () => ({}), isXrEngineLaunch: () => true,
  };
  vm.createContext(context); vm.runInContext(extract("spawnTrackedExe"), context);
  const pending = context.spawnTrackedExe("game", "resolved.exe", ["-flag"], { editionSlug: "actual-edition" });
  assert.equal(calls.some(call => call[0] === "spawn"), false);
  assert.deepEqual(calls[0], ["context", "game", "actual-edition", { executable: "resolved.exe", args: ["-flag"], cwd: "resolved-cwd", retroArchLaunch: null }]);
  release();
  await assert.rejects(pending, /synthetic-stop-after-spawn-boundary/);
  assert.equal(calls.at(-1)[0], "spawn");
});

test("actual exit callback forwards tracked edition and controller instead of recapturing summary", () => {
  const calls = [], undone = [];
  const context = { experience: {end(slug){assert.equal(slug,"game");}}, require: () => ({ restore() {} }), remoteHost: {
      active:()=>({request:{gameSlug:"game"}}),
      async finish(reason){calls.push([reason]);}
    },
    telemetry: { editionExited() {} }, editionInfoFor: () => ({}),
    undoPlayConfigs: (...args) => undone.push(args),
    snapshotSavesAfterPlay: (...args) => calls.push(args), saveOperations: {}, reportSaveOperation() {},
    deviceControllerStorage: { onGameExited() {} }, app: { getPath: () => "synthetic" },
    gamepadBridge: { deactivatePlayBoundControls() {} }, notifyPlayBoundControlsState() {}, couchHost: null, win: null,
  };
  vm.createContext(context); vm.runInContext(extract("sendGameExited"), context);
  context.sendGameExited("game", "tracked-edition");
  assert.deepEqual(calls[0], ["game", "tracked-edition", context.saveOperations, context.reportSaveOperation]);
  assert.deepEqual(undone, [["game", "tracked-edition"]]);
  assert.deepEqual(calls[1], ["player_exit"]);
});
