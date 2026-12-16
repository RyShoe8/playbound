import {test} from "node:test";
import assert from "node:assert/strict";
import {privateFleet, workerTimeoutMs} from "./privateFleet.js";

const row = {id:"a".repeat(24),game:"minecraft-java",host:"192.0.2.1",port:30001,internalPort:32930,secret:"b".repeat(64)};
const second = {...row,id:"c".repeat(24),port:30002,secret:"d".repeat(64)};
const request = r => ({communityServerId:r.id, gameSlug:r.game, editionSlug:r.game.startsWith("minecraft-") ? r.game.slice(10) : null, customerOwned:true, settings:{maxPlayers:4}});
const room = r => ({...request(r), roomId:"room_"+r.id.slice(0,16), host:"127.0.0.1",port:r.internalPort,pid:710});

test("requires distinct endpoint, assignment, runtime, credential and socket", () => {
  for (const override of [{id:row.id},{port:row.port},{secret:row.secret},{game:"unknown"},{game:"counter-strike-2"},{id:"../other"},{host:"example.test"},{internalPort:0}])
    assert.throws(()=>privateFleet([row,{...second,...override}]));
  assert.throws(()=>privateFleet([row],row.secret));
});

test("reserves companion ports regardless of assignment order and rejects overflow", () => {
  for (const [game,span] of [["7-days-to-die",4],["ark-survival-evolved",3],["valheim",3],
    ["rust",3],["palworld",3],["satisfactory",2],["project-zomboid",2]]) {
    const first = {...row,game};
    const collision = {...second,port:first.port+span-1};
    assert.throws(()=>privateFleet([first,collision]), /Overlapping/);
    assert.throws(()=>privateFleet([collision,first]), /Overlapping/);
    assert.doesNotThrow(()=>privateFleet([first,{...collision,host:"192.0.2.2"}]));
    assert.doesNotThrow(()=>privateFleet([first,{...second,port:first.port+span}]));
    assert.throws(()=>privateFleet([{...first,port:65537-span}]));
    assert.throws(()=>privateFleet([{...first,internalPort:65537-span}]));
  }
});

test("two workers can share an internal port without sharing a game endpoint or process", async () => {
  const broker = privateFleet([row,second],null,async r=>({status:200,data:{rooms:[room(r)],jobs:{[r.id]:{status:"running",room:room(r)}}}}));
  const inv=await broker.list([], {});
  for (const r of [row,second]) {
    const result=inv.rooms.find(x=>x.communityServerId===r.id);
    assert.deepEqual(result,{...room(r),host:r.host,port:r.port,pid:null});
    assert.deepEqual(inv.jobs[r.id].room,result);
    assert.ok(!JSON.stringify(inv).includes(r.secret));
  }
  await assert.rejects(broker.list([room(row)],{}));
});
test("wrong assignment and unreachable workers cannot impersonate a running or stopped server", async () => {
  for(const data of [{rooms:[room(second)],jobs:{}},{rooms:[],jobs:{[second.id]:{}}},{rooms:[{...room(row),port:5}],jobs:{}},null]) {
    const broker=privateFleet([row],null,async()=>({status:200,data}));
    const inv=await broker.list([],{});
    assert.equal(inv.rooms.length,0);
    assert.equal(inv.jobs[row.id].unreachable,true);
  }
});
for (const game of ["minecraft-java","minecraft-bedrock","7-days-to-die","ark-survival-evolved","project-zomboid","rust","valheim","satisfactory","enshrouded","palworld"]) {
  test(game+" forwards customer-only panel operations to one assigned worker", async () => {
    const r={...row,game};
    const post=request(r);
    let calls=0;
    const broker=privateFleet([r],null,async (target,method,path,body)=>{
      calls++;
      assert.equal(target.socket,"/run/playbound-private/"+r.id+"/agent.sock");
      return {status:200,data:{ok:true}};
    });
    const path="/managed/"+r.id;
    for (const change of [{customerOwned:false},{gameSlug:"other"},{communityServerId:second.id},{identityProfile:"fake"},{mod:"fake"}])
      assert.equal((await broker.route(r.id,"POST","/managed",{...post,...change})).status,403);
    for(const invalid of ["/updates",path+"/files",path+"/unknown","/managed/"+second.id+"/world-backups"])
      assert.equal((await broker.route(r.id,"POST",invalid,post)).status,403);
    assert.equal((await broker.route(r.id,"POST",path+"/world-backups",{gameSlug:"other"})).status,403);
    assert.equal(calls,0);
    for (const [method,url] of [["POST","/managed"],["GET",path+"/players"],["GET",path+"/logs"],["POST",path+"/world-backups"],["DELETE",path]])
      assert.equal((await broker.route(r.id,method,url,post)).status,200);
    assert.equal(calls,5);
  });
}

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
test("only one concurrent customer can claim a prepared room and it cannot be recycled on restart", async t => {
  const state = fs.mkdtempSync(path.join(os.tmpdir(),"pb-fleet-"));
  t.after(()=>fs.rmSync(state,{recursive:true,force:true}));
  const worker = {...row,pool:true,region:"us-central",maxSlots:8};
  const make = () => privateFleet([worker],null,async()=>({status:200,data:{
    rooms:[],jobs:{},assignment:{id:row.id,game:row.game,ready:true},
  }}),state);
  const claim = {gameSlug:row.game,regionKey:worker.region,slots:4};
  const broker = make();
  assert.deepEqual(await broker.capacity(),[]);
  fs.writeFileSync(path.join(state,row.id+".available"),"");
  assert.deepEqual(await broker.capacity(),[{game:row.game,region:worker.region,maxSlots:8}]);
  assert.equal((await broker.route(row.id,"POST","/managed",request(row))).status,403);
  for (const wrong of [{slots:9},{slots:0},{regionKey:"other"},{gameSlug:"palworld"}])
    assert.equal(await broker.claim({...claim,...wrong}),null);
  const claims = await Promise.all([broker.claim(claim),make().claim(claim)]);
  assert.deepEqual(claims.filter(Boolean),[row.id]);
  assert.equal(make().slotLimit(row.id),8);
  assert.equal(await make().claim(claim),null);
  assert.deepEqual(await make().capacity(),[]);
  assert.equal((await broker.route(row.id,"POST","/managed",{...request(row),settings:{maxPlayers:12}})).status,403);
});

test("a graceful shutdown can outlast inventory reads and finish before the web deadline", () => {
  assert.equal(workerTimeoutMs("GET", "/managed"), 6000);
  const stop = workerTimeoutMs("DELETE", "/managed/" + row.id);
  assert.ok(stop > 45000 && stop < 60000);
  assert.equal(workerTimeoutMs("POST", "/managed/" + row.id + "/world-backups"), 115000);
});

test("Valheim reports the fixed pool cap even when the player count is unknown", async t => {
  const state = fs.mkdtempSync(path.join(os.tmpdir(),"pb-valheim-pool-"));
  t.after(()=>fs.rmSync(state,{recursive:true,force:true}));
  const worker = {...row,game:"valheim",pool:true,region:"us-central",maxSlots:10};
  fs.writeFileSync(path.join(state,row.id+".claimed"),"");
  for (const players of [null,0,3]) {
    const broker = privateFleet([worker],null,async()=>({status:200,data:{players,maxPlayers:null}}),state);
    const reply = await broker.route(row.id,"GET","/managed/"+row.id+"/players");
    assert.deepEqual(reply.data,{players,maxPlayers:10});
  }
});
