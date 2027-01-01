import { hasOperation } from "./campaignOperations";
import { kartOrder, kartSlug } from "./campaignKart.server";
import { gesOrder, gesSlug } from "./campaignGoldenEye.server";
import { captureRound } from "./campaignCaptures.server";
import { logRound, type LogSegment } from "./campaignLogs";
import { checkDayzBinding } from "./campaignDayZ.server";
import { z } from "zod";
import type { Campaign, Evidence, ResultReader } from "./campaign";
import { completedRound, outcome, seriesDefinition, seriesTemplates, type Goal, type Round } from "./campaignFormats";

const id=z.string().trim().min(1).max(160);
const count=z.number().int().nonnegative();
const stats=z.object({kills:count,deaths:count});
const battle=z.object({
  match_id:count.positive(),start_time:count.positive(),duration:count.positive(),radiant_win:z.boolean(),
  players:z.array(stats.extend({account_id:count.positive().max(4294967294),player_slot:count})).length(10)
});
const league=z.object({
  metadata:z.object({matchId:id}),
  info:z.object({gameVersion:id,mapId:count,gameStartTimestamp:count,gameEndTimestamp:count,
    endOfGameResult:z.literal("GameComplete"),gameType:z.literal("CUSTOM_GAME"),
    participants:z.array(stats.extend({puuid:id,teamId:z.union([z.literal(100),z.literal(200)]),win:z.boolean(),gameEndedInEarlySurrender:z.literal(false).optional()})).length(10)})
});
const valorant=z.object({
  matchInfo:z.object({matchId:id,mapId:id,gameStartMillis:count,gameLengthMillis:count.positive(),isCompleted:z.literal(true)}),
  teams:z.array(z.object({teamId:id,won:z.boolean()})).length(2),
  players:z.array(z.object({puuid:id,teamId:id,stats})).length(10)
});
const eclipse=z.object({
  ended:count,duration:count.positive(),map:id,teams:z.array(z.object({team:id,score:z.number().int()})).length(2),
  players:z.array(z.object({handle:id,team:id,frags:z.number().int(),deaths:count,bot:z.literal(false).optional()}))
});

// GET /matches is a rolling history. Neither the newest row nor the first
// match on the chosen map is necessarily this reservation.
export function eclipseHistory(b:Binding,history:unknown) {
  const rows=z.array(z.object({map:id,ended:count}).passthrough()).max(1000).parse(history);
  const matches=rows.filter(m=>m.map===b.map && m.map+"-"+m.ended===b.match);
  if(matches.length!==1)throw Error("Expected one reserved Red Eclipse match");
  const m=eclipse.extend({modeid:z.literal(2),mutators:z.literal(0),timed:z.literal(false).optional(),
    draw:z.literal(false).optional()}).parse(matches[0]);
  if((m.ended-m.duration)*1000<b.startedAfter || m.ended*1000>b.endedBy || m.players.length!==2 ||
    b.roster.length!==2 || new Set(b.roster.map(p=>p.account)).size!==2 || m.teams[0].score===m.teams[1].score ||
    !["alpha","omega"].every(side=>m.teams.some(t=>t.team===side) && m.players.some(p=>p.team===side &&
      b.roster.some(seat=>!seat.bot && seat.side===side && seat.account===p.handle))))
    throw Error("Expected a completed Red Eclipse team duel with both linked players");
  return m;
}

// This context comes from the server which reserved the match, never a posted
// score. Provider IDs must be linked to PlayBound identities before the start.
export type Binding={
  attempt:string; match:string; map:string; build:string; startedAfter:number; endedBy:number;
  roster:readonly {account:string; id:string; side:string; team:string; bot:boolean}[];
  goal?:Goal;
};
export type Recording=LogSegment | {kind:"capture";body:unknown} | {kind:"export";body:unknown} | {kind:"provider";body:unknown};

function provider(slug:string,b:Binding,body:unknown):Round{
  const common={attempt:b.attempt,build:b.build};
  if(slug==="dota-2"){
    const m=battle.parse(body);
    if(new Set(m.players.map(p=>p.player_slot)).size!==10||m.players.some(p=>p.player_slot%128>4||p.player_slot>132))
      throw Error("Invalid Dota seats");
    return {...common,map:"dota",match:String(m.match_id),started:m.start_time*1000,ended:(m.start_time+m.duration)*1000,
      result:{kind:"teams",winner:m.radiant_win?"radiant":"dire"},
      players:m.players.map(p=>({account:String(p.account_id),side:p.player_slot<128?"radiant":"dire",bot:false,kills:p.kills,deaths:p.deaths}))};
  }
  if(slug==="league-of-legends"){
    const {metadata,info:m}=league.parse(body);
    const sides=new Set(m.participants.map(p=>p.teamId));
    const won=new Set(m.participants.filter(p=>p.win).map(p=>p.teamId));
    if(sides.size!==2||m.participants.filter(p=>p.teamId===100).length!==5||won.size!==1||m.participants.some(p=>p.win!==won.has(p.teamId)))throw Error("Inconsistent League results");
    return {...common,map:String(m.mapId),match:metadata.matchId,build:m.gameVersion,started:m.gameStartTimestamp,ended:m.gameEndTimestamp,
      result:{kind:"teams",winner:String([...won][0])},
      players:m.participants.map(p=>({account:p.puuid,side:String(p.teamId),bot:false,kills:p.kills,deaths:p.deaths}))};
  }
  if(slug==="valorant"){
    const {matchInfo:m,teams,players}=valorant.parse(body);
    if(teams.some(t=>players.filter(p=>p.teamId===t.teamId).length!==5)||teams.filter(t=>t.won).length!==1 || new Set(teams.map(t=>t.teamId)).size!==2 ||
      players.some(p=>!teams.some(t=>t.teamId===p.teamId)))throw Error("Unconfirmed VAL result");
    return {...common,match:m.matchId,map:m.mapId,started:m.gameStartMillis,ended:m.gameStartMillis+m.gameLengthMillis,
      result:{kind:"teams",winner:teams.find(t=>t.won)!.teamId},
      players:players.map(p=>({account:p.puuid,side:p.teamId,bot:false,...p.stats}))};
  }
  if(slug==="red-eclipse"){
    const m=eclipse.parse(body);
    const [a,d]=m.teams;
    if(a.team===d.team||m.players.some(p=>p.team!==a.team&&p.team!==d.team))throw Error("Unknown team");
    return {...common,map:m.map,match:m.map+"-"+m.ended,started:(m.ended-m.duration)*1000,ended:m.ended*1000,
      result:{kind:"teams",winner:a.score===d.score?null:a.score>d.score?a.team:d.team},
      players:m.players.map(p=>({account:p.handle,side:p.team,bot:false,kills:p.frags<0?undefined:p.frags,deaths:p.deaths}))};
  }
  throw Error("No provider reader for this game");
}

export function checkSeriesSides(slug:string,b:Binding,teams=new Map(b.roster.map(p=>[p.side,p.team]))) {
  if(slug==="project-reality-bf2" && (!teams.has("1") || !teams.has("2") || !/^[a-z0-9_-]+:gpm_cq:[1-9]\d*$/i.test(b.map)) ||
     slug==="star-wars-jedi-knight-jedi-academy" && (teams.size!==2 || !teams.has("red") || !teams.has("blue") ||
       b.roster.some(p=>p.bot || !/^[a-f0-9]{32}$/i.test(p.account))) ||
     slug==="total-annihilation-commander-pack" && (teams.size!==2 || b.roster.length!==2 ||
       b.roster.some(p=>p.bot || !/^[1-9]\d{0,2}$/.test(p.side) || Number(p.side)>255)) ||
     slug==="unreal-tournament" && (teams.size!==2 || !teams.has("0") || !teams.has("1")) ||
     slug==="swat-4-gold-edition" && teams.size!==1 ||
     slug==="no-more-room-in-hell" && !/^nmo_[a-z0-9_-]+$/i.test(b.map))throw Error("Unexpected campaign mode or side");
}

export function seriesReader(c:Campaign,b:Binding,read:(match:string)=>Promise<Recording>):ResultReader{
  const def=seriesDefinition(c.gameSlug);
  const template=seriesTemplates.find(t=>t.gameSlug===c.gameSlug && t.editions.includes(c.editionSlug));
  if(!def||!template||template.key!==c.template.key||template.version!==c.template.version||c.source!=="series-"+c.gameSlug+"-v1"||
      b.build!==c.build||b.map!==c.chapters[c.next]?.mapId||!Number.isSafeInteger(b.startedAfter)||
      !Number.isSafeInteger(b.endedBy)||b.startedAfter<Date.parse(c.chapters[c.next].startsAt)||
      b.endedBy<=b.startedAfter||b.endedBy>Date.now()+30000) throw Error("Unbound campaign");
  if(c.gameSlug===kartSlug)kartOrder(b);
  if(c.gameSlug===gesSlug)gesOrder(b);
  if(c.gameSlug==="dayz")checkDayzBinding(b);
  const seats=new Map(b.roster.map(p=>[p.account,p]));
  const teams=new Map(b.roster.map(p=>[p.side,p.team]));
  if(seats.size!==c.players.length||b.roster.length!==seats.size||new Set(b.roster.map(p=>p.id)).size!==seats.size||
    teams.size!==new Set(teams.values()).size||b.roster.some(p=>teams.get(p.side)!==p.team||
      !c.players.some(m=>m.id===p.id&&m.team===p.team&&!!m.bot===p.bot)))throw Error("Unbound roster");
  checkSeriesSides(c.gameSlug,b,teams);
  return {gameSlug:c.gameSlug,editionSlug:c.editionSlug,source:c.source,build:c.build,async readFinal(attempt:string):Promise<Evidence>{
    if(attempt!==b.attempt||attempt!==c.chapters[c.next]?.attempts.at(-1))throw Error("Wrong attempt");
    const record=await read(b.match);
    if(["dota-2","league-of-legends","valorant","red-eclipse"].includes(c.gameSlug) && record.kind!=="provider")
      throw Error("Expected a native provider result");
    if(["counter-strike-source","team-fortress-2"].includes(c.gameSlug) && record.kind!=="log")
      throw Error("Expected a closed Source log");
    if(c.gameSlug===kartSlug && record.kind!=="log")throw Error("Expected the dedicated SRB2Kart race log");
    if(c.gameSlug==="unreal-tournament" && record.kind!=="log")throw Error("Expected a closed UT capture the flag log");
    if(c.gameSlug==="swat-4-gold-edition" && record.kind!=="log")throw Error("Expected a closed SWAT co-op report");
    if(c.gameSlug==="dayz" && record.kind!=="log")throw Error("Expected a closed DayZ admin log");
    if(c.gameSlug==="star-wars-jedi-knight-jedi-academy" && record.kind!=="log")
      throw Error("Expected a closed OpenJK team log");
    if((c.gameSlug==="minecraft" || hasOperation(c.gameSlug) || c.gameSlug===gesSlug || c.gameSlug==="total-annihilation-commander-pack") && record.kind!=="capture")
      throw Error("Expected a game-specific capture");
    const m=completedRound.parse(record.kind==="capture"?captureRound(c.gameSlug,b,record.body):record.kind==="log"?logRound(c.gameSlug,b,record):record.kind==="provider"?provider(c.gameSlug,b,record.body):record.body);
    if(m.match!==b.match||m.build!==b.build||m.map!==b.map||m.attempt!==attempt||m.result.kind!==def[0]||
      m.started<b.startedAfter||m.ended>b.endedBy||m.ended<=m.started||m.players.length!==seats.size||
      new Set(m.players.map(p=>p.account)).size!==seats.size)throw Error("Unrelated match");
    const winner=outcome(m,b.goal);
    if(winner!==null&&!teams.has(winner))throw Error("Unknown winner");
    const result=m.result;
    const places=new Map(result.kind==="racing"?result.finish.map(p=>[p.account,p.position] as const):[]);
    return {gameSlug:c.gameSlug,editionSlug:c.editionSlug,source:c.source,build:m.build,
      tickets:result.kind==="territory"?result.tickets.map(t=>({team:teams.get(t.side)!,remaining:t.remaining})):undefined,
      objective:result.kind==="world"?{name:result.objective,before:result.before,after:result.after,target:b.goal!.target,met:winner!==null}:
        result.kind==="cooperative"?{name:result.objective,met:result.cleared}:undefined,matchId:m.match,mapId:m.map,attempt,
      finishedAt:new Date(m.ended).toISOString(),durationSeconds:Math.ceil((m.ended-m.started)/1000),
      winner:winner===null?null:teams.get(winner)!,
      players:m.players.map(p=>{
        const seat=seats.get(p.account);
        if(!seat||seat.side!==p.side||seat.bot!==p.bot)throw Error("Wrong participant");
        return {id:seat.id,team:seat.team,extracted:p.extracted,position:places.get(p.account),kills:p.kills,losses:p.deaths,score:p.score,bot:p.bot,
          outcome:winner===null?undefined:winner===p.side?"Won":"Lost"};
      })};
  }};
}
