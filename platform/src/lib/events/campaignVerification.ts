import {routeTemplates,routeFor} from "./campaignRoutes";
import { seriesTemplates, sharedObjective } from "./campaignFormats";
import { campaignTemplate } from "./campaignTemplates";
import { manifest } from "./campaignMissions";
import type { ServerOption } from "../gameHost/catalogSnapshot";
import type { IntegrationEntry } from "../integrations/types";

type Host = Pick<ServerOption, "slug" | "edition" | "version" | "ready" | "verified">;

export function hostedCampaign(slug: string, edition?: string | null) {
  const base = !edition || edition === "official";
  if (slug === "wolfenstein-enemy-territory" && (base || edition === "et-legacy")) return manifest(slug);
  if (slug === "openra" && (base || edition === "ra" || edition === "red-alert")) return manifest(slug);
  if(base&&(slug==="mindustry"||slug==="factorio"))return manifest(slug);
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
  if (!reports) return entry("blocked", "Accepted match history is unavailable.");
  const date = reports[evidenceKey(plan)];
  if (!date) return entry("todo", "Complete a match for " + template.name + " on " + plan.build + " and verify the result.");
  return entry("live", template.name + " · " + plan.build + " · accepted match " + date);
}

// Add provider/replay integrations here only after wiring their trusted reader.
// A hosted title may have other editions, so never use the base build for a mod.
type ExternalPlan = { kind: "Online" | "Direct IP"; plan: Plan };
const externalPlans: readonly ExternalPlan[] = [];

export function campaignCheck(
  slug: string, hosts: Host[], stale: boolean, reports: Record<string,string> | null,
  detectedBuild: (edition: string) => string | null = () => null,
  external: readonly ExternalPlan[] = externalPlans,
) {
  const hosted = hostedCampaign(slug);
  const checks = external.filter(p => p.plan.gameSlug === slug).map(({kind, plan}) =>
    verifyCampaign(plan, {kind, build: detectedBuild(plan.editionSlug)}, reports));
  if (hosted) checks.push(verifyCampaign(hosted, {kind: "Dedicated", hosts, stale}, reports));
  const stories=routeTemplates.filter(t=>t.gameSlug===slug).map(t=>
    verifyCampaign(manifest(slug,t.key),{kind:"Dedicated",hosts,stale},reports));
  if(stories.length){
    const accepted=stories.filter(c=>c.status==="live").length;
    const sample=stories.find(c=>c.status!=="live")??stories[0];
    const detail=accepted+" of "+stories.length+" co-op campaigns have accepted results. "+(accepted===stories.length?"":sample.detail);
    if(checks.length)checks[0]={...checks[0],detail:checks[0].detail+" · "+detail};
    else checks.push({...sample,detail});
  }
  if (!checks.length && reports) {
    for (const t of seriesTemplates.filter(t=>t.gameSlug===slug)) {
      for (const editionSlug of t.editions) {
        const build = detectedBuild(editionSlug);
        if (!build) continue;
        const source = "series-"+slug+"-v1";
        const date = reports[[slug,editionSlug,build,source,t.key,t.version].join("|")];
        if (date) checks.push({status:"live",source,detail:t.name+" · "+editionSlug+" · "+build+" · accepted match "+date});
      }
    }
  }
  if (!checks.length) return undefined;
  const result = checks.find(c => c.status === "blocked") ?? checks.find(c => c.status !== "live") ?? checks[0];
  return { ...result, detail: checks.map(c => c.detail).join(" / ") };
}
