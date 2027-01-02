import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {checkMission} from "./campaignRooms.js";
import {wesnothRoomConfig,wesnothReport,doomObserver} from "./campaignRouteRooms.js";
import {mindustryInput} from "./campaignCoop.js";
const routes=JSON.parse(fs.readFileSync(new URL("./campaignRoutes.json",import.meta.url),"utf8"));
test("Wesnoth campaign rooms accept the same client series as ordinary multiplayer and keep private replays",()=>{
  const install=fs.readFileSync(new URL("./install.sh",import.meta.url),"utf8");
  const config=wesnothRoomConfig("/tmp/room").split("\n");
  assert.deepEqual(config.filter(line=>line.startsWith("versions_accepted=")),['versions_accepted="1.18.*"']);
  assert.ok(install.split(/\r?\n/).includes(config[0]));
  assert.ok(config.includes("save_replays=yes"));
  assert.ok(config.includes('replay_save_path="/tmp/room/"'));
});

// Last command from a local Wesnoth MP test scenario using the route's map ID.
// Both 1.18.7 clients ran PlayBoundCrewV1 against the pinned 1.18.5 server.
test("1.18.7 replay attributes different movement totals to the correct seats",()=>{
  const order={route:"coop-wings-of-victory",stage:0,map:"01_The_Hunt",gameSlug:"battle-for-wesnoth",
    seats:["aaaaaaaaaaaa","bbbbbbbbbbbb"],build:"1.18.5",attempt:"e".repeat(32)};
  const replay=`[replay]
    [command]
        dependent=yes
        from_side=2
        [input]
            pb_crew_v1="01_The_Hunt|0|victory|PBaaaaaaaaaaaa,0,1,0|PBbbbbbbbbbbbb,0,2,0"
        [/input]
    [/command]
[/replay]`;
  const report=wesnothReport(order,replay,9);
  assert.equal(report.value,1);
  assert.deepEqual(report.stats,[[0,1,0],[0,2,0]]);
  assert.equal(report.build,"1.18.5");
  assert.throws(()=>wesnothReport({...order,build:"1.18.7"},replay,9),/Invalid campaign/);
});

for(const [route,r] of Object.entries(routes)){
  test(route,()=>{
    for(const [stage,map] of r.maps.entries()){
      const seats=Array.from({length:r.seats},(_,i)=>String(i).repeat(12));
      const order={route,stage,map,seats,build:r.build,attempt:"e".repeat(32),gameSlug:r.slug};
      checkMission(order);
      for(const bad of [{map:"wrong"},{stage:3},{route:"constructor"},{seats:seats.slice(1)},{build:"0.1"},{attempt:"../"}])
        assert.throws(()=>checkMission({...order,...bad}));
      if(r.slug==="battle-for-wesnoth"){
        const value=[map,stage+1,"victory",...seats.map(s=>"PB"+s+",1,2,3")].join("|");
        const wml='[replay]\n[command]\n[input]\npb_crew_v1="'+value+'"\n[/input]\n[/command]\n[/replay]\n';
        assert.deepEqual(wesnothReport(order,wml,100).stats[0],[1,2,3]);
        assert.equal(wesnothReport(order,wml.replace("victory","defeat"),100).value,0);
        assert.equal(wesnothReport(order,wml.replace(seats[0],seats[1]),100),null);
        assert.equal(wesnothReport(order,wml+"[replay]\n[/replay]",100),null);
      }else if(r.slug==="freedoom"){
        const results=[];
        const log=doomObserver(order,m=>results.push(m));
        log("*** "+map+": Start ***\n");
        log("Player: PB-CREW-EXIT PB"+seats[0]+" 4 5 6\n");
        log("PB-CREW-EXIT PB"+seats[1]+" 1 2 3\n");
        log("PB-CREW-EX");log("IT PB"+seats[0]+" 5 6 7\n");
        assert.equal(results.length,0);
        log("*** "+map.slice(0,-1)+(stage+2)+": End ***\n");
        assert.deepEqual(results[0].stats,[[5,6,7],[1,2,3]]);
      }else if(r.slug==="hurry-curry"){
        assert.throws(()=>mindustryInput(order,2300));
      }else{
        const input=mindustryInput(order,2300);
        assert.ok(input.includes("SectorPresets."+map+".sector"));
        assert.ok(input.includes("SectorCaptureEvent"));
        assert.throws(()=>mindustryInput({...order,map:"wrong"},2300));
      }
    }
  });
}
