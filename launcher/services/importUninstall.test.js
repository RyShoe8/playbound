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
  assert.equal(canUninstallImport({ slug: "custom-epic-x", custom: true, store: "epic", dir: "C:\\E" }, noFiles), false);
  assert.equal(canUninstallImport({ slug: "custom-mine", custom: true, dir: "C:\\M" }, withUninstaller), true);
  assert.equal(canUninstallImport({ slug: "doom", dir: "C:\\D" }, withUninstaller), false);
});
