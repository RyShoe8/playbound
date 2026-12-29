import { describe, it, expect } from "vitest";
import {
  getMultiplayerAdapter,
  getVirtualLanConfig,
  isPlayBoundManagedMultiplayer,
  MULTIPLAYER_ADAPTERS,
} from "./adapters";
import { games } from "@/lib/data/games";

describe("PlayBound Multiplayer Adapter Framework", () => {
  it("keeps Bigboard room codes available for both catalog slugs", () => {
    const current = getMultiplayerAdapter("bigboard-games");
    expect(getMultiplayerAdapter("bigboard")).toBe(current);
    expect(current.client?.requiresRoomCode).toBe(true);
  });
  it("distinguishes host and visitor choices in player-run worlds", () => {
    expect(getMultiplayerAdapter("resonite").client?.inGameSteps?.join(" ")).toContain("Private");
    const pilots = getMultiplayerAdapter("star-conflict").client?.inGameSteps ?? [];
    expect(pilots[0]).toContain("localhost");
    expect(pilots[1]).toContain("host’s reachable server address");
  });
  it.each([["zero-k","Host Game"],["beyond-all-reason","!lock"],["marathon-2","Gather Network Game"]])("uses the documented in-game join path for %s",(slug,step)=>{
    const adapter=getMultiplayerAdapter(slug);
    expect(adapter.client?.inGameSteps?.join(" ")).toContain(step);
    expect(adapter.client?.launchArguments).toBeUndefined();
    expect(adapter.adapterType).toBe(slug==="marathon-2"?"direct-ip":"official");
  });
  it("keeps Testing games on their actual session transport without fabricated dedicated servers", () => {
    const city = getMultiplayerAdapter("reticulating-splines");
    expect(city.virtualLan?.hostPort).toBe(20000);
    expect(city.protocol).toBe("tcp");
    const disciples = getMultiplayerAdapter("disciples-2-gold");
    expect(disciples.adapterType).toBe("virtual-lan");
    expect(disciples.client?.inGameJoinPrompt).toBe(true);
    for (const slug of ["sephiria", "frontline-zero", "zeldamon", "pokemon-redstone"]) {
      const adapter = getMultiplayerAdapter(slug);
      expect(adapter.adapterType).toBe("official");
      expect(adapter.client?.inGameJoinPrompt).toBe(true);
      expect(adapter.client?.launchArguments).toBeUndefined();
    }
    expect(getMultiplayerAdapter("zeldamon").client?.requiresRoomCode).toBe(true);
  });
  it("correctly identifies Tier 1 PlayBound Multiplayer Editions", () => {
    /*
     * HoloCure is virtual-lan, not playbound-native: the mod we ship has no
     * room codes and no connect target, only LAN discovery on a chosen
     * adapter. Asserting the absence of a room code keeps the copy and the
     * adapter honest about that.
     */
    const holocure = getMultiplayerAdapter("holocure");
    expect(holocure.adapterType).toBe("virtual-lan");
    expect(holocure.tier).toBe("tier1_improved");
    expect(isPlayBoundManagedMultiplayer("holocure")).toBe(true);
    expect(holocure.client?.requiresRoomCode).toBeFalsy();
    expect(getVirtualLanConfig("holocure")?.requiresBroadcast).toBe(true);
    expect(getVirtualLanConfig("holocure")?.adapterFile).toBe(
      "MultiplayerMod/lastUsedNetworkAdapter"
    );
    // Managed games with a local host port can also ride Connect when the
    // leader chooses self-hosting, even when they need no game-specific file.
    expect(getVirtualLanConfig("openra")).toEqual({});

    const fear = getMultiplayerAdapter("f-e-a-r-platinum");
    expect(fear.adapterType).toBe("virtual-lan");
    expect(getVirtualLanConfig("f-e-a-r-platinum")).toMatchObject({
      requiresBroadcast: false,
      hostPort: 27888,
    });

    const keeper = getMultiplayerAdapter("keeperfx");
    expect(keeper.adapterType).toBe("direct-ip");
    expect(keeper.tier).toBe("tier1_improved");
    expect(keeper.client?.launchArguments).toContain("-connect");

    const assaultcube = getMultiplayerAdapter("assaultcube");
    expect(assaultcube.adapterType).toBe("managed-server");
    expect(assaultcube.selfHost?.verified).toBe(true);
    expect(assaultcube.selfHost?.port).toBe(28763);
    expect(assaultcube.host?.binaryHint).toBe("ac_server");
    expect(assaultcube.client?.launchArguments).toEqual(["assaultcube://{host}:{port}"]);

    const openra = getMultiplayerAdapter("openra");
    expect(openra.adapterType).toBe("managed-server");
    expect(openra.tier).toBe("tier1_improved");
    /*
     * Both arguments, not a positional check. OpenRA needs the mod named as
     * well as the address — a client that omits Game.Mod joins with whatever
     * it last had open and the server rejects it as an incompatible mod.
     */
    const openraArgs = openra.client?.launchArguments ?? [];
    expect(openraArgs.some((a) => a.includes("Launch.Connect="))).toBe(true);
    expect(openraArgs.some((a) => a.includes("Game.Mod="))).toBe(true);

    const wesnoth = getMultiplayerAdapter("battle-for-wesnoth");
    expect(wesnoth.adapterType).toBe("direct-ip");
    expect(wesnoth.client?.launchArguments).toContain("--host");

    const freelancer = getMultiplayerAdapter("freelancer");
    expect(freelancer.adapterType).toBe("direct-ip");
    expect(freelancer.tier).toBe("tier1_improved");
    expect(freelancer.selfHost?.port).toBe(2302);

    for (const slug of [
      "heroes-of-might-and-magic-3-complete",
      "ground-control-anthology",
      "ground-control-2-operation-exodus",
      "stronghold-crusader-hd",
      "s-t-a-l-k-e-r-shadow-of-chernobyl",
      "s-t-a-l-k-e-r-call-of-pripyat",
      "star-wars-galactic-battlegrounds-saga",
    ]) {
      expect(getMultiplayerAdapter(slug).adapterType).toBe("virtual-lan");
      expect(getVirtualLanConfig(slug)?.requiresBroadcast).toBe(true);
    }
  });

  it("correctly identifies Tier 2 automated server titles", () => {
    const ss14 = getMultiplayerAdapter("space-station-14");
    expect(ss14.tier).toBe("tier2_automated_server");
    expect(isPlayBoundManagedMultiplayer("space-station-14")).toBe(true);

    const cs2 = getMultiplayerAdapter("counter-strike-2");
    expect(cs2.tier).toBe("tier2_automated_server");
    expect(cs2.adapterType).toBe("managed-server");
    expect(isPlayBoundManagedMultiplayer("counter-strike-2")).toBe(true);

    const rvgl = getMultiplayerAdapter("re-volt-rvgl");
    expect(rvgl.tier).toBe("tier2_automated_server");
    expect(rvgl.adapterType).toBe("managed-server");
    expect(rvgl.host?.port).toBe(2310);
  });

  it("correctly treats Tier 3 official proprietary games as untouched networking", () => {
    const lol = getMultiplayerAdapter("league-of-legends");
    expect(lol.tier).toBe("tier3_official");
    expect(lol.adapterType).toBe("official");
    expect(isPlayBoundManagedMultiplayer("league-of-legends")).toBe(false);

    const valorant = getMultiplayerAdapter("valorant");
    expect(valorant.tier).toBe("tier3_official");
    expect(isPlayBoundManagedMultiplayer("valorant")).toBe(false);

    const brawlhalla = getMultiplayerAdapter("brawlhalla");
    expect(brawlhalla.tier).toBe("tier3_official");
    expect(isPlayBoundManagedMultiplayer("brawlhalla")).toBe(false);

    for (const mmo of [
      "albion-online",
      "guild-wars-2",
      "lord-of-the-rings-online",
      "dc-universe-online",
    ]) {
      expect(getMultiplayerAdapter(mmo).tier).toBe("tier3_official");
      expect(getMultiplayerAdapter(mmo).adapterType).toBe("official");
      expect(isPlayBoundManagedMultiplayer(mmo)).toBe(false);
    }

    const unknownGame = getMultiplayerAdapter("some-random-game");
    expect(unknownGame.tier).toBe("tier3_official");
    expect(unknownGame.adapterType).toBe("official");
    expect(isPlayBoundManagedMultiplayer("some-random-game")).toBe(false);
  });

  it("declares a mode for every published multiplayer game in the seed", () => {
    const multiplayer = games.filter(
      (game) =>
        game.status === "published" &&
        game.features?.some((feature) => /multiplayer|co-op/i.test(feature))
    );
    const missing = multiplayer
      .filter(
        (game) =>
          !MULTIPLAYER_ADAPTERS[game.slug] &&
          getMultiplayerAdapter(game.slug).gameSlug === game.slug
      )
      .map((game) => game.slug);

    expect(missing).toEqual([]);
  });
});
