import { createHash } from "node:crypto";
import type { Edition } from "../editionTypes";
import type { Game } from "../data/types";
import type { AdapterInfo } from "../integrations/status";
import type { IntegrationEntry } from "../integrations/types";
import type { PartyCheck } from "../multiplayer/partyCoverage";
import { catalogLaunchFixes, launcherVersionLabel } from "../launcherInstall";
import { getMultiplayerAdapter, getOfficialPartySteps, lanPartySteps } from "../multiplayer/adapters";
import { hostModesFor } from "../multiplayer/hostModes";
import { scoringPath } from "./campaignScoring";
import reviews from "./campaignPartyEvidence.json";

type Scope = {
  adapter: string;
  routes: string;
  party: string;
  platforms: string[];
  editions: string[];
  release: string;
  packageDigest: string;
  handoffDigest: string;
};

type Review = Scope & {
  data: string;
  finding: string;
  reviewed: string;
  reference: string;
};

type Input = {
  game: Game;
  editions: Edition[];
  adapter: AdapterInfo;
  party: PartyCheck;
  routes: Set<string>;
};

function canonical(value: unknown): string {
  return JSON.stringify(value, (_, v) => {
    if (!v || typeof v !== "object" || Array.isArray(v)) return v;
    return Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]]));
  });
}

// A fingerprint binds a manual finding to the inspected packages. It is never
// evidence of a match. Keep the raw installers and the party instructions out
// of the manifest, which ships with the admin report.
function digest(value: unknown) {
  return createHash("sha256").update(canonical(value)).digest("hex");
}

export function partyEvidenceScope({ game, editions, adapter, party, routes }: Input): Scope | undefined {
  if (!adapter.registered || !party.multiplayer || !party.launchable ||
      !["network", "together", "couch"].includes(party.state) ||
      !routes.size || [...routes].some(r => r !== "Online" && r !== "Direct IP / LAN") ||
      party.modes.some(mode => mode !== "self" && mode !== "couch")) return;
  const slug = game.slug;
  const connection = getMultiplayerAdapter(slug);
  if (connection.gameSlug !== slug || adapter.adapterType !== connection.adapterType ||
      !["official", "virtual-lan", "direct-ip"].includes(connection.adapterType) ||
      canonical(adapter.partySteps ?? []) !== canonical(connection.client?.inGameSteps ?? []) ||
      !!adapter.optionalLan !== (connection.adapterType === "official" && !!connection.virtualLan?.inGameSteps?.length)) return;

  const browser = game.launchMethods?.includes("browser") && !game.launchMethods.includes("install");
  const recipe = game.launcherInstall;
  const entry = browser ? game.browserPlayable && game.website && { kind:"browser", url:game.website }
    : recipe?.enabled && recipe.kind && {
      kind:recipe.kind, url:recipe.url, urlMac:recipe.urlMac, urlMacX64:recipe.urlMacX64,
      urlLinux:recipe.urlLinux, urlLinuxArm64:recipe.urlLinuxArm64, urlWinArm64:recipe.urlWinArm64,
      version:launcherVersionLabel(recipe), repo:recipe.repo, steamAppId:recipe.steamAppId,
      assetPattern:recipe.assetPattern, assetPatternMac:recipe.assetPatternMac, assetPatternLinux:recipe.assetPatternLinux,
      archiveInstallerName:recipe.archiveInstallerName, launchArgs:recipe.launchArgs, connectArgs:recipe.connectArgs,
      knownExePaths:recipe.knownExePaths, steamPrerequisites:recipe.steamPrerequisites, overlayDest:recipe.overlayDest,
      requiresBaseDir:recipe.requiresBaseDir, baseExeHint:recipe.baseExeHint,
      exeHint:recipe.exeHint, fileName:recipe.fileName, fileNameMac:recipe.fileNameMac,
      fileNameLinux:recipe.fileNameLinux, checksumMd5:recipe.checksumMd5,
      overlayUrl:recipe.overlayUrl, addons:recipe.addons, fixes:catalogLaunchFixes(slug, recipe),
    };
  if (!entry || !entry.url || !game.platforms?.length) return;
  if (editions.some(ed => ed.gameSlug !== slug || !ed.slug || ed.slug === "official" ||
      ed.visibility !== "public" || ed.status !== "active" || !ed.verified ||
      ed.verificationLevel === "deprecated" || !ed.installConfig)) return;
  const clients = [...editions].sort((a,b) => a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0).map(ed => ({
    slug:ed.slug, version:ed.version || "", type:ed.type, standalone:!!ed.isStandalone, isDefault:!!ed.isDefault,
    method:ed.installMethod, config:ed.installConfig,
    platforms:[...(ed.platforms?.length ? ed.platforms : game.platforms)].sort(),
  }));
  const names = clients.map(ed => ed.slug);
  if (new Set(names).size !== names.length) return;
  const handoffs = ["official", ...names].map(id => {
    const modes = hostModesFor(slug, id);
    return {
      id, modes, steps:getOfficialPartySteps(slug, null, id),
      lan:modes.includes("self") ? lanPartySteps(slug, id, connection.virtualLan?.inGameSteps ?? []) : [],
    };
  });
  if (handoffs.some(h => h.modes.some(m => m !== "self" && m !== "couch"))) return;
  // Empty optional properties are omitted by the public launcher feed.
  const base = Object.fromEntries(Object.entries(entry).filter(([,v]) => Array.isArray(v) ? v.length : !!v));
  const { adapterType, protocol, client, virtualLan, host, selfHost } = connection;
  return {
    adapter:adapterType, routes:[...routes].sort().join(", "), party:party.state,
    platforms:[...game.platforms].sort(), editions:names, release:entry.kind + " " + entry.url,
    packageDigest:digest({base,clients}),
    handoffDigest:digest({slug,protocol,client,virtualLan,host,selfHost,handoffs,modes:[...party.modes].sort()}),
  };
}

/** Only for a reviewed non-scoring handoff. The broader technical assessment
 * stays open independently. Never convert an outstanding host or reader check. */
export function reviewedPartyEvidence(input: Input, check: IntegrationEntry) {
  const slug = input.game.slug;
  if (!Object.hasOwn(reviews, slug) || check.status !== "todo" || check.source !== "Campaign setup" ||
      scoringPath(slug).kind !== "none") return;
  const { data, finding, reference, reviewed, ...scope } = (reviews as Record<string, Review>)[slug];
  const actual = partyEvidenceScope(input);
  if (!actual || canonical(scope) !== canonical(actual)) return;
  return { slug, data, finding, reference, reviewed, routes:[...input.routes].join(", ") };
}

export type PartyEvidence = NonNullable<ReturnType<typeof reviewedPartyEvidence>> & { counterexample?: string };
