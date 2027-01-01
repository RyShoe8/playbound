import { z } from "zod";
import { gesSlug, goldenEyeRound } from "./campaignGoldenEye.server";
import { readTracker } from "./campaignTracker.server";
import { duneWinner } from "./campaignDune.server";
import { checkDuelSeats, commanderDuel, duelObservation, javaProgress } from "./campaignProgress.server";
import type { Binding } from "./campaignReaders";
import type { Round } from "./campaignFormats";

// Offline recordings and server collectors share the same reservation checks.
// A recording alone does not prove who controlled a seat or which build ran.
const key=z.string().trim().min(1).max(160);
const metadata=z.object({attempt:key,match:key,map:key,build:key,started:z.number().int().positive(),ended:z.number().int().positive()});
const file=(limit:number)=>z.string().min(4).max(limit).transform(s=>{
  const data=Buffer.from(s,"base64");
  if(data.toString("base64")!==s)throw Error("Invalid campaign recording");
  return data;
});
const tracker=metadata.extend({source:z.literal("tracker"),demo:file(24*1024*1024)}).strict();
const dune=metadata.extend({source:z.literal("cncnet"),observation:duelObservation,reports:z.array(file(90000)).length(2)}).strict();
const seat=z.number().int().min(0).max(32767);
const rescue=metadata.extend({
  source:z.literal("nmrih"),
  connections:z.array(z.object({player_id:seat,account:key}).strict()).min(2).max(8),
  events:z.array(z.discriminatedUnion("name",[
    z.object({name:z.enum(["nmrih_round_begin","extraction_begin","extraction_complete","extraction_expire"])}).strict(),
    // Source 1.1.5.0 includes this flag on the actual extraction event.
    // Entering the zone by itself still earns no credit.
    z.object({name:z.literal("player_extracted"),player_id:seat,from_zone:z.boolean().optional()}).strict(),
  ])).min(3).max(11),
}).strict();

function extraction(capture:z.infer<typeof rescue>,b:Binding,accounts:Set<string>):Round {
  const {connections,events,...meta}=capture;
  const ids=new Map(connections.map(c=>[c.player_id,c.account]));
  const end=events.at(-1)!.name;
  if(!/^nmo_[a-z0-9_-]+$/i.test(meta.map) || b.goal?.objective!=="extract" ||
      b.roster.some(p=>p.bot) || connections.length!==accounts.size || ids.size!==accounts.size ||
      new Set(ids.values()).size!==accounts.size || connections.some(p=>!accounts.has(p.account)) ||
      events[0].name!=="nmrih_round_begin" || events[1].name!=="extraction_begin" ||
      (end!=="extraction_complete" && end!=="extraction_expire"))throw Error("Incomplete extraction recording");
  const survivors=new Set<string>();
  for(const event of events.slice(2,-1)){
    if(event.name!=="player_extracted")throw Error("Unexpected extraction event");
    const account=ids.get(event.player_id);
    if(!account || survivors.has(account))throw Error("Unknown or duplicate survivor");
    survivors.add(account);
  }
  if((end==="extraction_complete")!==(survivors.size>0))throw Error("Unconfirmed extraction outcome");
  return {...meta,players:b.roster.map(({account,side,bot})=>({account,side,bot,extracted:survivors.has(account)})),
    result:{kind:"cooperative",objective:"extract",cleared:survivors.size>0}};
}

export function captureRound(game:string,b:Binding,body:unknown):Round {
  if(game===gesSlug)return goldenEyeRound(b,body);
  if(game==="minecraft")return javaProgress(b,body);
  if(game==="total-annihilation-commander-pack")return commanderDuel(b,body);
  const accounts=new Set(b.roster.map(p=>p.account));
  if(game==="project-reality-bf2"){
    const {demo,...meta}=tracker.parse(body);
    const round=readTracker(demo,accounts);
    if(round.map!==meta.map || round.started!==Math.floor(meta.started/1000)*1000)throw Error("Unrelated Tracker round");
    return {...meta,players:round.players,result:round.result};
  }
  if(game==="dune-2000"){
    if(b.roster.some(p=>p.bot) || new Set(b.roster.map(p=>p.side)).size!==2)throw Error("Expected two opposing human players");
    const {reports,observation,...meta}=dune.parse(body);
    checkDuelSeats(b,observation);
    const winner=duneWinner(reports,accounts,meta.map,meta.match);
    return {...meta,players:b.roster.map(({account,side,bot})=>({account,side,bot})),
      result:{kind:"strategy",winner:b.roster.find(p=>p.account===winner)!.side}};
  }
  if(game==="no-more-room-in-hell")return extraction(rescue.parse(body),b,accounts);
  throw Error("No capture reader for this game");
}
