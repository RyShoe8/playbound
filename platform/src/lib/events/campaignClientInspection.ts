import { createHash } from "node:crypto";
import type { Game } from "../data/types";
import type { Edition } from "../editionTypes";
import { isNonDedicatedCatalogGame } from "../gameHost/nonDedicatedCatalog";
import type { AdapterInfo } from "../integrations/status";
import { catalogLaunchFixes } from "../launcherInstall";
import { getMultiplayerAdapter, getOfficialPartySteps, lanPartySteps } from "../multiplayer/adapters";
import { hostModesFor } from "../multiplayer/hostModes";
import type { PartyCheck } from "../multiplayer/partyCoverage";
import { scoringPath } from "./campaignScoring";
import type { IntegrationEntry } from "../integrations/types";
import reviews from "./campaignClientReviews.json";

type ClientInput = {
  game: Game;
  editions: Edition[];
  adapter: AdapterInfo;
  party: PartyCheck;
  routes: Set<string>;
};

function fingerprint(value: unknown) {
  const canonical = JSON.stringify(value, (_, v) => {
    if (!v || typeof v !== "object" || Array.isArray(v)) return v;
    return Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]]));
  });
  return createHash("sha256").update(canonical).digest("hex");
}

// The public feed projects a default client and omits hidden packages. Inspect
// the stored family instead. Only return a diagnostic fingerprint and labels to
// the admin grid. A fingerprint by itself never establishes a finding.
export function inspectPartyClients({ game, editions, adapter, party, routes }: ClientInput) {
  const slug = game.slug;
  if (!party.launchable || !party.multiplayer || !adapter.registered ||
      !["together","couch","network"].includes(party.state) ||
      !routes.size || scoringPath(slug).kind !== "none") return;
  const connection = getMultiplayerAdapter(slug);
  if (connection.gameSlug !== slug || connection.adapterType !== adapter.adapterType ||
      !["official","direct-ip","virtual-lan"].includes(connection.adapterType)) return;
  // A service tag on a community shard is different from an available host.
  // The dedicated catalog must independently classify that client as join-only.
  const external = isNonDedicatedCatalogGame(slug);
  if ([...routes].some(r => r !== "Online" && r !== "Direct IP / LAN" && !(r === "Dedicated" && external))) return;
  const browser = game.launchMethods?.includes("browser") && !game.launchMethods.includes("install");
  const recipe = game.launcherInstall;
  const base = browser ? game.browserPlayable && game.website && {kind:"browser",url:game.website}
    : recipe?.enabled && recipe.kind && recipe.url && {
      ...recipe, fixes:catalogLaunchFixes(slug, recipe),
      // Background checks update these even if the installed release hasn't changed.
      // Keep detectedVersion and all install, launch and platform options.
      lastVersionCheckAt:undefined, versionCheckNote:undefined, versionCheckStatus:undefined,
    };
  if (!base || !game.platforms?.length) return;
  if (editions.some(e => !e.slug || e.gameSlug !== slug || e.status !== "active" || !e.verified ||
      e.verificationLevel === "deprecated" || !e.installMethod || !e.installConfig ||
      !["public","hidden","unlisted"].includes(e.visibility))) return;
  const clients = [...editions].sort((a,b)=>a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0)
    .map(e => ({
      slug:e.slug, type:e.type, visibility:e.visibility, default:!!e.isDefault, standalone:!!e.isStandalone,
      server:e.serverName, method:e.installMethod, config:e.installConfig, version:e.version,
      detected:e.detectedVersion, platforms:[...(e.platforms?.length ? e.platforms : game.platforms)].sort(),
      tags:e.tags, features:e.features,
    }));
  if (new Set(clients.map(c=>c.slug)).size !== clients.length) return;
  const paths = [undefined, "official", ...clients.map(c=>c.slug)].map(id => {
    const modes = hostModesFor(slug, id);
    return {id, modes, steps:getOfficialPartySteps(slug,null,id),
      public:modes.includes("public") ? getOfficialPartySteps(slug,"public",id) : [],
      lan:modes.includes("self") ? lanPartySteps(slug,id,connection.virtualLan?.inGameSteps ?? []) : []};
  });
  const modes = [...new Set([...party.modes, ...paths.flatMap(p=>p.modes)])].sort();
  if (modes.some(m=>m !== "self" && m !== "couch" && !(m === "public" && external))) return;
  const signature = fingerprint({
    slug, base, clients, connection, adapter, paths, modes, external, routes:[...routes].sort(),
    state:party.state, platforms:[...game.platforms].sort(), launchMethods:game.launchMethods,
  });
  return { signature, distribution:base.kind, adapter:connection.adapterType, modes,
    clients:clients.map(c=>[c.slug,c.method,c.visibility,c.default?"default":""].filter(Boolean).join(" / ")) };
}

export type ClientInspection = NonNullable<ReturnType<typeof inspectPartyClients>>;

/** These are negative findings for particular client routes. Never apply one
 * to a server, an automatic reader or a result with an independent status. */
export function matchedClientReview(
  slug: string, inspection: ClientInspection | undefined, routes: Set<string>, check: IntegrationEntry,
) {
  if (!inspection || !Object.hasOwn(reviews, slug) || check.status !== "todo" ||
      check.source !== "Campaign setup" || scoringPath(slug).kind !== "none") return;
  const {signature, ...review} = reviews[slug as keyof typeof reviews];
  if (signature !== inspection.signature) return;
  return { ...review, slug, routes: [...routes].join(", ") };
}
