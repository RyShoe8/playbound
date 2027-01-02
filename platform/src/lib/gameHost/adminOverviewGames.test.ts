import { describe, expect, it } from "vitest";
import { dedicatedOverviewSlugs, overviewRecipeStatus, overviewRequirements, pendingOverviewEditions, startupCapacityBlock } from "./adminOverviewGames";

it.each(["java", "bedrock"])("keeps Minecraft %s staging separate from a missing production recipe", edition => {
  const row = overviewRequirements("minecraft:" + edition);
  expect(row.privateStaging).toBe(true);
  expect(row.requirement).toMatch(/production worker/i);
  expect(row.requirement).toContain("hosting terms");
  expect(overviewRequirements("minecraft-" + edition)).toEqual(row);
  expect(overviewRecipeStatus(false).hasRecipe).toBe(false);
  expect(overviewRequirements("grand-theft-auto-v-legacy:fivem")).toMatchObject({
    privateStaging: false, requirement: expect.stringContaining("Cfx.re"),
  });
});

it("explains an undersized host without guessing when metrics are missing", () => {
  const MiB = 2 ** 20;
  expect(startupCapacityBlock("ark-survival-ascended", 11960 * MiB)).toContain("13312 MiB");
  expect(startupCapacityBlock("ark-survival-ascended", 13312 * MiB)).toBeNull();
  expect(startupCapacityBlock("ark-survival-ascended")).toBeNull();
  expect(startupCapacityBlock("ark-survival-evolved", 11960 * MiB)).toBeNull();
  expect(startupCapacityBlock("openra", 4096 * MiB)).toBeNull();
});

it("lists only the pending editions with a catalog parent and no separate VPS entry", () => {
  const rows = pendingOverviewEditions([
    { gameSlug: "star-wars-dark-forces-remaster", slug: "co-op-edition", name: "Co-op Edition" },
    { gameSlug: "arma-3", slug: "cold-war-rearmed-iii", name: "CWR III" },
    { gameSlug: "arma-3", slug: "other", name: "Other" },
    { gameSlug: "minecraft", slug: "java", name: "Java" },
    { gameSlug: "grand-theft-auto-v", slug: "fivem", name: "FiveM" },
  ], new Map([["arma-3", "Arma 3"], ["star-wars-dark-forces-remaster", "Dark Forces"], ["minecraft", "Minecraft"]]),
  ["arma-3", "minecraft-java"]);
  expect([...rows]).toEqual([
    ["star-wars-dark-forces-remaster:co-op-edition", "Dark Forces · Co-op Edition"],
    ["arma-3:cold-war-rearmed-iii", "Arma 3 · CWR III"],
  ]);
});

describe("admin recipe availability", () => {
  it("recognizes agent-only staging, including a recipe missing its executable", () => {
    expect(overviewRecipeStatus(false, { installed: false, ready: false })).toEqual({
      hasRecipe: true, installed: false, ready: false, archived: false,
    });
    expect(overviewRecipeStatus(false, { installed: true, ready: true }).ready).toBe(true);
    expect(overviewRecipeStatus(false, undefined, true).hasRecipe).toBe(false);
  });
  it("offers restore only for an available offline master", () => {
    expect(overviewRecipeStatus(true, { installed: false, ready: true, storage: "rogly" }).archived).toBe(true);
    expect(overviewRecipeStatus(true, { installed: false, ready: false, storage: "rogly" }).archived).toBe(false);
    expect(overviewRecipeStatus(true, { installed: true, ready: true, storage: "rogly" }).archived).toBe(false);
  });
});

describe("dedicatedOverviewSlugs", () => {
  it("marks Battlefield Anthology for the database-backed VPS testing inventory", () => {
    expect(dedicatedOverviewSlugs([], {}, {}, ["battlefield-1942-anthology"]))
      .toContain("battlefield-1942-anthology");
  });
  it("includes Dedicated-only recipes even when their catalog games are unpublished", () => {
    expect(dedicatedOverviewSlugs(
      ["openra"],
      { openra: { installed: true }, "core-keeper": { installed: false }, terraria: { installed: true } },
      { rvgl: "re-volt-rvgl" }
    )).toEqual(["core-keeper", "openra", "terraria"]);
  });

  it("does not duplicate recipe aliases", () => {
    expect(dedicatedOverviewSlugs(
      ["morrowind"],
      { morrowind: {}, tes3mp: {} },
      { tes3mp: "morrowind" }
    )).toEqual(["morrowind"]);
  });

  it("includes catalog-only dedicated games and collapses legacy Counter-Strike 2 names", () => {
    expect(dedicatedOverviewSlugs(
      ["counter-strike-2"],
      { counterstrike2: { installed: true }, csgo: { installed: true } },
      { counterstrike2: "counter-strike-2", csgo: "counter-strike-2" },
      ["factorio", "counterstrike2", "csgo"]
    )).toEqual(["counter-strike-2", "factorio"]);
  });

  it("lists the hostable Quake II Original edition without a phantom Enhanced recipe", () => {
    expect(dedicatedOverviewSlugs(
      ["quake-ii-original"],
      { "quake-ii-original": { installed: true }, "quake-ii-enhanced": { installed: false } },
      {},
      ["quake-ii-enhanced"]
    )).toEqual(["quake-ii-original"]);
  });
});
