import { describe, expect, it } from "vitest";
import { setCatalogIntegrations } from "@/lib/integrations/overlay";
import { supportsLauncherParty } from "@/lib/multiplayer/support";
import { multiplayerFaqAnswer, withAccurateMultiplayerFaq } from "@/lib/multiplayerFaq";

const mk = (slug: string, title: string, o: Record<string, unknown> = {}) => ({
  slug,
  title,
  features: [] as string[],
  tags: [] as string[],
  launchMethods: ["install"],
  ...o,
});

describe("multiplayer FAQ answer", () => {
  it("requires an enabled catalog LAN route and executable for located GOG clients", () => {
    const slug = "total-annihilation-commander-pack";
    const install = { enabled: true, kind: "external", url: "https://www.gog.com/en/game/total_annihilation_commander_pack", knownExePaths: ["C:/GOG Games/Total Annihilation/TotalA.exe"] };
    const game = mk(slug, "Total Annihilation", { features: ["Multiplayer"], launcherInstall: install });
    const multiplayer = { adapterType: "virtual-lan", virtualLan: { inGameSteps: ["Choose TCP/IP"] } };
    try {
      setCatalogIntegrations([[slug, { multiplayer, party: { enabled: true } }]]);
      expect(supportsLauncherParty(game)).toBe(true);
      expect(multiplayerFaqAnswer(game)).toContain("LAN menu");
      expect(supportsLauncherParty({ ...game, launcherInstall: { ...install, knownExePaths: [] } })).toBe(false);
      setCatalogIntegrations([[slug, { multiplayer, party: { enabled: false } }]]);
      expect(supportsLauncherParty(game)).toBe(false);
    } finally {
      setCatalogIntegrations([]);
    }
  });

  it("explains a realm handoff without promising a dedicated room", () => {
    const slug = "pirates-online-classic";
    try {
      setCatalogIntegrations([[slug, { party: { enabled: true }, multiplayer: {
        adapterType: "official", client: { inGameJoinPrompt: true, inGameSteps: ["Choose the same district"] },
      } }]]);
      const answer = multiplayerFaqAnswer(mk(slug, "Pirates Online Classic", { features: ["MMO"], launcherInstall: { enabled: true, kind: "direct-zip" } }));
      expect(answer).toContain("joins through the game");
      expect(answer).not.toMatch(/not available|dedicated server/);
    } finally {
      setCatalogIntegrations([]);
    }
  });

  it("distinguishes guided lobby joins from streaming a shared screen", () => {
    const install = { enabled: true, kind: "external", url: "https://findiestudio.com/", knownExePaths: ["Arcane Merchant.exe"] };
    const online = multiplayerFaqAnswer(mk("arcane-merchant", "Arcane Merchant", {launcherInstall:install}));
    expect(online).toContain("Start a party");
    expect(online).toContain("joins through the game");
    const local = multiplayerFaqAnswer(mk("supertux", "SuperTux"));
    expect(local).toContain("Stream local play");
    expect(local).not.toContain("everyone launches");
  });

  it("describes PoolSim turns, spectator mode and the invitation players need", () => {
    const answer = multiplayerFaqAnswer(mk("poolsim", "PoolSim", {features: ["Online Multiplayer"]}));
    expect(answer).toContain("Pass & play");
    expect(answer).toContain("spectator");
    expect(answer).toContain("challenge link");
    expect(answer).not.toMatch(/automatically|gamepad/i);
  });
  it("names PlayBound Connect and dedicated servers where the game has them", () => {
    const a = multiplayerFaqAnswer(
      mk("openra", "OpenRA", {
        features: ["Multiplayer", "Dedicated Servers"],
        launchMethods: ["install", "server"],
        maxPlayers: 8,
        launcherInstall: { enabled: true, kind: "github-zip" },
      }) as never
    );
    expect(a).toContain("PlayBound Connect");
    expect(a).toContain("dedicated server");
    expect(a).toContain("up to 8 players");
  });

  it("says no for a single-player game and promises nothing", () => {
    const a = multiplayerFaqAnswer(mk("castlevania-revamped", "Castlevania ReVamped", { features: ["Singleplayer"] }) as never);
    expect(a).toMatch(/^No\./);
    expect(a).not.toContain("PlayBound Connect");
  });

  it("does not promise Connect or dedicated servers for publisher-run online games", () => {
    const a = multiplayerFaqAnswer(
      mk("warframe", "Warframe", {
        features: ["Multiplayer", "Co-op"],
        launcherInstall: { enabled: true, kind: "external", url: "https://x.test" },
      }) as never
    );
    expect(a).toContain("not available");
    expect(a).not.toMatch(/start a party/);
  });

  it("calls split-screen-only co-op local, not an online service", () => {
    const a = multiplayerFaqAnswer(mk("local-only-demo", "Local Demo", { features: ["Co-op", "Split-Screen Co-op"] }) as never);
    expect(a).toContain("local only");
    expect(a).not.toContain("online service");
  });

  it("credits Deus Ex multiplayer to the HX co-op edition", () => {
    const a = multiplayerFaqAnswer(
      mk("deus-ex-goty-edition", "Deus Ex GOTY", { features: ["Multiplayer", "Co-op"] }) as never
    );
    expect(a).toContain("HX Co-op edition");
    expect(a).toContain("PlayBound Connect");
  });

  it("replaces the stored multiplayer answer in place and keeps other entries", () => {
    const game = {
      ...mk("openra", "OpenRA", { features: ["Multiplayer"], launchMethods: ["install", "server"], launcherInstall: { enabled: true, kind: "github-zip" } }),
      faq: [
        { q: "Is OpenRA free?", a: "Yes." },
        { q: "Does OpenRA have multiplayer?", a: "Yes, with public servers you can join for free." },
      ],
    };
    const out = withAccurateMultiplayerFaq(game as never) as typeof game;
    expect(out.faq).toHaveLength(2);
    expect(out.faq[0].a).toBe("Yes.");
    expect(out.faq[1].a).toContain("PlayBound Connect");
  });

  it("leaves a game with no stored FAQ alone so the page can derive one", () => {
    const game = { ...mk("openra", "OpenRA"), faq: undefined };
    expect(withAccurateMultiplayerFaq(game as never)).toBe(game);
  });
});
