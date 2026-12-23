import { describe, expect, it } from "vitest";
import { scheduleMissions } from "./campaignMissions";
import { campaignHonors, careerHonors } from "./campaignHonors";
import { campaignSummary } from "./campaign";

function finished(wins:boolean[],game="wolfenstein-enemy-territory") {
  const c=scheduleMissions(game,"event","a",[{id:"a",name:"Ace"},{id:"b",name:"Bee"}],new Date());
  for(const [index,win] of wins.entries()) {
    const chapter=c.chapters[index];
    const attempt="run-"+index;
    chapter.attempts.push(attempt);
    chapter.evidence={
      gameSlug:c.gameSlug,editionSlug:c.editionSlug,build:c.build,source:c.source,attempt,matchId:"match-"+index,
      mapId:chapter.mapId, finishedAt:chapter.startsAt,winner:c.players[win?0:1].team,players:c.players,
    };
    c.next++;
  }
  return c;
}

describe("campaign medals",()=>{
  it("requires individual participation and both sides of an ET objective",()=>{
    const c=finished([true,true,false]);
    expect(campaignSummary(c,"a").achievements.filter(a=>a.unlocked).map(a=>a.name)).toEqual(["Mail call","Special delivery"]);
    expect(campaignHonors(c,"b")[1].unlocked).toBe(false);
    for(const viewer of [undefined,"bot-2","stranger"])expect(campaignHonors(c,viewer).every(a=>!a.unlocked)).toBe(true);
    c.chapters[1].evidence!.players[0]={...c.players[0],bot:true};
    expect(campaignHonors(c,"a")[1].unlocked).toBe(false);
  });
  it("detects a duel comeback using the actual sequence, ignores demos and unverified starts",()=>{
    const c=finished([false,true],"openra");
    expect(campaignHonors(c,"a")[1].unlocked).toBe(true);
    expect(campaignHonors(c,"b")[1].unlocked).toBe(false);
    expect(careerHonors([{...c,source:"local-demo"}],"a")).toEqual([]);
    c.chapters[1].attempts.push("restart");
    expect(campaignHonors(c,"a")[1].unlocked).toBe(false);
    expect(campaignHonors(c, "a")[3].value).toBe(1);
  });
  it("credits each completed match once and never combines partial runs for a sweep",()=>{
    const c=finished([true,true,true,true,true]);
    expect(careerHonors([c,c],"a").filter(a=>a.unlocked)).toHaveLength(5);
    c.chapters[3].evidence!.matchId=c.chapters[2].evidence!.matchId;
    expect(careerHonors([c,finished([true,true])],"a")[4].value).toBe(4);
    expect(campaignHonors(c,"a")[3].unlocked).toBe(false);
  });
});
