import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { rebornOccupancy, rebornRecipe } from "./battlefield1943.js";
import { gameEnvironment } from "./gameEnvironment.js";

test("Reborn isolates rooms, preserves exact slot limits and rejects unsupported options", async t => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pb-reborn-")));
  t.after(() => fs.rmSync(root, {recursive:true,force:true}));
  const recipe = rebornRecipe(root,root);
  const ctx = {partyId:"party-A", editionSlug:"reborn", settings:{maxPlayers:4,map:"iwo"}};
  assert.equal(recipe.resolveBinary(recipe.binaries),null);
  for (const bad of [{partyId:"../bad"}, {editionSlug:"official"}, {settings:{maxPlayers:25}},
                     {settings:{password:"no"}}, {settings:{map:"unknown"}}]) {
    await assert.rejects(recipe.prepareSpawn(18300,{...ctx,...bad}));
  }
  assert.throws(() => recipe.cwd(18320,ctx));
  if (process.platform === "win32") return; // the agent symlinks a Linux master
  fs.mkdirSync(path.join(root,"battlefield-1943-reborn/game"), {recursive:true});
  await recipe.prepareSpawn(18300,ctx);
  const room = {cwd:recipe.cwd(18300,ctx),port:18300,processStartedAt:Date.now()};
  const cfg = JSON.parse(fs.readFileSync(path.join(room.cwd,"server.json")));
  assert.equal(cfg.servers[0].listed,false);
  assert.equal(cfg.servers[0].max_players,4);
  assert.equal(cfg.servers[0].maps[0],"iwo");
  assert.equal(cfg.web_remote,false);
  assert.equal(cfg.upnp,false);
  assert.equal(gameEnvironment({},recipe.spawnEnv(18300,ctx)).BF_SERVER_DATA,room.cwd);
  assert.notEqual(recipe.spawnEnv(18300,ctx).BF_SERVER_LOOPBACK_BASE,recipe.spawnEnv(18301,ctx).BF_SERVER_LOOPBACK_BASE);
  const file = path.join(room.cwd,"logs/server1/status.json");
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,JSON.stringify({state:"registered", reachable_local:true,players:0,bots:2}));
  assert.deepEqual(rebornOccupancy(room), {players:0,bots:2,maxPlayers:4});
  fs.utimesSync(file,1,1);
  assert.equal(rebornOccupancy(room),null);
});
