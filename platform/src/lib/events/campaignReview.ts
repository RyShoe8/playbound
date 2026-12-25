import audit from "./campaignAudit.json";
import { seriesTemplates } from "./campaignFormats";
import type { IntegrationEntry, campaignLevels } from "../integrations/types";

export function resultCapture(slug:string) {
  if(slug==="factorio" || slug==="mindustry" || slug==="openra" || slug==="wolfenstein-enemy-territory") return "Hosted pilot";
  if(slug==="valorant")return "Riot Sign On and match API";
  if(["dota-2","league-of-legends"].includes(slug))return "Match API";
  if(slug==="red-eclipse")return "Match history file";
  if(["team-fortress-2","counter-strike-source","openarena","xonotic"].includes(slug))return "Final server log";
  if(seriesTemplates.some(t=>t.gameSlug===slug))return "Needs server export";
  return "No reader";
}
export type CampaignReview = {
  level: typeof campaignLevels[number];
  format: string;
  capture: string;
  data: string;
  queued?: boolean;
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
  return {
    ...row,
    capture: resultCapture(slug),
    level: entry.status === "live" ? "Verified" : row.level as CampaignReview["level"],
  };
}

export function reviewEntry(slug: string, entry: IntegrationEntry): IntegrationEntry {
  const assessment = campaignReview(slug, entry);
  if (!assessment || entry.source !== "Campaign setup" || entry.status !== "todo") return entry;
  const transport = entry.detail.split(" · ")[0];
  return {
    status: assessment.level === "Unsupported" ? "na" : "todo",
    detail: [assessment.level, transport, assessment.format, assessment.data, assessment.next].join(" · "),
    source: "Technical review " + assessment.reviewed
  };
}
