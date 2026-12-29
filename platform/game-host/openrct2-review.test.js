import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";

const code = readFileSync(new URL("./openrct2-review.js", import.meta.url),"utf8");
function park(mode="server") {
  const hooks = {}, lines = [];
  const scenario = {filename:"test.sc6",status:"inProgress",completedBy:"do not log"};
  const network = {mode,currentPlayer:{id:0},players:[{id:0},{id:1,publicKeyHash:"key-a"},{id:2,publicKeyHash:"key-b"}]};
  runInNewContext(code,{
    registerPlugin:plugin=>plugin.main(),
    context:{mode:"normal",subscribe:(type,fn)=>{hooks[type]=fn;}},
    scenario,network,console:{log:line=>lines.push(line)},
  });
  return {lines,scenario,network,emit:event=>hooks[event]?.(),tick:()=>hooks["interval.tick"]?.()};
}

test("private scenario review sees one fresh outcome without identifying visitors",()=>{
  for(const outcome of ["completed","failed"]) {
    const p=park();
    p.tick();
    p.network.players.reverse();
    p.scenario.status=outcome;
    p.tick();
    p.tick();
    assert.deepEqual(p.lines,["PB_PARK_REVIEW "+JSON.stringify({outcome,connectedGuests:2,accountsVerified:false})]);
  }
});

test("discard loaded wins, clients, solo rooms, park changes and guest substitutions",()=>{
  for(const mode of ["client","none","loaded","solo","duplicate","missing","replaced","network.join","network.leave","map.change","file"]) {
    const p=park(["client","none"].includes(mode)?mode:"server");
    if(mode==="loaded")p.scenario.status="completed";
    if(mode==="solo")p.network.players.pop();
    if(mode==="duplicate")p.network.players[1].publicKeyHash="key-b";
    if(mode==="missing")delete p.network.players[1].publicKeyHash;
    p.tick();
    if(mode==="file")p.scenario.filename="other";
    if(mode==="replaced")p.network.players[1].publicKeyHash="key-c";
    p.emit(mode);
    p.scenario.status="completed";
    p.tick();
    assert.deepEqual(p.lines,[],mode);
  }
});
