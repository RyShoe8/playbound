import { describe, expect, it } from "vitest";
import { getServerSettingProfile } from "@/lib/serverControl/settings";
import { rentalPlayerLimit } from "@/lib/gameHost/playerLimits";
import { htmlLength } from "@/lib/seo";
import { isOpenToSearch } from "@/lib/searchRelease";
import { GAME_HOSTING_COPY, PLAN_COPY } from "./hostingCopy";
import { planForProfile } from "./planFit";
import { addedOptions } from "./publicLineup";

const games = Object.entries(GAME_HOSTING_COPY);
const pages = [...games, ...Object.entries(PLAN_COPY)];

/** Every sentence of eight words or more, so shared phrases show up and "It is free." does not. */
const sentences = (copy: object) =>
  JSON.stringify(copy).split(/[".?!]+/).map((s) => s.trim()).filter((s) => s.split(/\s+/).length >= 8);

describe("hosting page text", () => {
  it("fits a search result", () => {
    for (const [slug, copy] of pages) expect(htmlLength(copy.description), slug).toBeLessThanOrEqual(156);
  });

  it("shares no sentence between pages", () => {
    const seen = new Map<string, string>();
    for (const [slug, copy] of pages)
      for (const sentence of new Set(sentences(copy))) {
        expect(seen.get(sentence), `"${sentence}" on ${slug}`).toBeUndefined();
        seen.set(sentence, slug);
      }
  });

  it("links only to other open pages", () => {
    for (const [slug, copy] of games) {
      expect(copy.related).toHaveLength(5);
      expect(copy.related).not.toContain(slug);
      for (const other of copy.related) expect(isOpenToSearch(`/hosting/${other}`), other).toBe(true);
      if (copy.read) expect(isOpenToSearch(copy.read.href)).toBe(true);
    }
  });

  it("keeps the facts it states in step with the servers", () => {
    const count = (slug: string, key: string, edition?: string) =>
      (getServerSettingProfile(slug, edition)?.settings.find((s) => s.key === key) as { options?: unknown[] } | undefined)?.options?.length;
    for (const slug of ["0ad", "supertuxkart", "bombsquad", "warzone-2100"]) expect(rentalPlayerLimit(`${slug}:base`)).toBe(8);
    expect(rentalPlayerLimit("quake-ii-enhanced:original")).toBe(16);
    expect(count("0ad", "map")).toBe(4);
    expect(count("medal-of-honor-allied-assault", "map")).toBe(7);
    expect(count("battlefield-1942-anthology", "map")).toBe(16);
    expect(count("quake-ii-enhanced", "map", "original")).toBe(8);
    expect(count("unvanquished", "map")).toBe(5);
    expect(count("xonotic", "gametype")).toBe(7);
    expect(count("openarena", "g_gametype")).toBe(7);
    expect(count("supertuxkart", "mode")).toBe(7);
    expect(getServerSettingProfile("xonotic")?.maps?.options).toHaveLength(29);
    expect(getServerSettingProfile("openarena")?.maps?.options.length).toBeGreaterThan(70);
    for (const slug of ["xonotic", "veloren", "supertuxkart", "unvanquished"]) expect(planForProfile(`${slug}:base`)).toBe("extreme");
  });
});

describe("addedOptions", () => {
  const option = (slug: string) => ({ slug, name: slug || "Base game", min: 2, max: 8 });
  const game = (gameSlug: string, slugs: string[]) =>
    ({ gameSlug, title: gameSlug, hasBase: slugs.includes(""), editions: slugs.filter(Boolean), options: slugs.map(option) });

  it("lists new games whole and known games by their new versions", () => {
    const added = addedOptions([game("a", [""]), game("b", ["", "x"]), game("c", [""])], [game("a", [""]), game("b", ["x"])]);
    expect(added.map((g) => [g.gameSlug, g.options!.map((o) => o.slug), g.editions])).toEqual([["b", [""], []], ["c", [""], []]]);
  });
});
