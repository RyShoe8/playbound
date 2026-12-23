import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { rebornBackend, rebornOccupancy, rebornRecipe } from "./battlefield1943.js";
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
  const master = path.join(root,"battlefield-1943-reborn");
  fs.mkdirSync(master);
  const defaults = path.join(master,"server.default.json");
  assert.throws(() => rebornBackend(master), /registry/);
  for (const backend of [null, "127.0.0.1", "0.0.0.0", "bad:18250"]) {
    fs.writeFileSync(defaults,JSON.stringify({backend}));
    assert.throws(() => rebornBackend(master), /registry/);
  }
  fs.writeFileSync(defaults,JSON.stringify({backend:"192.0.2.9"}));
  assert.equal(rebornBackend(master),"192.0.2.9");
  if (process.platform === "win32") return; // the agent symlinks a Linux master
  fs.mkdirSync(path.join(root,"battlefield-1943-reborn/game"), {recursive:true});
  await recipe.prepareSpawn(18300,ctx);
  const room = {cwd:recipe.cwd(18300,ctx),port:18300,processStartedAt:Date.now()};
  const cfg = JSON.parse(fs.readFileSync(path.join(room.cwd,"server.json")));
  assert.equal(cfg.backend,"192.0.2.9");
  assert.equal(cfg.servers[0].listed,false);
  const listed = {...ctx,managed:true,partyId:"community",settings:{backend:"127.0.0.1",maxPlayers:12,botFill:6}};
  await recipe.prepareSpawn(18301,listed);
  const live = JSON.parse(fs.readFileSync(path.join(recipe.cwd(18301,listed),"server.json")));
  assert.equal(live.backend,"192.0.2.9");
  assert.equal(live.servers[0].listed,true);
  assert.equal(live.servers[0].bots,6);
  for(const size of [24,32,64]){
    await recipe.prepareSpawn(18301,{...listed,settings:{maxPlayers:size,botFill:size/2}});
    const server = JSON.parse(fs.readFileSync(path.join(recipe.cwd(18301,listed),"server.json"))).servers[0];
    assert.equal(server.max_players,size);
    assert.equal(server.bots,size/2);
  }
  assert.equal(cfg.servers[0].bots,0);
  for (const [botFill,expected] of [[99,11],[-1,0],[0,0],["6",0]]) {
    await recipe.prepareSpawn(18301,{...listed,settings:{maxPlayers:12,botFill}});
    assert.equal(JSON.parse(fs.readFileSync(path.join(recipe.cwd(18301,listed),"server.json"))).servers[0].bots,expected);
  }
  fs.unlinkSync(defaults);
  const testRoom = {...listed,partyId:"isolated",testSpawn:true};
  await recipe.prepareSpawn(18302,testRoom);
  const lan = JSON.parse(fs.readFileSync(path.join(recipe.cwd(18302,testRoom),"server.json")));
  assert.equal(lan.lan_only,true);
  assert.equal(lan.backend,undefined);
  assert.equal(lan.servers[0].listed,false);
  assert.equal(cfg.servers[0].max_players,4);
  assert.equal(cfg.servers[0].maps[0],"iwo");
  assert.equal(cfg.web_remote,false);
  assert.equal(cfg.upnp,false);
  assert.equal(gameEnvironment({},recipe.spawnEnv(18300,ctx)).BF_SERVER_DATA,room.cwd);
  assert.notEqual(recipe.spawnEnv(18300,ctx).BF_SERVER_LOOPBACK_BASE,recipe.spawnEnv(18301,ctx).BF_SERVER_LOOPBACK_BASE);
  const file = path.join(room.cwd,"logs/server1/status.json");
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,JSON.stringify({state:"registered", reachable_local:true,reachable:null,players:0,bots:2}));
  assert.deepEqual(rebornOccupancy(room), {players:0,bots:2,maxPlayers:4});
  for (const [local, reachable, expected] of [[false,true,true],[false,false,false],[false,null,false],[true,false,false]]) {
    fs.writeFileSync(file,JSON.stringify({state:"registered",reachable_local:local,reachable,players:1,bots:0}));
    assert.equal(!!rebornOccupancy(room),expected);
  }
  fs.writeFileSync(file,JSON.stringify({state:"registered",reachable_local:false,reachable:true,players:1,bots:0}));
  fs.utimesSync(file,1,1);
  assert.equal(rebornOccupancy(room),null);
});
