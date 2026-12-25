// Offline evidence review. Deliberately imports no database or credit writer.
import { readFileSync, statSync } from "node:fs";
import { z } from "zod";
import { beginChapter, planFromTemplate, applyFinal, type ResultReader } from "../src/lib/events/campaign";
import { seriesReader, type Recording } from "../src/lib/events/campaignReaders";
import { seriesTemplates } from "../src/lib/events/campaignFormats";
import { fetchSeriesMatch } from "../src/lib/events/campaignProvider.server";

const key=z.string().trim().min(1).max(160);
const time=z.number().int().positive();
const input=z.object({
  game:key, edition:key, build:key, map:key, match:key, attempt:key,
  startedAfter:time, endedBy:time, region:key.optional(),
  roster:z.array(z.object({account:key,id:key,team:key,side:key,bot:z.boolean()})).min(2).max(128),
  goal:z.object({objective:key,world:key.optional(),baseline:z.number().int().optional(),target:z.number().int().optional()}).optional(),
  record:z.discriminatedUnion("kind",[
    z.object({kind:z.literal("capture"),body:z.unknown()}),
    z.object({kind:z.literal("provider"),body:z.unknown()}),
    z.object({kind:z.literal("export"),body:z.unknown()}),
    z.object({kind:z.literal("log"),body:z.string(),started:time,ended:time,attempt:key,match:key,build:key,map:key,connections:z.record(key,key)})
  ]).optional(),
}).strict();

async function check(){
  const [, ,file,option,...rest]=process.argv;
  if(!file || rest.length || (option && option!=="--lookup"))throw Error("Usage: tsx scripts/check-campaign-result.ts file.json [--lookup]");
  if(!statSync(file).isFile() || statSync(file).size>25*1024*1024)throw Error("Use a JSON file under 25 MiB");
  const b=input.parse(JSON.parse(readFileSync(file,"utf8").replace(/^\uFEFF/,"")));
  if (!!b.record === !!option)throw Error("Choose one of record or --lookup");
  const t=seriesTemplates.find(t=>t.gameSlug===b.game&&t.editions.includes(b.edition));
  if(!t)throw Error("Unknown game or edition for a series");
  const organizer=b.roster.find(p=>!p.bot);
  if(!organizer)throw Error("Expected a human participant");
  const source="series-"+b.game+"-v1";
  const identity={gameSlug:b.game,editionSlug:b.edition,build:b.build,source};
  const descriptor:ResultReader={...identity,async readFinal(){throw Error("Missing reader");}};
  const c=beginChapter(planFromTemplate({...identity,eventId:"offline-check",organizerId:organizer.id,
    template:{key:t.key,version:t.version},players:b.roster.map((p,i)=>({id:p.id,name:"Seat "+(i+1),team:p.team,bot:p.bot})),
    schedule:t.chapters.map((_,i)=>({mapId:b.map,startsAt:new Date(b.startedAfter+i*60000).toISOString()}))
  },descriptor),b.attempt,descriptor);
  const reader=seriesReader(c,b,async(match):Promise<Recording>=>{
    const r=b.record;
    if(!r)return fetchSeriesMatch(b.game,match,b.region);
    if(r.kind==="log")return {...r,connections:new Map(Object.entries(r.connections))};
    return {kind:r.kind,body:r.body};
  });
  const next=await applyFinal(c,reader,b.attempt);
  const result=next.chapters[0].evidence!;
  console.log(JSON.stringify({mode:"review only",game:b.game,edition:b.edition,matchedSeats:result.players.length,
    winner:result.winner,tickets:result.tickets,objective:result.objective,durationSeconds:result.durationSeconds,stored:false}));
}
check().catch(error=>{
  console.error(error instanceof z.ZodError ? "Invalid fields: "+error.issues.map(i=>i.path.join(".")).join(", ") :
    error instanceof SyntaxError ? "Invalid JSON" : error.message);
  process.exitCode=1;
});
