"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { discoverSteamGames } = require("./discoverSteamGames");

test("discovers installed titles once, omits absent folders, incomplete installs and runtimes", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-scan-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const apps = path.join(root, "steamapps");
  await fs.mkdir(path.join(apps, "common", "Example"), { recursive: true });
  for (const [id, name, dir, flags] of [
    [10, "Example", "Example", 4], [11, "Missing", "missing", 4],
    [12, "Pending", "Example", 2], [13, "Steam Linux Runtime", "Example", 4],
    [14, "Invalid", "..", 4]
  ]) {
    await fs.writeFile(path.join(apps, "appmanifest_" + id + ".acf"), [
      ['appid', id], ['name', name], ['installdir', dir], ['StateFlags', flags]
    ].map(([key, val]) => '"'+key+'" "'+val+'"').join('\n'));
  }
  assert.deepEqual((await discoverSteamGames([root,root])).map(g => g.slug), ["custom-steam-10"]);
});
