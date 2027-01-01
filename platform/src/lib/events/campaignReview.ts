import type { LauncherInstall } from "../launcherInstall";
import type { Edition } from "../editionTypes";
import { hasOperation } from "./campaignOperations";
import { reviewStory } from "./campaignReviewStories";
import { scoringPath } from "./campaignScoring";
import type { PartyEvidence } from "./campaignPartyEvidence";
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
  /** Keep the investigation into a different, potentially scoreable route visible. */
  alternative?: { level: string; data: string; next: string; reference?: string; counterexample?: string };
  next: string;
  reference?: string;
  reviewed: string;
};

const platformUrls = ["urlMac", "urlMacX64", "urlLinux", "urlLinuxArm64", "urlWinArm64"] as const;
type PartyReview = Pick<LauncherInstall, typeof platformUrls[number]> & {
  kind: string;
  url: string;
  steps: readonly string[];
  queueOnly?: boolean;
  steamAppId?: string;
};

// Review every distribution of an online client separately. Ignore display
// copy and key order, but compare the complete set of launch destinations,
// arguments and platform overrides. An unknown package reopens the review.
function packageKey(value: unknown) {
  return JSON.stringify(value, (key, part) => {
    if (["note", "steps", "instructions"].includes(key)) return undefined;
    if (!part || typeof part !== "object" || Array.isArray(part)) return part;
    return Object.fromEntries(Object.keys(part).sort().map(k => [k, part[k]]));
  });
}

export function reviewedCampaignEditions(slug: string, editions: Edition[], basePlatforms: readonly string[], invitationOnly = false) {
  const row = Object.hasOwn(audit, slug) ? audit[slug as keyof typeof audit] : undefined;
  const party = row && "reviewedParty" in row ? row.reviewedParty : null;
  if (party && typeof party === "object" && "queueOnly" in party && party.queueOnly) {
    if (!invitationOnly || !("platforms" in party) || !Array.isArray(party.platforms) ||
        packageKey([...basePlatforms].sort()) !== packageKey([...party.platforms].sort())) return false;
    // When more than one client can form a squad, every reviewed package
    // must still be present and verified. Never accept a partial set.
    if ("clients" in party) return matchesReviewedClients(party.clients, slug, editions, basePlatforms);
    if (!editions.length) return true;
    // An old hidden default may point to the exact same storefront. Only
    // accept an explicitly reviewed alias with no alternate launch target.
    if (editions.length !== 1 || !("hiddenStoreLink" in party) || !("url" in party)) return false;
    const [alias] = editions;
    const download = alias.installConfig?.official_download;
    return alias.slug === party.hiddenStoreLink && alias.gameSlug === slug && alias.status === "active" &&
      alias.type === "official" && alias.visibility === "hidden" && !!alias.isDefault && !!alias.verified &&
      !alias.serverName && alias.installMethod === "official_download" &&
      !!download?.url && download.url === party.url && !download.fileName && !download.checksum &&
      !Object.values(download.platformUrls ?? {}).some(Boolean) &&
      Object.keys(alias.installConfig).every(k => k === "official_download") &&
      (alias.platforms ?? []).every(p => basePlatforms.includes(p));
  }
  if (!party || typeof party !== "object" || !("clients" in party)) return editions.length === 0;
  // The launcher synthesizes the base client. Admin can also see the original
  // hidden installer. Check it separately from every public community client.
  if ("hiddenOfficial" in party && editions.some(ed => ed.visibility === "hidden")) {
    const hidden = editions.filter(ed => ed.visibility === "hidden");
    if (hidden.length !== 1 || !("url" in party)) return false;
    const [ed] = hidden;
    if (ed.gameSlug !== slug || ed.status !== "active" || !ed.isDefault || !ed.verified ||
        ed.type !== "official" || ed.installConfig?.playbound_installer?.url !== party.url) return false;
    const actual = {
      slug: ed.slug, serverName: ed.serverName, method: ed.installMethod,
      platforms: ed.platforms?.length ? ed.platforms : basePlatforms, config: ed.installConfig,
    };
    if (packageKey(actual) !== packageKey(party.hiddenOfficial) ||
        packageKey(basePlatforms) !== packageKey(actual.platforms)) return false;
    return matchesReviewedClients(party.clients, slug, editions.filter(item => item !== ed), basePlatforms);
  }
  return matchesReviewedClients(party.clients, slug, editions, basePlatforms);
}

function matchesReviewedClients(clients: unknown, slug: string, editions: Edition[], basePlatforms: readonly string[]) {
  if (!clients || typeof clients !== "object" || Array.isArray(clients)) return false;
  const expected = new Map<string, unknown>(Object.entries(clients));
  if (expected.size !== editions.length) return false;
  for (const ed of editions) {
    if (ed.gameSlug !== slug || ed.status !== "active" || ed.visibility !== "public" ||
        !ed.verified || !expected.has(ed.slug)) return false;
    // The launcher inherits the base platforms when an edition has no
    // override. Compare the resulting list, including inherited changes.
    const platforms = ed.platforms?.length ? ed.platforms : basePlatforms;
    const client = { method: ed.installMethod, platforms, config: ed.installConfig };
    if (packageKey(client) !== packageKey(expected.get(ed.slug))) return false;
    expected.delete(ed.slug);
  }
  return expected.size === 0;
}

// Match the actual party handoff. Changing a platform or choosing another
// mode must leave the title review open.
function matchesParty(review: PartyReview, release?: string | LauncherInstall, steps?: readonly string[]) {
  if (!steps || steps.length !== review.steps.length || review.steps.some((step, i) => step !== steps[i])) return false;
  if (typeof release === "string") return !review.queueOnly && review.kind === "browser" && review.url === release;
  if (!release?.enabled || review.kind !== release.kind || review.url !== release.url) return false;
  if (review.queueOnly && ((review.steamAppId || "") !== (release.steamAppId || "") ||
      release.launchArgs?.length || release.repo || release.archiveInstallerName ||
      Object.keys(release.fixes ?? {}).some(k => k !== "saves"))) return false;
  return platformUrls.every(key => (review[key] || "") === (release[key] || ""));
}

export function campaignReview(slug: string, entry: IntegrationEntry, release?: string | LauncherInstall, partySteps?: readonly string[], evidence?: PartyEvidence): CampaignReview | undefined {
  if (!Object.hasOwn(audit, slug) || (entry.status === "na" && entry.detail === "No network multiplayer route for campaigns")) return undefined;

  const row = audit[slug as keyof typeof audit];
  const scoring = scoringPath(slug);
  // Some modes only put players in the same world. Preserve the separate
  // research into ladders, private matches and server APIs for other modes.
  const scoped = evidence && evidence.slug === slug && scoring.kind === "none" &&
    !("queued" in row && row.queued) && !("declined" in row && row.declined) &&
    (row.level === "Partial" || row.level === "Needs review") &&
    ((entry.status === "todo" && entry.source === "Campaign setup" && entry.detail.startsWith(evidence.routes + " · ")) ||
      (entry.status === "na" && entry.source === "Technical review " + evidence.reviewed &&
        entry.detail.startsWith("Unsupported · " + evidence.routes + " · "))) ? evidence : undefined;
  const party = scoped ?? ("reviewedParty" in row && scoring.kind === "none" &&
    ((entry.status === "todo" && entry.source === "Campaign setup" && entry.detail.startsWith("Online · ")) ||
      (entry.status === "na" && entry.source === "Technical review " + row.reviewed &&
        entry.detail.startsWith("Unsupported · Online · "))) &&
    matchesParty(row.reviewedParty, release, partySteps) ? row.reviewedParty : null);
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
    ...(party ? {
      data: party.data, finding: party.finding, next: party.finding + " " + row.next,
      ...("reference" in party && typeof party.reference === "string" && { reference: party.reference }),
    } : {}),
    ...(scoped && {
      reviewed: scoped.reviewed,
      next: row.next,
      alternative: {
        level: row.level, data: row.data, next: row.next,
        ...("reference" in row && { reference: row.reference }),
        ...(scoped.counterexample && { counterexample: scoped.counterexample }),
      },
    }),
    level: entry.status === "live" && entry.detail.includes("accepted match") ? "Verified"
      : party ? "Unsupported" : row.level as CampaignReview["level"],
  };
}

export function reviewEntry(slug: string, entry: IntegrationEntry, release?: string | LauncherInstall, partySteps?: readonly string[], evidence?: PartyEvidence): IntegrationEntry {
  const assessment = campaignReview(slug, entry, release, partySteps, evidence);
  if (!assessment || entry.source !== "Campaign setup" || entry.status !== "todo") return entry;

  if (assessment.declined) {
    // Product selection is separate from technical evidence and completion.
    return { ...entry, detail: "Declined for campaigns · " + assessment.level + " · " + assessment.data };
  }
  const transport = entry.detail.split(" · ")[0];
  return {
    status: assessment.level === "Unsupported" ? "na" : "todo",
    detail: assessment.alternative
      ? "Unsupported · " + transport + " · " + assessment.data + " · Current party setup only. " + assessment.finding
      : [assessment.level, transport, assessment.format, assessment.data, assessment.next].join(" · "),
    source: "Technical review " + assessment.reviewed
  };
}
