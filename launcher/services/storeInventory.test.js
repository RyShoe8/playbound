"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { readStoreInventory } = require("./storeInventory");

function scannerContext(context) {
  const inventory = context.require();
  const empty = async () => [];
  Object.assign(context, {
    fs: context.fs || { existsSync: () => true, promises: { async access() {} } },
    app: { getPath: () => os.tmpdir() }, process: { platform: "win32", env: {} },
    steamLibraryRoots: () => [], steamAppIdFor: () => null, steamAppIdForEntry: () => null,
    loadSettings: () => ({}), saveSettings() {}, scheduleQuietLibrarySyncRetry() {},
    ensureGameInstallRecord: record => record || { editions: {} },
    syncGameInstallSummary: record => Object.assign(record, Object.values(record.editions)[0]),
    DEFAULT_EDITION_SLUG: "default",
    DEFAULT_GAMES_DIR: "Games",
    require: name => name.endsWith('/uniqueLibraryInstalls') ? require('./uniqueLibraryInstalls') : name === 'node:crypto' ? require(name) : ({ ...inventory,
      windowsStoreRoots: empty, registeredSteamRoot: async () => null,
      discoverSteamGames: empty, discoverEpicGames: empty, discoverGogGames: empty,
      discoverKnownWindowsGames: empty, discoverXboxGames: empty, discoverRegisteredGames: empty,
    }),
  });
}

test("Steam metadata is considered even when the primary download is from GOG", () => {
  const { steamAppIdFor } = require("./main/steam");
  assert.equal(steamAppIdFor({ url: "https://www.gog.com/game/example", links: { steam: "https://store.steampowered.com/app/12345" } }), "12345");
});

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "playbound-inventory-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  function write(relative, content = "game") {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    return file;
  }
  const findExecutable = (dir) => fs.existsSync(path.join(dir, "game.exe")) ? path.join(dir, "game.exe") : null;
  return { root, write, findExecutable };
}

test("discovers non-catalog Steam installs across libraries, skipping incomplete and stale manifests", (t) => {
  const { root, write, findExecutable } = fixture(t);
  for (const [id, flags, folder] of [[10, 4, "First"], [20, 4, "Second"], [30, 2, "Downloading"], [40, 4, "Missing"]]) {
    write(`${id}/steamapps/appmanifest_${id}.acf`, `"appid" "${id}" "name" "Game ${id}" "StateFlags" "${flags}" "installdir" "${folder}"`);
    if (id !== 40) write(`${id}/steamapps/common/${folder}/game.exe`);
  }
  const result = readStoreInventory({ steamRoots: [10, 20, 30, 40].map((id) => path.join(root, String(id))), findExecutable });
  assert.deepEqual(result.map((r) => r.slug), ["custom-steam-10", "custom-steam-20"]);
});

test("GOG native/uninstall records work in arbitrary folders and deduplicate", (t) => {
  const { root, write, findExecutable } = fixture(t);
  const exe = write("odd-location/game.exe");
  const row = { PSChildName: "GOG 123_is1", DisplayName: "Old Game", InstallLocation: path.dirname(exe), DisplayIcon: `"${exe}",0` };
  const result = readStoreInventory({ uninstallRows: [row, { ...row, PSChildName: "GOG 123" }, { ...row, PSChildName: "Not a game" }], findExecutable });
  assert.equal(result.length, 1);
  assert.equal(result[0].exe, exe);
  assert.equal(result[0].dir, path.join(root, "odd-location"));
});

test("unreadable libraries, tools, traversal, and external icon targets do not become games", (t) => {
  const { root, write, findExecutable } = fixture(t);
  write("steamapps/appmanifest_10.acf", '"appid" "10" "name" "Bad" "StateFlags" "4" "installdir" "../escape"');
  const exe = write("outside/game.exe");
  fs.mkdirSync(path.join(root, "empty"));
  const result = readStoreInventory({ steamRoots: [root, path.join(root, "missing")], uninstallRows: [
    { PSChildName: "GOG 1", DisplayName: "Old Game", InstallLocation: path.join(root, "empty"), DisplayIcon: exe },
    { PSChildName: "GOG 2", DisplayName: "Dedicated Server", InstallLocation: path.dirname(exe) },
  ], findExecutable });
  assert.deepEqual(result, []);
});

test("catalog registry discovery trusts exact custom-folder matches but never a sequel prefix", () => {
  const source = fs.readFileSync(path.join(__dirname, "../main.js"), "utf8");
  const body = source.slice(source.indexOf("function matchUninstallDump("), source.indexOf("let reviewedLibraryCandidates"));
  const remembered = [];
  const exe = path.resolve("custom/Game.exe");
  const context = { fs: { existsSync: (p) => p === exe }, path,
    knownExecutablePathsFor: () => [], stripRegQuotes: (s) => s,
    isUninstallerExe: () => false, rememberLocatedRoot: (p) => remembered.push(p),
    findExecutable: () => null, exeHintFor: () => null };
  vm.createContext(context);
  vm.runInContext(body, context);
  const entry = { title: "Old Game" };
  assert.equal(context.matchUninstallDump(entry, [{ DisplayName: "Old Game 2", DisplayIcon: exe }]), null);
  assert.equal(context.matchUninstallDump(entry, [{ DisplayName: "Old Game", DisplayIcon: exe }]), exe);
  assert.deepEqual(remembered, [exe]);
});

test("registry discovery reads versioned names and installs that record only their uninstaller", () => {
  const source = fs.readFileSync(path.join(__dirname, "../main.js"), "utf8");
  const body = source.slice(source.indexOf("function matchUninstallDump("), source.indexOf("let reviewedLibraryCandidates"));
  const dir = path.resolve("chosen by the player");
  const exe = path.join(dir, "Server Launcher.exe");
  const context = { fs: { existsSync: (p) => p === exe }, path, expandWinPath: (p) => p,
    knownExecutablePathsFor: (entry) => entry.knownExePaths || [], stripRegQuotes: (s) => String(s || ""),
    isUninstallerExe: () => false, rememberLocatedRoot: () => {}, findExecutable: () => null, exeHintFor: () => null };
  vm.createContext(context);
  vm.runInContext(body, context);
  const entry = { title: "Server: A Revival", registryTitles: ["Server Launcher"], knownExePaths: ["Server Launcher.exe"] };
  const row = { DisplayName: "Server Launcher 4.0.11", DisplayVersion: "4.0.11", DisplayIcon: path.join(dir, "uninstallerIcon.ico"),
    UninstallString: `"${path.join(dir, "Uninstall Server Launcher.exe")}" /allusers` };
  assert.equal(context.matchUninstallDump(entry, [row]), exe);
  // A number that is not the row's own version belongs to a different product.
  assert.equal(context.matchUninstallDump(entry, [{ ...row, DisplayName: "Server Launcher 2" }]), null);
  // Windows Installer rows name no folder, and an unlisted program is never guessed.
  assert.equal(context.matchUninstallDump(entry, [{ ...row, UninstallString: "MsiExec.exe /X{0}" }]), null);
  assert.equal(context.matchUninstallDump({ ...entry, knownExePaths: [] }, [row]), null);
});

test("Add Game finds each installed server edition and files it under its base game", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../main.js"), "utf8").replace(/\r\n/g, "\n");
  const start = source.indexOf("let reviewedLibraryCandidates");
  const stored = {};
  const first = path.resolve("servers/First Launcher.exe"), second = path.resolve("elsewhere/Second Launcher.exe");
  const disk = new Set([first, second]);
  const entry = { slug: "old-mmo", title: "Old MMO", editions: [
    { slug: "first", name: "First", type: "community", detect: { knownExePaths: [first] } },
    { slug: "second", name: "Second", type: "community", detect: { knownExePaths: [], registryTitles: ["Second Launcher"] } },
    { slug: "third", name: "Third", type: "community", detect: { knownExePaths: ["missing.exe"] } },
    { slug: "patch", name: "Needs the base game", type: "community" },
  ] };
  const context = { path, setImmediate, win: null, catalog: [entry], loadState: () => stored,
    saveState: (next) => Object.assign(stored, next), exeOnDisk: (record) => Boolean(record?.exe && disk.has(record.exe)),
    findKnownPathOnly: (recipe) => recipe.knownExePaths?.find((exe) => disk.has(exe)) || null,
    findExeInSlugGamesDir: () => null, findSteamInstallExe: () => null, findExeInStoreTitleDirs: () => null,
    listUninstallRegistryDump: async () => [{ DisplayName: "Second Launcher" }],
    matchUninstallDump: (recipe, dump) => recipe.registryTitles?.includes(dump[0].DisplayName) ? second : null,
    steamLibraryDirs: () => [], findExecutable: () => null, normalizeFsPath: (s) => s, catalogEntry: () => entry,
    fs: { existsSync: (file) => disk.has(file), promises: { async access() {} } },
    // Windows also lists the second server's launcher as a program of its own.
    require: () => ({ standardInstallationRoots: () => ({ gameRoots: [] }),
      readStoreInventory: () => [{ slug: "custom-second", title: "Second Launcher", dir: path.dirname(second), exe: second }] }),
    storeRecordMatchesEntry: () => false, storeMatchContext: () => ({}), resolveInstallDir: (_entry, exe) => path.dirname(exe) };
  scannerContext(context);
  context.fs = { existsSync: (file) => disk.has(file), promises: { async access() {} } };
  prepareScanContext(source, context);
  vm.runInContext(source.slice(start, source.indexOf("/**\n * One-shot:", start)), context);
  const events=[];
  const scan = async () => (await context.listLibraryScanCandidates(false,(...args)=>events.push(args))).games.map(({ slug, title }) => ({ slug, title }));
  assert.deepEqual(structuredClone(await scan()), [{ slug: "old-mmo", title: "Old MMO (First, Second)" }]);
  assert.deepEqual(events,[["catalog",0,1],["catalog",1,1],["editions"],["stores"],["matches"]]);
  assert.equal((await context.addScannedLibraryGames(["old-mmo"])).added.length, 1);
  assert.deepEqual(Object.keys(stored["old-mmo"].editions), ["first", "second"]);
  assert.equal(stored["old-mmo"].editions.second.exe, second);
  assert.equal(stored["old-mmo"].editions.first.importedExisting, true);
  assert.deepEqual(structuredClone(await scan()), []);
  // A server installed later still joins a game that is already in the library.
  delete stored["old-mmo"].editions.second;
  assert.deepEqual(structuredClone(await scan()), [{ slug: "old-mmo", title: "Old MMO (Second)" }]);
  await context.addScannedLibraryGames(["old-mmo"]);
  assert.deepEqual(Object.keys(stored["old-mmo"].editions), ["first", "second"]);
  // A server's own client in a folder named after the game is not the base game.
  delete stored["old-mmo"];
  const client = path.resolve("Old MMO/game.exe");
  disk.add(client);
  context.findExeInStoreTitleDirs = () => client;
  assert.deepEqual(structuredClone(await scan()), [{ slug: "old-mmo", title: "Old MMO (First, Second)" }]);
  // The base game at its own listed path joins the library with the servers.
  entry.knownExePaths = [client];
  assert.deepEqual(structuredClone(await scan()), [{ slug: "old-mmo", title: "Old MMO" }]);
  await context.addScannedLibraryGames(["old-mmo"]);
  assert.deepEqual(Object.keys(stored["old-mmo"].editions).sort(), ["default", "first", "second"]);
});

function prepareScanContext(source, context) {
  context.totemArts = require("./totemArts");
  context.validGameTarget = require("./importUninstall").validGameTarget;
  context.sourceSdkMod = require("./launchFixes/sourceSdkMod");
  context.catalogFixes ||= require("./launchFixes/catalogFixes");
  context.fixesForEntry ||= (entry) => entry?.fixes || null;
  vm.createContext(context);
  const begin = source.indexOf("function installedSourceMod(");
  assert.ok(begin >= 0);
  vm.runInContext(source.slice(begin, source.indexOf("/**", begin)).replace('require("./services/totemArts")', "totemArts"), context);
}

test("Add Game checks Steam manifests, imports selected non-catalog records, and rechecks files", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../main.js"), "utf8");
  const start = source.indexOf("let reviewedLibraryCandidates");
  const end = source.indexOf("/**\n * One-shot:", start);
  const endCrlf = source.indexOf("/**\r\n * One-shot:", start);
  const stored = {};
  let exists = true;
  const entry = { slug: "catalog-game", title: "Catalog Game" };
  const context = {
    fs: { existsSync: () => exists, promises: { async access() { if (!exists) throw Error("missing"); } } },
    path,
    _steamLibraryDirs: [], _steamLibraryRoots: [], catalog: [entry], process: { platform: "win32" },
    loadState: () => stored, saveState: (next) => Object.assign(stored, next),
    exeOnDisk: (record) => exists && record?.exe,
    findKnownPathOnly: () => null, findExeInSlugGamesDir: () => null,
    findSteamInstallExe: () => "C:\\Steam\\Catalog\\game.exe", findExeInStoreTitleDirs: () => null,
    listUninstallRegistryDump: async () => [], matchUninstallDump: () => null,
    steamLibraryDirs: () => [], listFixedDriveRoots: () => [], findExecutable: () => null,
    normalizeFsPath: (s) => s.toLowerCase(), setImmediate, win: null,
    catalogEntry: (slug) => slug === entry.slug ? entry : null,
    rememberLocatedRoot: () => {}, markInstalledFromExe: (slug, _entry, exe) => { stored[slug] = { exe }; },
    require: () => ({ standardInstallationRoots: () => ({gameRoots: []}), readStoreInventory: () => [{ slug: "custom-steam-99", title: "Another", store: "steam", storeId: "99", dir: "D:\\Other", exe: "D:\\Other\\game.exe" }] }),
  };
  scannerContext(context);
  prepareScanContext(source, context);
  vm.runInContext(source.slice(start, end >= 0 ? end : endCrlf), context);
  const found = await context.listLibraryScanCandidates();
  assert.equal(found.games.length, 2);
  assert.equal((await context.addScannedLibraryGames(["custom-steam-99", "custom-steam-777"])).added.length, 1);
  assert.equal(stored["custom-steam-99"].editions.default.storeId, "99");
  assert.equal(stored["catalog-game"], undefined);
  delete stored["custom-steam-99"];
  exists = false;
  assert.equal((await context.addScannedLibraryGames(["custom-steam-99"])).added.length, 0);
});

test("standard folder discovery accepts short exact titles and nested Xbox Content executables, not sequels", (t) => {
  const { root, write } = fixture(t);
  const exe = write("XboxGames/Prey/Content/Binaries/Win64/Prey.exe");
  write("XboxGames/Prey 2/Content/Prey.exe");
  const source = fs.readFileSync(path.join(__dirname, "../main.js"), "utf8");
  const start = source.indexOf("function findExeInStoreTitleDirs(");
  const context = { fs, path, process: { platform: "win32" },
    catalogFixes: { storeFolderNames: () => [] }, fixesForEntry: () => ({}),
    expectedExeBasenames: () => ["prey.exe"], isUninstallerExe: () => false,
    catalogTitleKeys: require("./catalogStoreMatch").catalogTitleKeys,
    shouldSkipScanDir: () => false, rememberLocatedRoot: () => {}, isAllowedExecutablePath: () => true };
  vm.createContext(context);
  vm.runInContext(source.slice(start, source.indexOf("function findKnownExecutable(", start)), context);
  assert.equal(context.findExeInStoreTitleDirs({ title: "Prey" }, [path.join(root, "XboxGames")]), exe);
  fs.unlinkSync(exe);
  assert.equal(context.findExeInStoreTitleDirs({ title: "Prey" }, [path.join(root, "XboxGames")]), null);
});

for (const [store, storeId] of [["epic", "Artifact"], ["gog", "1207658969"]]) {
test(store + " manifest executable and launch route survive a catalog folder match", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../main.js"), "utf8");
  const start = source.indexOf("let reviewedLibraryCandidates");
  const entry = { slug: "catalog-game", title: "Catalog Game", gogPresenceId: store === "gog" ? storeId : undefined };
  const dir = path.resolve(store + "-installed");
  const exe = path.join(dir, "Binaries", "game.exe");
  const stored = {};
  const context = { path, process: { platform: "win32" }, catalog: [entry], setImmediate, win: null,
    _steamLibraryDirs: [], _steamLibraryRoots: [], loadState: () => stored, saveState: next => Object.assign(stored, next),
    exeOnDisk: (record) => record?.exe, findKnownPathOnly: () => null, findExeInSlugGamesDir: () => null,
    findSteamInstallExe: () => null, findExeInStoreTitleDirs: () => path.join(dir, "helper.exe"),
    listUninstallRegistryDump: async () => [], listFixedDriveRoots: () => [], steamLibraryDirs: () => [],
    findExecutable: () => null, normalizeFsPath: (value) => value.toLowerCase(), catalogEntry: () => entry,
    markInstalledFromExe: (slug, _entry, detected) => { stored[slug] = { exe: detected, editions: { default: { exe: detected } } }; },
    require: () => ({ standardInstallationRoots: () => ({gameRoots: []}), readStoreInventory: () => [
      { slug: "custom-" + store + "-" + storeId, title: "Catalog Game", store, storeId, gogPrimary: store === "gog", dir, exe },
    ] }),
  };
  scannerContext(context);
  prepareScanContext(source, context);
  vm.runInContext(source.slice(start, source.indexOf("/**", start)), context);
  const found = await context.listLibraryScanCandidates();
  assert.equal(found.games.length, 1);
  assert.equal(found.games[0].slug, entry.slug);
  await context.addScannedLibraryGames([entry.slug]);
  assert.equal(stored[entry.slug].exe, exe);
  assert.equal(stored[entry.slug].store, store);
  assert.equal(stored[entry.slug].editions.default.storeId, storeId);
  assert.equal(stored[entry.slug].editions.default.dir, dir);
});
}

test("Hand To Hand Wizardry resolves the installed Epic game from the manifest", t => {
  const { root, write, findExecutable } = fixture(t);
  const exe = write("relocated/Binaries/play.exe");
  write("manifests/game.item", JSON.stringify({ AppName: "TestArtifact", DisplayName: "Hand To Hand Wizardry",
    InstallLocation: path.join(root, "relocated"), LaunchExecutable: "Binaries/play.exe", AppCategories: ["games"] }));
  const entry = { title: "Hand-to-Hand Wizardry", registryTitles: ["Hand To Hand Wizardry"] };
  const records = readStoreInventory({ epicManifestRoots: [path.join(root, "manifests")], findExecutable,
    accept: r => require("./catalogStoreMatch").storeRecordMatchesEntry(entry, r) });
  assert.deepEqual(records.map(r => r.exe), [exe]);
});

test("Epic manifests discover relocated games and use the declared executable, not a helper", (t) => {
  const { root, write, findExecutable } = fixture(t);
  const exe = write("custom-location/Binaries/Win64/play.exe");
  write("custom-location/game.exe");
  const item = { AppName: "Artifact_123", DisplayName: "Epic Game", InstallLocation: path.join(root, "custom-location"),
    LaunchExecutable: "Binaries/Win64/play.exe", AppCategories: ["games"], MainGameAppName: "Artifact_123", bIsIncompleteInstall: false };
  write("manifests/a.item", JSON.stringify(item));
  write("manifests/b.item", JSON.stringify(item));
  write("manifests/broken.item", "{");
  const records = readStoreInventory({ epicManifestRoots: [path.join(root, "manifests"), path.join(root, "missing")], findExecutable });
  assert.equal(records.length, 1);
  assert.equal(records[0].store, "epic");
  assert.equal(records[0].storeId, "Artifact_123");
  assert.equal(records[0].exe, exe);
});

test("Epic excludes incomplete installs, DLC, tools, missing targets and escaping paths", (t) => {
  const { root, write, findExecutable } = fixture(t);
  write("game/game.exe");
  write("outside.exe");
  const base = { AppName: "Base", DisplayName: "Example", InstallLocation: path.join(root, "game"), LaunchExecutable: "game.exe" };
  const invalid = [{ bIsIncompleteInstall: true }, { bIsIncompleteInstall: "true" }, { bIsExecutable: false },
    { AppCategories: ["engines"] }, { MainGameAppName: "Other" }, { LaunchExecutable: "../outside.exe" },
    { LaunchExecutable: "missing.exe" }, { InstallLocation: "relative" }, { AppName: "bad?command" }, { LaunchExecutable: "game.cmd" }];
  invalid.forEach((extra, i) => write(`manifests/${i}.item`, JSON.stringify({ ...base, ...extra })));
  assert.deepEqual(readStoreInventory({ epicManifestRoots: [path.join(root, "manifests")], findExecutable }), []);
});

test("GOG offline metadata discovers games without registry entries and avoids duplicate DLC", (t) => {
  const { root, write, findExecutable } = fixture(t);
  const exe = write("GOG Games/Classic/play.exe");
  write("GOG Games/Classic/goggame-123.info", JSON.stringify({ gameId: "123", rootGameId: "123", name: "Classic",
    playTasks: [{ type: "FileTask", isPrimary: true, path: "play.exe" }] }));
  write("GOG Games/Classic/goggame-456.info", JSON.stringify({ gameId: "456", rootGameId: "123", name: "Classic DLC" }));
  const records = readStoreInventory({ gameRoots: [path.join(root, "GOG Games")], findExecutable });
  assert.equal(records.length, 1);
  assert.equal(records[0].exe, exe);
  assert.equal(records[0].slug, "custom-gog-123");
});

test("standard locations cover all supplied drives and relocated Windows program folders", () => {
  const { standardInstallationRoots } = require("./installationRoots");
  const roots = standardInstallationRoots({ drives: ["C:\\", "Z:\\"], env: { ProgramFiles: "F:\\Programs", ProgramData: "F:\\Data", LOCALAPPDATA: "F:\\User\\Local" } });
  for (const folder of ["Epic Games", "EA Games", "Origin Games", "XboxGames", "GOG Games", "Battle.net", "Ubisoft\\Ubisoft Game Launcher\\games"]) {
    assert.ok(roots.gameRoots.includes(`Z:\\${folder}`), folder);
  }
  assert.ok(roots.gameRoots.includes("F:\\Programs\\EA Games"));
  assert.ok(roots.steamRoots.includes("Z:\\SteamLibrary"));
  assert.ok(roots.epicManifestRoots.includes("F:\\Data\\Epic\\EpicGamesLauncher\\Data\\Manifests"));
  assert.ok(!roots.gameRoots.some((root) => /WindowsApps/i.test(root)));
  assert.equal(roots.gameRoots.length, new Set(roots.gameRoots.map((root) => root.toLowerCase())).size);
});

test("a search for one game asks accept before walking any other install", (t) => {
  const { root, write } = fixture(t);
  write("10/steamapps/appmanifest_10.acf", '"AppState" { "appid" "10" "name" "Wanted Game" "installdir" "Wanted" "StateFlags" "4" }');
  write("10/steamapps/common/Wanted/game.exe");
  write("10/steamapps/appmanifest_11.acf", '"AppState" { "appid" "11" "name" "Other Game" "installdir" "Other" "StateFlags" "4" }');
  write("10/steamapps/common/Other/game.exe");
  const walked = [];
  const records = readStoreInventory({
    steamRoots: [path.join(root, "10")],
    findExecutable: (dir) => { walked.push(path.basename(dir)); return path.join(dir, "game.exe"); },
    accept: (record) => record.title === "Wanted Game",
  });
  assert.deepEqual(records.map((r) => r.title), ["Wanted Game"]);
  assert.deepEqual(walked, ["Wanted"]);
});

test("a store folder named for a game whose recipe names no executable still finds the game", (t) => {
  const { root, write } = fixture(t);
  const exe = write("GOG Games/Thief Gold/THIEF.EXE");
  write("GOG Games/Thief Gold/unins000.exe");
  write("GOG Games/Thief Gold/DromEd.exe");
  const source = fs.readFileSync(path.join(__dirname, "../main.js"), "utf8");
  const start = source.indexOf("function findExeInStoreTitleDirs(");
  const { chooseExeFromListing } = require("./exeCandidates");
  const context = { fs, path, process: { platform: "win32" },
    catalogFixes: { storeFolderNames: () => [] }, fixesForEntry: () => ({}),
    expectedExeBasenames: (entry) => [`${entry.slug}.exe`], isUninstallerExe: () => false,
    catalogTitleKeys: require("./catalogStoreMatch").catalogTitleKeys, chooseExeFromListing,
    exeHintFor: () => undefined, knownExecutablePathsFor: () => [],
    shouldSkipScanDir: () => false, rememberLocatedRoot: () => {}, isAllowedExecutablePath: () => true };
  vm.createContext(context);
  vm.runInContext(source.slice(start, source.indexOf("function findKnownExecutable(", start)), context);
  assert.equal(context.findExeInStoreTitleDirs({ slug: "thief-gold", title: "Thief Gold" }, [path.join(root, "GOG Games")]), exe);
  // A folder for another game is never searched.
  assert.equal(context.findExeInStoreTitleDirs({ slug: "thief-2", title: "Thief 2" }, [path.join(root, "GOG Games")]), null);
});

test("a GOG install of a catalog game is offered as that game, not a custom program", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../main.js"), "utf8");
  const start = source.indexOf("let reviewedLibraryCandidates");
  const entry = { slug: "thief-gold", title: "Thief Gold" };
  const dir = path.resolve("gog-thief");
  const exe = path.join(dir, "THIEF.EXE");
  const stored = {};
  const context = { path, process: { platform: "win32" }, catalog: [entry], setImmediate, win: null,
    _steamLibraryDirs: [], _steamLibraryRoots: [], loadState: () => stored, saveState: next => Object.assign(stored, next),
    exeOnDisk: (record) => record?.exe, findKnownPathOnly: () => null, findExeInSlugGamesDir: () => null,
    findSteamInstallExe: () => null, findExeInStoreTitleDirs: () => null, matchUninstallDump: () => null,
    listUninstallRegistryDump: async () => [], listFixedDriveRoots: () => [], steamLibraryDirs: () => [],
    findExecutable: () => null, normalizeFsPath: (value) => value.toLowerCase(), catalogEntry: () => entry,
    storeRecordMatchesEntry: require("./catalogStoreMatch").storeRecordMatchesEntry,
    storeMatchContext: () => ({}), exeHintFor: () => undefined,
    markInstalledFromExe: (slug, _entry, detected) => { stored[slug] = { exe: detected, editions: { default: { exe: detected } } }; },
    require: () => ({ standardInstallationRoots: () => ({ gameRoots: [] }), readStoreInventory: () => [
      { slug: "custom-gog-1207658", title: "Thief™ Gold", store: "gog", storeId: "1207658", dir, exe },
    ] }),
  };
  scannerContext(context);
  prepareScanContext(source, context);
  vm.runInContext(source.slice(start, source.indexOf("/**", start)), context);
  const found = await context.listLibraryScanCandidates();
  assert.equal(found.games.map((g) => g.slug).join(","), "thief-gold");
});
