// One-on-one campaigns on servers that print their own score log. The client
// presents a private seat ticket. A nickname, a client score or a player who
// never presented a ticket can't decide a match.
import fs from "node:fs";
import path from "node:path";
import {createHash,createPrivateKey,createPublicKey} from "node:crypto";
import {verifyNativePackageInstallation} from "./nativePackageUpdates.js";
import {verifyXonoticInstallation} from "./xonoticUpdates.js";
import {verifyUnvanquishedInstallation} from "./unvanquishedUpdates.js";
import {verifyPairedInstallation,verifyPairedTree} from "./pairedRuntimeUpdates.js";
import {kartSeat,openRace} from "./campaignRace.js";
import {eclipseConfig,openEclipse} from "./campaignEclipse.js";
import {openTee,teeConfig,teePassword} from "./campaignTee.js";
import {civConfig,openCiv} from "./campaignCiv.js";
import {openHogs,playBack} from "./campaignHogs.js";
import {hyperArgs,hyperConfig,hyperObserver} from "./campaignHyper.js";
import {verifyHypersomniaInstallation} from "./hypersomniaUpdates.js";
import {openTtd,ttdConfig,ttdPassword,ttdWorlds} from "./campaignTtd.js";
import {verifyReviewedComponent} from "./reviewedComponentUpdates.js";
import {isLinuxPortBound} from "./portReadiness.js";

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
  luanti(dir){verifyNativePackageInstallation(dir,"luanti");return {buildId:duels.luanti.build};},
  supertuxkart(dir){verifyNativePackageInstallation(dir,"supertuxkart");return {buildId:duels.supertuxkart.build};},
  "red-eclipse"(dir){verifyReviewedComponent(dir,"red-eclipse");return {buildId:duels["red-eclipse"].build};},
  teeworlds(dir){verifyNativePackageInstallation(dir,"teeworlds");return {buildId:duels.teeworlds.build};},
  // Ordinary rooms still run Alpha 26. The launcher installs release 28, so a
  // campaign has its own copy beside it, made by campaign0adPackage.py.
  "0ad":dir=>verifyPairedTree(zeroAd(path.dirname(dir)),"0ad",{profile:{binaries:["bin/pyrogenesis"],versions:[
    {buildId:duels["0ad"].build,...duels["0ad"].package}]}}),
  openttd:dir=>verifyPairedTree(ttd(path.dirname(dir)),"openttd",{profile:{binaries:["openttd"],versions:[
    {buildId:duels.openttd.build,...duels.openttd.package}]}}),
  // The first copy on the server and the reviewed rebuild are the same release.
  freeciv:dir=>({buildId:verifyPairedInstallation(dir,"freeciv").buildId.replace(/^legacy-/,"")}),
  // The system's own copy. Every 1.0 release plays the same round the same way.
  hedgewars(){
    for(const [binary,profile] of Object.entries(hogFiles))verifyNativePackageInstallation(HOGS,"hedgewars",{profile:{binary,component:binary,version:"1.0.2",...profile}});
    if(!hogData())throw Error("The Hedgewars maps are missing");
    return {buildId:duels.hedgewars.build};
  },
  // The players' games update themselves, so the server has to follow. Any signed release with the same rules will do.
  hypersomnia(dir){
    const {buildId}=verifyHypersomniaInstallation(dir);
    return {buildId:buildId.split(".")[0]===duels.hypersomnia.build?duels.hypersomnia.build:buildId};
  },
};
// Ubuntu's OpenTTD is years older than the release the launcher installs, and
// the two can't play together. This copy is made by campaignTtdPackage.py.
const HOGS="/usr/lib/hedgewars/bin";
const hogFiles={
  "hedgewars-server":{binaryBytes:21576136,binarySha256:"1a939d287e6ced7cd0d118452860b31c534dde837c9c99c97730a8ef4f28c950"},
  hwengine:{binaryBytes:1960016,binarySha256:"aeaf9b4d3df7163c039cac52c9aa0b442bb4d158d4885e8f7523a8055e145e7b"},
};
const hogData=()=>["/usr/share/games/hedgewars/Data"].find(dir=>duels.hedgewars.maps.every(map=>fs.existsSync(path.join(dir,"Maps",map,"map.png"))));
const ttd=games=>path.join(games,"openttd-campaign");
const zeroAd=games=>path.join(games,"0ad-campaign");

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

/** The sign-in each Luanti seat uses. launcher/services/campaignJoin.js makes the same name from its ticket. */
export const luantiSeat=code=>({name:"pb-"+createHash("sha256").update("playbound-luanti-seat:"+code).digest("hex").slice(0,16),password:code});

/** The name each 0 A.D. seat plays under. launcher/services/campaignJoin.js makes the same one from its ticket. */
export const zeroAdSeat=code=>"pb-"+createHash("sha256").update("playbound-0ad-seat:"+code).digest("hex").slice(0,16);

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
// Every match is one order in one known world. The two depots stand on level ground 28 blocks apart.
const kit=["default:sword_stone","default:shovel_steel","default:torch 30","default:ladder_wood 40","farming:bread 12"];
const luantiJobs={
  greenwood:{title:"Logs for the deck",items:["default:tree"],goal:80,minutes:20,seed:46,depots:[[-14,13,0],[14,14,0]],kit:["default:axe_steel",...kit]},
  dryridge:{title:"Coal for the forge",items:["default:coal_lump"],goal:40,minutes:25,seed:35,depots:[[5,10,-18],[33,9,-18]],kit:["default:pick_steel",...kit]},
  coldshaft:{title:"Copper for the sign",items:["default:copper_lump"],goal:24,minutes:35,seed:55,depots:[[-14,12,0],[14,12,0]],kit:["default:pick_steel","default:pick_steel",...kit]},
};
function luantiArgs(spec,args){
  const rest=[...args],moved={"--world":"world","--config":"server.conf","--logfile":"server.log"};
  for(const name of Object.keys(moved)){
    const at=rest.indexOf(name);
    if(at<0||rest.lastIndexOf(name)!==at)throw Error("Duel recipe changed");
    rest[at+1]=path.join(folder(spec),moved[name]);
  }
  return rest;
}
function writeLuanti(spec){
  const dir=folder(spec),world=path.join(dir,"world"),mod=path.join(world,"worldmods","playbound_race");
  const {seed,depots,...job}=luantiJobs[spec.map];
  fs.mkdirSync(mod,{recursive:true,mode:0o700});
  const write=(file,text)=>fs.writeFileSync(file,text,{mode:0o600});
  write(path.join(world,"world.mt"),"gameid = minetest\nbackend = sqlite3\nauth_backend = sqlite3\nplayer_backend = sqlite3\nmod_storage_backend = sqlite3\n");
  write(path.join(dir,"server.conf"),["server_announce = false","server_name = PlayBound campaign","max_users = 2","mg_name = v7","fixed_map_seed = "+seed,
    "disallow_empty_password = true","enable_pvp = true","enable_damage = true","creative_mode = false","give_initial_stuff = false","time_speed = 20",
    "enable_tnt = false","enable_fire = false","enable_rollback_recording = false","secure.enable_security = true","secure.trusted_mods =","secure.http_mods =","enable_client_modding = false",""].join("\n"));
  write(path.join(world,"pb-duel.json"),JSON.stringify({...job,seats:spec.seats.map(luantiSeat),depots:depots.map(([x,y,z])=>({x,y,z}))}));
  write(path.join(mod,"mod.conf"),"name = playbound_race\ndepends = default, farming\n");
  write(path.join(mod,"init.lua"),fs.readFileSync(new URL("./campaign-luanti.lua",import.meta.url),"utf8"));
}
/** Both sides lead the same people, so neither starts with an edge. */
const zeroAdSides={arabian_oases_2p:"pers",gallic_highlands_2p:"gaul",punjab_2p:"maur"};
function zeroAdArgs(spec,args){
  if(!args.includes("-autostart-host")||!args.includes("-autostart-nonvisual"))throw Error("Duel recipe changed");
  const civ=zeroAdSides[spec.map];
  return ["-mod=public","-mod=playbound","-autostart=skirmishes/"+spec.map,"-autostart-host","-autostart-port=20595","-autostart-nonvisual",
    "-autostart-civ=1:"+civ,"-autostart-civ=2:"+civ,"-autostart-seed=-1","-autostart-victory=conquest_civic_centers","-quickstart","-nosound"];
}
function writeZeroAd(spec){
  const mod=path.join(folder(spec),"data","0ad","mods","playbound");
  for(const dir of ["autostart",path.join("maps","scripts")])fs.mkdirSync(path.join(mod,dir),{recursive:true,mode:0o700});
  const write=(file,text)=>fs.writeFileSync(path.join(mod,file),text,{mode:0o600});
  // Players' games need no copy of a mod that says it changes nothing for them.
  write("mod.json",JSON.stringify({name:"playbound",version:"1.0.0",label:"PlayBound",description:"Seats two players and reports the winner.",
    dependencies:[],ignoreInCompatibilityChecks:true}));
  write(path.join("maps","pb-duel.json"),JSON.stringify({seats:spec.seats.map(zeroAdSeat)}));
  for(const [from,to] of [["campaign-0ad-host.js",["autostart","autostart_host.js"]],["campaign-0ad-result.js",["maps","scripts","NonVisualTrigger.js"]]])
    write(path.join(...to),fs.readFileSync(new URL("./"+from,import.meta.url),"utf8"));
}

// The race server listens where only the relay looks for it. The Red Eclipse
// account server, the Teeworlds console and OpenTTD's admin port listen where only their own room does. The tickets are private, so the
// number can't be worked out from outside.
export const innerPort=spec=>31000+createHash("sha256").update("playbound-race-port:"+spec.attempt+spec.seats).digest().readUInt16BE(0)%1700;
/** The room's folder holds its account server's address and its rules. */
function eclipseArgs(spec,args){
  if(args.length!==2||!args[0].startsWith("-h")||!/^-sp\d+$/.test(args[1]))throw Error("Duel recipe changed");
  return ["-h"+folder(spec),args[1]];
}
function teeArgs(spec,args){
  if(args.length!==3||args[0]!=="-f"||!/^sv_port \d+$/.test(args[2]))throw Error("Duel recipe changed");
  return ["-f",path.join(folder(spec),"server.cfg"),args[2]];
}
function hogArgs(spec,args){
  if(args.length!==2||args[0]!=="-p"||!/^\d{4,5}$/.test(args[1]))throw Error("Duel recipe changed");
  return ["-p",String(innerPort(spec))];
}
function civArgs(spec,args){
  if(args[0]!=="-p"||!/^\d{4,5}$/.test(args[1]))throw Error("Duel recipe changed");
  const dir=folder(spec);
  return ["-p",args[1],"-A","none","--saves",dir,"--read",path.join(dir,"match.serv")];
}
function ttdArgs(spec,args){
  if(args[0]!=="-D"||!/^0\.0\.0\.0:\d+$/.test(args[1]))throw Error("Duel recipe changed");
  return ["-D",args[1],"-c",path.join(folder(spec),"openttd.cfg"),"-G",String(ttdWorlds[spec.map].seed),"-g"];
}
function kartArgs(spec,args){
  const name=args.find(a=>a.startsWith("--lan-server="));
  if(!name||args.filter(a=>/^--port=\d+$/.test(a)).length!==1||!args.includes("--no-graphics"))throw Error("Duel recipe changed");
  return ["--server-config="+path.join(folder(spec),"race.xml"),name,"--port="+innerPort(spec),"--no-graphics"];
}
/** One race over the track's usual laps. The clock ends it soon after the first racer is home. */
function writeKart(spec){
  const dir=folder(spec),data=["/usr/share/games/supertuxkart/data"].find(d=>fs.existsSync(path.join(d,"tracks",spec.map,"track.xml")));
  if(!data)throw Error("SuperTuxKart tracks are missing");
  const own=path.join(dir,"share","data");
  // With one track on the server there is nothing to vote for. The single-player
  // challenges name the other tracks, so they stay out too.
  const skip=["tracks","challenges","grandprix"];
  for(const name of skip)fs.mkdirSync(path.join(own,name),{recursive:true,mode:0o700});
  const link=(from,to)=>{if(!fs.existsSync(to))fs.symlinkSync(from,to);};
  for(const name of fs.readdirSync(data))if(!skip.includes(name))link(path.join(data,name),path.join(own,name));
  link(path.join(data,"tracks",spec.map),path.join(own,"tracks",spec.map));
  const settings={"server-mode":3,"server-difficulty":1,"gp-track-count":1,"wan-server":false,"enable-console":false,"server-max-players":2,
    "max-players-in-game":2,"private-server-password":"","track-voting":false,"voting-timeout":20,"owner-less":true,"start-game-counter":10,
    "min-start-game-players":2,"official-karts-threshold":0,"official-tracks-threshold":0,"auto-end":true,"strict-players":false,"ranked":false,"server-configurable":false,
    "live-spectate":false,"auto-game-time-ratio":1,"ipv6-connection":false,"firewalled-server":false,"sql-management":false};
  fs.writeFileSync(path.join(dir,"race.xml"),'<?xml version="1.0"?>\n<server-config version="6">\n'+
    Object.entries(settings).map(([k,v])=>"  <"+k+' value="'+v+'"/>\n').join("")+"</server-config>\n",{mode:0o600});
}
/** Where a match's own files and settings live, for games that take them from the environment. */
export function duelLaunch(spec,launch,games){
  if(!duelGame(spec?.gameSlug))return launch;
  const dir=folder(spec);
  if(spec.gameSlug==="supertuxkart")
    return {...launch,env:{...launch.env,SUPERTUXKART_SAVEDIR:dir,SUPERTUXKART_DATADIR:path.join(dir,"share"),XDG_DATA_HOME:dir,XDG_CACHE_HOME:dir}};
  if(spec.gameSlug==="0ad")
    return {...launch,binary:path.join(zeroAd(games),"bin","pyrogenesis"),
      env:{...launch.env,HOME:dir,XDG_DATA_HOME:path.join(dir,"data"),XDG_CONFIG_HOME:path.join(dir,"config"),XDG_CACHE_HOME:path.join(dir,"cache")}};
  if(spec.gameSlug==="hedgewars")return {...launch,binary:path.join(HOGS,"hedgewars-server"),env:{...launch.env,HOME:dir}};
  if(spec.gameSlug==="red-eclipse")return {...launch,env:{...launch.env,HOME:dir}};
  if(spec.gameSlug==="teeworlds")return {...launch,env:{...launch.env,HOME:dir,XDG_DATA_HOME:dir}};
  if(spec.gameSlug==="openttd")return {...launch,binary:path.join(ttd(games),"openttd"),env:{...launch.env,HOME:dir,XDG_DATA_HOME:dir,XDG_CONFIG_HOME:dir}};
  return launch;
}
/** Keep the transport, paths and control password. Replace the party preset. */
export function duelArgs(spec,args){
  checkDuel(spec);
  if(spec.gameSlug==="supertuxkart")return kartArgs(spec,args);
  if(spec.gameSlug==="0ad")return zeroAdArgs(spec,args);
  if(spec.gameSlug==="red-eclipse")return eclipseArgs(spec,args);
  if(spec.gameSlug==="teeworlds")return teeArgs(spec,args);
  if(spec.gameSlug==="openttd")return ttdArgs(spec,args);
  if(spec.gameSlug==="freeciv")return civArgs(spec,args);
  if(spec.gameSlug==="hedgewars")return hogArgs(spec,args);
  if(spec.gameSlug==="hypersomnia")return hyperArgs(spec,args,folder(spec));
  if(spec.gameSlug==="warzone-2100")return warzoneArgs(spec,args);
  if(spec.gameSlug==="luanti")return luantiArgs(spec,args);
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
  // Our own server mods print these. Players can't write to this output.
  function ownMod(line){
    const text=/^PB-DUEL (\{.*\})$/.exec(line)?.[1];
    if(!text)return;
    let event;
    try{event=JSON.parse(text);}catch{return;}
    if(event.event==="start")return start();
    if(event.event!=="final"||!match||![0,1].includes(event.winner))return;
    const pair=list=>Array.isArray(list)&&list.length===2&&list.every(n=>Number.isSafeInteger(n)&&n>=0);
    if(![event.score,event.kills,event.deaths].every(pair)||!(event.seconds>0))return;
    match.kills=event.kills;
    match.deaths=event.deaths;
    finish(new Map(event.score.map((n,seat)=>[seat,n])),event.seconds,event.winner);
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
      (["luanti","0ad"].includes(spec.gameSlug)?ownMod:arena?openarena:daemon?unvanquished:warzone?warzone2100:xonotic)(line);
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
  if(spec.gameSlug==="luanti")writeLuanti(spec);
  if(spec.gameSlug==="supertuxkart")writeKart(spec);
  if(spec.gameSlug==="0ad")writeZeroAd(spec);
  if(spec.gameSlug==="red-eclipse")fs.writeFileSync(path.join(dir,"servinit.cfg"),eclipseConfig(spec.map,innerPort(spec)),{mode:0o600});
  if(spec.gameSlug==="teeworlds")fs.writeFileSync(path.join(dir,"server.cfg"),teeConfig(spec.map,innerPort(spec),teePassword(spec.seats)),{mode:0o600});
  if(spec.gameSlug==="openttd")fs.writeFileSync(path.join(dir,"openttd.cfg"),ttdConfig(spec.map,innerPort(spec),ttdPassword(spec.seats)),{mode:0o600});
  if(spec.gameSlug==="freeciv")fs.writeFileSync(path.join(dir,"match.serv"),civConfig(spec.map),{mode:0o600});
  if(spec.gameSlug==="hypersomnia"){
    const conf=path.join(dir,"user","conf.d");
    fs.mkdirSync(conf,{recursive:true,mode:0o700});
    fs.writeFileSync(path.join(conf,"50-playbound.json"),hyperConfig(args),{mode:0o600});
  }
  return duelArgs(spec,args);
}
/** Listens to the room's own output. A restarted server is followed too. */
export function observeDuel(spec,room,child,rcon){
  if(!spec||!duelGame(spec.gameSlug))return;
  const dir=folder(spec);
  function save(result){
    try{
      verify(dir,spec);
      fs.writeFileSync(path.join(dir,"pb-final.json"),JSON.stringify(result),{mode:0o600,flag:"wx"});
    }catch{console.warn("Duel room closed before the result was saved");}
  }
  if(spec.gameSlug==="supertuxkart"){
    const inner=innerPort(spec);
    const close=openRace({port:room.port,inner,names:spec.seats.map(kartSeat),track:spec.map,ready:()=>isLinuxPortBound(inner,"udp"),
      save:(winner,seconds)=>save({attempt:spec.attempt,map:spec.map,seats:spec.seats,winner,seconds:Math.ceil(seconds[winner]),
        players:[0,1].map(seat=>({score:Math.round((seconds[seat]??0)*10),kills:0,deaths:0}))})});
    child.once("exit",close);
    return;
  }
  if(spec.gameSlug==="red-eclipse"){
    const close=openEclipse({port:innerPort(spec),map:spec.map,seats:spec.seats,output:child.stdout,
      save:(winner,seconds,players)=>save({attempt:spec.attempt,map:spec.map,seats:spec.seats,winner,seconds,players})});
    child.once("exit",close);
    return;
  }
  if(spec.gameSlug==="teeworlds"){
    child.once("exit",openTee({port:innerPort(spec),seats:spec.seats,
      save:(winner,seconds,players)=>save({attempt:spec.attempt,map:spec.map,seats:spec.seats,winner,seconds,players})}));
    return;
  }
  if(spec.gameSlug==="openttd"){
    child.once("exit",openTtd({port:innerPort(spec),map:spec.map,seats:spec.seats,
      save:(winner,seconds,players)=>save({attempt:spec.attempt,map:spec.map,seats:spec.seats,winner,seconds,players})}));
    return;
  }
  if(spec.gameSlug==="hedgewars"){
    child.once("exit",openHogs({port:room.port,inner:innerPort(spec),map:spec.map,seats:spec.seats,
      judge:playBack({binary:path.join(HOGS,"hwengine"),data:hogData(),folder:dir,env:{PATH:"/usr/bin:/bin",LANG:"C.UTF-8",HOME:dir}}),
      save:(winner,seconds)=>save({attempt:spec.attempt,map:spec.map,seats:spec.seats,winner,seconds,
        players:[0,1].map(seat=>({score:seat===winner?1:0,kills:0,deaths:0}))})}));
    return;
  }
  if(spec.gameSlug==="freeciv"){
    openCiv({child,seats:spec.seats,
      save:(winner,seconds,players)=>save({attempt:spec.attempt,map:spec.map,seats:spec.seats,winner,seconds,players})});
    return;
  }
  if(spec.gameSlug==="hypersomnia"){
    child.stdout?.on("data",hyperObserver(spec.seats,
      (winner,seconds,players)=>save({attempt:spec.attempt,map:spec.map,seats:spec.seats,winner,seconds,players})));
    return;
  }
  // These print on stdout. The others print everything on stderr.
  const stream=["xonotic","luanti","0ad"].includes(spec.gameSlug)?child.stdout:child.stderr;
  if(!stream)return;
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
    save,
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
