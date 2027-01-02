import { hasOperation } from "./campaignOperations";
import { campaignHonors } from "./campaignHonors";
import {routeFor} from "./campaignRoutes";
import {sharedObjective} from "./campaignFormats";
import {botName,missionBriefing,closingDispatch} from "./missionBriefing";
import {campaignTemplate} from "./campaignTemplates";
import { z } from "zod";
import { countParts } from "../../../public/library-owned/campaignSamples.mjs";

const key = z.string().trim().min(1).max(160);
const member = z.object({id:key, name:z.string().trim().min(1).max(64), team:key,bot:z.boolean().optional()});
const map = z.object({mapId:key, name:key, flexible:z.boolean().optional(), startsAt:z.string().datetime({offset:true}), briefing:z.string().max(2000).default("")});
const metric = z.number().int().min(0).max(1_000_000);
const evidence = z.object({
  source:key, matchId:key, build:key, observedBuild:key.optional(), gameSlug:key, editionSlug:key, mapId:key, attempt:key,
  finishedAt:z.string().datetime({offset:true}), durationSeconds:z.number().int().positive().max(86400).optional(), winner:key.nullable(),
  objective:z.object({name:key,before:metric.optional(),after:metric.optional(),target:metric.optional(),met:z.boolean()}).optional(),
  tickets:z.array(z.object({team:key,remaining:metric})).length(2).optional(),
  players:z.array(z.object({
    id:key,team:key,campaignStats:z.tuple([metric,metric,metric]).optional(),extracted:z.boolean().optional(),position:z.number().int().min(1).max(128).optional(),kills:metric.optional(),losses:metric.optional(),score:metric.optional(),
    assists:metric.optional(), bot:z.boolean().optional(), outcome:z.enum(["Won","Lost"]).optional(),decisionSeconds:z.number().int().min(0).max(86400).optional()
  })).min(1).max(128)
});
const season = z.object({
  eventId:key, organizerId:key, name:key, gameSlug:key, editionSlug:key, build:key, source:key,
  template:z.object({key,version:z.number().int().positive()}),
  players:z.array(member).min(1).max(128), chapters:z.array(map).min(1).max(64)
});
export type Evidence = z.infer<typeof evidence>;
export type Campaign = Omit<z.infer<typeof season>,"chapters"> & {
  revision:number; next:number;
  chapters:(z.infer<typeof map> & {attempts:string[]; evidence?:Evidence; recap?:string; edit?:{userId:string;at:string}})[];
};

// Never use a title or the presence of a server alone as evidence of stats support.
// Readers are supplied by the server integration, never the browser or a form.
export type ResultReader = {
  source:string; gameSlug:string; editionSlug:string; build:string;
  readFinal(attempt:string):Promise<unknown>;
};
function checkBuild(c:Pick<Campaign,"source"|"gameSlug"|"editionSlug"|"build">, reader:ResultReader|undefined) {
  if(!reader || c.source!==reader.source || c.gameSlug!==reader.gameSlug ||
    c.editionSlug!==reader.editionSlug || c.build!==reader.build)throw Error("Automatic results unavailable for this build");
  return reader;
}
export function planCampaign(input:unknown,reader?:ResultReader):Campaign {
  const c=season.parse(input);
  checkBuild(c,reader);
  campaignTemplate(c.gameSlug,c.editionSlug,c.template);
  const sides=new Set(c.players.map(p=>p.team)).size;
  if (hasOperation(c.gameSlug) && c.players.some(p=>p.bot)) throw Error("Reserve human campaign seats only");
  if(new Set(c.players.map(p=>p.id)).size!==c.players.length || ((!!routeFor(c.template.key)||sharedObjective(c.gameSlug))?sides!==1:sides<2))
    throw Error("Assign each player once and check the team count for this campaign");
  if (c.gameSlug==="project-reality-bf2" && (sides!==2 || c.players.length>100) ||
      c.gameSlug==="dune-2000" && c.players.length!==2 ||
      c.gameSlug==="no-more-room-in-hell" && (c.players.length<2 || c.players.length>8))
    throw Error("Invalid player count or sides for this operation");
  if(c.chapters.some((ch,i)=>i && Date.parse(ch.startsAt)<=Date.parse(c.chapters[i-1].startsAt)))
    throw Error("Chapters must be scheduled in order");
  return {...c,next:0,revision:0,chapters:c.chapters.map(ch=>({...ch,attempts:[]}))};
}
// Bind an authored scenario to this build's real map IDs and the host's
// schedule. The underlying reader still has to validate every match.
export function planFromTemplate(input: {
  eventId:string; organizerId:string; gameSlug:string; editionSlug:string; source:string; build:string;
  template:Campaign["template"]; players:Campaign["players"];
  schedule:{mapId:string;startsAt:string;briefing?:string}[];
}, reader:ResultReader) {
  const template=campaignTemplate(input.gameSlug,input.editionSlug,input.template);
  if (input.schedule.length!==template.chapters.length) throw Error("Schedule one map per chapter");
  return planCampaign({...input,name:template.name,chapters:template.chapters.map((chapter,i)=>{
    const slot=input.schedule[i];
    return {name:chapter.name,mapId:slot.mapId,startsAt:slot.startsAt,briefing:slot.briefing??chapter.briefing};
  })},reader);
}

export function beginChapter(current:Campaign,attempt:string,reader:ResultReader):Campaign {
  checkBuild(current,reader);
  const chapter=current.chapters[current.next];
  if(!chapter)throw Error("Campaign complete");
  const id=key.parse(attempt);
  if(chapter.attempts.at(-1)===id)return current;
  if(current.chapters.some(ch=>ch.attempts.includes(id)))throw Error("Attempt already used");
  const next=structuredClone(current);
  next.chapters[current.next].attempts.push(id);
  next.revision++;
  return next;
}
/** `crew` is who took part in this mission. Without it, every player must be in the result. */
export async function applyFinal(current:Campaign,reader:ResultReader,attempt:string,crew=current.players.map(p=>p.id)):Promise<Campaign>{
  const source=checkBuild(current,reader);
  if(current.chapters.some(ch=>ch.evidence?.attempt===attempt))return current;
  const chapter=current.chapters[current.next];
  if(!chapter || chapter.attempts.at(-1)!==attempt)throw Error("Superseded attempt");
  const result=evidence.parse(await source.readFinal(attempt));
  checkBuild(result,reader);
  if(result.attempt!==attempt || result.mapId!==chapter.mapId ||
    current.chapters.some(c=>c.evidence?.matchId===result.matchId) ||
    Date.parse(result.finishedAt)<Date.parse(chapter.startsAt))throw Error("Wrong match");
  const ids=new Set(result.players.map(p=>p.id));
  if(ids.size!==result.players.length || ids.size!==crew.length || crew.some(id=>!ids.has(id)) ||
      result.players.some(p=>!current.players.some(m=>m.id===p.id && m.team===p.team)) ||
      (result.winner!==null && !current.players.some(p=>p.team===result.winner)))throw Error("Roster or result mismatch");
  const next=structuredClone(current);
  next.chapters[next.next].evidence=result;
  next.next++;
  next.revision++;
  return next;
}
export function editStory(current:Campaign, userId:string, index:number, field:"briefing"|"recap", text:string):Campaign{
  if(current.organizerId!==userId)throw Error("Organizer only");
  const next=structuredClone(current);
  const chapter=next.chapters[index];
  if(!Number.isInteger(index) || !chapter || (field==="recap" && !chapter.evidence))throw Error("Chapter not available");
  chapter[field]=z.string().trim().max(2000).parse(text);
  chapter.edit={userId,at:new Date().toISOString()};
  next.revision++;
  return next;
}
export function campaignSummary(c:Campaign,viewer?:string|null){
  const route=routeFor(c.template.key);
  const mine=c.players.find(p=>p.id===viewer)?.team;
  function standing(last:boolean, games:number) {
    if(!games) return "";
    if(route||sharedObjective(c.gameSlug))return standings.values().next().value+" of "+games+" objectives completed.";
    const [first,second]=[...standings].sort((a,b)=>b[1]-a[1]);
    const lead=first[1]-second[1];
    if(!lead) return last ? "The campaign ends in a tie." : "The teams are level.";
    if(last) return first[0]+" won the campaign.";
    if(lead>c.chapters.length-games) return first[0]+" secured the campaign with "+(c.chapters.length-games)+" to play.";
    return first[0]+" leads by "+countParts(c.gameSlug,lead)+".";
  }
  const template=campaignTemplate(c.gameSlug,c.editionSlug,c.template);
  const standings=new Map(c.players.map(p=>[p.team,0]));
  const chapters=c.chapters.map((ch,i)=>{
    const result=ch.evidence;
    if(result?.winner)standings.set(result.winner,(standings.get(result.winner)||0)+1);
    const notes:string[]=[];
    if(result){
      notes.push(template.dispatch(ch.name,result.winner));
      if(result.tickets)notes.push("Remaining tickets • "+result.tickets.map(t=>t.team+" "+t.remaining).join(" / ")+".");
      if(c.gameSlug==="no-more-room-in-hell"){
        const rescued=result.players.filter(p=>p.extracted).map(p=>c.players.find(m=>m.id===p.id)!.name);
        if(rescued.length)notes.push("Rescued "+rescued.join(", ")+".");
      }else if(result.objective){
        const o=result.objective;
        if(route){
          const crew=result.players.map(p=>c.players.find(member=>member.id===p.id)?.name).join(" and ");
          const action=route.slug==="mindustry"?"captured":route.slug==="freedoom"?"reached the exit in":route.slug==="hurry-curry"?"earned a star at":"won";
          notes[0]=crew+" "+(o.met?action:"fell short in")+" "+o.name+".";
        }
        else if(o.before!=null && o.after!=null && o.target!=null)
          notes.push(o.name+" went from "+o.before+" to "+o.after+" against a target of "+o.target+".");
        else notes.push(o.name+(o.met?" completed.":" missed."));
      }
      const podium=result.players.filter(p=>p.position).sort((a,b)=>a.position!-b.position!).slice(0,3);
      if(podium.length)notes.push(podium.map(p=>p.position+". "+c.players.find(m=>m.id===p.id)!.name).join(" · "));
      if(result.players.every(p=>p.outcome && p.decisionSeconds!=null)){
        const survivors=result.players.filter(p=>p.outcome==="Won");
        const winners=result.players.filter(p=>p.team===result.winner);
        if(survivors.length===1 && winners.length>1 && winners.every(p=>p.outcome==="Won" || p.decisionSeconds!<result.durationSeconds!)){
          const last=c.players.find(p=>p.id===survivors[0].id)!;
          notes.push(last.name+" was the last commander standing for "+last.team+".");
        }
      }
      notes.push(standing(i===c.chapters.length-1,i+1));
      if(c.template.key==="dead-letter" && result.winner){
        const attackers=c.players[0].team===result.winner ? i%2===0 : i%2===1;
        const attack=["Both anti-tank guns went up.","The coastal gun is out of action.","The truck got away with the gold.","Both radar components made it to the truck.","The fuel depot went up in smoke."][i];
        notes.push(attackers ? attack : "The defense held.");
      }
      const humans=result.players.filter(p=>!p.bot);
      for(const stat of ["kills","losses"] as const){
        if(!humans.length || !humans.every(p=>p[stat]!==undefined))continue;
        const high=Math.max(...humans.map(p=>p[stat]!));
        const leaders=humans.filter(p=>p[stat]===high);
        if(!high || leaders.length!==1)continue;
        const player=c.players.find(p=>p.id===leaders[0].id)!;
        notes.push(stat==="kills" ? template.leader(player.name,high) : template.losses(player.name,high));
      }
    }
    return {
      name:ch.name, startsAt:ch.startsAt, flexible:ch.flexible, briefing:ch.briefing,
      assignment:c.template.key==="dead-letter" ? c.players[i%2].team+" attack · "+c.players[1-i%2].team+" defend" : undefined,
      recap:ch.recap || notes.join(" "), generated:notes.join(" "), edited:!!ch.recap,
      mapScore:result ? [...standings].map(([team,wins])=>({team,wins})) : undefined,
      durationSeconds:result?.durationSeconds,
      complete:!!result, winner:result?.winner ?? null,
      tickets:result?.tickets, objective:result?.objective,
      stats:result?.players.map(({id,team,campaignStats,position,kills,losses,score,assists,bot,outcome,decisionSeconds,extracted})=>({
        name:bot ? botName(c,id)+" (bot)" : c.players.find(p=>p.id===id)!.name,team,campaignStats,position,kills,losses,score,assists,bot,
        decision:outcome && decisionSeconds!=null
          ? outcome+" at "+Math.floor(decisionSeconds/60)+":"+String(decisionSeconds%60).padStart(2,"0")
          : c.gameSlug==="no-more-room-in-hell" ? (extracted?"Rescued":"Left behind")
          : route || hasOperation(c.gameSlug) ? outcome??"Draw" : undefined
      })) ?? [],
    };
  });
  const totals=c.players.map(p=>{
    const rows=c.chapters.flatMap(ch=>ch.evidence?.players.filter(r=>r.id===p.id && !r.bot)??[]);
    return {name:p.name,team:p.team,played:rows.length,wins:rows.filter(r=>r.outcome==="Won").length,
      ...(route?{campaignStats:[0,1,2].map(i=>rows.reduce((n,r)=>n+(r.campaignStats?.[i]??0),0))}:{}),
      kills:rows.reduce((n,r)=>n+(r.kills??0),0),deaths:rows.reduce((n,r)=>n+(r.losses??0),0),
      assists:rows.reduce((n,r)=>n+(r.assists??0),0),xp:rows.reduce((n,r)=>n+(r.score??0),0)};
  }).filter(p=>p.played>0);
  return {name:c.name,revision:c.revision,next:c.next,totals,achievements:campaignHonors(c,viewer),mission:missionBriefing(c,viewer),ending:closingDispatch(c,viewer),
    standing:standing(c.chapters.length===c.next,c.next),template:{...c.template,...template.presentation},teams:[...standings].map(([team,wins])=>({team,wins,mine:mine===team,
    record:chapters.slice(0,c.next).map(ch=>!ch.winner?((route||sharedObjective(c.gameSlug))?"Missed":"Draw"):ch.winner===team?"Win":"Loss"),
    members:c.players.filter(p=>p.team===team).map(p=>p.bot?botName(c,p.id)+" (bot)":p.name)})).sort((a,b)=>Number(b.mine)-Number(a.mine)),chapters};
}
