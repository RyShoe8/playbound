import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {sectorInput} from "./campaignSector.js";
import {openCurry} from "./campaignCurry.js";
import {innerPort} from "./campaignDuels.js";
import {HURRY_BUILD} from "./hurryUpdates.js";

const read=name=>JSON.parse(fs.readFileSync(new URL(name,import.meta.url),"utf8"));
const routes=read("./campaignRoutes.json");
const pk3=Buffer.from(read("./campaignTracker.json").pk3,"base64");
const bzip=process.env.PLAYBOUND_BZIP2||"/usr/bin/bzip2";
const root=process.env.HOME||"/var/lib/playbound-host";
const games=process.env.GAME_HOST_GAMES_DIR||"/opt/playbound-host/games";
// Revalidate changed installations before advertising or launching them.
const pins={
  "battle-for-wesnoth":{"wesnothd":"1c45a49f2522806b87a2b4cca6777fe130f2e6ff8ce26e4246631f247b58fd23"},
  "mindustry":{"server-release.jar":"426719062d280a3c5cef02a203ea37d708b829873ea8055877932e10a651839d"},
  "freedoom":{"zandronum-server":"bd965cd2bcb663a2b96a91dac5550c013e2f1061993bbef6324574347f0aa9a9",
    "zandronum.pk3":"b7065624305ee960d4a7683ab916b7de826abfe3e7b871001179057b9123a280",
    "freedoom1.wad":"5920dd3f11264075dd1488e57b2617c89da71a425491306718c181de3ecdc8cd",
    "freedoom2.wad":"5a9315fb7dedac6d11b42034d15b7f6828826b94c84c14078087fa4c97d88474"},
};
const checked=new Map();
// Both reviewed builds of the kitchen server behave the same here.
function kitchenReady(){
  const dir=path.join(games,"hurry-curry"),file=path.join(dir,"hurrycurry-server"),st=fs.statSync(file);
  const build=[HURRY_BUILD.binary,HURRY_BUILD.legacyBinary].find(row=>row.bytes===st.size);
  const maps=Object.values(routes).filter(r=>r.slug==="hurry-curry").flatMap(r=>r.maps);
  if(!build||!st.isFile()||!maps.every(map=>fs.statSync(path.join(dir,"data","maps",map+".yaml")).isFile()))return false;
  const stamp=[st.ino,st.size,st.ctimeMs].join("/");
  if(checked.get(file)?.stamp!==stamp)
    checked.set(file,{stamp,valid:createHash("sha256").update(fs.readFileSync(file)).digest("hex")===build.sha256});
  return checked.get(file).valid;
}
function installed(slug) {
  try {
    if(slug==="hurry-curry")return kitchenReady();
    if(slug==="battle-for-wesnoth")fs.accessSync(bzip,fs.constants.X_OK);
    return Object.entries(pins[slug]).every(([name,pin])=>{
      const file=path.join(games,slug,name);
      const st=fs.statSync(file);
      const stamp=[st.ino,st.size,st.ctimeMs].join("/");
      if(!st.isFile()||st.size>100*1024*1024)return false;
      if(checked.get(file)?.stamp!==stamp)
        checked.set(file,{stamp,valid:createHash("sha256").update(fs.readFileSync(file)).digest("hex")===pin});
      return checked.get(file).valid;
    });
  }catch{return false;}
}
export function verifiedRoutes(){
  // Every route is open unless the host names the ones it allows.
  const listed=process.env.PLAYBOUND_VERIFIED_CAMPAIGNS;
  const allowed=listed===undefined?null:new Set(listed.split(",").map(s=>s.trim()));
  return Object.keys(routes).filter(key=>(!allowed||allowed.has(key))&&installed(routes[key].slug));
}
export function checkRoute(spec){
  const {route,stage,gameSlug,map,attempt,seats,build}=spec;
  const r=typeof route==="string"&&Object.hasOwn(routes,route)&&routes[route];
  if(!r||r.slug!==gameSlug||r.build!==build||!Number.isInteger(stage)||stage<0||stage>=r.maps.length||
    r.maps[stage]!==map||typeof attempt!=="string"||!/^[a-f0-9]{32}$/.test(attempt)||
    !Array.isArray(seats)||seats.length!==r.seats||new Set(seats).size!==r.seats||
    !seats.every(s=>typeof s==="string"&&/^[a-f0-9]{12}$/.test(s)))throw Error("Invalid campaign route or roster");
  return r;
}
export function sectorStartup(spec,port){
  checkRoute(spec);
  if(spec.gameSlug!=="mindustry")throw Error("Not a sector");
  return sectorInput(spec,port);
}
function identity({attempt,route,stage,map,seats,build}){
  return {attempt,route,stage,map,seats,build};
}
function folder(spec){
  checkRoute(spec);
  return spec.gameSlug==="mindustry"?path.join(root,"mindustry","pb-campaign-"+spec.attempt):path.join(root,"campaigns",spec.attempt);
}
function privateFile(dir,name,data){
  const file=path.join(dir,name);
  if(!fs.existsSync(file))fs.writeFileSync(file,data,{flag:"wx",mode:0o600});
  else if(fs.realpathSync(file)!==file||!fs.readFileSync(file).equals(Buffer.from(data)))throw Error("Changed campaign file");
  return file;
}
function verify(dir,spec){
  const marker=path.join(dir,"pb-room.json");
  if(fs.realpathSync(dir)!==dir||fs.realpathSync(marker)!==marker||
    fs.readFileSync(marker,"utf8")!==JSON.stringify(identity(spec)))throw Error("Campaign room mismatch");
}
export function removeRoute(spec){
  const dir=folder(spec);
  if(!fs.existsSync(dir))return;
  verify(dir,spec);
  fs.rmSync(dir,{recursive:true});
}
export function prepareRoute(spec,args){
  const dir=folder(spec);
  if(!verifiedRoutes().includes(spec.route))throw Error("Campaign build or route has not been verified");
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  if(fs.realpathSync(dir)!==dir)throw Error("Invalid room");
  privateFile(dir,"pb-room.json",JSON.stringify(identity(spec)));
  if(spec.gameSlug==="mindustry")return args;
  if(spec.gameSlug==="freedoom"){
    const wad=spec.route==="coop-first-freedoom"?"freedoom1.wad":"freedoom2.wad";
    if(!args.includes("-host")||!args.includes("-port"))throw Error("Requires Zandronum");
    return ["-host","-port",args[args.indexOf("-port")+1],"-iwad",path.join(games,"freedoom",wad),
      "-file",privateFile(dir,"pbcrew.pk3",pk3),"+sv_hostname","PlayBound campaign","+sv_updatemaster","0",
      "+sv_broadcast","0","+sv_nocallvote","1","+sv_maxplayers","2","+sv_maxclients","2","+map",spec.map];
  }
  if(spec.gameSlug==="hurry-curry"){
    if(!args.includes("--listen")||!args.includes("--data-dir"))throw Error("Requires the Hurry Curry server");
    // The players reach it through the door in campaignCurry.js.
    return ["--listen","127.0.0.1:"+innerPort(spec),"--server-name","PlayBound campaign","--data-dir",args[args.indexOf("--data-dir")+1],
      "--skip-voting","--inactivity-timeout","900"];
  }
  if(!args.includes("-p"))throw Error("Requires wesnothd");
  return ["-c",privateFile(dir,"wesnothd.cfg",wesnothRoomConfig(dir)),"-p",args[args.indexOf("-p")+1]];
}

// Match standard multiplayer (install.sh). The exact route build identifies
// the verified server binary and replay format, independently of client patches.
export function wesnothRoomConfig(dir){
  return ['versions_accepted="1.18.*"','save_replays=yes','replay_save_path="'+dir+'/"',
    'fifo_path="'+dir+'/socket"','connections_allowed_per_ip=6',''].join("\n");
}

// A process exit or a change of map by itself is never a completion.
export function doomObserver(spec,save){
  checkRoute(spec);
  const next=spec.map.slice(0,-1)+(spec.stage+2);
  const stats=new Map();
  let pending="",inLevel=false,done=false;
  return buf=>{
    const lines=(pending+String(buf)).split(/\r?\n/);
    pending=lines.pop();
    if(pending.length>8192)pending="invalid";
    for(const line of lines){
      if(done)return;
      const level=/^\*\*\* (E1M[1-4]|MAP0[1-4]): .+ \*\*\*$/.exec(line);
      if(level){
        if(inLevel&&level[1]===next&&stats.size===spec.seats.length){
          const rows=spec.seats.map(s=>stats.get(s));
          done=true;
          save({...identity(spec),stats:rows,value:1,seconds:Math.max(...rows.map(r=>r[2]))});
        }
        stats.clear();inLevel=level[1]===spec.map;
      }
      const m=/^PB-CREW-EXIT PB([a-f0-9]{12}) (\d{1,6}) (\d{1,6}) ([1-9]\d{0,4})$/.exec(line);
      if(inLevel&&m&&spec.seats.includes(m[1]))stats.set(m[1],m.slice(2).map(Number));
    }
  };
}
/** Follows the running server. A restarted one is followed too. */
export function observeRoute(spec,room,child){
  const stream=child.stdout;
  if(spec?.route && spec.gameSlug==="freedoom"){
    const dir=folder(spec);
    stream?.on("data",doomObserver(spec,result=>{
      try{verify(dir,spec);privateFile(dir,"pb-final.json",JSON.stringify(result));}
      catch{console.warn("Campaign room closed before the tally was saved");}
    }));
  }
  if(spec?.route && spec.gameSlug==="hurry-curry"){
    const dir=folder(spec);
    child.once("exit",openCurry({port:room.port,inner:innerPort(spec),map:spec.map,seats:spec.seats,save:(seconds,stats)=>{
      try{verify(dir,spec);privateFile(dir,"pb-final.json",JSON.stringify({...identity(spec),stats,value:1,seconds}));}
      catch{console.warn("Campaign room closed before the tally was saved");}
    }}));
  }
}
export function wesnothReport(spec,wml,seconds){
  checkRoute(spec);
  // Only inspect the server's last appended command stream. A loaded save can include old replays.
  const start=wml.lastIndexOf("[replay]");
  if(start<0||!wml.trimEnd().endsWith("[/replay]"))return null;
  const stream=wml.slice(start);
  const rows=[...stream.matchAll(/^\s*pb_crew_v1="([a-zA-Z0-9_,.|\-]{1,512})"\s*$/gm)];
  if(rows.length!==1)return null;
  const before=stream.slice(0,rows[0].index).trimEnd();
  if(!before.endsWith("[input]"))return null;
  const [map,ordinal,outcome,...players]=rows[0][1].split("|");
  if(map!==spec.map || (map==="WC_II_4p"&&Number(ordinal)!==spec.stage+1)||
      !["victory","defeat"].includes(outcome)||players.length!==spec.seats.length)return null;
  const stats=spec.seats.map(seat=>players.find(s=>s.startsWith("PB"+seat+","))?.split(",").slice(1));
  if(!stats.every(row=>row?.length===3&&row.every(n=>/^\d{1,6}$/.test(n))))return null;
  return {...identity(spec),seconds,value:Number(outcome==="victory"),stats:stats.map(row=>row.map(Number))};
}
const unzip=promisify(execFile);
export async function routeResult(spec,plainFile){
  const dir=folder(spec);
  if(!fs.existsSync(dir))return null;
  verify(dir,spec);
  const file=path.join(dir,"pb-final.json");
  if(spec.gameSlug==="battle-for-wesnoth"&&!fs.existsSync(file)){
    const began=fs.statSync(path.join(dir,"pb-room.json")).mtimeMs;
    for(const name of fs.readdirSync(dir).filter(n=>n.endsWith(".bz2")).slice(-8)){
      const replay=path.join(dir,name);
      if(!plainFile(replay,16*1024*1024))continue;
      let contents;
      try{
        contents=(await unzip(bzip,["-dc",replay],{timeout:4000,maxBuffer:48*1024*1024})).stdout;
      }catch{continue;} // still being written
      const result=wesnothReport(spec,contents,Math.max(1,Math.ceil((fs.statSync(replay).mtimeMs-began)/1000)));
      if(result){privateFile(dir,"pb-final.json",JSON.stringify(result));break;}
    }
  }
  if(!plainFile(file,4096))return null;
  const data=fs.readFileSync(file,"utf8");
  if(!data.trimEnd().endsWith("}"))return null;
  const report=JSON.parse(data);
  for(const k of ["attempt","route","stage","map","seats"])
    if(JSON.stringify(report[k])!==JSON.stringify(spec[k]))throw Error("Wrong mission report");
  if(![0,1].includes(report.value)||!Number.isSafeInteger(report.seconds)||report.seconds<1||report.seconds>10800||
    !Array.isArray(report.stats)||report.stats.length!==spec.seats.length||
    !report.stats.every(row=>Array.isArray(row)&&row.length===3&&row.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000)))
    throw Error("Invalid campaign tally");
  return {...report,build:spec.build};
}
