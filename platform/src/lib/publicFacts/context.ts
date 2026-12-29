import { createHash } from "node:crypto";
import type { Game } from "@/lib/data/types";
import type { CatalogModPublic } from "@/lib/mods";
import type { Edition } from "@/lib/editionTypes";
import { modSourceUnavailable } from "@/lib/modSourceReview";
import { editionForMod, publicEditions } from "./index";
import type { PublicEvidence } from "./evidence";

export type Subject = { game: Game; edition?: Edition; mod?: CatalogModPublic; editions?: Edition[]; related?: CatalogModPublic[] };
export function referenced(item: PublicEvidence) {
  return [...(item.requires ?? []), ...(item.conflicts ?? [])];
}

// Deliberately excludes check timestamps, diagnostics and personal reviewer fields.
export function contextKey(item: PublicEvidence, { game, edition, mod, editions = [], related = [] }: Subject) {
  const install = game.launcherInstall;
  const choice = editions.find(e => e.slug === item.recommendedEdition);
  const base = mod?.editionSlug ? editionForMod(mod, game, editions) : undefined;
  const editionInfo = (e?: Edition) => e && [e.slug, e.version, e.detectedVersion, e.installMethod, e.installConfig,
    e.isStandalone, e.platforms, e.requirements, e.hardwareRequirements, e.license, e.features];
  const modInfo = (m?: CatalogModPublic) => m && [m.slug, m.editionSlug, m.detectedVersion, m.platforms, m.compatibility,
    m.downloadKind, m.directUrl, m.githubRepo, m.archiveSha256, m.launchConfig, m.hardwareRequirements];
  const context = [game.slug, game.access, game.license, game.platforms, game.hardwareRequirements,
    install?.enabled, install?.kind, install?.repo, install?.url, install?.urlMac, install?.urlLinux, install?.assetPattern,
    install?.fileName, install?.fileNameMac, install?.fileNameLinux, install?.versionLabel, install?.detectedVersion, install?.fixes,
    item.scope.topic === "controls" && game.controls, item.scope.topic === "requirements" && game.systemRequirements,
    editionInfo(edition), editionInfo(choice), editionInfo(base), modInfo(mod),
    referenced(item).map(slug => modInfo(related.find(m => m.slug === slug)))];
  return createHash("sha256").update(JSON.stringify(context)).digest("hex");
}

export function reasonForReview(item: PublicEvidence, subject: Subject, context?: string) {
  const { scope } = item;
  const { game, edition, mod, editions = [], related = [] } = subject;
  if (scope.game !== game.slug || (game.status && game.status !== "published")) return "Parent no longer public";
  if (scope.entity !== (mod ? "mod" : edition ? "edition" : "game") ||
      scope.target !== (mod?.slug ?? edition?.slug ?? game.slug)) return "Target missing or renamed";
  const unavailable = (m: CatalogModPublic) => m.baseGameSlug !== game.slug || modSourceUnavailable(m) ||
    m.canonicalModSlug || (m.status && m.status !== "published");
  if (mod && unavailable(mod)) return "Mod unavailable or held";
  if (edition && (edition.virtual || !publicEditions(game, [edition]).length)) return "Edition unavailable";
  const base = mod?.editionSlug ? editionForMod(mod, game, editions) : undefined;
  if (mod?.editionSlug && !base) return "Required edition unavailable";
  const platforms = mod?.platforms?.length ? mod.platforms : edition?.platforms?.length ? edition.platforms : game.platforms;
  const incompatible = (list?: string[]) => scope.platform !== "All" && list?.length && !list.includes(scope.platform);
  if (incompatible(platforms) || incompatible(base?.platforms)) return "Platform changed";
  const gameVersion = game.launcherInstall?.detectedVersion || game.launcherInstall?.versionLabel;
  const version = mod ? mod.detectedVersion : edition ? (item.playSession && edition.detectedVersion || edition.version) : gameVersion;
  if (item.version && version !== item.version && (scope.topic !== "release" || item.archive)) return "Build changed";
  if (item.archive) {
    if (edition?.detectedVersion && edition.detectedVersion.replace(/^v/i,"") !== item.version.replace(/^v/i,""))
      return "Detected release differs from the archive";
    const recipe = edition ? edition.installConfig?.playbound_installer : game.launcherInstall;
    const file = scope.platform === "Windows" ? recipe?.fileName : scope.platform === "macOS" ? recipe?.fileNameMac :
      scope.platform === "Linux" ? recipe?.fileNameLinux : undefined;
    if (mod ? mod.archiveSha256?.toLowerCase() !== item.archive.sha256 : file !== item.archive.name ||
        (recipe?.versionLabel && recipe.versionLabel.replace(/^v/i,"") !== item.version.replace(/^v/i,""))) return "Archive no longer matches the build";
  }
  if (scope.entity === "mod" && ["dependencies","conflicts"].includes(scope.topic) && (!item.baseVersion || !item.version))
    return "Both builds must be recorded";
  if (item.baseVersion && item.baseVersion !== (base ? base.version : gameVersion)) return "Base build changed";
  if (game.launcherInstall?.versionCheckStatus === "broken" || [base, edition, mod].some(e => e?.versionCheckStatus === "broken"))
    return "Source check failed";
  if (item.recommendedEdition) {
    const choice = publicEditions(game, editions).find(e => e.slug === item.recommendedEdition);
    if (!choice || choice.versionCheckStatus === "broken" || incompatible(choice.platforms) ||
        (scope.platform === "All" && choice.platforms?.length && game.platforms?.some(os => !choice.platforms?.includes(os)))) return "Recommended edition unavailable";
  }
  for (const slug of referenced(item)) {
    const m = related.find(m => m.slug === slug);
    if (!m || unavailable(m) || m.versionCheckStatus === "broken" || incompatible(m.platforms) ||
        (m.editionSlug && m.editionSlug !== mod?.editionSlug)) return "Related mod unavailable or incompatible";
  }
  if (context && context !== contextKey(item, subject)) return "Release, recipe, requirements or dependency changed";
}

export function incompatibleRules(item: PublicEvidence, family: PublicEvidence[]) {
  if (!referenced(item).length) return false;
  const rules = family.filter(r => r.scope.entity === "mod" && r.scope.game === item.scope.game &&
    (r.scope.platform === "All" || item.scope.platform === "All" || r.scope.platform === item.scope.platform));
  const stack = new Set<string>();
  const required = new Set<string>();
  function visit(slug: string): boolean {
    if (stack.has(slug)) return true;
    if (required.has(slug)) return false;
    stack.add(slug);
    required.add(slug);
    const cycle = rules.some(r => r.scope.target === slug && r.requires?.some(visit));
    stack.delete(slug);
    return cycle;
  }
  return visit(item.scope.target) || rules.some(r => required.has(r.scope.target) && r.conflicts?.some(s => required.has(s)));
}
