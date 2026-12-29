import { lstatSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import games from "../game-host/sourceRooms.json";
import { z } from "zod";
import { sourceFinal } from "../src/lib/events/campaignLogs";
import { eclipseHistory, type Binding, type Recording } from "../src/lib/events/campaignReaders";
import { kartOrder, kartSlug } from "../src/lib/events/campaignKart.server";
import { gesOrder, gesSlug } from "../src/lib/events/campaignGoldenEye.server";

type Reservation = Binding & { game:string; edition:string };

// The recording belongs to the server. The reservation is an independent
// witness. Do not infer a seat, team, window or match ID from a player's file.
export function readPrivateFile(file:string, limit:number) {
  const stat=lstatSync(file);
  if(!stat.isFile() || !stat.size || stat.size>limit)throw Error("Expected a nonempty recording within the size limit");
  const bytes=readFileSync(file);
  if(bytes.length!==stat.size)throw Error("Recording changed while reading");
  return bytes;
}

function rescueOrder(b:Reservation) {
  const ids=b.roster.map(p=>p.account);
  if(b.game!=="no-more-room-in-hell" || b.edition!=="official" || b.build!=="1.1.5.0" ||
      !/^[a-f0-9]{32}$/.test(b.attempt) || b.match!==b.attempt ||
      !b.map.startsWith("nmo_") || !games["no-more-room-in-hell"].maps.includes(b.map) ||
      b.goal?.objective!=="extract" || b.endedBy<=b.startedAfter ||
      ids.length<2 || ids.length>8 || new Set(ids).size!==ids.length ||
      new Set(b.roster.map(p=>p.id)).size!==ids.length ||
      b.roster.some(p=>p.bot || !/^7656\d{13}$/.test(p.account) ||
        p.team!==b.roster[0].team || p.side!==b.roster[0].side))
    throw Error("Use a private NMO map, a fresh match and 2–8 distinct Steam accounts on one side");
  return [b.attempt,b.map,ids.length,...ids].join("\n")+"\n";
}

export function writeRescueOrder(b:Reservation, directory:string) {
  const order=rescueOrder(b);
  if(!lstatSync(directory).isDirectory())throw Error("Choose a private staging directory");
  writeFileSync(join(directory,"pb_rescue_order.txt"),order,{flag:"wx",mode:0o600});
}

export function writeGoldenEyeOrder(b:Reservation, directory:string) {
  if(b.game!==gesSlug || b.edition!=="official" || b.endedBy<=b.startedAfter ||
      !lstatSync(directory).isDirectory()) throw Error("Choose the private GoldenEye data directory");
  const order=gesOrder(b);
  if (lstatSync(join(directory,"pb_ge_"+b.attempt+".json"),{throwIfNoEntry:false}))
    throw Error("GoldenEye attempt already recorded");
  writeFileSync(join(directory,"pb_ge_order.txt"),order,{flag:"wx",mode:0o600});
}

export function writeKartOrder(b:Reservation, directory:string) {
  if (b.game!==kartSlug || b.edition!=="official" || b.endedBy<=b.startedAfter ||
      !lstatSync(directory).isDirectory()) throw Error("Choose a private SRB2Kart luafiles directory");
  const order=kartOrder(b);
  if (lstatSync(join(directory,"pb-kart-result.txt"),{throwIfNoEntry:false})) throw Error("Start with a fresh Kart home");
  writeFileSync(join(directory,"pb-kart-order.txt"),order,{flag:"wx",mode:0o600});
}

function matchWindow(b:Reservation,[start,end]:string[]) {
  if (!/^\d+$/.test(start) || !/^\d+$/.test(end)) throw Error("Provide witnessed Unix milliseconds");
  const started=Number(start), ended=Number(end);
  if(!Number.isSafeInteger(started)||!Number.isSafeInteger(ended)||started<b.startedAfter||ended>b.endedBy||started>=ended)
    throw Error("Expected the witnessed match times in Unix milliseconds within the reservation");
  return {attempt:b.attempt,match:b.match,map:b.map,build:b.build,started,ended};
}

function json(file:string,limit:number) {
  return JSON.parse(readPrivateFile(file,limit).toString("utf8").replace(/^\uFEFF/,""));
}

function advancements(b:Reservation,files:string[]) {
  const {world,objective}=b.goal??{};
  if(!world || !objective || !/^minecraft:[a-z0-9_/-]+$/.test(objective))
    throw Error("Choose a specific Java advancement and world");
  const [before,after]=files.map(folder=>{
    const root=realpathSync(folder);
    if(!lstatSync(folder).isDirectory() || basename(root)!==world ||
        !lstatSync(join(root,"advancements")).isDirectory())throw Error("Wrong world folder");
    return join(root,"advancements");
  });
  if(before===after)throw Error("Provide independent world snapshots");
  const key=objective;
  let dataVersion:number|undefined;
  function select(root:string,uuid:string) {
    // A missing objective in a real file means no progress. An absent player
    // file could be an incomplete backup and must not erase the baseline.
    const record=json(join(root,uuid+".json"),2*1024*1024);
    if(!record || typeof record!=="object" || Array.isArray(record) || !Number.isSafeInteger(record.DataVersion) ||
       record.DataVersion<=0 || (Object.hasOwn(record,key) && !record[key]))
      throw Error("Expected a complete Java advancement file");
    dataVersion??=record.DataVersion;
    if(record.DataVersion!==dataVersion)throw Error("Java snapshot versions differ");
    return Object.hasOwn(record,key) ? record[key] : null;
  }
  const snapshots=b.roster.map(({account:uuid,bot})=>{
    if(bot || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(uuid))throw Error("Expected a Java player UUID");
    return {uuid,before:select(before,uuid),after:select(after,uuid)};
  });
  return {world,objective,snapshots};
}

export function readCaptureFiles(b:Reservation,args:string[]) {
  if(b.game===gesSlug && b.edition==="official" && args.length===1) {
    gesOrder(b);
    return json(args[0],16384);
  }
  if(b.game==="no-more-room-in-hell" && args.length===1) {
    rescueOrder(b);
    return json(args[0],8192);
  }
  const files=args.slice(2);
  const meta=matchWindow(b,args);
  if(b.game==="minecraft" && b.edition==="java" && files.length===2)
    return {...meta,source:"java-advancements",...advancements(b,files)};
  if(b.game==="total-annihilation-commander-pack" && b.edition==="open-annihilation" && files.length===2)
    return {...meta,source:"oa-replay",meta:json(files[0],1024*1024),index:json(files[1],16*1024*1024)};
  const pr=b.game==="project-reality-bf2";
  if(b.edition!=="official" || (!pr && b.game!=="dune-2000") || files.length!==(pr?1:2))
    throw Error("Unexpected recording files for this game or edition");
  return pr ? {...meta,source:"tracker",demo:readPrivateFile(files[0],18*1024*1024).toString("base64")} :
    {...meta,source:"cncnet",reports:files.map(path=>readPrivateFile(path,67500).toString("base64"))};
}

// Linux UCC 469 writes four-byte TCHAR values. A plain UTF-8 read loses the
// field separators and masks the difference between a closed and a torn log.
function tournamentText(file:string) {
  const bytes=readPrivateFile(file,4*1024*1024);
  if(bytes[1]!==0 || bytes[2]!==0 || bytes[3]!==0)
    return new TextDecoder("utf-8",{fatal:true}).decode(bytes);
  if(bytes.length%4)throw Error("Truncated UT log");
  const chunks:string[]=[];
  for(let pos=0;pos<bytes.length;){
    const codes:number[]=[];
    while(codes.length<4096 && pos<bytes.length){
      const c=bytes.readUInt32LE(pos);
      if(!c || c>0x10ffff || (c>=0xd800 && c<=0xdfff))throw Error("Invalid UT character");
      codes.push(c);
      pos+=4;
    }
    chunks.push(String.fromCodePoint(...codes));
  }
  return chunks.join("").replace(/^\uFEFF/,"");
}

// A room witness is independent of the score file. Closing a Source log
// alone does not mean a match ended or identify the players on each side.
function sourceRecording(b:Reservation,args:string[]):Recording {
  const tf=b.game==="team-fortress-2";
  const maps=tf?["koth_viaduct","koth_sawmill","koth_king"]:["de_dust2","de_inferno","de_nuke"];
  if(b.edition!=="official" || !maps.includes(b.map) || args.length!==2)
    throw Error("Provide a final score segment and a room witness for a campaign map");
  const witness=z.object({
    game:z.literal(b.game),map:z.literal(b.map),build:z.literal(b.build),attempt:z.literal(b.attempt),match:z.literal(b.match),
    started:z.number().int().positive(),ended:z.number().int().positive(),completed:z.literal(true),
    slots:z.array(z.object({slot:z.number().int().min(1).max(128),account:z.string().regex(/^7656\d{13}$/),
      side:z.string(),bot:z.literal(false)})).min(4).max(8)
  }).parse(json(args[1],8192));
  const meta=matchWindow(b,[String(witness.started),String(witness.ended)]);
  const slots=witness.slots;
  const connections=new Map(slots.map(p=>[String(p.slot),p.account]));
  if(slots.length!==b.roster.length || connections.size!==slots.length ||
    new Set(connections.values()).size!==slots.length ||
    slots.filter(p=>p.side===slots[0].side).length!==slots.length/2 ||
    slots.some(p=>!b.roster.some(seat=>!seat.bot && seat.account===p.account && seat.side===p.side)))
    throw Error("Expected two equal teams with the reserved Steam accounts");
  const body=readPrivateFile(args[0],2048).toString("utf8");
  const [x,y]=sourceFinal(b.game,b,body).values();
  if(tf ? Math.max(x,y)!==2 || x===y : x+y!==15)
    throw Error("Expected the final round limit for the campaign map");
  return {kind:"log",...meta,body,connections};
}

export function readRecording(b:Reservation,args:string[]):Recording {
  if(b.game==="team-fortress-2" || b.game==="counter-strike-source")return sourceRecording(b,args);
  if(b.game==="red-eclipse"){
    if(b.edition!=="official" || args.length!==1)throw Error("Provide one Red Eclipse server history file");
    return {kind:"provider",body:eclipseHistory(b,json(args[0],4*1024*1024))};
  }
  const ut=b.game==="unreal-tournament";
  const swat=b.game==="swat-4-gold-edition";
  const kart=b.game===kartSlug;
  if(b.game==="dayz"){
    if(b.edition!=="official" || args.length!==3 || !/\.adm$/i.test(args[2]))
      throw Error("Provide the start, end and one closed DayZ .ADM segment");
    return {kind:"log",...matchWindow(b,args),body:new TextDecoder("utf-8",{fatal:true}).decode(readPrivateFile(args[2],1024*1024)),
      connections:new Map<string,string>()};
  }
  if(!ut && !swat && !kart && b.game!=="star-wars-jedi-knight-jedi-academy")return {kind:"capture",body:readCaptureFiles(b,args)};
  if(b.edition!=="official" || args.length!==4)throw Error("Provide a closed game log and the independent slot map");
  const meta=matchWindow(b,args);
  if(kart && /\.lmp$/i.test(args[2]))throw Error("Use the dedicated Kart results file. Client replays cannot verify a race.");
  const slots=json(args[3],4096);
  const linkedSlots = ut || swat || kart;
  const slot = linkedSlots ? /^(0|[1-9]\d{0,4})$/ : /^([0-9]|[12]\d|3[01])$/;
  if(!slots || typeof slots!=="object" || Array.isArray(slots) ||
     Object.entries(slots).some(([key,value])=>!slot.test(key) || typeof value!=="string" ||
       !(linkedSlots ? b.roster.some(p=>p.account===value) : /^[a-f0-9]{32}$/i.test(value))))throw Error("Invalid slot map");
  return {kind:"log",...meta,body:ut?tournamentText(args[2]):readPrivateFile(args[2],kart?2048:1024*1024).toString("utf8"),
    connections:new Map(Object.entries<string>(slots))};
}
