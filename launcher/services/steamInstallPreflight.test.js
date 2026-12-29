"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const path = require("node:path").win32;
const { readMainSource } = require("./testing-mainSource");
const source = readMainSource();
const { steamInstallPlan, steamSetupPrompt } = require("./steamPrerequisites");
const { steamStoreRoute, selectDownloadUrl } = require("./downloadSelection");
const { startupCatalog, reconcileCatalog } = require("./catalogMerge");
const catalogFixes = require("./launchFixes/catalogFixes");
const games = require("../catalog");
const game = games.find(row => row.slug === "goldeneye-source");
const base = "D:\\Games\\Steam";

// Exercise the real queue, edition mapping and prerequisite check without
// connecting to Steam or downloading a game.
function launcher(response = 2) {
  const prompts = [], opened = [], phases = [];
  const context = vm.createContext({
    telemetry: { note: action => assert.equal(action, "install_requested") },
    process: { platform: "win32", env: {} }, path, AbortController,
    require(name) {
      const service = require(name.replace("./services/", "./"));
      // Imported modules run outside the VM and would default to the test
      // runner's OS even though this launcher instance emulates Windows.
      if (name !== "./services/arcadeContent") return service;
      return { ...service, cartridgeInstallFilter: entry => service.cartridgeInstallFilter(entry, context.process.platform) };
    },
    catalogEntry: () => game, catalogFixes, steamSetupPrompt, steamStoreRoute, selectDownloadUrl,
    browserPlayUrl: require("./webPages").browserPlayUrl,
    browserGames: {start:slug => opened.push(slug)},
    steamInstallPlan: entry => steamInstallPlan(entry, "win32", "x64"),
    steamEditions: require("./steamEditions"),
    ensureSteamRunning: async () => {}, epicStoreOpenUrl: async () => null,
    watchSteamEditionInstall: () => phases.push("watch"),
    findKnownExecutable: () => null, startInstallerPoll: () => phases.push("poll"),
    DEFAULT_EDITION_SLUG: "official", sourceBuilds: { applies: () => false }, baseballNine: { applies: () => false },
    requiredDotNetMajor: () => 0,
    registerDownloadHostFromUrl() {},
    resolveEditionForInstall: async () => ({
      gameSlug: game.slug, gameTitle: game.title, editionSlug: "official", virtual: true,
      installConfig: { playbound_installer: { kind: game.kind, url: game.url } },
    }),
    editionGate: { needsBase: () => false }, starcraftLutris: { applies: () => false },
    installJobKey: slug => slug, gameInstallJobs: new Map(), installQueue: [],
    installQueueTail: Promise.resolve(), activeInstallTask: null, activeDownloadSignal: null,
    offerDaggerfallBaseFirst: async () => "proceed",
    broadcastInstallQueue() {}, beatLauncherPresence() {},
    sendProgress: event => phases.push(event.phase),
    askBranded: async spec => { prompts.push(spec); return { response }; },
    safeOpenExternal: async url => opened.push(url),
    steamBaseDir: () => null, _steamLibraryRoots: [], _steamLibraryDirs: [],
    win: null,
    fs: { existsSync: () => true, readFileSync: () => "" },
    resolveDownload: () => assert.fail("Game download started before Steam setup"),
    reportInstallFailed: (_slug, _edition, error) => { throw error; },
  });
  for (const name of ["installGame", "installGameInner", "pickArcadeFile", "catalogEntryFromEdition", "steamLibraryRoots", "ensureSteamPrerequisites", "fixesForEntry", "openExternalInstallHandoff"]) {
    const start = source.search(new RegExp("^(?:async )?function " + name + "\\(", "m"));
    assert.ok(start >= 0, name);
    vm.runInContext(source.slice(start, source.indexOf("\n}", start) + 2), context);
  }
  return { context, prompts, opened, phases };
}

test("Hind Strike install selects only an owned cartridge and cancellation leaves the library unchanged", async () => {
  const {context, opened} = launcher();
  const entry = {slug:"hindstrike-homebrew-retroarch", title:"Hind Strike", kind:"external"};
  const installed = [];
  const file = "D:\\Games\\Hind Strike.sfc";
  let selected = [];
  Object.assign(context, {
    catalogEntry: () => entry,
    resolveEditionForInstall: async () => null,
    ensureCatalogEntry: async () => entry,
    stopExeScan() {}, rememberLocatedRoot() {}, syncAllInstalledGames() {},
    markInstalled: (slug, row) => installed.push([slug, row.exe]),
    dialog: { showOpenDialog: async (_win, options) => {
      assert.equal(options.filters.length, 1);
      assert.deepEqual(options.filters[0].extensions, ["sfc", "smc"]);
      return {canceled: !selected.length, filePaths:selected};
    }},
  });
  assert.equal((await context.installGame(entry.slug)).status, "cancelled");
  assert.deepEqual(installed, []);
  selected = [file];
  assert.equal((await context.installGame(entry.slug)).status, "installed");
  assert.deepEqual(installed, [[entry.slug, file]]);
  assert.deepEqual(opened, []);
});

test("Mr. Boom selects the managed core when RetroArch resolves as the default edition", async () => {
  const {context, opened} = launcher();
  context.catalogEntry = () => games.find(row => row.slug === "mrboom");
  context.resolveEditionForInstall = async () => ({gameSlug:"mrboom", editionSlug:"retroarch", isDefault:true});
  context.installSharedMrBoom = editionSlug => ({status:"installed", editionSlug});
  assert.equal((await context.installGame("mrboom")).editionSlug, "retroarch");
  assert.deepEqual(opened, []);
});

test("legacy install requests open a web game without a queue, store or executable watch", async () => {
  const {context, opened, phases, prompts} = launcher();
  const web = {slug:"web-only", kind:"external", url:"https://game.example/play", launchMethods:["browser"]};
  context.catalogEntry = () => web;
  assert.equal((await context.installGame(web.slug)).status, "external");
  assert.deepEqual(opened, [web.slug]);
  assert.deepEqual([phases, prompts, context.installQueue], [[], [], []]);
});

for (const [choice, url] of [
  [0, "https://store.steampowered.com/about/"],
  [1, "https://store.steampowered.com/join/"],
  [2, null],
]) {
  test("missing Steam stops GoldenEye before download and releases the queue for " + (url || "cancel"), async () => {
    const { context, prompts, opened, phases } = launcher(choice);
    const result = await context.installGame(game.slug);
    assert.equal(result.status, "cancelled");
    assert.equal(prompts.length, 1);
    assert.match(prompts[0].message, /Install Steam/);
    assert.match(prompts[0].detail, /GoldenEye: Source/);
    assert.match(prompts[0].detail, /Source SDK Base 2007/);
    assert.deepEqual(opened, url ? [url] : []);
    assert.deepEqual(phases, ["resolving", "cancelled"]);
    assert.equal(context.installQueue.length, 0);
    assert.equal(context.gameInstallJobs.size, 0);
  });
}

test("retry finds a newly installed Steam on another drive and waits for the SDK", async () => {
  const { context, prompts, phases } = launcher();
  await context.installGame(game.slug);
  context.steamBaseDir = () => base;
  let installed = false;
  context.steamAppState = (id, roots) => {
    assert.equal(id, "218");
    assert.equal(roots[0], base);
    return { installed };
  };
  context.spawn = (exe, args) => {
    assert.equal(exe, path.join(base, "steam.exe"));
    assert.equal(args[0], "steam://install/218");
    return { unref() {} };
  };
  context.setTimeout = resolve => { installed = true; resolve(); };
  assert.equal(await context.ensureSteamPrerequisites(game), undefined);
  assert.equal(installed, true);
  assert.equal(await context.ensureSteamPrerequisites(game), undefined);
  assert.equal(phases.filter(phase => phase === "prerequisite").length, 1);
  assert.equal(prompts.length, 1);
});

test("offline installs use the bundled prerequisite and cancellation stops the SDK wait", async () => {
  const { context, prompts, opened } = launcher();
  context.catalogEntry = () => null;
  context.bundledCatalog = [game];
  context.resolveEditionForInstall = async () => null;
  context.ensureCatalogEntry = async () => null;
  assert.equal((await context.installGame(game.slug)).status, "cancelled");
  assert.equal(prompts.length, 1);

  const controller = new AbortController();
  context.steamBaseDir = () => base;
  context.steamAppState = () => ({ installed: false });
  context.spawn = () => ({ unref() {} });
  context.setTimeout = resolve => { controller.abort(); resolve(); };
  assert.equal((await context.ensureSteamPrerequisites(game, controller.signal)).status, "cancelled");
  assert.deepEqual(opened, []);
});

test("an edition can replace or clear Steam requirements, and a store listing alone never prompts", async () => {
  const { context, prompts } = launcher();
  const edition = (virtual, steamPrerequisites) => context.catalogEntryFromEdition({
    gameSlug: game.slug, virtual,
    installConfig: { playbound_installer: { kind: "direct-installer", steamPrerequisites } },
  }, game);
  const override = [{ appId: "123", name: "Other SDK" }];
  assert.equal(edition(false, override).steamPrerequisites, override);
  assert.equal(edition(false).steamPrerequisites, undefined);
  await context.ensureSteamPrerequisites(edition(true, []));
  await context.ensureSteamPrerequisites({ kind: "direct-zip", steamAppId: "218" });
  assert.equal(prompts.length, 0);
});

test("Steam editions wait for a client before starting a watcher and keep their own app ID", async () => {
  const { context, opened, prompts, phases } = launcher();
  context.resolveEditionForInstall = async () => ({
    gameSlug: "alien-swarm", gameTitle: "Alien Swarm", editionSlug: "reactive-drop",
    installMethod: "steam", installConfig: { steam: { appId: "563560" } },
  });
  assert.equal((await context.installGame("alien-swarm", null, "reactive-drop")).status, "cancelled");
  assert.equal(prompts[0].component.url, "https://store.steampowered.com/app/563560/");
  assert.deepEqual(opened, []);
  assert.ok(!phases.includes("watch"));
  context.steamBaseDir = () => base;
  assert.equal((await context.installGame("alien-swarm", null, "reactive-drop")).status, "external");
  assert.deepEqual(opened, ["steam://install/563560"]);
  assert.equal(phases.at(-1), "watch");
});

test("the game install queue checks Steam store links and skips installer polling when cancelled", async () => {
  for (const slug of ["alien-swarm", "team-fortress-2", "star-trek-online", "counter-strike-2"]) {
    const { context, prompts, opened, phases } = launcher();
    const row = games.find(g => g.slug === slug);
    context.catalogEntry = () => row;
    context.resolveEditionForInstall = async () => null;
    context.ensureCatalogEntry = async () => row;
    assert.equal((await context.installGame(slug)).status, "cancelled", slug);
    assert.equal(prompts.length, 1);
    assert.deepEqual(opened, []);
    assert.deepEqual(phases, ["resolving", "cancelled"]);
    context.steamBaseDir = () => base;
    assert.equal((await context.installGame(slug)).status, "installer-opened");
    assert.equal(opened[0], row.url.startsWith("steam:") ? row.url : "steam://install/" + steamStoreRoute(row.url).appId);
    assert.equal(phases.at(-1), "poll");
  }
});

test("the chosen platform and architecture decide the route, not store metadata", () => {
  const plan = (slug, os) => steamInstallPlan(games.find(g => g.slug === slug), os, "x64");
  for (const slug of ["warframe", "arma-cold-war-assault-remastered"]) {
    assert.equal(plan(slug, "win32"), null);
    assert.ok(plan(slug, "linux").route);
  }
  for (const slug of ["holocure", "factorio", "planetside-2", "starbound"]) {
    assert.equal(plan(slug, "win32"), null, slug);
  }
  const url = "https://store.steampowered.com/app/42/";
  for (const kind of ["github-zip", "itch-zip", "steamcmd"]) {
    assert.equal(steamInstallPlan({ kind, url, steamAppId: "42" }, "win32"), null);
  }
  assert.equal(steamInstallPlan({ kind: "external", url, multiPassExclusive: true }, "win32"), null);
  const game = { kind: "direct-installer", urlLinux: "https://store.steampowered.com/app/42/", urlLinuxArm64: "https://example.org/game" };
  assert.equal(steamInstallPlan(game, "linux", "arm64"), null);
  assert.equal(steamInstallPlan(game, "linux", "x64").route.appId, "42");
});

test("client-only fixes follow platform, edition overrides, refresh and offline removal", () => {
  const bundled = [{ slug: "example", kind: "direct-zip", fixes: { requiresSteam: true } }];
  const cached = [{ ...bundled[0], fixes: { requiresSteam: { win32: true }, exeHint: "keep.exe" } }];
  const [baseGame] = startupCatalog({ cached, bundled });
  assert.ok(steamInstallPlan(baseGame, "win32"));
  assert.equal(steamInstallPlan(baseGame, "linux"), null);
  const fixes = catalogFixes.mergeFixes(baseGame.fixes, { requiresSteam: false });
  assert.equal(steamInstallPlan({ ...baseGame, fixes }, "win32"), null);
  assert.equal(fixes.exeHint, "keep.exe");
  const remote = [{ ...baseGame, fixes: { exeHint: "keep.exe" } }];
  const refreshed = reconcileCatalog({ remote, cached, bundled }).games;
  assert.equal(steamInstallPlan(refreshed[0], "win32"), null);
  const [offline] = startupCatalog({ cached: JSON.parse(JSON.stringify(refreshed)), bundled });
  assert.equal(steamInstallPlan(offline, "win32"), null);
  assert.equal(offline.fixes.exeHint, "keep.exe");
});

test("the current catalog controls reinstalls without touching the installed copy or its settings", async () => {
  const { context, prompts } = launcher();
  const installed = { example: { exe: "D:\\Games\\example.exe", settings: { volume: 35 } } };
  const prior = structuredClone(installed);
  context.loadState = () => installed;
  context.saveState = () => assert.fail("Preflight cannot change an existing install");
  const row = { slug: "example", title: "Example", kind: "direct-zip", url: "https://example.org/game.zip", fixes: { requiresSteam: true } };
  context.catalogEntry = () => row;
  context.resolveEditionForInstall = async () => ({
    gameSlug: row.slug, gameTitle: row.title, virtual: true,
    installConfig: { playbound_installer: { kind: row.kind, url: row.url } },
  });
  assert.equal((await context.installGame(row.slug)).status, "cancelled");
  assert.match(prompts[0].detail, /Example requires the Steam desktop app/);
  assert.deepEqual(installed, prior);
  const bundled = [row];
  const cached = [{ ...row, steamPrerequisites: game.steamPrerequisites }];
  const remote = [{ ...row, fixes: null, steamPrerequisites: [] }];
  const refreshed = reconcileCatalog({ remote, cached, bundled }).games;
  const [offline] = startupCatalog({ cached: JSON.parse(JSON.stringify(refreshed)), bundled });
  context.catalogEntry = () => offline;
  const edition = context.catalogEntryFromEdition(await context.resolveEditionForInstall(), offline);
  await context.ensureSteamPrerequisites({ ...edition, fixes: context.fixesForEntry(edition) });
  assert.equal(prompts.length, 1);
  assert.deepEqual(installed, prior);
});

function publisherLauncher() {
  const instance = launcher();
  instance.context.catalogEntry = () => ({slug:game.slug,kind:"external",knownExePaths:["Game.exe"],
    url:"https://store.steampowered.com/app/236390/"});
  return instance;
}

test("a publisher edition opens its OS download even with a detectable Steam parent", async () => {
  const urls = { windows:"https://publisher.test/setup.exe", linux:"https://publisher.test/download?id=64", macos:"https://publisher.test/setup.dmg" };
  for (const [platform, key] of [["linux","linux"], ["darwin","macos"], ["win32","windows"]]) {
    const { context, opened } = publisherLauncher();
    context.process.platform = platform;
    const edition = {gameSlug:game.slug, editionSlug:"publisher", installMethod:"official_download",
      installConfig:{official_download:{url:"https://publisher.test",platformUrls:urls}}};
    await context.installGameInner(game.slug, null, edition.editionSlug, [], edition);
    assert.deepEqual(opened, [urls[key]]);
  }
});

test("bad official overrides never fall through to the parent or open a different installer", async () => {
  for (const linux of ["", "https://publisher.test/setup.exe", "file:///tmp/game", "https://x@publisher.test", "http://publisher.test", "steam://install/123"]) {
    const { context, opened } = publisherLauncher();
    context.process.platform = "linux";
    const edition = {gameSlug:game.slug, editionSlug:"publisher", installMethod:"official_download",
      installConfig:{official_download:{url:"https://publisher.test",platformUrls:{linux}}}};
    await assert.rejects(context.installGameInner(game.slug, null, edition.editionSlug, [], edition));
    assert.deepEqual(opened, []);
  }
});

test("manual desktop port setup opens the selected installer instead of the console store", async () => {
  const { context, opened } = publisherLauncher();
  const url = "https://project.test/setup/";
  const edition = {gameSlug:game.slug, editionSlug:"port", installMethod:"external_installer",
    installConfig:{external_installer:{url}}};
  await context.installGameInner(game.slug, null, edition.editionSlug, [], edition);
  assert.deepEqual(opened, [url]);
});

test("a managed edition package still wins over an external installer link", async () => {
  const { context, opened } = publisherLauncher();
  const edition = {gameSlug:game.slug, editionSlug:"port", installMethod:"external_installer",
    installConfig:{external_installer:{url:"https://project.test/setup/"},
      playbound_installer:{kind:"github-zip",repo:"project/port"}}};
  context.ensureSteamPrerequisites = async entry => {
    assert.equal(entry.kind, "github-zip");
    assert.equal(entry.repo, "project/port");
    return {status:"cancelled"};
  };
  const result = await context.installGameInner(game.slug, null, edition.editionSlug, [], edition);
  assert.equal(result.status, "cancelled");
  assert.deepEqual(opened, []);
});
