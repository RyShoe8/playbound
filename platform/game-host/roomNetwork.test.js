import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {recipes} from "./recipes.js";
import {createNetwork} from "./roomNetwork.js";
const profiles=JSON.parse(fs.readFileSync(new URL("./network/room-ports.json",import.meta.url),"utf8"));
test("every normal game recipe has matching network boundaries",()=>{
  for(const [key,r] of Object.entries(recipes)){
    const p=profiles[key];
    assert.ok(p,key);
    assert.deepEqual(Object.keys(p.limits).sort(),[...p.public].sort(),key);
    for(const [offset,kind] of Object.entries(p.limits)){
      assert.ok(offset.startsWith("tcp")?kind==="connect":["query","initial","busy","source","quake","mohaa"].includes(kind),key);
    }
    assert.deepEqual([p.first,p.last,p.stride],[r.portStart,r.portEnd,r.portStride||1],key);
  }
});
test("only ready rooms are sent and secrets never leave the agent",async()=>{
  const room={gameSlug:"cs2",roomId:"room_x",pid:3,processIdentity:"boot:1",port:27030,rconPassword:"never-send"};
  const rooms=new Map([[room.roomId,room],["unready",{roomId:"unready"}]]);
  const requests=[];
  const service=createNetwork(rooms,async message=>{
    requests.push(message);
    return {rooms:message.rooms.map(r=>({...r,state:"open"})),expires:Date.now()/1000+300};
  },true);
  await service.open(room);
  assert.equal(requests[0].rooms.length,1);
  assert.ok(!JSON.stringify(requests).includes("never-send"));
  assert.equal(service.state(room),"open");
  await service.close(room);
  assert.deepEqual(requests[1].rooms,[]);
});
test("failed activation does not signal readiness",async()=>{
  const room={gameSlug:"cs2",roomId:"room_y"};
  const network=createNetwork(new Map([[room.roomId,room]]),async()=>({rooms:[{key:room.roomId,state:"unbound"}]}),true);
  await assert.rejects(network.open(room));
});
