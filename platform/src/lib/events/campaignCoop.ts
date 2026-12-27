import {routeFor} from "./campaignRoutes";
import {randomBytes} from "node:crypto";
import {z} from "zod";
import stages from "../../../game-host/campaignCoop.json";
import type {Campaign,ResultReader} from "./campaign";

export function coopPlan(game:string,key?:string){
  const route=routeFor(key);
  if(route){
    if(game!==route.slug)throw Error("Campaign does not match game");
    const stages=route.story.chapters.map((chapter,index)=>({
      map:route.maps[index], briefing:chapter.goal, objective:chapter.name, target:1,
    }));
    return {gameSlug:game,editionSlug:route.edition,build:route.build,
      template:{key:route.key,version:1},source:route.key+"-v1",size:route.seats,teams:["Crew"],
      maps:route.maps,stages};
  }
  if(key && key!=="series-"+game)return null;
  if(game!=="mindustry"&&game!=="factorio")return null;
  return {gameSlug:game,editionSlug:"official",build:game==="mindustry"?"160.9":"2.1.28",
    template:{key:"series-"+game,version:1},source:"coop-"+game+"-v1",size:6,teams:["Crew"],
    maps:stages[game].map(s=>s.map),stages:stages[game]};
}
export const factoryName=/^[a-zA-Z0-9_-]{1,32}$/;
export function coopOrder(c:Campaign,names:Record<string,string>,crew=c.players){
  const p=coopPlan(c.gameSlug,c.template.key);
  if(!p||c.build!==p.build||c.source!==p.source||c.editionSlug!==p.editionSlug||
    c.template.key!==p.template.key||c.template.version!==p.template.version||c.chapters[c.next]?.mapId!==p.maps[c.next]||
    !crew.length||crew.length>p.size||crew.some(m=>m.bot||m.team!=="Crew"))throw Error("Co-op setup changed");
  const seats=crew.map(m=>c.gameSlug!=="factorio"?randomBytes(6).toString("hex"):names[m.id]);
  if(seats.some(s=>!s||!factoryName.test(s))||new Set(seats.map(s=>s.toLowerCase())).size!==seats.length)
    throw Error("Enter different Factorio usernames");
  const route=routeFor(c.template.key);
  if(route && crew.length!==route.seats)throw Error("The full party must be ready");
  return {...(route?{route:route.key,stage:c.next}:{}),gameSlug:c.gameSlug,build:p.build,map:p.maps[c.next],attempt:randomBytes(16).toString("hex"),seats};
}
const result=z.object({route:z.string().optional(),stage:z.number().int().optional(),
  stats:z.array(z.tuple([z.number().int().min(0).max(1000000),z.number().int().min(0).max(1000000),z.number().int().min(0).max(1000000)])).optional(),build:z.string(),map:z.string(),attempt:z.string(),seats:z.array(z.string()),seconds:z.number().int().positive().max(10800),value:z.number().int().nonnegative().max(1000000)});
export function coopReader(c:Campaign,order:{attempt:string;seats:(number|string|null)[]},raw:unknown,began:number,now:number,crew=c.players):ResultReader{
  const p=coopPlan(c.gameSlug,c.template.key)!;
  return {...p,async readFinal(attempt){
    const stage=p.stages[c.next],m=result.parse(raw);
    const route=routeFor(c.template.key);
    if(!route && (m.route!==undefined || m.stage!==undefined || m.stats!==undefined))throw Error("Unexpected campaign route");
    if(route && (m.route!==route.key || m.stage!==c.next || crew.length!==route.seats ||
      m.map!==c.chapters[c.next].mapId || m.stats?.length!==crew.length))throw Error("Unrelated campaign stage");
    if(attempt!==order.attempt||m.attempt!==attempt||m.build!==p.build||m.map!==stage.map||m.seconds*1000>now-began+5000||
       m.seats.length!==crew.length||new Set(m.seats).size!==m.seats.length||m.seats.some((s,i)=>s!==order.seats[i])||
       (c.gameSlug==="factorio"?m.value<stage.target:m.value!==0&&m.value!==stage.target))throw Error("Unrelated objective");
    const met=m.value>=stage.target;
    return {gameSlug:p.gameSlug,editionSlug:p.editionSlug,build:p.build,source:p.source,matchId:attempt,attempt,
      mapId:m.map,finishedAt:new Date(now).toISOString(),durationSeconds:m.seconds,
      winner:met?"Crew":null,objective:{name:stage.objective,met,before:0,after:m.value,target:stage.target},
      players:crew.map(({id,team},i)=>({id,team,bot:false,outcome:met?"Won":"Lost",
        ...(route?{campaignStats:m.stats![i]}:{})}))};
  }};
}
