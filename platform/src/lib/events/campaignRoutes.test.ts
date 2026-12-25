import {describe,it,expect} from "vitest";
import {campaignSummary,applyFinal,beginChapter} from "./campaign";
import {routeFor} from "./campaignRoutes";
import {missionReader,scheduleMissions,applyMissionSchedule} from "./campaignMissions";
import {coopOrder,coopReader} from "./campaignCoop";
import {coopStories} from "../../../public/library-owned/coopStories.mjs";
import {campaignScores} from "../../../public/library-owned/campaignSamples.mjs";

const now=new Date("2026-01-01T12:00:00Z");
describe.each(coopStories)("$key",story=>{
  const roster=Array.from({length:story.seats},(_,i)=>({id:String(i),name:"Crew "+i}));
  const start=(players=roster)=>scheduleMissions(story.slug,"event","0",players,now,1,story.key);
  it("requires a complete roster and the correct game",()=>{
    expect(()=>start(roster.slice(1))).toThrow();
    expect(()=>scheduleMissions("factorio","event","0",roster,now,1,story.key)).toThrow();
  });
  it("scores each stage once and summarizes the right players",async()=>{
    const r=routeFor(story.key)!;
    let c=start();
    expect(applyMissionSchedule(c,undefined,now)).toBe(true);
    for(let i=0;i<3;i++){
      expect(campaignSummary(c,"1").mission?.recipient).toBe("Crew 1");
      const order=coopOrder(c,{});
      expect(order).toMatchObject({route:story.key,map:r.maps[i],stage:i});
      c=beginChapter(c,order.attempt,missionReader(c.gameSlug,story.key));
      const report={...order,value:1,stats:roster.map((_,seat)=>[seat+1,2,3]),seconds:90};
      const reader=(data:unknown)=>coopReader(c,order,data,+now,+now+100000);
      for(const bad of [{stage:i+1},{route:"another"},{stats:[]},{seats:order.seats.slice().reverse()},{map:"wrong"}])
        await expect(applyFinal(c,reader({...report,...bad}),order.attempt)).rejects.toThrow();
      c=await applyFinal(c,reader(report),order.attempt);
      expect((await applyFinal(c,reader(report),order.attempt)).next).toBe(i+1);
    }
    const summary=campaignSummary(c,"0");
    expect(summary.chapters[0].stats[0].decision).toBe("Won");
    expect(summary.chapters[0].recap).toContain("Crew 1");
    expect(summary.achievements.filter(b=>b.unlocked)).toHaveLength(3);
    expect(campaignSummary(c,"outsider").achievements.some(b=>b.unlocked)).toBe(false);
    expect(summary.ending).toContain(story.chapters[2].name);
    expect(summary.totals[1].campaignStats).toEqual([6,6,9]);
    expect(campaignScores(summary.totals,false,true,c.gameSlug).rows[1].values).toEqual(["3","3","6","6","9"]);
  });
});
