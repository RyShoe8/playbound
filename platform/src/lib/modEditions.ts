import { canonicalCatalogGameSlug } from "./catalogGameAliases";

type Mod = { baseGameSlug: string; slug: string; title: string };
export type PublicEditionIndex = ReadonlyMap<string, readonly [slug: string, name: string][]>;

// Reviewed historical IDs. A match is only valid while its edition is public
// on this game. null protects a different project with a colliding slug.
const overrides = new Map<string, string | null>([
  ["deus-ex-goty-edition/deus-ex-hx", "hx-coop"],
  ["freedoom/freedoom-dsda", "dsda-doom"],
  ["heroes-of-might-and-magic-3-complete/homm3-hd-mod", "hd-mod"],
  ["heroes-of-might-and-magic-3-complete/heroes-3-horn-of-the-abyss", "hota"],
  ["heroes-of-might-and-magic-3-complete/heroes-3-in-the-wake-of-gods", "wog"],
  ["holocure/holocure-multiplayer", "multiplayer-mod"],
  ["luanti/luanti-mineclone", "voxelibre"],
  ["openra/openra-ra2", null],
  ["openra/openra-romanovs-vengeance", "ra2"],
  ["stronghold-crusader-hd/stronghold-crusader-stronghold-europe", "stronghold-europe"],
]);

const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** editionSlug on a mod describes compatibility, never project identity. */
export function matchingEdition(mod: Mod, index: PublicEditionIndex): string | undefined {
  const game = canonicalCatalogGameSlug(mod.baseGameSlug);
  const editions = index.get(game);
  if (!editions?.length) return;
  const override = overrides.get(`${game}/${mod.slug}`);
  if (override !== undefined) return editions.find(([slug]) => slug === override)?.[0];

  const byId = editions.find(([slug]) =>
    mod.slug === slug || mod.slug === `${game}-${slug}` || mod.slug === `${mod.baseGameSlug}-${slug}`
  );
  if (byId) return byId[0];
  const title = normalize(mod.title);
  if (!title) return;
  const byTitle = editions.filter(([, name]) => normalize(name) === title);
  if (byTitle.length === 1) return byTitle[0][0];
}
