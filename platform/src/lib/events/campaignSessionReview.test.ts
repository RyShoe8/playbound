import { expect, it } from "vitest";
import { inspectObservation } from "./campaignObservationReview";
import { campaignHostProbe } from "./campaignHostProbe";

const ctf = "Game status: capture the flag on ac_test, game finished, match, 4 clients\nTeam  CLA:  2 players,  -10 frags,    3 flags\nTeam RVSF:  2 players,    5 frags,    2 flags";
const cs = (data:object) => "PB_CS2_REVIEW " + JSON.stringify({playersPerTeam:5,rounds:10,accountsVerified:false,...data});
const saves = (game:string,data:object) => "PB_SAVE_REVIEW " + JSON.stringify({game,accountsVerified:false,...data});
const night = 'PB_BALLISTICA_REVIEW {"scores":[0,3],"lower":true,"winner":0,"accountsVerified":false}';
const track = JSON.stringify([
  ["ManiaPlanet.BeginMap",[{Uid:"id"}]],["ManiaPlanet.BeginMatch",[]],
  ["TrackMania.PlayerFinish",[1,"private-driver",31000]],
  ["TrackMania.PlayerFinish",[1,"private-driver",30000]],
  ["TrackMania.PlayerFinish",[2,"private-second",35000]],
  ["ManiaPlanet.EndMatch",[[{Rank:1,Login:"private-driver",PlayerId:1,BestTime:30000},
    {Rank:2,Login:"private-second",PlayerId:2,BestTime:35000}],-1]],
  ["ManiaPlanet.EndMap",[{Uid:"id"}]],
]);

it.each([
  ["unreal-tournament-2004","0\tNG\ttime\tUTC\tCTF-Bridge\tBridge\tTeam\txGame.xCTFGame\tCTF\tNone\n0\tSG\n10\tT\t0\t1.00\tflag_cap\n100\tEG\tTimeLimit",
    "0\tNG\ttime\tUTC\tCTF-Bridge\tBridge\tTeam\txGame.xCTFGame\tCTF\tNone\n0\tSG\n10\tT\t0\t1\tflag_cap"],
  ["re-volt-rvgl",saves("re-volt-rvgl",{finishers:4,allClassified:true}),
    saves("re-volt-rvgl",{finishers:3,allClassified:false})],
  ["medal-of-honor-allied-assault","Allies win!","AXIS secured an objective"],
  ["hedgewars","PB_CLAN_REVIEW clan=0\nPB_CLAN_REVIEW clan=0","PB_CLAN_REVIEW clan=0\nPB_CLAN_REVIEW clan=1"],
  ["ysoccer",JSON.stringify([{stateId:"INTRO"},{stats:[{goals:2},{goals:1}]},{stateId:"FULL_TIME_STOP"},{stateId:"END"}]),
    JSON.stringify([{stateId:"INTRO"},{stats:[{goals:0},{goals:0}]},{stateId:"HALF_TIME_STOP"},{stateId:"END"}])],
  ["counter-strike-2",cs({interrupted:true}),cs({interrupted:true,scores:[8,2]})],
  ["counter-strike-2",cs({interrupted:false,scores:[8,2],sideSwitches:0}),cs({interrupted:false,scores:[8,3],sideSwitches:0})],
  ["assaultcube",ctf,ctf.replace("game finished","2 minutes remaining")],
  ["trackmania",track,track.replace("35000","0")],
  ["openttd","PB_GOAL_REVIEW goal=0 from=1 to=4","PB_GOAL_REVIEW goal=0 from=3 to=1"],
  ["bombsquad",night,night.replace("[0,3]","[0,0]")],
  ["morrowind",saves("morrowind",{quest:"a1_1_findspymaster",milestone:14,personalCredit:false}),
    saves("morrowind",{quest:"a1_1_findspymaster",milestone:14,personalCredit:true})],
  ["barotrauma",saves("barotrauma",{departure:0,arrival:2,firstCrossing:true}),
    saves("barotrauma",{departure:0,arrival:0,firstCrossing:true})],
  ["battlefield-1942-anthology",saves("battlefield-1942-anthology",{tickets:[0,7],leadingTeam:2}),
    saves("battlefield-1942-anthology",{tickets:[0,7],leadingTeam:1})],
])("limits %s review to a single matching anonymous excerpt", (game,good,bad)=>{
  const edition = campaignHostProbe(game,[],false)!.client;
  const check = (value:string) => inspectObservation(game,edition,value);
  const result = check(good);
  expect(result).toMatchObject({game,edition,stored:false,accountsVerified:false});
  expect(JSON.stringify(result)).not.toContain("private-");
  expect(()=>inspectObservation(game,"wrong",good)).toThrow();
  for (const invalid of [bad, good+"\n"+good, "chat "+good]) expect(()=>check(invalid)).toThrow();
});
it("matches each Trackmania finish to the final track, player and best time",()=>{
  for (const bad of [track.replace("30000","29000"),track.replace("private-second","new"),
    track.replace('"Uid":"id"', '"Uid":"wrong"'),track.replace('"Rank":1','"Rank":2')])
    expect(()=>inspectObservation("trackmania","official",bad)).toThrow();
});
