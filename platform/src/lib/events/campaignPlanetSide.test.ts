import { checkRecordingSample } from "./campaignReviewFixture";
import { expect, it } from "vitest";
import { checkPlanetSideCapture } from "./campaignPlanetSide";

const roster = ["9007199254740992","9007199254740993"].map((account,i)=>({
  id:"p"+i, team:"squad", side:"2", bot:false, account,
}));
const b = {attempt:"test",match:"test",map:"8",build:"private",startedAfter:1700000000000,
  endedBy:1700000090000,goal:{world:"17",objective:"100"},roster};
const scope = {world_id:"17",zone_id:"8",facility_id:"100",timestamp:"1700000001"};
const flip = {...scope,event_name:"FacilityControl",new_faction_id:"2",old_faction_id:"1"};
const [a,c] = roster.map(p=>({...scope,event_name:"PlayerFacilityCapture",character_id:p.account}));

it("matches exact character IDs on both sides of an out-of-order ownership event",()=>{
  expect(checkPlanetSideCapture(b,[c,flip,a])).toEqual({matchedSeats:2,facility:"100",faction:"2",
    capturedAt:1700000001000,attemptVerified:false,buildVerified:false});
});

it("rejects ambiguous claims, defenses and other facility events",()=>{
  for(const events of [
    [a,c],[flip,a],[flip,a,a],[flip,a,c,flip],[flip,a,c,c],[flip,c,{...a,character_id:Number(a.character_id)}],
    [flip,c,{...a,character_id:"99"}],[flip,a,{...c,event_name:"PlayerFacilityDefend"}],
    [{...flip,old_faction_id:"2"},a,c],[{...flip,new_faction_id:"3"},a,c],
    ...["world_id","zone_id","facility_id","timestamp"].map(field=>[flip,a,{...c,[field]:"42"}]),
  ]) expect(()=>checkPlanetSideCapture(b,events)).toThrow();
  for (const change of [
    {map:"81"},{endedBy:b.startedAfter},{goal:{world:"17",objective:"99"}},{goal:undefined},
    ...[{bot:true},{team:"other"},{account:roster[0].account},{id:roster[0].id}].map(p=>({
      roster:[roster[0],{...roster[1],...p}],
    })),
  ]) expect(()=>checkPlanetSideCapture({...b,...change},[flip,a,c])).toThrow();
});

it("checks native files through the offline review command", async () => {
  await checkRecordingSample("planetside-2",b,[[c,flip,a]],{matchedSeats:2,facility:"100"});
});
