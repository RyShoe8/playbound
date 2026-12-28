import { z } from "zod";
import type { CampaignTemplate } from "./campaignTemplates";

import { hasOperation, operations } from "./campaignOperations";
import { reviewStory } from "./campaignReviewStories";

const definitions = {
  dayz: ["cooperative","DayZ server log","The Last Frequency"],
  "project-reality-bf2": ["territory","PR Tracker","Last Convoy"],
  "dune-2000": ["strategy","CnCNet","The Second Claim"],
  "no-more-room-in-hell": ["cooperative","Source extraction events","Emergency Frequency"],
  "total-annihilation-commander-pack": ["strategy","Open Annihilation replay","Last Commander"],
  "star-wars-jedi-knight-jedi-academy": ["teams","OpenJK","Trial by Fire"],
  "unreal-tournament": ["teams","UT 469 CTF","Flag Run"],
  "swat-4-gold-edition": ["cooperative","SWAT 4 co-op report","Entry Team"],
  "sonic-robo-blast-2-kart": ["racing","SRB2Kart race clock","Three Wide"],
  "goldeneye-source": ["teams","GE:S team rounds","The Spare Key"],
  "dota-2": ["teams","OpenDota","Ancient rivals"],
  "league-of-legends": ["teams","Match V5","Three cracks at the Nexus"],
  valorant: ["teams","VAL match","After the buy round"],
  "red-eclipse": ["teams","Red Eclipse matches","Last light"],
  "team-fortress-2": ["teams","Source","Overtime"],
  "counter-strike-source": ["teams","Source","Last buy"],
  openarena: ["teams","Quake","Three arenas"],
  xonotic: ["teams","Xonotic","On the scoreboard"],
  "battlefield-1942-anthology": ["territory","BF1942","Hold the line"],
  librecorsa: ["racing","LibreCorsa","Three race weekend"],
  "re-volt-rvgl": ["racing","RVGL","Battery life"],
  factorio: ["world","Factorio","Launch window"],
  mindustry: ["cooperative","Mindustry","Keep the core alive"],
  minecraft: ["world","Paper","Shared frontier"],
  luanti: ["teams","Luanti","Three deliveries"],
  supertuxkart: ["racing","SuperTuxKart","Double Booked"],
  "0ad": ["strategy","0 A.D.","Divided Estate"],
  "battle-for-wesnoth": ["strategy","Wesnoth","Across the border"],
} as const;

export type SeriesGame = keyof typeof definitions;
export const seriesGames = Object.keys(definitions) as SeriesGame[];
export const seriesDefinition = (slug:string) => Object.hasOwn(definitions, slug) ? definitions[slug as SeriesGame] : null;
const stages = {
  teams:["Opening match","Return match","Final match"],
  territory:["Take the first sector","Hold the crossing","Secure the last flag"],
  racing:["Opening race","Second race","Final race"],
  world:["First milestone","Build on the last save","Final milestone"],
  cooperative:["First defense","Hold the next wave","Last stand"],
  strategy:["Opening moves","Counterattack","Deciding battle"],
};

export const seriesTemplates: CampaignTemplate[] = seriesGames.map(gameSlug=>{
  const [format,,name]=definitions[gameSlug];
  const shared=format==="cooperative"||format==="world";
  const authored=gameSlug==="factorio"?["Copper line","Night shift","Foundry"]:gameSlug==="mindustry"?["Fork","Maze","Fortress"]:gameSlug==="valorant"?["Ascent","Bind","Haven"]:stages[format];
  return {
    key:"series-"+gameSlug,version:1,gameSlug,editions:[gameSlug==="re-volt-rvgl"?"rvgl-online":gameSlug==="minecraft"?"java":
      gameSlug==="total-annihilation-commander-pack"?"open-annihilation":"official"],name,
    ...(hasOperation(gameSlug)?operations[gameSlug]:{
    ...(reviewStory(gameSlug) ?? {
      summary:authored.join(" · "),
      chapters:authored.map(stage=>({name:stage,briefing:stage})),
    }),
    presentation:{theme:"standard" as const,section:"Campaign",next:"Up next",log:"Results",stats:"Standings",art:"cover" as const},
    dispatch:(stage:string,winner:string|null)=>shared ? stage+(winner?" completed.":" missed.") :
      stage+(winner?" went to "+winner+".":" finished level."),
    }),
    leader:(player,n)=>player+" led with "+n+" kills.",
    losses:(player,n)=>gameSlug==="valorant"?player+" recorded "+n+(n===1?" death.":" deaths."):player+" took "+n+" losses."
  };
});

export function sharedObjective(game:string) {
  const format=seriesDefinition(game)?.[0];
  return format==="world"||format==="cooperative";
}

// Server-owned exporters use this schema. A submitted client score or replay
// without a trusted session binding is never a source.
const id=z.string().trim().min(1).max(160);
const n=z.number().int().nonnegative().max(1_000_000);
export const playerResult=z.object({account:id,side:id,bot:z.boolean(),extracted:z.boolean().optional(),kills:n.optional(),deaths:n.optional(),score:n.optional()});
export const completedRound=z.object({
  match:id,map:id,build:id,attempt:id,started:z.number().int().positive(),ended:z.number().int().positive(),
  players:z.array(playerResult).min(2).max(128),
  result:z.discriminatedUnion("kind",[
    z.object({kind:z.enum(["teams","strategy"]), winner:id.nullable()}),
    z.object({kind:z.literal("territory"), tickets:z.array(z.object({side:id, remaining:n})).length(2)}),
    z.object({kind:z.literal("racing"), finish:z.array(z.object({account:id, position:n.positive()})).min(2).max(128)}),
    z.object({kind:z.literal("world"), world:id, objective:id, before:n, after:n}),
    z.object({kind:z.literal("cooperative"), objective:id, cleared:z.boolean()}),
  ])
});
export type Round=z.infer<typeof completedRound>;
export type Goal={objective:string; world?:string; baseline?:number; target?:number};

export function outcome(round:Round, goal?:Goal) {
  const r=round.result;
  const teams=new Set(round.players.map(p=>p.side));
  switch(r.kind){
    case "teams": case "strategy": return r.winner;
    case "territory": {
      const [a,b]=r.tickets;
      if(teams.size!==2||a.side===b.side||!teams.has(a.side)||!teams.has(b.side))throw Error("Unexpected factions");
      return a.remaining===b.remaining?null:a.remaining>b.remaining?a.side:b.side;
    }
    case "racing": {
      const positions=new Map(r.finish.map(p=>[p.account,p.position]));
      if(positions.size!==round.players.length||r.finish.length!==positions.size||
        new Set(positions.values()).size!==positions.size||Math.max(...positions.values())!==positions.size||
        round.players.some(p=>!positions.has(p.account)))throw Error("Incomplete classification");
      return round.players.find(p=>positions.get(p.account)===1)!.side;
    }
    case "world":
      if(!goal || goal.world!==r.world || goal.objective!==r.objective || goal.baseline!==r.before ||
        goal.target===undefined || !Number.isSafeInteger(goal.target) || goal.target<=r.before || r.after<r.before)
        throw Error("World or milestone mismatch");
      return r.after>=goal.target ? round.players[0].side : null;
    case "cooperative":
      if(!goal||r.objective!==goal.objective)throw Error("Wrong objective");
      return r.cleared ? round.players[0].side : null;
  }
}
