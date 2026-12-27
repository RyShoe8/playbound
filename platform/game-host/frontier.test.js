import {test} from "node:test";
import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import {frontierRecipe,hunterLogin} from "./frontier.js";
const id="a".repeat(24), member="b".repeat(24);
const ctx={managed:true,customerOwned:true,partyId:id,settings:{maxPlayers:8}};
test("Frontier accepts only managed base rentals on complete three-port leases",()=>{
  for (const port of [28611,28614,28617,28620])
    assert.deepEqual(frontierRecipe.args(port,ctx),[id,String(port),"8"]);
  for(const port of [28610,28612,28613,28621,28623])
    assert.throws(()=>frontierRecipe.args(port,ctx));
  for(const override of [{managed:false},{customerOwned:false},{mod:"x"},{testSpawn:true},{editionSlug:"x"},{partyId:"abc"},{settings:{maxPlayers:9}}])
    assert.throws(()=>frontierRecipe.args(28611,{...ctx,...override}));
});
test("hunter login returns only the room-scoped pair",async()=>{
  const room={communityServerId:id,customerOwned:true,gameSlug:"monster-hunter-frontier"};
  const connect=path=>{
    assert.equal(path,"/run/playbound-frontier/"+id+".sock");
    const s=Object.assign(new EventEmitter(),{setTimeout(){},destroy(){},write(m){
      assert.equal(m,member);s.emit("data",JSON.stringify(["pb"+"a".repeat(12),"z".repeat(20)]));s.emit("end");
    }});
    queueMicrotask(()=>s.emit("connect"));return s;
  };
  assert.equal((await hunterLogin(room,member,connect)).password.length,20);
  await assert.rejects(hunterLogin({...room,customerOwned:false},member,connect));
  await assert.rejects(hunterLogin(room,"../other",connect));
});
