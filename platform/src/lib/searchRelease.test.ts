import { describe, expect, it } from "vitest";
import { GAME_HOSTING_COPY, PLAN_COPY } from "./dedicatedHosting/hostingCopy";
import { OPEN_PATHS, isOpenToSearch } from "./searchRelease";
import { pageMetadata } from "./seo";

const robotsFor = (path: string) => pageMetadata({ title: "Page", description: "A page.", path }).robots;

describe("search release", () => {
  it("opens listed pages and holds everything else", () => {
    for (const path of ["/", "/hosting", "/games/openra", "/compare/mindustry-vs-factorio"]) {
      expect(isOpenToSearch(path)).toBe(true);
      expect(robotsFor(path)).toBeUndefined();
    }
    for (const path of ["/games/a-new-game", "/games/openra/editions/combined-arms", "/mods/x", "/guides", "/hosting/terraria"]) {
      expect(isOpenToSearch(path)).toBe(false);
      expect(robotsFor(path)).toEqual({ index: false, follow: true });
    }
  });

  it("reads full URLs, trailing slashes and query strings", () => {
    expect(isOpenToSearch("https://playbound.club")).toBe(true);
    expect(isOpenToSearch("https://playbound.club/games/openra/?tab=mods")).toBe(true);
  });

  it("lets a page keep its own noIndex", () => {
    expect(pageMetadata({ title: "Page", description: "A page.", path: "/about", noIndex: true }).robots).toEqual({ index: false, follow: true });
  });

  it("opens exactly the hosting pages that have their own text", () => {
    const open = [...OPEN_PATHS].filter((path) => path.startsWith("/hosting/")).map((path) => path.slice(9)).sort();
    expect(open).toEqual([...Object.keys(PLAN_COPY), ...Object.keys(GAME_HOSTING_COPY)].sort());
  });
});
