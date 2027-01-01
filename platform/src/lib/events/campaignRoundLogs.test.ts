import { checkRecordingSample } from "./campaignReviewFixture";
import { expect, it } from "vitest";
import { checkFearScoreboard, checkRebornRound } from "./campaignRoundLogs";

const roster=["red","blue","red","blue"].map((team,i)=>({
  id:"p"+i,team,side:team==="red"?"1":"2",bot:false,account:"uid"+i,
}));
const b={roster,attempt:"one",match:"one",map:"wake",build:"0.4.8.14",startedAfter:1,endedBy:9};
const links=roster.map(({id,account,team},i)=>({id,account,team,name:"Test Pilot "+i}));
const logs=links.map(({name},i)=>"[info] BF server stats: round over, "+name+(i%2?" lost":" won"));
const end="BF rotation: the round is over; Iwo Jima in 15 s";

it("checks a Reborn round against a separately supplied roster without printing names",()=>{
  const lines=[...logs].reverse().concat(end).join("\r\n");
  expect(checkRebornRound(b,lines,links)).toEqual({matchedNames:4,reportedWinner:"red",accountsVerified:false});
  for(const invalid of [
    links.slice(1), [...links,links[1]], [...links.slice(1),{...links[0],name:"test pilot 1"}],
    [...links.slice(1),{...links[0],id:"unknown"}],
    [...links.slice(1),{...links[0],account:"visitor"}],
    [...links.slice(1),{...links[0],team:"blue"}],
    links.map(({id,name})=>({id,name})),
  ]) expect(()=>checkRebornRound(b,lines,invalid)).toThrow();
});

it("rejects split results, a second round, missing names, bots and ambiguous victories",()=>{
  for (const lines of [
    logs, [end,...logs], [...logs,end,end], [...logs,logs[1],end], [...logs.slice(1),end],
    [...logs.map(l=>l.replace("lost","won")),end],[...logs.map(l=>l.replace("won","lost")),end],
    [logs[0].replace("won","lost"),...logs.slice(1),end],
    [logs[0].replace("Pilot","Visitor"),...logs.slice(1),end],
  ]) expect(()=>checkRebornRound(b,lines.join("\n"),links)).toThrow();
  expect(()=>checkRebornRound({...b,roster:roster.map(p=>({...p,bot:true}))},[...logs,end].join("\n"),links)).toThrow();
});

function stats(i:number) {
  return ["Player: Same (uid: uid"+i+")","Score: "+(i+2),"Kills: 1","Deaths: 2","Suicides: 0","Team Kills: 0","Objective: "+i];
}
const stamp="[Mon Dec 28 15:12:09 2026] ";
const text=["**** Results for Map Factory ****","Team: Team 1",...stats(0),...stats(2),"Team: Team 2",...stats(1),...stats(3)]
  .map(line=>stamp+line).join("\r\n");

it("uses Combat UIDs even for repeated names, without inferring a winner from kills",()=>{
  expect(checkFearScoreboard(b,text)).toEqual({matchedUids:4,winnerVerified:false,totals:{
    red:{players:2,score:6,objective:2},blue:{players:2,score:8,objective:4},
  }});
});

it("rejects incomplete, malformed or mixed scoreboards",()=>{
  for(const broken of [
    text.replace("uid0","uid1"),text.replace("uid2","uid0"),text.replace("uid0","unknown"),
    text.replace("Team 1","Team 2"),text.replace("15:12:09","15:12:10"),text.replace("Score: 2","Score: -1"),
    text.replace(stamp+"Team Kills: 0\r\n",""),text.replace("Objective: 0","Score: 0"),
    text.slice(0,text.lastIndexOf("\r\n")),text+"\n"+text,text+"\n"+stamp+"Team: Team 3",
  ]) expect(()=>checkFearScoreboard(b,broken)).toThrow();
});

it("checks native files through the offline review command", async () => {
  await checkRecordingSample("battlefield-1943",b,[[...logs].reverse().concat(end).join("\r\n"),links],{reportedWinner:"red"},"reborn");
  await checkRecordingSample("f-e-a-r-platinum",b,[text],{matchedUids:4,winnerVerified:false},"fear-evo-combat-evolved");
});
