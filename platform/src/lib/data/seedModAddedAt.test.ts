import { describe, it, expect } from "vitest";
import { jediOutcastMods } from "./jediOutcastMods";

/**
 * Seed mods have no database createdAt. "Newest Mods" on the web and launcher
 * home pages sorts by createdAt, so a seed batch without addedAt is treated as
 * the oldest content in the catalog and never shows up there.
 */
describe("seed mod addedAt", () => {
  it("dates the Jedi Outcast batch so it can appear in Newest Mods", () => {
    expect(jediOutcastMods.length).toBeGreaterThan(0);
    for (const mod of jediOutcastMods) {
      expect(Number.isFinite(Date.parse(mod.addedAt || "")), mod.slug).toBe(true);
    }
  });
});
