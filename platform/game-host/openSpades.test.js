import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { openSpadesRecipe,openSpadesOccupancy,spadesPort } from "./openSpades.js";

test("OpenSpades admits only built-in map generators in private staging", t=>{
  const tmp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"pb-spades-")));
  t.after(()=>fs.rmSync(tmp,{force:true,recursive:true}));
  const maps=path.join(tmp,"openspades/lib/piqueserver/config/maps");
  fs.mkdirSync(maps,{recursive:true});
  fs.writeFileSync(path.join(maps,"random.txt"),"example");
  const r=openSpadesRecipe(tmp);
  const ctx={testSpawn:true,settings:{map:"random",gameMode:"tc",maxPlayers:12}};
  for (const overrides of [{testSpawn:false},{customerOwned:true},{settings:{map:"../file"}},{settings:{maxPlayers:33}},{settings:{gameMode:"custom"}}])
    assert.throws(()=>r.prepareSpawn(spadesPort,{...ctx,...overrides}));
  r.prepareSpawn(spadesPort,ctx);
  const c=JSON.parse(fs.readFileSync(path.join(r.cwd(),"config.json"),"utf8"));
  assert.deepEqual(c.rotation,["random"]);
  assert.equal(c.game_mode,"tc");
  assert.equal(c.max_players,12);
  assert.equal(c.master,false);
  assert.equal(c.network_interface,"127.0.0.1");
  assert.equal(c.status_server.host,"127.0.0.1");
  r.cleanupTestConfig();
  fs.mkdirSync(r.cwd());
  assert.throws(()=>r.prepareSpawn(spadesPort,ctx));
  r.cleanupTestConfig();
  assert.ok(fs.existsSync(r.cwd()));
});

test("unavailable OpenSpades status is never counted as empty",async t=>{
  const reply=t.mock.method(globalThis,"fetch",async()=>Response.json({players:[{},{}],maxPlayers:8}));
  assert.deepEqual(await openSpadesOccupancy(spadesPort),{players:2,maxPlayers:8,bots:0});
  reply.mock.mockImplementation(async()=>Response.json({players:null,maxPlayers:8}));
  assert.equal(await openSpadesOccupancy(spadesPort),null);
  assert.equal(await openSpadesOccupancy(spadesPort+1),null);
  assert.equal(reply.mock.callCount(),2);
});

test("the private score observer is opt-in and CTF only", t=>{
  const tmp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"pb-spades-review-")));
  const original=process.env.PLAYBOUND_OPENSPADES_CTF_REVIEW;
  t.after(()=>{
    if(original===undefined)delete process.env.PLAYBOUND_OPENSPADES_CTF_REVIEW;
    else process.env.PLAYBOUND_OPENSPADES_CTF_REVIEW=original;
    fs.rmSync(tmp,{force:true,recursive:true});
  });
  const maps=path.join(tmp,"openspades/lib/piqueserver/config/maps");
  fs.mkdirSync(maps,{recursive:true});
  fs.writeFileSync(path.join(maps,"classicgen.txt"),"example");
  for(const [flag,gameMode,enabled] of [["0","ctf",false],["1","tc",false],["1","ctf",true]]){
    process.env.PLAYBOUND_OPENSPADES_CTF_REVIEW=flag;
    const recipe=openSpadesRecipe(tmp);
    recipe.prepareSpawn(spadesPort,{testSpawn:true,settings:{gameMode}});
    const c=JSON.parse(fs.readFileSync(path.join(recipe.cwd(),"config.json"),"utf8"));
    assert.deepEqual(c.scripts,enabled?["pb_ctf_review"]:[]);
    assert.equal(fs.existsSync(path.join(recipe.cwd(),"scripts","pb_ctf_review.py")),enabled);
    recipe.cleanupTestConfig();
  }
});
