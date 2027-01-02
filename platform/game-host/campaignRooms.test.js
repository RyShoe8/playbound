import {readFileSync} from "node:fs";
import {test} from "node:test";
import assert from "node:assert/strict";
import {authenticatedPlayers,checkMission,etFinal,mergeArgs,etScriptHeader} from "./campaignRooms.js";
import {recipes} from "./recipes.js";

const attempt="e".repeat(32);
const et={attempt,gameSlug:"wolfenstein-enemy-territory",build:"2.86.2",map:"battery",seats:["a".repeat(32),"b".repeat(32),null,null,null,null]};
const ra={attempt,gameSlug:"openra",build:"release-20250330",map:"c".repeat(40),seats:[1,2]};
test("private ET config replaces the standard public server preset without changing its assigned port",()=>{
  const args=mergeArgs(et,["+set","net_port","28000","+set","fs_homepath","old","+set","omnibot_enable","0","+exec","old.cfg","+map","oasis"],"/game","/home");
  assert.deepEqual(args.slice(0,3),["+set","net_port","28000"]);
  assert.deepEqual(args.slice(-2),["+map","battery"]);
  assert.equal(args.filter(s=>s==="omnibot_enable").length,1);
  assert.equal(args[args.indexOf("omnibot_enable")+1],"1");
  assert.match(etScriptHeader(et),/local callsigns = \{"Morse","Hawk","Sparrow","Duke","Piper","Flint"\}/);
  assert.ok(!args.includes("old")&&!args.includes("old.cfg")&&!args.includes("oasis"));
  assert.throws(()=>checkMission({...et,map:"oasis +exec other.cfg"}));
  assert.throws(()=>checkMission({...et,seats:et.seats.map((s,i)=>i===0?null:s)}));
  assert.throws(()=>checkMission({...et,attempt:"../other"}));
  assert.throws(()=>checkMission({...et,seats:et.seats.map(s=>s&&et.seats[0])}));
});
test("duels replace conflicting settings and correlate server auth with the client fingerprint",()=>{
  const args=mergeArgs(ra,["Game.Mod=ra","Server.ListenPort=1234","Server.AdvertiseOnline=True","Server.LockBots=False","Server.EnableSingleplayer=True"],"/game","/home");
  assert.ok(args.includes("Server.ProfileIDWhitelist=1,2"));
  assert.ok(args.includes("Server.ListenPort=1234"));
  assert.equal(args.filter(a=>a.startsWith("Server.EnableSingleplayer=")).length,1);
  assert.ok(args.includes("Server.EnableSingleplayer=False"));
  assert.throws(()=>checkMission({...ra,seats:[1,1]}));
  const log=["[10:23:42] 127.0.0.1:8888 authenticated as Same (UID 42)","Client 5: Accepted connection from 127.0.0.1:8888.","Client 4: Player fingerprint is aced.","Client 5: Player fingerprint is cafe."];
  assert.deepEqual(authenticatedPlayers(log.join("\n")),[{profile:42,clientIndex:5,fingerprint:"cafe"}]);
});
test("an OpenHV match uses its own reviewed maps with the same sign-in",()=>{
  const {build,maps}=JSON.parse(readFileSync(new URL("./campaignDuels.json",import.meta.url),"utf8")).openhv;
  const hv={...ra,gameSlug:"openhv",build,map:maps[0]};
  const args=mergeArgs(hv,recipes.openhv.args(1255,{name:"Room",settings:{}},"/game/OpenHV.Server"),"/game","/home");
  for(const value of ["Game.Mod=hv","Server.ListenPort=1255","Server.Map="+maps[0],"Server.RequireAuthentication=True","Server.ProfileIDWhitelist=1,2"])
    assert.ok(args.includes(value),value);
  for(const change of [{map:ra.map},{build:ra.build},{seats:["a".repeat(32),"b".repeat(32)]},{seats:[1,1]}])
    assert.throws(()=>checkMission({...hv,...change}));
});
test("ET waits for a closed scoreboard and reads the objective winner independently from kills",()=>{
  const rows=Array.from({length:6},(_,i)=>[i,i%2+1,i<2?0:1,i%2?0:12,3,4,121].join(" "));
  const txt=[attempt+" battery 1 400",...rows].join("\n");
  assert.equal(etFinal(txt,et.build),null);
  const report=etFinal(txt+"\n",et.build);
  assert.equal(report.winner,"allies");
  assert.equal(report.players.filter(p=>p.bot).length,4);
  assert.equal(report.players[0].assists,4);
});

test("both game host installers ship mission runtime dependencies", () => {
  const bootstrap=readFileSync(new URL("./install.sh",import.meta.url),"utf8");
  const deploy=readFileSync(new URL("./tools/deploy-community-agent.sh",import.meta.url),"utf8");
  for (const file of ["campaignCoop.js","campaignCoop.json","campaignBuilds.js","campaignRooms.js","campaignSquads.json","campaign-et.lua","campaign-luanti.lua",
    "campaignRace.js","campaignEclipse.js","campaignTee.js","campaignTtd.js","campaignHyper.js","campaignCiv.js","campaignHogs.js","campaignCurry.js","campaign-0ad-host.js","campaign-0ad-result.js","campaign0adPackage.py","campaignTtdPackage.py"]) {
    assert.ok(bootstrap.includes('"$AGENT_SRC/'+file+'"'),file);
    assert.ok(deploy.includes('test -s "$stage/'+file+'"'),file);
    if (!file.endsWith(".js")) assert.ok(deploy.split("\n").some(line=>line.startsWith("install ") && line.includes('"$stage/'+file+'"')),file);
  }
});
