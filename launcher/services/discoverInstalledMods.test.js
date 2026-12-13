const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { discoverInstalledMods } = require("./discoverInstalledMods");
test("lists installed packages under the right game and drops removed or empty items", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-mods-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  async function write(file, value) {
    const name = path.join(root, file);
    await fs.mkdir(path.dirname(name), { recursive: true });
    await fs.writeFile(name, value);
  }
  await write("game/Mods/Group/Farm/manifest.json", JSON.stringify({Name:"Farm", UniqueID:"test.farm"}));
  await write("game/Mods/Owned/manifest.json", JSON.stringify({Name:"Owned", UniqueID:"other.owned"}));
  await write("game/Mods/Broken/manifest.json", "{");
  await write("steamapps/workshop/content/123/456/mod.dat", "asset");
  await fs.mkdir(path.join(root, "steamapps/workshop/content/123/789"));
  await write("wow/_retail_/Interface/AddOns/Foo/Foo.toc", "## Title: Foo");
  const games = [{slug:"farm", title:"Stardew Valley", dir:path.join(root,"game"),steamId:"123"},
    {slug:"wow",title:"World of Warcraft",dir:path.join(root,"wow")}];
  const discover = () => discoverInstalledMods(games, [root, root], [{dir:path.join(root,"game/Mods/Owned")}]);
  const rows = await discover();
  assert.deepEqual(rows.map(r => r.title).sort(), ["Farm","Foo","Workshop item 456"]);
  assert.equal(rows.find(r => r.title === "Foo").baseGameSlug, "wow");
  await fs.unlink(path.join(root,"steamapps/workshop/content/123/456/mod.dat"));
  assert.equal((await discover()).length, 2);
});
