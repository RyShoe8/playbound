"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const launch = require("./modLaunchConfig");

const config = (dataPath = "Scenario/Data") => ({ kind: "base-game", dataPath, args: ["--no-chooser", "{dataDir}"] });
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-mod-launch-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, "mod with spaces");
  fs.mkdirSync(path.join(dir, "Scenario", "Data"), { recursive: true });
  fs.writeFileSync(path.join(dir, "Scenario", "Data", "Map"), "scenario");
  fs.writeFileSync(path.join(dir, "helper.exe"), "helper");
  fs.writeFileSync(path.join(dir, "settings.ini"), "player settings");
  return { root, dir, baseGameSlug: "base", launchConfig: config(), exe: path.join(dir, "helper.exe") };
}

test("resolves nested data with spaces as one argument without touching settings", t => {
  const info = fixture(t);
  assert.deepEqual(launch.resolveModLaunch(info), { args: ["--no-chooser", fs.realpathSync(path.join(info.dir, "Scenario/Data"))] });
  assert.equal(fs.readFileSync(path.join(info.dir, "settings.ini"), "utf8"), "player settings");
  assert.equal(launch.resolveModLaunch({ ...info, launchConfig: config(".") }).args[1], fs.realpathSync(info.dir));
});

test("rejects traversal, absolute, UNC, ADS, malformed arguments and unknown fields", () => {
  for (const dataPath of ["", "..", "../outside", "Scenario/../../outside", "/tmp", "C:/data", "C:data", "\\\\host\\share", "a\\..\\b", "a//b", "a/./b", "a./b", "a /b", "a:stream", "a\0b"]) {
    assert.throws(() => launch.validateLaunchConfig(config(dataPath)), /Invalid mod launchConfig/, dataPath);
  }
  for (const value of [{ ...config(), kind: "shell" }, { ...config(), args: ["prefix{dataDir}"] },
    { ...config(), args: ["{dataDir}", ""] }, { ...config(), args: ["{dataDir}", "bad\0arg"] },
    { ...config(), cwd: ".." }]) assert.throws(() => launch.validateLaunchConfig(value));
});

test("fails for missing, empty, non-directory or escaping data instead of launching base", t => {
  const info = fixture(t);
  fs.mkdirSync(path.join(info.dir, "empty"));
  for (const dataPath of ["missing", "empty", "helper.exe"]) {
    assert.throws(() => launch.resolveModLaunch({ ...info, launchConfig: config(dataPath) }), /missing|empty/);
  }
  const outside = path.join(info.root, "outside");
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, "Map"), "outside");
  fs.symlinkSync(outside, path.join(info.dir, "escape"), process.platform === "win32" ? "junction" : "dir");
  assert.throws(() => launch.resolveModLaunch({ ...info, launchConfig: config("escape") }), /escapes/);
});

const source = fs.readFileSync(path.join(__dirname, "../main.js"), "utf8").replace(/\r\n/g, "\n");
const start = source.indexOf("async function playMod(");
const playModSource = source.slice(start, source.indexOf("\n}", start) + 2);
function harness(info, live, runtimeLoader) {
  let state = { __mods__: { mod: info }, unrelated: { setting: "keep" } };
  const calls = [];
  const context = {
    require: name => {
      if (name === "./services/managedModRuntime") return { ensureModRuntime: runtimeLoader };
      assert.equal(name, "./services/modLaunchConfig");
      return runtimeLoader ? { ...launch, resolveModLaunch: record => launch.resolveModLaunch(record, "darwin") } : launch;
    },
    app: { getPath: () => info.dir }, registerDownloadHostFromUrl: () => {}, downloadTo: () => {},
    verifyChecksumSha256: () => {}, extractDmg: () => {}, extractZip: () => {},
    loadState: () => structuredClone(state), saveState: next => { state = structuredClone(next); },
    fetchModInstall: async () => { if (live instanceof Error) throw live; return live; },
    playGame: async (...args) => { calls.push(["base", ...args]); return { status: "launched" }; },
    exeOnDisk: record => record.exe,
    findExecutable: () => { throw new Error("Unexpected helper discovery"); },
    spawnTrackedExe: async (...args) => { calls.push(["portable", ...args]); },
    loadSettings: () => ({ existing: "keep" }), saveSettings: () => {},
    catalogEntry: () => ({}), resolveControlsForGame: () => null, resolveQuitHint: () => null,
    fs, path, Date,
  };
  vm.createContext(context);
  vm.runInContext(playModSource, context);
  return { play: () => context.playMod("mod"), calls, state: () => state };
}

test("actual playMod bypasses stored helpers, refreshes existing installs and persists offline metadata", async t => {
  const info = fixture(t);
  const h = harness({ ...info, launchConfig: undefined, baseGameSlug: "old-base" }, { launchConfig: config(), baseGameSlug: "base" });
  await h.play();
  assert.equal(h.calls[0][0], "base");
  assert.equal(h.calls[0][1], "base");
  assert.deepEqual(Array.from(h.calls[0][4].modLaunch.args), launch.resolveModLaunch(info).args);
  assert.deepEqual(h.state().unrelated, { setting: "keep" });
  const offline = harness(h.state().__mods__.mod, new Error("offline"));
  await offline.play();
  assert.equal(offline.calls[0][0], "base");
});

test("catalog removal persists and does not resurrect on offline launch; legacy mods retain own exe", async t => {
  const h = harness(fixture(t), { baseGameSlug: "base", launchConfig: null });
  await h.play();
  assert.equal(h.calls[0][0], "portable");
  assert.equal(h.state().__mods__.mod.launchConfig, null);
  const offline = harness(h.state().__mods__.mod, new Error("offline"));
  await offline.play();
  assert.equal(offline.calls[0][0], "portable");
});

test("missing data never falls through to helper or plain base launch", async t => {
  const h = harness({ ...fixture(t), launchConfig: config("missing") }, new Error("offline"));
  await assert.rejects(h.play(), /data folder is missing/);
  assert.deepEqual(h.calls, []);
});

test("actual playMod forwards a resolved runtime and refuses to fall back when it fails", async t => {
  const info = fixture(t);
  info.launchConfig.runtimeByPlatform = { darwin: {
    url: "https://example.test/runtime.dmg", archive: "dmg", sha256: "a".repeat(64), exeHint: "Engine.app",
  } };
  const executable = path.join(info.root, "cache", "Engine.app");
  const success = harness(info, new Error("offline"), async () => executable);
  await success.play();
  assert.equal(success.calls[0][4].modLaunch.executable, executable);
  const failure = harness(info, new Error("offline"), async () => { throw new Error("Runtime checksum mismatch"); });
  await assert.rejects(failure.play(), /Runtime checksum mismatch/);
  assert.deepEqual(failure.calls, []);
});

test("legacy content mod still falls back to plain base without launch configuration", async () => {
  const h = harness({ baseGameSlug: "base" }, new Error("offline"));
  await h.play();
  assert.deepEqual(h.calls, [["base", "base"]]);
});

test("actual installation records launch metadata without selecting helper executables or editing settings", async t => {
  const info = fixture(t);
  let state = { __mods__: {}, unrelated: "keep" };
  const context = {
    registerOpenMwMod: (base,slug,dir) => require("./openMwPacks").register(state[base],slug,dir),
    require: () => launch, fs, fsp: fs.promises, path, crypto: require("node:crypto"), Date,
    app: { getPath: () => info.root },
    resolveModDownloadSigningIn: async () => ({ name: "Map", url: "https://example.test/Map", version: "v1" }),
    resolveModTargetDir: () => info.dir, fixesForEntry: () => null, catalogEntry: () => null,
    registerDownloadHostFromUrl: () => {},
    downloadTo: async (_url, file) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, "data"); },
    removeFileWithRetries: file => fs.promises.unlink(file), sendProgress: () => {},
    findExecutable: () => { throw new Error("Must not discover helpers for data mods"); },
    loadState: () => structuredClone(state), saveState: next => { state = structuredClone(next); },
    reportModInstallTelemetry: () => {}, syncLibrary: async () => {},
  };
  const begin = source.indexOf("async function placeModFilesInner(");
  vm.createContext(context);
  vm.runInContext(source.slice(begin, source.indexOf("\n}", begin) + 2), context);
  await context.placeModFilesInner("mod", { title: "Scenario", baseGameSlug: "base", launchConfig: config(".") }, null);
  assert.deepEqual(state.__mods__.mod.launchConfig, config("."));
  assert.equal(state.__mods__.mod.exe, undefined);
  assert.equal(state.__mods__.mod.portable, undefined);
  assert.equal(state.unrelated, "keep");
  assert.equal(fs.readFileSync(path.join(info.dir, "settings.ini"), "utf8"), "player settings");
  const offline = harness(state.__mods__.mod, new Error("offline"));
  await offline.play();
  assert.equal(offline.calls[0][0], "base");
});

test("actual playGameInner appends scenario args to edition args and leaves a later plain launch unchanged", async t => {
  const info = fixture(t);
  const exe = path.join(info.root, "base.exe");
  fs.writeFileSync(exe, "base engine");
  const edition = { exe, dir: info.root, launchArgs: ["--windowed"], editionSlug: "official" };
  let state = { base: { editions: { official: edition }, editionSlug: "official" } };
  let settings = { playerSetting: "keep" };
  const calls = [], noop = () => {}, no = () => false;
  let liveFixes = null;
  const realFixes = require("./launchFixes/catalogFixes");
  const modules = {
    "./services/launchArtwork": require("./launchArtwork"),
    "./services/downloadSelection": require("./downloadSelection"),
    "./services/launchFixes/refresh": { refreshEditionFixes: async () => ({ fixes: liveFixes, refreshed: false }) },
    "./services/retroArchNetplay": { getNetplayConfig: () => null },
    "./services/ManagedRetroArch": { isRetroImage: no },
    "./services/flightAdapters": { autoApplyFlightDevices: noop },
    "./services/graphicsEnhancements": { prepare: async () => ({}), isEnabled: no },
    "./services/launchOptions": { applyOptions: async () => null },
    "./services/openborSession": { prepare: () => null },
  };
  const context = {
    experience: { send() {} },
    fs, path, process, console, Date, __dirname: path.join(__dirname, ".."),
    require: name => { if(name==="./services/displayHistory")return require("./displayHistory");assert.ok(modules[name], `Unexpected dependency ${name}`); return modules[name]; },
    loadState: () => structuredClone(state), saveState: next => { state = structuredClone(next); },
    loadSettings: () => structuredClone(settings), saveSettings: next => { settings = structuredClone(next); },
    ensureGameInstallRecord: value => value, DEFAULT_EDITION_SLUG: "official",
    editionInfoFor: () => ({}), telemetry: { launchAttempted: noop, launchFailed: noop, editionLaunched: noop },
    exeOnDisk: record => record?.exe, maybeRepairWolfensteinEtInstall: noop, maybeRepairZeldaMudoraInstall: noop,
    maybeRepairDaggerfallUnityInstall: noop, ensureD3dx9Runtime: noop, applyControllerConfig: noop,
    couchHost: null, isOpenRaFamily: no, catalogEntry: () => ({}), getActivePlayerName: () => null,
    defaultServerName: () => "", openMwConfig: { isOpenMwInstall: no }, ensureCatalogEntry: async () => ({ launchArgs: ["--catalog"] }),
    hasClientConnectArgs: no, defaultGamePort: () => 0, staticLaunchArgs: () => [],
    GameLauncher: { preferJarBesideLauncher: value => value },
    editionLifecycle: { editionLaunchExecutable: record => record.exe },
    launchFixes: { resolveLaunch: (_slug, inputs) => inputs, prepareLaunch: async () => null },
    findNamedPortableExe: noop, findExecutable: noop, persistEditionExe: noop, firstRunnableOnPlatform: noop,
    ensureUnixExecutable: noop, findYSoccerOnlineJar: noop, syncGameInstallSummary: noop,
    isLegacyDosExecutable: no, shouldLaunchThroughDosBox: no, requiredDotNetMajor: () => null,
    directDrawWrapper: { needsDirectDrawWrapper: no }, gameControllerConfig: { sdlControllerEnv: () => null },
    app: { getPath: () => info.root }, screen: { getPrimaryDisplay: () => ({ workAreaSize: { width: 1280, height: 720 } }) },
    controllerProfiles: { pickPrimary: () => null }, lastKnownGamepads: [],
    sourceSdkMod: require("./launchFixes/sourceSdkMod"),
    catalogFixes: { ...realFixes, startScriptBeside: (fixes, file) => realFixes.startScriptBeside(fixes, file, "win32") },
    playboundGameToken: { isPlayboundNativeGame: no }, steamRuntimeForLaunch: () => ({}), steamCopyAppId: () => null,
    steamAppIdFor: () => null, steamAppIdFromLibraryPath: () => null, GES_SLUG: "unrelated",
    spawnWithElevationFallback: async (...args) => { calls.push(args); },
    resolveControlsForGame: () => null, resolveQuitHint: () => null,
    jk2: { base: "unrelated" }, ensureRequiredLaunchFiles: async () => {}, flatpakInstall: { WRAPPER: "unrelated" },
  };
  const begin = source.indexOf("async function playGameInner(");
  vm.createContext(context);
  vm.runInContext(source.slice(begin, source.indexOf("\n}", begin) + 2), context);
  const configured = launch.resolveModLaunch(info);
  await context.playGameInner("base", null, "official", { modLaunch: configured });
  assert.equal(calls[0][1], exe);
  assert.deepEqual(Array.from(calls[0][2]), ["--windowed", ...configured.args]);
  assert.deepEqual(state.base.editions.official.launchArgs, ["--windowed"]);
  assert.equal(settings.playerSetting, "keep");
  await context.playGameInner("base", null, "official", null);
  assert.deepEqual(Array.from(calls[1][2]), ["--windowed"]);
  delete state.base.editions.official.launchArgs;
  await context.playGameInner("base", null, "official", { modLaunch: configured });
  assert.deepEqual(Array.from(calls[2][2]), ["--catalog", ...configured.args]);
  const runtime = path.join(info.root, "shared-runtime", "Aleph One.app");
  await context.playGameInner("base", null, "official", { modLaunch: { ...configured, executable: runtime } });
  assert.equal(calls[3][1], runtime);
  assert.equal(calls[3][3].cwd, path.dirname(runtime));
  assert.deepEqual(Array.from(calls[3][2]), ["--catalog", ...configured.args]);
  assert.equal(state.base.editions.official.exe, exe);
  assert.equal(settings.playerSetting, "keep");
  // A publisher's start script runs in place of the program, and only when it is there.
  liveFixes = { startScript: "start_mod.vbs" };
  await context.playGameInner("base", null, "official", null);
  assert.equal(calls.at(-1)[3].startScript, undefined);
  const script = path.join(info.root, "start_mod.vbs");
  fs.writeFileSync(script, "");
  await context.playGameInner("base", null, "official", null);
  assert.equal(calls.at(-1)[1], exe);
  assert.equal(calls.at(-1)[3].startScript, script);
  assert.deepEqual(Array.from(calls.at(-1)[3].successImages), ["base.exe"]);
});
