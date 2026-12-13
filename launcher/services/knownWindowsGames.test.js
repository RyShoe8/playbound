const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { discoverKnownWindowsGames } = require("./knownWindowsGames");

test("recognizes exact client paths and distinguishes WoW editions without crawling unrelated folders", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-known-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const name of ["World of Warcraft/_retail_/Wow.exe", "World of Warcraft/_classic_/WowClassic.exe",
    "Other/Gw2-64.exe", "War Thunder/launcher.exe", "Terraria/uninstall.exe", "Deep/Guild Wars 2/Gw2-64.exe"]) {
    const target = path.join(root, name);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, "");
  }
  const rows = await discoverKnownWindowsGames([root, root], [path.join(root, "Deep", "Guild Wars 2")]);
  assert.deepEqual(rows.map(row => row.title).sort(), ["Guild Wars 2", "World of Warcraft", "World of Warcraft Classic"]);
  assert.ok(rows.every(row => row.review && row.custom));
});
