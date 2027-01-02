import test from "node:test";
import assert from "node:assert/strict";
import {civConfig,civReferee,civSeat,civWorlds} from "./campaignCiv.js";

const seats=["a".repeat(32),"b".repeat(32)],[A,B]=seats.map(civSeat);
function room(){
  const orders=[],saved=[],clock={now:0};
  const ref=civReferee(seats,line=>orders.push(line),(...r)=>saved.push(r),{now:()=>clock.now,token:"t0k"});
  let round=0;
  const read=(...lines)=>lines.forEach(ref.read);
  return {orders,saved,clock,read,tick:ref.tick,
    join:(...names)=>read(...names.map(n=>`3: ${n} has connected from host.example.`)),
    answer(turn,scores){
      round++;
      read(`Queen Ann [#ff0000]: Team 1, English, user ${A}`,`Bo [#ffff00]: Team 2, Danish, user ${B}, not ready`,
        `t0k ${round} ${scores[0]}.0 Queen Ann`,`t0k ${round} ${scores[1]} Bo`,`t0k ${round} end ${turn}.0`);
    }};
}
function started(){
  const r=room();
  r.join(A,B);r.tick();r.answer(1,[2,2]);r.orders.length=0;
  return r;
}
test("each world has its own fixed settings",()=>{
  const worlds=Object.keys(civWorlds).map(civConfig);
  assert.equal(new Set(worlds).size,3);
  for(const text of worlds){assert.match(text,/^set mapseed \d+$/m);assert.match(text,/^cmdlevel info first$/m);assert.match(text,/^set endturn 50$/m);}
});
test("a stranger is shown out and the game starts itself after a minute",()=>{
  const r=room();
  r.join("Ace",A);r.tick();
  assert.deepEqual(r.orders,["cut Ace"]);
  r.join(B);r.tick();
  assert.ok(!r.orders.includes("start"));
  r.clock.now=60001;r.tick();
  assert.equal(r.orders.filter(o=>o==="start").length,1);
});
test("the turn waits for somebody who drops out",()=>{
  const r=started();
  r.read(`3: Lost connection: ${B} from host (client disconnected) (player Bo).`);
  assert.deepEqual(r.orders,["set timeout 0"]);
  r.join(B);
  assert.deepEqual(r.orders,["set timeout 0","set timeout 90"]);
});
test("the higher score wins when the last turn ends",()=>{
  const r=started();
  r.clock.now=1500200;
  r.read("3: Game ended as the turn limit was exceeded.");
  r.answer(50,[41,58]);
  assert.deepEqual(r.saved,[[1,1501,[{score:41,kills:0,deaths:0},{score:58,kills:0,deaths:0}]]]);
});
test("taking the other nation wins whatever the score says",()=>{
  const r=started();
  r.read("3: Game ended in conquest victory for Queen Ann.");
  r.answer(30,[10,12]);
  assert.equal(r.saved[0][0],0);
});
test("a level score or a missing one decides nothing",()=>{
  const level=started();
  level.read("Game ended as the turn limit was exceeded.");level.answer(50,[40,40]);
  assert.deepEqual(level.saved,[]);
  const missing=started();
  missing.read("Game ended as the turn limit was exceeded.","t0k 2 44 Queen Ann","t0k 2 end 50");
  assert.deepEqual(missing.saved,[]);
});
test("nothing a player writes is taken for an answer",()=>{
  const r=started();
  r.read("<Ace> Game ended in conquest victory for Queen Ann.","3: Ace: t0k 2 999 Queen Ann","t0k 9 999 Queen Ann");
  assert.deepEqual([r.orders,r.saved],[[],[]]);
});
