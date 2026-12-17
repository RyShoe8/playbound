import { describe, expect, it } from "vitest";
import { editions } from "@/lib/data/editions";
import { getVirtualLanConfig } from "./adapters";
import { defaultHostMode, hostModesFor } from "./hostModes";
import { supportsLauncherParty } from "./support";
import { isPartyAdapterSlug } from "./partyAdapterSlugs";
import { preferredPartyEditionSlug } from "@/lib/playTogether/partyEdition";
import { partyMaxPlayersBySlug } from "@/lib/data/partyMaxPlayers";

describe("Anomaly parties", () => {
  const slug = "stalker-anomaly";
  const builds = editions.filter(e => e.gameSlug === slug);
  const game = { slug, multiplayer: false, launcherInstall: { enabled: true, kind: "external" } };
  it("offers only Slim and uses PlayBound Connect", () => {
    expect(isPartyAdapterSlug(slug)).toBe(true);
    expect(supportsLauncherParty({ ...game, editions: builds })).toBe(true);
    expect(supportsLauncherParty({ ...game, editions: builds.filter(e => e.slug !== "xrrazom-slim") })).toBe(false);
    for (const edition of ["official", "gamma"]) {
      expect(preferredPartyEditionSlug(builds, edition, slug)).toBe("xrrazom-slim");
      expect(hostModesFor(slug, edition)).toEqual([]);
    }
    expect(defaultHostMode(slug, "xrrazom-slim")).toBe("self");
    expect(hostModesFor(slug, "xrrazom-slim")).toEqual(["self"]);
    expect(partyMaxPlayersBySlug[slug]).toBe(5);
    expect(getVirtualLanConfig(slug)?.inGameSteps?.join(" ")).toContain("Connect to Session");
  });
  it("requires standalone and ships the Windows Slim recipe", () => {
    const slim = builds.find(e => e.slug === "xrrazom-slim")!;
    expect(slim.isStandalone).toBe(false);
    expect(slim.installConfig?.playbound_installer).toMatchObject({
      requiresBaseDir: true, overlayUrl: slim.links?.website, overlayFileName: "xrRazom-1.5-Slim.zip",
    });
    expect(slim.longDescription?.split(/\s+/).length).toBeGreaterThan(900);
  });
});
