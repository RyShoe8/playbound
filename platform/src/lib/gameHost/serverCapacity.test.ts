import { describe, expect, it } from "vitest";
import { serverCapacity, gameServerCapacity, editionServerCapacity } from "./serverCapacity";
import { stagingGames } from "./stagingGames";

describe("dedicated player counts", () => {
  it("requires a review for every installed recipe, including aliases and opt-in installations", async () => {
    const { recipes: registry } = await import("../../../game-host/recipes.js");
    const recipes = Object.keys(registry);
    expect(recipes.length).toBeGreaterThan(70);
    for (const slug of [...recipes, "arma-3", "minecraft-bedrock", "minecraft-java"]) {
      const cap = serverCapacity(slug);
      expect(cap?.label, slug).toBeTruthy();
      expect(cap?.label).not.toContain("undefined");
      if (cap?.communityMax != null) {
        expect(cap.communityMax).toBeGreaterThan(1);
        expect(cap.communityMax).toBeLessThanOrEqual(Math.min(cap.maxPlayersPerServer ?? 64, 64));
      }
    }
    for (const trial of stagingGames) {
      expect(editionServerCapacity(trial.game, trial.edition || "base")?.communityMax, trial.slug).toBe(trial.cap);
    }
  });

  it("keeps unvalidated hosting limits off game and edition pages", () => {
    for (const edition of ["java", "bedrock"]) {
      expect(editionServerCapacity("minecraft", edition)).toMatchObject({ label: "Varies by server", communityMax: null });
    }
    expect(gameServerCapacity("arma-3")?.communityMax).toBe(32);
    expect(editionServerCapacity("arma-3", "cold-war-rearmed-iii")).toMatchObject({ label: "Varies by mission", communityMax: null });
    expect(gameServerCapacity("grand-theft-auto-v")).toBeNull();
    expect(editionServerCapacity("grand-theft-auto-v", "fivem")?.label).toBe("Varies by server");
    expect(gameServerCapacity("mechwarrior-living-legends")).toMatchObject({ maxPlayersPerServer: 32, communityMax: null });
    expect(gameServerCapacity("swat-4-gold-edition")?.label).toBe("Varies by mode");
    expect(gameServerCapacity("dayz")?.label).toBe("Varies by server");
  });

  it("labels edition-only hosting on the parent only when the edition is visible", () => {
    expect(gameServerCapacity("battlefield-1943")).toBeNull();
    expect(gameServerCapacity("battlefield-1943", [{ slug: "reborn" }])?.label).toBe("64 · Reborn");
    expect(editionServerCapacity("battlefield-1943", "reborn")?.label).toBe("64");
    expect(editionServerCapacity("deus-ex-goty-edition", "hx-coop")?.communityMax).toBe(8);
    for (const [game, edition] of [["deus-ex-goty-edition", "gmdx"], ["re-volt-rvgl", "rvgl-original"],
      ["quake-ii-enhanced", "quake-ii-rtx"], ["morrowind", "openmw"], ["rimworld", "official"],
      ["star-wars-jedi-knight-ii", "a-plot-is-brewing-in-the-outer-rim"], ["freedoom", "gzdoom"]]) {
      expect(editionServerCapacity(game, edition)).toBeNull();
    }
  });

  it("distinguishes active players, host limits, configurable servers and unsupported titles", () => {
    expect(gameServerCapacity("aneurism-iv")?.label).toBe("60 · 32 on PlayBound");
    expect(gameServerCapacity("core-keeper")).toMatchObject({ maxPlayersPerServer: null, communityMax: 8 });
    expect(gameServerCapacity("warzone-2100")?.label).toBe("10 · 8 on PlayBound");
    expect(gameServerCapacity("teeworlds")?.label).toBe("16");
    expect(editionServerCapacity("teeworlds", "ddnet")).toMatchObject({ maxPlayersPerServer: 128, communityMax: 64 });
    expect(gameServerCapacity("openttd")?.label).toBe("255 · 64 on PlayBound");
    expect(gameServerCapacity("mindustry")?.label).toBe("64 on PlayBound");
    expect(editionServerCapacity("openra", "ra2")?.label).toBe("Varies by map");
    expect(gameServerCapacity("holocure")).toBeNull();
    expect(gameServerCapacity("toString")).toBeNull();
  });
});
