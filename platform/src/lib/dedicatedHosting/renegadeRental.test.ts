import { expect, it, vi } from "vitest";
import { launchRoom } from "./servers";
import { planIncludes } from "./planFit";

import { isPendingDedicatedProfile } from "./pendingGames";
import { withEnrolledRooms, type HostingTier } from "./tier";

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/gameHost/client", () => ({ requestManagedHostRoom: mocks.request }));
vi.mock("@/lib/models/CatalogGame", () => ({ default: { findOne: () => ({select:()=>({lean:async()=>({maxPlayers:64})})}) } }));
vi.mock("@/lib/models/CommunityServerProfile", () => ({ default: { findOne: () => ({select:()=>({lean:async()=>({recipeSlug:"renegade-x"})})}) } }));
vi.mock("./runtimeAllocation", () => ({customerRuntimeAllocation: async () => ({cpuMillis:2000,memoryMiB:8192})}));

it("sends only the base game with a private identity and subscription slot limit after approval", async () => {
  const server = {_id:"0123456789abcdef01234567",gameSlug:"renegade-x",profileKey:"renegade-x:base",name:"Friday",privateRuntime:"renegade-x",allocatedSlots:6,
    settings:{maxPlayers:32, map:"CNC-Canyon"}};
  expect(planIncludes("basic",server.profileKey)).toBe(false);
  expect(planIncludes("extreme",server.profileKey)).toBe(true);
  expect(isPendingDedicatedProfile(server.profileKey)).toBe(false);
  expect(isPendingDedicatedProfile("renegade-x:other")).toBe(true);
  for (const change of [{allocatedSlots:9},{privateRuntime:null},{editionSlug:"other"},{mod:"other"},{gameSlug:"other"}])
    expect((await launchRoom({...server,...change})).status).toBe("failed");
  expect(mocks.request).not.toHaveBeenCalled();
  await launchRoom(server);
  expect(mocks.request).toHaveBeenCalledWith(expect.objectContaining({
    gameSlug:"renegade-x", customerOwned:true, identityProfile:"renegade-x-unix-v1",
    resourceLimits:{cpuMillis:2000,memoryMiB:8192}, settings:{maxPlayers:6,map:"CNC-Canyon"},
  }));
});

it("enrolls Renegade X only on adequately sized Extreme rooms and honors an admin opt-out", () => {
  const tier = { key:"extreme", resourceClass:{ key:"rooms_extreme", cpuPerUnit:2, memoryMbPerUnit:8192 }, games:[] } as unknown as HostingTier;
  const find = (input:HostingTier) => withEnrolledRooms(input).games.find(g=>g.profileKey==="renegade-x:base");
  const room = find(tier)!;
  expect(room.enabled).toBe(true);
  expect(find({...tier,key:"basic"})).toBeUndefined();
  expect(find({...tier,resourceClass:{...tier.resourceClass,memoryMbPerUnit:2048}})).toBeUndefined();
  expect(find({...tier,games:[{...room,enabled:false}]})?.enabled).toBe(false);
});
