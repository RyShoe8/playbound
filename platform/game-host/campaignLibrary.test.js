import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"pb-library-")));
const previous=process.env.HOME;
process.env.HOME=root;
const lib=await import("./campaignLibrary.js");
const {mindustryInput}=await import("./campaignCoop.js");
const {checkMission}=await import("./campaignRooms.js");
if(previous===undefined)delete process.env.HOME;else process.env.HOME=previous;
const {library,libraryStage,wesnothLines,readWesnoth,libraryRecorder,prepareLibrary,libraryResult,removeLibrary}=lib;
const plain=file=>fs.existsSync(file);
const attempt="a".repeat(32);
const card=key=>library.find(c=>c.key===key);

test("every campaign names its rights holder and can be read to the end",()=>{
  assert.equal(library.length,32);
  assert.equal(new Set(library.map(c=>c.key)).size,32);
  for(const c of library){
    assert.ok(c.by&&c.licence&&c.source.startsWith("https://"),c.key);
    assert.ok(!/NC|NonCommercial/i.test(c.licence),c.key);
    assert.equal(new Set(c.missions.map(m=>m.map)).size,c.missions.length,c.key);
    c.missions.forEach((m,i)=>{
      const spec={gameSlug:c.slug,campaign:c.key,build:"1.18",map:m.map,attempt,seats:c.slug==="battle-for-wesnoth"?["Ace"]:["0123456789ab"]};
      assert.equal(libraryStage(spec),m);
      if(c.slug!=="battle-for-wesnoth"||m.fought)return;
      // Winning it must show in the server's own log as the start of a later battle.
      const next=c.repeat?m.scenarios[0]:(c.missions[i+1]?.scenarios??c.after)[0];
      const rows=[{at:10,game:"7",scenario:m.scenarios[0],names:["ace","skye"]},{at:70,game:"7",scenario:next,names:["ace","skye"]}];
      assert.deepEqual(readWesnoth(c,m,rows,["Ace","Skye"]),{value:1,seconds:60,next:1},c.key+" "+m.name);
      assert.equal(readWesnoth(c,m,rows.slice(0,1),["Ace","Skye"]),null);
    });
  }
});
test("a Wesnoth battle counts only for the crew that fought it, in one game",()=>{
  const c=card("wesnoth-lair-of-thugs"),[first,second]=c.missions,last=c.missions.at(-1);
  const start=(at,game,scenario,names="Ace, Skye")=>`${at} 20261225 05:59:35 info server: 127.0.0.1\tAce\tstarted game:\t"PB" (${game}, 3) with: ${names}. Settings: map: ${scenario}\tera: era_default\tXP: 70`;
  const end=(at,game)=>`${at} 20261225 06:00:00 info server: 127.0.0.1\tAce\tended game:\t"PB" (${game}, 3) at turn: 9 with reason: 'game over'.`;
  const read=(stage,lines,from)=>readWesnoth(c,stage,wesnothLines(lines.join("\n")),["ace","Skye"],from);
  const [a,b]=[first.scenarios[0],second.scenarios[0]];
  assert.deepEqual(read(first,[start(1,1,a),start(61,1,b)]),{value:1,seconds:60,next:1});
  assert.equal(read(first,[start(1,1,a),end(30,1),start(61,2,b)]),null,"another game proves nothing");
  assert.deepEqual(read(first,[start(1,1,a,"Ace, Rat"),start(61,1,b,"Ace, Rat")]),{waiting:"names"});
  // The room carries on: the next mission starts where the last result was found.
  assert.equal(read(second,[start(1,1,a),start(61,1,b)],1),null);
  const z=last.scenarios[0];
  assert.deepEqual(read(last,[start(1,1,z),end(90,1)]),{value:0,ended:true,seconds:89,next:2});
  assert.equal(read(last,[start(1,1,z),end(90,1),start(200,2,z)]),null,"they loaded the save and play on");
});
test("Freedoom rooms are private, record map changes and need a player",()=>{
  const spec={gameSlug:"freedoom",campaign:"freedoom-phase-1",build:"3.2.1",map:"E1M1",attempt,seats:["0123456789ab","0123456789ab"]};
  try{
    const args=prepareLibrary(spec,["-host","-iwad","/games/freedoom2.wad","+map","MAP01"]);
    assert.equal(args[args.indexOf("-iwad")+1],"/games/freedoom1.wad");
    assert.equal(args[args.indexOf("+map")+1],"E1M1");
    assert.equal(args[args.indexOf("+sv_password")+1],"0123456789ab");
    assert.equal(args[args.indexOf("+sv_updatemaster")+1],"0");
    let at=0;
    const record=libraryRecorder(spec,()=>(at+=10)*1000);
    record("*** E1M1: Outer Prison ***\n*** E1M4: Sup");record("ply Depot ***\nchat: *** E1M5: fake ***\n");
    assert.equal(libraryResult(spec,plain),null);
    record("*** E1M5: Armory ***\n");
    assert.equal(libraryResult(spec,plain),null,"nobody was there");
    record("Ace entered the game.\n*** E1M4: Supply Depot ***\n*** E1M5: Armory ***\n");
    assert.equal(libraryResult(spec,plain).value,1);
    assert.throws(()=>removeLibrary({...spec,campaign:"freedoom-phase-2",map:"MAP01"}));
    removeLibrary(spec);
    assert.equal(fs.existsSync(path.join(root,"campaigns",attempt)),false);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test("only listed missions, sectors and safe seats reach a server",()=>{
  const base={gameSlug:"mindustry",campaign:"mindustry-serpulo",build:"160.9",map:"groundZero",attempt,seats:["0123456789ab"]};
  assert.doesNotThrow(()=>checkMission(base));
  for(const change of [{campaign:"mindustry-other"},{campaign:"freedoom-phase-1"},{map:"onset"},{map:"groundZero\nexit"},{seats:["x;exit"]},{attempt:"../x"},{from:-1},{campaign:null}])
    assert.throws(()=>checkMission({...base,...change}),JSON.stringify(change));
  const waves=mindustryInput(base,6567),cores=mindustryInput({...base,map:"fungalPass"},6567);
  assert.match(waves,/sector\("groundZero"\)/);
  assert.doesNotMatch(waves,/^host /m);
  assert.match(cores,/else if\(true\)finish\(1\)/);
  assert.match(waves,/else if\(false\)finish\(1\)/);
});
