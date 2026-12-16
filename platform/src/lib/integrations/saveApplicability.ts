// Reviewed in docs/cloud-save-rollout-inventory.json. Only explicit outcomes
// qualify. Missing rules and unresolved research still require review.
const accountProgress = new Set([
  "aneurism-iv",
  "albion-online",
  "apex-legends",
  "brawlhalla",
  "city-of-heroes-homecoming",
  "counter-strike-source",
  "dc-universe-online",
  "dota-2",
  "dragons-dogma-online",
  "eve-online",
  "enlisted",
  "final-fantasy-xi",
  "fishing-planet",
  "genshin-impact",
  "goose-goose-duck",
  "guild-wars-2",
  "hawken-hawkening",
  "hearthstone",
  "hypersomnia",
  "league-of-legends",
  "marvel-snap",
  "metal-slug-awakening",
  "omega-strikers",
  "once-human",
  "palia",
  "path-of-exile",
  "pinball-fx",
  "planetside-2",
  "pokemon-dawn-of-darkness",
  "pokemon-blaze-online",
  "project-celeste",
  "quake-champions",
  "ryzom",
  "star-trek-online",
  "star-wars-the-old-republic",
  "strikers-club",
  "the-finals",
  "lord-of-the-rings-online",
  "the-spike-cross",
  "rainbow-six-siege",
  "warframe-mobile",
  "where-winds-meet"
]);
const sessionOnly = new Set([
  "8bit-killer",
  "red-eclipse",
  "regular-human-basketball",
  "renegade-x",
  "sport-animals"
]);

export function saveExclusion(slug: string): string | null {
  if (accountProgress.has(slug)) return "Progress belongs to the account or server. No client world to sync.";
  if (sessionOnly.has(slug)) return "No persistent player progress to back up.";
  return null;
}
