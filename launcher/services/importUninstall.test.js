"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { canUninstallImport, parseUninstallString, planImportUninstall } = require("./importUninstall");

const noFiles = { readdir: () => [] };
const withUninstaller = { readdir: () => ["game.exe", "unins000.exe", "unins000.dat"] };

test("Steam imports hand off to Steam's uninstall prompt", () => {
  const plan = planImportUninstall({ slug: "custom-steam-220", custom: true, store: "steam", storeId: "220", dir: "D:\\Steam\\steamapps\\common\\Half-Life 2" }, [], noFiles);
  assert.deepEqual(plan, { kind: "steam", url: "steam://uninstall/220" });
  assert.equal(planImportUninstall({ slug: "custom-steam-440", custom: true }, [], noFiles).url, "steam://uninstall/440");
});

test("a game's own uninstaller in its folder is preferred over the registry", () => {
  const plan = planImportUninstall({ slug: "custom-gog-1", custom: true, store: "gog", dir: "C:\\GOG Games\\Game" },
    [{ InstallLocation: "C:\\GOG Games\\Game", UninstallString: "\"C:\\GOG Games\\Game\\other.exe\"" }], withUninstaller);
  assert.deepEqual(plan, { kind: "run", file: "C:\\GOG Games\\Game\\unins000.exe", args: [] });
});

test("registry uninstallers are used only when they live in the game folder or are MSI", () => {
  const dir = "C:\\Games\\Thing";
  const rows = (UninstallString) => [{ InstallLocation: "c:\\games\\thing\\", UninstallString }];
  assert.deepEqual(planImportUninstall({ custom: true, dir }, rows("\"C:\\Games\\Thing\\Uninst\\remove.exe\" /S"), noFiles),
    { kind: "run", file: "C:\\Games\\Thing\\Uninst\\remove.exe", args: ["/S"] });
  assert.deepEqual(planImportUninstall({ custom: true, dir }, rows("MsiExec.exe /I{12345678-1234-1234-1234-123456789ABC}"), noFiles),
    { kind: "run", file: "msiexec.exe", args: ["/x", "{12345678-1234-1234-1234-123456789ABC}"] });
  assert.equal(planImportUninstall({ custom: true, dir }, rows("C:\\Windows\\evil.exe --wipe"), noFiles), null);
  assert.equal(planImportUninstall({ custom: true, dir }, rows("cmd /c del C:\\"), noFiles), null);
  assert.equal(planImportUninstall({ custom: true, dir: "C:\\Other" }, rows("\"C:\\Games\\Thing\\unins000.exe\""), noFiles), null);
});

test("parseUninstallString keeps quoted arguments together", () => {
  assert.deepEqual(parseUninstallString("C:\\G\\setup.exe /uninstall \"two words\"", "C:\\G"),
    { file: "C:\\G\\setup.exe", args: ["/uninstall", "two words"] });
});

test("the library offers Uninstall only for imports something can remove", () => {
  assert.equal(canUninstallImport({ slug: "custom-steam-10", custom: true }, noFiles), true);
  assert.equal(canUninstallImport({ slug: "custom-gog-5", custom: true, store: "gog", dir: "C:\\G" }, noFiles), true);
  assert.equal(canUninstallImport({ slug: "custom-epic-x", custom: true, store: "epic", dir: "C:\\E" }, noFiles), true);
  assert.equal(canUninstallImport({ slug: "custom-mine", custom: true, dir: "C:\\M" }, withUninstaller), true);
  assert.equal(canUninstallImport({ slug: "doom", dir: "C:\\D" }, withUninstaller), false);
});

const {validGameTarget, externalRemoval, storeHandoff} = require("./importUninstall");
test("a shared launcher cannot be mistaken for Genshin or uninstalled under another title", () => {
  const exe = "D:\\Games\\Homecoming\\bin\\win32\\launcher.exe";
  assert.equal(validGameTarget("genshin-impact", exe), false);
  assert.equal(validGameTarget("genshin-impact", "D:\\Genshin Impact Game\\GenshinImpact.exe"), true);
  assert.equal(planImportUninstall({slug:"genshin-impact",exe:"C:\\HoYoPlay\\launcher.exe"}, [], withUninstaller),null);
  assert.throws(() => externalRemoval({one:{exe}, two:{editions:{official:{exe:exe.toLowerCase()}}}}, "one"), /another game/);
});
test("catalog imports keep their store identity and use fixed fallback destinations", () => {
  const state = {one:{store:"epic",editions:{official:{exe:"D:\\Games\\One\\game.exe"}}}};
  const item = externalRemoval(state,"one","official");
  assert.equal(storeHandoff(item).name,"Epic Games Launcher");
  for(const store of ["ea","ubisoft","gog","xbox","battle.net","other"]) {
    assert.equal(storeHandoff({store}).url,"ms-settings:appsfeatures");
    assert.equal(planImportUninstall({...item,store},[],withUninstaller).kind,"run");
  }
});

test("only a matching Flatpak desktop registration selects its own install scope", () => {
  const {unixPlan} = require("./importUninstall");
  const record = { custom:true, slug:"custom-flatpak-org_test_game", flatpakId:"org.test.Game",
    exe:"/var/lib/flatpak/exports/share/applications/org.test.Game.desktop" };
  assert.ok(unixPlan(record,"linux").args.includes("--system"));
  assert.equal(unixPlan({...record, flatpakId:"org.test.Other"},"linux"),null);
  assert.equal(unixPlan(record,"darwin"),null);
});

test("broad scans exclude shared runtime names and repair only false automatic matches", () => {
  const {ambiguousName,repairDetections} = require("./importUninstall");
  for(const exe of ["Launcher.exe","GAME.exe","solarus-run.exe"]) assert.ok(ambiguousName(exe));
  assert.equal(ambiguousName("Warframe.x64.exe"),false);
  const exe="D:\\Games\\Homecoming\\bin\\win32\\launcher.exe";
  const detected={version:"detected",exe,editions:{official:{exe}}};
  const state={"city-of-heroes-homecoming":detected, "warframe":detected,"genshin-impact":detected,
    "wings-of-dawn":detected, "star-wars-the-old-republic":detected, located:{...detected,version:"located"},
    multi:{...detected,editions:{official:{exe}, custom:{exe:"other"}}}};
  assert.deepEqual(Object.keys(repairDetections(state)),["city-of-heroes-homecoming","located","multi"]);
  assert.ok(validGameTarget("warframe","D:\\Warframe\\Tools\\Launcher.exe"));
});
