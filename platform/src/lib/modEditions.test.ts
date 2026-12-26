import { describe, expect, it } from "vitest";
import { matchingEdition, type PublicEditionIndex } from "./modEditions";

const editions: PublicEditionIndex = new Map<string, [string, string][]>([
  ["morrowind", [["tamriel-rebuilt", "Tamriel Rebuilt"]]],
  ["openra", [["ra2", "Romanov’s Vengeance (Red Alert 2)"]]],
  ["deus-ex-goty-edition", [["hx-coop", "Deus Ex HX"]]],
]);
const match = (baseGameSlug: string, slug: string, title = slug) =>
  matchingEdition({ baseGameSlug, slug, title }, editions);

describe("projects also available as public editions", () => {
  it("matches an exact project ID or full title on the same game", () => {
    expect(match("morrowind", "morrowind-tamriel-rebuilt")).toBe("tamriel-rebuilt");
    expect(match("morrowind", "legacy-tr", "TAMRIEL — Rebuilt")).toBe("tamriel-rebuilt");
    expect(match("another-game", "tamriel-rebuilt", "Tamriel Rebuilt")).toBeUndefined();
    expect(match("morrowind", "morrowind-tamriel-rebuilt-patch", "Tamriel Rebuilt Patch")).toBeUndefined();
  });
  it("resolves legacy names and protects unrelated projects with colliding IDs", () => {
    expect(match("deus-ex", "deus-ex-hx")).toBe("hx-coop");
    expect(match("openra", "openra-romanovs-vengeance")).toBe("ra2");
    expect(match("openra", "openra-ra2", "Red Alert 2")).toBeUndefined();
    expect(match("luanti", "luanti-mineclone")).toBeUndefined();
  });
});
