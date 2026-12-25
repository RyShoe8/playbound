const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const os = require("node:os");
const fs = require("node:fs");
const { saveDirFor, policyFor } = require("./saveLocations");
const { createSaveData } = require("./SaveData");
const definitions = require("../../platform/src/lib/data/reviewedSaves.json");

const skyrim = definitions["the-elder-scrolls-v-skyrim-special-edition"];
const { xonotic, "cube-2-sauerbraten": cube, ...ordinary } = definitions;
for (const platform of ["win32", "linux"]) {
  test("Cube 2 saves only scores and merges with local preferences on " + platform, async t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-scores-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const filter = { directory: cube[platform], files: cube.files };
    const ctx = { platform, home: root, documents: root, fixes: { saves: { [platform]: { path: filter, verified: "Fixture" } } } };
    const slug = "cube-2-sauerbraten";
    const dir = saveDirFor(slug, ctx);
    assert.ok(dir && dir.startsWith(root));
    assert.equal(saveDirFor(slug, { ...ctx, launchArgs: ["-qoverride"] }), null);
    assert.equal(saveDirFor("other", ctx), null);
    fs.mkdirSync(dir, {recursive:true});
    const file = path.join(dir, "config.cfg");
    fs.writeFileSync(file, 'name "private"\nbestscore_foo = [20]\n');
    const saves = createSaveData({ snapshotRoot: path.join(root, "history") });
    const options = policyFor(slug, ctx);
    const snap = await saves.snapshot(slug, "official", dir, options);
    assert.equal(snap.files, 1);
    fs.writeFileSync(file, 'name "local"\nbestscore_foo = [30]\n');
    await saves.restore(slug, "official", dir, snap.id, options);
    assert.equal(fs.readFileSync(file, "utf8"), 'name "local"\nbestscore_foo = [20]\n');
  });
}
for (const platform of ["win32", "linux", "darwin"]) {
  test("Xonotic campaign progress only on " + platform, async t => {
    const { copyFiltered, restoreFiltered } = require("./filteredSaves");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-campaign-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const filter = { directory: xonotic[platform], files: xonotic.files };
    const ctx = { platform, home: root, savedGames: root,
      fixes: { saves: { [platform]: { path: filter, verified: "Fixture" } } } };
    const dir = saveDirFor("xonotic", ctx);
    assert.equal(dir, path.join(root, filter.directory.path.split("/").slice(1).join("/")));
    assert.equal(saveDirFor("xonotic", { ...ctx, launchArgs: ["-userdir", root] }), null);
    assert.equal(saveDirFor("other", ctx), null);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, "campaign.cfg"), backup = path.join(root, "snapshot");
    const valid = "set g_campaignxonotic25_index 17\nset g_campaignxonotic25_won 1\n";
    fs.writeFileSync(file, valid);
    fs.writeFileSync(path.join(dir, "config.cfg"), "private");
    const saves = createSaveData({ snapshotRoot: path.join(root, "history") });
    const options = policyFor("xonotic", ctx);
    const snap = await saves.snapshot("xonotic", "official", dir, options);
    assert.equal(snap.files, 1);
    fs.writeFileSync(file, "set g_campaignxonotic25_index 3\n");
    await saves.restore("xonotic", "official", dir, snap.id, options);
    assert.equal(fs.readFileSync(file, "utf8"), valid);
    await copyFiltered(dir, backup, filter);
    assert.deepEqual(fs.readdirSync(backup), ["campaign.cfg"]);
    fs.writeFileSync(file, "set g_campaignxonotic25_index 2\n");
    await restoreFiltered(backup, dir, filter);
    assert.equal(fs.readFileSync(file, "utf8"), valid);
    const snapshot = path.join(backup, "campaign.cfg");
    for (const extra of ["exec other.cfg", "set g_campaignx_index 1; quit", "set g_campaignxonotic25_won 1"]) {
      fs.writeFileSync(snapshot, valid + extra);
      await assert.rejects(restoreFiltered(backup, dir, filter), /Unexpected Xonotic/);
      assert.equal(fs.readFileSync(file, "utf8"), valid);
    }
    fs.writeFileSync(snapshot, valid);
    fs.writeFileSync(file, "exec local.cfg");
    await assert.rejects(restoreFiltered(backup, dir, filter), /Unexpected Xonotic/);
    assert.equal(fs.readFileSync(file, "utf8"), "exec local.cfg");
  });
}
test("UT99 only restores tournament progress to an existing classic installation", async t => {
  const slug = "unreal-tournament";
  const { win32: directory, files, notice } = definitions[slug];
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-ut99-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const system = path.join(root, "System");
  const ctx = { platform: "win32", installDir: root, exeDir: system, fixes: { saves: { win32: {
    path: { directory, files, notice }, verified: "Fixture" } } } };
  fs.mkdirSync(system);
  const file = path.join(system, "User.ini");
  fs.writeFileSync(file, "[Botpack.Ladder]\r\nHasBeatenGame=True\r\n[Engine.Input]\r\nQ=Old\r\n");
  assert.equal(saveDirFor(slug, ctx), null);
  fs.writeFileSync(path.join(system, "UnrealTournament.exe"), "fixture");
  assert.equal(saveDirFor(slug, ctx), system);
  const saves = createSaveData({ snapshotRoot: path.join(root, "history") });
  const policy = policyFor(slug, ctx);
  const snap = await saves.snapshot(slug, "official", system, policy);
  fs.writeFileSync(file, "[Botpack.Ladder]\r\nHasBeatenGame=False\r\n[Engine.Input]\r\nQ=New\r\n");
  await saves.restore(slug, "official", system, snap.id, policy);
  assert.equal(fs.readFileSync(file, "utf8"), "[Botpack.Ladder]\r\nHasBeatenGame=True\r\n[Engine.Input]\r\nQ=New\r\n");
});
delete ordinary["unreal-tournament"];
for (const slug of ["beyond-all-reason", "zero-k"]) {
  test(slug + " keeps paired saves together and refuses executable metadata", async t => {
    const { win32: directory, files, notice } = definitions[slug];
    const bar = slug === "beyond-all-reason";
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-spring-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const ctx = { platform: "win32", exeDir: root, fixes: { saves: { win32: {
      path: { directory, files, notice }, verified: "Fixture" } } } };
    const dir = path.join(root, bar ? "data" : "", "Saves");
    fs.mkdirSync(dir, { recursive: true });
    assert.equal(saveDirFor(slug, ctx), null);
    fs.writeFileSync(path.join(root, bar ? "Beyond-All-Reason.exe" : "Zero-K.exe"), "fixture");
    assert.equal(saveDirFor(slug, ctx), dir);
    assert.equal(saveDirFor(slug, { ...ctx, launchArgs: ["--write-dir=custom"] }), null);
    assert.equal(saveDirFor(bar ? "zero-k" : "beyond-all-reason", ctx), null);
    const meta = path.join(dir, "autosave.lua"), world = path.join(dir, "autosave.ssf");
    const data = 'return {description="Test",gameName="' + directory.game + '",gameVersion="1",engineVersion="1",gameframe=100,totalGameframe=100,map="Test",playerName="Test",date={year=2026,month=12,day=16,hour=6,min=0,sec=0,wday=4,yday=350}}';
    const saves = createSaveData({ snapshotRoot: path.join(root, "history") });
    const policy = policyFor(slug, ctx);
    const save = () => saves.snapshot(slug, "official", dir, policy);
    fs.writeFileSync(meta, data);
    await assert.rejects(save(), /Orphan/);
    fs.writeFileSync(world, "saved");
    fs.writeFileSync(meta, data + "; unexpected()");
    await assert.rejects(save(), /metadata/);
    fs.writeFileSync(meta, data);
    const snap = await save();
    assert.equal(snap.files, 2);
    fs.writeFileSync(world, "new");
    await saves.restore(slug, "official", dir, snap.id, policy);
    assert.equal(fs.readFileSync(world, "utf8"), "saved");
  });
}
delete ordinary["zero-k"];

delete ordinary["beyond-all-reason"];
const cases = { ...ordinary, "skyrim-gog": { ...skyrim, win32: "%DOCUMENTS%/My Games/Skyrim Special Edition GOG/Saves" } };
const examples = {
  "ardenfall": [["Field.sav"],"Player.log"],
  "dune-2000": [["S0.sav"],"DUNE2000.EXE"],
  "offroad-recomp": [["states/slot1.state","versions/nes/states/slot4.state"],"games/offroad.zip"],
  "might-and-magic-7-for-blood-and-honor": [["save000.mm7", "autosave.mm7"], "mm7.ini"],
  "metal-slug-2": [["UserDefault.xml"], "account.xml"],
  "super-woden-rally-edge": [["profile.dat"], "subfolder/unrelated.txt"],
  "caravan-sandwitch": [["Slot1.sav"],"CrashContext.xml"],
  "old-school-rally": [["player.bin"],"Player.log"],
  "arcane-merchant": [["Slot_1"],"Player.log"],
  "parking-garage-rally-circuit": [["game_context.cfg","records.cfg","career.dat"],"settings.cfg"],
  "easy-red-2": [["progress.er2","saves/test.er2"],"Player.log"],
  "star-wars-battlefront-ii-classic-2005": [["Pilot.profile"],"BattlefrontII.exe"],
  airtime: [["PROFILE.INI"], "CONFIG.INI"],
  "metal-slug-x": [
    [
      "UserDefault.xml"
    ],
    "account.xml"
  ],
  "sandustry": [
    [
      "My factory.save",
      "autosave.save.backup"
    ],
    "meta.json"
  ],
  "dink-smallwood-hd": [["save1.dat","save2.dat","save3.dat","save4.dat","save5.dat","save6.dat","save7.dat","save8.dat","save9.dat","save10.dat","quicksave.dat","autosave.dat","autosavedb.dat","continue_state.dat"],"save.dat"],
  "nam": [["GAME0.SAV","GAME9.SAV"],"NAM.CFG"],
  "arma-3": [["Player.vars.Arma3Profile","Saved/a3/Missions_F_Oldman/Campaign/Missions/Oldman.Tanoa/continue.Arma3Save"],"Player.Arma3Profile"],
  "sensible-world-of-soccer": [["ARSENAL.CAR"],"ENGLISH.CFG"],
  "megaglest": [["megaglest-saved_20261216_110210.xml"],"megaglest-saved_20261216_110210.jpg"],
  "descent": [["PILOT.PLR","PILOT.SG0","PILOT.SG1","PILOT.SG2","PILOT.SG3","PILOT.SG4","PILOT.SG5","PILOT.SG6","PILOT.SG7","PILOT.SG8","PILOT.SG9"],"DESCENT.CFG"],
  "populous-the-beginning": [["SAVGAM00.HDR","slot.L00","slot.L78"],"options.ini"],
  "metal-slug-3": [["UserDefault.xml"],"other.xml"],
  "x-com-ufo-defense": [["GAME_1/SAVEINFO.DAT","GAME_2/SAVEINFO.DAT","GAME_3/SAVEINFO.DAT","GAME_4/SAVEINFO.DAT","GAME_5/SAVEINFO.DAT","GAME_6/SAVEINFO.DAT","GAME_7/SAVEINFO.DAT","GAME_8/SAVEINFO.DAT","GAME_9/SAVEINFO.DAT","GAME_10/SAVEINFO.DAT","GAME_10/UNITREF.DAT","GAME_1/LIGLOB.DAT"],"MISSDAT/SAVEINFO.DAT"],
  "earth-2140-trilogy": [["slot.001","slot2"],"../game.ini"],
  "fistful-of-frags": [["fixture.sav","completed.dat"],"nested/ignore.cfg"],
  "crimzon-clover-world-ignition": [["bkeep0000.dat","arcadescore0000.dat","novicescore0002.dat"],"keyboardSetting.dat"],
  "the-king-of-fighters-98-ultimate-match-final-edition": [["~options.bin"],"other.bin"],
  "the-king-of-fighters-2002-unlimited-match": [["~settings.bin"],"other.bin"],
  "s-t-a-l-k-e-r-shadow-of-chernobyl": [
    [
      "quicksave.sav",
      "quicksave.dds",
      "Second slot.sav"
    ],
    "user.ltx"
  ],
  "s-t-a-l-k-e-r-clear-sky": [
    [
      "quicksave.sav",
      "quicksave.dds",
      "Second slot.sav"
    ],
    "user.ltx"
  ],
  "s-t-a-l-k-e-r-call-of-pripyat": [
    [
      "quicksave.sav",
      "quicksave.dds",
      "Second slot.sav"
    ],
    "user.ltx"
  ],
  "skyrim-gog": [["Save1.ess","Save1.skse"],"steam_api.ini"],
  "the-elder-scrolls-v-skyrim-special-edition": [["Save1.ess","Save1.skse","Autosave1.ess"],"Skyrim.ini"],
  theotown: [["default/region.json","default/0_2.city","My second town/7_4.city"],"default/plugin.lua"],
  "poppy-playtime": [["Chap1Checkpoint.sav"],"Options.sav"],
  "ultimate-chicken-horse": [["saveData.uch"],"other.uch"],
  "lincity-ng": [["quicksave.scn.gz","9_currentGameNG.scn.gz","1_Y00011_Tech003_Cash+452K_P01234.gz"],"config.xml"],
  "chris-sawyers-locomotion": [["Single Player Saved Games/Rail.SV5","Two Player Saved Games/Friends.SV5"],"Data/GAME.CFG"],
  "lovers-in-a-dangerous-spacetime": [["save.dat"],"settings.dat"],
  "valheim": [["worlds_local/Test.db","worlds_local/Test.fwl","worlds_local/Test/Test_main.db2","worlds_local/Test/1.chunk","characters_local/Viking.fch"],"characters_cloud/Other.fch"],
  "all-walls-must-fall": [["run.sav"],"config.ini"],
  "the-forgotten-city": [["Profile.sav","slot1.sav"],"settings.ini"],
  "terror-of-hemasaurus": [["data.sav"],"other.sav"],
  "moonring": [["player.sav","game.sav","map/level.dat"],"../moonring_options.sav"],
  "flatout-2": [["player001.sav"],"options.cfg"],
  "jazz-jackrabbit-2-collection": [["SAVEGAME.000","SAVEGAME.001"],"JAZZ2.CFG"],
  "star-wars-jedi-knight-jedi-academy": [["quick.sav"],"jaconfig.cfg"],
  "swat-4-gold-edition": [["Content/System/Campaign.ini","ContentExpansion/System/Campaign.ini"],"Content/System/Swat4.ini"],
  "supreme-commander-gold-edition": [["mission.scsave"],"../Game.prefs"],
  "ark-survival-ascended": [["TheIsland_WP/TheIsland_WP.ark","TheIsland_WP/LocalPlayer.arkprofile","TheIsland_WP/123.arktribe"],"GameUserSettings.ini"],
};

for (const [slug, { files, notice, source: _source, ...dirs }] of Object.entries(cases)) {
  for (const [platform, directory] of Object.entries(dirs)) {
    test(slug + " filtered restore on " + platform, async t => {
      const [take, exclude] = examples[slug];
      const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-save-"));
      t.after(() => fs.rmSync(root, { recursive: true, force: true }));
      const base = path.join(root, "user");
      const rule = { path: { directory, files, notice }, verified: "Fixture only" };
      const ctx = {
        platform, fixes: { saves: { [platform]: rule } },
        home: base, appData: base, localAppData: base, documents: base,
        installDir: base, exeDir: base, xdgDataHome: "", xdgConfigHome: "",
      };
      if (directory.marker) {
        const marker = path.join(base, directory.marker);
        ctx.exeDir = path.dirname(marker);
        fs.mkdirSync(ctx.exeDir, { recursive: true });
        assert.equal(saveDirFor(slug, ctx), null);
        fs.writeFileSync(marker, "fixture");
      }
      const dir = saveDirFor(slug, ctx);
      const relative = directory.marker ? directory.child : directory
        .replace("%XDG_DATA_HOME%", ".local/share").replace("%XDG_CONFIG_HOME%", ".config")
        .replace(/^%[A-Z]+%\//, "");
      assert.equal(dir, path.join(base, relative));
      if (platform !== "win32") assert.equal(saveDirFor(slug, { ...ctx, executable: "game.exe" }), null);
      const { filter } = policyFor(slug, ctx);
      assert.ok(filter);
      const write = value => {
        for (const name of [...take, exclude]) {
          const file = path.join(dir, name);
          assert.ok(file.startsWith(base + path.sep));
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, value);
        }
      };
      write("old");
      const saves = createSaveData({ snapshotRoot: path.join(root, "snapshot") });
      const snap = await saves.snapshot(slug, "official", dir, { filter });
      assert.equal(snap.files, take.length);
      write("new");
      await saves.restore(slug, "official", dir, snap.id, { filter });
      for (const name of [...take, exclude]) {
        assert.equal(fs.readFileSync(path.join(dir, name), "utf8"), name === exclude ? "new" : "old");
      }
    });
  }
}
