import {it,expect} from "vitest";
import {savePlan,MB,usage,canReplace} from "./allowance";
it("limits a free account to 100 MB including outstanding uploads",()=>{
 const plan=savePlan(false);
 expect(plan.maxAccountBytes).toBe(100*MB);
 expect(savePlan(true).maxAccountBytes).toBe(2048*MB);
 const {usedBytes,reserved}=usage([{key:"a",bytes:60*MB},{key:"b",bytes:30*MB}],[
  {key:"new",bytes:38*MB,replaces:"b",expires:10},
  {key:"stale",bytes:100*MB,replaces:null,expires:3},
  {key:"a",bytes:60*MB,replaces:null,expires:10}
 ],5);
 expect(reserved).toBe(8*MB);
 expect(canReplace(usedBytes,reserved,0,2*MB,plan.maxAccountBytes)).toBe(true);
 expect(canReplace(usedBytes,reserved,0,2*MB+1,plan.maxAccountBytes)).toBe(false);
 expect(canReplace(usedBytes,reserved,60*MB,62*MB,plan.maxAccountBytes)).toBe(true);
 expect(canReplace(usedBytes,reserved,60*MB,62*MB+1,plan.maxAccountBytes)).toBe(false);
});
it("does not spend reductions before they are committed",()=>{
 expect(usage([{key:"a",bytes:100}],[{key:"b",bytes:1,replaces:"a",expires:10}],1).reserved).toBe(0);
});
