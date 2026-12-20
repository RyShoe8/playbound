"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {catalogPreview} = require("./catalogPreviews");
const {createInputEngine} = require("./index");
const {resolveControlsAvailability} = require("../controlsAvailability");
const {BUTTON} = require("../couch/protocol");
const {VK} = require("./vkCodes");
const {getGameControls} = require("../gameControls");
const {controllerSupportFor} = require("../gameControllerConfig");
const games = ["sport-animals","tung","resident-evil-containment","poco","steel-legions","world-of-sea-battle","bfme-arena","norco-act-one","tribes-games","eden-daoc-net-fight-for-your-realm"];
for (const slug of games) test(slug + " respects launch policy and releases every binding",async()=>{
  const installed = {exe:slug==="sport-animals"?"C:/Games/Sport Animals.exe":slug==="tung"?"C:/Games/TUNG.exe":slug==="tribes-games"?"C:/Tribes/Tribes.exe":"C:/Games/game.exe"};
  const get = (id,ed) => catalogPreview(id,ed,installed);
  const opts={platform:"win32",hasControlsHost:true,slug,bundledProfile:get,fetchProfile:async()=>null};
  const regular=await resolveControlsAvailability(opts);
  if(slug==="tung"){
    assert.equal(regular.profile.status,"mapped");
    assert.equal(regular.profile.antiCheatCompatibility,"unknown");
    const copy=JSON.parse(JSON.stringify(regular.profile));
    assert.equal((await resolveControlsAvailability({...opts,fetchProfile:async()=>copy})).profile,null);
    assert.equal((await resolveControlsAvailability({...opts,platform:"darwin"})).profile,null);
    assert.equal((await resolveControlsAvailability({...opts,editionSlug:"other"})).profile,null);
  }else assert.equal(regular.profile,null);
  assert.equal((await resolveControlsAvailability({...opts,allowPreview:true,couchDisqualifies:true})).profile,null);
  assert.equal(get(slug,"other"),null);
  assert.equal(catalogPreview(slug,null,{exe:"https://example.org"}),null);
  const {profile}=await resolveControlsAvailability({...opts,allowPreview:true});
  assert.equal(profile.status,slug==="tung"?"mapped":"testing");
  assert.deepEqual(profile.testedControllers,[]);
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
  assert.equal(tick({rx:1}).some(c=>c.cmd==="mouseMove" && c.dx>0),slug!=="resident-evil-containment");
  engine.releaseAll();
  assert.deepEqual(tick({}),[]);
});
test("custom previews reject launchers and mismatched store identities",()=>{
  for(const [slug,exe,id] of [["sport-animals","Sport Animals.exe","3950190"],["tung","TUNG.exe","4341400"]]){
    const target={exe:"C:/Games/"+exe,store:"steam",storeId:id};
    const profile=catalogPreview(slug,null,target);
    assert.ok(profile.notes.includes("W/A/S/D"));
    assert.equal(profile.actions.some(a=>a.output.vk==="R"),false);
    for(const change of [{exe:"C:/Games/setup.exe"},{store:"epic"},{storeId:"1"}])
      assert.equal(catalogPreview(slug,null,{...target,...change}),null);
  }
});
test("native and preview-only releases stay distinct",()=>{
  assert.equal(catalogPreview("tribes-games","official",{exe:"C:/Games/Tribes2.exe"}),null);
  assert.equal(controllerSupportFor("world-of-sea-battle").kind,"unknown");
  assert.equal(controllerSupportFor("wreckage").kind,"native");
  const [keyboard,pad]=getGameControls("wreckage").schemes;
  assert.equal(keyboard.bindings.find(b=>b.action==="Reload").input,"R");
  assert.equal(pad.bindings.find(b=>b.action==="Zoom").input,"RB");
  assert.equal(getGameControls("norco-act-one").schemes[1].supported,false);
  assert.equal(getGameControls("resident-evil-containment").schemes[0].bindings.length,0);
  assert.deepEqual(getGameControls("tung").schemes[0].bindings.map(b=>b.input),["Move the mouse","R"]);
});
