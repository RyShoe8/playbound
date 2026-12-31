import { describe, expect, it } from "vitest";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { catalogIntegrationEntries, setCatalogIntegrations } from "@/lib/integrations/overlay";
import { partyEditionOptions, preferredPartyEditionSlug } from "@/lib/playTogether/partyEdition";
import { getOfficialPartySteps, lanPartySteps } from "./adapters";
import { catalogParty } from "./catalogParty";
import { defaultHostMode, hostModesFor } from "./hostModes";
import { editionPartyGuides, nativePartyGuides, nativeVersusGuides, shardNames } from "./partyGuides";
import { editionSupportsPartyPlay } from "./support";

describe("party directions follow the selected client", () => {
  it.each(Object.keys(nativePartyGuides))("shows %s instructions only on its own route", slug => {
    const expected = nativePartyGuides[slug].slice(1);
    expect(getOfficialPartySteps(slug, null, "official")).toEqual(expected);
    expect(getOfficialPartySteps(slug, null, "solo-expansion")).toEqual([]);
    expect(getOfficialPartySteps(slug, "couch")).toEqual([]);
    expect(getOfficialPartySteps(slug, "self")).toEqual([]);
  });

  it.each([...editionPartyGuides.keys()])("keeps %s directions out of retail games", key => {
    const [slug, edition] = key.split(":");
    expect(getOfficialPartySteps(slug, null, edition)).toEqual(editionPartyGuides.get(key));
    expect(getOfficialPartySteps(slug, null)).not.toEqual(editionPartyGuides.get(key));
    expect(getOfficialPartySteps(slug, "self", edition)).toEqual([]);
  });

  it.each([...shardNames.keys()])("names the selected shard for %s", key => {
    const [game, edition] = key.split(":");
    expect(getOfficialPartySteps(game, defaultHostMode(game, edition), edition)[0]).toContain(shardNames.get(key));
  });

  it.each([...nativeVersusGuides.keys()])("keeps %s native and shared-screen modes separate", slug => {
    expect(hostModesFor(slug)).toContain("couch");
    expect(defaultHostMode(slug)).toBeNull();
    expect(getOfficialPartySteps(slug, null)).toEqual(nativeVersusGuides.get(slug));
    expect(getOfficialPartySteps(slug, "couch")).toEqual([]);
  });

  it("keeps GOG Samurai Shodown IV on the streamed second controller", () => {
    expect(defaultHostMode("samurai-shodown-iv-amakusas-revenge")).toBe("couch");
  });

  it("distinguishes a public room from a host, a LAN or a separate client", () => {
    expect(getOfficialPartySteps("zero-k", "public").join(" ")).not.toContain("Host Game");
    expect(getOfficialPartySteps("zero-k", null).join(" ")).toContain("Host Game");
    expect(getOfficialPartySteps("flightgear", "public").join(" ")).toContain("callsign");
    expect(getOfficialPartySteps("srb2", "public").join(" ")).not.toContain("Host Network Game");
    expect(getOfficialPartySteps("core-keeper", "dedicated")).toHaveLength(2);
    expect(hostModesFor("supreme-commander-gold-edition", "forged-alliance-forever")).not.toContain("self");
    expect(lanPartySteps("star-wars-jedi-knight-jedi-academy", "movie-battles-ii", ["Join"])[0]).toContain("Movie Battles II");
  });

  it("respects a curator's replacement or disabled party", () => {
    const snapshot = catalogIntegrationEntries();
    try {
      setCatalogIntegrations([["staxel", {multiplayer:{adapterType:"official", client:{inGameSteps:["Meet at the farm"]}}}],
        ["descent", {party:{enabled:false}}]]);
      expect(getOfficialPartySteps("staxel", null)).toEqual(["Meet at the farm"]);
      expect(getOfficialPartySteps("descent", null, "dxx-rebirth")).toEqual([]);
    } finally {
      setCatalogIntegrations(snapshot);
    }
  });
});

describe("standalone multiplayer editions on Steam", () => {
  const slug = "scp-containment-breach";
  const parent = {slug, platforms:["Windows"], features:["Singleplayer"], launchMethods:["install"],
    launcherInstall:{enabled:true, kind:"direct-zip", url:"https://example.org/game.zip"}} as Game;
  const steam = (edition: string, appId: string) => ({
    gameSlug:slug, slug:edition, status:"active", visibility:"public", installMethod:"steam",
    features:["Multiplayer"], installConfig:{steam:{appId}},
  } as Edition);
  const multiplayer = steam("multiplayer","1782380");
  const labrat = steam("labrat","1402020");
  const base = {...multiplayer, slug:"official", virtual:true, isDefault:true};

  it("supports either installed client without allowing the original solo game", () => {
    expect(catalogParty(parent, [base]).launchable).toBe(false);
    for (const client of [multiplayer, labrat]) {
      expect(catalogParty(parent, [base, client]).launchable).toBe(true);
      expect(partyEditionOptions([base, client], slug)).toEqual([client]);
      expect(preferredPartyEditionSlug([base, multiplayer, labrat], client.slug, slug)).toBe(client.slug);
    }
    expect(getOfficialPartySteps(slug, null, "official")).toEqual([]);
  });

  it("rejects swapped store IDs, missing recipes, unrelated or unpublished clients", () => {
    const invalid = [steam("labrat","1782380"), steam("multiplayer","1402020"),
      {...labrat, visibility:"hidden"}, {...labrat, status:"inactive"}, {...labrat, gameSlug:"another"},
      {...labrat, installConfig:{}}, {...labrat, installMethod:"external_installer"}] as Edition[];
    expect(catalogParty(parent, invalid).launchable).toBe(false);
    expect(partyEditionOptions(invalid, slug)).toEqual([]);
    expect(editionSupportsPartyPlay(invalid[0])).toBe(false);
  });
});
