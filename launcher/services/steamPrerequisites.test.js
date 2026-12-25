"use strict";

const assert = require("assert");
const path = require("path");
const { markSteamCopy, steamCopyAppId, steamAppState, steamRuntimeForLaunch, steamAppIdFromLibraryPath } = require("./steamPrerequisites");

function fakeIo(files, dirs = []) {
  return {
    readFileSync(file) {
      if (!(file in files)) throw new Error("ENOENT");
      return files[file];
    },
    existsSync(file) {
      return dirs.includes(file);
    },
  };
}

const root = "C:\\SteamLibrary";
const manifest = path.join(root, "steamapps", "appmanifest_218.acf");
const contentDir = path.join(root, "steamapps", "common", "Source SDK Base 2007");

{
  const io = fakeIo(
    {
      [manifest]: `"AppState"\n{\n  "appid" "218"\n  "StateFlags" "4"\n  "installdir" "Source SDK Base 2007"\n}`,
    },
    [contentDir]
  );
  assert.deepStrictEqual(steamAppState("218", [root], io), {
    installed: true,
    progress: 1,
    contentDir,
    manifest,
  });
}

{
  const io = fakeIo({
    [manifest]: `"AppState"\n{\n  "StateFlags" "1026"\n  "installdir" "Source SDK Base 2007"\n  "BytesDownloaded" "250"\n  "BytesToDownload" "1000"\n}`,
  });
  assert.deepStrictEqual(steamAppState("218", [root], io), {
    installed: false,
    progress: 0.25,
  });
}

assert.deepStrictEqual(steamAppState("not-an-id", [root], fakeIo({})), {
  installed: false,
  progress: null,
});

// HoloCure's standalone ZIP has a Steam listing in catalog metadata, but
// launching that copy must not start Steam or write steam_appid.txt beside it.
assert.deepStrictEqual(
  steamRuntimeForLaunch("direct-zip", "C:\\Users\\Player\\PlayBound\\Games\\holocure\\HoloCure.exe", "2420510"),
  { needsSteam: false, appId: null }
);
assert.deepStrictEqual(
  steamRuntimeForLaunch("direct-zip", "D:\\SteamLibrary\\steamapps\\common\\HoloCure\\HoloCure.exe", "2420510"),
  { needsSteam: true, appId: "2420510" }
);
assert.deepStrictEqual(steamRuntimeForLaunch("steam", "D:\\Games\\AlienSwarm.exe", "630"), {
  needsSteam: true,
  appId: "630",
});

{
  // HoloCure from Steam: the catalog row is the itch.io build with no app id.
  const steamapps = String.raw`D:\SteamLibrary\steamapps`;
  const io = {
    readdirSync(dir) {
      if (dir !== steamapps) throw new Error("ENOENT");
      return ["appmanifest_228980.acf", "appmanifest_2420510.acf", "libraryfolders.vdf"];
    },
    readFileSync(file) {
      if (file === path.join(steamapps, "appmanifest_228980.acf")) return '"AppState"\n{\n\t"appid"\t"228980"\n\t"installdir"\t"Steamworks Shared"\n}';
      if (file === path.join(steamapps, "appmanifest_2420510.acf")) return '"AppState"\n{\n\t"appid"\t"2420510"\n\t"installdir"\t"HoloCure"\n}';
      throw new Error("ENOENT");
    },
  };
  assert.strictEqual(steamAppIdFromLibraryPath(String.raw`D:\SteamLibrary\steamapps\common\HoloCure\HoloCure.exe`, io), "2420510");
  assert.strictEqual(steamAppIdFromLibraryPath(String.raw`D:\SteamLibrary\steamapps\common\holocure\HoloCure.exe`, io), "2420510");
  assert.strictEqual(steamAppIdFromLibraryPath(String.raw`D:\SteamLibrary\steamapps\common\Other\x.exe`, io), null);
  assert.strictEqual(steamAppIdFromLibraryPath(String.raw`C:\Users\p\PlayBound\Games\holocure\HoloCure.exe`, io), null);
}

console.log("steamPrerequisites tests passed");

for (const [id, dir] of [["999", "Game"], ["218", "../another"], ["218", ".."], ["218", "nested/sub"]]) {
  const io = fakeIo({ [manifest]: `"appid" "${id}" "StateFlags" "4" "installdir" "${dir}"` },
    [path.join(root, "steamapps", "common", dir)]);
  assert.strictEqual(steamAppState("218", [root], io).installed, false);
}

{
  // A modded copy of a Steam game must run as that game, not bounce back to Steam's own copy.
  const files = {};
  const steamapps = path.join("D:", "SteamLibrary", "steamapps");
  const io = {
    readdirSync: () => ["appmanifest_10500.acf"],
    readFileSync: (file) => {
      if (file.endsWith(".acf")) return '"AppState"\n{\n  "installdir" "Empire Total War"\n}';
      if (!(file in files)) throw new Error("ENOENT");
      return files[file];
    },
    writeFileSync: (file, text) => { files[file] = text; },
  };
  const source = path.join(steamapps, "common", "Empire Total War", "Empire.exe");
  const dir = path.join("D:", "Games", "empire", "mod");
  const copy = path.join(dir, "Empire.exe");
  const fixes = { requiresSteam: { win32: true } };
  assert.equal(markSteamCopy({}, source, copy, io, "win32"), null);
  assert.equal(markSteamCopy(fixes, path.join("D:", "GOG", "Empire.exe"), copy, io, "win32"), null);
  assert.deepStrictEqual(files, {});
  assert.equal(steamCopyAppId(fixes, dir, io, "win32"), null);
  assert.equal(markSteamCopy(fixes, source, copy, io, "win32"), "10500");
  assert.equal(steamCopyAppId(fixes, dir, io, "win32"), "10500");
  assert.equal(steamCopyAppId({}, dir, io, "win32"), null);
  assert.deepStrictEqual(
    steamRuntimeForLaunch("locate-then-zip", path.join(dir, "Mod", "Play.exe"), null, "10500"),
    { needsSteam: true, appId: "10500" }
  );
}
