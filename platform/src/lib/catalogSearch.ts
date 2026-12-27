import { rankGames } from "../../public/library-owned/gameSearch.mjs";
import type { Developer, Game } from "./data/types";

// Deliberate allowlist for the public index. Never serialize full game objects,
// install recipes, account state, or unpublished developer profiles.
export function catalogDocuments(games: Game[], developers: Developer[]) {
  const studios = new Map(developers.map(d => [d.slug, d.name]));
  return games.map(g => {
    const features = (g.features ?? []).flatMap(feature => [feature, feature.replace(/[- ]/g, "")]);
    const terms = [
      g.slug, g.developerSlug, studios.get(g.developerSlug), g.engine, g.releaseYear || "",
      ...(g.genres ?? []), ...(g.tags ?? []), ...features, ...(g.platforms ?? []),
      ...(g.bestFor ?? []), g.browserPlayable && "browser web",
      g.steamDeck && "steam deck", g.hasControllerSupport && "controller gamepad",
      g.hasFlightstickSupport && "flightstick joystick", g.tagline,
    ].filter(Boolean);
    return {
      slug: g.slug, title: g.title, genre: g.genres?.[0] || "",
      aliases: g.aliases, searchTerms: [...new Set(terms)].join(" "),
      description: g.description,
    };
  });
}

export type CatalogDocument = ReturnType<typeof catalogDocuments>[number];

export function rankCatalog(games: Game[], developers: Developer[], query: string) {
  const rows = catalogDocuments(games, developers).map((row, i) => ({ ...row, game: games[i] }));
  return rankGames(rows, query).map(row => row.game);
}
