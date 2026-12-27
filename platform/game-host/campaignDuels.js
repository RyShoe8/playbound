// One-on-one campaigns on servers that print their own score log. The client
// presents a private seat ticket. A nickname, a client score or a player who
// never presented a ticket can't decide a match.
import fs from "node:fs";
import path from "node:path";
import {createHash,createPrivateKey,createPublicKey} from "node:crypto";
import {verifyNativePackageInstallation} from "./nativePackageUpdates.js";
import {verifyXonoticInstallation} from "./xonoticUpdates.js";
import {verifyUnvanquishedInstallation} from "./unvanquishedUpdates.js";
import {verifyPairedInstallation} from "./pairedRuntimeUpdates.js";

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
  unvanquished:verifyUnvanquishedInstallation,
  "warzone-2100":dir=>verifyPairedInstallation(dir,"warzone-2100"),
};

/** Unvanquished rooms have no control password of their own. A duel needs one to read its seats. */
export const duelControl=mission=>mission?.gameSlug==="unvanquished"?"quake3":null;

/**
 * Warzone signs every player with an Ed25519 key. The launcher makes that key
 * from the seat ticket, so the server knows each player before letting them in.
 * launcher/services/warzoneSeat.js must make the same one.
 */
export function warzoneSeatKey(code){
  const seed=createHash("sha256").update("playbound-warzone-seat:"+code).digest();
  const key=createPrivateKey({key:Buffer.concat([Buffer.from("302e020100300506032b657004220420","hex"),seed]),format:"der",type:"pkcs8"});
  return createPublicKey(key).export({format:"der",type:"spki"}).subarray(-32).toString("base64");
}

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
  // One player a side. The log must keep repeated lines, and the only vote left is admitting defeat.
  unvanquished:map=>["-set","sv_maxclients","4","-set","server.private","1","-set","timelimit","30","-set","g_teamForceBalance","1",
    "-set","g_bot_defaultFill","0","-set","g_doWarmup","0","-set","logs.suppression.enabled","0","-set","rcon.server.secure","0",
    "-set","g_disabledVoteCalls","kick, spectate, mute, unmute, denybuild, allowbuild, extend, draw, map_restart, map, layout, nextmap, poll, kickbots, fillbots, fillbots_humans, fillbots_aliens",
    "+map",map],
};
/** The Daemon engine reads every "-option" before the first "+command". */
function daemonArgs(mission,args){
  const split=list=>{
    const options=[],commands=[];
    for(let i=0;i<list.length;){
      const size=list[i]==="-set"?3:2;
      if(!/^[-+]/.test(list[i])||i+size>list.length)throw Error("Duel recipe changed");
      (list[i][0]==="-"?options:commands).push(list.slice(i,i+size));
      i+=size;
    }
    return {options,commands};
  };
  const room=split(args),duel=split(mission);
  const names=new Set(duel.options.map(o=>o[1])),actions=new Set(duel.commands.map(c=>c[0]));
  return [...room.options.filter(o=>o[0]!=="-set"||!names.has(o[1])),...duel.options,
    ...room.commands.filter(c=>!actions.has(c[0])),...duel.commands].flat();
}
/** A headless referee hosts. Only the two seats are open, and the room stays off the public list. */
function warzoneArgs(spec,args){
  const drop=/^--(?:configdir|autohost|startplayers)=/;
  if(!args.every(a=>/^--[a-z]+(?:=.+)?$/.test(a))||args.filter(a=>drop.test(a)).length!==3)throw Error("Duel recipe changed");
  return [...args.filter(a=>!drop.test(a)),"--configdir="+path.join(folder(spec),"game"),"--autohost=duel.json","--startplayers=2",
    "--enablecmdinterface=stdin","--async-join-approve","--gamelog-output=cmdinterface","--gametimelimit=60"];
}
function writeWarzone(spec){
  const dir=path.join(folder(spec),"game");
  fs.mkdirSync(path.join(dir,"autohost"),{recursive:true,mode:0o700});
  fs.writeFileSync(path.join(dir,"config"),"[General]\nlobbyserver=http://127.0.0.1:9/lobby\nportMapping=0\n",{mode:0o600});
  fs.writeFileSync(path.join(dir,"autohost","duel.json"),JSON.stringify({
    locked:{alliances:true,scavengers:true,bases:true,power:true,teams:true},
    challenge:{map:spec.map,maxPlayers:2,scavengers:0,alliances:0,powerLevel:1,bases:1,techLevel:1,name:"PlayBound campaign",
      spectatorHost:true,openSpectatorSlots:0,blindMode:"none"},
  }),{mode:0o600});
}
/** Keep the transport, paths and control password. Replace the party preset. */
export function duelArgs(spec,args){
  checkDuel(spec);
  if(spec.gameSlug==="warzone-2100")return warzoneArgs(spec,args);
  const mission=settings[spec.gameSlug](spec.map);
  if(spec.gameSlug==="unvanquished")return daemonArgs(mission,args);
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
 * removes a player without a seat, `order` runs one server command and `save`
 * receives one finished match.
 */
export function duelObserver(spec,{look,kick,order,save}){
  checkDuel(spec);
  const arena=spec.gameSlug==="openarena",daemon=spec.gameSlug==="unvanquished",warzone=spec.gameSlug==="warzone-2100";
  const seated=new Map();
  const sides=new Map();
  let match=null,pending="",done=false,final=null,asked=null,placing=null;
  const present=new Set();
  function claim(slot,code){
    const seat=spec.seats.indexOf(code);
    const holder=[...seated].find(([,s])=>s===seat)?.[0];
    if(seat<0||(holder!==undefined&&holder!==slot)){
      if(arena||(daemon&&!seated.has(slot)))kick(slot);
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
  function finish(scores,seconds,winner=scores.get(0)===scores.get(1)?undefined:scores.get(0)>scores.get(1)?0:1){
    // A missing seat, an extra player or a tie leaves the match open.
    if(!match||scores.size!==2||![0,1].every(s=>scores.has(s))||winner===undefined)return;
    done=true;
    save({attempt:spec.attempt,map:spec.map,seats:spec.seats,winner,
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
  // Both seats, one on each side.
  const facing=()=>{
    const teams=[0,1].map(seat=>sides.get([...seated].find(([,s])=>s===seat)?.[0]));
    return Boolean(teams[0]&&teams[1]&&teams[0]!==teams[1]);
  };
  // The first player in could build for minutes before a rival arrives. Once
  // both have picked a side the map starts over and each goes back to theirs.
  function sided(){
    if(!facing())return;
    if(placing instanceof Map){
      placing="playing";
      start();
    }else if(placing===null){
      placing=new Map([...sides].filter(([slot])=>seated.has(slot)));
      order("map_restart");
    }
  }
  function unvanquished(line){
    const event=/^(ClientBegin|ClientDisconnect): (\d+)\b/.exec(line);
    if(event){
      const slot=event[2];
      if(event[1]==="ClientDisconnect"){
        present.delete(slot);
        seated.delete(slot);
        sides.delete(slot);
      }else{
        present.add(slot);
        look(slot,()=>seated.has(slot)||!present.has(slot));
        if(placing instanceof Map&&placing.has(slot))order("forceteam "+slot+" "+placing.get(slot)+"s");
      }
      return;
    }
    if(line.startsWith("InitGame: ")){
      match=final=null;
      sides.clear();
      // A stalemate or a map restart after play began means everyone chooses again.
      if(placing==="playing")placing=null;
      return;
    }
    // The answer to "dumpuser" goes to the log, not to whoever asked.
    const dump=/^dumpuser (\d+)$/.exec(line);
    if(dump){asked={slot:dump[1],open:false};return;}
    if(asked){
      const {slot,open}=asked;
      const seat=open&&/^pbseat\s+([a-f0-9]{32})$/.exec(line);
      if(seat){
        asked=null;
        claim(slot,seat[1]);
        return sided();
      }
      if(!open&&line==="userinfo--------"){asked.open=true;return;}
      if(open&&/^\S+\s*\S* {2,}|^\S{20}/.test(line))return;
      // The whole list went by without a ticket.
      asked=null;
      if(open&&present.has(slot))claim(slot,undefined);
    }
    const move=/^ChangeTeam: (\d+) (\w+): /.exec(line);
    if(move){
      if(["alien","human"].includes(move[2]))sides.set(move[1],move[2]);
      else sides.delete(move[1]);
      return sided();
    }
    const death=/^Die: (\d+) (\d+) MOD_/.exec(line);
    if(death)return frag(death[1],death[2]);
    const exit=/^Exit: (Alien|Human)s win\.$/.exec(line);
    if(exit){
      final=match&&facing()?{side:exit[1].toLowerCase(),scores:new Map(),bad:false}:null;
      return;
    }
    const score=final&&/^score: (-?\d+)\s+ping: \d+\s+client: (\d+) /.exec(line);
    if(score){
      const holder=seated.get(score[2]);
      if(holder===undefined||final.scores.has(holder))final.bad=true;
      else{
        final.scores.set(holder,Number(score[1]));
        if(sides.get(score[2])===final.side)final.winner=holder;
      }
      if(!final.bad&&final.winner!==undefined)finish(final.scores,undefined,final.winner);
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
  const keys=warzone?spec.seats.map(warzoneSeatKey):[];
  const left=new Set();
  function warzone2100(line){
    // The server holds each player at the door until this answers.
    const knock=/^WZEVENT: join approval needed: (\S+) \S+ \S+ (\S+) \S+ (play|spec)$/.exec(line);
    if(knock){
      const seat=knock[3]==="play"?keys.indexOf(knock[2]):-1;
      order(seat<0?"join reject "+knock[1]+" 4 This room is reserved":"join approve "+knock[1]+" "+seat+" ok");
      return;
    }
    if(line==="WZEVENT: allPlayersJoined"){left.clear();return start();}
    const quit=/^info +\|[\d:]{8}: \[NETprocessSystemMessage:\d+\] Player (\d+) has left the game\.$/.exec(line);
    if(quit){left.add(Number(quit[1]));return;}
    const text=/^__REPORTextended__(\{.*\})__ENDREPORTextended__$/.exec(line)?.[1];
    if(!text||!match)return;
    let end;
    try{end=JSON.parse(text);}catch{return;}
    const {game,playerData:rows}=end;
    if(!game||game.mapName!==spec.map||game.timeout!==false||game.cheated!==false||!Array.isArray(rows)||rows.length!==2)return;
    const players=keys.map(key=>rows.find(row=>row?.publicKey===key));
    const winner=players.findIndex(p=>p?.usertype==="winner"),loser=players[1-winner];
    if(winner<0||loser?.usertype!=="loser")return;
    // Quitting gives up the match. A lost connection leaves it open.
    if(loser.playerLeftGameTime!==undefined&&!left.has(loser.index))return;
    const whole=n=>Number.isSafeInteger(n)&&n>=0?n:0;
    match.kills=players.map(p=>whole(p.kills));
    match.deaths=players.map(p=>whole(p.droidsLost));
    finish(new Map(players.map((p,seat)=>[seat,whole(p.score)])),end.gameTime/1000,winner);
  }
  return buf=>{
    const lines=(pending+String(buf)).split(/\r?\n/);
    pending=lines.pop();
    // Warzone's closing report is one long line with every item researched.
    if(pending.length>(warzone?1048576:16384))pending="invalid";
    for(const raw of lines){
      if(done)return;
      // OpenArena can prefix its game log with the match clock.
      const line=arena?raw.replace(/^\s*\d+:\d\d /,""):raw;
      (arena?openarena:daemon?unvanquished:warzone?warzone2100:xonotic)(line);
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
  if(spec.gameSlug==="warzone-2100")writeWarzone(spec);
  return duelArgs(spec,args);
}
/** Listens to the room's own output. A restarted server is followed too. */
export function observeDuel(spec,room,child,rcon){
  if(!spec||!duelGame(spec.gameSlug))return;
  // Xonotic prints on stdout. The others print everything on stderr.
  const stream=spec.gameSlug==="xonotic"?child.stdout:child.stderr;
  if(!stream)return;
  const dir=folder(spec);
  const send=text=>rcon(room,text).catch(()=>"");
  // Daemon drops commands that arrive together and only answers a few of them.
  let queue=Promise.resolve();
  const command=spec.gameSlug!=="unvanquished"?send:
    text=>queue=queue.then(()=>Promise.race([send(text),new Promise(resolve=>setTimeout(resolve,500))]));
  stream.on("data",duelObserver(spec,{
    async look(slot,found){
      // Daemon answers in the log, which the observer reads.
      if(spec.gameSlug==="unvanquished"){
        for(let i=0;i<10&&!found();i++)await command("dumpuser "+slot);
        return;
      }
      // Joining and the first userinfo packet can cross. Ask again before removing anyone.
      for(let i=0;i<4;i++){
        const code=/^pbseat\s+([a-f0-9]{32})\s*$/m.exec(await command("dumpuser "+slot))?.[1];
        if(code||i===3)return found(code);
        await new Promise(resolve=>setTimeout(resolve,1000));
      }
    },
    kick:slot=>void command(spec.gameSlug==="unvanquished"?"eject "+slot+" This room is reserved":"clientkick "+slot),
    // Warzone takes its orders on the process input. The others take them over rcon.
    order:text=>void(spec.gameSlug==="warzone-2100"?child.stdin?.write(text+"\n"):command(text)),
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
