import { expect,it } from "vitest";
import { captureRound } from "./campaignCaptures.server";
import { demo,report,rescue } from "./campaignCaptureFixtures";
import { duneWinner } from "./campaignDune.server";
import { readTracker } from "./campaignTracker.server";
import { deflateSync, inflateSync } from "node:zlib";

const started=1700000000000;
const meta={map:"nmo_broadway",started,ended:started+60000,attempt:"a",match:"m",build:"v1"};
const roster=["1","2"].map(id=>({account:id,id,side:"crew",team:"team",bot:false}));
const b={...meta,roster,startedAfter:started,endedBy:meta.ended,goal:{objective:"extract"}};
const accounts=new Set(["1","2"]);
const parse=(body:object)=>captureRound("no-more-room-in-hell",b,{...meta,...body});

it("requires a complete single replay and stable faction assignments",()=>{
  const file=Buffer.from(demo(started),"base64");
  expect(()=>readTracker(Buffer.from(demo(started,true,true),"base64"),accounts)).toThrow("faction");
  expect(()=>readTracker(file.subarray(0,-2),accounts)).toThrow();
  expect(()=>readTracker(Buffer.concat([file,file]),accounts)).toThrow("trailing");
  expect(()=>readTracker(file,new Set(["1","unknown"]))).toThrow("participants");
  expect(()=>captureRound("project-reality-bf2",b,{...meta,source:"tracker",demo:demo(started)})).toThrow("Unrelated");
});

function winner(...reports:string[]){
  return duneWinner(reports.map(r=>Buffer.from(r,"base64")),accounts,"arena","m");
}
it("rejects an unchanged Tracker opening scoreboard and returning accounts even on another slot",()=>{
  const raw=inflateSync(Buffer.from(demo(started),"base64"));
  const closing=raw.subarray(-3);
  const packets:Buffer[]=[];
  for(let i=0;i<raw.length;){
    const next=i+2+raw.readUInt16LE(i);
    packets.push(raw.subarray(i,next));
    i=next;
  }
  const joined=packets.find(p=>p[2]===0x11)!;
  const noScore=packets.filter(p=>![0x52,0x53].includes(p[2]));
  expect(()=>readTracker(deflateSync(Buffer.concat(noScore)),accounts)).toThrow("Incomplete");
  const back=Buffer.from(joined);
  back[3]=9;
  const leave=Buffer.from([2,0,0x12,joined[3]]);
  const rejoin=Buffer.concat([raw.subarray(0,-3),leave,back,closing]);
  expect(()=>readTracker(deflateSync(rejoin),accounts)).toThrow("Repeated");
});
it("rejects an unfinished surrender or one-sided Dune game metadata",()=>{
  expect(()=>winner(report("2",1,1,{FINI:0}),report("1",2))).toThrow();
  expect(()=>winner(report("1",0,1,{"GID ":"m"}),report("2"))).toThrow("disagree");
});
it("confirms a surrender from both Dune clients in either order",()=>{
  expect(winner(report("2",1),report("1",2))).toBe("1");
  expect(winner(report("2",2,0),report("1",1,0))).toBe("2");
});
it.each([["TICK",10],["SCEN","another"],["SPC0",1],["AIPL",1],["LCN1",1],["PL_0","Other"],["FINI",0],["ENDS",3],["ENDS",4],["CMP1",8]] as const)(
  "refuses an unrelated or inconclusive Dune field %s=%s",(field,value)=>{
    expect(()=>winner(report("1"),report("2",0,1,{[field]:value}))).toThrow();
  });
it("rejects copies of the same report and truncated Dune files",()=>{
  expect(()=>winner(report("1"),report("1"))).toThrow("disagree");
  expect(()=>winner(report("1"),report("2").slice(0,-4))).toThrow("Incomplete");
});
it("requires a head-to-head match between human players for Dune",()=>{
  const capture={...meta,source:"cncnet",reports:[report("1"),report("2")]};
  expect(()=>captureRound("dune-2000",b,capture)).toThrow("opposing human");
  expect(()=>captureRound("dune-2000",{...b,roster:[roster[0],{...roster[1],side:"other",bot:true}]},capture)).toThrow("opposing human");
});
it("distinguishes rescued players from the rest of the team",()=>{
  expect(parse(rescue()).players.map(p=>p.extracted)).toEqual([false,true]);
  expect(parse(rescue(false)).result).toMatchObject({cleared:false});
});
it("reads the from_zone flag without treating it as a substitute for an extraction event",()=>{
  const body=rescue();
  const events=body.events.map(e=>e.name==="player_extracted"?{...e,from_zone:true}:e);
  expect(parse({...body,events}).players.map(p=>p.extracted)).toEqual([false,true]);
  expect(()=>parse({...body,events:events.map(e=>e.name==="player_extracted"?{...e,name:"zone_enter"}:e)})).toThrow();
});
it("rejects survival maps, re-used IDs, strangers and contradictory pickups",()=>{
  const {events,connections}=rescue();
  expect(()=>parse({...rescue(),map:"nms_northway"})).toThrow();
  expect(()=>parse({...rescue(),connections:[connections[0],connections[0]]})).toThrow();
  for(const edit of [
    [events[0],events[1],events[3]],
    [...events.slice(0,3),events[2],events[3]],
    [...events.slice(0,3),{name:"extraction_expire"}],
    [events[0],events[1],{name:"player_extracted",player_id:45},events[3]],
    [...events,{name:"nmrih_round_begin"}],
  ])expect(()=>parse({...rescue(),events:edit})).toThrow();
});
