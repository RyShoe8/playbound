import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {EventEmitter} from "node:events";
import {checkDuel,duelArgs,duelGame,duelObserver,observeDuel,openDuels} from "./campaignDuels.js";
import {checkMission} from "./campaignRooms.js";
import {recipes} from "./recipes.js";

const duels=JSON.parse(fs.readFileSync(new URL("./campaignDuels.json",import.meta.url),"utf8"));
const [A,B,X]=["a","b","c"].map(c=>c.repeat(32));
const logged=Object.keys(duels).filter(duelGame);
const spec=(gameSlug,map=duels[gameSlug].maps[0])=>({gameSlug,build:duels[gameSlug].build,map,seats:[A,B],attempt:"d".repeat(32)});

function follow(mission,held={}){
  const saved=[],kicked=[];
  const read=duelObserver(mission,{look:(slot,found)=>found(held[slot]),kick:slot=>kicked.push(slot),save:r=>saved.push(r)});
  return {saved,kicked,read:lines=>read(lines.join("\n")+"\n")};
}
// Lines captured from the 0.8.8 and 0.8.6 servers PlayBound runs.
const arenaStart=["------- Game Initialization -------","gamename: baseoa","ClientConnect: 0","ClientBegin: 0","ClientConnect: 1","ClientBegin: 1"];
const xonStart=map=>[":gamestart:duel_"+map+":0.1798352845.646651",":join:1:1:127.0.0.1:Ace",":chat_spec:1:PB-"+A,
  ":join:2:2:127.0.0.1:Skye",":chat_spec:2:PB-"+B,":restart",":startdelay_ended"];
const labels=":labels:player:score!!,,kills,deaths<,,suicides<";

test("only a reviewed game, build, map and pair of tickets can open a duel",()=>{
  assert.deepEqual(openDuels(),Object.keys(duels));
  for(const slug of logged){
    const mission=spec(slug);
    checkDuel(mission);
    checkMission(mission);
    for(const change of [{build:"other"},{map:"unknown"},{seats:[A]},{seats:[A,A]},{seats:[A,null]},{seats:[A,"+quit"]},{attempt:"../x"}])
      assert.throws(()=>checkMission({...mission,...change}));
  }
});

test("a duel keeps the room's own port and password and replaces the party preset",()=>{
  for(const slug of logged){
    const args=duelArgs(spec(slug),recipes[slug].args(27999,{name:"Room",settings:{},rconPassword:"secret"}));
    assert.ok(args.includes("27999"));
    assert.ok(args.includes("secret"));
    assert.equal(args.filter(a=>a==="+map").length,1);
    assert.equal(args.at(-1),duels[slug].maps[0]);
    const names=args.filter((_,i)=>args[i-1]==="+set");
    assert.equal(new Set(names).size,names.length);
  }
});

test("OpenArena counts the match after warmup and only for the two seats",()=>{
  const room=follow(spec("openarena"),{0:A,1:B,2:X});
  room.read([...arenaStart,"Kill: 1 0 10: Skye killed Ace by MOD_RAILGUN","==== ShutdownGame ====",...arenaStart,
    "ClientConnect: 2","ClientBegin: 2","Kill: 0 1 10: Ace killed Skye by MOD_RAILGUN","Kill: 1 1 20: Skye killed Skye by MOD_SUICIDE",
    'broadcast: print "Fraglimit hit.\\n"',"Exit: Fraglimit hit.","score: 15  ping: 40  client: 0 Ace","score: 9  ping: 51  client: 1 Skye"]);
  assert.deepEqual(room.kicked,["2"]);
  assert.equal(room.saved.length,1);
  assert.equal(room.saved[0].winner,0);
  assert.deepEqual(room.saved[0].players,[{score:15,kills:1,deaths:0},{score:9,kills:0,deaths:2}]);
});

test("OpenArena leaves ties, missing seats and copied tickets undecided",()=>{
  const end=(a,b)=>["Exit: Timelimit hit.","score: "+a+"  ping: 0  client: 0 Ace","score: "+b+"  ping: 0  client: 1 Skye"];
  const tie=follow(spec("openarena"),{0:A,1:B});
  tie.read([...arenaStart,...end(4,4)]);
  assert.equal(tie.saved.length,0);
  for(const second of [undefined,A,X]){
    const room=follow(spec("openarena"),{0:A,1:second});
    room.read([...arenaStart,...end(4,2)]);
    assert.equal(room.saved.length,0);
    assert.deepEqual(room.kicked,["1"]);
  }
  const chat=follow(spec("openarena"),{0:A,1:B});
  chat.read([...arenaStart,"say: Ace: Exit: Fraglimit hit.","say: Ace: score: 15  ping: 0  client: 0 Ace"]);
  assert.equal(chat.saved.length,0);
});

test("Xonotic reads the final table, wherever the lines are split",()=>{
  const lines=[...xonStart("fuse"),":kill:frag:2:1:type=8:items=8-1:victimitems=0-1",":kill:suicide:1:1:type=KILL:items=2-1T",
    ":scores:duel_fuse:143",labels,":player:see-labels:-1,0,0,2,0,1:137:-1:1:Ace",":player:see-labels:1,0,1,0,0,0:131:-1:2:Skye",":end",":gameover"];
  const room=follow(spec("xonotic"));
  room.read(lines);
  assert.deepEqual(room.saved[0].players,[{score:-1,kills:0,deaths:2},{score:1,kills:1,deaths:0}]);
  assert.equal(room.saved[0].winner,1);
  assert.equal(room.saved[0].seconds,143);
  const saved=[];
  const read=duelObserver(spec("xonotic"),{look(){},kick(){},save:r=>saved.push(r)});
  for(const c of lines.join("\r\n")+"\r\n")read(c);
  assert.deepEqual(saved,room.saved);
});

test("Xonotic ignores other maps, unknown players and chat that looks like a result",()=>{
  const table=(map,first="1")=>[":scores:duel_"+map+":90",labels,":player:see-labels:5,0,5,0,0,0:90:-1:"+first+":Ace",
    ":player:see-labels:2,0,2,5,0,0:90:-1:2:Skye",":end"];
  for(const lines of [
    [...xonStart("fuse"),...table("boil")],
    [...xonStart("fuse"),...table("fuse","3")],
    [...xonStart("fuse").filter(l=>!l.includes(B)),...table("fuse")],
    [...xonStart("fuse"),":part:2",...table("fuse")],
    [...xonStart("fuse"),...table("fuse").map(l=>":chat:1:"+l)],
  ]){
    const room=follow(spec("xonotic"));
    room.read(lines);
    assert.equal(room.saved.length,0);
  }
});

test("the observer listens where each server prints",()=>{
  for(const [slug,stream] of [["openarena","stderr"],["xonotic","stdout"]]){
    const child={stdout:new EventEmitter(),stderr:new EventEmitter()};
    observeDuel(spec(slug),{},child,async()=>"");
    assert.equal(child[stream].listenerCount("data"),1);
    assert.equal(child.stdout.listenerCount("data")+child.stderr.listenerCount("data"),1);
  }
  assert.equal(observeDuel(undefined,{},{},null),undefined);
});
