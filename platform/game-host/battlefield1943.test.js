import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import dgram from "node:dgram";
import { rebornAnswers, rebornOccupancy, rebornRecipe } from "./battlefield1943.js";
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
  await assert.rejects(recipe.prepareSpawn(18300,ctx), /online backend/);
  const defaults = path.join(root,"battlefield-1943-reborn/server/server.default.json");
  fs.mkdirSync(path.dirname(defaults));
  fs.writeFileSync(defaults, JSON.stringify({backend:"203.0.113.7"}));
  await recipe.prepareSpawn(18301,{...ctx,partyId:"smoke",testSpawn:true});
  const lan = JSON.parse(fs.readFileSync(path.join(recipe.cwd(18301,{partyId:"smoke"}),"server.json")));
  assert.equal(lan.lan_only,true);
  assert.equal(lan.backend,undefined);
  await recipe.prepareSpawn(18300,ctx);
  const room = {cwd:recipe.cwd(18300,ctx),port:18300,processStartedAt:Date.now()};
  const cfg = JSON.parse(fs.readFileSync(path.join(room.cwd,"server.json")));
  assert.equal(cfg.backend,"203.0.113.7");
  assert.equal(cfg.lan_only,false);
  assert.equal(cfg.servers[0].listed,false);
  assert.equal(cfg.servers[0].max_players,4);
  assert.equal(cfg.servers[0].maps[0],"iwo");
  assert.equal(cfg.web_remote,false);
  assert.equal(cfg.upnp,false);
  assert.equal(gameEnvironment({},recipe.spawnEnv(18300,ctx)).BF_SERVER_DATA,room.cwd);
  assert.notEqual(recipe.spawnEnv(18300,ctx).BF_SERVER_LOOPBACK_BASE,recipe.spawnEnv(18301,ctx).BF_SERVER_LOOPBACK_BASE);
  const file = path.join(room.cwd,"logs/server1/status.json");
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,JSON.stringify({state:"registered", reachable:false,reachable_local:false,players:0,bots:2}));
  assert.deepEqual(rebornOccupancy(room), {players:0,bots:2,maxPlayers:4});
  // Reborn rewrites the file without counts for a few seconds after its probe.
  for (const info of [{state:"registered"},{state:"refused",why:"version",players:0,bots:0}]) {
    fs.writeFileSync(file,JSON.stringify(info));
    assert.equal(rebornOccupancy(room),null);
  }
  fs.writeFileSync(file,JSON.stringify({state:"registered",players:0,bots:0}));
  fs.utimesSync(file,1,1);
  assert.equal(rebornOccupancy(room),null);
});

test("Reborn readiness needs the game port to echo our nonce", async t => {
  const server = dgram.createSocket("udp4");
  let echo = true;
  server.on("message",(data,from) => {
    if (data.subarray(0,8).toString()!=="BF43PING") return;
    const nonce = echo ? data.subarray(8) : Buffer.alloc(8);
    server.send(Buffer.concat([Buffer.from("BF43PONG"),nonce]),from.port,from.address);
  });
  await new Promise(done => server.bind(0,"127.0.0.1",done));
  const { port } = server.address();
  assert.equal(await rebornAnswers(port),true);
  echo = false;
  assert.equal(await rebornAnswers(port),false);
  await new Promise(done => server.close(done));
  assert.equal(await rebornAnswers(port,200),false);
});
