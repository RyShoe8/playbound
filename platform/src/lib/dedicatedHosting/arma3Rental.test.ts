import { expect, it, vi } from "vitest";
import { coerceSettingValues } from "@/lib/serverControl/settings";
import { launchRoom } from "./servers";
import { planIncludes } from "./planFit";

import { isPendingDedicatedProfile } from "./pendingGames";
import { withEnrolledRooms, type HostingTier } from "./tier";

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/gameHost/client", () => ({ requestManagedHostRoom: mocks.request }));
vi.mock("@/lib/models/CatalogGame", () => ({ default: { findOne: () => ({select:()=>({lean:async()=>({maxPlayers:64})})}) } }));
vi.mock("@/lib/models/CommunityServerProfile", () => ({ default: { findOne: () => ({select:()=>({lean:async()=>({recipeSlug:"arma-3"})})}) } }));
vi.mock("./runtimeAllocation", () => ({customerRuntimeAllocation: async () => ({cpuMillis:2000,memoryMiB:4096})}));

it("sends only the base game with a private identity and subscription slot limit after approval", async () => {
  const server = {_id:"0123456789abcdef01234567",gameSlug:"arma-3",profileKey:"arma-3:base",name:"Friday",allocatedSlots:6,
    settings:{maxPlayers:32, mission:"MP_COOP_m03.Altis"}};
  expect(planIncludes("basic",server.profileKey)).toBe(false);
  expect(planIncludes("extreme",server.profileKey)).toBe(true);
  expect(isPendingDedicatedProfile(server.profileKey)).toBe(false);
  expect(isPendingDedicatedProfile("arma-3:cold-war-rearmed-iii")).toBe(true);
  for (const change of [{allocatedSlots:33},{editionSlug:"cold-war-rearmed-iii"},{mod:"other"},{gameSlug:"other"}])
    expect((await launchRoom({...server,...change})).status).toBe("failed");
  expect(mocks.request).not.toHaveBeenCalled();
  await launchRoom(server);
  expect(mocks.request).toHaveBeenCalledWith(expect.objectContaining({
    gameSlug:"arma-3", customerOwned:true, identityProfile:"arma-3-unix-v1",
    resourceLimits:{cpuMillis:2000,memoryMiB:4096}, settings:{maxPlayers:6,mission:"MP_COOP_m03.Altis"},
  }));
});

it("rejects custom mission paths and invalid configuration text in the panel", () => {
  expect(coerceSettingValues("arma-3",{mission:"../custom",password:"bad;"}).rejected).toHaveLength(2);
  expect(coerceSettingValues("arma-3",{mission:"MP_COOP_m03.Altis",password:"ok"}).rejected).toEqual([]);
});

it("enrolls Arma 3 only on adequately sized Extreme rooms and honors an admin opt-out", () => {
  const tier = { key:"extreme", resourceClass:{ key:"rooms_extreme", cpuPerUnit:2, memoryMbPerUnit:8192 }, games:[] } as unknown as HostingTier;
  const find = (input:HostingTier) => withEnrolledRooms(input).games.find(g=>g.profileKey==="arma-3:base");
  const room = find(tier)!;
  expect(room.enabled).toBe(true);
  expect(find({...tier,key:"basic"})).toBeUndefined();
  expect(find({...tier,resourceClass:{...tier.resourceClass,memoryMbPerUnit:2048}})).toBeUndefined();
  expect(find({...tier,games:[{...room,enabled:false}]})?.enabled).toBe(false);
});
