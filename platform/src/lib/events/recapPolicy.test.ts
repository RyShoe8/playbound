import {it,expect,afterEach,vi} from "vitest";
import {scheduleMissions} from "./campaignMissions";
import {eligible,matches,storyFor,recapRoster} from "./recapPolicy";
import {automation,newRunner} from "./campaignAutomation";
import {leaseValid} from "./recapJobs.server";

const now=Date.now();
const event="a".repeat(24);
const players=[{id:"A",name:"Commander"},{id:"B",name:"Field marshal"}];
function duel(){
  return scheduleMissions("openra",event,"A",players,new Date(now));
}
afterEach(()=>{vi.unstubAllEnvs();});
it("needs both commanders, an approved campaign and an exact build",()=>{
  const c=duel();
  vi.stubEnv("PLAYBOUND_RECAP_EVENTS","");
  expect(eligible(c,{A:true,B:true})).toBeFalsy();
  vi.stubEnv("PLAYBOUND_RECAP_EVENTS","*");
  expect(eligible(c,{A:true,B:true})).toBe(false);
  vi.stubEnv("PLAYBOUND_RECAP_EVENTS",event);
  expect(eligible(c,{A:true})).toBeFalsy();
  expect(eligible(c,{A:true,B:true})).toBe(true);
  expect(eligible({...c,build:"other"},{A:true,B:true})).toBe(false);
});
it.each([true,false])("forwards only unanimous consent to the host without leaking seats (%s)",async both=>{
  vi.stubEnv("PLAYBOUND_RECAP_EVENTS",event);
  const doc={campaign:duel(),runner:newRunner(event)};
  const db={findOne:async()=>structuredClone(doc),updateOne:async(_:unknown,write:{$set:typeof doc})=>{
    Object.assign(doc,structuredClone(write.$set));return {matchedCount:1};
  }};
  const start=vi.fn(async()=>({host:"localhost",port:1234,running:true,report:null}));
  const app=automation(db as never,start);
  await app.tick(event,now,{id:"A",profile:123,highlights:true,ready:true});
  const result=await app.tick(event,now,{id:"B",profile:456,highlights:both,ready:true});
  expect(doc.runner.mission?.order.recapEvent).toBe(both?event:undefined);
  expect(JSON.stringify(result)).not.toContain("highlights");
});
it("keeps later wins out of the closing score and rejects superseded evidence",()=>{
  const c=duel(),t={event,chapter:0,attempt:"c".repeat(32),match:"d".repeat(64),version:1 as const,created:now};
  expect(matches(c,t)).toBe(false);
  c.next=2;
  for(const ch of c.chapters.slice(0,2))ch.evidence={...c,mapId:ch.mapId,matchId:t.match,attempt:t.attempt,
    winner:"North",finishedAt:new Date().toISOString(),players:[{id:"B",team:"South",outcome:"Lost"},{id:"A",team:"North",outcome:"Won"}]};
  const story=storyFor(c,t);
  expect(story.roster).toEqual([
    {name:"Commander",team:"North",seat:0,bot:false,outcome:"Won",wins:1},
    {name:"Field marshal",team:"South",seat:1,bot:false,outcome:"Lost",wins:0}
  ]);
  expect(story.mission).toBe(1);
  expect(storyFor(c,t).score).toBe("North 1    /    South 0");
  expect(matches(c,{...t,match:"old"})).toBe(false);
  expect(matches(c,{...t,attempt:"old"})).toBe(false);
});
it("credits a substitute by callsign and preserves the server's team and stats",()=>{
  const c=scheduleMissions("wolfenstein-enemy-territory",event,"A",players,new Date(now));
  const ch=c.chapters[1];
  ch.evidence={...c,mapId:ch.mapId,matchId:"fixture",attempt:"run",winner:"Baker",finishedAt:new Date(now).toISOString(),
    players:c.players.map((p,i)=>({id:p.id,team:p.team,outcome:i%2?"Won":"Lost",bot:i!==0,
      kills:i,losses:2,assists:1,score:12}))};
  const cast=recapRoster(c,1);
  expect(cast[0]).toMatchObject({name:"Commander",bot:false,team:"Axis"});
  expect(cast[1]).toMatchObject({name:"Hawk",bot:true,team:"Allies",kills:1,deaths:2,xp:12,assists:1});
  expect(JSON.stringify(cast)).not.toContain("Field marshal");
});
it("rejects stale, cancelled and timed out renderers",()=>{
  const j={status:"rendering" as const,created:now,until:now+100,lease:"fresh"};
  expect(leaseValid(j,"fresh",now)).toBe(true);
  expect(leaseValid(j,"old",now)).toBe(false);
  expect(leaseValid({...j,status:"withdrawn"},"fresh",now)).toBe(false);
  expect(leaseValid(j,"fresh",now+100)).toBe(false);
});
