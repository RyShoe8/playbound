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
it("offers Spacemen only as a token-backed Pro or Extreme rental", async () => {
  const { sealToken, requiresRentalToken } = await import("./rentalToken");
  const { privateRuntimeFor } = await import("./privateRuntimes");
  const { withEnrolledRooms } = await import("./tier");
  const { planIncludes } = await import("./planFit");
  const slug = "unfortunate-spacemen", key = slug + ":base";
  expect(isPendingDedicatedProfile(key)).toBe(false);
  expect(privateRuntimeFor(key)).toBe(slug);
  for (const [tier, memory, expected] of [["basic",2048,false],["pro",2048,false],["pro",4096,true],["extreme",8192,true]] as const) {
    const row = withEnrolledRooms({key:tier,games:[],resourceClass:{key:"rooms_"+tier,memoryMbPerUnit:memory}} as unknown as import("./tier").HostingTier);
    expect(row.games.some(g=>g.profileKey===key && g.newServerCreationEnabled)).toBe(expected);
  }
  expect(planIncludes("basic",key)).toBe(false);
  expect(planIncludes("pro",key)).toBe(true);
  expect(planIncludes("extreme",key)).toBe(true);
  expect(hostableProfileStubs([],[])).toContainEqual({key,gameSlug:slug,editionSlug:null,recipeSlug:slug});
  expect(requiresRentalToken(slug)).toBe(true);
  const id = "a".repeat(24), token = "b".repeat(32);
  expect(sealToken(slug,id,token.slice(1))).toBeNull();
  expect(sealToken(slug,id,"")).toBeNull();
  const encrypted = sealToken(slug,id,token);
  expect(encrypted).toBeTruthy();
  expect(encrypted).not.toContain(token);
});

it.each(["team-fortress-2:tf2-classified","alien-swarm:alien-swarm-reactive-drop","rollercoaster-tycoon:openrct2"])("offers only the exact ready rental %s", key => {
  const [gameSlug,editionSlug] = key.split(":");
  expect(isPendingDedicatedProfile(key)).toBe(false);
  const catalog = readyPublishedHostableCatalog([{slug:gameSlug,title:gameSlug,status:"published"}],[{gameSlug,slug:editionSlug}],[],new Set([editionSlug]));
  expect(hostableProfileStubs([],catalog.editions)).toContainEqual({key,gameSlug,editionSlug,recipeSlug:editionSlug});
  expect(getPartyHostableGame(gameSlug,editionSlug)).toBeNull();
});
