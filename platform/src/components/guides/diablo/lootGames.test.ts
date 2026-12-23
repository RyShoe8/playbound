import { describe, expect, it } from "vitest";
import { LOOT_GAMES, LOOT_KEYS, matchScore, ratingsFor, type LootGame } from "./lootGames";

describe("loot games", () => {
  it("gives every game one home and every free game a price reason", () => {
    for (const key of LOOT_KEYS) {
      const game: LootGame = LOOT_GAMES[key];
      expect(Boolean(game.slug) !== Boolean(game.steam), key).toBe(true);
      if (game.usual === 0) expect(game.why[3], key).toBeTruthy();
    }
  });

  it("scores a full match as 100 and empty globes as 0", () => {
    expect(matchScore([5, 5, 5, 5], [1, 4, 2, 3])).toBe(100);
    expect(matchScore([5, 5, 5, 5], [0, 0, 0, 0])).toBe(0);
  });

  it("ignores a globe that is empty", () => {
    expect(matchScore([5, 0, 0, 0], [3, 0, 0, 0])).toBe(100);
  });

  it("drops the price rating when a sale ends", () => {
    expect(ratingsFor(LOOT_GAMES.grim, 249)[3]).toBeGreaterThan(ratingsFor(LOOT_GAMES.grim, 2499)[3]);
  });
});
