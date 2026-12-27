import maps from "../../../game-host/campaignDuels.json";
import {z} from "zod";
import {duelStories,duelForGame} from "../../../public/library-owned/duelStories.mjs";
import type {Campaign,Evidence,ResultReader} from "./campaign";

/** Every game with a one-on-one campaign decided by its own server log. */
export const duelSlugs=duelStories.map(duel=>duel.slug);

export function duelPlan(gameSlug:string){
  const story=duelForGame(gameSlug);
  if(!story)return;
  const server=(maps as Record<string,{key:string;build:string;mod?:string;winBy?:string;maps:string[]}>)[gameSlug];
  if(server?.key!==story.key||server.maps.length!==story.chapters.length)throw Error("Duel maps and story differ");
  return {gameSlug,editionSlug:"official",build:server.build,source:gameSlug+(server.mod?"-server-replay-v1":"-duel-log-v1"),
    template:{key:story.key,version:1},teams:["North","South"],size:2,maps:server.maps,
    // The side left standing wins these. Its player can still have the lower score.
    bySide:server.winBy==="side"};
}

/** OpenRA engine games. The server checks each player's OpenRA profile and records the match. */
export const usesProfiles=(gameSlug:string)=>gameSlug==="openra"||!!replayGame(gameSlug);

/** What the server's recording must say about itself. Red Alert has its own reviewed defaults. */
export function replayGame(gameSlug:string){
  const plan=duelPlan(gameSlug);
  const mod=(maps as Record<string,{mod?:string}>)[gameSlug]?.mod;
  if(plan&&mod)return {gameSlug,editionSlug:plan.editionSlug,build:plan.build,source:plan.source,mod};
}

const ticket=z.string().regex(/^[a-f0-9]{32}$/);
const count=z.number().int().min(0).max(100000);
// A player who falls more often than they score can finish below zero.
const seatScore=z.object({score:z.number().int().min(-100000).max(100000),kills:count,deaths:count}).strict();
const report=z.object({
  attempt:ticket,build:z.string(),map:z.string(),seats:z.tuple([ticket,ticket]),winner:z.union([z.literal(0),z.literal(1)]),
  seconds:count.positive().max(7200),
  players:z.tuple([seatScore,seatScore]),
}).strict();
type Order={attempt:string;map:string;build:string;seats:unknown[]};

/** The game host has already matched each score to a private seat ticket. Check it is this match. */
export function ticketDuelReader(c:Campaign,order:Order,raw:unknown,started:number,now:number):ResultReader{
  const plan=duelPlan(c.gameSlug);
  if(!plan)throw Error("Unsupported duel");
  const {bySide,...source}=plan;
  return {...source,async readFinal(attempt:string):Promise<Evidence>{
    const final=report.parse(raw);
    if(final.attempt!==attempt||final.attempt!==order.attempt||final.build!==plan.build||final.map!==order.map||
      final.map!==plan.maps[c.next]||final.seats.some((seat,i)=>seat!==order.seats[i])||c.players.length!==2||
      now-started+2000<final.seconds*1000||
      (!bySide&&final.players[final.winner].score<=final.players[1-final.winner].score))
      throw Error("Unrelated or incomplete duel");
    return {source:plan.source,gameSlug:plan.gameSlug,editionSlug:plan.editionSlug,build:plan.build,attempt,mapId:final.map,
      matchId:c.gameSlug+"-"+attempt,finishedAt:new Date(now).toISOString(),durationSeconds:final.seconds,
      winner:c.players[final.winner].team,
      players:final.players.map((p,i)=>({id:c.players[i].id,team:c.players[i].team,bot:false,kills:p.kills,losses:p.deaths,
        ...(p.score<0?{}:{score:p.score}),outcome:i===final.winner?"Won" as const:"Lost" as const}))};
  }};
}
