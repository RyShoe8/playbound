import { afterEach, expect, it } from "vitest";
import type { Game } from "@/lib/data/types";
import { catalogIntegrationEntries, setCatalogIntegrations } from "@/lib/integrations/overlay";
import { partyEditionOptions, partyLaunchEdition, preferredPartyEditionSlug } from "@/lib/playTogether/partyEdition";
import { lanPayloadFromDoc } from "@/lib/virtualLan/provision";
import { catalogParty } from "./catalogParty";
import { hostModesFor, defaultHostMode } from "./hostModes";
import { lanPartySteps } from "./adapters";
import { parseWave, validateWaveValues } from "../../../scripts/insert-catalog-wave";

const before = catalogIntegrationEntries();
afterEach(() => setCatalogIntegrations(before));
const virtualLan = { baseOnly: true, requiresBroadcast: false, inGameSteps: ["Create a game", "Enter the host address"] };
const cfg = { party: { enabled: true }, multiplayer: { adapterType: "official", virtualLan } };
it.each([
  ["cossacks-anthology", "C:\\GOG Games\\Cossacks Anthology\\Cossacks - Back To War\\dmcr.exe", "cossacks-hd"],
  ["motocross-madness-2", "MCM2.EXE", "mcm2-rc1"],
])("offers only the located original Windows client for %s", (slug, exe, edition) => {
  const game = { slug, platforms: ["Windows"], launchMethods: ["install"], features: ["Multiplayer"],
    launcherInstall: { enabled: true, kind: "external", knownExePaths: [exe] } } as Game;
  setCatalogIntegrations([[slug, cfg]]);
  expect(catalogParty(game)).toMatchObject({ launchable: true, modes: ["self"] });
  expect(defaultHostMode(slug)).toBe("self");
  expect(defaultHostMode(slug, edition)).toBeNull();
  expect(partyLaunchEdition(slug, edition)).toBe("official");
  expect(preferredPartyEditionSlug([{ slug: edition, isDefault: true }], edition, slug)).toBe("official");
  expect(lanPayloadFromDoc(slug, null, null, "official")).toMatchObject({ enabled:true, steps:virtualLan.inGameSteps });
  setCatalogIntegrations([[slug, { ...cfg, multiplayer: { adapterType: "virtual-lan", virtualLan } }]]);
  expect(catalogParty(game)).toMatchObject({ launchable: true, modes: ["self"] });
  expect(hostModesFor(slug, edition)).not.toContain("self");
  expect(lanPayloadFromDoc(slug, "self", null, "official")).toMatchObject({ enabled: true, requiresHostReady: false });
  expect(lanPartySteps(slug, edition, virtualLan.inGameSteps)).toEqual([]);
  const base = { slug: "official", virtual: true };
  expect(partyEditionOptions([base, {slug: edition, features:["Multiplayer"]}],slug)).toEqual([base]);
  expect(catalogParty({...game, launcherInstall: {...game.launcherInstall!, knownExePaths: []}}).launchable).toBe(false);
  setCatalogIntegrations([[slug, {...cfg, party: {enabled:false}}]]);
  expect(catalogParty(game).launchable).toBe(false);
  setCatalogIntegrations([]);
  expect(catalogParty(game).launchable).toBe(false);
});
it("only enables an existing disabled party alongside new private join steps", async () => {
  const wave = (lan: unknown) => parseWave({id: "lan-wave-check", operations: [{kind:"game", key:"test",
    expected: {"integrations.party": {enabled:false}, "integrations.multiplayer.virtualLan":null, "integrations.multiplayer.notes":"Previously off"},
    set: {"integrations.party": {enabled:true}, "integrations.multiplayer.virtualLan":lan, "integrations.multiplayer.notes":"Use the host address"}
  }]});
  await expect(validateWaveValues(wave(virtualLan))).resolves.toBeUndefined();
  const existing = wave(virtualLan);
  existing.operations[0].expected["integrations.multiplayer.virtualLan"] = { inGameSteps: ["Find a game"] };
  await expect(validateWaveValues(existing)).resolves.toBeUndefined();
  existing.operations[0].expected["integrations.multiplayer.virtualLan"] = { hostPort: 10000 };
  await expect(validateWaveValues(existing)).rejects.toThrow();
  for (const override of [{baseOnly:false}, {hostPort:8080}, {requiresBroadcast:true}, {inGameSteps:[]}]) {
    await expect(validateWaveValues(wave({...virtualLan, ...override}))).rejects.toThrow();
  }
});
