import { describe, expect, it } from "vitest";
import { getMultiplayerAdapter, getVirtualLanConfig } from "./adapters";
import { defaultHostMode, hostModesFor } from "./hostModes";
import { supportsLauncherParty } from "./support";
import { isPartyAdapterSlug } from "./partyAdapterSlugs";
import { preferredPartyEditionSlug } from "@/lib/playTogether/partyEdition";
import { partyMaxPlayersBySlug } from "@/lib/data/partyMaxPlayers";
import { defaultSettingValues, getServerSettingProfile } from "@/lib/serverControl/settings";

describe("Dark Forces Co-op Edition parties", () => {
  const slug = "star-wars-dark-forces-remaster";
  const coop = { slug: "co-op-edition", gameSlug: slug, installMethod: "playbound_installer", launcherSupport: true, sourceType: "community",
    name: "Dark Forces Co-op Edition", type: "community", features: ["Multiplayer", "Co-op", "LAN Support", "Dedicated Servers", "Controller Support", "Story Campaign", "Map Editor", "Custom Maps", "Team Play"] };
  const remaster = { slug: "original", gameSlug: slug, installMethod: "steam", sourceType: "official" };
  const game = { slug, multiplayer: false, launcherInstall: { enabled: true, kind: "external" } };

  it("hosts the Co-op Edition on the leader's PC and nothing for the Remaster alone", () => {
    expect(isPartyAdapterSlug(slug)).toBe(true);
    expect(supportsLauncherParty({ ...game, editions: [remaster, coop] } as never)).toBe(true);
    expect(supportsLauncherParty({ ...game, editions: [remaster] } as never)).toBe(false);
    expect(hostModesFor(slug, "co-op-edition")).toEqual(["self"]);
    expect(defaultHostMode(slug, "co-op-edition")).toBe("self");
    expect(hostModesFor(slug, "original")).toEqual([]);
    expect(preferredPartyEditionSlug([remaster, coop] as never, "original", slug)).toBe("co-op-edition");
    expect(partyMaxPlayersBySlug[slug]).toBe(8);
  });

  it("starts a reachable server the leader joins too", () => {
    const { host } = getMultiplayerAdapter(slug);
    expect(host).toMatchObject({ port: 33101, leaderJoins: true, configValues: { bind: "0.0.0.0" } });
    for (const key of Object.keys(host?.configValues ?? {})) expect(host?.configKeys).toContain(key);
    expect(getVirtualLanConfig(slug)?.hostPort).toBe(33101);
    expect(getVirtualLanConfig(slug)?.inGameSteps ?? []).toEqual([]);
  });

  it("only offers settings the launcher can write to the server's config", () => {
    const keys = getServerSettingProfile(slug)!.settings.map((s) => s.key);
    expect(getMultiplayerAdapter(slug).host?.configKeys).toEqual(expect.arrayContaining(keys));
    expect(defaultSettingValues(slug)).toEqual({ mission: "1", difficulty: "1", lives: "unlimited", friendly_fire: "0" });
  });
});
