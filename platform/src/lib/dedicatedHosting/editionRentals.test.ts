import { expect, it } from "vitest";
import { isPendingDedicatedProfile } from "./pendingGames";
import { hostableProfileStubs, readyPublishedHostableCatalog } from "./hostableProfiles";
import { rentalPlayerLimit } from "../gameHost/playerLimits";
import { profileRecipeSlug } from "../communityHosting/profileRecipe";
import { getPartyHostableGame } from "../gameHost/catalog";
import { slotCapEnforced } from "./tier";

it("uses only the verified DDNet rental even with a stored base recipe", () => {
  const game = {slug:"teeworlds",title:"Teeworlds",status:"published"};
  const edition = {gameSlug:game.slug,slug:"ddnet"};
  const key = "teeworlds:ddnet";
  expect(isPendingDedicatedProfile(key)).toBe(false);
  expect(getPartyHostableGame(game.slug,edition.slug)).toBeNull();
  expect(readyPublishedHostableCatalog([game],[edition],[],new Set([game.slug])).editions).toEqual([]);
  const ready = readyPublishedHostableCatalog([game],[edition],[],new Set(["ddnet"]));
  expect(hostableProfileStubs([],ready.editions,[game.slug])).toContainEqual({
    key,gameSlug:game.slug,editionSlug:"ddnet",recipeSlug:"ddnet",
  });
  expect(profileRecipeSlug({gameSlug:game.slug,editionSlug:"ddnet",recipeSlug:game.slug})).toBe("ddnet");
  expect(rentalPlayerLimit(key, 8)).toBe(64);
  expect(slotCapEnforced("ddnet")).toBe(true);
});
it.each(["unfortunate-spacemen:base"])("rejects unverified stored selection %s", key => {
  expect(isPendingDedicatedProfile(key)).toBe(true);
});

it.each(["team-fortress-2:tf2-classified","alien-swarm:alien-swarm-reactive-drop","rollercoaster-tycoon:openrct2"])("offers only the exact ready rental %s", key => {
  const [gameSlug,editionSlug] = key.split(":");
  expect(isPendingDedicatedProfile(key)).toBe(false);
  const catalog = readyPublishedHostableCatalog([{slug:gameSlug,title:gameSlug,status:"published"}],[{gameSlug,slug:editionSlug}],[],new Set([editionSlug]));
  expect(hostableProfileStubs([],catalog.editions)).toContainEqual({key,gameSlug,editionSlug,recipeSlug:editionSlug});
  expect(getPartyHostableGame(gameSlug,editionSlug)).toBeNull();
});
