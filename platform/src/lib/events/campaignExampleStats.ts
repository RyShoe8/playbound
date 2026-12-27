import type { Campaign } from "./campaign";
import { duelForKey } from "../../../public/library-owned/duelStories.mjs";
import stages from "../../../game-host/campaignCoop.json";

// Display data only. Never create evidence, grant badges or write a campaign.
// Totals are computed from the same rounds used by the chapter selector.
type Board = { headline:string; columns:string[]; rows:(string|number)[][] };
export type ExampleStats = { missions: Board[]; total:Board };
const sum=(xs:number[])=>xs.reduce((a,b)=>a+b,0);
function clock(seconds:number){
  return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
}

type Round={ winner:number; label:string; values:number[][] };
function contest(teams:string[],players:[string,number][],fields:string[],results:Round[]): ExampleStats {
  const wins=teams.map((_,team)=>results.filter(r=>r.winner===team).length);
  const lead=wins[0]>wins[1]?0:1;
  const missions=results.map(({winner,label,values})=>({
    headline:teams[winner]+" wins · "+label,
    columns:["Player","Side",...fields],
    rows:players.map(([name,team],i)=>[name,teams[team],...values[i]]),
  }));
  const total={
    headline:teams[lead]+" wins "+wins[lead]+"–"+wins[1-lead],
    columns:["Player","Side","Wins",...fields],
    rows:players.map(([name,team],i)=>[name,teams[team],wins[team],
      ...fields.map((_,j)=>sum(results.map(r=>r.values[i][j])))])
  };
  return {missions,total};
}

export function exampleStats(c:Campaign):ExampleStats {
  const game=c.gameSlug;
  if(game==="wolfenstein-enemy-territory"){
    // Baker defends Oasis. The two squads trade roles each mission.
    return contest(["Fox","Baker"],[["Beelz",1],["Flint",1],["Duke",1],["Sparrow",0],["Halfwit",0],["Piper",0]],
      ["Kills","Deaths","Assists","XP"],[
        {winner:1,label:"Axis defense · 1:29",values:[[3,2,0,12],[1,2,0,16],[0,1,0,17],[3,1,0,40],[1,1,0,23],[1,2,0,11]]},
        {winner:0,label:"Axis defense · 8:12",values:[[9,7,1,59],[4,8,2,38],[6,6,3,52],[8,5,2,61],[6,7,2,48],[7,7,4,55]]},
        {winner:0,label:"Allied attack · 12:41",values:[[10,12,4,81],[7,8,2,56],[9,11,2,73],[13,9,4,109],[10,9,5,95],[8,8,6,81]]},
        {winner:1,label:"Allied attack · 7:06",values:[[6,5,2,55],[9,4,1,72],[4,6,4,61],[7,8,0,43],[3,6,2,40],[5,5,3,49]]},
        {winner:0,label:"Allied attack · 10:54",values:[[9,9,2,73],[8,12,0,55],[7,7,2,49],[12,6,5,110],[9,8,4,84],[7,10,3,67]]},
      ]);
  }
  const duel=duelForKey(c.template.key);
  if(duel)return contest(["Ace","Skye"],[["Ace",0],["Skye",1]],duel.sample[0][2].length?["Kills","Deaths"]:[],
    duel.sample.map(([winner,label,values])=>({winner,label,values:values.length?values:[[],[]]})));
  if(game==="openra"){
    return contest(["South","North"],[["Normal",0],["Rush",1]],["Final hits","Losses"],[
      {winner:0,label:"14:23",values:[[148,117],[117,148]]},
      {winner:1,label:"09:11",values:[[53,72],[72,53]]},
      {winner:1,label:"11:40",values:[[71,84],[84,71]]},
      {winner:0,label:"17:30",values:[[180,132],[132,180]]},
      {winner:0,label:"12:04",values:[[105,82],[82,105]]},
    ]);
  }
  if(game==="project-reality-bf2"){
    return contest(["Fox","Baker"],[["Ace",0],["Skye",0],["Kit",1],["Echo",1]],["Kills","Deaths"],[
      {winner:0,label:"12–0 tickets",values:[[7,4],[4,3],[5,6],[2,5]]},
      {winner:1,label:"0–24 tickets",values:[[3,8],[7,6],[8,7],[6,3]]},
      {winner:0,label:"5–0 tickets",values:[[6,6],[9,5],[6,9],[5,6]]},
    ]);
  }
  if(game==="valorant"){
    const pairs=[[13,11],[8,13],[13,9]];
    const kills=[[21,17,19,20,16,14,15,15,13,11],[14,19,12,15,13,16,9,16,10,14],[20,16,18,13,17,12,14,13,15,12]];
    return contest(["Red","Blue"],c.players.map(p=>[p.name,p.team==="Red"?0:1]),["Kills","Deaths"],
      pairs.map(([red,blue],i)=>({winner:red>blue?0:1,label:red+"–"+blue+" rounds",values:kills[i].map((k,j)=>[k,kills[i][j^1]])})));
  }
  if(game==="dune-2000"){
    const duels=[{win:0,time:651},{win:1,time:918},{win:0,time:802}];
    const names=["Ace","Skye"];
    const wins=names.map((_,i)=>duels.filter(d=>d.win===i).length);
    const best=wins.indexOf(Math.max(...wins));
    return {missions:duels.map(({win,time})=>({headline:names[win]+" wins · "+clock(time),columns:["Commander","Result"],
      rows:names.map((name,i)=>[name,i===win?"Won":"Lost"])})),
      total:{headline:names[best]+" wins "+wins[best]+"–"+wins[1-best]+" · "+clock(sum(duels.map(d=>d.time))),
        columns:["Commander","Wins","Losses"],rows:names.map((name,i)=>[name,wins[i],duels.length-wins[i]])}};
  }
  if(game==="no-more-room-in-hell"){
    const names=["Ace","Skye","Kit","Echo"];
    const pickups=[[0,1],[],[0,2,3]];
    return {missions:pickups.map(seats=>({headline:seats.length+" of "+names.length+" rescued",columns:["Survivor","Pickup"],
      rows:names.map((name,i)=>[name,seats.includes(i)?"Rescued":"Left behind"])})),
      total:{headline:pickups.filter(p=>p.length).length+" successful pickups · "+sum(pickups.map(p=>p.length))+" rescues",
        columns:["Survivor","Rescued","Played"],rows:names.map((name,i)=>[name,pickups.filter(p=>p.includes(i)).length,pickups.length])}};
  }
  if(game==="factorio" || game==="mindustry"){
    const factory=game==="factorio";
    const times=factory?[335,721,628]:[254,503,895];
    const goals=stages[game];
    const values=factory?[100,104,151]:[5,10,15];
    const labels=factory?["Green circuits","Red science packs","Steel plates"]:["Waves","Waves","Waves"];
    const wins=goals.filter((g,i)=>values[i]>=g.target).length;
    return {missions:goals.map(({target},i)=>({headline:"Crew · "+clock(times[i]),columns:["Objective","Target",factory?"Made":"Cleared"],
      rows:[[labels[i],target,values[i]]]})),
      total:{headline:wins+" of "+goals.length+" objectives · "+clock(sum(times)),columns:["Mission","Result","Time"],
        rows:c.chapters.map((ch,i)=>[ch.name,values[i]>=goals[i].target?"Cleared":"Missed",clock(times[i])])}};
  }
  throw Error("Missing example campaign results");
}
