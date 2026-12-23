import { planValorant } from "./campaignValorantPlan";
import { campaignHonors } from "./campaignHonors";
import { missions } from "./campaignCards";
import { scheduleMissions } from "./campaignMissions";
import { campaignTemplate } from "./campaignTemplates";
import { missionBriefing } from "./missionBriefing";

// Use the real roster builder, maps and briefing renderer. No rooms, schedules
// or evidence are persisted, and no fictional results are passed to the reader.
export function previewCampaign(key: string) {
  const card = missions.find(m => m.key === key);
  if (!card) return null;
  const players = [{id:"one",name:"Ace"}, {id:"two",name:"Skye"}];
  const start = new Date("2026-01-01T00:00:00Z");
  const campaign = card.slug === "valorant"
    ? planValorant("preview", "one", [...players, ...["Kit","Echo","Ray","Scout","Jax","Mo","Sage","Fox"].map(name=>({id:name,name}))], start, 1)
    : scheduleMissions(card.slug, "preview", "one", players, start);
  const template = campaignTemplate(card.slug, campaign.editionSlug, campaign.template);
  const chapters = campaign.chapters.map((chapter, next) => ({
    name: chapter.name,
    sides: players.map(({id}) => {
      const orders = missionBriefing({...campaign, next}, id);
      if (!orders) throw new Error("Missing campaign briefing");
      return orders;
    }),
  }));
  return {card, achievements:campaignHonors(campaign), theme:template.presentation.theme, summary:template.summary, chapters};
}

export type CampaignPreviewData = NonNullable<ReturnType<typeof previewCampaign>>;
