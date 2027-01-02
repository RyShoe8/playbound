import { demo,report,rescue } from "./campaignCaptureFixtures";
import { dayzIds, dayzReport, flagLog, swatReport, utMatch } from "./campaignLogFixtures";
import { dayzGoals, dayzMap } from "./campaignDayZ.server";
import { hasOperation } from "./campaignOperations";
import { afterAll,beforeAll,it,expect,vi } from "vitest";
import { mongo } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { planValorant,scoreValorant } from "./valorant.server";
import {beginChapter} from "./campaign";
import { campaignSeries } from "./campaignSeries.server";
import { trialCapture } from "../../../game-host/campaignTrialCapture";
import { campaignSummary } from "./campaign";
import { campaignCheck } from "./campaignVerification";
import { seriesGames, seriesTemplates, seriesDefinition, sharedObjective, type Round } from "./campaignFormats";
import { fetchSeriesMatch } from "./campaignProvider.server";
import type { CampaignDocument } from "./campaignRepository";
import audit from "./campaignAudit.json";
import { duelPlan, duelSlugs } from "./campaignDuels";
import { scheduleMissions } from "./campaignMissions";
import { newRunner } from "./campaignAutomation";
import { resultCapture, reviewEntry, campaignReview } from "./campaignReview";

let db:MongoMemoryServer, client:mongo.MongoClient, table:mongo.Collection<CampaignDocument>;
vi.mock("./campaignStore",()=>({campaignTable:async()=>table}));
import {campaignReportDates} from "./campaignReports.server";
beforeAll(async()=>{
  db=await MongoMemoryServer.create();
  client=new mongo.MongoClient(db.getUri());
  await client.connect();
  table=client.db("test").collection("event_campaigns");
},60000);
afterAll(async()=>{await client?.close();await db?.stop();});
const start=1700000000000;
const goal={objective:"launch",world:"map1",baseline:0,target:1};
function fixture(game:typeof seriesGames[number],eventId:string, sides=["red","blue"]){
  const roster=sides.map((side,i)=>({id:"user"+i,account:String(i+1),team:"team-"+side,bot:false,side}));
  const editionSlug=seriesTemplates.find(t=>t.gameSlug===game)!.editions[0];
  const build="v1";
  const input={gameSlug:game,eventId,editionSlug,build,players:roster.map(p=>({...p,name:p.id})),organizerId:"user0",
    schedule:[0,1,2].map(i=>({startsAt:new Date(start+i*10000).toISOString(),mapId:game==="dota-2"?"dota":"arena",briefing:"Capture "+i,goal}))};
  const map=input.schedule[0].mapId;
  const reservation={attempt:eventId+"-attempt",map,startedAfter:start,build,roster,match:"123"};
  const body={match:"123",map,started:start,ended:start+5000,build,attempt:reservation.attempt,players:roster};
  return {input,reservation,body};
}
it.each(["red-eclipse","team-fortress-2","counter-strike-source"] as const)("binds %s trial rooms to a linked roster across all three chapters",async game=>{
  const id="host-"+game, tf=game==="team-fortress-2";
  const css=game==="counter-strike-source";
  const sides=tf?["Red","Blue","Red","Blue"]:css?["CT","TERRORIST","CT","TERRORIST"]:["alpha","omega"];
  const {input,reservation}=fixture(game,id,sides);
  const {roster}=reservation;
  const map=tf?"koth_king":css?"de_inferno":"bloodlust";
  roster.forEach((p,i)=>p.account=tf||css?"7656119800000000"+i:"account-"+i);
  const accounts=new Map(roster.map(p=>[p.id,p.account]));
  let active:unknown;
  const series=campaignSeries(table,async(_,user)=>accounts.get(user)??null,trialCapture(()=>active));
  const schedule=input.schedule.map((_,i)=>({startsAt:new Date(start+i*120000).toISOString(),mapId:map}));
  const clock=vi.spyOn(Date,"now").mockReturnValue(start);
  try{
    let state=await series.create({...input,schedule});
    for(let i=0;i<3;i++) {
      const attempt=id+"-"+i, instance="process-"+i, host={id:"room",instance};
      const started=start+120000*i,ended=started+60000;
      clock.mockReturnValue(started);
      await series.reserve(id,state.revision,{...reservation,startedAfter:started,map,attempt,match:attempt,host});
      const slots=roster.map(({account,side},j)=>({slot:j+1,account,side,bot:false}));
      const end={attempt,instance,started,ended,map,build:input.build,completed:true,uninterrupted:true,slots};
      const history=[{map,ended:ended/1000,duration:60,modeid:2,mutators:0,
        teams:[{team:"alpha",score:3},{team:"omega",score:2}],
        players:slots.map(p=>({handle:p.account,team:p.side,frags:2,deaths:1,bot:false}))}];
      const scores=css?'Team "CT" scored "9" with "2" players\nTeam "TERRORIST" scored "6" with "2" players\nLog file closed.':
        'Team "Red" scored "2" with "2" players\nTeam "Blue" scored "1" with "2" players\nLog file closed.';
      const observer={closedMatch:()=>end,finalScores:async():Promise<string>=>scores,matchHistory:async()=>history};
      const room={gameSlug:game,editionSlug:"official",attempt,instance,build:input.build,map,testSpawn:true,observer};
      clock.mockReturnValue(ended+100);
      for(const delta of [{instance:"old"},{build:"other"},{attempt:"old"},{testSpawn:false}]) {
        active={...room,...delta};
        await expect(series.finish(id,attempt)).rejects.toThrow();
      }
      active=room;
      await expect(series.finish(id,attempt,async()=>{throw Error("caller");})).rejects.toThrow("Reserved host");
      end.uninterrupted=false;
      await expect(series.finish(id,attempt)).rejects.toThrow();
      end.uninterrupted=true;
      if(css){
        observer.finalScores=async()=>scores.replace('"6"', '"5"');
        await expect(series.finish(id,attempt)).rejects.toThrow("round limit");
        observer.finalScores=async()=>scores;
      }
      slots[0].side=sides[1];
      history[0].players[0].team=sides[1];
      await expect(series.finish(id,attempt)).rejects.toThrow();
      slots[0].side=sides[0];
      history[0].players[0].team=sides[0];
      accounts.set("user0","switched");
      await expect(series.finish(id,attempt)).rejects.toThrow("Account changed");
      accounts.set("user0",roster[0].account);
      state=await series.finish(id,attempt);
      expect(state.next).toBe(i+1);
      expect(state.chapters[i].evidence?.winner).toBe("team-"+sides[0]);
      expect((await series.finish(id,attempt)).revision).toBe(state.revision);
    }
    expect((await table.findOne({_id:id}))?.series?.verifiedAttempts).toBeUndefined();
  } finally {clock.mockRestore();}
});

// Run every chapter through the server reader and persistence path. These
// controlled fixtures exercise scoring but must never grant production credit.
it.each([
  ["dayz", "test-build", dayzMap, ["crew","crew"],dayzIds],
  ["unreal-tournament","469","CTF-Face",["0","1"],["1","2"]],
  ["swat-4-gold-edition","1.1","A-Bomb Nightclub",["crew","crew"],["1","2"]],
  ["sonic-robo-blast-2-kart","1.6","MAP01",["a","b"],["1","2"]],
  ["goldeneye-source","5.0.6","ge_archives",["2","3"],["76561198000000001","76561198000000002"]],
  ["star-wars-jedi-knight-jedi-academy","OpenJK","mp/ffa1",["red","blue"],["a".repeat(32),"b".repeat(32)]],
  ["total-annihilation-commander-pack","0.9.13","arena",["1","2"],["1","2"]],
  ["minecraft","test-build","survival",["crew","crew"],["56010ee0-fc0b-48a2-a44d-000000000000","56010ee0-fc0b-48a2-a44d-000000000001"]],
] as const)("reconciles all three %s stages without a leader score or production credit",async (game,build,map,sides,accounts)=>{
  const id="reconcile-"+game;
  const {input,reservation}=fixture(game,id,[...sides]);
  const {roster}=reservation;
  input.build=build;
  roster.forEach((p,i)=>p.account=accounts[i]);
  const objective=game==="dayz"?dayzGoals:game==="minecraft"?
    ["minecraft:story/mine_stone","minecraft:story/smelt_iron","minecraft:story/mine_diamond"]:
    ["mission","mission","rescue-civilians"];
  const stages=input.schedule.map((_,i)=>({startsAt:new Date(start+i*1200000).toISOString(),
    mapId:map,goal:{world:map,objective:objective[i],baseline:0,target:2}}));
  const series=campaignSeries(table);
  let state=await series.create({...input,schedule:stages});
  for(let i=0;i<3;i++){
    const started=Date.parse(stages[i].startsAt);
    const attempt=String(i+1).repeat(32);
    const match=game==="unreal-tournament"?utMatch.replace(".22.13.",i===0?".22.13.":i===1?".22.33.":".22.53."):
      game==="total-annihilation-commander-pack"?attempt.repeat(2):attempt;
    const meta={match,build,map,attempt,started,ended:started+5000};
    const reserved={attempt,build,map,match,startedAfter:started,roster};
    await series.reserve(id,state.revision,reserved);
    const connections=new Map(roster.map((p,j)=>[String(j),p.account]));
    function recording():import("./campaignReaders").Recording{
      const log={...meta,kind:"log" as const,connections};
      const capture=(body:object)=>({kind:"capture" as const,body:{...meta,...body}});
      switch(game) {
        case "dayz":return {...log,connections:new Map(),ended:started+(i+1)*300000,body:dayzReport(started,i+1)};
        case "unreal-tournament":return {...log,body:flagLog().replace(utMatch,match)};
        case "swat-4-gold-edition":return {...log,body:swatReport({"0":match})};
        case "sonic-robo-blast-2-kart":return {...log,ended:started+60000,
          body:["KART 1.6 "+attempt+" MAP01 2","GRID 0","GRID 1","TIME 0 1400","TIME 1 1200","END"].join("\n")};
        case "goldeneye-source":return {kind:"capture",body:{source:"ges-team",build,map,attempt,started,
          ended:started+60000,seats:roster.map(({side,account})=>({side,account})),
          rounds:["3","2","2"].map((team,j)=>({number:j+1,team,score:2,seconds:17,final:j===2}))}};
        case "star-wars-jedi-knight-jedi-academy":return {...log,body:[
          "10:00 Exit: Capturelimit hit.","10:00 red:2  blue:3",
          ...roster.map((p,j)=>'10:00 ('+p.side.toUpperCase()+') score: 6  ping: 30  client: ['+p.account+'] '+j+' "Pilot^7"')
        ].join("\n")};
        case "total-annihilation-commander-pack":return capture({source:"oa-replay",ended:started+15000,
          observation:{attempt,map,build,players:roster.map(({side,account})=>({side,account}))},
          meta:{oademo:1,recording:{sha256:match},recorded:{by:"open-annihilation "+build,how:"multiplayer",after_crash:false},
            game:{kind:"multiplayer",ended:"finished",length_ticks:450},map:{name:map},players:[1,2].map(number=>({number,kind:"human"}))},
          index:{oademo_timeline:1,length:{ticks:450},ended:{how:"finished",tick:450},
            verdict:{finished:true,clean:true,paced:true,content_differs:false,errors:0},result:{by:"commanders",winners:[1]},
            players:[1,2].map(number=>({number,watcher:false,final:{kills:3,losses:2,commanders_lost:number-1}}))}});
        case "minecraft":return capture({source:"java-advancements",objective:objective[i],world:map,
          snapshots:accounts.map(uuid=>({uuid,before:null,after:{done:true,criteria:{
            earned:new Date(started+2000).toISOString().slice(0,19).replace("T"," ")+" +0000"
          }}}))});
      }
    }
    // Missing collection, simulated leader exports and stale reports never advance the score.
    await expect(series.finish(id,attempt)).rejects.toThrow("trusted host recording");
    await expect(series.finish(id,attempt,async()=>({kind:"export",body:{winner:"red"}}))).rejects.toThrow();
    state=await series.finish(id,attempt,async()=>recording());
    expect(state.next).toBe(i+1);
    expect((await series.finish(id,attempt)).revision).toBe(state.revision);
    const summary=campaignSummary(state,"user0");
    expect(summary.chapters[i].winner).toBeTruthy();
    expect(summary.chapters[i].stats).toHaveLength(2);
    if(i===2)expect(summary.ending).toContain("user0");
    else {
      expect(summary.mission?.recipient).toBe("user0");
      expect(summary.mission?.lead).toContain("user1");
      expect(summary.mission?.lead).toContain(summary.chapters[i].name);
    }
  }
  expect((await table.findOne({_id:id}))?.series?.verifiedAttempts).toBeUndefined();
  expect(campaignCheck(game,[],false,await campaignReportDates(),()=>build)).toBeUndefined();
});

it("keeps the catalog audit separate from live proof",()=>{
  for(const game of seriesGames){
    expect(Object.hasOwn(audit,game)).toBe(true);
    expect(resultCapture(game)).not.toBe("No reader");
  }
  const entry={status:"todo",source:"Campaign setup",detail:"Online · Review"} as const;
  expect(reviewEntry("factorio",entry).detail).toContain("Freeplay production counters");
  expect(campaignReview("factorio",{...entry,status:"live"})?.level).toBe("Supported");
  expect(campaignReview("factorio",{...entry,status:"live",detail:"accepted match 2026-11-01"})?.level).toBe("Verified");
  expect(campaignReview("factorio",{...entry,status:"na",detail:"No network multiplayer route for campaigns"})).toBeUndefined();
  expect(reviewEntry("not-yet-investigated",entry)).toBe(entry);
  for(const r of Object.values(audit)){
    expect(r.next.length).toBeGreaterThan(20);
    expect(r.level).not.toBe("Verified");
    if("reference" in r)expect(new URL(r.reference).protocol).toBe("https:");
  }
});
it.each(["unreal-tournament","swat-4-gold-edition","dayz","minecraft","total-annihilation-commander-pack","star-wars-jedi-knight-jedi-academy"] as const)(
  "shows three distinct chapters in the %s review without granting verification",game=>{
    const review=campaignReview(game,{status:"todo",source:"Campaign setup",detail:"Online · Review"});
    expect(review?.preview?.chapters).toHaveLength(3);
    expect(new Set(review!.preview!.chapters.map(c=>c.name)).size).toBe(3);
    expect(review!.preview!.chapters.every(c=>c.briefing.length>65)).toBe(true);
    expect(review?.level).not.toBe("Verified");
    expect(hasOperation(game)).toBe(false);
  });
it("keeps DayZ position and name data out of the completed squad objective",async()=>{
  const series=campaignSeries(table), game="dayz";
  const {input,reservation,body}=fixture(game,game,["squad","squad"]);
  await expect(series.create(input)).rejects.toThrow(/Chernarus/);
  input.schedule.forEach((s,i)=>{
    s.mapId=dayzMap;
    s.goal={...goal,objective:dayzGoals[i]};
    s.startsAt=new Date(start+i*1200000).toISOString();
  });
  reservation.map=dayzMap;
  reservation.roster.forEach((p,i)=>p.account=dayzIds[i]);
  await series.create(input);
  await series.reserve(game,0,reservation);
  await expect(series.finish(game,reservation.attempt,async()=>({kind:"export",body}))).rejects.toThrow(/closed DayZ/);
  const next=await series.finish(game,reservation.attempt,async()=>({
    kind:"log",...reservation,started:start,ended:start+300000,connections:new Map(),body:dayzReport(start,1),
  }));
  expect(next.next).toBe(1);
  expect(campaignSummary(next).chapters[0].objective).toMatchObject({name:"stay-alive",met:true});
  expect(JSON.stringify(next)).not.toMatch(/Survivor|4000\.2|AAAAAAA/);
});

it.each(["unreal-tournament","swat-4-gold-edition"] as const)("requires linked server evidence to finish %s",async game=>{
  const ut=game==="unreal-tournament", series=campaignSeries(table);
  const {input,reservation,body}=fixture(game,game,ut?["0","1"]:["crew","crew"]);
  input.build=reservation.build=ut?"469":"1.1";
  reservation.match=ut?utMatch:"entry-a";
  await expect(series.create(input)).rejects.toThrow(ut?"flag maps":"civilian rescue");
  reservation.map=ut?"CTF-Face":"A-Bomb Nightclub";
  for(const [i,chapter] of input.schedule.entries()){
    chapter.mapId=reservation.map;
    chapter.goal={...goal,objective:i===2?"rescue-civilians":"mission"};
  }
  await series.create(input);
  await series.reserve(game,0,reservation);
  await expect(series.finish(game,reservation.attempt,async()=>({kind:"export",body}))).rejects.toThrow("closed");
  const connections=new Map([["0","1"],["1","2"]]);
  const next=await series.finish(game,reservation.attempt,async()=>({
    kind:"log",...reservation,started:start,ended:start+5000,connections,body:ut?flagLog():swatReport(),
  }));
  expect(next.next).toBe(1);
  const first=campaignSummary(next).chapters[0];
  expect(first.winner).toBe(ut?"team-0":"team-crew");
  if(!ut)expect(first.objective).toMatchObject({name:"mission",met:true});
  expect(JSON.stringify(next)).not.toContain("Pilot");
  await expect(series.reserve(game,2,{...reservation,attempt:"next",startedAfter:start+15000})).rejects.toThrow("reservation");
});
it("stores every driver's place once and refuses to credit a time trial or rematch",async()=>{
  const game="sonic-robo-blast-2-kart", series=campaignSeries(table);
  const {input,reservation}=fixture(game,game,["a","b","c"]);
  input.build=reservation.build="1.6";
  reservation.match=reservation.attempt="d".repeat(32);
  reservation.map="MAP01";
  for(const stage of input.schedule)stage.mapId=reservation.map;
  await series.create(input);
  await series.reserve(game,0,reservation);
  await expect(series.finish(game,reservation.attempt,async()=>({kind:"export",body:{}}))).rejects.toThrow("race log");
  const body=["KART 1.6 "+reservation.attempt+" MAP01 3","GRID 5","GRID 3","GRID 1",
    "TIME 1 1400","TIME 3 1600","TIME 5 1200","END"].join("\n");
  const read=async()=>({kind:"log" as const,...reservation,started:start,ended:start+60000,body,
    connections:new Map([["1","1"],["3","2"],["5","3"]])});
  const next=await series.finish(game,reservation.attempt,read);
  const first=campaignSummary(next).chapters[0];
  expect(first.winner).toBe("team-c");
  expect(first.stats.map(p=>p.position).sort()).toEqual([1,2,3]);
  expect((await series.finish(game,reservation.attempt,read)).revision).toBe(next.revision);
  await expect(series.reserve(game,next.revision,{...reservation,attempt:"f".repeat(32),startedAfter:start+70000})).rejects.toThrow("reservation");
});
it("requires a final GoldenEye team map with matching Steam accounts",async()=>{
  const game="goldeneye-source", series=campaignSeries(table);
  const {input,reservation}=fixture(game,game,["2","3"]);
  input.build=reservation.build="5.0.6";
  reservation.match=reservation.attempt="b".repeat(32);
  reservation.map="ge_archives";
  for(const chapter of input.schedule)chapter.mapId=reservation.map;
  const seats=reservation.roster.map((p,i)=>{
    p.account="7656119800000000"+(i+1);
    return {account:p.account,side:p.side};
  });
  await series.create(input);
  await series.reserve(game,0,reservation);
  await expect(series.finish(game,reservation.attempt,async()=>({kind:"export",body:{}}))).rejects.toThrow("specific capture");
  const body={source:"ges-team",build:input.build,map:reservation.map,attempt:reservation.attempt,seats,
    started:start,ended:start+60000,
    rounds:["3","2","2"].map((team,i)=>({number:i+1,team,score:i===0?30:2,seconds:17,final:i===2}))};
  const next=await series.finish(game,reservation.attempt,async()=>({kind:"capture",body}));
  const first=campaignSummary(next).chapters[0];
  expect(first.winner).toBe("team-2");
  expect(next.next).toBe(1);
  expect((await series.finish(game,reservation.attempt)).revision).toBe(next.revision);
});
it.each(seriesGames.filter(game=>!hasOperation(game) && !["total-annihilation-commander-pack","star-wars-jedi-knight-jedi-academy","unreal-tournament","swat-4-gold-edition","dayz","minecraft","sonic-robo-blast-2-kart","goldeneye-source"].includes(game)))("accepts only compatible result formats and prevents reuse for %s",async game=>{
  const series=campaignSeries(table);
  const {input,reservation,body}=fixture(game,game,sharedObjective(game)?["red","red"]:["red","blue"]);
  const kind=seriesDefinition(game)![0];
  const result:Round["result"]=kind==="world"?{kind,world:"map1",objective:"launch",before:0,after:1}:
    kind==="cooperative"?{kind,objective:"launch",cleared:true}:
    kind==="territory"?{kind,tickets:[{side:"red",remaining:2},{side:"blue",remaining:0}]}:
    kind==="racing"?{kind,finish:[{account:"1",position:1},{account:"2",position:2}]}:{kind,winner:"red"};
  await series.create(input);
  await series.reserve(game,0,reservation);
  const finish=()=>series.finish(game,reservation.attempt,async()=>({kind:"export",body:{...body,result}}));
  if(["dota-2","league-of-legends","valorant","red-eclipse","counter-strike-source","team-fortress-2"].includes(game)){
    await expect(finish()).rejects.toThrow(/native provider result|closed Source log/);
    expect((await table.findOne({_id:game}))?.campaign.next).toBe(0);
    return;
  }
  const next=await finish();
  expect(next.next).toBe(1);
  const first=campaignSummary(next).chapters[0];
  expect(first.winner).toBe("team-red");
  if(kind==="world")expect(first.objective).toMatchObject({name:"launch",before:0,after:1,target:1,met:true});
  if(kind==="cooperative")expect(first.objective?.met).toBe(true);
  if(kind==="territory")expect(first.tickets?.[0]).toEqual({team:"team-red",remaining:2});
  if(kind==="racing")expect(first.stats.map(p=>p.position)).toEqual([1,2]);
  expect((await series.finish(game,reservation.attempt)).revision).toBe(2);
  await expect(series.reserve(game,2,{...reservation,attempt:"next",startedAfter:start+15000})).rejects.toThrow("reservation");
  const reports=await campaignReportDates();
  for(const build of ["v1","v2"]){
    const result=campaignCheck(game,[],false,reports,()=>build);
    if(game==="factorio"||game==="mindustry"||game==="battle-for-wesnoth"||duelPlan(game))expect(result?.status).toBe("blocked");
    else expect(result).toBeUndefined();
  }
});
it("only resolves a completed Open Annihilation commander duel for the indexed recording",async()=>{
  const game="total-annihilation-commander-pack", event="oa-duel";
  const {input,reservation}=fixture(game,event,["1","2"]);
  input.build=reservation.build="0.9.13";
  reservation.match="a".repeat(64);
  const {map,match,build,attempt}=reservation;
  const body={source:"oa-replay",map,match,build,attempt,started:start,ended:start+15000,
    observation:{attempt,map,build,players:reservation.roster.map(({side,account})=>({side,account}))},
    meta:{oademo:1,recording:{sha256:match},recorded:{by:"open-annihilation "+build,how:"multiplayer",after_crash:false},
      game:{kind:"multiplayer",ended:"finished",length_ticks:450},map:{name:map},
      players:[1,2].map(number=>({number,kind:"human"}))},
    index:{oademo_timeline:1,length:{ticks:450},ended:{how:"finished",tick:450},
      verdict:{finished:true,clean:true,paced:true,content_differs:false,errors:0},result:{by:"commanders",winners:[1]},
      players:[1,2].map(number=>({number,watcher:false,final:{kills:3,losses:2,commanders_lost:number-1}}))}};
  const series=campaignSeries(table);
  await series.create(input);
  await series.reserve(event,0,reservation);
  await expect(series.finish(event,attempt,async()=>({kind:"export",body}))).rejects.toThrow("capture");
  for(const change of [
    (r:typeof body)=>r.meta.game.ended="left",
    (r:typeof body)=>r.meta.recording.sha256="b".repeat(64),
    (r:typeof body)=>r.meta.recorded.after_crash=true,
    (r:typeof body)=>r.index.result.winners=[2],
    (r:typeof body)=>r.index.verdict.content_differs=true,
    (r:typeof body)=>r.index.players[0].watcher=true,
    (r:typeof body)=>r.index.players[1].number=1,
    (r:typeof body)=>r.meta.players[1].kind="computer",
    (r:typeof body)=>r.observation.attempt="earlier-attempt",
    (r:typeof body)=>r.observation.players[1].account="different-player",
    (r:typeof body)=>r.observation.players[1].side="1",
  ]){
    const broken=structuredClone(body);
    change(broken);
    await expect(series.finish(event,attempt,async()=>({kind:"capture",body:broken}))).rejects.toThrow();
  }
  const next=await series.finish(event,attempt,async()=>({kind:"capture",body}));
  expect(campaignSummary(next).chapters[0].winner).toBe("team-1");
  await expect(series.reserve(event,2,{...reservation,attempt:"again",startedAfter:start+20000})).rejects.toThrow("reservation");
});
it("credits only new Java advancements earned by the reserved players in the bound world",async()=>{
  const event="java-advance", objective="minecraft:story/mine_stone", world="survival-17";
  const {input,reservation}=fixture("minecraft",event,["red","red"]);
  const goals=[objective,"minecraft:story/smelt_iron","minecraft:story/mine_diamond"];
  input.schedule.forEach((s,i)=>s.goal={world,objective:goals[i],baseline:0,target:2});
  const {map,match,build,attempt,roster}=reservation;
  roster.forEach((p,i)=>p.account="56010ee0-fc0b-48a2-a44d-00000000000"+i);
  const earned={done:true,criteria:{stone:"2023-11-14 16:13:22 -0600"}};
  const snapshots=roster.map(p=>({uuid:p.account,before:null,after:earned}));
  const body={source:"java-advancements",world,objective,attempt,match,map,build,started:start,ended:start+5000,snapshots};
  const series=campaignSeries(table);
  for(const edit of [{target:1},{world:"different"},{objective:goals[2]}]){
    const copy=structuredClone(input);
    Object.assign(copy.schedule[1].goal,edit);
    await expect(series.create(copy)).rejects.toThrow("every miner");
  }
  await series.create(input);
  await series.reserve(event,0,reservation);
  await expect(series.finish(event,attempt,async()=>({kind:"export",body}))).rejects.toThrow("capture");
  for(const invalid of [
    {world:"restored"},{objective:"minecraft:story/smelt_iron"},
    {snapshots:[snapshots[0],snapshots[0]]},
    {snapshots:[{...snapshots[0],before:earned,after:null},snapshots[1]]},
    {snapshots:[{...snapshots[0],after:{done:true,criteria:{}}},snapshots[1]]},
    ...["16:13:19","16:13:20","16:13:26","16:13:99"].map(t=>({
      snapshots:[{...snapshots[0],after:{done:true,criteria:{stone:"2023-11-14 "+t+" -0600"}}},snapshots[1]]
    })),
  ])await expect(series.finish(event,attempt,async()=>({kind:"capture",body:{...body,...invalid}}))).rejects.toThrow();
  const next=await series.finish(event,attempt,async()=>({kind:"capture",body}));
  expect(campaignSummary(next).chapters[0].objective).toMatchObject({name:objective,before:0,after:2,target:2,met:true});
});
it.each([
  ["unreal-tournament",["0","0"],"469","flag maps"],
  ["swat-4-gold-edition",["red","blue"],"1.1","civilian rescue"],
  ["star-wars-jedi-knight-jedi-academy",["red","red"],"1","two human squads"],
  ["total-annihilation-commander-pack",["1","2","2"],"0.9.13","two human commanders"],
] as const)("rejects an unscorable %s lineup before creating the series",async(game,sides,build,message)=>{
  const {input}=fixture(game,"invalid-"+game,[...sides]);
  input.build=build;
  input.schedule.forEach((s,i)=>{
    s.mapId="CTF-Face";
    s.goal={...goal,objective:i===2?"rescue-civilians":"mission"};
  });
  await expect(campaignSeries(table).create(input)).rejects.toThrow(message);
  expect(await table.findOne({_id:input.eventId})).toBeNull();
});
it("reads OpenJK team totals, rejects recycled slots and never decides a duel from team scores",async()=>{
  const series=campaignSeries(table),id="jka-team";
  const {input,reservation,body}=fixture("star-wars-jedi-knight-jedi-academy",id);
  const red="a".repeat(32),blue="b".repeat(32);
  reservation.roster[0].account=red;
  reservation.roster[1].account=blue;
  await series.create(input);
  await series.reserve(id,0,reservation);
  const log=["10:00 Exit: Capturelimit hit.","10:00 red:2  blue:3",
    '10:00 (RED) score: 6  ping: 30  client: ['+red+'] 1 "Same^7"',
    '10:00 (BLUE) score: 4  ping: 40  client: ['+blue+'] 3 "Same^7"'].join("\n");
  const read=(text:string)=>series.finish(id,reservation.attempt,async()=>({...body,kind:"log",body:text,connections:new Map([["1",red],["3",blue]])}));
  for(const invalid of [log.replace("Capturelimit hit","Duel forfeit"),log.replace(red,"BOT"),log.replace(blue,"NOGUID"),
      log.replace(red,blue),log.replace("(RED)","(BLUE)"),log.replace("] 3","] 1"),log+"\nExit: Timelimit hit."])
    await expect(read(invalid)).rejects.toThrow();
  const result=(await read(log)).chapters[0].evidence!;
  expect(result.winner).toBe("team-blue");
  expect(result.players.map(p=>p.score)).toEqual([6,4]);
});
it.each(["openarena","team-fortress-2","counter-strike-source"] as const)("consumes the closed %s score log only",async game=>{
  const oa=game==="openarena";
  const sides=oa?["red","blue"]:game==="team-fortress-2"?["Red","Blue"]:["CT","TERRORIST"];
  const id="logs-"+game;
  const {input,reservation,body}=fixture(game,id,sides);
  const series=campaignSeries(table);
  await series.create(input);
  await series.reserve(id,0,reservation);
  const log=oa?"Exit: Timelimit hit.\nred:5  blue:2\nscore: 5  ping: 22  client: 0 Me\nscore: 2  ping: 18  client: 1 Me":
    sides.map((side,i)=>'Team "' +side+'" scored "' +(2-i)+'" with "1" players').join("\n")+"\nLog file closed.";
  const read=(text:string)=>series.finish(id,reservation.attempt,async()=>({...body,kind:"log",body:text,connections:new Map([["0","1"],["1","2"]])}));
  await expect(read(log.split("\n").slice(0,-1).join("\n"))).rejects.toThrow();
  expect((await read(log)).next).toBe(1);
});
it("reads Xonotic team sort keys and connection IDs without trusting nicknames or midgame dumps",async()=>{
  const series=campaignSeries(table),id="event-log";
  const {input,reservation,body}=fixture("xonotic",id,["5","14"]);
  await series.create(input);
  await series.reserve(id,0,reservation);
  const log=[":scores:ctf_arena:5",":labels:player:score!!,deaths<",":player:see-labels:3,1:5:5:1:Same:name",
    ":player:see-labels:8,0:5:14:2:Same:name",":labels:teamscores:caps!!,time<!",
    ":teamscores:see-labels:3,5:5",":teamscores:see-labels:3,6:14",":end"].join("\n");
  const read=(text:string)=>series.finish(id,reservation.attempt,async()=>({...body,kind:"log",body:text,connections:new Map([["1","1"],["2","2"]])}));
  for(const invalid of [log.replace(":scores:",":status:"),log.replace("ctf_arena","ctf_other"),
    log.replace("14:2:","14:1:"),log.replace("caps!!","caps"),log.replace(":end","")]){
    await expect(read(invalid)).rejects.toThrow();
  }
  const evidence=(await read(log)).chapters[0].evidence;
  expect(evidence?.winner).toBe("team-5");
  expect(evidence?.players[1].score).toBe(8);
});
it("rejects wrong saves, swapped accounts, forged times and bot substitutions",async()=>{
  const series=campaignSeries(table), id="reject";
  const {input,reservation,body}=fixture("factorio",id,["red","red"]);
  const result={kind:"world",world:"map1",objective:"launch",before:0,after:1};
  await series.create(input);
  await series.reserve(id,0,reservation);
  for(const invalid of [{result:{...result,world:"bad"}},{result:{...result,before:1}},{ended:Date.now()+1000000},{attempt:"other"},{build:"v2"},
    ...[{account:"3"},{account:"2"},{bot:true}].map(p=>({players:[{...body.players[0],...p},body.players[1]]}))]){
    await expect(series.finish(id,reservation.attempt,async()=>({kind:"export",body:{...body,result,...invalid}}))).rejects.toThrow();
  }
  expect((await table.findOne({_id:id}))?.campaign.next).toBe(0);
});
it("binds VALORANT custom games to exactly ten players, map, time, sides and objectives",async()=>{
  const players=Array.from({length:10},(_,i)=>({id:String(i),name:"Agent "+i}));
  expect(()=>planValorant("event","0",players.slice(1),new Date(start),1)).toThrow();
  const c=planValorant("event","0",players,new Date(start),1);
  const ready=beginChapter(c,"attempt",{...c,async readFinal(){throw Error();}});
  const seats=c.players.map(p=>({account:"p"+p.id,id:p.id,side:p.team,team:p.team,bot:false}));
  const matchInfo={gameVersion:"v200",matchId:"123",mapId:c.chapters[0].mapId,gameStartMillis:start+200,gameLengthMillis:5000,isCompleted:true,
    provisioningFlowId:"CustomGame",gameMode:"/Game/GameModes/Bomb/BombGameMode.BombGameMode_C",isRanked:false};
  const body={matchInfo,teams:[{teamId:"Red",won:true},{teamId:"Blue",won:false}],
    players:seats.map(p=>({teamId:p.team,puuid:p.account,stats:{kills:5,deaths:6}}))};
  const run=(update:object,change:object={})=>scoreValorant(ready,seats,"123","na",start,start+6000,async()=>({kind:"provider",body:{...body,matchInfo:{...matchInfo,...update},...change}}));
  for(const invalid of [{mapId:"elsewhere"},{isRanked:true},{isCompleted:false},{provisioningFlowId:"Matchmaking"},{gameStartMillis:start-1}]){
    await expect(run(invalid)).rejects.toThrow();
  }
  await expect(run({},{players:body.players.slice(1)})).rejects.toThrow();
  await expect(run({},{players:body.players.map((p,i)=>i?p:{...p,puuid:"unknown"})})).rejects.toThrow();
  const scored=await run({});
  expect(scored.chapters[0].evidence?.winner).toBe("Red");
  expect(scored.chapters[0].evidence?.players).toHaveLength(10);
  expect(scored.chapters[0].evidence?.observedBuild).toBe("v200");
  expect((await run({gameVersion:null})).chapters[0].evidence?.observedBuild).toBeUndefined();
});
it("limits verification to the actual provider chapter with pre-linked accounts",async()=>{
  const id="linked-match";
  const game="league-of-legends";
  const {input,reservation}=fixture(game,id,Array.from({length:10},(_,i)=>i<5?"100":"200"));
  input.schedule.forEach(slot=>slot.mapId="11");
  const b={...reservation,region:"americas",map:"11",match:"NA1_123"};
  const series=campaignSeries(table,async(_,user)=>String(Number(user.slice(4))+1));
  await series.create(input);
  await expect(campaignSeries(table,async()=>null).reserve(id,0,b)).rejects.toThrow("Unlinked");
  const clock=vi.spyOn(Date,"now").mockReturnValue(start);
  const payload=(matchId:string,time:number)=>({metadata:{matchId},info:{gameVersion:"v1",mapId:11,endOfGameResult:"GameComplete",gameType:"CUSTOM_GAME",
    gameStartTimestamp:time,gameEndTimestamp:time+5000,
    participants:b.roster.map(p=>({puuid:p.account,teamId:Number(p.side),win:p.side==="100",kills:1,deaths:0}))}});
  try{
    vi.stubEnv("RIOT_LOL_API_KEY","unit-test");
    vi.stubGlobal("fetch",async()=>Response.json(payload(b.match,start)));
    await series.reserve(id,0,b);
    clock.mockReturnValue(start+25000);
    await series.finish(id,b.attempt);
    const second={...b,attempt:"followup",match:"NA1_456",startedAfter:start+10000};
    await series.reserve(id,2,second);
    clock.mockReturnValue(start+35000);
    await series.finish(id,second.attempt,async()=>({kind:"provider",body:payload(second.match,start+26000)}));
    const reports=await campaignReportDates();
    const result=campaignCheck(game,[],false,reports,()=>"v1");
    // A verified provider result does not create a playable campaign.
    expect(result?.status).toBe("todo");
    expect(result?.detail).toContain(new Date(start+5000).toISOString());
    expect(campaignCheck(game,[],false,reports,()=>"v2")).toBeUndefined();
  }finally{
    clock.mockRestore();vi.unstubAllEnvs();vi.unstubAllGlobals();
  }
});
it("refuses arbitrary provider paths before making requests",async()=>{
  await expect(fetchSeriesMatch("league-of-legends","EU_10","malicious.example")).rejects.toThrow();
  await expect(fetchSeriesMatch("dota-2","../123")).rejects.toThrow();
});
it.each(["dota-2","league-of-legends","valorant","red-eclipse"] as const)("processes native %s results and rejects unlinked participants",async game=>{
  const id="provider-"+game;
  const teams=game==="dota-2"?["radiant","dire"]:game==="league-of-legends"?["100","200"]:["alpha","omega"];
  const size=game==="red-eclipse"?2:10;
  const {input,reservation}=fixture(game,id,Array.from({length:size},(_,i)=>teams[Number(i>=size/2)]));
  const series=campaignSeries(table);
  if(game==="league-of-legends"){reservation.map="11";input.schedule[0].mapId="11";}
  if(game==="red-eclipse")reservation.match="arena-"+(start/1000+5);
  await series.create(input);
  await series.reserve(id,0,reservation);
  const payload=(wrong:boolean)=>{
    const players=reservation.roster.map(({side,account},i)=>({
      account_id:wrong&&i===0?99:Number(account),player_slot:i<5?i:128+i-5,puuid:wrong&&i===0?"other":account,
      teamId:game==="league-of-legends"?Number(side):side,win:i<5,kills:1,deaths:0,stats:{kills:1,deaths:0},
      team:side,handle:wrong&&i===0?"other":account,frags:1
    }));
    if(game==="dota-2")return {match_id:123,start_time:start/1000,duration:5,radiant_win:true,players};
    if(game==="league-of-legends")return {metadata:{matchId:"123"},info:{gameVersion:"v1",mapId:11,endOfGameResult:"GameComplete",gameType:"CUSTOM_GAME",gameStartTimestamp:start,gameEndTimestamp:start+5000,participants:players}};
    if(game==="valorant")return {matchInfo:{matchId:"123",mapId:"arena",gameStartMillis:start,gameLengthMillis:5000,isCompleted:true},
      teams:teams.map((teamId,i)=>({teamId,won:i===0})),players};
    return {ended:start/1000+5,map:"arena",duration:5,teams:teams.map((team,i)=>({team,score:2-i})),players};
  };
  const finish=(wrong:boolean)=>series.finish(id,reservation.attempt,async()=>({kind:"provider",body:payload(wrong)}));
  await expect(finish(true)).rejects.toThrow();
  const completed=await finish(false);
  expect(completed.chapters[0].evidence?.winner).toBe("team-"+teams[0]);
});

it("reopens an online-only assessment for a new host and preserves trusted results", () => {
  const slug = "gartic-phone-the-telephone-game";
  const entry = { status: "todo", source: "Campaign setup", detail: "Online · Review" } as const;
  expect(campaignReview(slug, reviewEntry(slug, entry))?.level).toBe("Unsupported");
  expect(reviewEntry(slug, entry).status).toBe("na");
  for (const route of ["Dedicated, Online", "Online, Direct IP / LAN"]) {
    const next = { ...entry, detail: route + " · Review" };
    expect(reviewEntry(slug, next)).toBe(next);
    expect(campaignReview(slug, next)).toBeUndefined();
  }
  for (const status of ["blocked", "live", "failed"] as const) {
    const result = { ...entry, status };
    expect(reviewEntry(slug, result)).toBe(result);
  }
  expect(campaignReview(slug, { ...entry, status: "live", detail: "accepted match", source: "accepted" })?.level).toBe("Verified");
  expect(reviewEntry("project-reality-bf2",entry)).toMatchObject({status:"todo",detail:expect.stringContaining("Tracker")});
  expect(reviewEntry("mass-effect-legendary-edition",entry).detail).toContain("ME-Coop");
});

it("requires a campaign result even when an edition has a debrief or a host plugin", () => {
  for (const slug of ["freespace-2", "freelancer", "far-cry", "mechwarrior-2-mercenaries", "wing-commander-35th-anniversary-edition"]) {
    const entry = reviewEntry(slug, {status:"todo", source:"Campaign setup", detail:"Online · Check result"});
    expect(entry.status).toBe("todo");
    expect(campaignReview(slug,entry)?.finding).toBeTruthy();
  }
  for (const slug of ["dark-age-of-camelot", "frontline-zero", "medieval-lands", "valor-mmo"]) {
    const online = {status:"todo", source:"Campaign setup", detail:"Online · Check result"} as const;
    expect(reviewEntry(slug,online).status).toBe("na");
    expect(reviewEntry(slug,{...online,detail:"Dedicated, Online · Check result"}).status).toBe("todo");
  }
});

it.each([
  "blackwake", "death-rover", "nazi-zombies-portable", "no-love-lost", "resonite", "snapshot-vr",
  "cubic-odyssey", "diaspora-shattered-armistice", "far-worlds", "parking-garage-rally-circuit", "zombie-panic",
])(
  "%s needs a real match result even after a session starts", slug => {
    const check = reviewEntry(slug, {status:"todo", source:"Campaign setup", detail:"Online · Check result"});
    expect(check.status).toBe("todo");
    expect(campaignReview(slug, check)).toMatchObject({level:"Needs review", reference:expect.stringMatching(/^https:/)});
  }
);

it("keeps the campaign shortlist separate from technical verification", () => {
  const entry = { status: "todo", source: "Campaign setup", detail: "Online · Review" } as const;
  const picks = ["project-reality-bf2", "dune-2000", "no-more-room-in-hell"];
  for (const [i, slug] of picks.entries()) {
    expect(campaignReview(slug, entry)?.preview?.chapters).toHaveLength(3);
    expect(campaignReview(slug, entry)).toMatchObject({ queued: true, priority: i + 1, level: "Partial" });
    expect(reviewEntry(slug, entry).status).toBe("todo");
  }
  for (const slug of ["sonic-robo-blast-2-kart", "goldeneye-source"]) {
    expect(campaignReview(slug, entry)?.queued).toBe(true);
    expect(campaignReview(slug, entry)?.preview?.chapters).toHaveLength(3);
  }
  for (const slug of ["asherons-call", "bzflag", "cube-2-sauerbraten", "sven-co-op"]) {
    const assessment = campaignReview(slug, entry);
    expect(assessment?.declined).toBe(true);
    expect(assessment?.queued).toBeFalsy();
    expect(reviewEntry(slug, entry)).toMatchObject({ status: "todo", detail: expect.stringContaining("Declined") });
  }
  for (const row of Object.values(audit)) {
    if ("declined" in row && row.declined) expect("queued" in row && row.queued).toBe(false);
  }
});

it.each(["project-reality-bf2","dune-2000","no-more-room-in-hell"] as const)("plays three bound chapters of %s without granting live verification", async game=>{
  const pr=game==="project-reality-bf2", coop=game==="no-more-room-in-hell";
  const {input,reservation}=fixture(game,game,pr?["1","2"]:coop?["red","red"]:["red","blue"]);
  const map=pr?"black_gold:gpm_cq:64":coop?"nmo_broadway":"arena";
  const schedule=input.schedule.map(s=>({mapId:map,startsAt:s.startsAt}));
  const series=campaignSeries(table);
  await expect(series.create({...input,schedule,players:input.players.map((p,i)=>({...p,bot:i===1}))})).rejects.toThrow("human");
  const setup=await series.create({...input,schedule});
  expect(campaignSummary(setup,"user0").mission?.lead).toContain("user1");
  for(let i=0;i<3;i++){
    const started=start+i*10000, attempt=game+"-try-"+i, match=game+"-match-"+i;
    const b={...reservation,attempt,map,match,startedAfter:started};
    const running=await series.reserve(game,i*2,b);
    await expect(series.finish(game,attempt)).rejects.toThrow("trusted host recording");
    const meta={attempt,match,map,build:b.build,started,ended:started+5000};
    const observation={attempt,map,build:b.build,players:b.roster.map(({side,account})=>({side,account}))};
    const good=pr?{source:"tracker",demo:demo(started)}:coop?rescue(i!==1):{source:"cncnet",observation,reports:[report("1"),report("2")]};
    const bad=pr?{source:"tracker",demo:demo(started,false)}:coop?{...rescue(),events:rescue().events.slice(0,-1)}:
      {source:"cncnet",observation,reports:[report("1"),report("2",0,0)]};
    const finish=(payload:object)=>series.finish(game,attempt,async()=>({kind:"capture",body:{...meta,...payload}}));
    await expect(finish(bad)).rejects.toThrow();
    await expect(finish({...good,match:"another"})).rejects.toThrow("Unrelated match");
    await expect(series.finish(game,attempt,async()=>({kind:"export",body:{}}))).rejects.toThrow("game-specific");
    const after=await finish(good);
    expect(after.next).toBe(i+1);
    expect(after.revision).toBe(running.revision+1);
    expect((await series.finish(game,attempt)).revision).toBe(after.revision);
    const story=campaignSummary(after,"user0");
    const ch=story.chapters[i];
    expect(ch.winner).toBe(coop&&i===1?null:pr?"team-1":"team-red");
    if(pr){
      expect(ch.tickets).toEqual([{team:"team-1",remaining:2},{team:"team-2",remaining:0}]);
      expect(ch.recap).toContain("user0 led with 5 kills");
    }
    expect(ch.stats.find(p=>p.name==="user1")?.decision).toBe(coop?(i===1?"Left behind":"Rescued"):"Lost");
    if(coop)expect(ch.recap).toContain(i===1?"Nobody made":"Rescued user1");
    if(i===2)expect(story.ending).toContain("user0");
    else expect(story.mission?.lead).toContain(ch.name);
    await expect(series.reserve(game,after.revision,{...b,attempt:attempt+"-reused",startedAfter:started+12000})).rejects.toThrow("reservation");
  }
  expect(campaignCheck(game,[],false,await campaignReportDates(),()=>"v1")).toBeUndefined();
});

it("accepts one linked custom game once, even when two events finish concurrently",async()=>{
  const game="league-of-legends";
  const clock=vi.spyOn(Date,"now").mockReturnValue(start);
  let revoked=false;
  const series=campaignSeries(table,async(_,id)=>revoked?null:String(Number(id.slice(4))+1));
  const attempts=["parallel-a","parallel-b"].map(id=>{
    const {input,reservation}=fixture(game,id,Array.from({length:10},(_,i)=>i<5?"100":"200"));
    input.schedule.forEach(s=>s.mapId="11");
    return {input,b:{...reservation,region:"americas",map:"11",match:"NA1_123456"}};
  });
  const seats=attempts[0].b.roster;
  const info={mapId:11,gameVersion:"v1",gameStartTimestamp:start+1000,gameEndTimestamp:start+6000,
    gameType:"CUSTOM_GAME",endOfGameResult:"GameComplete",
    participants:seats.map(p=>({puuid:p.account,teamId:Number(p.side),win:p.side==="100",kills:2,deaths:3}))};
  let change:object={};
  try{
    vi.stubEnv("RIOT_LOL_API_KEY","unit-test");
    vi.stubGlobal("fetch",async()=>Response.json({metadata:{matchId:"NA1_123456"},info:{...info,...change}}));
    for(const {input,b} of attempts){
      await series.create(input);
      await series.reserve(input.eventId,0,b);
    }
    clock.mockReturnValue(start+25000);
    const finish=({input,b}:typeof attempts[number])=>series.finish(input.eventId,b.attempt);
    revoked=true;
    await expect(finish(attempts[0])).rejects.toThrow("Account changed");
    revoked=false;
    for(change of [{gameType:"MATCHED_GAME"},{endOfGameResult:"Abort_Remake"},{gameVersion:"other"},
      {participants:info.participants.map(p=>({...p,gameEndedInEarlySurrender:true}))}]){
      await expect(finish(attempts[0])).rejects.toThrow();
    }
    change={};
    const results=await Promise.allSettled(attempts.map(finish));
    expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(1);
    const winner=results.findIndex(r=>r.status==="fulfilled");
    expect((await finish(attempts[winner])).next).toBe(1);
    await expect(finish(attempts[1-winner])).rejects.toThrow("already scored");
    const blocked=await table.findOne({_id:attempts[1-winner].input.eventId});
    expect(blocked?.campaign.next).toBe(0);
    expect(blocked?.series?.verifiedAttempts).toBeUndefined();
    expect(await table.countDocuments({providerMatchKeys:"league-of-legends|na1_123456"})).toBe(1);
  }finally{clock.mockRestore();vi.unstubAllEnvs();vi.unstubAllGlobals();}
});

it.each(duelSlugs)("reports accepted %s duels only for the current host build",async slug=>{
  const id="accepted-duel-"+slug;
  const players=[{name:"One",id:"one"},{name:"Two",id:"two"}];
  const c=scheduleMissions(slug,id,"one",players,new Date(start));
  const plan=duelPlan(slug)!;
  const host={slug,edition:plan.editionSlug,version:plan.build,ready:true,verified:true};
  const date=new Date(start+300000).toISOString();
  c.next=1;
  c.chapters[0].evidence={gameSlug:slug,editionSlug:plan.editionSlug,build:plan.build,source:plan.source,
    attempt:"a",mapId:plan.maps[0],matchId:id,finishedAt:date,winner:"North",
    players:c.players.map(p=>({id:p.id,team:p.team,bot:false}))};
  await table.insertOne({_id:id,campaign:c});
  expect(campaignCheck(slug,[host],false,await campaignReportDates())?.detail).not.toContain(date);
  await table.updateOne({_id:id},{$set:{runner:newRunner("party-"+id)}});
  const reports=await campaignReportDates();
  expect(campaignCheck(slug,[host],false,reports)?.detail).toContain("accepted match "+date);
  expect(campaignCheck(slug,[{...host,version:"old"}],false,reports)?.detail).not.toContain(date);
});
