import { describe, expect, it } from "vitest";
import { PENDING_DEDICATED_GAMES, isPendingDedicatedGame, isPendingDedicatedProfile } from "./pendingGames";
import { publicGames } from "./publicTier";
import type { HostingTier } from "./tier";

describe("planned Dedicated games", () => {
  it("shows all blocked games with a requirement and excludes Witchbrook", () => {
    expect(PENDING_DEDICATED_GAMES.map((game) => game.gameSlug)).toEqual([
      "freelancer", "dayz", "swat-4-gold-edition", "mechwarrior-living-legends",
      "project-reality-bf2", "star-wars-jedi-knight-jedi-academy", "monster-hunter-frontier", "s-t-a-l-k-e-r-call-of-pripyat", "s-t-a-l-k-e-r-shadow-of-chernobyl",
      "return-to-castle-wolfenstein", "starbound", "stardew-valley",
    ]);
    expect(PENDING_DEDICATED_GAMES.every((game) => game.requirement.length > 30)).toBe(true);
    expect(isPendingDedicatedGame("witchbrook")).toBe(false);
    expect(isPendingDedicatedGame("risk-of-rain-2")).toBe(false);
  });

  it("blocks base and edition profiles for pending games", () => {
    for (const game of PENDING_DEDICATED_GAMES) {
      expect(isPendingDedicatedProfile(`${game.gameSlug}:base`)).toBe(true);
      expect(isPendingDedicatedProfile(`${game.gameSlug}:modded`)).toBe(true);
    }
    for (const slug of ["aneurism-iv", "factorio", "openspades", "unreal-tournament", "fistful-of-frags", "no-more-room-in-hell"]) expect(isPendingDedicatedProfile(slug+":base")).toBe(false);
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

it("only advertises distinct server profiles accepting new rentals", () => {
  const tier = {games: [
    {profileKey: "morrowind:base", newServerCreationEnabled: false},
    {profileKey: "morrowind:tes3mp"},
    {profileKey: "morrowind:tes3mp"},
    {profileKey: "openra:base"},
    {profileKey: "openra:ra2", enabled: false},
  ]} as unknown as HostingTier;
  expect(publicGames(tier)).toEqual(expect.arrayContaining([
    expect.objectContaining({gameSlug:"morrowind", hasBase:false, editions:["tes3mp"]}),
    expect.objectContaining({gameSlug:"openra", hasBase:true, editions:[]}),
  ]));
});

it("shows only the online RVGL edition even in a fallback catalog", () => {
  const tier = { games: [{profileKey:"re-volt-rvgl:base"}, {profileKey:"re-volt-rvgl:rvgl-online"}] } as HostingTier;
  expect(publicGames(tier)).toEqual([expect.objectContaining({
    gameSlug:"re-volt-rvgl", hasBase:false, editions:["rvgl-online"],
  })]);
});
