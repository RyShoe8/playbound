import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {EventEmitter} from "node:events";
import {checkDuel,duelArgs,duelGame,duelLaunch,duelObserver,luantiSeat,observeDuel,openDuels,warzoneSeatKey,zeroAdSeat} from "./campaignDuels.js";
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
  for(const slug of logged.filter(slug=>!["warzone-2100","luanti","supertuxkart","0ad","red-eclipse","teeworlds","openttd","hypersomnia","freeciv","hedgewars"].includes(slug))){
    const args=duelArgs(spec(slug),recipes[slug].args(27999,{name:"Room",settings:{},rconPassword:"secret"}));
    assert.ok(args.includes("27999"));
    assert.ok(args.includes("secret"));
    assert.equal(args.filter(a=>a==="+map").length,1);
    assert.equal(args.at(-1),duels[slug].maps[0]);
    const names=args.filter((_,i)=>/^[-+]set$/.test(args[i-1]));
    assert.equal(new Set(names).size,names.length);
  }
});

test("a Warzone duel keeps the port, waits for two players and lets nobody in unasked",()=>{
  const mission=spec("warzone-2100");
  const args=duelArgs(mission,recipes["warzone-2100"].args(27999,{name:"Room",settings:{},dir:"/games"}));
  assert.ok(args.includes("--gameport=27999"));
  assert.ok(args.includes("--async-join-approve"));
  for(const name of ["configdir","autohost","startplayers"])assert.equal(args.filter(a=>a.startsWith("--"+name+"=")).length,1);
  assert.ok(args.includes("--startplayers=2"));
  assert.match(args.find(a=>a.startsWith("--configdir=")),/d{32}/);
  assert.throws(()=>duelArgs(mission,["--gameport=27999"]),/recipe changed/);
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

// Lines captured from two 4.7.0 clients and the server PlayBound runs.
const KNOCK=(id,key,as="play")=>"WZEVENT: join approval needed: "+id+" 127.0.0.1 0a1b "+key+" QWNl "+as;
const report=(rows,game={})=>"__REPORTextended__"+JSON.stringify({JSONversion:12,gameTime:9002,
  playerData:rows.map((row,index)=>({index,kills:0,droidsLost:0,score:0,...row})),
  game:{mapName:"Vision",timeout:false,cheated:false,...game}})+"__ENDREPORTextended__";
const [keyA,keyB,keyX]=[A,B,X].map(warzoneSeatKey);
const won={publicKey:keyA,usertype:"winner",kills:4,droidsLost:2,score:310},lost={publicKey:keyB,usertype:"loser",kills:2,droidsLost:4,score:90};
const joined="WZEVENT: allPlayersJoined";

test("Warzone seats the two ticket holders and turns everybody else away",()=>{
  const room=follow(spec("warzone-2100"));
  room.read([KNOCK("j1",keyB),KNOCK("j2",keyA),KNOCK("j3",keyX),KNOCK("j4",keyA,"spec"),"chat: "+KNOCK("j5",keyA)]);
  assert.deepEqual(room.orders,["join approve j1 1 ok","join approve j2 0 ok",
    "join reject j3 4 This room is reserved","join reject j4 4 This room is reserved"]);
});

test("Warzone saves the winner its closing report names, by key",()=>{
  const room=follow(spec("warzone-2100"));
  room.read([joined,report([lost,won])]);
  assert.equal(room.saved.length,1);
  assert.equal(room.saved[0].winner,0);
  assert.equal(room.saved[0].seconds,10);
  assert.deepEqual(room.saved[0].players,[{score:310,kills:4,deaths:2},{score:90,kills:2,deaths:4}]);
  // Quitting gives up the match.
  const quit=follow(spec("warzone-2100"));
  quit.read([joined,"info    |12:00:00: [NETprocessSystemMessage:2725] Player 1 has left the game.",report([won,{...lost,playerLeftGameTime:8602}])]);
  assert.equal(quit.saved[0].winner,0);
});

test("Warzone leaves dropped players, timeouts, cheats and other maps undecided",()=>{
  for(const lines of [
    [report([won,lost])],
    [joined,report([won,{...lost,playerLeftGameTime:8602}])],
    [joined,"info    |12:00:00: [printConsole:1] Ace: ] Player 1 has left the game.",report([won,{...lost,playerLeftGameTime:8602}])],
    [joined,report([won,lost],{timeout:true})],
    [joined,report([won,lost],{cheated:true})],
    [joined,report([won,lost],{mapName:"Roughness"})],
    [joined,report([won,{...lost,publicKey:keyX}])],
    [joined,report([won,{...lost,usertype:"winner"}])],
    [joined,report([won,lost,lost])],
    [joined,"chat: "+report([won,lost])],
    [joined,"__REPORTextended__{broken}__ENDREPORTextended__"],
  ]){
    const room=follow(spec("warzone-2100"));
    room.read(lines);
    assert.equal(room.saved.length,0);
  }
});

test("a Luanti duel keeps the port and moves the world, settings and log into its own folder",()=>{
  const mission=spec("luanti");
  const before=recipes.luanti.args(30001,{name:"Room",settings:{},partyId:"e".repeat(24),dir:"/games"});
  const args=duelArgs(mission,before);
  assert.equal(args.length,before.length);
  assert.equal(args[args.indexOf("--port")+1],"30001");
  for(const flag of ["--world","--config","--logfile"]){
    const at=args.indexOf(flag)+1;
    assert.match(args[at],new RegExp(mission.attempt));
    assert.notEqual(args[at],before[at]);
  }
  assert.throws(()=>duelArgs(mission,before.filter(a=>a!=="--config")),/recipe changed/);
  // launcher/services/campaignJoin.test.js expects this same name.
  assert.deepEqual(luantiSeat("d".repeat(32)),{name:"pb-c2dfc4cf30257f99",password:"d".repeat(32)});
});

const raceEnd=(over={})=>"PB-DUEL "+JSON.stringify({event:"final",winner:1,score:[51,80],kills:[0,1],deaths:[1,0],seconds:205.4,...over});
test("Luanti saves the winner its own mod names",()=>{
  const room=follow(spec("luanti"));
  room.read(["loading","PB-DUEL {\"event\":\"start\"}",raceEnd(),raceEnd({winner:0})]);
  assert.equal(room.saved.length,1);
  assert.equal(room.saved[0].winner,1);
  assert.deepEqual(room.saved[0].players.map(p=>p.score),[51,80]);
});
test("Luanti ignores a result without a start, a broken one and one that isn't its own line",()=>{
  const start="PB-DUEL {\"event\":\"start\"}";
  for(const lines of [[raceEnd()],[start,"<Ace> "+raceEnd()],[start,"PB-DUEL {broken}"],[start,raceEnd({winner:2})],[start,raceEnd({winner:null})],
    [start,raceEnd({score:[80]})],[start,raceEnd({score:[-1,80]})],[start,raceEnd({seconds:0})],[start,raceEnd({event:"other"})]]){
    const room=follow(spec("luanti"));
    room.read(lines);
    assert.equal(room.saved.length,0);
  }
});

test("a SuperTuxKart duel hides the race server behind the room's port",()=>{
  const mission=spec("supertuxkart");
  const before=recipes.supertuxkart.args(27999,{name:"Room",settings:{},dir:"/games"});
  const args=duelArgs(mission,before);
  assert.ok(!args.some(a=>a.includes("27999")));
  const port=Number(args.find(a=>a.startsWith("--port=")).slice(7));
  assert.ok(port>=31000&&port<32700);
  assert.notEqual(args.find(a=>a.startsWith("--port=")),duelArgs({...mission,attempt:"e".repeat(32)},before).find(a=>a.startsWith("--port=")));
  assert.match(args[0],/^--server-config=.*d{32}/);
  assert.throws(()=>duelArgs(mission,before.filter(a=>!a.startsWith("--lan-server="))),/recipe changed/);
  const {binary,env}=duelLaunch(mission,{binary:"kart",env:{PATH:"/bin"}},"/games");
  assert.equal(binary,"kart");
  assert.equal(env.PATH,"/bin");
  assert.match(env.SUPERTUXKART_SAVEDIR,/d{32}$/);
});

test("a 0 A.D. duel runs its own release with two named seats and nobody else's settings",()=>{
  const mission=spec("0ad");
  const args=duelArgs(mission,recipes["0ad"].args(20595,{name:"Room",settings:{},dir:"/games"}));
  assert.ok(args.includes("-autostart=skirmishes/"+mission.map));
  assert.ok(args.includes("-autostart-nonvisual"));
  assert.equal(args.filter(a=>a.startsWith("-autostart-port=")).length,1);
  assert.ok(!args.join(" ").includes(A));
  const {binary,env}=duelLaunch(mission,{binary:"/games/0ad/pyrogenesis",env:{}},"/games");
  assert.equal(binary,path.join("/games", "0ad-campaign", "bin", "pyrogenesis"));
  assert.match(env.HOME,/d{32}$/);
  // launcher/services/campaignJoin.test.js expects this same name.
  assert.equal(zeroAdSeat("d".repeat(32)),"pb-d4024fc5b211b787");
});
test("a Red Eclipse duel keeps the port and reads its rules from its own folder",()=>{
  const mission=spec("red-eclipse"),before=["-h/rooms/party","-sp28801"];
  const args=duelArgs(mission,before);
  assert.match(args[0],/^-h.*d{32}$/);
  assert.equal(args[1],"-sp28801");
  assert.throws(()=>duelArgs(mission,[...before,"-g1"]),/recipe changed/);
  const {binary,env}=duelLaunch(mission,{binary:"server",env:{LD_LIBRARY_PATH:"/lib"}},"/games");
  assert.equal(binary,"server");
  assert.equal(env.LD_LIBRARY_PATH,"/lib");
  assert.match(env.HOME,/d{32}$/);
});
test("a Teeworlds duel keeps the port and reads its rules from its own folder",()=>{
  const mission=spec("teeworlds"),before=recipes.teeworlds.args(8303,{partyId:"x",settings:{}});
  const args=duelArgs(mission,before);
  assert.match(args[1],/d{32}\/server\.cfg$/);
  assert.equal(args[2],"sv_port 8303");
  // The game refuses a settings file from any folder but the one it starts in.
  assert.equal(recipes.teeworlds.cwd(),"/");
  assert.throws(()=>duelArgs(mission,before.slice(1)),/recipe changed/);
  const {env}=duelLaunch(mission,{binary:"server",env:{A:"1"}},"/games");
  assert.equal(env.A,"1");
  assert.match(env.HOME,/d{32}$/);
});
test("an OpenTTD duel runs its own release on one known world",()=>{
  const mission=spec("openttd"),before=recipes.openttd.args(3979,{partyId:"x",settings:{}});
  const args=duelArgs(mission,before);
  assert.deepEqual(args.slice(0,2),["-D","0.0.0.0:3979"]);
  assert.match(args[3],/d{32}\/openttd\.cfg$/);
  assert.deepEqual(args.slice(4),["-G","1951","-g"]);
  assert.throws(()=>duelArgs(mission,before.slice(1)),/recipe changed/);
  const {binary,env}=duelLaunch(mission,{binary:"/usr/games/openttd",env:{A:"1"}},"/games");
  assert.equal(binary,path.join("/games","openttd-campaign","openttd"));
  assert.match(env.HOME,/d{32}$/);
});
test("other games keep their own program and settings",()=>{
  const launch={binary:"game",env:{A:"1"}};
  assert.equal(duelLaunch(spec("openarena"),launch,"/games"),launch);
  assert.equal(duelLaunch(undefined,launch,"/games"),launch);
});
test("0 A.D. saves the winner its own match names",()=>{
  const room=follow(spec("0ad"));
  room.read(["Turn 12 (200)...","PB-DUEL {\"event\":\"start\"}",raceEnd({winner:0})]);
  assert.equal(room.saved.length,1);
  assert.equal(room.saved[0].winner,0);
});

test("the observer listens where each server prints",()=>{
  for(const [slug,stream] of [["openarena","stderr"],["xonotic","stdout"],["unvanquished","stderr"],["warzone-2100","stderr"],["luanti","stdout"],["0ad","stdout"]]){
    const child={stdout:new EventEmitter(),stderr:new EventEmitter()};
    observeDuel(spec(slug),{},child,async()=>"");
    assert.equal(child[stream].listenerCount("data"),1);
    assert.equal(child.stdout.listenerCount("data")+child.stderr.listenerCount("data"),1);
  }
  assert.equal(observeDuel(undefined,{},{},null),undefined);
});
test("a Hypersomnia duel books both places by key in a folder of its own",()=>{
  const mission=spec("hypersomnia"),before=recipes.hypersomnia.args(8412,{partyId:"x",settings:{}});
  const args=duelArgs(mission,before),after=flag=>args[args.indexOf(flag)+1];
  assert.match(after("--appdata-dir"),/campaigns\/d{32}$/);
  assert.match(after("--tournament-teams"),/^Player 1=0x[a-f0-9]{64}; Player 2=0x[a-f0-9]{64}$/);
  assert.equal(after("--tournament-maps"),"fy_minilab");
  assert.equal(after("--tournament-name"),mission.attempt);
  assert.equal(after("--server-port"),"8412");
  assert.ok(args.includes("--no-update-on-launch"));
  assert.throws(()=>duelArgs(mission,args),/recipe changed/);
});
test("a Freeciv duel reads its world from a folder of its own",()=>{
  const mission=spec("freeciv"),before=recipes.freeciv.args(5600,{partyId:"x",settings:{}});
  const args=duelArgs(mission,before);
  assert.deepEqual(args.slice(0,4),["-p","5600","-A","none"]);
  assert.match(args[args.indexOf("--read")+1],/campaigns\/d{32}\/match\.serv$/);
  assert.throws(()=>duelArgs(mission,["--port","5600"]),/recipe changed/);
});
test("a Hedgewars duel keeps its server behind the door",()=>{
  const mission=spec("hedgewars"),args=duelArgs(mission,recipes.hedgewars.args(46631,{}));
  assert.equal(args[0],"-p");
  assert.notEqual(args[1],"46631");
  assert.match(duelLaunch(mission,{env:{}},"/games").env.HOME,/campaigns\/d{32}$/);
  assert.throws(()=>duelArgs(mission,["--port","1"]),/recipe changed/);
});
