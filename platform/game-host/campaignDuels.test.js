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
  const saved=[],kicked=[],orders=[];
  const read=duelObserver(mission,{look:(slot,found)=>found(held[slot]),kick:slot=>kicked.push(slot),order:text=>orders.push(text),save:r=>saved.push(r)});
  return {saved,kicked,orders,read:lines=>read(lines.join("\n")+"\n")};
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
    const names=args.filter((_,i)=>/^[-+]set$/.test(args[i-1]));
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

// Lines captured from two 0.56.2 clients and the server PlayBound runs.
const seat=(slot,code)=>["ClientBegin: "+slot,"Rcon from 127.0.0.1:","dumpuser "+slot,"userinfo--------","cg_unlagged         1",
  ...(code?["pbseat              "+code]:[]),"version             Unvanquished 0.56.2 Linux amd64 May 11 2026","Rcon from 127.0.0.1:"];
const side=(slot,team)=>"ChangeTeam: "+slot+" "+team+": P^* switched teams";
const reload=["==== ShutdownGame ====","InitGame: \\timelimit\\30","ClientBegin: 0","ClientBegin: 1"];
const opening=["InitGame: \\timelimit\\30",...seat(0,B),...seat(1,A),side(0,"human"),side(1,"alien")];
const table=["score: 90  ping: 40  client: 0 Skye","score: 12  ping: 51  client: 1 Ace"];

test("Unvanquished restarts once both sides are picked, then the side left standing wins",()=>{
  const room=follow(spec("unvanquished"));
  room.read(opening);
  assert.deepEqual(room.orders,["map_restart"]);
  room.read(["Die: 0 1 MOD_MACHINEGUN: early",...reload]);
  assert.deepEqual(room.orders.slice(1),["forceteam 0 humans","forceteam 1 aliens"]);
  room.read([side(0,"human"),side(1,"alien"),"Die: 0 1 MOD_MACHINEGUN: Skye^* killed Ace","Die: 1 0 MOD_LEVEL0_BITE: Ace^* killed Skye",
    "Die: 73 0 MOD_ATUBE: <world>^* killed Skye","Exit: Aliens win.",...table]);
  assert.equal(room.saved.length,1);
  // The aliens won with the lower score.
  assert.equal(room.saved[0].winner,0);
  assert.deepEqual(room.saved[0].players,[{score:12,kills:1,deaths:1},{score:90,kills:1,deaths:2}]);
  assert.equal(room.orders.length,3);
});

test("Unvanquished removes a player without a ticket and nobody else",()=>{
  const room=follow(spec("unvanquished"));
  room.read([...opening,...seat(2),...seat(3,A)]);
  assert.deepEqual(room.kicked,["2","3"]);
});

test("Unvanquished leaves stalemates, one-sided games, leavers and chat undecided",()=>{
  const live=[...opening,...reload,side(0,"human"),side(1,"alien")];
  for(const lines of [
    [...live,"Exit: Timelimit hit.",...table],
    [...opening,"Exit: Aliens win.",...table],
    [...live,side(0,"alien"),"Exit: Aliens win.",...table],
    [...live,"ClientDisconnect: 0 [127.0.0.1] (X) \"Skye^*\"","Exit: Aliens win.",table[1]],
    [...live,'Say: 1 "Ace^*": ^2Exit: Aliens win.',...table],
    [...live,"Exit: Aliens win.",...table.map(l=>"Say: "+l)],
    [...live,"Exit: Aliens win.",...table.map(l=>l.replace("client: 0","client: 2"))],
  ]){
    const room=follow(spec("unvanquished"));
    room.read(lines);
    assert.equal(room.saved.length,0);
  }
  // A stalemate reloads the map and both choose again.
  const again=follow(spec("unvanquished"));
  again.read([...live,"Exit: Timelimit hit.",...table,"InitGame: \\timelimit\\30",side(0,"alien"),side(1,"human")]);
  assert.equal(again.orders.filter(o=>o==="map_restart").length,2);
});

test("the observer listens where each server prints",()=>{
  for(const [slug,stream] of [["openarena","stderr"],["xonotic","stdout"],["unvanquished","stderr"]]){
    const child={stdout:new EventEmitter(),stderr:new EventEmitter()};
    observeDuel(spec(slug),{},child,async()=>"");
    assert.equal(child[stream].listenerCount("data"),1);
    assert.equal(child.stdout.listenerCount("data")+child.stderr.listenerCount("data"),1);
  }
  assert.equal(observeDuel(undefined,{},{},null),undefined);
});
