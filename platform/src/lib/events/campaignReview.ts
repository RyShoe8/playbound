import type { LauncherInstall } from "../launcherInstall";
import { hasOperation } from "./campaignOperations";
import { reviewStory } from "./campaignReviewStories";
import { scoringPath } from "./campaignScoring";
import audit from "./campaignAudit.json";
import { seriesTemplates } from "./campaignFormats";
import type { IntegrationEntry, campaignLevels } from "../integrations/types";

export function resultCapture(slug:string) {
  return scoringPath(slug).capture;
}
export type CampaignReview = {
  level: typeof campaignLevels[number];
  format: string;
  capture: string;
  scoring: ReturnType<typeof scoringPath>["kind"];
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

export function campaignReview(slug: string, entry: IntegrationEntry, release?: string | LauncherInstall, partySteps?: readonly string[]): CampaignReview | undefined {
  if (!Object.hasOwn(audit, slug) || (entry.status === "na" && entry.detail === "No network multiplayer route for campaigns")) return undefined;

  const row = audit[slug as keyof typeof audit];
  const scoring = scoringPath(slug);
  // These assessments cover the current online join or shared-input path.
  // New host transports need their own result check, even before a reader exists.
  if ("onlineOnly" in row && row.onlineOnly && entry.status !== "live") {
    const scoped = entry.source === "Campaign setup" && entry.detail.split(" · ")[0] === "Online";
    const reviewed = entry.source === "Technical review " + row.reviewed && entry.detail.startsWith("Unsupported · Online · ");
    if (!scoped && !reviewed) return undefined;
  }
  // Guest, teacher-entered and local scores apply only to the exact
  // reviewed package and transport. A new reader reopens the assessment.
  const scope = "onlinePackageOnly" in row ? {url:row.onlinePackageOnly, route:"Online"}
    : "sharedScreenOnly" in row ? {url:row.sharedScreenOnly, route:"Shared screen"}
    : "lanPackageOnly" in row ? {url:row.lanPackageOnly.url, route:"Direct IP / LAN"} : null;
  if (scope) {
    const setup = entry.status === "todo" && entry.source === "Campaign setup" &&
      entry.detail.startsWith(scope.route + " · ");
    const reviewed = entry.status === "na" && entry.source === "Technical review " + row.reviewed &&
      entry.detail.startsWith("Unsupported · " + scope.route + " · ");
    const accepted = entry.status === "live" && entry.detail.includes("accepted match");
    if (!accepted) {
      const url = typeof release === "string" ? release : release?.url;
      if (scoring.kind !== "none" || url !== scope.url || (!setup && !reviewed)) return undefined;
      // A store can offer several modes. Reopen when the party starts using
      // a different one, even if the store URL stays exactly the same.
      if ("externalPartySteps" in row && (
        typeof release !== "object" || !release.enabled || release.kind !== "external" ||
        release.urlMac || release.urlLinux || release.urlLinuxArm64 || release.urlWinArm64 || release.urlMacX64 ||
        !partySteps || partySteps.length !== row.externalPartySteps.length ||
        row.externalPartySteps.some((step,index) => step !== partySteps[index])
      )) return undefined;
      // The LAN protocol was checked for each distributed build. Reopen
      // review if a platform override changes or a new one appears.
      if ("lanPackageOnly" in row && (typeof release !== "object" || !release.enabled ||
          release.kind !== "direct-zip" || (release.urlMac || "") !== row.lanPackageOnly.urlMac ||
          (release.urlLinux || "") !== row.lanPackageOnly.urlLinux ||
          (release.urlLinuxArm64 || "") !== row.lanPackageOnly.urlLinuxArm64 || release.urlWinArm64 || release.urlMacX64)) return undefined;
    }
  }
  const story = hasOperation(slug) || reviewStory(slug) ? seriesTemplates.find(t=>t.gameSlug===slug) : undefined;
  return {
    ...row,
    ...(story ? {preview:{name:story.name,summary:story.summary,chapters:story.chapters}} : {}),
    capture: scoring.capture,
    scoring: scoring.kind,
    level: entry.status === "live" && entry.detail.includes("accepted match") ? "Verified" : row.level as CampaignReview["level"],
  };
}

export function reviewEntry(slug: string, entry: IntegrationEntry, release?: string | LauncherInstall, partySteps?: readonly string[]): IntegrationEntry {
  const assessment = campaignReview(slug, entry, release, partySteps);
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
