// One-on-one campaigns on servers that print their own score log. The client
// presents a private seat ticket. A nickname, a client score or a player who
// never presented a ticket can't decide a match.
import fs from "node:fs";
import path from "node:path";
import {verifyNativePackageInstallation} from "./nativePackageUpdates.js";
import {verifyXonoticInstallation} from "./xonoticUpdates.js";

const duels=JSON.parse(fs.readFileSync(new URL("./campaignDuels.json",import.meta.url),"utf8"));
const root=path.join(process.env.HOME||"/var/lib/playbound-host","campaigns");
const ticket=/^[a-f0-9]{32}$/;
const known=slug=>typeof slug==="string"&&Object.hasOwn(duels,slug);
export const duelGame=slug=>known(slug)&&!duels[slug].mod;
/** OpenRA engine games. campaignRooms.js reads their server recording instead of a log. */
export const replayDuel=slug=>known(slug)&&duels[slug].mod?duels[slug]:undefined;

// Each verifier checks the exact reviewed binary. The build is the short
// version the players and the site see.
export const duelBuilds={
  openarena(dir){verifyNativePackageInstallation(dir,"openarena");return {buildId:duels.openarena.build};},
  xonotic(dir){verifyXonoticInstallation(dir);return {buildId:duels.xonotic.build};},
};

/** Games this agent can run a duel for. An older agent reports none. */
export const openDuels=()=>Object.keys(duels);

export function checkDuel({gameSlug,build,map,seats,attempt}){
  const duel=duelGame(gameSlug)&&duels[gameSlug];
  if(!duel||build!==duel.build||!duel.maps.includes(map)||typeof attempt!=="string"||!ticket.test(attempt)||
    !Array.isArray(seats)||seats.length!==2||seats[0]===seats[1]||!seats.every(s=>typeof s==="string"&&ticket.test(s)))
    throw Error("Invalid duel");
  return duel;
}

const settings={
  // Tournament mode. Sudden death breaks a tie when time runs out.
  openarena:map=>["+set","sv_maxclients","4","+set","g_gametype","1","+set","fraglimit","15","+set","timelimit","10",
    "+set","g_doWarmup","1","+set","g_warmup","15","+set","g_allowVote","0","+set","g_log",'""',"+set","bot_enable","0",
    "+set","bot_minplayers","0","+map",map],
  xonotic:map=>["+maxplayers","4","+set","g_dm","0","+set","g_duel","1","+set","fraglimit_override","15","+set","timelimit_override","10",
    "+set","leadlimit_override","0","+set","timelimit_overtimes","0","+set","timelimit_suddendeath","5",
    "+set","sv_maxidle_playertospectator","0","+set","g_warmup","2","+set","g_warmup_limit","60","+set","sv_spectate","0","+set","sv_vote_call","0","+set","minplayers","0","+set","bot_number","0",
    "+set","sv_eventlog","1","+set","sv_eventlog_console","1","+set","sv_eventlog_files","0","+set","g_maplist",map,"+map",map],
};
/** Keep the transport, paths and control password. Replace the party preset. */
export function duelArgs(spec,args){
  checkDuel(spec);
  const mission=settings[spec.gameSlug](spec.map);
  const names=new Set();
  for(let i=0;i<mission.length;i++){
    if(mission[i]==="+set"){names.add(mission[i+1]);i+=2;}
    else {names.add(mission[i].slice(1));i++;}
  }
  names.add("gametype");
  const base=[];
  for(let i=0;i<args.length;i++){
    if(args[i]==="+set"){
      if(!names.has(args[i+1]))base.push(...args.slice(i,i+3));
      i+=2;
    }else if(args[i].startsWith("+")){
      if(!names.has(args[i].slice(1)))base.push(...args.slice(i,i+2));
      i++;
    }else throw Error("Duel recipe changed");
  }
  return [...base,...mission];
}

/**
 * Follows one server log. `look` asks the server who holds a slot, `kick`
 * removes a player without a seat, `save` receives one finished match.
 */
export function duelObserver(spec,{look,kick,save}){
  checkDuel(spec);
  const arena=spec.gameSlug==="openarena";
  const seated=new Map();
  let match=null,pending="",done=false,final=null;
  function claim(slot,code){
    const seat=spec.seats.indexOf(code);
    const holder=[...seated].find(([,s])=>s===seat)?.[0];
    if(seat<0||(holder!==undefined&&holder!==slot)){
      if(arena)kick(slot);
      return;
    }
    if(!seated.has(slot))seated.set(slot,seat);
  }
  const start=()=>{match={began:Date.now(),kills:[0,0],deaths:[0,0]};final=null;};
  function frag(killer,victim){
    if(!match)return;
    const a=seated.get(killer),b=seated.get(victim);
    if(b!==undefined)match.deaths[b]++;
    if(a!==undefined&&a!==b)match.kills[a]++;
  }
  function finish(scores,seconds){
    // A missing seat, an extra player or a tie leaves the match open.
    if(!match||scores.size!==2||![0,1].every(s=>scores.has(s))||scores.get(0)===scores.get(1))return;
    done=true;
    save({attempt:spec.attempt,map:spec.map,seats:spec.seats,winner:scores.get(0)>scores.get(1)?0:1,
      seconds:Math.max(1,Math.ceil(seconds??(Date.now()-match.began)/1000)),
      players:[0,1].map(s=>({score:scores.get(s),kills:match.kills[s],deaths:match.deaths[s]}))});
  }
  function openarena(line){
    const event=/^(ClientBegin|ClientDisconnect): (\d+)$/.exec(line);
    if(event){
      if(event[1]==="ClientDisconnect")seated.delete(event[2]);
      else look(event[2],code=>claim(event[2],code));
      return;
    }
    // Warmup ends with a fresh game, so its frags never count.
    if(line==="------- Game Initialization -------")return start();
    if(line==="==== ShutdownGame ===="){match=null;return;}
    const kill=/^Kill: (\d+) (\d+) \d+: /.exec(line);
    if(kill)return frag(kill[1],kill[2]);
    if(/^Exit: (?:Timelimit|Fraglimit) hit\.$/.test(line)&&match){final={scores:new Map(),bad:false};return;}
    const score=final&&/^score: (-?\d+)\s+ping: \d+\s+client: (\d+) /.exec(line);
    if(score){
      const seat=seated.get(score[2]);
      if(seat===undefined||final.scores.has(seat))final.bad=true;
      else final.scores.set(seat,Number(score[1]));
      if(!final.bad)finish(final.scores);
    }
  }
  function xonotic(line){
    if(!line.startsWith(":"))return;
    const chat=/^:chat(?:_spec|_team)?:(\d+):PB-([a-f0-9]{32})$/.exec(line);
    if(chat)return claim(chat[1],chat[2]);
    const part=/^:part:(\d+)$/.exec(line);
    if(part)return void seated.delete(part[1]);
    if(line.startsWith(":gamestart:")){
      // Player numbers start over with each map load.
      seated.clear();
      match=null;
      if(line.startsWith(":gamestart:duel_"+spec.map+":"))start();
      return;
    }
    if(line===":startdelay_ended"||line===":restart")return start();
    const kill=/^:kill:(frag|tk|suicide|accident):(\d+):(\d+):/.exec(line);
    if(kill)return frag(kill[2],kill[3]);
    const head=/^:scores:([a-z]+)_([^:]+):(\d+)$/.exec(line);
    if(head){
      final=head[1]==="duel"&&head[2]===spec.map&&match?{scores:new Map(),bad:false,seconds:Number(head[3]),column:-1}:null;
      return;
    }
    if(!final)return;
    if(line.startsWith(":labels:player:")){
      final.column=line.slice(15).split(",").findIndex(label=>/^score[<!]*$/.test(label));
      return;
    }
    const row=/^:player:see-labels:([^:]*):\d+:([^:]+):(\d+):/.exec(line);
    if(row&&row[2]!=="spectator"){
      const seat=seated.get(row[3]),score=Number(row[1].split(",")[final.column]);
      if(seat===undefined||final.scores.has(seat)||!Number.isSafeInteger(score))final.bad=true;
      else final.scores.set(seat,score);
    }
    if(line===":end"){
      if(!final.bad)finish(final.scores,final.seconds);
      final=null;
    }
  }
  return buf=>{
    const lines=(pending+String(buf)).split(/\r?\n/);
    pending=lines.pop();
    if(pending.length>16384)pending="invalid";
    for(const raw of lines){
      if(done)return;
      // OpenArena can prefix its game log with the match clock.
      const line=arena?raw.replace(/^\s*\d+:\d\d /,""):raw;
      (arena?openarena:xonotic)(line);
    }
  };
}

function folder(spec){
  checkDuel(spec);
  return path.join(root,spec.attempt);
}
const identity=spec=>JSON.stringify([spec.attempt,spec.gameSlug,spec.map,spec.build,spec.seats]);
function verify(dir,spec){
  const marker=path.join(dir,"pb-room.json");
  if(fs.realpathSync(dir)!==dir||fs.realpathSync(marker)!==marker||fs.readFileSync(marker,"utf8")!==identity(spec))
    throw Error("Duel room mismatch");
}
export function prepareDuel(spec,args,games){
  const dir=folder(spec);
  if(duelBuilds[spec.gameSlug](path.join(games,spec.gameSlug)).buildId!==spec.build)throw Error("Duel server version changed");
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  if(fs.realpathSync(dir)!==dir)throw Error("Invalid duel path");
  const marker=path.join(dir,"pb-room.json");
  if(!fs.existsSync(marker))fs.writeFileSync(marker,identity(spec),{mode:0o600,flag:"wx"});
  verify(dir,spec);
  return duelArgs(spec,args);
}
/** Listens to the room's own output. A restarted server is followed too. */
export function observeDuel(spec,room,child,rcon){
  if(!spec||!duelGame(spec.gameSlug))return;
  // The ioquake3 server prints everything on stderr, Xonotic on stdout.
  const stream=spec.gameSlug==="openarena"?child.stderr:child.stdout;
  if(!stream)return;
  const dir=folder(spec);
  const command=text=>rcon(room,text).catch(()=>"");
  stream.on("data",duelObserver(spec,{
    async look(slot,found){
      // Joining and the first userinfo packet can cross. Ask again before removing anyone.
      for(let i=0;i<4;i++){
        const code=/^pbseat\s+([a-f0-9]{32})\s*$/m.exec(await command("dumpuser "+slot))?.[1];
        if(code||i===3)return found(code);
        await new Promise(resolve=>setTimeout(resolve,1000));
      }
    },
    kick:slot=>void command("clientkick "+slot),
    save(result){
      try{
        verify(dir,spec);
        fs.writeFileSync(path.join(dir,"pb-final.json"),JSON.stringify(result),{mode:0o600,flag:"wx"});
      }catch{console.warn("Duel room closed before the result was saved");}
    },
  }));
}
export function duelResult(spec,plainFile){
  const dir=folder(spec);
  if(!fs.existsSync(dir))return null;
  verify(dir,spec);
  const file=path.join(dir,"pb-final.json");
  if(!plainFile(file,4096))return null;
  const text=fs.readFileSync(file,"utf8");
  if(!text.endsWith("}"))return null;
  const result=JSON.parse(text);
  for(const key of ["attempt","map","seats"])
    if(JSON.stringify(result[key])!==JSON.stringify(spec[key]))throw Error("Wrong duel report");
  return {...result,build:spec.build};
}
export function removeDuel(spec){
  const dir=folder(spec);
  if(!fs.existsSync(dir))return;
  verify(dir,spec);
  fs.rmSync(dir,{recursive:true});
}
