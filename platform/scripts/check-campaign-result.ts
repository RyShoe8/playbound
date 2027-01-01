// Offline evidence review. Deliberately imports no database or credit writer.
import { readRecording, readPrivateFile, writeGoldenEyeOrder, writeKartOrder, writeRescueOrder } from "./campaign-files";
import { checkFearScoreboard, checkRebornRound } from "../src/lib/events/campaignRoundLogs";
import { checkHawakeningHistory, lookupHawakening } from "../src/lib/events/campaignHawakening.server";
import { checkPlanetSideCapture } from "../src/lib/events/campaignPlanetSide";
import { checkHypersomniaFinal } from "../src/lib/events/campaignHypersomnia.server";
import { checkSiegeReplay } from "../src/lib/events/campaignSiege";
import { checkLibreCorsa } from "../src/lib/events/campaignLibreCorsa";
import { checkZeroKDuel } from "../src/lib/events/campaignZeroK.server";
import { checkBarDuel } from "../src/lib/events/campaignBar.server";
import { checkFreecivFinal, checkOutcastFinal, checkQuake3Final, checkTeeworldsFinal } from "../src/lib/events/campaignTeamReview.server";
import { z } from "zod";
import { beginChapter, planFromTemplate, applyFinal, type ResultReader } from "../src/lib/events/campaign";
import { seriesReader, type Recording } from "../src/lib/events/campaignReaders";
import { seriesTemplates } from "../src/lib/events/campaignFormats";
import { fetchSeriesMatch } from "../src/lib/events/campaignProvider.server";

const key=z.string().trim().min(1).max(160);
const time=z.number().int().positive();
const input=z.object({
  game:key, edition:key, build:key, map:key, match:key, attempt:key,
  startedAfter:time, endedBy:time, region:key.optional(), serverPublicKey:key.optional(),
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
  if (b.game === "teeworlds") {
    if (b.edition !== "official" || option !== "--capture" || rest.length !== 3)
      throw Error("Provide the official Teeworlds observation, final server snapshot and team log");
    const decode = new TextDecoder("utf-8", { fatal: true });
    const observation = JSON.parse(decode.decode(readPrivateFile(rest[0], 128 * 1024)));
    const review = checkTeeworldsFinal(b, observation, readPrivateFile(rest[1], 65536),
      decode.decode(readPrivateFile(rest[2], 65536)));
    console.log(JSON.stringify({ mode: "review only", game: b.game, edition: b.edition, ...review, stored: false }));
    return;
  }
  if (b.game === "freeciv" || b.game === "star-wars-jedi-knight-ii" || b.game === "quake-iii-arena") {
    const outcast = b.game === "star-wars-jedi-knight-ii";
    if ((b.edition !== "official" && !(outcast && b.edition === "jk2mv")) ||
        option !== "--capture" || rest.length !== 2) throw Error("Provide the room observation and final report");
    const decode = new TextDecoder("utf-8", { fatal: true });
    const observation = JSON.parse(decode.decode(readPrivateFile(rest[0], 128 * 1024)));
    const report = decode.decode(readPrivateFile(rest[1], 1024 * 1024));
    const review = b.game === "freeciv" ? checkFreecivFinal(b, observation, JSON.parse(report)) :
      (outcast ? checkOutcastFinal : checkQuake3Final)(b, observation, report);
    console.log(JSON.stringify({mode:"review only", game:b.game, edition:b.edition, ...review, stored:false}));
    return;
  }
  if (b.game === "zero-k" || b.game === "beyond-all-reason") {
    if (b.edition !== "official" || option !== "--capture" || rest.length !== 2) {
      throw Error("Provide the official duel report and its .sdfz replay");
    }
    const report = readPrivateFile(rest[0], 1024 * 1024).toString("utf8");
    const replay = readPrivateFile(rest[1], 16 * 1024 * 1024);
    const review = b.game === "zero-k" ? checkZeroKDuel(b, report, replay) :
      checkBarDuel(b, JSON.parse(report), replay);
    console.log(JSON.stringify({mode:"review only", game:b.game, edition:b.edition, ...review, stored:false}));
    return;
  }
  if (b.game==="librecorsa") {
    if (b.edition !== "official" || option !== "--capture" || rest.length !== 2 || b.record) {
      throw Error("Provide the final LibreCorsa host JSON and the independently recorded starting grid");
    }
    const read = (file: string, max: number) =>
      JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(readPrivateFile(file,max)));
    const review = checkLibreCorsa(b, read(rest[0], 4*1024*1024), read(rest[1], 65536));
    console.log(JSON.stringify({mode:"review only",game:b.game,edition:b.edition,...review,stored:false}));
    return;
  }
  if (b.game==="hawken-hawkening") {
    if (b.edition!=="official" || !(option==="--lookup" || (option==="--capture" && rest.length===1)))
      throw Error("Use the official Hawakening client with --lookup or --capture and a pilot history page");
    const result=option==="--lookup" ? await lookupHawakening(b)
      : checkHawakeningHistory(b,JSON.parse(readPrivateFile(rest[0],1024*1024).toString("utf8")));
    console.log(JSON.stringify({mode:"review only",game:b.game,edition:b.edition,...result,stored:false}));
    return;
  }
  if (b.game==="battlefield-1943" || b.game==="f-e-a-r-platinum") {
    const reborn=b.game==="battlefield-1943";
    if (option!=="--capture" || (reborn
      ? b.edition!=="reborn" || b.build!=="0.4.8.14" || rest.length!==2
      : b.edition!=="fear-evo-combat-evolved" || rest.length!==1))
      throw Error("Use Reborn 0.4.8.14 with a round excerpt and name map, or Combat Evolved with a scoreboard");
    const text=new TextDecoder("utf-8",{fatal:true}).decode(readPrivateFile(rest[0],256*1024));
    const result=reborn
      ? checkRebornRound(b,text,JSON.parse(readPrivateFile(rest[1],32*1024).toString("utf8")))
      : checkFearScoreboard(b,text);
    console.log(JSON.stringify({mode:"review only",game:b.game,edition:b.edition,...result,
      attemptVerified:false,mapVerified:false,buildVerified:false,finishTimeVerified:false,stored:false}));
    return;
  }
  if (b.game==="planetside-2") {
    if (b.edition!=="official" || option!=="--capture" || rest.length!==1)
      throw Error("Provide one JSON array of Daybreak Census facility payloads");
    const events=JSON.parse(readPrivateFile(rest[0],64*1024).toString("utf8"));
    const result=checkPlanetSideCapture(b,events);
    console.log(JSON.stringify({mode:"review only",game:b.game,edition:b.edition,...result,stored:false}));
    return;
  }
  if (b.game==="hypersomnia") {
    if (b.edition!=="official" || option!=="--capture" || rest.length!==2 || !b.serverPublicKey)
      throw Error("Provide a pinned serverPublicKey and --capture with the original result and signature files");
    const result=checkHypersomniaFinal(b,b.serverPublicKey,readPrivateFile(rest[0],256*1024),
      readPrivateFile(rest[1],256).toString("utf8").trim());
    console.log(JSON.stringify({mode:"review only",game:b.game,edition:b.edition,...result,
      signatureVerified:true,finishTimeVerified:false,buildVerified:false,stored:false}));
    return;
  }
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
