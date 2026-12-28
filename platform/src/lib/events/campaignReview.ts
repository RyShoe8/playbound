import { hasOperation } from "./campaignOperations";
import { reviewStory } from "./campaignReviewStories";
import { duelPlan } from "./campaignDuels";
import audit from "./campaignAudit.json";
import { seriesTemplates } from "./campaignFormats";
import type { IntegrationEntry, campaignLevels } from "../integrations/types";

export function resultCapture(slug:string) {
  if(duelPlan(slug)) return "Hosted duel";
  if(slug==="factorio" || slug==="mindustry" || slug==="openra" || slug==="wolfenstein-enemy-territory") return "Hosted pilot";
  if(slug==="project-reality-bf2")return "Tracker replay";
  if(slug==="dune-2000")return "Paired CnCNet reports";
  if(slug==="no-more-room-in-hell")return "Source extraction events";
  if(slug==="minecraft")return "Java advancement snapshots";
  if(slug==="total-annihilation-commander-pack")return "Open Annihilation commander replay";
  if(slug==="star-wars-jedi-knight-jedi-academy")return "OpenJK team score log";
  if(slug==="unreal-tournament")return "UT 469 flag captures";
  if(slug==="swat-4-gold-edition")return "SWAT 4 mission and civilian rescue outcomes";
  if(slug==="dayz")return "DayZ timed survival and squad positions";
  if(slug==="sonic-robo-blast-2-kart")return "SRB2Kart 1.6 starting grid and finish times";
  if(slug==="goldeneye-source")return "GoldenEye team rounds and final map result";
  if(slug==="valorant")return "Riot Sign On and match API";
  if(["dota-2","league-of-legends"].includes(slug))return "Match API";
  if(slug==="red-eclipse")return "Match history file";
  if(["team-fortress-2","counter-strike-source"].includes(slug))return "Final server log";
  if(seriesTemplates.some(t=>t.gameSlug===slug))return "Needs server export";
  return "No reader";
}
export type CampaignReview = {
  level: typeof campaignLevels[number];
  format: string;
  capture: string;
  preview?: Pick<typeof seriesTemplates[number],"name"|"summary"|"chapters">;
  data: string;
  queued?: boolean;
  priority?: number;
  declined?: boolean;
  finding?: string;
  next: string;
  reference?: string;
  reviewed: string;
};

export function campaignReview(slug: string, entry: IntegrationEntry): CampaignReview | undefined {
  if (!Object.hasOwn(audit, slug) || (entry.status === "na" && entry.detail === "No network multiplayer route for campaigns")) return undefined;

  const row = audit[slug as keyof typeof audit];
  // These assessments cover the current online join or shared-input path.
  // New host transports need their own result check, even before a reader exists.
  if ("onlineOnly" in row && row.onlineOnly && entry.status !== "live") {
    const scoped = entry.source === "Campaign setup" && entry.detail.split(" · ")[0] === "Online";
    const reviewed = entry.source === "Technical review " + row.reviewed && entry.detail.startsWith("Unsupported · Online · ");
    if (!scoped && !reviewed) return undefined;
  }
  const story = hasOperation(slug) || reviewStory(slug) ? seriesTemplates.find(t=>t.gameSlug===slug) : undefined;
  return {
    ...row,
    ...(story ? {preview:{name:story.name,summary:story.summary,chapters:story.chapters}} : {}),
    capture: resultCapture(slug),
    level: entry.status === "live" && entry.detail.includes("accepted match") ? "Verified" : row.level as CampaignReview["level"],
  };
}

export function reviewEntry(slug: string, entry: IntegrationEntry): IntegrationEntry {
  const assessment = campaignReview(slug, entry);
  if (!assessment || entry.source !== "Campaign setup" || entry.status !== "todo") return entry;

  if (assessment.declined) {
    // Product selection is separate from technical evidence and completion.
    return { ...entry, detail: "Declined for campaigns · " + assessment.level + " · " + assessment.data };
  }
  const transport = entry.detail.split(" · ")[0];
  return {
    status: assessment.level === "Unsupported" ? "na" : "todo",
    detail: [assessment.level, transport, assessment.format, assessment.data, assessment.next].join(" · "),
    source: "Technical review " + assessment.reviewed
  };
}
