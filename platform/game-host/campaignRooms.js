import {checkRoute,prepareRoute,removeRoute,routeResult} from "./campaignRouteRooms.js";
import {coopGame,coopStage,prepareCoop,coopResult,removeCoop} from "./campaignCoop.js";
import {duelGame,replayDuel,checkDuel,prepareDuel,duelResult,removeDuel} from "./campaignDuels.js";
import fs from "node:fs";
import path from "node:path";
import {verifyEtlegacyInstallation} from "./etlegacyUpdates.js";
import {verifyOpenRAInstallation} from "./openraUpdates.js";
import {verifyOpenHVInstallation} from "./openhvUpdates.js";

const callSigns=JSON.parse(fs.readFileSync(new URL("./campaignSquads.json",import.meta.url),"utf8"));
if(callSigns.length!==6||new Set(callSigns).size!==6||callSigns.some(s=>!/^[A-Za-z]{1,15}$/.test(s)))throw Error("Invalid bot callsigns");
export function etScriptHeader(spec){
  checkMission(spec);
  if(spec.gameSlug!==et)throw Error("ET required");
  const tickets=spec.seats.map((s,i)=>s?'["'+s+'"]='+i:"").filter(Boolean).join(",");
  return 'local tickets, mission, attacking = {'+tickets+'}, "'+spec.attempt+'", '+maps.indexOf(spec.map)%2+'\n'+
    'local callsigns = {'+callSigns.map(s=>JSON.stringify(s)).join(",")+'}\n';
}
const et="wolfenstein-enemy-territory";
const hv=replayDuel("openhv");
// One engine, so one kind of recording and one kind of sign-in.
const replays={
  openra:{mod:"ra",verify:verifyOpenRAInstallation,fits:(build,map)=>build==="release-20250330"&&/^[a-f0-9]{40}$/.test(map)},
  openhv:{mod:hv.mod,verify:verifyOpenHVInstallation,fits:(build,map)=>build===hv.build&&hv.maps.includes(map)},
};
const replayGame=slug=>Object.hasOwn(replays,slug)?replays[slug]:undefined;
const maps=["oasis","battery","goldrush","radar","fueldump"];
const root=path.join(process.env.HOME||"/var/lib/playbound-host","campaigns");
const games=process.env.GAME_HOST_GAMES_DIR||"/opt/playbound-host/games";

export function checkMission(spec) {
  const {attempt,gameSlug,build,map,seats}=spec;
  if(typeof attempt!=="string"||typeof map!=="string"||!/^[a-f0-9]{32}$/.test(attempt)||!Array.isArray(seats))throw Error("Invalid campaign room");
  if(spec.route!==undefined){checkRoute(spec);return;}
  if(spec.stage!==undefined)throw Error("Missing route");
  if(coopGame(gameSlug)){coopStage(spec);return;}
  if(duelGame(gameSlug)){checkDuel(spec);return;}
  if(gameSlug===et && build==="2.86.2" && maps.includes(map) && seats.length===6 &&
    seats.every((s,i)=>s===null?i>=2:typeof s==="string"&&/^[0-9a-f]{32}$/.test(s)) &&
    new Set(seats.filter(Boolean)).size===seats.filter(Boolean).length)return;
  if(replayGame(gameSlug)?.fits(build,map) &&
    seats.length===2 && seats[0]!==seats[1] && seats.every(n=>Number.isSafeInteger(n)&&n>0&&n<=2147483647))return;
  throw Error("Unsupported campaign settings");
}
export function missionArgs(spec,dir,home){
  checkMission(spec);
  if(replayGame(spec.gameSlug))return [
    "Engine.SupportDir="+home,"Server.Map="+spec.map,"Server.MapPool="+spec.map,
    "Server.RequireAuthentication=True","Server.ProfileIDWhitelist="+spec.seats.join(","),
    "Server.RecordReplays=True","Server.EnableSingleplayer=False",
    "Server.QueryMapRepository=False","Server.AdvertiseOnline=False","Server.EnableVoteKick=False"
  ];
  return ["+set","fs_homepath",home,"+set","fs_game","legacy","+set","omnibot_enable","1",
    "+set","omnibot_path",path.join(dir,"legacy","omni-bot"),"+set","sv_maxclients","8",
    "+set","g_gametype","2","+set","g_doWarmup","1","+set","g_warmup","10",
    "+set","match_minplayers","6","+set","match_readypercent","100",
    "+set","g_teamForceBalance","0","+set","g_teamMaxPanzers","1","+set","voteFlags","0",
    "+set","g_luaModuleList","","+set","lua_modules","pb.lua","+map",spec.map];
}
export function mergeArgs(spec,args,dir,home){
  const mission=missionArgs(spec,dir,home);
  if(replayGame(spec.gameSlug)){
    const replaced=new Set(["Server.LockBots",...mission.map(a=>a.split("=")[0])]);
    return [...args.filter(a=>!replaced.has(a.split("=")[0])),...mission];
  }
  // Keep the transport and game paths, but not the public server preset.
  const before=args.indexOf("+exec");
  if(before<0)throw Error("ET recipe changed");
  const replaced=new Set(mission.filter((v,i)=>mission[i-1]==="+set"));
  const base=[];
  for(let i=0;i<before;i++){
    if(args[i]==="+set"&&replaced.has(args[i+1]))i+=2;
    else base.push(args[i]);
  }
  return [...base,...mission];
}
export function forgetMission(spec){
  checkMission(spec);
  if(spec.route)return removeRoute(spec);
  if(coopGame(spec.gameSlug))return removeCoop(spec);
  if(duelGame(spec.gameSlug))return removeDuel(spec);
  const home=path.join(root,spec.attempt);
  if(!fs.existsSync(home))return;
  if(path.dirname(home)!==root||fs.realpathSync(home)!==home||!fs.lstatSync(home).isDirectory())throw Error("Invalid campaign directory");
  fs.rmSync(home,{recursive:true});
}
export function prepareMission(spec,args) {
  checkMission(spec);
  if(spec.route)return prepareRoute(spec,args);
  if(coopGame(spec.gameSlug))return prepareCoop(spec,args,games);
  if(duelGame(spec.gameSlug))return prepareDuel(spec,args,games);
  const dir=path.join(games,spec.gameSlug);
  const installed=(spec.gameSlug===et?verifyEtlegacyInstallation:replayGame(spec.gameSlug).verify)(dir);
  if(installed.buildId!==spec.build)throw Error("Campaign build has changed");
  const home=path.join(root,spec.attempt);
  fs.mkdirSync(home,{recursive:true,mode:0o700});
  if(fs.realpathSync(home)!==home)throw Error("Invalid campaign directory");
  if(spec.gameSlug===et) {
    const legacy=path.join(home,"legacy");
    fs.mkdirSync(legacy,{recursive:true,mode:0o700});
    const first=etScriptHeader(spec);
    if(fs.realpathSync(legacy)!==legacy)throw Error("Invalid ET home");
    const script=path.join(legacy,"pb.lua");
    const code=first+fs.readFileSync(new URL("./campaign-et.lua",import.meta.url),"utf8");
    if(!plainFile(script,32768))fs.writeFileSync(script,code,{mode:0o600,flag:"wx"});
    else if(fs.readFileSync(script,"utf8")!==code)throw Error("Mission changed");
  }
  return mergeArgs(spec,args,dir,home);
}

export function etFinal(text,build){
  if(!text.endsWith("\n"))return null;
  const rows=text.trim().split(/\r?\n/);
  const head=/^([a-f0-9]{32}) ([a-z]+) ([01]) (\d+)$/.exec(rows.shift());
  if(!head || rows.length!==6)return null;
  const players=rows.map(line=>{
    if(!/^[0-5] [12] [01] \d+ \d+ \d+ \d+$/.test(line))throw Error("Malformed ET scoreboard");
    const [seat,team,bot,kills,deaths,assists,xp]=line.split(" ").map(Number);
    return {seat,side:team===1?"axis":"allies",bot:!!bot,kills,deaths,assists,xp};
  });
  return {build,map:head[2],attempt:head[1],winner:head[3]==="0"?"axis":"allies",seconds:Number(head[4]),players};
}
export function authenticatedPlayers(log){
  const endpoints=new Map(),clients=new Map(),players=[];
  for(const line of log.split(/\r?\n/)){
    const left=line.replace(/^\[[^\]]+\]\s+/,"");
    const auth=/^((?:\[[\da-f:.]+\]|[\d.a-f:]+):\d+) authenticated as .* \(UID (\d+)\)$/i.exec(left);
    const join=/^Client (\d+): Accepted connection from (.+)\.$/.exec(left);
    const key=/^Client (\d+): Player fingerprint is ([a-f0-9:-]+)\.$/i.exec(left);
    if(auth)endpoints.set(auth[1],Number(auth[2]));
    if(join)clients.set(join[1],endpoints.get(join[2]));
    if(key && clients.get(key[1]))players.push({profile:clients.get(key[1]),clientIndex:Number(key[1]),fingerprint:key[2]});
  }
  return players;
}
function plainFile(file,max) {
  if(!fs.existsSync(file))return false;
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.nlink!==1||stat.size>max||fs.realpathSync(file)!==file)throw Error("Unsafe campaign data");
  return true;
}
/** An atomic reference survives mission cleanup. Never copy or hash a large replay on the host event loop. */
export function retainReplay(spec,file,spool=process.env.PLAYBOUND_RECAP_SPOOL){
  if(!spool || !path.isAbsolute(spool) || spec.gameSlug!=="openra" ||
     !/^[0-9a-f]{24}$/.test(spec.recapEvent??"") || !/^[0-9a-f]{32}$/.test(spec.attempt))return false;
  try {
    fs.mkdirSync(spool,{recursive:true,mode:0o700});
    const size=fs.lstatSync(file).size;
    if(fs.realpathSync(spool)!==spool || !plainFile(file,64*1024*1024) || !size)return false;
    const names=fs.readdirSync(spool);
    if(names.length>=32)return false;
    const target=path.join(spool,spec.recapEvent+"-"+spec.attempt+".orarep");
    fs.linkSync(file,target);
    return true;
  } catch {return false;}
}
function heldRecording(spec,file){
  const spool=process.env.PLAYBOUND_RECAP_SPOOL;
  if(!spool||!(/^[a-f0-9]{24}$/.test(spec.recapEvent??"")))return false;
  try {
    const target=path.join(spool,spec.recapEvent+"-"+spec.attempt+".orarep");
    const a=fs.lstatSync(file),b=fs.lstatSync(target);
    return a.isFile()&&a.nlink===2&&a.size<=64*1024**2&&fs.realpathSync(file)===file&&
      b.isFile()&&a.dev===b.dev&&a.ino===b.ino;
  }catch{return false;}
}
export function campaignResult(spec){
  checkMission(spec);
  if(spec.route)return routeResult(spec,plainFile);
  if(coopGame(spec.gameSlug))return coopResult(spec,plainFile);
  if(duelGame(spec.gameSlug))return duelResult(spec,plainFile);
  const home=path.join(root,spec.attempt);
  if(spec.gameSlug===et){
    const file=path.join(home,"legacy","pb-final.txt");
    return plainFile(file,4096)?etFinal(fs.readFileSync(file,"utf8"),spec.build):null;
  }
  const folder=path.join(home,"Replays",replayGame(spec.gameSlug).mod,spec.build);
  if(!fs.existsSync(folder))return null;
  const log=path.join(home,"Logs","dedicated-server.log");
  for(const name of fs.readdirSync(folder).sort()){
    const file=path.join(folder,name);
    if(!name.endsWith(".orarep")||(!heldRecording(spec,file)&&!plainFile(file,1024**3)))continue;
    const size=fs.statSync(file).size;
    if(size<=20)continue;
    const fd=fs.openSync(file,"r");
    try {
      const tail=Buffer.alloc(Math.min(size,102421));
      if(fs.readSync(fd,tail,0,tail.length,size-tail.length)!==tail.length||tail.readInt32LE(tail.length-4)!==-2)continue;
      if(!plainFile(log,8*1024**2))continue;
      const players=authenticatedPlayers(fs.readFileSync(log,"utf8")).filter(p=>spec.seats.includes(p.profile));
      retainReplay(spec,file);
      return {tail:tail.toString("base64"),players};
    } finally { fs.closeSync(fd); }
  }
  return null;
}

/** Auth is checked by the agent before this route. Keep room locking, install
 * checks, capacity and port allocation on the same path as a regular party. */
export function campaignEndpoint({lookup,start,stop,lock,address}){
  return async spec=>{
    try {checkMission(spec);} catch {return [400,{error:"Invalid mission"}];}
    const partyId="campaign-"+spec.attempt;
    switch(spec.action){
      case "start": {
        const result=await start({mission:spec,partyId,gameSlug:spec.gameSlug,name:"PlayBound campaign",
          editionSlug:spec.gameSlug==="freedoom"?"zandronum":spec.gameSlug===et?"et-legacy":"official",mod:replayGame(spec.gameSlug)?.mod});
        if(!result.room)return [409,{error:"Campaign room unavailable"}];
        const {host,port}=address(result.room);
        return [201,{host,port}];
      }
      case "progress":
        return [200,{running:!!lookup(partyId),report:await campaignResult(spec)}];
      case "stop":
        return lock("party:"+partyId,async()=>{
          const room=lookup(partyId);
          if(room&&!await stop(room))return [409,{error:"Room is still stopping"}];
          forgetMission(spec);
          return [200,{ok:true}];
        });
      default:return [400,{error:"Unknown campaign action"}];
    }
  };
}
