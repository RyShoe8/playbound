import { describe, expect, it } from "vitest";
import { PENDING_DEDICATED_GAMES, isPendingDedicatedGame, isPendingDedicatedProfile } from "./pendingGames";
import { publicGames } from "./publicTier";
import type { HostingTier } from "./tier";

describe("planned Dedicated games", () => {
  it("shows all blocked games with a requirement and excludes Witchbrook", () => {
    expect(PENDING_DEDICATED_GAMES.map((game) => game.gameSlug)).toEqual([
      "arma-3", "project-reality-bf2", "star-wars-jedi-knight-jedi-academy", "monster-hunter-frontier", "s-t-a-l-k-e-r-call-of-pripyat", "s-t-a-l-k-e-r-shadow-of-chernobyl", "renegade-x",
      "aneurism-iv", "risk-of-rain-2", "starbound", "stardew-valley",
    ]);
    expect(PENDING_DEDICATED_GAMES.every((game) => game.requirement.length > 30)).toBe(true);
    expect(isPendingDedicatedGame("witchbrook")).toBe(false);
  });

  it("blocks base and edition profiles for pending games", () => {
    for (const game of PENDING_DEDICATED_GAMES) {
      expect(isPendingDedicatedProfile(`${game.gameSlug}:base`)).toBe(true);
      expect(isPendingDedicatedProfile(`${game.gameSlug}:modded`)).toBe(true);
    }
    for (const slug of ["factorio", "openspades", "unreal-tournament", "fistful-of-frags", "no-more-room-in-hell"]) expect(isPendingDedicatedProfile(slug+":base")).toBe(false);
  });

  it("keeps planned games off clickable hosting pages even if a tier row was enabled", () => {
    const tier = {
      maxSlotsSold: 32,
      games: ["starbound", "factorio", "vintage-story"].map((slug) => ({
        profileKey: `${slug}:base`, enabled: true, newServerCreationEnabled: true,
      })),
    } as HostingTier;
    expect(publicGames(tier).map((game) => game.gameSlug)).toEqual(["factorio", "vintage-story"]);
  });
});
