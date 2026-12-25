import { expect,it } from "vitest";
import { captureRound } from "./campaignCaptures.server";
import { demo,report,rescue } from "./campaignCaptureFixtures";
import { duneWinner } from "./campaignDune.server";
import { readTracker } from "./campaignTracker.server";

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
it("distinguishes rescued players from the rest of the team",()=>{
  expect(parse(rescue()).players.map(p=>p.extracted)).toEqual([false,true]);
  expect(parse(rescue(false)).result).toMatchObject({cleared:false});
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
