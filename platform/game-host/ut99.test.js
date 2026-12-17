import test from "node:test";
import assert from "node:assert/strict";
import { tournamentRecipe,parseUTInfo,utPort } from "./ut99.js";

test("UT maps choose the right game and are restricted to private staging",()=>{
  const r=tournamentRecipe("/tmp");
  const ctx={testSpawn:true};
  assert.match(r.args(utPort,ctx)[1],/Botpack\.DeathMatchPlus/);
  assert.match(r.args(utPort,{...ctx,settings:{map:"CTF-Face"}})[1],/Botpack\.CTFGame/);
  for (const opts of [{testSpawn:false},{customerOwned:true},{settings:{map:"CTF-Face?other"}},{settings:{maxPlayers:17}}])
    assert.throws(()=>r.args(utPort,{...ctx,...opts}));
});

test("UT info requires valid occupancy and capacity",()=>{
  assert.deepEqual(parseUTInfo("\\numplayers\\3\\maxplayers\\12\\"),{players:3,maxPlayers:12,bots:0});
  assert.equal(parseUTInfo("\\numplayers\\4\\maxplayers\\2\\"),null);
  assert.equal(parseUTInfo("\\hostname\\numplayers\\maxplayers\\8\\"),null);
});
