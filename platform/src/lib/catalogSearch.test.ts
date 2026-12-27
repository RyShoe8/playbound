import { expect, it } from "vitest";
import { createGameSearch, rankGames } from "../../public/library-owned/gameSearch.mjs";
import { catalogDocuments, rankCatalog } from "./catalogSearch";
import type { Game, Developer } from "./data/types";

const studio = { slug: "studio-7", name: "Polar Bear Interactive" } as Developer;
const game = {
  title: "Arctic Dawn II", slug: "arctic-dawn-2", aliases: ["Frostfall"],
  developerSlug: studio.slug, releaseYear: 2008, engine: "Glacier",
  genres: ["RPG"], tags: ["Fantasy"], platforms: ["Linux"], features: ["Co-op"],
  tagline: "Explore the tundra", description: "Sail among frozen islands.",
  bestFor: ["Short sessions"], steamDeck: true,
} as Game;
const next = { ...game, slug: "arctic-dawn-3", title: "Arctic Dawn III", aliases: [], platforms: ["Windows"] };
const games = [next, game];
const find = createGameSearch(catalogDocuments(games, [studio]));

it("keeps live suggestions and full results in the same relevance order", () => {
  for (const q of ["arct", "Arctic Dawn 2", "Arctic Dawn II", "AD2", "Frostfall", "arcitc dawn",
    "linux r", "linux rp", "linux co-op RPG", "Linux coop", "polar bear linux", "glacier 2008 linux", "short sessions linux",
    "steam deck linux", "linux islands", "frozen islands", "fantasy linux", "tundra linux"]) {
    const slugs = find(q).map(row => row.slug);
    expect(slugs, q).toContain(game.slug);
    expect(rankCatalog(games, [studio], q).map(g => g.slug), q).toEqual(slugs);
    if (/linux|2| II$|Frostfall/i.test(q)) expect(slugs, q).toEqual([game.slug]);
  }
  expect(find("Arctic Dawn 4")).toEqual([]);
  expect(find("!!!")).toEqual([]);
  expect(find("fantasy ocean")).toEqual([]);
  expect(rankGames(games, "Fantasy", { titlesOnly: true })).toEqual([]);
});

it("places exact titles above aliases, tags and description matches", () => {
  const rows = [
    { title: "Alpine", description: "Travel to Frostfall." },
    { title: "Blizzard", tags: ["Frostfall"] },
    game, { title: "Frostfall" },
  ];
  expect(createGameSearch(rows)("frostfall").map(g => g.title))
    .toEqual(["Frostfall", game.title, "Blizzard", "Alpine"]);
});
