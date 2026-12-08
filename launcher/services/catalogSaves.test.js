const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const os = require("os");
const locations = require("./saveLocations");
const { createCloudSaves } = require("./CloudSaves");
const { createSaveData } = require("./SaveData");
const pending = require("./saveLocations.pending.json");

test("original Jedi Outcast saves require the game marker and exclude multiplayer/config files", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-jk2-save-root-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const recipe = require("../../docs/cloud-save-candidates.json").candidates.find(c => c.gameSlug === "star-wars-jedi-knight-ii").recipe;
  const exeDir = path.join(root, "GameData");
  fs.mkdirSync(exeDir);
  const ctx = { installDir: root, exeDir, platform: "win32", fixes: { saves: recipe } };
  assert.equal(locations.saveDirFor("star-wars-jedi-knight-ii", ctx), null);
  fs.writeFileSync(path.join(exeDir, "jk2sp.exe"), "marker");
  const dir = locations.saveDirFor("star-wars-jedi-knight-ii", ctx);
  assert.equal(dir, path.join(exeDir, "base", "saves"));
  assert.equal(fs.existsSync(dir), false);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "quik.sav"), "old campaign");
  fs.writeFileSync(path.join(dir, "debug.log"), "keep log");
  fs.writeFileSync(path.join(exeDir, "base", "jk2config.cfg"), "keep preferences");
  const policy = locations.policyFor("star-wars-jedi-knight-ii", ctx);
  const saves = createSaveData({ snapshotRoot: path.join(root, "snapshots") });
  const snap = await saves.snapshot("jk2", "official", dir, { filter: policy.filter });
  assert.equal(snap.files, 1);
  fs.writeFileSync(path.join(dir, "quik.sav"), "new campaign");
  await saves.restore("jk2", "official", dir, snap.id, { filter: policy.filter });
  assert.equal(fs.readFileSync(path.join(dir, "quik.sav"), "utf8"), "old campaign");
  assert.equal(fs.readFileSync(path.join(dir, "debug.log"), "utf8"), "keep log");
  assert.equal(fs.readFileSync(path.join(exeDir, "base", "jk2config.cfg"), "utf8"), "keep preferences");
  const { mergeFixes } = require("./launchFixes/catalogFixes");
  assert.equal(locations.saveDirFor("star-wars-jedi-knight-ii", { ...ctx, fixes: mergeFixes(ctx.fixes, { saves: false }) }), null);
  assert.equal(locations.saveDirFor("star-wars-jedi-knight-ii", { ...ctx, fixes: {} }), null);
});

test("XDG save roots honor custom locations before creation and default only when unset", t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "pb-xdg-save-root-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const defaultRoot = path.join(home, ".local", "share", "love", "fixture");
  fs.mkdirSync(defaultRoot, { recursive: true });
  const custom = path.join(home, "custom-data");
  const resolve = xdgDataHome => locations.saveDirFor("fixture", {
    home, xdgDataHome, platform: "linux",
    fixes: { saves: { linux: { path: "%XDG_DATA_HOME%/love/fixture", verified: "Fixture" } } },
  });
  assert.equal(resolve(""), defaultRoot);
  assert.equal(resolve(custom), path.join(custom, "love", "fixture"));
  assert.equal(fs.existsSync(custom), false);
  assert.equal(resolve("relative-data"), null);
  const previous = process.env.XDG_DATA_HOME;
  t.after(() => {
    if (previous === undefined) delete process.env.XDG_DATA_HOME;
    else process.env.XDG_DATA_HOME = previous;
  });
  process.env.XDG_DATA_HOME = custom;
  assert.equal(resolve(undefined), path.join(custom, "love", "fixture"));
  delete process.env.XDG_DATA_HOME;
  assert.equal(resolve(undefined), defaultRoot);
});

test("prepared openSEEK Linux recipe uses the unfused LÖVE root", () => {
  const candidate = require("../../docs/cloud-save-candidates.json").candidates.find(c => c.gameSlug === "openseek" && c.platform === "linux");
  const home = path.resolve(os.tmpdir(), "pb-openseek-linux-fixture");
  const ctx = { home, xdgDataHome: "", platform: "linux", fixes: { saves: candidate.recipe } };
  assert.equal(locations.saveDirFor("openseek", ctx), path.join(home, ".local", "share", "love", "openseek"));
  assert.equal(locations.supportsCloudSaves("openseek", { ...ctx, platform: "win32" }), false);
  assert.deepEqual(locations.policyFor("openseek", ctx).filter.files, ["autosave.json", "saves/*.json", "data/highscores.json"]);
});

test("preferred roots select the game user folder before saves exist", async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "pb-preferred-save-root-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const preferred = path.join(home, "Documents", "triplea");
  const fallback = path.join(home, "triplea");
  const selector = { preferExisting: ["%HOME%/Documents/triplea"], defaultRoot: "%HOME%/triplea", child: "savedGames" };
  const resolve = (directory = selector) => locations.saveDirFor("fixture", { home, platform: "win32", fixes: { saves: { path: { directory, files: ["**/*.tsvg"] }, fallbackPath: "%HOME%/wrong", verified: "Fixture" } } });
  assert.equal(resolve(), path.join(fallback, "savedGames"));
  assert.equal(fs.existsSync(fallback), false);
  fs.mkdirSync(path.join(fallback, "savedGames"), { recursive: true });
  fs.mkdirSync(preferred, { recursive: true });
  assert.equal(resolve(), path.join(preferred, "savedGames"), "parent precedence wins even when only the other root has saves");
  assert.equal(fs.existsSync(path.join(preferred, "savedGames")), false);
  const originalLstat = fs.lstatSync;
  try {
    fs.lstatSync = () => { throw Object.assign(new Error("permission denied"), { code: "EACCES" }); };
    assert.throws(() => resolve(), { code: "EACCES" }, "permission errors must reach save reporting");
  } finally { fs.lstatSync = originalLstat; }
  for (const change of [{ preferExisting: [] }, { child: "../outside" }, { child: "*" }, { defaultRoot: "relative" }]) assert.equal(resolve({ ...selector, ...change }), null);
  fs.symlinkSync(fallback, path.join(preferred, "savedGames"), "junction");
  assert.equal(resolve(), null, "do not restore through a linked save folder");
});

test("campaign recipes restore complete saves and preserve excluded files", async t => {
  const candidates = require("../../docs/cloud-save-candidates.json").candidates;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-campaign-saves-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cases = [
    ["stronghold-crusader-hd", ["Castle.sav", "AutoSave.sav"], ["slot.sav.bak", "debug.log", "../crusader.cfg", "../skmasters.dat", "../maps/Custom.map"]],
    ["the-dark-mod", ["stlucia/savegames/Quick.save", "stlucia/savegames/Quick.txt", "stlucia/savegames/Quick.jpg", "training_mission/savegames/Slot.tga"], ["stlucia/stlucia.pk4", "stlucia/Darkmod.cfg", "stlucia/screenshots/shot.jpg", "stlucia/savegames/debug.log", "../Darkmod.cfg", "../currentfm.txt"]],
    ["trigger-rally", ["Player.player", "My Racer.player"], ["Player.player.bak", "debug.log", "nested/Other.player", "../trigger-rally-0.6.6.1.config", "../screenshot.png", "../plugins/map.zip"]],
    ["ysoccer", ["savegame.json", "DIY/My league.json", "PRESET/World Cup.json"], ["settings.json", "savegame.json.bak", "DIY/debug.log", "../teams/team.json", "../tactics/custom.TAC", "../../config.json"]],
    ["unturned", ["Singleplayer_0/Level/PEI/Barricades.dat", "Singleplayer_0/Level/PEI/Vehicles.dat", "Singleplayer_0/Players/76561198000000000_0/PEI/Player/Inventory.dat", "Singleplayer_2/Players/76561198000000000_2/Washington/Player/Skills.dat"], ["Singleplayer_0/Config.json", "Singleplayer_0/Config_Normal.txt", "Hotkeys/Equip_123.dat", "Singleplayer_0/Level/PEI/Objects.dat~", "Singleplayer_0/Level/PEI/debug.log", "../Servers/MyServer/Level/PEI/Barricades.dat", "../Preferences.json"]],
    ["the-legend-of-zelda-book-of-mudora", ["save1.dat", "save2.dat", "save3.dat"], ["settings.dat", "error.txt", "save1.dat.bak"]],
    ["the-legend-of-zelda-xd2-mercuris-chess", ["save1.dat", "save2.dat", "save3.dat"], ["settings.dat", "error.txt", "data.solarus"]],
    ["openseek", ["autosave.json", "saves/save-20261204-120000-01.json", "data/highscores.json"], ["settings.json", "input.json", "records/maps.json", "records/run.osr", "maps/custom.json", "screenshots/test.png"]],
    ["openseek", ["autosave.json", "saves/save-20261204-120000-01.json", "data/highscores.json"], ["settings.json", "records/maps.json", "maps/custom.json"], undefined, "darwin"],
    ["meteorite", ["savegame.save"], ["settings.cfg", "logs/godot.log", "Meteorite.exe", "savegame.save.bak"]],
    ["opents", ["SAVE0001.SAV", "SAVEABCD.SAV"], ["SUN.INI", "Game.exe", "E01SCD01.MIX", "other.SAV", "SAVE0001.SAV.bak"]],
    ["mega-man-unlimited", ["savedgame.mmu"], ["options.xopts", "Assets/levels.mmu", "MMU.exe"]],
    ["cry-of-fear", ["SAVE/cofsave1.sav", "cryoffear/SAVE/cofsave1.sav", "cryoffear/scriptsettings.dat"], ["cryoffear/config.cfg", "cryoffear/autoexec.cfg", "cryoffear/maps/test.bsp", "cof.exe"]],
    ["triplea", ["campaign.tsvg", "autoSave/autosave_round_odd.tsvg", "legacy.svg", "download.tsvg.gz"], ["../downloadedMaps/map.zip", "../settings.ini", "debug.log"]],
    ["triplea", ["campaign.tsvg", "autoSave/autosave_round_even.tsvg"], ["../downloadedMaps/map.zip", "debug.log"], undefined, "darwin"],
    ["diablo-hellfire", ["single_0.sv", "single_1.hsv", "multi_2.sv", "stash.sv", "stash.hsv", "spawn_0.sv", "share_0.sv", "stash_spawn.sv"], ["diablo.ini", "DIABDAT.MPQ", "demo_1_reference_single_0.sv", "debug.log"], "devilutionx"],
    ["heroes-of-might-and-magic-3-complete", ["campaign.gm1", "autosave.gm1"], ["../Heroes3.ini", "../Maps/map.h3m"]],
    ["morrowind", ["Character/quicksave.omwsave", "Character/autosave.omwsave"], ["../settings.cfg", "Character/debug.log"]],
    ["morrowind", ["Character/slot.omwsave"], ["../openmw.cfg", "Character/slot.ess"], "openmw"],
    ["morrowind", ["Character/quicksave.omwsave"], ["../settings.cfg", "Character/slot.ess"], undefined, "darwin"],
    ["morrowind", ["Character/slot.omwsave"], ["../openmw.cfg", "Character/debug.log"], "openmw", "darwin"],
    ["quake-ii-enhanced", ["save0/server.ssv", "save0/game.ssv"], ["../config.cfg"]],
    ["quake-ii-enhanced", ["save1/server.ssv", "save1/game.ssv", "save1/base1.sav", "save1/base1.sv2"], ["../config.cfg"], "original"],
    ["quake-ii-enhanced", ["save0/server.ssv", "save0/game.ssv", "save0/base1.sav", "save0/base1.sv2"], ["../config.cfg"], "quake-ii-rtx"],
    ["star-wars-knights-of-the-old-republic", ["000001 - Game1/SAVEGAME.sav", "000001 - Game1/savenfo.res", "000001 - Game1/PARTYTABLE.res"], ["../swkotor.ini"]],
    ["star-wars-knights-of-the-old-republic-ii-the-sith-lords", ["000001 - Game1/SAVEGAME.sav", "000001 - Game1/savenfo.res", "000001 - Game1/PARTYTABLE.res"], ["../swkotor2.ini"]],
    ["sonic-robo-blast-2-kart", ["kartdata.dat"], ["kartconfig.cfg", "replay/demo.lmp", "srb2kart.exe"]],
    ["stalker-anomaly", ["campaign.scop", "campaign.scoc", "campaign.dds"], ["../user.ltx", "debug.log", "campaign.scop.bak"]],
    ["stalker-lost-alpha", ["campaign.sav", "campaign.dds"], ["../user.ltx", "../logs/crash.log"]],
    ["yarntown", ["save1.dat"], ["settings.dat", "save1.dat.bak", "other.dat"]],
    ["thief-gold", ["game0000.sav", "game0001.sav"], ["cfg0000.bnd", "../cam.cfg"]],
    ["medal-of-honor-allied-assault", ["main/save/slot1.sav", "mainta/save/slot2.sav", "maintt/save/slot3.sav"], ["main/configs/unnamedsoldier.cfg", "main/pak0.pk3"]],
    ["medal-of-honor-allied-assault", ["main/save/player/slot.sav", "main/save/player/slot.ssv", "mainta/save/slot.spv", "maintt/save/slot.tga"], ["main/configs/unnamedsoldier.cfg", "main/save/debug.log"], "openmohaa"],
    ["rollercoaster-tycoon", ["Forest Frontiers.SV4"], ["../Data/Game.cfg"]],
    ["rollercoaster-tycoon", ["save/Park.park", "save/autosave/park.park", "highscores.dat", "scores.dat"], ["config.ini", "users.json", "plugin.js"], "openrct2"],
    ["theme-hospital", ["Hospital.sav", "Autosaves/Autosave1.sav"], ["../config.txt", "notes.txt"], "corsixth"],
    ["seven-kingdoms-ancient-adversaries", ["AUTO.SAV", "AUTO2.SVM"], ["CONFIG.DAT", "config.txt", "7K01.BMP"]],
    ["soldier-of-fortune-platinum-edition", ["slot1/game.sav", "slot1/server.ssv"], ["../config.cfg"]],
    ["ground-control-anthology", ["game0001", "game0002"], ["settings.dat"]],
    ["barotrauma", ["solo.save", "Multiplayer/crew.save", "Multiplayer/crew_CharacterData.xml"], ["config.xml", "Multiplayer/server.log", "old.save.bk"]],
    ["deus-ex-goty-edition", ["Save0001/SaveInfo.dxs", "Save0001/01_NYC_UNATCOIsland.dxs"], ["../System/DeusEx.ini"]],
    ["thief-2-the-metal-age", ["game0000.sav", "game0001.sav"], ["cfg0000.bnd", "../cam.cfg"]],
  ];
  for (const [slug, included, excluded, editionSlug, platform = "win32"] of cases) {
    const recipe = candidates.find(c => c.gameSlug === slug && c.editionSlug === editionSlug).recipe;
    const base = path.join(root, slug, editionSlug || "official", platform);
    const { mergeFixes } = require("./launchFixes/catalogFixes");
    const parent = candidates.find(c => c.gameSlug === slug && !c.editionSlug)?.recipe;
    const fixes = editionSlug ? mergeFixes({ saves: parent }, { saves: recipe }) : { saves: recipe };
    const ctx = { installDir: base, localAppData: base, appData: base, documents: base, savedGames: base, home: base, platform, fixes };
    const dir = locations.saveDirFor(slug, ctx);
    const policy = locations.policyFor(slug, ctx);
    assert.ok(dir.startsWith(base));
    for (const name of [...included, ...excluded]) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), "original " + name);
    }
    const saves = createSaveData({ snapshotRoot: path.join(root, "snapshots") });
    const snap = await saves.snapshot(slug, editionSlug || "official", dir, { only: policy.only, filter: policy.filter });
    assert.equal(snap.status, "captured");
    assert.equal(snap.files, included.length);
    for (const name of [...included, ...excluded]) fs.writeFileSync(path.join(dir, name), "changed " + name);
    await saves.restore(slug, editionSlug || "official", dir, snap.id, { only: policy.only, filter: policy.filter });
    for (const name of included) assert.equal(fs.readFileSync(path.join(dir, name), "utf8"), "original " + name);
    for (const name of excluded) assert.equal(fs.readFileSync(path.join(dir, name), "utf8"), "changed " + name);
    assert.equal(locations.supportsCloudSaves(slug, { ...ctx, platform: "darwin" }), Boolean(recipe.darwin));
    assert.equal(locations.supportsCloudSaves(slug, { ...ctx, platform: "linux" }), Boolean(recipe.linux));
    assert.equal(locations.supportsCloudSaves(slug, { ...ctx, fixes: {} }), false);
    assert.equal(locations.supportsCloudSaves(slug, { ...ctx, fixes: mergeFixes(ctx.fixes, { saves: false }) }), false);
  }
});

test("C-Dogs, OpenClonk and UQM catalog profiles restore progress without touching adjacent settings", async t => {
  const candidates = require("../../docs/cloud-save-candidates.json").candidates;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-new-save-profiles-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [slug, filename] of [["c-dogs-sdl", "autosave.json"], ["the-ur-quan-masters", "uqmsave.00"], ["openclonk", "Player.ocp"], ["openclonk", "Savegames.ocf/test.ocs"]]) {
    const recipe = candidates.find(c => c.gameSlug === slug).recipe;
    const ctx = { appData: path.join(root, slug, filename.replace(/[^a-z0-9]/gi, "_")), platform: "win32", fixes: { saves: recipe } };
    const dir = locations.saveDirFor(slug, ctx);
    const policy = locations.policyFor(slug, ctx);
    assert.ok(dir.startsWith(ctx.appData));
    fs.mkdirSync(dir, { recursive: true });
    const settings = path.join(slug === "the-ur-quan-masters" ? path.dirname(dir) : dir, "settings.cfg");
    fs.writeFileSync(settings, "keep player settings");
    fs.mkdirSync(path.dirname(path.join(dir, filename)), { recursive: true });
    fs.writeFileSync(path.join(dir, filename), "original progress");
    const saves = createSaveData({ snapshotRoot: path.join(root, "snapshots") });
    const snap = await saves.snapshot(slug, "default", dir, { only: policy.only, filter: policy.filter });
    assert.equal(snap.status, "captured");
    assert.equal(snap.files, 1);
    fs.writeFileSync(path.join(dir, filename), "changed progress");
    await saves.restore(slug, "default", dir, snap.id, { only: policy.only, filter: policy.filter });
    assert.equal(fs.readFileSync(path.join(dir, filename), "utf8"), "original progress");
    assert.equal(fs.readFileSync(settings, "utf8"), "keep player settings");
    assert.equal(locations.supportsCloudSaves(slug, { ...ctx, platform: "linux" }), false);
    assert.equal(locations.supportsCloudSaves(slug, { ...ctx, fixes: {} }), false);
  }
});

test("pending catalog rules preserve dynamic legacy locations before and after saves exist", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-save-selectors-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ctx = { appData: root, documents: root, userData: root };
  function check() {
    for (const [slug, rule] of Object.entries(pending)) {
      assert.equal(locations.saveDirFor(slug, { ...ctx, fixes: { saves: rule } }), locations.saveDirFor(slug, { ...ctx, fixes: {} }), slug);
      assert.deepEqual(locations.policyFor(slug, { fixes: { saves: rule } }).only, locations.policyFor(slug, { fixes: {} }).only);
    }
  }
  check();
  for (const dir of ["Minetest/worlds", "My Games/Wesnoth1.18/saves", "Warzone 2100 Project/Warzone 2100 4.7/savegames", "runtimes/retroarch/current"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
  check();
  for (const dir of ["Luanti/worlds", "My Games/Wesnoth1.20/saves", "Warzone 2100 Project/Warzone 2100 4.8/savegames", "runtimes/retroarch/current/RetroArch-Win64/saves/FBNeo"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
  check();
  assert.equal(locations.saveDirFor("baseball-stars-2", { fixes: { saves: pending["baseball-stars-2"] }, userData: null }), null);
});

test("version selectors follow modification time, ignore files and fail closed", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-save-versions-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const name of ["Version1", "Version2", "Other"]) fs.mkdirSync(path.join(root, name));
  fs.utimesSync(path.join(root, "Version1"), 200, 200);
  fs.utimesSync(path.join(root, "Version2"), 100, 100);
  fs.writeFileSync(path.join(root, "Version3"), "not a folder");
  const selector = { parents: "{installDir}", newestChildMatching: "^version[0-9]+$", child: "saves" };
  const resolve = (p, extra = {}) => locations.saveDirFor("new-game", { installDir: root, fixes: { saves: { path: p, verified: "Fixture save location", ...extra } } });
  assert.equal(resolve(selector), path.join(root, "Version1", "saves"));
  for (const change of [{ newestChildMatching: "[" }, { newestChildMatching: "^Missing$" }, { child: "../other" }, { child: "/absolute" }, { child: "C:\\other" }, { child: "" }]) {
    assert.equal(resolve({ ...selector, ...change }, { fallbackPath: "{installDir}" }), null);
  }
  assert.equal(locations.saveDirFor("new-game", { fixes: { saves: false } }), null);
  assert.equal(locations.saveDirFor("new-game", { fixes: {} }), null);
});

test("ancestor selectors locate the executable's game root and fail closed", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-save-ancestor-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, "fsgame.ltx"), "marker");
  for (const folder of ["bin", "bins", "bins/x64"]) fs.mkdirSync(path.join(root, folder), { recursive: true });
  const selector = { ancestor: "{exeDir}", marker: "fsgame.ltx", child: "appdata/savedgames" };
  const resolve = (directory, changes = {}, extra = {}) => locations.saveDirFor("new-game", {
    installDir: path.join(root, "wrong-extraction-folder"), exeDir: directory,
    fixes: { saves: { path: { directory: { ...selector, ...changes }, files: ["**/*"] }, verified: "Fixture", fallbackPath: "{installDir}" } }, ...extra,
  });
  for (const folder of ["", "bin", "bins", "bins/x64"]) assert.equal(resolve(path.join(root, folder)), path.join(root, "appdata/savedgames"));
  assert.equal(fs.existsSync(path.join(root, "appdata")), false);
  assert.equal(resolve(undefined), null);
  assert.equal(resolve("relative/bin"), null);
  assert.equal(resolve(path.join(root, "bins/x64"), { maxParents: 1 }), null);
  for (const changes of [{ marker: "missing" }, { marker: "../fsgame.ltx" }, { marker: "*" }, { child: "../outside" }, { child: "/absolute" }, { child: "C:/other" }, { maxParents: 5 }, { maxParents: -1 }, { maxParents: 1.5 }]) assert.equal(resolve(root, changes), null);
  assert.equal(resolve(root, {}, { fixes: {} }), null);
  assert.equal(resolve(root, {}, { fixes: { saves: false } }), null);
  const outside = path.join(root, "outside");
  fs.mkdirSync(outside);
  fs.symlinkSync(outside, path.join(root, "linked"), process.platform === "win32" ? "junction" : "dir");
  assert.equal(resolve(path.join(root, "linked")), null);
  assert.equal(resolve(root, { child: "linked/savedgames" }), null);
  fs.mkdirSync(path.join(root, "appdata"));
  fs.writeFileSync(path.join(root, "appdata/savedgames"), "not a directory");
  assert.equal(resolve(root), null);
});

test("catalog saves cover new games, editions, platform opt-outs, and rollback", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-catalog-saves-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const rule = { path: "{installDir}/progress", verified: "Save and restore tested on Windows", include: ["slot1.sav"] };
  const ctx = { installDir: dir, platform: "win32", fixes: { saves: { win32: rule } } };
  assert.equal(locations.supportsCloudSaves("new-game", ctx), true);
  assert.equal(locations.saveDirFor("new-game", ctx), path.join(dir, "progress"));
  assert.deepEqual(locations.policyFor("new-game", ctx).only, ["slot1.sav"]);
  assert.equal(locations.supportsCloudSaves("new-game", { ...ctx, platform: "linux" }), false);
  assert.equal(locations.saveDirFor("new-game", { ...ctx, fixes: {} }), null);
  assert.equal(locations.supportsCloudSaves("0ad", { fixes: { saves: false } }), false);
  assert.equal(locations.saveDirFor("0ad", { fixes: { saves: false } }), null);
  assert.equal(locations.supportsCloudSaves("0ad", { fixes: {} }), false);
  assert.equal(locations.supportsCloudSaves("luanti", { fixes: {} }), true);
});

test("cloud uploads pass the save allowlist into snapshotting", async () => {
  let options;
  const cloud = createCloudSaves({
    apiBase: () => "https://example.invalid", authedFetch: () => assert.fail("empty snapshot must not upload"),
    saveData: { snapshot: async (_slug, _edition, _dir, opts) => { options = opts; return { status: "no-saves" }; } },
    path,
  });
  await cloud.upload("game", "edition", "/game", { only: ["progress.sav"], maxSnapshotMb: 250 });
  assert.deepEqual(options.only, ["progress.sav"]);
  assert.equal(options.maxSnapshotMb, 250);
});

test("allowlisted saves round-trip without removing game assets and count only save bytes", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-save-roundtrip-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, "game");
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, "game.exe"), Buffer.alloc(2 * 1024 * 1024, 7));
  fs.writeFileSync(path.join(dir, "progress.sav"), "old progress");
  const saves = createSaveData({ snapshotRoot: path.join(root, "snapshots") });
  const snap = await saves.snapshot("game", "edition", dir, { only: ["progress.sav"], maxSnapshotMb: 1 });
  assert.equal(snap.status, "captured");
  assert.equal(fs.existsSync(path.join(snap.dir, "game.exe")), false);
  fs.writeFileSync(path.join(dir, "progress.sav"), "new progress");
  fs.writeFileSync(path.join(dir, "settings.ini"), "player settings");
  const restored = await saves.restore("game", "edition", dir, snap.id);
  assert.equal(fs.readFileSync(path.join(dir, "progress.sav"), "utf8"), "old progress");
  assert.equal(fs.statSync(path.join(dir, "game.exe")).size, 2 * 1024 * 1024);
  assert.equal(fs.readFileSync(path.join(dir, "settings.ini"), "utf8"), "player settings");
  await saves.restore("game", "edition", dir, restored.safetySnapshot);
  assert.equal(fs.readFileSync(path.join(dir, "progress.sav"), "utf8"), "new progress");
  await assert.rejects(saves.restore("game", "edition", dir, snap.id, { only: ["../other"] }), /Invalid save file/);
  fs.writeFileSync(path.join(dir, "slot2.sav"), "second slot");
  const wildcard = await saves.snapshot("game", "edition", dir, { only: ["*.sav"], maxSnapshotMb: 1 });
  assert.equal(wildcard.files, 2);
  fs.writeFileSync(path.join(dir, "slot3.sav"), "new slot");
  await saves.restore("game", "edition", dir, wildcard.id, { only: ["*.sav"] });
  assert.equal(fs.existsSync(path.join(dir, "slot3.sav")), false);
  assert.equal(fs.existsSync(path.join(dir, "game.exe")), true);
});


test("XDG_CONFIG_HOME honors unset/empty defaults and absolute overrides before creation", t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "pb-xdg-config-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const previous = process.env.XDG_CONFIG_HOME;
  t.after(() => { if (previous === undefined) delete process.env.XDG_CONFIG_HOME; else process.env.XDG_CONFIG_HOME = previous; });
  const fallback = path.join(home, "old-default");
  fs.mkdirSync(fallback);
  const resolve = (xdgConfigHome, filtered = true) => locations.saveDirFor("fixture", {
    home, xdgConfigHome, platform: "linux", fixes: { saves: { linux: {
      path: filtered ? { directory: "%XDG_CONFIG_HOME%/StardewValley/Saves", files: ["*/*"] } : "%XDG_CONFIG_HOME%/StardewValley/Saves",
      fallbackPath: fallback, verified: "Synthetic fixture",
    } } },
  });
  delete process.env.XDG_CONFIG_HOME;
  const defaultDir = path.join(home, ".config", "StardewValley", "Saves");
  assert.equal(resolve(undefined), defaultDir);
  assert.equal(fs.existsSync(defaultDir), false);
  process.env.XDG_CONFIG_HOME = "";
  assert.equal(resolve(undefined), defaultDir);
  const custom = path.join(home, "custom-config");
  process.env.XDG_CONFIG_HOME = custom;
  fs.mkdirSync(defaultDir, { recursive: true });
  assert.equal(resolve(undefined), path.join(custom, "StardewValley", "Saves"));
  assert.equal(fs.existsSync(custom), false);
  assert.equal(resolve(""), defaultDir, "explicit empty context overrides the environment with the default");
  const injected = path.join(home, "injected-config");
  assert.equal(resolve(injected), path.join(injected, "StardewValley", "Saves"));
  fs.mkdirSync(path.join(injected, "StardewValley", "Saves"), { recursive: true });
  assert.equal(resolve(injected), path.join(injected, "StardewValley", "Saves"));
  for (const invalid of ["relative", ".", "../elsewhere", "C:relative", " ", 123, {}, custom + "\0bad"]) {
    assert.equal(resolve(invalid), null);
    assert.equal(resolve(invalid, false), null, "string paths must not escape through fallbackPath");
  }
  process.env.XDG_CONFIG_HOME = "relative-env";
  assert.equal(resolve(undefined), null);
});

test("prepared Stardew Linux draft restores farms using the XDG config root only", async t => {
  const wave = require("../../platform/scripts/catalog-waves/reliability-saves-wave-B-xdg-config.deferred.json");
  const op = wave.operations.find(op => op.key === "stardew-valley");
  const fixes = op.set["launcherInstall.fixes"];
  assert.deepEqual(fixes.saves.win32, op.expected["launcherInstall.fixes"].saves.win32);
  assert.match(fixes.saves.linux.verified, /not.*validated|not.*tested/i);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "pb-stardew-xdg-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const ctx = { home, xdgConfigHome: path.join(home, "custom"), platform: "linux", fixes };
  const dir = locations.saveDirFor("stardew-valley", ctx);
  assert.equal(dir, path.join(home, "custom", "StardewValley", "Saves"));
  fs.mkdirSync(path.join(dir, "Farm_123"), { recursive: true });
  const files = ["Farm_123", "SaveGameInfo", "Farm_123_old", "SaveGameInfo_old"];
  for (const file of files) fs.writeFileSync(path.join(dir, "Farm_123", file), "old farm");
  const settings = path.join(path.dirname(dir), "startup_preferences");
  fs.writeFileSync(settings, "private settings");
  const saves = createSaveData({ snapshotRoot: path.join(home, "snapshots") });
  const policy = locations.policyFor("stardew-valley", ctx);
  const snap = await saves.snapshot("stardew-valley", "fixture", dir, { filter: policy.filter });
  assert.equal(snap.files, 4);
  fs.writeFileSync(path.join(dir, "Farm_123", "Farm_123"), "new farm");
  const restored = await saves.restore("stardew-valley", "fixture", dir, snap.id, { filter: policy.filter });
  assert.ok(restored.safetySnapshot);
  for (const file of files) assert.equal(fs.readFileSync(path.join(dir, "Farm_123", file), "utf8"), "old farm");
  assert.equal(fs.readFileSync(settings, "utf8"), "private settings");
  assert.equal(locations.saveDirFor("stardew-valley", { ...ctx, fixes: {} }), null);
  const { mergeFixes } = require("./launchFixes/catalogFixes");
  assert.equal(locations.saveDirFor("stardew-valley", { ...ctx, fixes: mergeFixes(fixes, { saves: false }) }), null);
});
