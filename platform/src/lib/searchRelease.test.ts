import { describe, expect, it } from "vitest";
import { HOSTING_TO_IMPROVE, OPEN_PATHS, isOpenToSearch } from "./searchRelease";
import { pageMetadata } from "./seo";

const robotsFor = (path: string) => pageMetadata({ title: "Page", description: "A page.", path }).robots;

describe("search release", () => {
  it("opens listed pages and holds everything else", () => {
    for (const path of ["/", "/hosting", "/games/openra", "/compare/mindustry-vs-factorio"]) {
      expect(isOpenToSearch(path)).toBe(true);
      expect(robotsFor(path)).toBeUndefined();
    }
    for (const path of ["/games/a-new-game", "/games/openra/editions/combined-arms", "/mods/x", "/guides", "/hosting/basic"]) {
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

  it("keeps hosting pages that need work out until they are moved", () => {
    expect(HOSTING_TO_IMPROVE.filter((slug) => OPEN_PATHS.has(`/hosting/${slug}`))).toEqual([]);
  });
});
