import { describe, expect, it } from "vitest";
import { getMultiplayerAdapter, getVirtualLanConfig, getOfficialPartySteps } from "./adapters";
import { couchOnlyGameSlugs, defaultHostMode, hostModesFor, resolvedHostMode } from "./hostModes";
import { COUCH_PARTY_SLUGS, guidedPartySlugs, isPartyAdapterSlug } from "./partyAdapterSlugs";
import { partyMaxPlayersBySlug } from "@/lib/data/partyMaxPlayers";

describe("curated online services and local co-op", () => {
  it.each([
    ["old-school-runescape", "runelite", "World Switcher"],
    ["asherons-call", "coldeve", "fellowship"],
    ["brawlhalla", "official", "room number"],
    ["everquest", "project-quarm", "Project Quarm"],
    ["star-wars-galaxies", "restoration", "Restoration"],
    ["war-thunder", "gaijin-client", "squad"],
    ["dota-2", "dota-2-workshop", "Arcade"],
  ])("shows the %s handoff for the selected edition's default mode", (slug, edition, clue) => {
    expect(getOfficialPartySteps(slug, defaultHostMode(slug, edition), edition).join(" ")).toContain(clue);
    for (const mode of ["self", "dedicated", "couch"] as const) {
      expect(getOfficialPartySteps(slug, mode, edition)).toEqual([]);
    }
  });
  it.each([...guidedPartySlugs])("offers %s with actual native steps and no managed-room prompts", slug => {
    expect(isPartyAdapterSlug(slug)).toBe(true);
    expect(getOfficialPartySteps(slug, null).length).toBeGreaterThan(0);
    expect(getOfficialPartySteps(slug, "couch")).toEqual([]);
    expect(getOfficialPartySteps(slug, "dedicated")).toEqual([]);
  });

  it.each(["fistful-of-frags", "no-more-room-in-hell", "counter-strike-source"])("offers public server selection for %s", slug => {
    expect(hostModesFor(slug)).toContain("public");
    if (slug !== "counter-strike-source") expect(hostModesFor(slug)).not.toContain("dedicated");
  });

  it("uses the same DOSBox tunnel port on both peers and retains the Frags server browser", () => {
    expect(isPartyAdapterSlug("syndicate-wars")).toBe(true);
    expect(hostModesFor("syndicate-wars")).toContain("self");
    const instructions = getVirtualLanConfig("syndicate-wars")?.inGameSteps?.join(" ");
    expect(instructions).toContain("IPXNET STARTSERVER 22133");
    expect(instructions).toContain("IPXNET CONNECT <host-ip> 22133");
    expect(hostModesFor("fistful-of-frags")).toContain("self");
    expect(getOfficialPartySteps("fistful-of-frags", null).join(" ")).toContain("server browser");
  });

  it("keeps shared-screen Jazz and edition-specific Minecraft instructions available", () => {
    expect(hostModesFor("jazz-jackrabbit-2-collection")).toEqual(["self", "couch"]);
    expect(getVirtualLanConfig("jazz-jackrabbit-2-collection")?.inGameSteps?.join(" ")).toContain("JJ2+");
    const guide = getVirtualLanConfig("minecraft")?.inGameSteps?.join(" ");
    expect(guide).toContain("Java");
    expect(guide).toContain("Bedrock");
    expect(getOfficialPartySteps("minecraft","self","bedrock")).toEqual([]);
  });

  it("supplies native lobby instructions only for the active connection mode", () => {
    expect(getOfficialPartySteps("ballisticng", null).length).toBeGreaterThan(0);
    for (const mode of ["couch", "self", "public", "dedicated"] as const) {
      expect(getOfficialPartySteps("ballisticng", mode)).toEqual([]);
    }
    expect(getOfficialPartySteps("openra", null)).toEqual([]);
    expect(getOfficialPartySteps("unknown", null)).toEqual([]);
  });

  it("never gives SHATTERED multiplayer instructions to the single-player editions", () => {
    expect(getOfficialPartySteps("resident-evil", null, "shattered").length).toBeGreaterThan(0);
    for (const edition of [null, "official", "bio-crisis"]) {
      expect(getOfficialPartySteps("resident-evil", null, edition)).toEqual([]);
    }
    expect(hostModesFor("resident-evil", "shattered")).toEqual([]);
  });
  it("routes Bang Average Football through streaming rather than a nonexistent network server", () => {
    expect(hostModesFor("bang-average-football")).toEqual(["couch"]);
    expect(resolvedHostMode("bang-average-football", null)).toBe("couch");
    expect(partyMaxPlayersBySlug["bang-average-football"]).toBe(4);
  });

  it.each(["ballisticng", "blastlane-racers"])("keeps %s native online as default with optional couch streaming", (slug) => {
    expect(hostModesFor(slug)).toEqual(["couch"]);
    expect(resolvedHostMode(slug, null)).toBeNull();
    expect(resolvedHostMode(slug, "couch")).toBe("couch");
    expect(getVirtualLanConfig(slug)).toBeNull();
    expect(couchOnlyGameSlugs()).not.toContain(slug);
  });

  it.each(["unfortunate-spacemen", "ironwolf", "cityrt", "librecorsa", "bombanana", "property-rush"])(
    "%s provides real join instructions without falsely provisioning a server", (slug) => {
      const adapter = getMultiplayerAdapter(slug);
      expect(adapter.client?.inGameSteps?.length).toBeGreaterThan(0);
      expect(adapter.adapterType).toBe("official");
      expect(hostModesFor(slug)).toEqual([]);
      expect(getVirtualLanConfig(slug)).toBeNull();
    },
  );
  it("defaults Double Dragon to native online play and honors explicit couch parties", () => {
    expect(couchOnlyGameSlugs()).not.toContain("double-dragon-trilogy");
    expect(resolvedHostMode("double-dragon-trilogy", null)).toBeNull();
    expect(resolvedHostMode("double-dragon-trilogy", "couch")).toBe("couch");
    expect(hostModesFor("double-dragon-trilogy")).toContain("couch");
    expect(COUCH_PARTY_SLUGS.has("double-dragon-trilogy")).toBe(true);
    expect(partyMaxPlayersBySlug["double-dragon-trilogy"]).toBe(2);
    expect(getVirtualLanConfig("double-dragon-trilogy")).toBeNull();
  });

  it.each(["dragons-dogma-online", "city-of-heroes-homecoming", "planetside-2"])(
    "%s launches with in-game instructions without provisioning a server",
    (slug) => {
      const adapter = getMultiplayerAdapter(slug);
      expect(adapter.adapterType).toBe("official");
      expect(adapter.client?.inGameSteps?.length).toBeGreaterThan(0);
      expect(adapter.host).toBeUndefined();
      expect(hostModesFor(slug)).toEqual([]);
      expect(getVirtualLanConfig(slug)).toBeNull();
    },
  );
});

it.each(["7-days-to-die", "ark-survival-evolved", "ark-survival-ascended", "enshrouded", "palworld", "project-zomboid", "rust", "satisfactory", "valheim"])("explains how to join a native %s party", slug => {
  expect(getOfficialPartySteps(slug, null)).toHaveLength(2);
  expect(getOfficialPartySteps(slug, "dedicated")).toEqual([]);
});
it("uses the Minecraft edition selected by the party", () => {
  expect(getOfficialPartySteps("minecraft", null, "java").join(" ")).toContain("Direct Connection");
  expect(getOfficialPartySteps("minecraft", null, "bedrock").join(" ")).toContain("Bedrock port");
});

it("keeps native parties usable even when PlayBound rentals are deferred", () => {
  expect(getOfficialPartySteps("dayz", null).join(" ")).toContain("DayZ launcher");
  expect(getOfficialPartySteps("grand-theft-auto-v", null).join(" ")).toContain("GTA Online");
  expect(getOfficialPartySteps("grand-theft-auto-v", null, "fivem").join(" ")).toContain("cfx.re");
  expect(getOfficialPartySteps("grand-theft-auto-v", "dedicated", "fivem")).toEqual([]);
  expect(getOfficialPartySteps("grand-theft-auto-v-legacy", null).join(" ")).toContain("GTA Online");
  expect(getOfficialPartySteps("grand-theft-auto-v-legacy", null, "fivem").join(" ")).toContain("cfx.re");
  expect(getOfficialPartySteps("grand-theft-auto-v-legacy", "dedicated", "fivem")).toEqual([]);
});

describe("shared screens and existing multiplayer routes", () => {
  it.each(["carnage3d", "supertux", "metal-slug-2", "metal-slug-4", "sensible-world-of-soccer", "smith-and-winston",
    "zombies-ate-my-neighbors-and-ghoul-patrol"])("offers only local streaming for %s", slug => {
    expect(hostModesFor(slug)).toEqual(["couch"]);
    expect(COUCH_PARTY_SLUGS.has(slug)).toBe(true);
  });
  it.each(["trackmania", "parking-garage-rally-circuit", "flatout-2", "heroes-of-might-and-magic-3-complete"])(
    "keeps %s online with streaming as an explicit choice", slug => {
      expect(hostModesFor(slug)).toContain("couch");
      expect(resolvedHostMode(slug, null)).not.toBe("couch");
    });
});
