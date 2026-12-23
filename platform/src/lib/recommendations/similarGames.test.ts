import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { alternativePages } from "@/lib/data/alternatives";
import { comparisons } from "@/lib/data/comparisons";
import { libraryOverlap } from "./coPlay";
import { CARDS, pairKey, rankSimilarGames, type RecommendationGame } from "./similarGames";

const game = (slug: string, rest: Partial<RecommendationGame> = {}): RecommendationGame =>
  ({ slug, title: slug, genres: [], tags: [], ...rest });

// The real catalog's writing, exported read-only from production.
const catalog = (JSON.parse(readFileSync(
  path.join(process.cwd(), "..", "docs", "catalog-reviews", "editorial-baseline-20261204.json"), "utf8",
)).games as (RecommendationGame & { status: string })[]).filter(item => item.status === "published");

const curated = [
  ...alternativePages.map(page => page.picks.map(pick => pick.slug)),
  ...comparisons.filter(pair => !pair.bExternal).map(pair => [pair.aSlug, pair.bSlug]),
];
const ranked = rankSimilarGames(catalog, { curated });
const cards = (slug: string) => ranked[slug].slice(0, CARDS).map(item => item.slug);

describe("similar games on the real catalog", () => {
  it("finds what a player of each game would want next", () => {
    expect(cards("ballisticng")[0]).toBe("blastlane-racers");
    expect(cards("ballisticng").every(slug => catalog.find(g => g.slug === slug)!.genres.includes("Racing"))).toBe(true);
    expect(cards("thief-gold").slice(0, 2)).toEqual(expect.arrayContaining(["thief-2-the-metal-age", "the-dark-mod"]));
    expect(cards("factorio")).toEqual(expect.arrayContaining(["mindustry", "openttd"]));
    expect(cards("among-us").slice(0, 3)).toEqual(expect.arrayContaining(["goose-goose-duck", "unfortunate-spacemen", "space-station-14"]));
    expect(cards("endless-sky").slice(0, 2)).toEqual(expect.arrayContaining(["naev", "privateer-gemini-gold"]));
  });

  it("says why in words a player would use", () => {
    expect(ranked.ballisticng[0].reason).toMatch(/^Combat racing/);
    expect(ranked["morrowind"].find(item => item.slug === "daggerfall")!.reason).toMatch(/^Same series/);
  });

  it("links every game from the first six cards of another page", () => {
    const linked = new Set(catalog.flatMap(item => cards(item.slug)));
    expect(catalog.filter(item => !linked.has(item.slug)).map(item => item.slug)).toEqual([]);
  });

  it("never recommends a game to itself or twice", () => {
    for (const item of catalog) {
      const list = ranked[item.slug].map(other => other.slug);
      expect(list).not.toContain(item.slug);
      expect(new Set(list).size).toBe(list.length);
    }
  });
});

describe("similar games signals", () => {
  it("recognizes hidden roles without treating every shapeshifting game as social deduction", () => {
    const table = rankSimilarGames([
      game("crew", { description: "A social deduction game" }),
      game("spy", { description: "Suspicion and shapeshifting aboard a ship" }),
      game("druid", { description: "Shapeshifting in a fantasy forest" }),
    ]);
    expect(table.crew[0]).toEqual({ slug: "spy", reason: "Social deduction" });
    expect(table.crew[1].reason).not.toContain("Social deduction");
  });

  it("links a crowded genre where every game looks the same", () => {
    const games = Array.from({ length: 40 }, (_, i) => game(`g${i}`, { genres: ["FPS"] }));
    const table = rankSimilarGames(games);
    expect(new Set(games.flatMap(item => table[item.slug].slice(0, CARDS).map(other => other.slug))).size).toBe(40);
  });

  it("counts an editor's pick and shared libraries when the writing is even", () => {
    const games = ["a", "b", "c", "d", "e"].map(slug => game(slug, { genres: ["Strategy"] }));
    expect(rankSimilarGames(games, { curated: [["a", "d"]] }).a[0].slug).toBe("d");
    expect(rankSimilarGames(games, { coPlay: new Map([[pairKey("a", "e"), 0.6]]) }).a[0].slug).toBe("e");
  });

  it("handles an empty catalog and a lone game", () => {
    expect(rankSimilarGames([])).toEqual({});
    expect(rankSimilarGames([game("only")])).toEqual({ only: [] });
  });

  it("ignores a library overlap too small to mean anything", () => {
    const overlap = libraryOverlap([["a", "b"], ["a", "b"], ["a", "c"], ["a", "c"], ["a", "c"], ["c", "c", "a"]]);
    expect(overlap.has(pairKey("a", "b"))).toBe(false);
    expect(overlap.get(pairKey("a", "c"))).toBeGreaterThan(0.3);
  });
});
