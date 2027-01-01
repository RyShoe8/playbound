import type { Edition } from "./editionTypes";

export function isBaseRelease(e: Edition) {
  if (e.installMethod === "steam" && e.installConfig?.steam?.baseAppId) return false;
  return e.virtual || e.type === "official" || ["official", "base", "__base__"].includes(e.slug);
}

// The license is still required for access. Only the local installation is optional.
export function hasIndependentInstaller(e: Edition) {
  const recipe = e.installConfig?.playbound_installer;
  const publisher = e.installConfig?.external_installer;
  const media = recipe?.fixes?.javaClasspath;
  if (e.installMethod === "external_installer" && publisher?.url?.startsWith("https://") &&
      !publisher.requiredGameSlug && !recipe?.kind && !recipe?.requiresBaseDir &&
      media?.originalMedia === true && media.targets?.length) return true;
  return e.installMethod === "playbound_installer" && recipe?.kind === "direct-installer" &&
    recipe.verifiesOwnership === true && !recipe.requiresBaseDir;
}

/** The external launcher checks this game's files. Never prompt to buy the listing parent. */
export function externalPrerequisite(e: {
  installMethod?: string;
  installConfig?: { external_installer?: { requiredGameSlug?: string } };
}) {
  return e.installMethod === "external_installer"
    ? e.installConfig?.external_installer?.requiredGameSlug || undefined
    : undefined;
}

export function editionNeedsBase(e: Edition) {
  const recipe = e.installConfig?.playbound_installer;
  if (e.virtual || e.slug === "official") return false;
  if (recipe?.requiresBaseDir || recipe?.kind?.startsWith("locate-then-")) return true;
  if (hasIndependentInstaller(e) || externalPrerequisite(e)) return false;
  return !isBaseRelease(e) && e.installMethod !== "browser" && !e.isStandalone;
}

/**
 * Where a standalone edition's own installer puts it, so the launcher's library
 * scan can recognize a copy it did not install. An edition built on the base
 * game is left out: its files cannot be told apart from the base install.
 */
export function editionDetection(e: Edition) {
  const recipe = e.installConfig?.playbound_installer;
  if ((!e.isStandalone && !hasIndependentInstaller(e)) || !/^(?:direct|github)-installer$/.test(recipe?.kind ?? "")) return {};
  const knownExePaths = recipe?.knownExePaths ?? [], registryTitles = recipe?.registryTitles ?? [];
  if (!knownExePaths.length) return {};
  return { detect: { knownExePaths, registryTitles, ...(recipe?.exeHint ? { exeHint: recipe.exeHint } : {}) } };
}

export function baseReleaseSlugs(editions: Edition[]) {
  return [...new Set(["official", "base", "default", "__base__",
    ...editions.filter(e => isBaseRelease(e) && !editionNeedsBase(e)).map(e => e.slug)])];
}

// Only call with an installed library row. A different named edition alone
// does not establish that the original is installed.
export function baseInstalledFrom(
  entry: { editionSlug?: string | null; installedEditions?: string[] | null } | null,
  baseSlugs: string[],
) {
  if (!entry) return false;
  const named = [entry.editionSlug, ...(entry.installedEditions ?? [])].filter(Boolean);
  return named.length === 0 || named.some(key => key && baseSlugs.includes(key));
}

/**
 * Whether one edition, not just its game, is installed according to a
 * library row.
 *
 * The edition page used to accept any installed row whose `editionSlug` was
 * empty, so installing the game once put Play on every edition's page,
 * including editions that were never installed. Now an edition counts only
 * when the row names it. A row with no edition information at all (older
 * launchers) can only stand for the game's default edition.
 */
export function editionInstalledFrom(
  entry: { editionSlug?: string | null; installedEditions?: string[] | null } | null | undefined,
  edition: { slug: string; isDefault?: boolean; virtual?: boolean }
): boolean {
  if (!entry) return false;
  const isDefault = Boolean(edition.isDefault || edition.virtual);
  const named = [
    ...(Array.isArray(entry.installedEditions) ? entry.installedEditions : []),
    ...(entry.editionSlug ? [entry.editionSlug] : []),
  ].map(String);
  if (named.length === 0) return isDefault;
  if (named.includes(edition.slug)) return true;
  // Older launcher records used "default" for the game's own build.
  return isDefault && named.includes("default");
}
