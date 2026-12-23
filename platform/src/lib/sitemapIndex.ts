import { OPEN_PATHS } from "@/lib/searchRelease";
import { SITE_URL } from "./site";

export const SITEMAP_SECTIONS = ["pages", "games", "editions", "mods", "gear", "developers"] as const;
export type SitemapSection = (typeof SITEMAP_SECTIONS)[number];

export function isSitemapSection(value: string): value is SitemapSection {
  return (SITEMAP_SECTIONS as readonly string[]).includes(value);
}

const SECTION_OF_PATH: [RegExp, SitemapSection][] = [
  [/^\/games\/[^/]+\/editions\/|^\/play-with-friends\/./, "editions"],
  [/^\/games\//, "games"],
  [/^\/(mods|mod-authors)\/./, "mods"],
  [/^\/gear\/./, "gear"],
  [/^\/developers\/./, "developers"],
];

/** Sections with at least one page open to search. An empty one would only be noise in Search Console. */
export const OPEN_SITEMAP_SECTIONS = SITEMAP_SECTIONS.filter((section) =>
  [...OPEN_PATHS].some((path) => (SECTION_OF_PATH.find(([pattern]) => pattern.test(path))?.[1] ?? "pages") === section),
);

export function renderSitemapIndex(): string {
  const rows = OPEN_SITEMAP_SECTIONS.map((section) => `<sitemap><loc>${SITE_URL}/sitemaps/${section}.xml</loc></sitemap>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${rows.join("")}</sitemapindex>\n`;
}
