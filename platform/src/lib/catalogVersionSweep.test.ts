import { describe, expect, it } from "vitest";
import { catalogVersionSlot, currentVersionSlot, VERSION_SWEEP_SLOTS } from "./catalogVersionSweep";
import { readFileSync } from "node:fs";

describe("catalog version sweep", () => {
  it("assigns each game, edition, and mod a stable daily slot", () => {
    const entries = [
      ["game", "red-eclipse"],
      ["edition", "star-wars-jedi-knight-ii:jk2mv"],
      ["mod", "flightgear-boeing-777"],
    ] as const;
    for (const [kind, key] of entries) {
      const slot = catalogVersionSlot(kind, key);
      expect(slot).toBeGreaterThanOrEqual(0);
      expect(slot).toBeLessThan(VERSION_SWEEP_SLOTS);
      expect(catalogVersionSlot(kind, key)).toBe(slot);
      expect(Array.from({ length: VERSION_SWEEP_SLOTS }, (_, n) => currentVersionSlot(n * 300_000)).filter(value => value === slot)).toHaveLength(1);
    }
  });

  it("the deployed cron visits every slot and each catalog kind uses it", () => {
    const config = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8")) as { crons: { path: string; schedule: string }[] };
    expect(config.crons.find(row => row.path === "/api/cron/catalog-versions")?.schedule).toBe("*/5 * * * *");
    const route = readFileSync(new URL("../app/api/cron/catalog-versions/route.ts", import.meta.url), "utf8");
    for (const kind of ["game", "edition", "mod"]) expect(route).toContain(`catalogVersionSlot("${kind}",`);
  });
});
