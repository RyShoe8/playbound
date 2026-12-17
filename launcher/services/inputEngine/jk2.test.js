"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {createInputEngine} = require("./index");
const {resolveControlsAvailability} = require("../controlsAvailability");
const {BUTTON} = require("../couch/protocol");
const {VK} = require("./vkCodes");

test("Jedi Outcast live profile sends and releases each binding, aims and stays idle at rest",async()=>{
  const profile=require("./profiles/star-wars-jedi-knight-ii.json");
  const opts={platform:"win32",hasControlsHost:true,slug:profile.gameSlug,editionSlug:"official",fetchProfile:async()=>null,bundledProfile:()=>profile};
  assert.equal((await resolveControlsAvailability(opts)).profile,profile);
  assert.equal((await resolveControlsAvailability({...opts,allowPreview:true})).profile,profile);
  assert.equal(profile.bindings.length,20);
  const idle={buttons:0,lx:0,ly:0,rx:0,ry:0,lt:0,rt:0};
  const engine=createInputEngine(profile);
  const tick=frame=>engine.tick({...idle,...frame},1/60);
  assert.deepEqual(tick({}),[]);
  assert.equal(new Set(profile.bindings.map(b=>b.physicalInput)).size,profile.bindings.length);
  for (const {physicalInput:input,actionId} of profile.bindings){
    const frame=({LEFT_UP:{ly:-1},LEFT_DOWN:{ly:1},LEFT_LEFT:{lx:-1},LEFT_RIGHT:{lx:1},LT:{lt:1},RT:{rt:1}})[input] || {buttons:BUTTON[input]};
    const o=profile.actions.find(a=>a.id===actionId).output;
    const cmd=o.type==="key"?{cmd:"key",vk:VK[o.vk]}:{cmd:"mouseButton",button:o.button};
    if(o.type==="key")assert.ok(cmd.vk);
    assert.deepEqual(tick(frame),[{...cmd,action:"down"}]);
    assert.deepEqual(tick(frame),[]);
    assert.deepEqual(tick({}),[{...cmd,action:"up"}]);
  }
  assert.ok(tick({rx:1}).some(c=>c.cmd==="mouseMove" && c.dx>0));
});
