import {describe,it,expect} from "vitest";
import {campaignArtwork} from "./campaignTemplates";
import {planFromTemplate,applyFinal,beginChapter,planCampaign,campaignSummary,editStory} from "./campaign";

const identity={source:"test-fixture",gameSlug:"openra",editionSlug:"official",build:"1.0"};
const players=[{id:"a",name:"Alex",team:"North"},{id:"b",name:"Robin",team:"West"}];
const chapter={name:"Narrow passage",mapId:"1",startsAt:"2026-04-05T01:00:00Z"};
const input={...identity,template:{key:"northline",version:1},players,eventId:"campaign",organizerId:"a",name:"Example",
  chapters:[chapter,{...chapter,name:"Port",mapId:"2",startsAt:"2026-04-06T01:00:00Z"}]};
const report={...identity,matchId:"match-1",attempt:"first",winner:"North",mapId:"1",
  finishedAt:"2026-04-05T01:43:00Z",players:players.map((m,i)=>({...m,kills:i?0:1,losses:i?1:0}))};
const reader={...identity,readFinal:async()=>report};
const start=()=>beginChapter(planCampaign(input,reader),"first",reader);
describe("trusted campaign results",()=>{
 it("builds the five OpenRA briefings from the template and preserves host edits",()=>{
   const schedule=Array.from({length:5},(_,i)=>({mapId:"map-"+i,startsAt:new Date(2030,1,3+i).toISOString()}));
   expect(()=>planFromTemplate({...input,schedule:schedule.slice(1)},reader)).toThrow(/one map/);
   const first=planFromTemplate({...input,schedule},reader);
   const custom=planFromTemplate({...input,schedule:schedule.map((s,i)=>i?s:{...s,briefing:"Gather at the station."})},reader);
   expect(first.name).toBe("Northline");
   expect(first.chapters[0].briefing).toContain("rail yard");
   expect(custom.chapters[0].briefing).toBe("Gather at the station.");
   expect(first.chapters[4]).toMatchObject({name:"Wintergate",mapId:"map-4"});
   const look=campaignSummary(first).template;
   expect(look.section).toBe("Operations desk");
   const art=["https://example.invalid/ridge","https://example.invalid/train"];
   expect(campaignArtwork(look,art)).toBe(art[0]);
   expect(campaignArtwork({...look,screenshotIndex:1},art)).toBe(art[1]);
   expect(campaignArtwork(look,["file:///x"],art[0])).toBe(art[0]);
 });
 it("requires matching automatic coverage, a unique roster and ordered maps",()=>{
   expect(()=>planCampaign({...input,template:{key:"northline",version:2}},reader)).toThrow(/template/);
   for(const variant of [{gameSlug:"unrelated"},{editionSlug:"expansion"}]){
     expect(()=>planCampaign({...input,...variant},{...reader,...variant})).toThrow(/template/);
   }
   expect(()=>planCampaign(input)).toThrow(/unavailable/);
   expect(()=>planCampaign(input,{...reader,build:"2.0"})).toThrow(/unavailable/);
   expect(()=>planCampaign({...input,players:[...players,players[0]]},reader)).toThrow(/Assign/);
   expect(()=>planCampaign({...input,chapters:[chapter,chapter]},reader)).toThrow(/order/);
 });
 it("rejects late results and a different build, player, team, map, time or outcome",async()=>{
   await expect(applyFinal(beginChapter(start(),"second",reader),reader,"first")).rejects.toThrow(/Superseded/);
   for(const change of [{build:"other"},{editionSlug:"standalone"},{mapId:"3"},{winner:"Other"},{finishedAt:"2026-01-01T00:00:00Z"},
     {players:[players[0],players[0]]},{players:[players[0],{...players[1],id:"x"}]},{players:[players[0],{...players[1],team:"North"}]}]){
     await expect(applyFinal(start(),{...identity,readFinal:async()=>({...report,...change})},"first")).rejects.toThrow();
   }
 });
 it("keeps evidence on host edits, does not count a retry twice, and resumes",async()=>{
   const current=start();
   expect(beginChapter(current,"first",reader)).toBe(current);
   expect(()=>editStory(current,"a",0,"recap","Too early")).toThrow();
   const won=await applyFinal(current,reader,"first");
   expect(await applyFinal(won,reader,"first")).toBe(won);
   expect(campaignSummary(won).chapters[0].recap).toContain("Alex led the attack with 1 confirmed kill");
   expect(()=>editStory(won,"b",0,"recap","No")).toThrow(/Organizer/);
   const edited=editStory(won,"a",0,"recap","A close fight.");
   expect(edited.chapters[0].evidence).toEqual(won.chapters[0].evidence);
   expect(campaignSummary(edited).chapters[0].recap).toBe("A close fight.");
   expect(campaignSummary(editStory(edited,"a",0,"recap",""))).toEqual({...campaignSummary(won),revision:edited.revision+1});
   const next=beginChapter(JSON.parse(JSON.stringify(edited)),"second",reader);
   const result={...report,players,winner:null,attempt:"second",mapId:"2",finishedAt:"2026-04-06T02:00:00Z"};
   await expect(applyFinal(next,{...identity,readFinal:async()=>result},"second")).rejects.toThrow(/match/);
   const final=await applyFinal(next,{...identity,readFinal:async()=>({...result,matchId:"match-2"})},"second");
   expect(campaignSummary(final).chapters[1].recap).toBe("Neither side broke the deadlock at Port. North won the campaign.");
   expect(campaignSummary(final,"b").teams[0]).toMatchObject({team:"West",mine:true,record:["Loss","Draw"]});
   expect(campaignSummary(final).teams.some(t=>t.mine)).toBe(false);
   expect(campaignSummary(final).teams.map(t=>t.wins)).toEqual([1,0]);
   expect(()=>beginChapter(final,"third",reader)).toThrow(/complete/);
 });
});
