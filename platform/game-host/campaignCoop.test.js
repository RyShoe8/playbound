import {test} from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"pb-campaign-test-")));
const prev=process.env.HOME;
process.env.HOME=root;
const {coopFolder,coopResult,coopStage,removeCoop,mindustryInput,factorioControl}=await import("./campaignCoop.js");
if(prev===undefined)delete process.env.HOME;
else process.env.HOME=prev;
const seats=["0123456789ab","111111111111"];
const mine={gameSlug:"mindustry",attempt:"a".repeat(32),map:"Maze",build:"160.9",seats};
const factory={gameSlug:"factorio",attempt:"b".repeat(32),map:"foundry",build:"2.1.28",seats:["Amy","Ben"]};
test("fixed stage and seat validation keeps console commands and Lua out of mission input",()=>{
  for(const invalid of [{map:"Maze\nexit"},{attempt:"../outside"},{seats:[seats[0],seats[0]]},{seats:["\"","bad"]},{seats:[]}]){
    assert.throws(()=>mindustryInput({...mine,...invalid},6567));
  }
  assert.throws(()=>factorioControl({...factory,seats:["Amy","amy"]}));
  assert.throws(()=>factorioControl({...factory,seats:["Amy","malicious\n"]}));
  assert.match(mindustryInput(mine,6567),/host Maze survival/);
  assert.match(mindustryInput({...mine,seats:[seats[0]]},6567),/playerlimit 1\n/);
  assert.match(factorioControl(factory),/steel-plate/);
  assert.match(factorioControl(factory),/p.controller_type==defines.controllers.spectator/);
  assert.equal(dupes([mine,factory].map(coopFolder)),false);
  function dupes(list){return new Set(list).size!==list.length;}
});
test("closed objective records must match room, stage, attempt and seats before scoring or cleanup",()=>{
  try{
    for(const spec of [mine,factory]){
      const dir=coopFolder(spec);
      const file=path.join(dir,spec===mine?"":"script-output","pb-final.json");
      assert.equal(path.relative(root,file).startsWith(".."),false);
      fs.mkdirSync(path.dirname(file),{recursive:true});
      const plain=p=>fs.existsSync(p);
      assert.equal(coopResult(spec,plain),null);
      fs.writeFileSync(file,"{");
      assert.equal(coopResult(spec,plain),null);
      const result={attempt:spec.attempt,map:spec.map,seats:spec.seats,seconds:20,value:coopStage(spec).target};
      for(const invalid of [{attempt:"no"},{map:"wrong"},{seconds:0},{value:1},{seats:[...spec.seats].reverse()}]){
        fs.writeFileSync(file,JSON.stringify({...result,...invalid}));
        assert.throws(()=>coopResult(spec,plain));
      }
      if(spec===mine){
        fs.writeFileSync(file,JSON.stringify({...result,value:0}));
        assert.equal(coopResult(spec,plain).value,0);
      }
      fs.writeFileSync(file,JSON.stringify(result));
      assert.deepEqual(coopResult(spec,plain),{...result,build:spec.build});
      assert.throws(()=>removeCoop(spec));
      fs.writeFileSync(path.join(dir,"pb-room.json"),JSON.stringify([spec.attempt,spec.map,spec.build,spec.seats]));
      removeCoop(spec);
      assert.equal(fs.existsSync(dir),false);
    }
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
