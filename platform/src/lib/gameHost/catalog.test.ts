import { describe, expect, it, vi } from "vitest";
import {
  HOSTABLE_GAMES,
  PARTY_DEDICATED_GAMES,
  DEDICATED_ONLY_GAMES,
  partyDedicatedPlayerLimit,
  emptyHostedPayload,
  getHostableGame,
  getPartyHostableGame,
  isHostableGame,
} from "./catalog";

describe("game host catalog", () => {
  it("shares the Outcast engine with JK2MV but excludes single-player campaigns",()=>{
    for(const ed of [null,"official","base","jk2mv"])
      expect(getPartyHostableGame("star-wars-jedi-knight-ii",ed)?.defaultPort).toBe(28070);
    for(const ed of ["the-dark-alliance","nemesis-of-katarn","a-plot-is-brewing-in-the-outer-rim","unknown"])
      expect(getPartyHostableGame("star-wars-jedi-knight-ii",ed)).toBeNull();
  });
  it("limits Arma 3 staging rooms to the correct engine and keeps FDF on CWA", () => {
    try {
      vi.stubEnv("PLAYBOUND_ARMA3_STAGING", "0");
      expect(getPartyHostableGame("arma-3", "cold-war-rearmed-iii")).toBeNull();
      vi.stubEnv("PLAYBOUND_ARMA3_STAGING", "1");
      expect(getPartyHostableGame("arma-3", "cold-war-rearmed-iii")?.defaultPort).toBe(2402);
      expect(getPartyHostableGame("arma-3", "fdfmod")).toBeNull();
      expect(getPartyHostableGame("arma-cold-war-assault-remastered", "fdfmod")?.defaultPort).toBe(1985);
      expect(getPartyHostableGame("arma-cold-war-assault-remastered", "cold-war-rearmed-iii")).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("offers Freedoom hosting for Zandronum, not unrelated client editions", () => {
    expect(getPartyHostableGame("freedoom", "zandronum")?.title).toBe("Freedoom + Zandronum");
    expect(getPartyHostableGame("freedoom", null)?.slug).toBe("freedoom");
    for (const edition of ["gzdoom", "dsda-doom", "ashes-2063", "odamex", "unknown"]) {
      expect(getPartyHostableGame("freedoom", edition)).toBeNull();
      expect(getPartyHostableGame("doom", edition)).toBeNull();
    }
  });
  it("offers party rooms only for reviewed dedicated recipes, without community rotation", async () => {
    const { recipes } = await import("../../../game-host/recipes.js");
    const bySlug = recipes as Record<string, { portStart: number; portEnd: number; protocol: string } | undefined>;
    for (const [slug, game] of Object.entries(PARTY_DEDICATED_GAMES)) {
      expect(DEDICATED_ONLY_GAMES[slug]).toEqual(game);
      expect(HOSTABLE_GAMES[slug]).toBeUndefined();
      expect(bySlug[slug]?.portStart).toBe(game.defaultPort);
      expect(bySlug[slug]?.portEnd).toBe(game.portEnd);
      expect(bySlug[slug]?.protocol).toBe(game.protocol);
      expect(getHostableGame(slug)).toEqual(game);
    }
    for (const slug of ["witchbrook", "risk-of-rain-2", "starbound", "stardew-valley", "aneurism-iv", "rimworld", "quake-ii-enhanced", "quake-ii"]) {
      expect(PARTY_DEDICATED_GAMES[slug]).toBeUndefined();
    }
    expect(getPartyHostableGame("quake-ii-enhanced", "original")?.slug).toBe("quake-ii-original");
    expect(getPartyHostableGame("quake-ii-enhanced", null)).toBeNull();
    expect(getPartyHostableGame("quake-ii-enhanced", "quake-ii-rtx")).toBeNull();
    expect(getPartyHostableGame("team-fortress-2", "open-fortress")?.slug).toBe("open-fortress");
    expect(getPartyHostableGame("soldier-of-fortune-platinum-edition", "openmerc")?.slug).toBe("soldier-of-fortune-platinum-edition");
    // The Platinum 1.07f client gets its own Wine-hosted server.
    expect(getPartyHostableGame("soldier-of-fortune-platinum-edition", null)?.slug).toBe("soldier-of-fortune-platinum-edition");
    expect(getPartyHostableGame("soldier-of-fortune-platinum-edition", "official")?.slug).toBe("soldier-of-fortune-platinum-edition");
    expect(getPartyHostableGame("soldier-of-fortune-platinum-edition", "some-mod")).toBeNull();
    expect(partyDedicatedPlayerLimit("open-fortress", 64)).toBe(32);
    expect(partyDedicatedPlayerLimit("core-keeper", 32)).toBe(8);
    expect(partyDedicatedPlayerLimit("barotrauma", 32)).toBe(16);
    expect(partyDedicatedPlayerLimit("factorio", 12)).toBe(12);
  });
  it("marks listen-server games as hostable", () => {
    expect(isHostableGame("openra")).toBe(true);
    expect(isHostableGame("openttd")).toBe(true);
    expect(isHostableGame("luanti")).toBe(true);
    expect(isHostableGame("mindustry")).toBe(true);
    expect(isHostableGame("hedgewars")).toBe(true);
    expect(isHostableGame("warzone-2100")).toBe(true);
    expect(isHostableGame("freeciv")).toBe(true);
    expect(isHostableGame("bzflag")).toBe(true);
    expect(isHostableGame("supertuxkart")).toBe(true);
    expect(isHostableGame("triplea")).toBe(true);
    expect(isHostableGame("wolfenstein-enemy-territory")).toBe(true);
    expect(isHostableGame("openarena")).toBe(true);
    expect(isHostableGame("ysoccer")).toBe(true);
    expect(isHostableGame("xonotic")).toBe(true);
    expect(isHostableGame("unvanquished")).toBe(true);
    expect(isHostableGame("battle-for-wesnoth")).toBe(true);
    expect(isHostableGame("team-fortress-2")).toBe(true);
    expect(isHostableGame("tf2")).toBe(true);
    expect(isHostableGame("counter-strike-2")).toBe(true);
    expect(isHostableGame("cs2")).toBe(true);
    expect(isHostableGame("veloren")).toBe(true);
    expect(isHostableGame("freedoom")).toBe(true);
    expect(isHostableGame("space-station-14")).toBe(true);
    expect(isHostableGame("flightgear")).toBe(true);
    expect(isHostableGame("openhv")).toBe(true);
    expect(isHostableGame("re-volt-rvgl")).toBe(true);
    expect(isHostableGame("rvgl")).toBe(true);
    expect(isHostableGame("zero-k")).toBe(false);
    expect(isHostableGame("chris-sawyers-locomotion")).toBe(false);
    expect(isHostableGame("renegade-x")).toBe(false);
    expect(getPartyHostableGame("firestorm")).toMatchObject({ defaultPort: 28520, portEnd: 28549 });
    expect(isHostableGame("gemrb")).toBe(false);
    expect(isHostableGame("mrboom")).toBe(false);

    /*
     * The catalog publishes 0 A.D. as `0ad`, while this catalog and the
     * agent's recipes.js both call it `0-ad`. Both spellings must resolve.
     */
    expect(isHostableGame("0-ad")).toBe(true);
    expect(isHostableGame("0ad")).toBe(true);
    expect(getHostableGame("openmohaa")?.slug).toBe("medal-of-honor-allied-assault");
    expect(getHostableGame("medal-of-honor-allied-assault")?.slug).toBe("medal-of-honor-allied-assault");
  });

  it("does not host closed platforms or lobby-only titles", () => {
    expect(isHostableGame("league-of-legends")).toBe(false);
    expect(isHostableGame("beyond-all-reason")).toBe(false);
    expect(isHostableGame("keeperfx")).toBe(false);
    expect(isHostableGame("marathon-2")).toBe(false);
    expect(isHostableGame("holocure")).toBe(false);
    expect(isHostableGame("")).toBe(false);
    expect(isHostableGame(null)).toBe(false);
  });

  it("gives each game a non-overlapping default port", () => {
    const used = new Set<number>();
    for (const game of Object.values(HOSTABLE_GAMES)) {
      expect(game.portEnd).toBeGreaterThanOrEqual(game.defaultPort);
      expect(used.has(game.defaultPort)).toBe(false);
      used.add(game.defaultPort);
      expect(getHostableGame(game.slug)?.slug).toBe(game.slug);
    }
  });

  /*
   * The VPS firewall is generated from recipes.js while the site reasons about
   * hosting from this catalog. When the two disagreed on OpenRA — udp here, tcp
   * in reality — the dedicated server ran perfectly and every client's
   * handshake was dropped at the firewall, which is invisible from either file
   * alone. So they are asserted equal.
   */
  it("agrees with the host agent's recipes on ports and protocol", async () => {
    const { recipes } = await import("../../../game-host/recipes.js");

    for (const [slug, game] of Object.entries(HOSTABLE_GAMES)) {
      const recipe = (recipes as Record<string, { portStart: number; portEnd: number; protocol: string }>)[slug];
      expect(recipe, `no recipe for hostable game ${slug}`).toBeDefined();
      expect(recipe.portStart, `${slug} portStart`).toBe(game.defaultPort);
      expect(recipe.portEnd, `${slug} portEnd`).toBe(game.portEnd);
      expect(recipe.protocol, `${slug} protocol`).toBe(game.protocol);
    }
  });

  it("uses supported headless 0 A.D. autostart options", async () => {
    const { recipes } = await import("../../../game-host/recipes.js");
    const args = recipes["0-ad"].args(20595, { maxPlayers: 4 });
    expect(args).toContain("-autostart=random/mainland");
    expect(args).toContain("-autostart-host");
    expect(args).toContain("-autostart-nonvisual");
    expect(args).not.toContain("-autostart-headless");
    expect(args.some((arg: string) => arg.startsWith("--port="))).toBe(false);
  });

  it("keeps BZFlag party rooms off the distro-owned default port", async () => {
    const { recipes } = await import("../../../game-host/recipes.js");
    const recipe = recipes.bzflag;
    expect(recipe.portStart).toBe(5155);
    expect(recipe.args(5155)).toEqual(
      expect.arrayContaining(["-p", "5155", "-offa", "-q"])
    );
  });

  it("returns an empty hosted payload with enabled=true for hostable slugs", () => {
    const p = emptyHostedPayload("openra");
    expect(p.enabled).toBe(true);
    expect(p.status).toBe("none");
    expect(p.host).toBeNull();
    expect(emptyHostedPayload("holocure").enabled).toBe(false);
  });
});
