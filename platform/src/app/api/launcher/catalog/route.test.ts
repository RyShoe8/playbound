import { beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ games: [] as object[], editions: new Map<string, object[]>() }));
vi.mock("@/lib/catalog", () => ({ listGames: async () => fixture.games }));
vi.mock("@/lib/data/launcherInstall", () => ({ launcherInstallBySlug: {} }));
vi.mock("@/lib/requestIncludesTesting", () => ({ requestIncludesTesting: async () => true }));
vi.mock("@/lib/access/tiers", () => ({ gameAccessTiers: async () => ({}), tierFor: () => null }));
vi.mock("@/lib/launcherCommerce", () => ({ accessFieldsForLauncher: () => ({}) }));
vi.mock("@/lib/data/editions", () => ({ formatEditionChipNames: (names: string[]) => names }));
vi.mock("@/lib/editions", () => ({ listEditionsForGames: async () => fixture.editions }));
vi.mock("@/lib/gamePayload", () => ({ TAGS: [], FEATURES: [] }));
import { GET } from "./route";

beforeEach(() => { fixture.games = []; fixture.editions.clear(); });

describe("launcher party catalog", () => {
  it("exposes a multiplayer edition of a single-player base without inventing a server browser", async () => {
    fixture.games = [{ slug: "resident-evil", title: "Resident Evil", features: ["Singleplayer"], multiplayer: false,
      platforms: ["Windows"], launchMethods: ["install"], art: { from: "#000", to: "#111" },
      launcherInstall: { enabled: true, kind: "external", url: "https://www.gog.com/en/game/resident_evil" } }];
    fixture.editions.set("resident-evil", [
      { slug: "shattered", name: "SHATTERED", visibility: "public", status: "active", features: ["Multiplayer"] },
      { slug: "bio-crisis", name: "Bio-Crisis", visibility: "public", status: "active", features: ["Singleplayer"] },
    ]);
    const catalog = await (await GET(new Request("https://playbound.club/api/launcher/catalog"))).json();
    expect(catalog.games[0]).toMatchObject({ partyLaunchable: true, isMultiplayer: true, hasServerBrowser: false });
    fixture.editions.set("resident-evil", [{ slug: "shattered", name: "SHATTERED", visibility: "private", features: ["Multiplayer"] }]);
    const privateCatalog = await (await GET(new Request("https://playbound.club/api/launcher/catalog"))).json();
    expect(privateCatalog.games[0]).toMatchObject({ partyLaunchable: false, isMultiplayer: false });
  });

  it("offers an actual browser multiplayer build but not an ordinary website handoff", async () => {
    const game = { slug: "bigboard", title: "Bigboard", features: ["Multiplayer"], platforms: ["Web"],
      browserPlayable: true, website: "https://bigboard.games/", art: { from: "#000", to: "#111" } };
    fixture.games = [game, { ...game, slug: "website-only", browserPlayable: false }];
    const catalog = await (await GET(new Request("https://playbound.club/api/launcher/catalog"))).json();
    expect(catalog.games[0]).toMatchObject({ partyLaunchable: true, kind: "external", url: game.website });
    expect(catalog.games[1].partyLaunchable).toBe(false);
  });
});
