import {it,expect} from "vitest";
import {automation,newRunner,runnerView} from "./campaignAutomation";
import {campaignSummary,editStory} from "./campaign";
import {applyMissionSchedule,etBuild,etMaps,scheduleMissions} from "./campaignMissions";

const now=Date.parse("2026-05-02T12:00:00Z");
const roster=Array.from({length:7},(_,i)=>({id:"p"+i,name:"Player "+i}));
const game=etBuild.gameSlug;
const setup=(count=2,slug=game as string)=>scheduleMissions(slug,"event","p0",roster.slice(0,count),new Date(now));
const ready=(i:number,profile?:number)=>({id:"p"+i,ready:true,profile});
type Host=Parameters<typeof automation>[1];
type Order=Parameters<Host>[0];

function fixture(count=2,slug=game as string){
  const doc={campaign:setup(count,slug),runner:newRunner("party")};
  const db={
    findOne:async()=>structuredClone(doc),
    updateOne:async(q:Record<string,number>,change:{$set:typeof doc})=>{
      if(q["runner.seq"]!==doc.runner.seq||q["campaign.revision"]!==doc.campaign.revision)return {matchedCount:0};
      if(flags.dropWrite&&change.$set.campaign.next>doc.campaign.next)throw Error("server selection timed out");
      Object.assign(doc,structuredClone(change.$set));
      return {matchedCount:1};
    }
  } as unknown as Parameters<typeof automation>[0];
  const calls:Order[]=[];
  const flags={dropWrite:false,fail:"",wrong:false,active:true,missing:-1};
  const host:Host=async o=>{
    calls.push(o);
    if(o.action===flags.fail)throw Error("Unavailable");
    const index=doc.campaign.next;
    return {host:"127.0.0.1",port:27960,running:flags.active,report:o.action!=="progress"||!flags.active?null:{
      ...(o.gameSlug===game?{}:{seats:o.seats,value:slug==="mindustry"?(index+1)*5:250}),map:o.map,build:o.build,attempt:flags.wrong?"other":o.attempt,seconds:20,winner:"allies",
      players:o.seats.map((s,seat)=>({seat,side:seat%2===index%2?"allies":"axis",bot:!s||seat===flags.missing,
        kills:s?seat+1:200,deaths:2,assists:1,xp:18}))
    }};
  };
  // No in-memory worker state survives the next request.
  const tick=(...args:Parameters<ReturnType<typeof automation>["tick"]>)=>automation(db,host).tick(...args);
  return {doc,tick,calls,flags};
}

it.each(["mindustry","factorio"])("plays three %s stages with the full crew, no fill and private seats",async slug=>{
  const {doc,tick,calls}=fixture(3,slug);
  const signIn=(i:number)=>({...ready(i),factoryName:"factory"+i});
  for(let i=0;i<3;i++){
    const t=now+i*86400000;
    await tick("event",t,signIn(0));
    await tick("event",t,signIn(1));
    expect(doc.runner.mission).toBeUndefined();
    if(slug==="factorio")await expect(tick("event",t,{...ready(2),factoryName:"FACTORY0"})).rejects.toThrow("different");
    const res=await tick("event",t,signIn(2));
    const order=doc.runner.mission!.order;
    expect(order.seats).toHaveLength(3);
    expect(res.view?.seatCode).toBe(slug==="mindustry"?order.seats[2]:undefined);
    expect(JSON.stringify(res)).not.toContain(order.seats[0]);
    const join=await tick("event",t+1,{id:"p1",join:true});
    expect(join.connect).toMatchObject({gameSlug:slug,host:"127.0.0.1",editionSlug:"official",port:27960});
    expect(join.connect).not.toHaveProperty("ticket");
    const finish=await tick("event",t+21000);
    expect(finish.done).toBe(i===2);
    expect(doc.campaign.next).toBe(i+1);
    expect(doc.campaign.chapters[i].evidence?.objective?.met).toBe(true);
  }
  expect(calls.filter(s=>s.action==="stop")).toHaveLength(3);
});
it("fails closed on a co-op report from a different attempt",async()=>{
  const {doc,tick,flags}=fixture(2,"mindustry");
  flags.wrong=true;
  await tick("event",now,ready(0));await tick("event",now,ready(1));await tick("event",now+21000);
  expect(doc.campaign.next).toBe(0);
  expect(doc.runner.mission).toBeUndefined();
});
it("plays five objectives as one human plus two bots per side, saves edits, and stops once per room",async()=>{
  const {doc,tick,calls}=fixture();
  for(let i=0;i<5;i++){
    const t=now+i*86400000;
    await tick("event",t,ready(0));
    expect(doc.runner.mission).toBeUndefined();
    const res=await tick("event",t,ready(1));
    const order=doc.runner.mission!.order;
    expect(order.map).toBe(etMaps[i]);
    expect(order.seats.filter(Boolean)).toHaveLength(2);
    expect(JSON.stringify(res)).not.toContain(order.seats[0]);
    const join=await tick("event",t+1,{id:"p1",join:true});
    expect(join.connect).toMatchObject({ticket:order.seats[1]});
    const finish=await tick("event",t+21000);
    expect(finish.done).toBe(i===4);
    expect(doc.campaign.next).toBe(i+1);
    if(!i){
      const win=campaignSummary(doc.campaign,"p0"),loss=campaignSummary(doc.campaign,"p1");
      expect(win.mission?.lead).toContain("You won");
      expect(loss.mission?.lead).toContain("other squad");
      expect(win.mission?.voice).toBe("Piper");
      expect(win.chapters[0].stats[2].name).toBe("Sparrow (bot)");
    }
    await tick("event",t+22000,ready(1));
    expect(doc.runner.mission).toBeUndefined();
    if(!i)doc.campaign=editStory(doc.campaign,"p0",0,"recap","The dispatch arrived.");
  }
  expect(calls).toHaveLength(15);
  const summary=campaignSummary(doc.campaign);
  expect(summary.ending).toContain("sack of letters");
  expect(summary.mission).toBeUndefined();
  expect(summary.teams.map(t=>t.wins)).toEqual([3,2]);
  expect(summary.totals).toHaveLength(2);
  expect(summary.totals[1]).toMatchObject({kills:10,assists:5,xp:90,played:5,wins:2});
  expect(summary.chapters[0].recap).toBe("The dispatch arrived.");
  expect(summary.chapters[0].generated).not.toContain("200");
  expect(summary.chapters[0].stats?.filter(p=>p.bot)).toHaveLength(4);
});
it.each([2,3,4,5,6])("fills remaining seats for %i humans",async count=>{
  const {doc,tick}=fixture(count);
  await tick("event",now,ready(0));
  await tick("event",now,ready(1));
  await tick("event",now+25000);
  expect(campaignSummary(doc.campaign).totals.length).toBe(count);
});
it("does not award bot performance to an absent human",async()=>{
  const {doc,tick,flags}=fixture(4);
  flags.missing=3;
  await tick("event",now,ready(0));await tick("event",now,ready(1));
  await tick("event",now+120000);
  expect(campaignSummary(doc.campaign).totals).toHaveLength(3);
});
it("rejects strangers, one-sided starts and stale results",async()=>{
  const {doc,tick,flags,calls}=fixture(4);
  await expect(tick("event",now,ready(6))).rejects.toThrow(/members/);
  await tick("event",now,ready(0)); await tick("event",now,ready(2));
  expect(calls).toHaveLength(0);
  await tick("event",now,ready(1));
  flags.wrong=true;
  await tick("event",now+21000);
  expect(doc.campaign.next).toBe(0);
  expect(doc.runner.message).toMatch(/verify/);
  expect(doc.runner.mission).toBeUndefined();
});
it("retries the same room and cleans up without re-scoring",async()=>{
  const {doc,tick,calls,flags}=fixture();
  flags.fail="start";
  await tick("event",now,ready(0));await tick("event",now,ready(1));
  flags.fail="stop";
  await tick("event",now+35000);
  expect(calls[0]).toEqual(calls[1]);
  await tick("event",now+65000);
  expect(doc.campaign.next).toBe(1);
  expect(doc.runner.mission?.stop).toBe(true);
  flags.fail="";
  await tick("event",now+98000);
  expect(calls.map(r=>r.action)).toEqual(["start","start","progress","stop","stop"]);
  expect(doc.campaign.next).toBe(1);
});
it("requires two different authenticated profile numbers for a duel",async()=>{
  const {doc,tick,calls}=fixture(2,"openra");
  expect(()=>setup(3,"openra")).toThrow();
  expect(()=>setup(1)).toThrow();
  expect(()=>setup(7)).toThrow();
  expect(runnerView(doc.campaign,doc.runner,"p0",now).needsProfile).toBe(true);
  await tick("event",now,ready(0,22));
  await expect(tick("event",now,ready(1,22))).rejects.toThrow();
  await tick("event",now,ready(1,33));
  expect(calls[0].seats).toEqual([22,33]);
  await tick("event",now+1,undefined,true);
  expect(calls.at(-1)?.action).toBe("stop");
});

it("keeps the match available for retry when saving its result fails",async()=>{
  const {doc,tick,calls,flags}=fixture();
  await tick("event",now,ready(0));await tick("event",now,ready(1));
  flags.dropWrite=true;
  await expect(tick("event",now+21000)).rejects.toThrow("Campaign changed");
  expect(doc.campaign.next).toBe(0);
  expect(doc.runner.mission?.stop).toBeFalsy();
  flags.dropWrite=false;
  await tick("event",now+82000);
  expect(calls.map(r=>r.action)).toEqual(["start","progress","progress","stop"]);
  expect(doc.campaign.next).toBe(1);
});

it("plays undated missions back to back and lets the same group resume months later", async () => {
  const {doc,tick,calls}=fixture();
  expect(applyMissionSchedule(doc.campaign,undefined,new Date(now))).toBe(true);
  expect(campaignSummary(doc.campaign,"p0").chapters.every(ch=>ch.flexible)).toBe(true);
  for (const [i,t] of [now,now+60000,now+90*86400000].entries()) {
    const before=await tick("event",t,{id:"p0"});
    expect(before.view).toMatchObject({next:i,scheduled:false,ready:false,available:false});
    await tick("event",t,ready(0));
    expect(doc.runner.mission).toBeUndefined();
    await tick("event",t,ready(1));
    expect(doc.runner.mission?.order.map).toBe(etMaps[i]);
    await tick("event",t+21000);
    expect(doc.campaign.next).toBe(i+1);
  }
  expect(calls.filter(c=>c.action==="stop")).toHaveLength(3);
});

it("only waits for dates the party deliberately picked", () => {
  const {doc}=fixture();
  const later=now+3600000;
  const slots=[null,new Date(later).toISOString(),null,null,null];
  expect(applyMissionSchedule(doc.campaign,slots,new Date(now))).toBe(true);
  const waiting=(at:number)=>runnerView(doc.campaign,doc.runner,"p0",at).scheduled;
  expect(waiting(now)).toBe(false);
  doc.campaign.next=1;
  expect(waiting(now)).toBe(true);
  expect(waiting(later)).toBe(false);
  doc.campaign.next=2;
  expect(waiting(later)).toBe(false);
  expect(doc.campaign.chapters[2].flexible).toBe(true);
});
