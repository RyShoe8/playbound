import { describe, expect, it } from "vitest";
import { allowedSlotSizes, inheritTierGames, lowerHostingTiers, type HostingTier, type TierGame } from "./tier";

const profile: TierGame = {
  profileKey: "openra:combined-arms", enabled: true,
  newServerCreationEnabled: false, existingServerStartEnabled: false,
  supportedRegions: ["us-east"], allowedMods: [],
};
const higher = { games: [], maxSlotsSold: 32, regions: [{ key: "us-central" }] } as unknown as HostingTier;

describe("hosting tier inheritance", () => {
  it("inherits Basic into Pro and Extreme, and Pro into Extreme", () => {
    expect(lowerHostingTiers("extreme")).toEqual(["basic", "pro"]);
    expect(lowerHostingTiers("pro")).toEqual(["basic"]);
    expect(lowerHostingTiers("basic")).toEqual([]);
  });

  it("adds lower-tier editions without overriding higher-tier settings", () => {
    const inherited = inheritTierGames(higher, [profile]);
    expect(inherited).toMatchObject([{ profileKey: profile.profileKey, enabled: true, supportedRegions: ["us-central"] }]);
    const custom = { ...profile, enabled: false, adminNote: "Extreme limit" };
    expect(inheritTierGames({ ...higher, games: [custom] }, [profile])).toEqual([{ ...custom, enabled: true }]);
  });

  it("does not inherit unselected profiles", () => {
    expect(inheritTierGames(higher, [{ ...profile, enabled: false }])).toEqual([]);
  });

  it("does not let a higher tier disable a lower tier's new-server availability", () => {
    const available = { ...profile, newServerCreationEnabled: true, existingServerStartEnabled: true };
    const disabled = { ...profile, enabled: false };
    expect(inheritTierGames({ ...higher, games: [disabled] }, [available])).toEqual([{ ...disabled,
      enabled: true, newServerCreationEnabled: true, existingServerStartEnabled: true }]);
  });

  it("uses purchased slots and the catalog cap, ignoring old per-game limits", () => {
    const tier = { ...higher, allocationIncrement: 4, minAllocation: 4 };
    const oldProfile = { ...profile, profileKey: "openarena:base", minSlots: 4, maxSlots: 8, slotIncrement: 4 };
    expect(allowedSlotSizes(tier, oldProfile, 12, 10)).toEqual(Array.from({ length: 9 }, (_, i) => i + 2));
    expect(allowedSlotSizes(tier, oldProfile, 12, null)).toEqual(Array.from({ length: 11 }, (_, i) => i + 2));
    expect(allowedSlotSizes(tier, oldProfile, 4, 10)).toEqual([2, 3, 4]);
  });
});

describe("server slot boundaries", () => {
  it.each([
    ["no-more-room-in-hell:base",8], ["fistful-of-frags:base",20],
    ["quake-ii-enhanced:original",16], ["core-keeper:base",8],
    ["star-wars-jedi-knight-ii:jk2mv",32], ["barotrauma:base",16],
    ["warzone-2100:base",8], ["unreal-tournament:base",16],
  ] as const)("bounds %s to its runtime limit", (profileKey, cap) => {
    const game = {...profile, profileKey};
    const sizes = allowedSlotSizes(higher, game, 32, profileKey.endsWith(":base") ? 64 : 1);
    expect(sizes[0]).toBe(2);
    expect(sizes.at(-1)).toBe(cap);
    expect(allowedSlotSizes(higher, game, 1)).toEqual([]);
    expect(allowedSlotSizes(higher, game, 4)).toEqual([2,3,4]);
  });
});
