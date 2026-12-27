import {randomBytes} from "node:crypto";
import {z} from "zod";
import stages from "../../../game-host/campaignCoop.json";
import {libraryPlan,playerSeat} from "./campaignLibrary";
import type {Campaign,ResultReader} from "./campaign";

/** A game can have several co-op campaigns. Without a key it is the one PlayBound wrote for it. */
export function coopPlan(game:string,key?:string){
  const library=key?libraryPlan(key):null;
  if(library)return library.gameSlug===game?library:null;
  if(game!=="mindustry"&&game!=="factorio")return null;
  return {gameSlug:game,editionSlug:"official",build:game==="mindustry"?"160.9":"2.1.28",
    template:{key:"series-"+game,version:1},source:"coop-"+game+"-v1",min:1,size:6,teams:["Crew"],library:null,
    maps:stages[game].map(s=>s.map),stages:stages[game]};
}
export const factoryName=/^[a-zA-Z0-9_-]{1,32}$/;
export function coopOrder(c:Campaign,names:Record<string,string>,crew=c.players){
  const p=coopPlan(c.gameSlug,c.template.key);
  if(!p||c.build!==p.build||c.source!==p.source||c.editionSlug!==p.editionSlug||
    c.template.key!==p.template.key||c.template.version!==p.template.version||c.chapters[c.next]?.mapId!==p.maps[c.next]||
    !crew.length||crew.length>p.size||crew.some(m=>m.bot||m.team!=="Crew"))throw Error("Co-op setup changed");
  const secret=randomBytes(6).toString("hex");
  const seats=crew.map(m=>p.library&&c.gameSlug==="freedoom"?secret:p.library&&c.gameSlug==="battle-for-wesnoth"?playerSeat(m.name):c.gameSlug==="mindustry"?randomBytes(6).toString("hex"):names[m.id]);
  if(p.library&&c.gameSlug==="battle-for-wesnoth")seats.forEach((s,i)=>{
    // Two names that only differ in characters Wesnoth doesn't allow.
    if(seats.findIndex(o=>o.toLowerCase()===s.toLowerCase())<i)seats[i]=s.slice(0,18)+"-"+(i+1);
  });
  if(seats.some(s=>!s||!factoryName.test(s))||c.gameSlug!=="freedoom"&&new Set(seats.map(s=>s.toLowerCase())).size!==seats.length)
    throw Error("Enter different Factorio usernames");
  return {gameSlug:c.gameSlug,build:p.build,map:p.maps[c.next],attempt:randomBytes(16).toString("hex"),seats,...(p.library?{campaign:p.library.key}:{})};
}
const result=z.object({build:z.string(),map:z.string(),attempt:z.string(),seats:z.array(z.string()),seconds:z.number().int().positive().max(10800),value:z.number().int().nonnegative().max(1000000)});
export function coopReader(c:Campaign,order:{attempt:string;seats:(number|string|null)[]},raw:unknown,began:number,now:number,crew=c.players):ResultReader{
  const p=coopPlan(c.gameSlug,c.template.key)!;
  if(p.library)return libraryReader(c,order,raw,began,now,crew);
  return {...p,async readFinal(attempt){
    const stage=p.stages[c.next],m=result.parse(raw);
    if(attempt!==order.attempt||m.attempt!==attempt||m.build!==p.build||m.map!==stage.map||m.seconds*1000>now-began+5000||
       m.seats.length!==crew.length||new Set(m.seats).size!==m.seats.length||m.seats.some((s,i)=>s!==order.seats[i])||
       (c.gameSlug==="factorio"?m.value<stage.target:m.value!==0&&m.value!==stage.target))throw Error("Unrelated objective");
    const met=m.value>=stage.target;
    return {gameSlug:p.gameSlug,editionSlug:p.editionSlug,build:p.build,source:p.source,matchId:attempt,attempt,
      mapId:m.map,finishedAt:new Date(now).toISOString(),durationSeconds:m.seconds,
      winner:met?"Crew":null,objective:{name:stage.objective,met,before:0,after:m.value,target:stage.target},
      players:crew.map(({id,team})=>({id,team,bot:false,outcome:met?"Won":"Lost"}))};
  }};
}

const libraryResult=z.object({build:z.string(),map:z.string(),attempt:z.string(),seats:z.array(z.string()),
  seconds:z.number().int().positive().max(86400),value:z.number().int().min(0).max(1),next:z.number().int().nonnegative().optional(),ended:z.boolean().optional()});
export type LibraryReport=z.infer<typeof libraryResult>;
/**
 * `order.attempt` is the room. One room can carry a crew through several
 * missions, so each mission has its own `attempt` in the campaign.
 */
export function libraryReader(c:Campaign,order:{attempt:string;seats:(number|string|null)[]},raw:unknown,began:number,now:number,crew=c.players,attempt=order.attempt,claimed=false):ResultReader{
  const p=libraryPlan(c.template.key)!;
  return {...p,async readFinal(id){
    const stage=p.stages[c.next],m=libraryResult.parse(raw);
    if(id!==attempt||m.attempt!==order.attempt||m.build!==p.build||m.map!==stage.map||m.seconds*1000>now-began+120000||
      m.seats.length!==crew.length||m.seats.some((s,i)=>s!==order.seats[i])||(m.ended&&!claimed)||(claimed&&!(m.ended&&stage.fought)))throw Error("Unrelated objective");
    const met=m.value===1||claimed;
    return {gameSlug:p.gameSlug,editionSlug:p.editionSlug,build:p.build,source:p.source,matchId:attempt,attempt,
      mapId:m.map,finishedAt:new Date(now).toISOString(),durationSeconds:m.seconds,
      winner:met?"Crew":null,objective:{name:stage.objective.slice(0,120)+(claimed?" (confirmed by the crew)":""),met},
      players:crew.map(({id,team})=>({id,team,bot:false,outcome:met?"Won":"Lost"}))};
  }};
}
