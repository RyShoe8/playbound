import {describe,expect,it} from "vitest";
import {duelStories} from "../../../public/library-owned/duelStories.mjs";
import {campaignScores} from "../../../public/library-owned/campaignSamples.mjs";
import {applyFinal,beginChapter,campaignSummary} from "./campaign";
import {duelPlan,duelSlugs,replayGame,ticketDuelReader,usesProfiles} from "./campaignDuels";
import {missionReader,scheduleMissions} from "./campaignMissions";
import {campaignCheck,hostedCampaign} from "./campaignVerification";
import {campaignHonors} from "./campaignHonors";
import {closingDispatch,missionBriefing} from "./missionBriefing";

const people=[{id:"one",name:"Ace"},{id:"two",name:"Skye"}];
const seats:[string,string]=["a".repeat(32),"b".repeat(32)];
const start=Date.parse("2026-01-01T00:00:00Z");
const order=(slug:string,stage:number)=>({attempt:String(stage+1).repeat(32),map:duelPlan(slug)!.maps[stage],build:duelPlan(slug)!.build,seats});
const report=(slug:string,stage:number,winner:0|1=0)=>({...order(slug,stage),winner,seconds:300,
  players:[0,1].map(i=>i===winner?{score:15,kills:14,deaths:6}:{score:-1,kills:6,deaths:15})});

describe.each(duelSlugs.filter(slug=>!usesProfiles(slug)))("%s duels",slug=>{
  it("plays three matches from the server's own report",async()=>{
    let campaign=scheduleMissions(slug,"event","one",people,new Date(start));
    const story=duelStories.find(duel=>duel.slug===slug)!;
    for(const [stage,winner] of ([0,1,0] as const).entries()){
      expect(missionBriefing(campaign,"one")).toMatchObject({title:story.chapters[stage].title,recipient:"Ace",art:story.key});
      expect(missionBriefing(campaign,"two")!.lead).toContain(story.contact+" Ace.");
      const mission=order(slug,stage),day=start+stage*86400000;
      campaign=beginChapter(campaign,mission.attempt,missionReader(slug));
      campaign=await applyFinal(campaign,ticketDuelReader(campaign,mission,report(slug,stage,winner),day,day+600000),mission.attempt,["one","two"]);
      expect(campaign.chapters[stage].evidence!.winner).toBe(campaign.players[winner].team);
      expect(campaign.chapters[stage].evidence!.players[1-winner].score).toBeUndefined();
    }
    expect(closingDispatch(campaign,"one")).toContain(story.ending[0]);
    expect(closingDispatch(campaign,"two")).toContain(story.ending[1]);
    expect(closingDispatch(campaign)).toContain("Ace won the campaign 2–1");
    expect(campaignHonors(campaign,"one").map(b=>b.unlocked)).toEqual([true,true,true,false]);
    expect(campaignHonors(campaign,"two").map(b=>b.unlocked)).toEqual([true,true,false,false]);
    const summary=campaignSummary(campaign);
    expect(campaignScores(summary.chapters[0].stats,false,false,slug).labels).toContain(story.race?"Time":story.counts?story.counts:story.strategy?"Losses":"Deaths");
  });
  it("refuses a report from another match, map, build or player",async()=>{
    const campaign=scheduleMissions(slug,"event","one",people,new Date(start));
    const mission=order(slug,0),good=report(slug,0),plan=duelPlan(slug)!;
    const read=(raw:unknown,now=start+600000)=>ticketDuelReader(campaign,mission,raw,start,now).readFinal(mission.attempt);
    await expect(read(good)).resolves.toMatchObject({winner:"North"});
    for(const change of [{attempt:"f".repeat(32)},{map:"other"},{build:"other"},{seats:[seats[1],seats[0]]},...(plan.bySide?[]:[{winner:1}]),{winner:null},{extra:1},
      ...(plan.bySide?[]:[{players:[good.players[0],good.players[0]]}]),{winner:2}])
      await expect(read({...good,...change})).rejects.toThrow();
    await expect(read(good,start+60000)).rejects.toThrow();
  });
});
describe.each(duelSlugs)("%s campaign",slug=>{
  it("passes the campaign check on the exact server build",()=>{
    const {build}=hostedCampaign(slug)!;
    const host={slug,edition:null,version:build,ready:true,verified:true};
    expect(campaignCheck(slug,[host],false,null)).toMatchObject({status:"live"});
    expect(campaignCheck(slug,[{...host,version:"other"}],false,null)?.status).toBe("blocked");
    expect(hostedCampaign(slug,"some-mod")).toBeNull();
  });
});
it("lets the last side standing win with the lower score only where sides decide",async()=>{
  expect(duelSlugs.filter(slug=>duelPlan(slug)!.bySide)).toEqual(["unvanquished","warzone-2100","supertuxkart","0ad","openttd","freeciv","hedgewars"]);
  const campaign=scheduleMissions("unvanquished","event","one",people,new Date(start)),mission=order("unvanquished",0);
  const read=ticketDuelReader(campaign,mission,{...report("unvanquished",0),winner:1},start,start+600000);
  await expect(read.readFinal(mission.attempt)).resolves.toMatchObject({winner:"South"});
});
it("shows race times and says who never finished",()=>{
  const row=(name:string,score:number)=>({name,team:name,decision:"win",score});
  const table=campaignScores([row("Ace",1891),row("Skye",0)],false,false,"supertuxkart");
  expect(table.rows.map((r:{values:string[]})=>r.values.at(-1))).toEqual(["3:09.1","Didn’t finish"]);
});
it("shows what each company was worth",()=>{
  const row=(name:string,score:number)=>({name,team:name,decision:"win",score});
  expect(campaignScores([row("Ace",1214),row("Skye",0)],false,false,"openttd").rows.map((r:{values:string[]})=>r.values.at(-1))).toEqual(["£1,214k","£0k"]);
});
it("needs two people",()=>{
  expect(()=>scheduleMissions("openarena","event","one",people.slice(0,1),new Date(start))).toThrow();
  expect(duelPlan("openra")).toBeUndefined();
});
it("reads only OpenRA engine games from a recording",()=>{
  expect(duelSlugs.filter(usesProfiles)).toEqual(["openhv"]);
  expect(usesProfiles("openra")).toBe(true);
  expect(replayGame("openra")).toBeUndefined();
  expect(replayGame("xonotic")).toBeUndefined();
  expect(replayGame("openhv")).toMatchObject({mod:"hv",build:"20250725",source:"openhv-server-replay-v1"});
});
