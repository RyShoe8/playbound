import { describe, expect, it } from "vitest";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { catalogParty } from "./catalogParty";
import { comparePartyLists, partyCoverage, partyLabels } from "./partyCoverage";
import { supportsLauncherParty } from "./support";
import { preferredPartyEditionSlug } from "@/lib/playTogether/partyEdition";
import { getOfficialPartySteps } from "./adapters";
import { catalogIntegrationEntries, setCatalogIntegrations } from "@/lib/integrations/overlay";
import { partyMaxPlayersBySlug } from "@/lib/data/partyMaxPlayers";

const game = {
  slug: "party-test", features: ["Multiplayer"], launchMethods: ["install"], platforms: ["Windows"],
  launcherInstall: { enabled: true, kind: "direct-zip", url: "https://example.org/game.zip" },
} as Game;

describe("catalog party eligibility", () => {
  it("requires the Galactic Battlegrounds client behind the matching GOG shortcut", () => {
    const party = (id: string, exe: string) => supportsLauncherParty({ ...game, slug: "star-wars-galactic-battlegrounds-saga",
      launcherInstall: { enabled: true, kind: "external", url: "goggalaxy://openGameView/" + id, knownExePaths: [exe] } });
    expect(party("1421404646", "Game\\battlegrounds_x1.exe")).toBe(true);
    expect(party("1421404646", "GalaxyClient.exe")).toBe(false);
    expect(party("123", "battlegrounds.exe")).toBe(false);
  });
  it("accepts playable public network builds on a store parent without exposing hidden or malformed builds", () => {
    const parent = { ...game, launcherInstall: { enabled: true, kind: "external" as const, url: "https://example.org" } };
    const edition = { slug: "coop", status: "active", visibility: "public", features: ["Multiplayer"],
      installMethod: "playbound_installer", installConfig: { playbound_installer: { kind: "github-zip", repo: "org/game" } } } as Edition;
    expect(catalogParty(parent, [edition]).launchable).toBe(true);
    for (const override of [{ status: "archived" }, { visibility: "private" }, { features: ["Singleplayer"] },
      { installConfig: { playbound_installer: { kind: "github-zip" } } },
      { installConfig: { playbound_installer: { kind: "unknown", url: "https://example.org" } } }]) {
      expect(catalogParty(parent, [{ ...edition, ...override } as Edition]).launchable).toBe(false);
    }
  });

  it("requires a real Steam app ID or a supported local client on other storefronts", () => {
    const install = { enabled: true, kind: "external", url: "https://example.org" };
    for (const steamAppId of ["0", "abc", ""]) {
      expect(supportsLauncherParty({ ...game, launcherInstall: { ...install, steamAppId } })).toBe(false);
    }
    expect(supportsLauncherParty({ ...game, launcherInstall: { ...install, steamAppId: "13520" } })).toBe(true);
    expect(supportsLauncherParty({ ...game, launcherInstall: { ...install, steamAppId: "13520", enabled: false } })).toBe(false);
  });
  it("detects different rosters even when all three totals agree", () => {
    const a = { slug: "a" }, b = { slug: "b" };
    const launcher = [{ ...a, partyLaunchable: false }, { ...b, partyLaunchable: true }];
    const report = comparePartyLists([a], launcher, [a]);
    expect(report).toMatchObject({ expected: 1, launcher: 1, marketing: 1, differences: [
      { slug: "a", expected: true, launcher: false, marketing: true },
      { slug: "b", expected: false, launcher: true, marketing: false },
    ] });
    expect(comparePartyLists([b], launcher, [b]).differences).toEqual([]);
    expect(() => comparePartyLists([b], [b], [b])).toThrow();
    expect(() => comparePartyLists([b], launcher, [b,b])).toThrow();
    expect(() => comparePartyLists([b], launcher, null)).toThrow();
  });
  it("keeps the configured Allied Assault server routes visible without claiming a launch", () => {
    const check = catalogParty({ ...game, slug: "medal-of-honor-allied-assault",
      launcherInstall: { enabled: true, kind: "external", url: "https://www.gog.com/en/game/medal_of_honor_allied_assault_war_chest" } });
    expect(check).toMatchObject({ multiplayer: true, launchable: false, state: "conflict" });
    expect(check.modes).toContain("public");
  });

  it("requires the actual active public multiplayer edition", () => {
    const parent = { ...game, slug: "rimworld", features: ["Singleplayer"] };
    const edition = { slug: "rimworld-together", features: ["Multiplayer"], status: "active", visibility: "public" } as Edition;
    expect(catalogParty(parent, [edition])).toMatchObject({ launchable: true, state: "network" });
    for (const override of [{ visibility: "hidden" }, { visibility: "private" }, { status: "coming_soon" }, { status: "archived" }]) {
      expect(catalogParty(parent, [{ ...edition, ...override } as Edition]).launchable).toBe(false);
    }
  });

  it("offers the owned GOG game to parties only through a public OpenGangsters client", () => {
    const parent = { ...game, slug: "gangsters-organized-crime", features: ["Singleplayer"],
      launcherInstall: { enabled: true, kind: "external" as const, url: "https://www.gog.com/en/game/gangsters_organized_crime" } };
    const edition = { slug: "opengangsters", features: ["Multiplayer"], status: "active", visibility: "public",
      installMethod: "playbound_installer", installConfig: { playbound_installer: { kind: "github-installer", repo: "daleeb/OpenGangsters" } } } as Edition;
    expect(catalogParty(parent)).toMatchObject({ launchable: false, state: "solo" });
    expect(catalogParty(parent, [edition])).toMatchObject({ launchable: true, state: "together", modes: [] });
    expect(preferredPartyEditionSlug([edition], null, parent.slug)).toBe(edition.slug);
    for (const override of [{ visibility: "hidden" }, { status: "archived" }, { slug: "another" }, { features: ["Singleplayer"] }, { installConfig: {} }]) {
      expect(catalogParty(parent, [{ ...edition, ...override } as Edition]).launchable).toBe(false);
    }
  });

  it("limits the four-seat Windows lobby guide to the OpenGangsters edition", () => {
    const saved = catalogIntegrationEntries();
    const slug = "gangsters-organized-crime";
    const steps = ["Open Multiplayer on Windows and enter the host's invite code."];
    try {
      setCatalogIntegrations([[slug, { multiplayer: { adapterType: "official", client: { inGameSteps: steps } } }]]);
      expect(getOfficialPartySteps(slug, null)).toEqual([]);
      expect(getOfficialPartySteps(slug, null, "opengangsters")).toEqual(steps);
      expect(partyMaxPlayersBySlug[slug]).toBe(4);
    } finally {
      setCatalogIntegrations(saved);
    }
  });

  it("honors a disable even for a valid desktop installer and multiplayer tags", () => {
    const check = catalogParty({ ...game, integrations: { party: { enabled: false } } });
    expect(check.state).toBe("disabled");
    expect(supportsLauncherParty({ ...game, partyLaunchable: check.launchable })).toBe(false);
  });

  it("counts eligible parents once across modes, aliases, disabled and excluded rows", () => {
    const rows = [
      { ...game, slug: "0ad" }, { ...game, slug: "0ad" }, game,
      { ...game, slug: "omitted", playboundSupported: false },
      { ...game, slug: "unmech3" }, { ...game, slug: "mechwarrior-3" },
      { ...game, slug: "missing", launcherInstall: undefined },
    ].map(g => ({ slug: g.slug, partyCheck: catalogParty(g) }));
    expect(rows[0].partyCheck.modes.length).toBeGreaterThan(1);
    const groups = partyCoverage(rows, true);
    expect(groups.get("all")?.map(r => r.slug)).toEqual(["0ad", game.slug, "mechwarrior-3", "missing"]);
    expect(groups.get("launchable")).toHaveLength(3);
    expect(groups.get("missing")?.map(r => r.slug)).toEqual(["missing"]);
    expect([...groups.entries()].filter(([key]) => key in partyLabels).flatMap(([,items]) => items)).toHaveLength(4);
    expect(partyCoverage(rows).get("excluded")).toHaveLength(1);
  });
});
