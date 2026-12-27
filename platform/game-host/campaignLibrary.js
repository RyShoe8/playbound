import fs from "node:fs";
import path from "node:path";

/** The openly licensed campaigns. The site reads the same file for its cards, stories and checklist. */
export const library=JSON.parse(fs.readFileSync(new URL("./campaignLibrary.json",import.meta.url),"utf8"));
const home=process.env.HOME||"/var/lib/playbound-host";
const LOG_LIMIT=4*1024*1024;
const seatOf={
  // Wesnoth user names. The launcher signs in with exactly this name.
  "battle-for-wesnoth":/^[A-Za-z0-9_-]{1,20}$/,
  // One room password, repeated for each player. Only the crew receives it.
  freedoom:/^[0-9a-f]{12}$/,
  mindustry:/^[0-9a-f]{12}$/,
};
/** A room that carries on into the next mission, because the game itself does. */
export const keepsPlaying=slug=>slug==="battle-for-wesnoth"||slug==="freedoom";

export function libraryStage(spec){
  const {campaign,gameSlug,build,map,seats,attempt,from}=spec;
  const card=typeof campaign==="string"&&library.find(c=>c.key===campaign&&c.slug===gameSlug);
  const stage=card&&card.missions.find(m=>m.map===map);
  if(!stage||typeof build!=="string"||!/^\d+\.\d+(\.\d+)?$/.test(build)||!/^[a-f0-9]{32}$/.test(attempt)||
    from!==undefined&&(!Number.isSafeInteger(from)||from<0||from>10000)||
    !Array.isArray(seats)||seats.length<1||seats.length>card.max||!seats.every(s=>typeof s==="string"&&seatOf[gameSlug].test(s))||
    (gameSlug==="freedoom"?new Set(seats).size!==1:new Set(seats.map(s=>s.toLowerCase())).size!==seats.length))
    throw Error("Invalid campaign mission");
  return stage;
}
const cardOf=spec=>library.find(c=>c.key===spec.campaign);

export function libraryFolder(spec){
  libraryStage(spec);
  return spec.gameSlug==="mindustry"?path.join(home,"mindustry","pb-campaign-"+spec.attempt)
    :path.join(home,"campaigns",spec.attempt);
}
const logFile=spec=>path.join(libraryFolder(spec),"pb-log.txt");
// A room is the same room for every mission it carries on into.
const marker=spec=>JSON.stringify([spec.attempt,spec.campaign,spec.build,spec.seats]);

export function prepareLibrary(spec,args){
  const stage=libraryStage(spec),dir=libraryFolder(spec);
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  if(fs.realpathSync(dir)!==dir)throw Error("Invalid campaign directory");
  const room=path.join(dir,"pb-room.json");
  if(!fs.existsSync(room))fs.writeFileSync(room,marker(spec),{mode:0o600,flag:"wx"});
  else if(fs.realpathSync(room)!==room||fs.readFileSync(room,"utf8")!==marker(spec))throw Error("Mission changed");
  if(spec.gameSlug==="battle-for-wesnoth")return ["--log-info=server",...args];
  if(spec.gameSlug!=="freedoom")return args;
  const next=[...args];
  const iwad=next.indexOf("-iwad"),map=next.indexOf("+map");
  if(iwad<0||map<0)throw Error("Freedoom recipe changed");
  next[iwad+1]=path.join(path.dirname(next[iwad+1]),spec.campaign==="freedoom-phase-1"?"freedoom1.wad":"freedoom2.wad");
  next[map+1]=stage.map;
  // No public listing, no votes and no way in without the crew's password.
  return [...next,"+sv_maxplayers",String(spec.seats.length),"+sv_maxclients",String(spec.seats.length),
    "+sv_forcepassword","1","+sv_password",spec.seats[0],"+sv_updatemaster","0","+sv_nocallvote","1",
    "+sv_cooperative","1","+timelimit","0"];
}

const useful={
  "battle-for-wesnoth":/\t(?:started|ended) game:\t/,
  freedoom:/^\*\*\* [A-Z0-9]+: .+ \*\*\*$|^.{1,64} (?:entered|joined) the game\.$/,
};
/** Keep only the lines a result is read from, stamped with this machine's clock. */
export function libraryRecorder(spec,now=Date.now){
  const wanted=useful[spec?.gameSlug];
  if(!spec?.campaign||!wanted)return null;
  const file=logFile(spec);
  let rest="",written=0;
  return chunk=>{
    const lines=(rest+chunk).split(/\r?\n/);
    rest=lines.pop().slice(-4000);
    for(const line of lines){
      const text=line.replace(/\x1c(?:\[[^\]]*\]|.)/g,"").trimEnd().slice(0,2000);
      if(!wanted.test(text))continue;
      const row=Math.floor(now()/1000)+" "+text+"\n";
      written+=row.length;
      if(written>LOG_LIMIT)return;
      try{fs.appendFileSync(file,row,{mode:0o600});}catch{/* The mission then has no result and is replayed. */}
    }
  };
}

/** Battle starts and ends in the order the Wesnoth server printed them. */
export function wesnothLines(text){
  return text.split("\n").flatMap(line=>{
    const at=Number(/^\d+/.exec(line)?.[0]);
    const start=/\tstarted game:\t".*" \((\d+), \d+\) with: (.*?)\. Settings: map: (.*?)\tera: /.exec(line);
    if(start)return [{at,game:start[1],scenario:start[3],names:start[2].split(", ").map(n=>n.toLowerCase())}];
    const end=/\tended game:\t".*" \((\d+), \d+\) at turn: (\d+) with reason: /.exec(line);
    return end?[{at,game:end[1],ended:true,turn:Number(end[2])}]:[];
  });
}
/**
 * The game only loads a later battle after the crew wins the one before it, so
 * that is the proof of a win. Nothing follows the last battle of some
 * campaigns. The server then knows it was fought, and the crew says who won.
 */
export function readWesnoth(card,stage,rows,seats,from=0){
  const mine=new Set(stage.scenarios);
  const index=card.missions.indexOf(stage);
  const later=new Set([...card.missions.slice(index+1).flatMap(m=>m.scenarios),...(card.after??[])].filter(s=>!mine.has(s)));
  let first=null,strangers=false,over=null;
  for(let i=from;i<rows.length;i++){
    const row=rows[i];
    if(row.scenario){
      if(first&&row.game===first.game&&(card.repeat?mine.has(row.scenario):later.has(row.scenario)))
        return {value:1,seconds:Math.max(1,row.at-first.at),next:i};
      if(!mine.has(row.scenario))continue;
      if(!seats.every(s=>row.names.includes(s.toLowerCase()))){strangers=true;continue;}
      // A mission can hold several battles, and loading a save opens a new game.
      over=null;
      if(!first||first.game!==row.game)first={game:row.game,at:row.at};
    }else if(row.ended&&stage.fought&&first&&row.game===first.game)
      over={value:0,ended:true,seconds:Math.max(1,row.at-first.at),next:i+1};
  }
  if(over)return over;
  return strangers&&!first?{waiting:"names"}:null;
}
export function readFreedoom(card,stage,text,from=0){
  const rows=text.split("\n").filter(Boolean).map(line=>{
    const [,at,body]=/^(\d+) (.*)$/.exec(line)??[];
    return {at:Number(at),map:/^\*\*\* ([A-Z0-9]+): /.exec(body??"")?.[1],join:/ (?:entered|joined) the game\.$/.test(body??"")};
  });
  let start=null,last=false;
  for(let i=from;i<rows.length;i++){
    const {at,map}=rows[i];
    if(!map)continue;
    if(last&&map!==stage.through){
      if(rows.slice(0,i).some(r=>r.join))return {value:1,seconds:Math.max(1,at-start),next:i};
      start=null;
    }
    start??=at;
    last=map===stage.through;
  }
  return null;
}
export function libraryResult(spec,plainFile){
  const stage=libraryStage(spec),card=cardOf(spec);
  const same={attempt:spec.attempt,map:stage.map,seats:spec.seats,build:spec.build};
  if(spec.gameSlug==="mindustry"){
    const file=path.join(libraryFolder(spec),"pb-final.json");
    if(!plainFile(file,4096))return null;
    const body=fs.readFileSync(file,"utf8");
    if(!body.trimEnd().endsWith("}"))return null;
    const result=JSON.parse(body),target=stage.waves??1;
    if(result.map!==spec.map||result.attempt!==spec.attempt||JSON.stringify(result.seats)!==JSON.stringify(spec.seats)||
      !Number.isSafeInteger(result.seconds)||result.seconds<1||result.value!==0&&result.value!==target)throw Error("Invalid mission result");
    return {...same,seconds:result.seconds,value:result.value===target?1:0};
  }
  const file=logFile(spec);
  if(!plainFile(file,LOG_LIMIT+65536))return null;
  const text=fs.readFileSync(file,"utf8");
  const found=spec.gameSlug==="freedoom"?readFreedoom(card,stage,text,spec.from):readWesnoth(card,stage,wesnothLines(text),spec.seats,spec.from);
  return found&&{...same,...found};
}
export function removeLibrary(spec){
  const dir=libraryFolder(spec);
  if(!fs.existsSync(dir))return;
  const room=path.join(dir,"pb-room.json");
  if(fs.realpathSync(dir)!==dir||fs.realpathSync(room)!==room||fs.readFileSync(room,"utf8")!==marker(spec))throw Error("Invalid cleanup target");
  fs.rmSync(dir,{recursive:true});
}
/** Loads a campaign sector, which the server's own "host" command can't do. */
export function sectorLoader(map){
  if(!/^[a-zA-Z0-9-]{1,40}$/.test(map))throw Error("Invalid sector");
  return `js (function(){var p=Vars.content.sector("${map}");var m=p.generator.map;var r=m.applyRules(Gamemode.survival);p.planet.applyRules(r);r.winWave=0;r.waveSending=false;r.waveTimer=false;Vars.logic.reset();Vars.world.loadMap(m,r);Vars.state.rules=r;Vars.logic.play();Vars.netServer.openServer();})()`;
}
