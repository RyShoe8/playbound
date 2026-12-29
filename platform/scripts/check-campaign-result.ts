// Offline evidence review. Deliberately imports no database or credit writer.
import { readRecording, readPrivateFile, writeGoldenEyeOrder, writeKartOrder, writeRescueOrder } from "./campaign-files";
import { checkSiegeReplay } from "../src/lib/events/campaignSiege";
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
  const prepare=new Map([
    ["--prepare-kart",writeKartOrder],["--prepare-rescue",writeRescueOrder],["--prepare-goldeneye",writeGoldenEyeOrder],
  ]).get(option);
  if(!file || (option && !prepare && !["--lookup","--capture"].includes(option)) ||
      (option==="--lookup" && rest.length) || (prepare && rest.length!==1))
    throw Error("Usage: tsx scripts/check-campaign-result.ts file.json [--lookup | --prepare-rescue directory | --prepare-kart directory | --prepare-goldeneye directory | --capture files...]");
  const b=input.parse(JSON.parse(readPrivateFile(file,25*1024*1024).toString("utf8").replace(/^\uFEFF/,"")));
  if (!!b.record === !!option)throw Error("Choose exactly one input source");
  if (b.game==="rainbow-six-siege") {
    if (b.edition!=="official" || option!=="--capture" || rest.length!==1)
      throw Error("Provide a full official Siege replay export with --capture");
    const replay=JSON.parse(readPrivateFile(rest[0],25*1024*1024).toString("utf8"));
    console.log(JSON.stringify({mode:"review only",game:b.game,edition:b.edition,
      ...checkSiegeReplay(b,replay),finishTimeVerified:false,stored:false}));
    return;
  }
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
  if(prepare){
    prepare(b,rest[0]);
    console.log(JSON.stringify({mode:"private staging",seats:b.roster.length,stored:false}));
    return;
  }
  const reader=seriesReader(c,b,async(match):Promise<Recording>=>{
    if(option==="--capture")return readRecording(b,rest);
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
