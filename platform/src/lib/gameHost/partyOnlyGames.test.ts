import { expect, it } from "vitest";
import { PARTY_GAMES } from "../../../game-host/partyGames.js";
import { getHostedInGameSteps } from "../multiplayer/adapters";
import { canUseDedicated } from "../multiplayer/hostModes";
import { getPartyHostableGame } from "./catalog";
import { PARTY_ONLY_GAMES } from "./partyOnlyGames";
import { recipePlayerLimit } from "./playerLimits";

it("matches the ports and seats the agent uses", () => {
  const agent = Object.fromEntries(Object.entries(PARTY_GAMES as Record<string, { first: number; last: number; cap: number }>)
    .map(([slug, { first, last, cap }]) => [slug, { port: first, portEnd: last, cap }]));
  expect(Object.fromEntries(Object.entries(PARTY_ONLY_GAMES).map(([slug, { port, portEnd, cap }]) => [slug, { port, portEnd, cap }])))
    .toEqual(agent);
});

it.each(Object.keys(PARTY_ONLY_GAMES))("offers %s to parties on the base game only", slug => {
  expect(canUseDedicated(slug)).toBe(true);
  expect(canUseDedicated(slug, "official")).toBe(true);
  expect(getPartyHostableGame(slug, "some-mod")).toBeNull();
  expect(recipePlayerLimit(slug)).toBe(PARTY_ONLY_GAMES[slug].cap);
  // Steps for a public server list would send a party to the wrong room.
  expect(getHostedInGameSteps(slug).join(" ")).not.toMatch(/server browser|share/i);
});
