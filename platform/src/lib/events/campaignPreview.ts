import { exampleStats } from "./campaignExampleStats";
import { libraryCampaign } from "./campaignLibrary";
import { hasOperation } from "./campaignOperations";
import { planFromTemplate } from "./campaign";
import { planValorant } from "./campaignValorantPlan";
import { campaignHonors } from "./campaignHonors";
import { missions } from "./campaignCards";
import { scheduleMissions } from "./campaignMissions";
import { campaignTemplate } from "./campaignTemplates";
import { missionBriefing } from "./missionBriefing";

function previewOperation(gameSlug:string,key:string,players:{id:string;name:string}[],start:Date){
  const id={gameSlug,editionSlug:"official",build:"preview",source:key+"-v1"};
  const template={key,version:1};
  const definition=campaignTemplate(gameSlug,"official",template);
  const teams=gameSlug==="no-more-room-in-hell"?["Crew","Crew"]:gameSlug==="dune-2000"?["Ace","Skye"]:["Fox","Baker"];
  return planFromTemplate({...id,template,eventId:"preview",organizerId:players[0].id,
    players:players.map((player,i)=>({...player,team:teams[i]})),
    schedule:definition.chapters.map((_,i)=>({mapId:"preview-"+i,startsAt:new Date(+start+i*86400000).toISOString()})),
  },{...id,async readFinal(){throw Error("Preview only");}});
}

const crewFor = (size: number) => [["one","Ace"], ["two","Skye"], ["three","Kit"], ["four","Echo"]].slice(0, Math.max(2, size)).map(([id,name]) => ({id,name}));

// Use the real roster builder, maps and briefing renderer. No rooms, schedules
// or evidence are persisted, and no fictional results are passed to the reader.
export function previewCampaign(key: string) {
  const card = missions.find(m => m.key === key);
  if (!card) return null;
  const players = [{id:"one",name:"Ace"}, {id:"two",name:"Skye"}];
  const start = new Date("2026-01-01T00:00:00Z");
  const campaign = hasOperation(card.slug) ? previewOperation(card.slug,key,players,start)
    : card.slug === "valorant"
    ? planValorant("preview", "one", [...players, ...["Kit","Echo","Ray","Scout","Jax","Mo","Sage","Fox"].map(name=>({id:name,name}))], start, 1)
    : scheduleMissions(card.slug, "preview", "one", libraryCampaign(key) ? crewFor(libraryCampaign(key)!.min) : players, start, 1, key);
  const template = campaignTemplate(card.slug, campaign.editionSlug, campaign.template);
  const chapters = campaign.chapters.map((chapter, next) => ({
    name: chapter.name,
    sides: players.map(({id}) => {
      const orders = missionBriefing({...campaign, next}, id);
      if (!orders) throw new Error("Missing campaign briefing");
      return orders;
    }),
  }));
  return {card, stats:exampleStats(campaign), achievements:campaignHonors(campaign), theme:template.presentation.theme, summary:template.summary, chapters};
}

export type CampaignPreviewData = NonNullable<ReturnType<typeof previewCampaign>>;
