import { expect,it } from "vitest";
import { readFileSync } from "node:fs";
import { applyMissionSchedule, scheduleMissions } from "./campaignMissions";
import { planValorant } from "./valorant.server";
import { missionBriefing,closingDispatch } from "./missionBriefing";
import { campaignReview } from "./campaignReview";

const players=Array.from({length:10},(_,i)=>({id:String(i),name:"Pilot "+i}));
const start=new Date("2026-12-22T11:00:00Z");

it.each(["mindustry","factorio","valorant"])("delivers three distinct personalized %s dispatches",game=>{
  const val=game==="valorant";
  const c=val?planValorant("party","0",players,start,1):scheduleMissions(game,"party","0",players.slice(0,2),start);
  const titles=new Set<string>();
  const sheets=readFileSync("public/library-owned/"+game+".svg","utf8");
  expect(sheets.match(/<svg /g)).toHaveLength(4);
  expect(readFileSync("public/library-owned/preview.css","utf8")).toContain(game+".svg");
  const packager=readFileSync("../launcher/electron-builder.js","utf8");
  expect(packager).toContain('require("./scripts/sync-shared-ui")');
  expect(packager).toContain("beforePack: syncSharedUI");
  expect(readFileSync("../launcher/scripts/sync-shared-ui.js","utf8")).toContain(game+".svg");
  for(const [i,ch] of c.chapters.entries()){
    c.next=i;
    const mission=missionBriefing(c,"0")!;
    expect(mission.art).toBe(game);
    expect(mission.chapter).toBe(i+1);
    expect(mission.recipient).toBe("Pilot 0");
    expect(mission.lead).toContain("Pilot "+(val?2*(i+1):1));
    expect(mission.orders[0].goal).toBe(ch.briefing);
    expect(mission.note).toBeUndefined();
    expect(missionBriefing(c,"1")!.recipient).toBe("Pilot 1");
    expect(missionBriefing(c,"outside")!.lead).not.toContain("Pilot");
    titles.add(mission.title);
    ch.briefing="Meet ten minutes early";
    expect(missionBriefing(c,"0")!.note).toBe(ch.briefing);
    expect(closingDispatch(c,"0")).toBeUndefined();
    ch.evidence={winner:val?"Red":"Crew",players:[],gameSlug:game,editionSlug:"official",mapId:ch.mapId,
      finishedAt:ch.startsAt,attempt:String(i),source:c.source,build:c.build,matchId:String(i)};
  }
  expect(titles.size).toBe(3);
  c.next=3;
  expect(missionBriefing(c,"0")).toBeUndefined();
  expect(closingDispatch(c,"0")).toContain("Pilot 0");
  expect(closingDispatch(c,"outside")).not.toContain("Pilot");
});

it.each(["sonic-robo-blast-2-kart","goldeneye-source"])("queues %s without upgrading its evidence",slug=>{
  expect(campaignReview(slug,{source:"Campaign setup",status:"todo",detail:"Online"}))
    .toMatchObject({queued:true,level:"Partial"});
});

it("keeps irregular mission times scoped to one party and rejects incomplete or out-of-order dates", () => {
  const plan = (id: string) => scheduleMissions("openra", id, "0", players.slice(0, 2), start);
  const selected = plan("one");
  const other = plan("two");
  const original = other.chapters.map(ch => ch.startsAt);
  const times = [0, 2, 26, 122, 291].map(h => new Date(+start + h * 3600000).toISOString());
  const submitted = new Date(+start + 3000);
  expect(applyMissionSchedule(selected, times, submitted)).toBe(true);
  for (const invalid of [times.slice(1), [...times].reverse(), times.with(2, times[1]),
    times.with(0, new Date(+start - 60000).toISOString()), times.with(4, "invalid")]) {
    expect(applyMissionSchedule(selected, invalid, submitted)).toBe(false);
  }
  expect(selected.chapters.map(ch => ch.startsAt)).toEqual(times);
  expect(other.chapters.map(ch => ch.startsAt)).toEqual(original);
});
