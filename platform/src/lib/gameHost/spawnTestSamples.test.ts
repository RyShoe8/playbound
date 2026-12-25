import { describe, expect, it } from "vitest";
import { startupSamples, lastStartupReading } from "./spawnTestSamples";

const measured = { ok: true, resources: {
  rssBytes: 256 * 1024 * 1024, cpuCores: 0.12, sampleIntervalMs: 1500,
  processCount: 2, scope: "process-group",
} };

describe("spawn-test resource samples", () => {
  it("shows valid VPS startup readings without treating failed or incomplete tests as measurements", () => {
    expect(lastStartupReading({ ok: true, at: "2026-09-30T12:00:00Z", resources: {
      cpuCores: 0.12, rssBytes: 100_000_000,
    } })).toEqual({ cpuCores: 0.12, ramBytes: 100_000_000, at: "2026-09-30T12:00:00Z" });
    expect(lastStartupReading({ ok: false, at: "2026-09-30T12:00:00Z", resources: {
      cpuCores: 0.12, rssBytes: 100_000_000,
    } })).toBeNull();
    expect(lastStartupReading({ ok: true, at: "2026-09-30T12:00:00Z", resources: {
      cpuCores: null, rssBytes: 100_000_000,
    } })).toBeNull();
  });

  it("records only a successful single base-game test for the requested slug", () => {
    expect(startupSamples({ ...measured, gameSlug: "factorio" }, "factorio"))
      .toMatchObject([{ profileKey: "factorio:base", ramBytes: measured.resources.rssBytes,
        cpuCores: 0.12, players: null, phase: "startup", source: "audit",
        sampleIntervalMs: 1500, processCount: 2, scope: "process-group" }]);
    expect(startupSamples({ ...measured, gameSlug: "factorio" }, "barotrauma")).toEqual([]);
  });

  it("ignores failures, skipped games, aliases, and missing process measurements in a batch", () => {
    const samples = startupSamples({ ok: true, results: {
      factorio: measured,
      barotrauma: { ok: false, resources: measured.resources },
      necesse: { ...measured, skipped: true },
      openarena: { ok: true, resources: { rssBytes: 0, cpuCores: 0 } },
      "counter-strike-2": { ok: true, resources: { rssBytes: 1024, cpuCores: 0 } },
    } });
    expect(samples.map((sample) => sample.profileKey)).toEqual(["factorio:base", "counter-strike-2:base"]);
  });

  it("saves the successful members of a mixed batch without attributing them to a single request", () => {
    const batch = { ok: false, results: { factorio: measured, openra: { ok: false } } };
    expect(startupSamples(batch).map(s => s.profileKey)).toEqual(["factorio:base"]);
    expect(startupSamples(batch, "openra")).toEqual([]);
    expect(startupSamples({ ok: true, results: {
      openra: { ...measured, gameSlug: "factorio" },
      barotrauma: { ok: true, resources: { ...measured.resources, available: false } },
    } })).toEqual([]);
  });

  it.each([
    ["battlefield-1943-reborn", "battlefield-1943:reborn"],
    ["quake-ii-original", "quake-ii-enhanced:original"],
    ["open-fortress", "team-fortress-2:open-fortress"],
    ["minecraft-java", "minecraft:java"],
    ["openrct2", "rollercoaster-tycoon:openrct2"],
    ["ddnet", "teeworlds:ddnet"],
    ["rimworld-together", "rimworld:rimworld-together"],
    ["freedoom", "freedoom:zandronum"],
    ["re-volt-rvgl", "re-volt-rvgl:rvgl-online"],
    ["morrowind", "morrowind:tes3mp"],
    ["deus-ex-goty-edition", "deus-ex-goty-edition:playbound-hx-coop"],
    ["soldier-of-fortune-platinum-edition", "soldier-of-fortune-platinum-edition:base"],
    ["openra", "openra:base"],
  ])("assigns %s to %s only", (recipeSlug, profileKey) => {
    expect(startupSamples({ ...measured, gameSlug: recipeSlug }, recipeSlug))
      .toMatchObject([{ recipeSlug, profileKey, players: null, phase: "startup" }]);
  });
});
