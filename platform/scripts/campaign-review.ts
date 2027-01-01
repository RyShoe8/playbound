// Offline evidence review. Deliberately imports no database or credit writer.
import { advancementGoal, readRecording, readPrivateFile, rescueOrder, writeGoldenEyeOrder, writeKartOrder, writeRescueOrder } from "./campaign-files";
import { checkDayzBinding, dayzGoals } from "../src/lib/events/campaignDayZ.server";
import { gesOrder, gesSlug } from "../src/lib/events/campaignGoldenEye.server";
import { kartOrder, kartSlug } from "../src/lib/events/campaignKart.server";
import { checkFearScoreboard, checkRebornRound } from "../src/lib/events/campaignRoundLogs";
import { checkHawakeningHistory, checkHawakeningReservation, lookupHawakening } from "../src/lib/events/campaignHawakening.server";
import { checkPlanetSideCapture } from "../src/lib/events/campaignPlanetSide";
import { checkHypersomniaFinal } from "../src/lib/events/campaignHypersomnia.server";
import { checkSiegeReplay, checkSiegeRoster } from "../src/lib/events/campaignSiege";
import { checkLibreCorsa } from "../src/lib/events/campaignLibreCorsa";
import { checkZeroKDuel } from "../src/lib/events/campaignZeroK.server";
import { checkBarDuel } from "../src/lib/events/campaignBar.server";
import { checkFreecivFinal, checkOutcastFinal, checkQuake3Final, checkTeeworldsFinal } from "../src/lib/events/campaignTeamReview.server";
import { capturePlan, captureArguments } from "../src/lib/events/campaignFilePlans";
import { z } from "zod";
import { beginChapter, planFromTemplate, applyFinal, type ResultReader } from "../src/lib/events/campaign";
import { checkSeriesSides, seriesReader, type Recording } from "../src/lib/events/campaignReaders";
import { sourceMapAllowed } from "../src/lib/events/campaignHosted.server";
import { seriesTemplates } from "../src/lib/events/campaignFormats";
import { checkLookupId, fetchSeriesMatch } from "../src/lib/events/campaignProvider.server";
import { lookupPlans } from "../src/lib/events/campaignLookupPlans";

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

function checkReservation(b: z.infer<typeof input>) {
  if (b.startedAfter >= b.endedBy || !Number.isSafeInteger(b.startedAfter) || !Number.isSafeInteger(b.endedBy))
    throw Error("Provide an ordered reservation window in Unix milliseconds");
  if (new Set(b.roster.map(p => p.account)).size !== b.roster.length ||
      new Set(b.roster.map(p => p.id)).size !== b.roster.length)
    throw Error("Each seat needs a different player and account");
  if (b.roster.some(seat => seat.bot)) throw Error("Reserve linked human seats only");
  // LibreCorsa uses "driver" for every seat. Freeciv can have several
  // nations in an alliance. Neither reader assigns a team by side.
  if (b.game === "librecorsa" || (!seriesTemplates.some(t => t.gameSlug === b.game) && !lookupPlans.has(b.game))) return;
  const sides = new Map(b.roster.map(p => [p.side, p.team]));
  if (new Set(sides.values()).size !== sides.size || b.roster.some(p => sides.get(p.side) !== p.team))
    throw Error("Each side must correspond to exactly one team");
}

function preflightLookup(b: z.infer<typeof input>) {
  if (b.edition !== "official") throw Error("Expected edition official");
  if (b.game === "hawken-hawkening") return checkHawakeningReservation(b);
  checkLookupId(b.game, b.match, b.region);
  const dota = b.game === "dota-2";
  const sides = dota ? ["radiant", "dire"] : ["100", "200"];
  if (b.roster.length !== 10 || sides.some(side => b.roster.filter(p => p.side === side).length !== 5))
    throw Error("Reserve five players per side");
  if (dota && (b.map !== "dota" || b.roster.some(p => !/^[1-9]\d{0,9}$/.test(p.account) || Number(p.account) > 4294967294)))
    throw Error("Expected map dota and public numeric account IDs");
  if (!dota && !/^[1-9]\d*$/.test(b.map)) throw Error("Use a numeric League map ID");
}

// Validate the parts known before the round. Never write recorder orders here.
function preflight(b: z.infer<typeof input>) {
  checkSeriesSides(b.game,b);
  const teams = new Set(b.roster.map(p=>p.team));
  switch (b.game) {
    case "freeciv":
      if (teams.size < 2) throw Error("Reserve opposing nations or alliances");
      break;
    case "star-wars-jedi-knight-ii":
    case "quake-iii-arena":
    case "teeworlds":
      if (teams.size !== 2 || !teams.has("red") || !teams.has("blue"))
        throw Error("Use red and blue as the reserved teams");
      if (b.game === "teeworlds" && b.build !== "0.7.5") throw Error("Use Teeworlds 0.7.5");
      break;
    case "f-e-a-r-platinum":
      if (teams.size !== 2 || b.roster.some(p => !/^\d$/.test(p.side))) throw Error("Reserve two numbered Combat teams");
      break;
    case kartSlug: kartOrder(b); break;
    case gesSlug: gesOrder(b); break;
    case "no-more-room-in-hell": rescueOrder(b); break;
    case "rainbow-six-siege": checkSiegeRoster(b); break;
    case "minecraft":
      advancementGoal(b);
      if (b.goal?.target !== b.roster.length || b.goal?.baseline === undefined ||
          b.goal.baseline < 0 || b.goal.baseline > b.roster.length ||
          new Set(b.roster.map(p => p.side)).size !== 1)
        throw Error("Set a Java baseline and a target covering the whole squad");
      break;
    case "counter-strike-source":
    case "team-fortress-2": {
      const sides = b.game === "team-fortress-2" ? ["Red","Blue"] : ["CT","TERRORIST"];
      if (!sourceMapAllowed(b) || ![4,6,8].includes(b.roster.length) ||
          !sides.every(side => b.roster.filter(p => p.side === side).length === b.roster.length / 2) ||
          b.roster.some(p => !/^7656\d{13}$/.test(p.account)))
        throw Error("Reserve equal Steam teams on a supported Source map");
      break;
    }
    case "dayz":
      checkDayzBinding(b);
      if (!dayzGoals.some(goal => goal === b.goal?.objective)) throw Error("Choose a DayZ objective");
      break;
    case "hypersomnia":
      if (!b.serverPublicKey || !/^[a-f0-9]{64}$/i.test(b.serverPublicKey) || b.match !== b.attempt)
        throw Error("Pin the tournament server public key and match the attempt to the tournament name");
      if (teams.size !== 2 || b.roster.length > 10 ||
          b.roster.filter(p => p.team === b.roster[0].team).length * 2 !== b.roster.length)
        throw Error("Use two equally sized tournament teams of one to five people");
      break;
    case "battlefield-1943":
      if (b.build !== "0.4.8.14") throw Error("Use Reborn 0.4.8.14");
      if (teams.size !== 2) throw Error("Reserve both Reborn teams");
      break;
    case "swat-4-gold-edition":
      if (b.build !== "1.1" || !["mission", "rescue-civilians"].includes(b.goal?.objective ?? ""))
        throw Error("Use SWAT 4 version 1.1 with a mission or rescue-civilians objective");
      break;
    case "planetside-2":
      if (!b.goal?.world) throw Error("Provide the world and facility IDs");
      if (teams.size !== 1 || new Set(b.roster.map(p=>p.side)).size !== 1)
        throw Error("Reserve one squad on one faction");
      break;
    case "zero-k":
    case "beyond-all-reason":
    case "dune-2000":
    case "red-eclipse":
      if (b.game === "red-eclipse" && !["alpha","omega"].every(side=>b.roster.some(p=>p.side===side)))
        throw Error("Use the alpha and omega sides");
      if ((b.game === "zero-k" || b.game === "beyond-all-reason") && b.roster.some(p => !/^\d+$/.test(p.side)))
        throw Error("Provide numeric ally team IDs");
      if (b.roster.length !== 2 || b.roster[0].team === b.roster[1].team ||
          b.roster[0].side === b.roster[1].side) throw Error("Reserve two opponents for a duel");
      break;
  }
}

export async function runCampaignCheck(args: string[]): Promise<Record<string, unknown>> {
  const [file, option, ...rest] = args;
  const prepare=new Map([
    ["--prepare-kart",writeKartOrder],["--prepare-rescue",writeRescueOrder],["--prepare-goldeneye",writeGoldenEyeOrder],
  ]).get(option);
  if(!file || (option && !prepare && !["--lookup","--capture","--preflight"].includes(option)) ||
      ((option==="--lookup" || option==="--preflight") && rest.length) || (prepare && rest.length!==1))
    throw Error("Usage: tsx scripts/check-campaign-result.ts file.json [--preflight | --lookup | --prepare-rescue directory | --prepare-kart directory | --prepare-goldeneye directory | --capture files...]");
  const b=input.parse(JSON.parse(readPrivateFile(file,25*1024*1024).toString("utf8").replace(/^\uFEFF/,"")));
  if (!!b.record === !!option)throw Error("Choose exactly one input source");
  const plan = capturePlan(b.game);
  if (prepare && (!plan?.prepare || option !== "--prepare-" + plan.prepare))
    throw Error("Wrong recorder for this game");
  const lookup = lookupPlans.get(b.game);
  if (lookup && (option === "--preflight" || option === "--lookup" || option === "--capture")) {
    checkReservation(b);
    preflightLookup(b);
    if (option === "--preflight") return {
      mode: "reservation structure only", game: b.game, edition: b.edition, seats: b.roster.length,
      ...lookup, arguments: ["--lookup"], stored: false,
    };
    if (option === "--capture" && b.game !== "hawken-hawkening") throw Error("Use --lookup for this provider");
  }
  if (option === "--preflight" || (plan && (option === "--capture" || prepare))) {
    if (!plan) throw Error("No file reader for this game");
    if (!plan.editions.includes(b.edition)) throw Error("Expected edition " + plan.editions.join(" or "));
    checkReservation(b);
    preflight(b);
    const expected = captureArguments(plan);
    if (option === "--preflight") {
      return {
        mode: "reservation structure only", game: b.game, edition: b.edition, seats: b.roster.length,
        setup: plan.setup, check: plan.check, arguments: expected,
        ...(plan.prepare && { prepare: "--prepare-" + plan.prepare }), stored: false,
      };
    }
    if (!prepare && rest.length !== expected.length) throw Error("Expected --capture " + expected.join(" "));
  }
  if (b.game === "teeworlds") {
    if (b.edition !== "official" || option !== "--capture" || rest.length !== 3)
      throw Error("Provide the official Teeworlds observation, final server snapshot and team log");
    const decode = new TextDecoder("utf-8", { fatal: true });
    const observation = JSON.parse(decode.decode(readPrivateFile(rest[0], 128 * 1024)));
    const review = checkTeeworldsFinal(b, observation, readPrivateFile(rest[1], 65536),
      decode.decode(readPrivateFile(rest[2], 65536)));
    return { mode: "review only", game: b.game, edition: b.edition, ...review, stored: false };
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
    return {mode:"review only", game:b.game, edition:b.edition, ...review, stored:false};
  }
  if (b.game === "zero-k" || b.game === "beyond-all-reason") {
    if (b.edition !== "official" || option !== "--capture" || rest.length !== 2) {
      throw Error("Provide the official duel report and its .sdfz replay");
    }
    const report = readPrivateFile(rest[0], 1024 * 1024).toString("utf8");
    const replay = readPrivateFile(rest[1], 16 * 1024 * 1024);
    const review = b.game === "zero-k" ? checkZeroKDuel(b, report, replay) :
      checkBarDuel(b, JSON.parse(report), replay);
    return {mode:"review only", game:b.game, edition:b.edition, ...review, stored:false};
  }
  if (b.game==="librecorsa") {
    if (b.edition !== "official" || option !== "--capture" || rest.length !== 2 || b.record) {
      throw Error("Provide the final LibreCorsa host JSON and the independently recorded starting grid");
    }
    const read = (file: string, max: number) =>
      JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(readPrivateFile(file,max)));
    const review = checkLibreCorsa(b, read(rest[0], 4*1024*1024), read(rest[1], 65536));
    return {mode:"review only",game:b.game,edition:b.edition,...review,stored:false};
  }
  if (b.game==="hawken-hawkening") {
    if (b.edition!=="official" || !(option==="--lookup" || (option==="--capture" && rest.length===1)))
      throw Error("Use the official Hawakening client with --lookup or --capture and a pilot history page");
    const result=option==="--lookup" ? await lookupHawakening(b)
      : checkHawakeningHistory(b,JSON.parse(readPrivateFile(rest[0],1024*1024).toString("utf8")));
    return {mode:"review only",game:b.game,edition:b.edition,...result,stored:false};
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
    return {mode:"review only",game:b.game,edition:b.edition,...result,
      attemptVerified:false,mapVerified:false,buildVerified:false,finishTimeVerified:false,stored:false};
  }
  if (b.game==="planetside-2") {
    if (b.edition!=="official" || option!=="--capture" || rest.length!==1)
      throw Error("Provide one JSON array of Daybreak Census facility payloads");
    const events=JSON.parse(readPrivateFile(rest[0],64*1024).toString("utf8"));
    const result=checkPlanetSideCapture(b,events);
    return {mode:"review only",game:b.game,edition:b.edition,...result,stored:false};
  }
  if (b.game==="hypersomnia") {
    if (b.edition!=="official" || option!=="--capture" || rest.length!==2 || !b.serverPublicKey)
      throw Error("Provide a pinned serverPublicKey and --capture with the original result and signature files");
    const result=checkHypersomniaFinal(b,b.serverPublicKey,readPrivateFile(rest[0],256*1024),
      readPrivateFile(rest[1],256).toString("utf8").trim());
    return {mode:"review only",game:b.game,edition:b.edition,...result,
      signatureVerified:true,finishTimeVerified:false,buildVerified:false,stored:false};
  }
  if (b.game==="rainbow-six-siege") {
    if (b.edition!=="official" || option!=="--capture" || rest.length!==1)
      throw Error("Provide a full official Siege replay export with --capture");
    const replay=JSON.parse(readPrivateFile(rest[0],25*1024*1024).toString("utf8"));
    return {mode:"review only",game:b.game,edition:b.edition,
      ...checkSiegeReplay(b,replay),finishTimeVerified:false,stored:false};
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
    return {mode:"private staging",seats:b.roster.length,stored:false};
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
  return {mode:"review only",game:b.game,edition:b.edition,matchedSeats:result.players.length,
    winner:result.winner,tickets:result.tickets,objective:result.objective,durationSeconds:result.durationSeconds,stored:false};
}
