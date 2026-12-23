import type {Campaign} from "./campaign";
import {openRaBuild} from "./openraReplay";
import {duelMaps,etBuild} from "./campaignMissions";
import {botName} from "./missionBriefing";

export type RecapTicket = {event:string;chapter:number;attempt:string;match:string;created:number;version:1};
export const HOUR = 3600000;
export const DAY = HOUR*24;

export function pilot(c:Campaign) {
  const list = process.env.PLAYBOUND_RECAP_EVENTS?.split(",").map(id=>id.trim());
  return !!list?.includes(c.eventId) && /^[0-9a-f]{24}$/.test(c.eventId)
    && c.gameSlug===openRaBuild.gameSlug && c.editionSlug===openRaBuild.editionSlug
    && c.build===openRaBuild.build && c.source===openRaBuild.source
    && c.template.key==="northline-duel" && c.template.version===1
    && c.players.length===2 && c.players.every(p=>!p.bot);
}
export function eligible(c:Campaign,consent:Record<string,boolean>|undefined){
  return pilot(c) && c.players.every(p=>consent?.[p.id]===true);
}
export function matches(c:Campaign,t:RecapTicket) {
  const evidence=c.chapters[t.chapter]?.evidence;
  return !!evidence && c.eventId===t.event && t.chapter<c.next && t.version===1 &&
    evidence.attempt===t.attempt && evidence.matchId===t.match && evidence.mapId===duelMaps[t.chapter] &&
    evidence.gameSlug===openRaBuild.gameSlug && evidence.editionSlug===openRaBuild.editionSlug &&
    evidence.source===openRaBuild.source && evidence.build===openRaBuild.build;
}
// Only send presentation data from the accepted chapter. A substitute bot
// must never be credited to the player whose seat it filled.
export function recapRoster(c:Campaign,index:number){
  const report=c.chapters[index]?.evidence;
  if(!report)throw Error("Missing chapter results");
  return c.players.map((member,seat)=>{
    const row=report.players.find(p=>p.id===member.id && p.team===member.team);
    if(!row?.outcome)throw Error("Missing player outcome");
    const bot=!!(row.bot || member.bot);
    const wins=c.chapters.slice(0,index+1).filter(ch=>ch.evidence?.winner===member.team).length;
    return {name:bot ? botName(c,member.id) : member.name,team:member.team,seat,bot,wins,
      outcome:row.outcome,...(c.gameSlug===etBuild.gameSlug ? {
        team:seat%2===index%2?"Allies":"Axis",kills:row.kills,deaths:row.losses,assists:row.assists,xp:row.score
      }:{})};
  });
}

export function storyFor(c:Campaign,t:RecapTicket){
  if(!matches(c,t))throw Error("Campaign evidence changed");
  const ch=c.chapters[t.chapter];
  const wins=c.players.map(p=>p.team+" "+c.chapters.slice(0,t.chapter+1).filter(m=>m.evidence?.winner===p.team).length);
  return {title:"NORTHLINE    /    MISSION 0"+(t.chapter+1),chapter:ch.name,
    theme:"northline",mission:t.chapter+1,roster:recapRoster(c,t.chapter),seconds:ch.evidence?.durationSeconds,
    nextMap:c.chapters[t.chapter+1]?.name,
    players:c.players.map(p=>Array.from(p.name).slice(0,19).join("")).join("    vs    "),
    result:ch.evidence?.winner ? ch.evidence.winner+" secured "+ch.name : "Stalemate",
    score:wins.join("    /    "),next:c.chapters[t.chapter+1]?"Next   /   "+c.chapters[t.chapter+1].name:"End of the line"};
}
