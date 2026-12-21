import { dedicatedIntegration, HOSTABLE_SLUG_ALIASES } from "@/lib/gameHost/catalog";
import { isNonDedicatedCatalogGame } from "@/lib/gameHost/nonDedicatedCatalog";
import { normalizeStatus } from "@/lib/catalogStatus";
import { catalogIntegrations } from "@/lib/integrations/overlay";
import { OPENRA_HOSTED_EDITIONS } from "@/lib/dedicatedHosting/tier";
import type { CatalogGameRef, EditionRef, StoredProfileRef } from "@/lib/dedicatedHosting/hostableProfiles";

type EditionRow = EditionRef & { status?: string; visibility?: string; suppressesSeed?: boolean };
export type RotationEntry = { key: string; gameSlug: string; title: string; editionSlug: string | null; name: string; recipeSlug: string; ready: boolean };

export function rotationCatalog(games: CatalogGameRef[], rows: EditionRow[], fallback: EditionRow[],
  profiles: StoredProfileRef[], ready: ReadonlySet<string>, includeUnpublished = false) {
  const entries = new Map<string, RotationEntry>();
  // Hidden, archived and suppressed database rows must also override seed rows.
  const editions = new Map([...fallback, ...rows].map(e => [e.gameSlug + ":" + e.slug, e]));
  const stored = new Set(profiles.map(p => p.key));
  for (const game of games) {
    const slug = game.slug;
    if ((!includeUnpublished && normalizeStatus(game) !== "published") || HOSTABLE_SLUG_ALIASES[slug] || isNonDedicatedCatalogGame(slug, game.title)) continue;
    const cfg = catalogIntegrations(slug);
    const status = cfg?.status?.dedicatedServer?.status;
    if (status === "failed" || status === "running" || status === "blocked") continue;
    const base = dedicatedIntegration(slug);
    function add(editionSlug: string | null, name: string, recipeSlug: string) {
      const key = slug + ":" + (editionSlug || "base");
      entries.set(key, { key, gameSlug: slug, title: game.title, editionSlug, name, recipeSlug, ready: ready.has(recipeSlug) });
    }
    if (base && slug !== "re-volt-rvgl" && slug !== "minecraft") add(null, "Base game", base.slug);
    for (const ed of editions.values()) {
      if (ed.gameSlug !== slug || ed.suppressesSeed || ed.status !== "active" || ed.visibility !== "public" ||
          !ed.slug || ed.slug === "official" || ed.slug === "base") continue;
      const id = ed.slug;
      const recipe = slug === "minecraft" && (id === "java" || id === "bedrock")
        ? "minecraft-" + id : dedicatedIntegration(slug, id)?.slug;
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
