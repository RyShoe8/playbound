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

  it("tells the launcher where a standalone server edition installs, and nothing for one that needs the base game", async () => {
    const recipe = { kind: "direct-installer", url: "https://example.org/setup.exe", exeHint: "Server Launcher",
      knownExePaths: ["C:\\Server Launcher\\Server Launcher.exe"], registryTitles: ["Server Launcher"] };
    const edition = { visibility: "public", status: "active", features: ["Multiplayer"], installMethod: "playbound_installer",
      installConfig: { playbound_installer: recipe } };
    fixture.games = [{ slug: "old-mmo", title: "Old MMO", features: ["Multiplayer"], platforms: ["Windows"],
      launchMethods: ["install"], art: { from: "#000", to: "#111" },
      launcherInstall: { enabled: true, kind: "external", url: "https://example.org/" } }];
    fixture.editions.set("old-mmo", [{ ...edition, slug: "server", name: "Server", isStandalone: true },
      { ...edition, slug: "patch", name: "Patch", isStandalone: false }]);
    const catalog = await (await GET(new Request("https://playbound.club/api/launcher/catalog"))).json();
    expect(catalog.games[0].editions[0].detect).toEqual({ exeHint: "Server Launcher",
      knownExePaths: recipe.knownExePaths, registryTitles: ["Server Launcher"] });
    expect(catalog.games[0].editions[1]).not.toHaveProperty("detect");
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

it("includes wide art for active editions and the base without exposing hidden art or galleries",async()=>{
  fixture.games = [{slug:"demo",title:"Demo",platforms:["Browser"],features:[],art:{from:"#000",to:"#111"},
    launchMethods:["browser"],screenshots:["/wide.webp","/not-needed.webp"]}];
  fixture.editions.set("demo",[
    {slug:"official",type:"official",name:"Default",visibility:"public",status:"active",branding:{heroImage:"/base.webp"}},
    {slug:"alternate",name:"Alternate",visibility:"public",status:"active",branding:{heroImage:"/edition.webp"}},
    {slug:"hidden",name:"Hidden",visibility:"hidden",status:"active",branding:{heroImage:"/hidden.webp"}},
  ]);
  const result=await (await GET(new Request("https://playbound.club/api/launcher/catalog"))).json();
  expect(result.games[0]).toMatchObject({baseHeroImage:"https://playbound.club/base.webp",
    screenshots:["https://playbound.club/wide.webp"],editions:[{slug:"alternate",heroImage:"https://playbound.club/edition.webp"}]});
  vi.stubEnv("PLAYBOUND_WIDE_ART","0");
  try {
    const prior = await (await GET(new Request("https://playbound.club/api/launcher/catalog"))).json();
    expect(prior.games[0]).not.toHaveProperty("baseHeroImage");
    expect(prior.games[0]).not.toHaveProperty("screenshots");
    expect(prior.games[0].editions[0]).not.toHaveProperty("heroImage");
    expect(prior.games[0].editions[0].slug).toBe("alternate");
  } finally { vi.unstubAllEnvs(); }
});
