"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const {unixLibraryLocations, discoverUnixFolders} = require("./unixLibraryLocations");

test("custom store paths, mounted games, and stale records", async t => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "pb-unix-"));
  t.after(() => fs.rm(home, {recursive:true, force:true}));
  const volume = path.join(home, "Disk");
  const custom = path.join(home, "Custom", "Example");
  const bundle = path.join(custom, "Example.app");
  const external = path.join(volume, "Games", "Another.app");
  for (const app of [bundle, external, path.join(custom,"Uninstaller.app")]) {
    await fs.mkdir(path.join(app,"Contents"), {recursive:true});
    await fs.writeFile(path.join(app,"Contents","Info.plist"), "<plist/>");
  }
  const manifest = path.join(home, "installed.json");
  await fs.writeFile(manifest, JSON.stringify({installed:[{install_path:custom},{install_path:custom},{install_path:"relative"}]}));
  const result = await discoverUnixFolders(home, "darwin", {gameFolders:[], manifests:[manifest]}, [volume]);
  assert.deepEqual(result.map(game => game.exe).sort(), [bundle, external].sort());
  assert.ok(result.every(game => game.review));
});

test("Linux config respects XDG paths and includes packaged Steam locations", () => {
  const home = os.homedir();
  const config = path.join(home, "custom-config");
  const roots = unixLibraryLocations(home,"linux",{XDG_CONFIG_HOME:config});
  assert.ok(roots.manifests.includes(path.join(config,"legendary/installed.json")));
  assert.ok(roots.steam.includes(path.join(home,"snap/steam/common/.local/share/Steam")));
});

test("Linux loose game candidates require executable permission", {skip:process.platform === "win32"}, async t => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "pb-linux-"));
  t.after(() => fs.rm(home, {recursive:true, force:true}));
  for (const [name, mode] of [["Game.AppImage",0o755],["Data.AppImage",0o644]]) {
    await fs.writeFile(path.join(home,name),"fixture",{mode});
  }
  const games = await discoverUnixFolders(home,"linux",{gameFolders:[home], manifests:[]},[]);
  assert.deepEqual(games.map(game => game.title),["Game"]);
});
