import { dedicatedIntegration, HOSTABLE_SLUG_ALIASES } from "@/lib/gameHost/catalog";
import { isNonDedicatedCatalogGame } from "@/lib/gameHost/nonDedicatedCatalog";
import { groupByGame } from "@/lib/groupByGame";
import { mergeServerEditions, publicServerEdition } from "@/lib/gameHost/serverEditions";
import { normalizeStatus } from "@/lib/catalogStatus";
import { catalogIntegrations } from "@/lib/integrations/overlay";
import { isPendingDedicatedGame, pendingEditions, isPendingEditionOnlyGame } from "@/lib/dedicatedHosting/pendingGames";
import { OPENRA_HOSTED_EDITIONS } from "@/lib/dedicatedHosting/tier";
import type { CatalogGameRef, EditionRef, StoredProfileRef } from "@/lib/dedicatedHosting/hostableProfiles";

type EditionRow = EditionRef & { status?: string; visibility?: string; suppressesSeed?: boolean };
export type RotationEntry = { gameMaxPlayers: number | null; key: string; gameSlug: string; title: string; editionSlug: string | null; name: string; recipeSlug: string; ready: boolean };

export function rotationCatalog(games: CatalogGameRef[], rows: EditionRow[], fallback: EditionRow[],
  profiles: StoredProfileRef[], ready: ReadonlySet<string>, includeUnpublished = false) {
  return rotationFromIndex(games, mergeServerEditions(rows, fallback), profiles, ready, includeUnpublished);
}

export function rotationFromIndex(
  games: CatalogGameRef[],
  editions: ReadonlyMap<string, EditionRow>,
  profiles: StoredProfileRef[],
  ready: ReadonlySet<string>,
  includeUnpublished = false,
) {
  const entries = new Map<string, RotationEntry>();
  const editionsByGame = groupByGame(editions.values());
  const stored = new Set(profiles.map(p => p.key));
  for (const game of games) {
    const slug = game.slug;
    if ((!includeUnpublished && normalizeStatus(game) !== "published") || HOSTABLE_SLUG_ALIASES[slug] || isNonDedicatedCatalogGame(slug, game.title)) continue;
    if (isPendingDedicatedGame(slug) || isPendingEditionOnlyGame(slug)) continue;
    const cfg = catalogIntegrations(slug);
    const status = cfg?.status?.dedicatedServer?.status;
    if (status === "failed" || status === "running" || status === "blocked") continue;
    const base = dedicatedIntegration(slug);
    function add(editionSlug: string | null, name: string, recipeSlug: string) {
      const key = slug + ":" + (editionSlug || "base");
      entries.set(key, { key, gameSlug: slug, title: game.title, gameMaxPlayers: game.maxPlayers ?? null, editionSlug, name, recipeSlug, ready: ready.has(recipeSlug) });
    }
    if (base && slug !== "re-volt-rvgl") add(null, "Base game", base.slug);
    for (const ed of editionsByGame.get(slug) ?? []) {
      if (!publicServerEdition(ed) || !ed.slug || ed.slug === "official" || ed.slug === "base") continue;
      const id = ed.slug;
      if (pendingEditions.has(slug + ":" + id)) continue;
      const recipe = dedicatedIntegration(slug, id)?.slug;
      if (!recipe || (slug === "re-volt-rvgl" && id !== "rvgl-online")) continue;
      const specific = recipe !== base?.slug || (slug === "openra" && OPENRA_HOSTED_EDITIONS.has(id)) ||
        (slug === "re-volt-rvgl" && id === "rvgl-online") ||
        (slug === "soldier-of-fortune-platinum-edition" && id === "openmerc");
      if (ed.isDefault && !specific) continue;
      if (specific || ed.features?.includes("Dedicated Servers") || stored.has(slug + ":" + id)) {
        add(id, ed.name || id, recipe);
      }
    }
  }
  return entries;
}
