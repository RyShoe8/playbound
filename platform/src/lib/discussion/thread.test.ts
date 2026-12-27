import {describe,it,expect} from "vitest";
import {flattenThread} from "./thread";
const item=(id:number,parent?:number)=>({_id:String(id),quotedReplyId:parent?String(parent):null,createdAt:new Date(id*1000)});
const list=[item(1),item(2),item(3,1),item(4,1),item(5,3)];
describe("discussion threads",()=>{
 it("sorts siblings without separating their children",()=>{
   const rows=flattenThread(list,"top",{"1":-1,"4":3},new Set());
   expect(rows.map(r=>[r.comment._id,r.depth,r.descendants])).toEqual([["2",0,0],["1",0,3],["4",1,0],["3",1,1],["5",2,0]]);
   expect(flattenThread(list,"new",{},new Set(["1"])).map(r=>r.comment._id)).toEqual(["2","1"]);
   expect(flattenThread(list,"old",{},new Set(["3"])).map(r=>r.comment._id)).toEqual(["1","3","4","2"]);
 });
 it("keeps orphaned replies and terminates invalid loops",()=>{
   const rows=flattenThread([item(1,2),item(2,1),item(3,8),item(4,4)],"old",{},new Set());
   expect(rows.map(r=>r.comment._id).sort()).toEqual(["1","2","3","4"]);
 });
 it("can collapse a very long conversation",()=>{
   const rows=flattenThread(Array.from({length:12000},(_,i)=>item(i+1,i)),"old",{},new Set(["1"]));
   expect(rows).toHaveLength(1);
   expect(rows[0].descendants).toBe(11999);
 });
});
