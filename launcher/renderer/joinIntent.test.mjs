import test from "node:test";
import assert from "node:assert/strict";
import {joinIntent,joinKey} from "./joinIntent.mjs";
const party={id:"one",gameSlug:"demo",leaderId:"1",members:[{userId:"2",ready:true}],configSync:{members:[{userId:"2",hasGame:true}]}};
test("party consent is single use and waits for host",()=>{
  const intent=joinIntent();
  assert.ok(intent.arm(party,"2"));
  assert.equal(intent.consume(party,"2"),false);
  const live={...party,status:"playing"};
  assert.ok(intent.consume(live,"2"));
  assert.equal(intent.consume(live,"2"),false);
});
test("consent expires on loadout or user changes, missing files and timeout",()=>{
  for(const patch of [{gameSlug:"other"},{hostMode:"couch"},{leaderId:"3"},{id:"2"},{editionSlug:"new"},
    {modSlugs:["a"]},{configSync:null},{status:"ended"},{members:[]},{configSync:{members:[{userId:"2",hasGame:true,versionGaps:[1]}]}}]){
    const intent=joinIntent();
    intent.arm(party,"2");
    assert.equal(intent.armed({...party,...patch},"2"),false);
    assert.equal(intent.armed(party,"2"),false);
  }
  const intent=joinIntent();
  intent.arm(party,"2",100);
  assert.equal(intent.armed(party,"2",900100),false);
  assert.equal(joinKey(party,"1"),null);
});