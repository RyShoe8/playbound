import { describe, expect, it } from "vitest";
import { partyEditionOptions, partyLaunchEdition, preferredPartyEditionSlug } from "./partyEdition";

it("keeps a lone network client selected and rejects hidden, inactive and solo siblings", () => {
  const client = { slug: "coop", features: ["Online multiplayer"] };
  expect(preferredPartyEditionSlug([client], "coop")).toBe("coop");
  expect(partyEditionOptions([client, { ...client, slug: "hidden", visibility: "hidden" },
    { ...client, slug: "future", status: "coming_soon" }, { slug: "solo" }])).toEqual([client]);
  expect(partyEditionOptions([{slug: "solo"}])).toEqual([]);
  expect(partyLaunchEdition("morrowind", "openmw")).toBe("tes3mp");
  expect(partyLaunchEdition("deus-ex-goty-edition", "gmdx")).toBe("hx-coop");
  expect(partyLaunchEdition("teeworlds", "ddnet")).toBe("ddnet");
});

it.each([
  ["battlefield-1943", "reborn"],
  ["rollercoaster-tycoon", "openrct2"],
  ["final-fantasy-xi", "horizon"],
])("launches the network client instead of the store-only default for %s", (game, slug) => {
  expect(preferredPartyEditionSlug([{ slug: "official", isDefault: true }, { slug }], "official", game)).toBe(slug);
});

const freedoom = [
  { slug: "gzdoom", isDefault: false, features: ["Singleplayer", "Deathmatch"] },
  { slug: "zandronum", isDefault: true, features: ["Singleplayer", "Multiplayer"] },
  { slug: "dsda-doom", isDefault: false, features: ["Singleplayer", "Speedrunning"] },
];

const morrowind = [
  { slug: "openmw", isDefault: true, features: ["Singleplayer"] },
  { slug: "tes3mp", isDefault: false, features: ["Multiplayer", "Dedicated Servers", "Co-op"] },
  { slug: "classic-goty", isDefault: false, features: ["Singleplayer"] },
];

describe("preferredPartyEditionSlug", () => {
  it("uses SHATTERED rather than vanilla Resident Evil or Bio-Crisis", () => {
    const editions = [
      { slug: "official", isDefault: true, features: ["Singleplayer"] },
      { slug: "bio-crisis", features: ["Singleplayer"] },
      { slug: "shattered", features: ["Multiplayer", "Co-op"] },
    ];
    expect(preferredPartyEditionSlug(editions, "bio-crisis", "resident-evil")).toBe("shattered");
  });
  it("repairs a stale singleplayer party edition", () => {
    expect(preferredPartyEditionSlug(freedoom, "gzdoom", "freedoom")).toBe("zandronum");
  });

  it("keeps an existing multiplayer party edition", () => {
    expect(preferredPartyEditionSlug(freedoom, "zandronum", "freedoom")).toBe("zandronum");
  });

  it("requires Zandronum even when stale database metadata has no Multiplayer tag", () => {
    const staleFreedoom = freedoom.map((edition) => ({
      ...edition,
      isDefault: edition.slug === "gzdoom",
      features: ["Singleplayer"],
    }));
    expect(preferredPartyEditionSlug(staleFreedoom, "gzdoom", "freedoom")).toBe("zandronum");
  });

  it("requires TES3MP for Morrowind parties instead of OpenMW", () => {
    expect(preferredPartyEditionSlug(morrowind, "openmw", "morrowind")).toBe("tes3mp");
    expect(preferredPartyEditionSlug(morrowind, "tes3mp", "morrowind")).toBe("tes3mp");
  });

  it("does not lock a single-edition game", () => {
    expect(preferredPartyEditionSlug([freedoom[0]], "gzdoom")).toBeNull();
  });

  it("selects the only server-capable edition for a multiplayer party", () => {
    expect(preferredPartyEditionSlug([{ slug: "rimworld-together" }], null, "rimworld")).toBe("rimworld-together");
    expect(preferredPartyEditionSlug([{ slug: "gmdx" }, { slug: "playbound-hx-coop" }], "gmdx", "deus-ex-goty-edition"))
      .toBe("playbound-hx-coop");
  });
});
