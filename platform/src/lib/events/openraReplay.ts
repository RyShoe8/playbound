import type {FileHandle} from "node:fs/promises";
import {createHash} from "node:crypto";
import {z} from "zod";
import type {Evidence,ResultReader} from "./campaign";

// Server worker only. See OpenRA release-20250330 FileFormats/ReplayMetadata.cs,
// GameInformation.cs, FieldSaver.cs and Traits/World/CreateMapPlayers.cs.
// Only a closed, host-owned recording and the host's authenticated lobby snapshot
// are inputs. Never expose a file path or accept result metadata from a client.
export const openRaBuild = {
  gameSlug:"openra",editionSlug:"official",build:"release-20250330",source:"openra-server-replay-v1",
} as const;
const openRaGame={...openRaBuild,mod:"ra"};
export type ReplayGame={gameSlug:string;editionSlug:string;build:string;source:string;mod:string};

const identifier=z.string().trim().min(1).max(160);
const binding=z.object({
  attempt:identifier, mapId:z.string().regex(/^[a-f0-9]{40}$/),
  startedAt:z.string().datetime({offset:true}), closedAt:z.string().datetime({offset:true}),
  players:z.array(z.object({
    id:identifier,team:identifier,teamNumber:z.number().int().positive(),
    clientIndex:z.number().int().nonnegative(),fingerprint:identifier,
  })).min(2).max(128)
});
export type OpenRaLobby = z.infer<typeof binding>;

const maxInfo = 100*1024;
function invalid():never { throw Error("Invalid or incomplete OpenRA server recording"); }

// Read only the footer, even for multi-hour games. Framing is signed little
// endian and dataLength includes the 4-byte UTF-8 byte count.
async function readMetadata(file:FileHandle) {
  const before=await file.stat();
  if(!before.isFile() || before.size<=20)invalid();
  const bytes=Buffer.alloc(Math.min(before.size,maxInfo+20));
  const {bytesRead}=await file.read(bytes,0,bytes.length,before.size-bytes.length);
  const after=await file.stat();
  if(bytesRead!==bytes.length || before.size!==after.size || before.mtimeMs!==after.mtimeMs)invalid();
  return unframe(bytes,before.size);
}

function unframe(bytes:Buffer,size=bytes.length){
  if(size<=20 || bytes.length<=20)invalid();
  const length=bytes.readInt32LE(bytes.length-8)-4;
  const at=bytes.length-length-20;
  if(length<=0 || length>maxInfo || size<=length+20 || at<0 ||
    bytes.readInt32LE(bytes.length-4)!==-2 || bytes.readInt32LE(at)!==-1 ||
    bytes.readInt32LE(at+4)!==1 || bytes.readInt32LE(at+8)!==length)invalid();
  return bytes.subarray(at+12,at+12+length);
}

// This writer uses a flat Root followed by numbered Player blocks. Refuse
// unexpected nesting or duplicate fields instead of guessing at MiniYaml.
function decode(data:Buffer) {
  const sections:Map<string,string>[]=[];
  for(const line of new TextDecoder("utf-8",{fatal:true}).decode(data).split(/\r?\n/)){
    if(!line.trim())continue;
    if(line.trimEnd()===(sections.length?"Player@"+(sections.length-1)+":":"Root:")){
      if(sections.length>=129)invalid();
      sections.push(new Map());
      continue;
    }
    const field=/^\t([a-zA-Z][a-zA-Z0-9]*):[ ]?(.*)$/.exec(line);
    const current=sections.at(-1);
    if(!field || !current || current.has(field[1]))invalid();
    current.set(field[1],field[2]);
  }
  if(sections.length<3)invalid();
  return sections;
}

function utc(raw?:string){
  const m=/^(\d{4}-\d{2}-\d{2}) (\d\d)-(\d\d)-(\d\d)$/.exec(raw||"");
  if(!m)invalid();
  const iso=m[1]+"T"+m[2]+":"+m[3]+":"+m[4]+".000Z";
  const ms=Date.parse(iso);
  if(!Number.isFinite(ms) || new Date(ms).toISOString()!==iso)invalid();
  return ms;
}

export function openRaReader(snapshot:OpenRaLobby,recording:FileHandle):ResultReader {
  return readerForLobby(snapshot,()=>readMetadata(recording));
}

function readerForLobby(snapshot:OpenRaLobby,read:()=>Promise<Buffer>,duel=false,{mod,...game}:ReplayGame=openRaGame):ResultReader {
  const lobby=binding.parse(snapshot);
  return {...game,async readFinal(attempt:string):Promise<Evidence>{
    if(attempt!==lobby.attempt)throw Error("OpenRA attempt changed");
    const bytes=await read();
    const [root,...slots]=decode(bytes);
    if(root.get("Mod")!==mod || root.get("Version")!==game.build || root.get("MapUid")!==lobby.mapId)
      throw Error("OpenRA build or map mismatch");
    const start=utc(root.get("StartTimeUtc")),end=utc(root.get("EndTimeUtc"));
    // OpenRA writes UTC timestamps with one-second precision. Use the last
    // decision, not time users spent on the game-over screen, for play time.
    if(Math.abs(start-Date.parse(lobby.startedAt))>=1000 || end> Date.parse(lobby.closedAt) ||
       end<=start || end-start>86400000)invalid();
    const roster=lobby.players;
    const numbers=new Map(roster.map(p=>[p.teamNumber,p.team]));
    if(slots.length!==roster.length || numbers.size<2 || new Set(numbers.values()).size!==numbers.size ||
       roster.some(p=>numbers.get(p.teamNumber)!==p.team) ||
       (["id","fingerprint","clientIndex"] as const).some(k=>new Set(roster.map(p=>p[k])).size!==roster.length))
      throw Error("Ambiguous OpenRA roster");
    const seen=new Set<string>(),winners=new Set<string>();
    let decision=start;
    const players=slots.map((slot):Evidence["players"][number]=>{
      const player=roster.find(p=>String(p.clientIndex)===slot.get("ClientIndex"));
      if(!player || seen.has(player.id) || slot.get("IsHuman")!=="True" || slot.get("IsBot")!=="False" ||
         slot.get("Fingerprint")!==player.fingerprint || (!duel && slot.get("Team")!==String(player.teamNumber)))
        throw Error("OpenRA player or team mismatch");
      seen.add(player.id);
      const outcome=slot.get("Outcome");
      if(outcome!=="Won" && outcome!=="Lost")invalid();
      const when=utc(slot.get("OutcomeTimestampUtc"));
      if(when<start || when>end)invalid();
      decision=Math.max(decision,when);
      if(outcome==="Won")winners.add(player.team);
      // A winning side may have lost a teammate before victory. Never infer
      // individual kills, losses, or points from the team result.
      return {id:player.id,team:player.team,outcome,decisionSeconds:(when-start)/1000};
    });
    if(winners.size!==1 || decision<=start ||
       slots.some(p=>p.get("Outcome")==="Won" && utc(p.get("OutcomeTimestampUtc"))!==decision))invalid();
    return {...game,attempt,mapId:lobby.mapId,players,winner:[...winners][0],
      matchId:createHash("sha256").update(bytes).digest("hex"),
      durationSeconds:(decision-start)/1000,finishedAt:new Date(decision).toISOString()};
  }};
}

const duelReport=z.object({
  players:z.array(z.object({profile:z.number().int().positive(),fingerprint:identifier,clientIndex:z.number().int().nonnegative()})).min(2).max(256),
  tail:z.string().max(136564).regex(/^[A-Za-z0-9+/]+={0,2}$/)
});

// A stock 1v1 uses team zero for BOTH unaffiliated players. Bind server
// connection indexes to authenticated OpenRA profiles before decoding the result.
export function duelReader(report:unknown,attempt:string,mapId:string,roster:{id:string;team:string;profile:number}[],started:number,closed:number,game?:ReplayGame){
  const {players,tail}=duelReport.parse(report);
  const bytes=unframe(Buffer.from(tail,"base64"));
  const [root,...slots]=decode(bytes);
  const start=utc(root.get("StartTimeUtc"));
  const teams=slots.map(s=>s.get("Team"));
  if(start<started-1000 || slots.length!==2 || roster.length!==2 || roster[0].profile===roster[1].profile ||
    teams.some(t=>!/^\d+$/.test(t??"")) || (teams[0]!=="0" && teams[0]===teams[1]))invalid();
  const bound=roster.map((member,i)=>{
    const matches=players.filter(p=>p.profile===member.profile && slots.some(s=>
      s.get("ClientIndex")===String(p.clientIndex) && s.get("Fingerprint")===p.fingerprint));
    if(matches.length!==1)throw Error("OpenRA profile did not authenticate");
    return {...member,teamNumber:i+1,clientIndex:matches[0].clientIndex,fingerprint:matches[0].fingerprint};
  });
  return readerForLobby({attempt,mapId,players:bound,startedAt:new Date(start).toISOString(),closedAt:new Date(closed).toISOString()},async()=>bytes,true,game);
}
