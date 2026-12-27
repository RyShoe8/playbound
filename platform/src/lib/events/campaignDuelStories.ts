import {duelStories,duelForKey} from "../../../public/library-owned/duelStories.mjs";
import type {Campaign} from "./campaign";
import type {CampaignTemplate} from "./campaignTemplates";

export const duelTemplates:CampaignTemplate[]=duelStories.map(duel=>({
  key:duel.key,version:1,gameSlug:duel.slug,editions:["official"],name:duel.title,summary:duel.summary,
  chapters:duel.chapters.map(({name})=>({name,briefing:"Play a one-on-one match on "+name+". The higher score wins."})),
  presentation:{theme:"signals",section:duel.sender,next:"Next match",log:duel.log,stats:"Scoreboard",art:"screenshot"},
  dispatch:(map,winner)=>winner?winner+" won "+map+".":map+" finished level.",
  leader:(name,count)=>name+" led with "+count+(count===1?" kill.":" kills."),
  losses:(name,count)=>name+" was knocked out "+count+(count===1?" time.":" times."),
}));

export function duelBriefing(c:Campaign,viewer?:string|null){
  const duel=duelForKey(c.template.key);
  const chapter=c.chapters[c.next];
  const scene=duel?.chapters[c.next];
  if(!duel||!chapter||!scene||c.template.version!==1)return;
  const me=c.players.find(p=>p.id===viewer);
  const rival=me&&c.players.find(p=>p.id!==me.id);
  const previous=c.chapters[c.next-1];
  const winner=previous?.evidence&&c.players.find(p=>p.team===previous.evidence!.winner);
  const result=winner?(winner.id===me?.id?"You":winner.name)+" won "+previous.name+".":"";
  const standard=duelTemplates.find(t=>t.key===duel.key)!.chapters[c.next].briefing;
  return {
    title:scene.title,chapter:c.next+1,art:duel.key,sender:duel.sender,recipient:me?.name??"Both players",
    lead:[result,rival?duel.contact+" "+rival.name+".":""].filter(Boolean).join(" "),
    story:scene.story,voice:undefined,
    note:chapter.briefing!==standard?chapter.briefing:undefined,
    orders:[{team:me?.team??"Both players",role:duel.role,goal:duel.goal,steps:scene.steps,tip:scene.tip}],
    rule:duel.rule,
  };
}

export function duelEnding(c:Campaign,viewer?:string|null){
  const duel=duelForKey(c.template.key);
  if(!duel||c.next!==c.chapters.length||!c.chapters.every(chapter=>chapter.evidence))return;
  const wins=c.players.map(p=>c.chapters.filter(chapter=>chapter.evidence!.winner===p.team).length);
  const leader=c.players[wins[0]>wins[1]?0:1];
  const me=c.players.find(p=>p.id===viewer);
  if(!me)return leader.name+" won the campaign "+Math.max(...wins)+"–"+Math.min(...wins)+".";
  return me.name+", here’s the last message. "+duel.ending[me===leader?0:1];
}
