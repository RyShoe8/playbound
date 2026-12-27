import {coopPlan} from "./campaignCoop";
import {duelPlan} from "./campaignDuels";
import callSigns from "../../../game-host/campaignSquads.json";
import { z } from "zod";
import {planFromTemplate,type Campaign,type ResultReader,type Evidence} from "./campaign";
import {openRaBuild} from "./openraReplay";

export const etBuild={gameSlug:"wolfenstein-enemy-territory",editionSlug:"et-legacy",build:"2.86.2",source:"etlegacy-objective-v1"} as const;
// Map.ComputeUID from the two-slot maps shipped in OpenRA release-20250330.
export const duelMaps=[
  "00cf9abbdcb30fdffbda26eab849478b9278dc1f", "1aa854ab2ccca4701b383dc4913e5534d82cbc24",
  "b0a8d5bb32ba1eb4fa36b16a198db8b831b37f93", "1bc3cabfd22bb3f827fbb8895f984a013e4e98d0",
  "1db9fd75a9c35574974140f518b64c3d31e7dc6d"
] as const;
export const etMaps=["oasis","battery","goldrush","radar","fueldump"] as const;

/** An undated mission is available as soon as the previous map is complete.
 * Keep an internal lower bound for match evidence, separate from the date shown to players. */
export function applyMissionSchedule(campaign: Pick<Campaign, "chapters">, schedule: (string | null)[] | undefined, now: Date) {
  const slots = schedule ?? campaign.chapters.map(() => null);
  if (slots.length !== campaign.chapters.length) return false;
  let previous = -Infinity;
  const times: string[] = [];
  for (const slot of slots) {
    if (slot !== null) {
      const time = Date.parse(slot);
      if (!Number.isFinite(time) || time < +now - 60_000 || time <= previous) return false;
      previous = time;
    }
    times.push(new Date(slot === null ? Math.max(+now, previous) : previous).toISOString());
  }
  campaign.chapters.forEach((chapter, i) => {
    chapter.startsAt = times[i];
    chapter.flexible = slots[i] === null;
  });
  return true;
}

export function manifest(game:string,key?:string) {
  if(game===etBuild.gameSlug)return {...etBuild,maps:etMaps,template:{key:"dead-letter",version:1},teams:["Fox","Baker"],size:6};
  if(game===openRaBuild.gameSlug)return {...openRaBuild,maps:duelMaps,template:{key:"northline-duel",version:1},teams:["North","South"],size:2};
  const coop=coopPlan(game,key)??duelPlan(game);
  if(coop)return coop;
  throw Error("Unsupported campaign");
}

export function scheduleMissions(game:string,eventId:string,organizerId:string,people:{id:string;name:string}[],start:Date,days=1,key?:string){
  const plan=manifest(game,key);
  const coop=coopPlan(game,key);
  // One player can take a co-op campaign. Two sides always need two people.
  if((key && (plan.template.key!==key || people.length!==plan.size)) || people.length<(coop?1:2) || people.length>plan.size || people.some(p=>p.id.startsWith("bot-")) ||
    !people.some(p=>p.id===organizerId) || ![1,7].includes(days))throw Error("Invalid campaign party or schedule");
  const players=Array.from({length:coop?people.length:plan.size},(_,i)=>({
    ...(people[i]??{id:"bot-"+i,name:callSigns[i],bot:true}),team:plan.teams[i%plan.teams.length]
  }));
  const schedule=plan.maps.map((mapId,i)=>({mapId,briefing:coop?.stages[i].briefing,startsAt:new Date(start.getTime()+i*days*86400000).toISOString()}));
  return planFromTemplate({...plan,eventId,organizerId,players,schedule},missionReader(game,key));
}
export function missionReader(game:string,key?:string):ResultReader{
  return {...manifest(game,key),readFinal:async()=>{throw Error("A completed recording is required");}};
}
const count=z.number().int().min(0).max(1000000);
const finalReport=z.object({
  build:z.literal(etBuild.build),map:z.string(),attempt:z.string(),seconds:count.positive().max(7200),
  winner:z.enum(["axis","allies"]),players:z.array(z.object({
    seat:count.max(5),side:z.enum(["axis","allies"]),bot:z.boolean(),
    kills:count,deaths:count,assists:count,xp:count
  }).strict()).length(6)
}).strict();

export function etReader(c:Campaign,report:unknown,started:number,now:number):ResultReader{
  return {...etBuild,async readFinal(attempt:string):Promise<Evidence>{
    const final=finalReport.parse(report);
    if(c.players.length!==6 || c.template.key!=="dead-letter" || final.map!==etMaps[c.next] || final.attempt!==attempt ||
        now-started+2000<final.seconds*1000 || new Set(final.players.map(p=>p.seat)).size!==6)
      throw Error("Unrelated or incomplete mission");
    const players=final.players.map(p=>{
      const person=c.players[p.seat];
      const side=p.seat%2===c.next%2?"allies":"axis";
      if(side!==p.side || (!p.bot && person.bot))throw Error("Seat mismatch");
      return {id:person.id,team:person.team,bot:p.bot,kills:p.kills,losses:p.deaths,score:p.xp,assists:p.assists,
        outcome:p.side===final.winner?"Won" as const:"Lost" as const};
    });
    if(new Set(players.filter(p=>!p.bot).map(p=>p.team)).size!==2)throw Error("Both squads need a human");
    return {...etBuild,attempt,mapId:final.map,matchId:"et-"+attempt,finishedAt:new Date(now).toISOString(),
      durationSeconds:final.seconds,players,winner:players.find(p=>p.outcome==="Won")!.team};
  }};
}
