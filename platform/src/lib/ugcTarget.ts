/**
 * Match UGC that belongs to a game (or edition), not a catalog mod or gear.
 * Documents with modSlug / gearSlug unset or null are game/edition-scoped.
 * Include legacy synthetic Official content only after resolving that game's
 * edition identity. A stored edition named Official is a separate target.
 */
export function gameScopedUgcFilter(includeGeneratedOfficial = false): {
  modSlug: null;
  editionSlug: null | { $in: (string | null)[] };
  gearSlug: null;
} {
  return { modSlug: null, editionSlug: includeGeneratedOfficial ? { $in: [null, "official"] } : null, gearSlug: null };
}

/** UGC posted from an edition page (still not a catalog mod or gear). */
export function editionScopedUgcFilter(editionSlug: string): {
  modSlug: null;
  editionSlug: string;
  gearSlug: null;
} {
  return { modSlug: null, editionSlug, gearSlug: null };
}

/** UGC posted from a gear product page. */
export function gearScopedUgcFilter(gearSlug: string): {
  gearSlug: string;
  modSlug: null;
  editionSlug: null;
} {
  return { gearSlug, modSlug: null, editionSlug: null };
}
