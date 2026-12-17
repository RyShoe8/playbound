import { expect, it } from "vitest";
import { relatedGames } from "./relatedGames";

it("links every game in a crowded genre within the first six cards", () => {
  const games = Array.from({ length: 40 }, (_, i) => ({ slug: "g" + i, genres: ["FPS"], tags: [] }));
  const incoming = new Set<string>();
  for (const game of games) {
    const cards = relatedGames(game, games).slice(0, 6);
    expect(cards).not.toContain(game);
    for (const item of cards) incoming.add(item.slug);
  }
  expect(incoming.size).toBe(games.length);
});

it("respects the visible catalog and prioritizes shared tags after genre neighbors", () => {
  const game = { slug: "a", genres: ["Strategy", "Simulation"], tags: ["Historical"] };
  const candidates = ["b", "c", "d", "e"].map(slug => ({ slug, genres: [slug === "d" ? "Simulation" : "Strategy"], tags: slug === "e" ? game.tags : [] }));
  expect(relatedGames(game, candidates).map(g => g.slug)).toEqual(["b", "d", "e", "c"]);
  expect(relatedGames(game, [])).toEqual([]);
});
