"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { identicalInstall } = require("./identicalInstall");
const { scanGameFolder } = require("./scanGameFolder");

test("compare full builds and exclude launcher work folders from library scans", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),"pb-game-copies-"));
  t.after(() => fs.rm(root,{recursive:true,force:true}));
  const a = path.join(root,"Game"), b = a+".playbound-rollback";
  for (const dir of [a,b,a+".playbound-staging",a+".playbound-prev",a+".playbound-broken"]) {
    await fs.mkdir(path.join(dir,"bin"),{recursive:true});
    await fs.writeFile(path.join(dir,"bin","Game.exe"),"123");
  }
  assert.equal(await identicalInstall(a,b),true);
  assert.deepEqual((await scanGameFolder(root,"win32")).games.map(g=>g.exe),[path.join(a,"bin","Game.exe")]);
  assert.equal((await scanGameFolder(b,"win32")).games.length,0);
  await fs.writeFile(path.join(b,"bin","Game.exe"),"321");
  assert.equal(await identicalInstall(a,b),false);
  await fs.writeFile(path.join(b,"bin","Game.exe"),"123");
  await fs.writeFile(path.join(b,"progress.sav"),"keep");
  assert.equal(await identicalInstall(a,b),false);
  assert.equal(await identicalInstall(a,path.join(root,"missing")),false);
});
