import { it, expect } from "vitest";
import { canShowParty } from "./partyAccess";
import { FREE_TIER, type GameTier } from "@/lib/access/tierMap";
import { FREE_ACCESS } from "@/lib/access/types";
const game = { slug: "title", access: FREE_ACCESS };
const tier: GameTier = { ...FREE_TIER, tier: "VALUE" };
const owns = { owned: ["title"], games: [] };
it("shows the free action immediately and hides paid titles until ownership resolves", () => {
  expect(canShowParty(game, FREE_TIER)).toBe(true);
  expect(canShowParty(game, tier)).toBe(false);
  expect(canShowParty(game, tier, false, owns)).toBe(true);
  expect(
    canShowParty(
      { ...game, access: { ...FREE_ACCESS, priceType: "PAID" } },
      FREE_TIER,
    ),
  ).toBe(false);
  expect(canShowParty(game, tier, true)).toBe(true);
});
it("requires every paid base asset for dependent releases", () => {
  const requires = ["one", "two"].map((slug) => ({
    slug,
    label: slug,
    qualifyingPriceCents: null,
    currentPriceCents: null,
  }));
  expect(canShowParty(game, { ...tier, requires }, false, owns)).toBe(false);
  expect(
    canShowParty(game, { ...tier, requires }, false, {
      owned: ["one", "two"],
      games: [],
    }),
  ).toBe(true);
  expect(
    canShowParty(
      { ...game, access: { ...FREE_ACCESS, requiresGameSlugs: ["base"] } },
      FREE_TIER,
    ),
  ).toBe(false);
});
it("ignores local installs and standalone flags for private packages", () => {
  const title = { ...game, multiPassExclusive: true };
  expect(canShowParty(title, FREE_TIER, true, owns)).toBe(false);
  expect(
    canShowParty(title, FREE_TIER, false, {
      owned: [],
      games: [{ slug: "title", included: true }],
    }),
  ).toBe(true);
});
import { privateRecipe } from "./recipe";
it("keeps original download links out of the launcher catalog", () => {
  const recipe = privateRecipe(
    {
      url: "https://private/test",
      urlMac: "https://private/mac",
      exeHint: "example.exe",
    },
    "https://playbound.club",
    "example",
  );
  expect(JSON.stringify(recipe)).not.toContain("private");
  expect(recipe.url).toContain("/api/multi-pass/download?game=example");
  expect(recipe.exeHint).toBe("example.exe");
});
it("honors a membership dependency only while included", () => {
  const requires = [
    {
      slug: "private",
      label: "Private",
      qualifyingPriceCents: null,
      currentPriceCents: null,
    },
  ];
  const rights = {
    owned: ["private"],
    games: [{ slug: "private", included: false }],
  };
  expect(canShowParty(game, { ...tier, requires }, false, rights)).toBe(false);
  rights.games[0].included = true;
  expect(canShowParty(game, { ...tier, requires }, false, rights)).toBe(true);
});
