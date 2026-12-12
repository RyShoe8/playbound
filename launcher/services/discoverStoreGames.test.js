const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { discoverEpicGames, discoverGogGames } = require("./discoverStoreGames");
const { scanGameFolder } = require("./scanGameFolder");

test("Epic, GOG and folder scans distinguish installed copies, secondary tools and uncertain executables", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),"pb-stores-"));
  t.after(() => fs.rm(root,{recursive:true,force:true}));
  const game = path.join(root,"Racer");
  await fs.mkdir(game);
  const exe = path.join(game,"Racer.exe");
  await fs.writeFile(exe,"fixture");
  await fs.writeFile(path.join(game,"unins000.exe"),"fixture");
  const epic = {DisplayName:"Racer",CatalogItemId:"abc",AppCategories:["games"],InstallLocation:game,LaunchExecutable:"Racer.exe"};
  for (const [file, item] of Object.entries({installed:epic,invalid:{...epic,LaunchExecutable:"../other.exe"},pending:{...epic,bIsIncompleteInstall:true}}))
    await fs.writeFile(path.join(root,file+".item"),JSON.stringify(item));
  assert.deepEqual((await discoverEpicGames(root)).map(g=>g.slug),["custom-epic-abc"]);
  const gog = {gameId:"42",rootGameId:"42",name:"Racer",playTasks:[{isPrimary:true,type:"FileTask",path:"Racer.exe"}]};
  await fs.writeFile(path.join(game,"goggame-42.info"),JSON.stringify(gog));
  assert.equal((await discoverGogGames([root]))[0].slug,"custom-gog-42");
  const scan = await scanGameFolder(root,"win32");
  assert.equal(scan.games.length,1);
  assert.equal(scan.games[0].exe,exe);
  assert.equal(scan.games[0].review,true);
});
