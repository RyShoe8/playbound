// Run only inside a private Linux network namespace with a disposable HOME.
// Uses the normal party recipe, assembly of mission args and final result reader.
// No calls to the production API, no room registrations and no shared saves.
import fs from "node:fs";
import path from "node:path";
import {randomBytes} from "node:crypto";
import {spawn} from "node:child_process";
import {setTimeout as wait} from "node:timers/promises";
import {once} from "node:events";
import {networkInterfaces} from "node:os";
import assert from "node:assert/strict";
import {prepareMission, campaignResult, forgetMission} from "./campaignRooms.js";
import {resolveRecipe} from "./recipes.js";

assert.equal(process.platform,"linux");
assert.deepEqual(fs.readdirSync("/sys/class/net"),["lo"]);
assert.ok(Object.values(networkInterfaces()).flat().every(v=>v.internal));
const root=process.env.HOME;
assert.equal(path.resolve(root),fs.realpathSync(root));
assert.match(root,/\/pb-mission-check-[\w-]+\/runtime$/);
const random=()=>randomBytes(16).toString("hex");
const raMaps=[
  "00cf9abbdcb30fdffbda26eab849478b9278dc1f", "1aa854ab2ccca4701b383dc4913e5534d82cbc24",
  "b0a8d5bb32ba1eb4fa36b16a198db8b831b37f93", "1bc3cabfd22bb3f827fbb8895f984a013e4e98d0",
  "1db9fd75a9c35574974140f518b64c3d31e7dc6d"
];
const etMaps=["oasis","battery","goldrush","radar","fueldump"];
const pair=process.argv.includes("--pair");
const full=process.argv.includes("--all");
const recap=process.argv.includes("--recap-fixture");
if(recap)assert.ok(pair&&!full&&process.argv.includes("--et"),"Use --et --pair --recap-fixture for the private Oasis test");
for (const ra of (process.argv.includes("--et")?[false]:process.argv.includes("--ra")?[true]:[true,false])) {
  const gameSlug=ra?"openra":"wolfenstein-enemy-territory";
  for (const map of (ra?raMaps:etMaps).slice(0,full?5:1)) {
    const spec={attempt:random(),gameSlug,build:ra?"release-20250330":"2.86.2",map,seats:ra?[1,2]:[random(),random(),null,null,null,null]};
    const ctx={partyId:"campaign-"+spec.attempt,name:"PlayBound isolated check",editionSlug:ra?"official":"et-legacy",mod:ra?"ra":undefined};
    const {recipe,binary}=resolveRecipe(gameSlug,ctx);
    assert.ok(binary,gameSlug+" is missing");
    const port=recipe.portStart;
    const args=prepareMission(spec,recipe.args(port,ctx,binary));
    const home=path.join(root,"campaigns",spec.attempt);
    if(!ra && pair) {
      // Exercise the real Lua callbacks without live people. In this disposable
      // namespace only, two Omni-bot clients stand in for ticketed players.
      fs.appendFileSync(path.join(home,"legacy","pb.lua"),`
local run=et_RunFrame
local seatLookup=seatOf
local finishAt
local pairSlots={}
seatOf=function(n) return pairSlots[n] or seatLookup(n) end
function et_RunFrame(t)
  local count=0
  for n=0,7 do
    if arrived[n] and count<2 then
      bots[n]=false assigned[n]=count pairSlots[n]=count
      count=count+1
    end
  end
  run(t)
  if begun and not finishAt then
    finishAt=t
    et.G_Print("PB fixture six seats assigned\\n")
    issue("timelimit ${recap?"1.5":"0.1"}")
    ${recap?'issue("demo_record pbmission")':""}
  end
end
`);
    }
    const child=spawn(binary,args,{cwd:path.dirname(binary),env:{...process.env,HOME:home}});
    let output="";
    const record=chunk=>{
      if(!full && !ra) for(const line of chunk.toString().split("\n")) if(/PB fixture|Lua.*(?:error|failed)|Exit:|Lua API: .*pb\.lua.*:/i.test(line))console.log(line.slice(0,174));
      output=(output+chunk).slice(-500000);};
    child.stdout.on("data",record);
    child.stderr.on("data",record);
    child.stdin.on("error",()=>{});
    const exited=once(child,"exit");
    try {
      const bound=()=>[ra?"tcp":"udp",ra?"tcp6":"udp6"].some(file=>
        fs.existsSync("/proc/net/"+file)&&fs.readFileSync("/proc/net/"+file,"utf8").toUpperCase().includes(":"+port.toString(16).toUpperCase().padStart(4,"0")+" "));
      for(let attempt=0;attempt<120&&!bound()&&child.exitCode===null;attempt++)await wait(250);
      await wait(ra?1500:7500);
      if(!ra) child.stdin.write("lua_status\nstatus\n");
      await wait(1800);
      const listening=bound();
      console.log(gameSlug,map,"listening",listening,"exit",child.exitCode);
      if(pair&&!ra) for(let i=0;i<(recap?136:42)&&!campaignResult(spec)&&child.exitCode===null;i++)await wait(1000);
      if(recap&&child.exitCode===null){
        child.stdin.write("demo_stop\n");
        for(let i=0;i<30&&!output.includes("Stopped recording server-side demo");i++)await wait(100);
      }
      const clean=output.replace(/\x1b\[[\d;]*m/g,"");
      const lines=clean.split("\n").filter(s=>ra||/(Lua|PB fixture|pb\.lua|PlayBound missions|Morse|Hawk|Sparrow|Piper|Duke|Flint|Exit:|et_RunFrame)/i.test(s));
      if(!full||!listening)console.log(lines.filter(s=>!s.includes("Userinfo")).slice(-14).map(s=>s.slice(0,142)).join("\n"));
      if(ra) {
        const logs=path.join(home,"Logs","dedicated-server.log");
        console.log("Log",fs.existsSync(logs)?fs.readFileSync(logs,"utf8").slice(-410):"missing");
      }
      const result=campaignResult(spec);
      if(!ra&&pair) {
        console.log("ET final", result?.players.map(p=>[p.seat,p.side,p.bot,p.kills,p.deaths,p.xp]),result?.winner);
        if(!result)process.exitCode=1;
        else {
          assert.equal(result.attempt,spec.attempt);
          assert.equal(result.map,map);
          assert.ok(result.seconds>0);
          assert.equal(result.players.filter(p=>p.bot).length,4);
          assert.equal(new Set(result.players.map(p=>p.seat)).size,6);
          for(const p of result.players)assert.equal(p.side,p.seat%2===etMaps.indexOf(map)%2?"allies":"axis");
          const raw=fs.readFileSync(path.join(home,"legacy","pb-final.txt"),"utf8");
          console.log("SCOREBOARD",JSON.stringify(raw.slice(33)));
          if(recap){
            assert.ok(clean.includes("Stopped recording server-side demo"));
            const fixture=fs.mkdtempSync(path.join(root,"oasis-"));
            fs.mkdirSync(path.join(fixture,"legacy","svdemos"),{recursive:true,mode:0o700});
            for(const file of ["pb-final.txt","svdemos/pbmission.sv_84"])
              fs.copyFileSync(path.join(home,"legacy",file),path.join(fixture,"legacy",file));
            const actions=clean.split("\n").filter(line=>/^\s*\d+ (DEMO:|Repair:|Kill:|Dynamite_Plant:|Dynamite_Diffuse:|Objective_Destroyed:|ClientUserinfoChanged:)/.test(line));
            fs.writeFileSync(path.join(fixture,"log"),actions.join("\n"),{mode:0o600});
            console.log("Private ET fixture",fixture);
          }
        }
      } else assert.equal(result,null,"empty server must not score a match");
      if(ra)assert.match(fs.readFileSync(path.join(home,"Logs","dedicated-server.log"),"utf8"),new RegExp("Initial map: "+map));
      if(!ra&&!clean.includes("loaded into Lua VM"))throw Error("ET did not load the mission script");
      if(!listening||child.exitCode!=null||/Lua.*(?:error|failed)/i.test(clean))process.exitCode=1;
    } finally {
      if(child.exitCode===null)child.kill("SIGTERM");
      const timer=setTimeout(()=>child.kill("SIGKILL"),3000);
      await exited;
      clearTimeout(timer);
      forgetMission(spec);
    }
  }
}
