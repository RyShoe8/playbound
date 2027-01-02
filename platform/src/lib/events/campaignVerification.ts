import {automaticCard} from "./campaignScoring";
import {routeTemplates,routeFor} from "./campaignRoutes";
import { seriesTemplates, sharedObjective } from "./campaignFormats";
import { campaignTemplate } from "./campaignTemplates";
import { manifest } from "./campaignMissions";
import { duelPlan } from "./campaignDuels";
import { campaignAssets } from "./campaignAssets";
import { previewCampaign } from "./campaignPreview";
import { previewCards } from "../../../public/library-owned/campaignSamples.mjs";
import type { ServerOption } from "../gameHost/catalogSnapshot";
import type { IntegrationEntry } from "../integrations/types";

type Host = Pick<ServerOption, "slug" | "edition" | "version" | "ready" | "verified">;

export function hostedCampaign(slug: string, edition?: string | null) {
  const base = !edition || edition === "official";
  if (slug === "wolfenstein-enemy-territory" && (base || edition === "et-legacy")) return manifest(slug);
  if (slug === "openra" && (base || edition === "ra" || edition === "red-alert")) return manifest(slug);
  if(base&&(slug==="mindustry"||slug==="factorio"||duelPlan(slug)))return manifest(slug);
  return null;
}

type Plan = {
  gameSlug: string;
  editionSlug: string;
  build: string;
  source: string;
  template: {key: string; version: number};
  teams: readonly string[];
  maps: readonly string[];
  size: number;
};

export function evidenceKey(plan: Plan) {
  return [plan.gameSlug, plan.editionSlug, plan.build, plan.source, plan.template.key, plan.template.version].join("|");
}

type Route = { kind: "Online" | "Direct IP"; build: string | null }
  | { kind: "Dedicated"; hosts: Host[]; stale: boolean };

// The same checklist the admin campaign page shows. Campaigns written by
// PlayBound have no outside source to credit.
export function checklistGaps(gameSlug: string, key: string) {
  const card = previewCards.find(c => c.key === key) ?? previewCards.find(c => c.slug === gameSlug && !c.previewOnly);
  const preview = card && previewCampaign(card.key);
  if (!card || !preview) return ["Campaign page"];
  const authored = !routeFor(card.key);
  return Object.entries(campaignAssets(card, preview).fields)
    .filter(([name, ok]) => !ok && !(authored && name === "Source, version and credits")).map(([name]) => name);
}

// Only server-side readers can supply plans. Online APIs and direct-IP replay
// readers can verify the same result contract without a PlayBound host.
export function verifyCampaign(plan: Plan, route: Route, reports: Record<string,string> | null): IntegrationEntry {
  const entry = (status: IntegrationEntry["status"], reason: string) => ({
    status, detail: route.kind + " · " + plan.editionSlug + " · " + reason, source: plan.source
  });
  let template;
  try {
    template = campaignTemplate(plan.gameSlug, plan.editionSlug, plan.template);
  } catch {
    return entry("blocked", "Register the exact campaign template and edition.");
  }
  if (!plan.source || plan.source === "local-demo" || !plan.build) return entry("blocked", "Register a trusted result reader for this build.");
  if (plan.size < 2 || ((routeFor(plan.template.key)||sharedObjective(plan.gameSlug)) ? new Set(plan.teams).size !== 1 : new Set(plan.teams).size < 2) || !plan.maps.length ||
      plan.maps.length !== template.chapters.length || plan.maps.some(id => !id.trim())) {
    return entry("blocked", "Check team assignments and map IDs for each campaign chapter.");
  }
  if (route.kind === "Dedicated") {
    if (route.stale) return entry("blocked", "Refresh server inventory before verifying this campaign.");
    const hosts = route.hosts.filter(h => h.slug === plan.gameSlug && h.ready && h.verified &&
      (routeFor(plan.template.key) ? (!h.edition || h.edition==="base" ? "official" : h.edition)===plan.editionSlug : hostedCampaign(h.slug, h.edition)?.editionSlug === plan.editionSlug));
    if (!hosts.length) return entry("blocked", "Verify the campaign edition on a dedicated server.");
    if (!hosts.some(h => h.version === plan.build)) return entry("blocked", "Verify host build " + plan.build + " against the result reader.");
  } else if (!route.build || route.build !== plan.build) {
    return entry("blocked", "Verify the game build against the result reader for " + plan.build + ".");
  }
  const cardKey=plan.gameSlug==="openra" && plan.template.key==="northline-duel" ? "northline" : plan.template.key;
  const card=previewCards.find(c=>c.slug===plan.gameSlug && c.key===cardKey);
  if(!card || !automaticCard(card))
    return entry("todo","Connect automatic scoring before starting a campaign.");
  const gaps = checklistGaps(plan.gameSlug, plan.template.key);
  if (gaps.length) return entry("todo", "Finish the campaign checklist: " + gaps.join(", ") + ".");
  // A complete campaign passes. Real matches test it in the wild, and the
  // first accepted result is shown here once there is one.
  const date = reports?.[evidenceKey(plan)];
  return entry("live", template.name + " · " + plan.build + " · " + (date ? "accepted match " + date : "ready to play"));
}

// Add provider/replay integrations here only after wiring their trusted reader.
// A hosted title may have other editions, so never use the base build for a mod.
type ExternalPlan = { kind: "Online" | "Direct IP"; plan: Plan };
const externalPlans: readonly ExternalPlan[] = [];

export function campaignCheck(
  slug: string, hosts: Host[], stale: boolean, reports: Record<string,string> | null,
  detectedBuild: (edition: string) => string | null = () => null,
  external: readonly ExternalPlan[] = externalPlans,
  provider?: { name: string; issue: string | null },
) {
  const hosted = hostedCampaign(slug);
  const checks = external.filter(p => p.plan.gameSlug === slug).map(({kind, plan}) =>
    verifyCampaign(plan, {kind, build: detectedBuild(plan.editionSlug)}, reports));
  if (hosted) checks.push(verifyCampaign(hosted, {kind: "Dedicated", hosts, stale}, reports));
  const stories=routeTemplates.filter(t=>t.gameSlug===slug).map(t=>
    verifyCampaign(manifest(slug,t.key),{kind:"Dedicated",hosts,stale},reports));
  if(stories.length){
    const ready=stories.filter(c=>c.status==="live");
    const sample=ready.find(c=>c.detail.includes("accepted match"))??ready[0]??stories[0];
    const detail=ready.length+" of "+stories.length+" co-op campaigns ready. "+sample.detail;
    // One finished campaign is enough for the game.
    checks.push({...sample,detail});
  }
  if (provider && slug==="valorant") {
    const build=detectedBuild("official");
    const date=build && reports?.[[slug,"official",build,"series-valorant-v1","series-valorant",1].join("|")];
    const gaps=checklistGaps(slug,"series-valorant");
    checks.push(provider.issue
    ? { status: "na", source: "Match provider", notOffered: provider.issue + ".",
        detail: "Campaign not offered yet. Online · official · " + provider.name + " · " + provider.issue + "." }
    : gaps.length ? {status:"todo",source:"Match provider",detail:"Missing "+gaps.join(", ")}
    : { status: "live", source: "Match provider", detail: "Online · official · " + provider.name +
      (date ? " · "+build+" · accepted match "+date : " · ready to play") });
  }
  // A private lookup can prove a result without a campaign available to start.
  if (!checks.length && reports && slug==="league-of-legends") {
    const t=seriesTemplates.find(t=>t.gameSlug===slug)!;
    const build=detectedBuild("official");
    const source="series-"+slug+"-v1";
    const date=build && reports[[slug,"official",build,source,t.key,t.version].join("|")];
    if(date)checks.push({status:"todo",source,
      detail:t.name+" · official · "+build+" · provider result "+date+" · connect automatic room scoring before release."});
  }
  if (!checks.length) return undefined;
  const result = checks.find(c => c.status === "live") ?? checks.find(c => c.status === "blocked") ?? checks[0];
  return { ...result, detail: checks.map(c => c.detail).join(" / ") };
}
