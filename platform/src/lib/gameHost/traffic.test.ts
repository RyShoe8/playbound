import {expect,it} from "vitest";
import {customerTraffic,eventKey} from "./traffic";
import type {NetworkReport,TrafficEvent} from "./client";

const event={key:"mine",kind:"customer",game:"cs2",level:"normal",at:42,version:1,active:false,reasons:["private"]} as TrafficEvent;
const report={updated:42,rooms:[{key:"mine",kind:"customer",state:"open"}],
 protection:{at:42,valid:true,node:{cpu:99},rooms:{mine:{pps:5,rejected:2,level:"normal",mode:"private"},other:{pps:999}},
 events:[event,{...event,key:"other",level:"emergency"}]}} as unknown as NetworkReport;
it("only exposes this customer's aggregates",()=>{
 const t=customerTraffic(report,"mine",45);
 expect(t.incoming).toBe(5);
 expect(t.events).toEqual([{at:42,level:"normal",active:false}]);
 expect(JSON.stringify(t)).not.toMatch(/other|private|cpu|emergency/);
 expect(customerTraffic(report,"other",45).incoming).toBeNull();
 expect(customerTraffic(report,"mine",72).level).toBe("unavailable");
});
it("keeps transitions separate across nodes and policies",()=>{
 expect(eventKey("a",event)).not.toBe(eventKey("b",event));
 expect(eventKey("a",event)).not.toBe(eventKey("a",{...event,active:true}));
});
