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

/** A named retail build may also be the original game. */
export function baseInstallSlug(gameSlug: string): string {
  return gameSlug === "daggerfall" ? "classic-dos" : "official";
}

export function requiresInstalledBase(game: { slug: string }, edition: { slug: string; virtual?: boolean }): boolean {
  return !edition.virtual && !["official", "default", baseInstallSlug(game.slug)].includes(edition.slug);
}
