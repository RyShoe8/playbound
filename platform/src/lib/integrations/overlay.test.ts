import { afterEach, describe, expect, it } from "vitest";
import { setCatalogIntegrations } from "./overlay";
import { getMultiplayerAdapter, getOfficialPartySteps } from "@/lib/multiplayer/adapters";
import { codeRegistries } from "./registries";
import { isPartyAdapterSlug, isCouchPartySlug } from "@/lib/multiplayer/partyAdapterSlugs";
import { canUseCouch, canSelfHost, couchCapableGameSlugs, defaultHostMode, hostModeOptions } from "@/lib/multiplayer/hostModes";
import { getHostableGame } from "@/lib/gameHost/catalog";
import { isPendingDedicatedGame } from "@/lib/dedicatedHosting/pendingGames";
import { supportsSavedWorlds } from "@/lib/savedWorldGames";
import { hasServerProvider, serverProviderSlugs } from "@/lib/servers/registry";

afterEach(() => setCatalogIntegrations([]));

it("keeps native campaign invitations alongside optional catalog hotseat streaming", () => {
  const slug = "the-lords-game";
  const native = { party: { enabled: true }, multiplayer: {
    adapterType: "official", tier: "tier3_official", protocol: "official",
    client: { inGameJoinPrompt: true, inGameSteps: ["Join the host's campaign."] },
  }};
  setCatalogIntegrations([[slug, { ...native, couch: { mode: "online" } }]]);
  expect(defaultHostMode(slug)).toBeNull();
  expect(hostModeOptions(slug).map(o => o.mode)).toEqual(["native", "couch"]);
  expect(getOfficialPartySteps(slug, null)).toEqual(native.multiplayer.client.inGameSteps);
  expect(getOfficialPartySteps(slug, "couch").join(" ")).toContain("Steam Input");
  setCatalogIntegrations([[slug, native]]);
  expect(canUseCouch(slug)).toBe(false);
  expect(getOfficialPartySteps(slug, "couch")).toEqual([]);
});

describe("catalog integrations override the code registries", () => {
  it("falls back to the code registry when the catalog says nothing", () => {
    setCatalogIntegrations([]);
    expect(getMultiplayerAdapter("openttd").adapterType).toBe("managed-server");
    expect(getMultiplayerAdapter("brand-new-game").adapterType).toBe("official");
    expect(isPartyAdapterSlug("brand-new-game")).toBe(false);
  });

  it("keeps room codes and native party guidance separate from server hosting", () => {
    const slug = "bigboard-games";
    const steps = ["Start a table.", "Share the four-letter code."];
    setCatalogIntegrations([[slug, {
      multiplayer: {
        adapterType: "official", protocol: "official",
        client: { inGameJoinPrompt: true, requiresRoomCode: true, inGameSteps: steps },
      },
      party: { enabled: true },
    }]]);
    expect(isPartyAdapterSlug(slug)).toBe(true);
    expect(codeRegistries.adapter(slug)).toMatchObject({registered: true, adapterType: "official"});
    expect(getMultiplayerAdapter(slug).client?.requiresRoomCode).toBe(true);
    expect(getOfficialPartySteps(slug, null)).toEqual(steps);
    expect(getOfficialPartySteps(slug, "dedicated")).toEqual([]);
    expect(codeRegistries.dedicatedServer(slug)).toBeNull();
  });

  it("wires a brand-new game with no code change", () => {
    setCatalogIntegrations([
      [
        "brand-new-game",
        {
          multiplayer: { adapterType: "virtual-lan", virtualLan: { requiresBroadcast: true } },
          couch: { mode: "online" },
          dedicatedServer: { port: 27015, portEnd: 27030, protocol: "udp", savedWorlds: true },
          playerCounter: { provider: "steam-concurrent", appId: 123 },
        },
      ],
    ]);
    expect(codeRegistries.adapter("brand-new-game").registered).toBe(true);
    expect(codeRegistries.inPartyList("brand-new-game")).toBe(true);
    const adapter = getMultiplayerAdapter("brand-new-game");
    expect(adapter).toMatchObject({ adapterType: "virtual-lan", tier: "tier2_automated_server" });
    expect(isPartyAdapterSlug("brand-new-game")).toBe(true);
    expect(isCouchPartySlug("brand-new-game")).toBe(true);
    expect(canUseCouch("brand-new-game")).toBe(true);
    expect(couchCapableGameSlugs()).toContain("brand-new-game");
    expect(canSelfHost("brand-new-game")).toBe(true);
    expect(getHostableGame("brand-new-game")).toMatchObject({ defaultPort: 27015, portEnd: 27030, protocol: "udp" });
    expect(supportsSavedWorlds("brand-new-game")).toBe(true);
    expect(hasServerProvider("brand-new-game")).toBe(true);
    expect(serverProviderSlugs()).toContain("brand-new-game");
  });

  it("lets the catalog turn a party off and mark a server pending", () => {
    setCatalogIntegrations([
      ["openttd", { party: { enabled: false } }],
      ["stardew-like", { dedicatedServerPending: "Needs a licensed install" }],
    ]);
    expect(isPartyAdapterSlug("openttd")).toBe(false);
    expect(codeRegistries.inPartyList("openttd")).toBe(false);
    expect(isPendingDedicatedGame("stardew-like")).toBe(true);
  });

  it("ignores an invalid block instead of breaking the game", () => {
    setCatalogIntegrations([["openttd", { multiplayer: { adapterType: "nonsense" } }]]);
    expect(getMultiplayerAdapter("openttd").adapterType).toBe("managed-server");
  });
});
