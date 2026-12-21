import type { EditionSeed } from "@/lib/data/editions";
import { currentEditionSlug } from "@/lib/editionRedirects";

export type StoredEditionRef = {
  gameSlug: string;
  slug: string;
  isDefault?: boolean;
  suppressesSeed?: boolean;
};

export type MaterializePlan = {
  create: { key: string; label: string; seed: EditionSeed; isDefault: boolean }[];
  skipped: string[];
};

/**
 * Decide which seed editions still need a database row.
 *
 * Matches the way the site merges the two (mergeStoredAndSeedEditions): a row
 * saved under an edition's old slug already is that edition, and a deletion
 * marker keeps its seed deleted. Neither may gain a second row.
 */
export function planSeedMaterialization(
  seeds: readonly EditionSeed[],
  stored: readonly StoredEditionRef[],
  gameSlugs: ReadonlySet<string>
): MaterializePlan {
  const occupied = new Set(
    stored.map((e) => `${e.gameSlug}:${currentEditionSlug(e.gameSlug, e.slug)}`)
  );
  // A game keeps the default it has: clearing it would edit a curated row, so
  // the new row yields. Deletion markers are not editions and hold no default.
  const gamesWithDefault = new Set(
    stored.filter((e) => e.isDefault && !e.suppressesSeed).map((e) => e.gameSlug)
  );

  const plan: MaterializePlan = { create: [], skipped: [] };
  for (const seed of seeds) {
    const key = `${seed.gameSlug}:${seed.slug}`;
    if (occupied.has(`${seed.gameSlug}:${currentEditionSlug(seed.gameSlug, seed.slug)}`)) {
      plan.skipped.push(`${key} (already stored)`);
      continue;
    }
    if (!gameSlugs.has(seed.gameSlug)) {
      // No parent game in the catalog — writing this would orphan the row.
      plan.skipped.push(`${key} (no such game)`);
      continue;
    }
    const yieldsDefault = Boolean(seed.isDefault) && gamesWithDefault.has(seed.gameSlug);
    const isDefault = Boolean(seed.isDefault) && !yieldsDefault;
    if (isDefault) gamesWithDefault.add(seed.gameSlug);
    plan.create.push({
      key,
      label: yieldsDefault ? `${key} (not default — game already has one)` : key,
      seed,
      isDefault,
    });
  }
  return plan;
}
