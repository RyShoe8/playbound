import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock("@/lib/catalog", () => ({ listGames: async () => [{ slug: "openra" }] }));
vi.mock("@/lib/editions", () => ({
  listAllPublicEditions: async () => [
    { gameSlug: "openra", slug: "generated", virtual: true, visibility: "public", status: "active" },
    { gameSlug: "openra", slug: "official", virtual: false, visibility: "public", status: "active" },
    { gameSlug: "openra", slug: "combined-arms", virtual: false, visibility: "public", status: "active" },
    { gameSlug: "openra", slug: "private", virtual: false, visibility: "unlisted", status: "active" },
    { gameSlug: "openra", slug: "retired", virtual: false, visibility: "public", status: "archived" },
    { gameSlug: "hidden-game", slug: "edition", virtual: false, visibility: "public", status: "active" },
  ],
}));
vi.mock("@/lib/mods", () => ({ listMods: async () => [
  { slug: "openra-combined-arms", baseGameSlug: "openra" },
  { slug: "hidden-mod", baseGameSlug: "hidden-game" },
  { slug: "unverified-package", baseGameSlug: "openra", sourceReviewStatus: "unverified" },
] }));
vi.mock("@/lib/gear", () => ({ listPublishedGear: async () => [
  { slug: "example-controller", category: "Controllers" },
] }));

import { buildReleasedSitemapSection, buildSitemapSection } from "./sitemapSections";

describe("catalog sitemap boundaries", () => {
  it("gives crawlers only the pages open to search", async () => {
    const paths = async (section: "games" | "editions" | "mods") =>
      (await buildReleasedSitemapSection(section)).map((entry) => new URL(entry.url).pathname);
    expect(await paths("editions")).toEqual([]);
    expect(await paths("mods")).toEqual([]);
  });

  it("indexes real editions, including a stored Official, but never generated copies", async () => {
    const entries = await buildSitemapSection("editions");
    expect(entries.map((entry) => new URL(entry.url).pathname).filter((path) => path.startsWith("/games/")))
      .toEqual(["/games/openra/editions/official", "/games/openra/editions/combined-arms"]);
  });

  it("keeps mod pages in their own section even when an edition covers the same project", async () => {
    const entries = await buildSitemapSection("mods");
    expect(entries.map((entry) => new URL(entry.url).pathname)).toEqual(["/mods/openra-combined-arms"]);
  });

  it("uses the same lowercase gear URLs for category and product pages", async () => {
    const entries = await buildSitemapSection("gear");
    expect(entries.map((entry) => new URL(entry.url).pathname))
      .toEqual(["/gear/controllers", "/gear/controllers/example-controller"]);
  });
});
