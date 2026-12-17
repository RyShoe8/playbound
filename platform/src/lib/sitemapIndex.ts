import { SITE_URL } from "./site";

export const SITEMAP_SECTIONS = ["pages", "games", "editions", "mods", "gear", "developers"] as const;
export type SitemapSection = (typeof SITEMAP_SECTIONS)[number];

export function isSitemapSection(value: string): value is SitemapSection {
  return (SITEMAP_SECTIONS as readonly string[]).includes(value);
}

export function renderSitemapIndex(): string {
  const rows = SITEMAP_SECTIONS.map((section) => `<sitemap><loc>${SITE_URL}/sitemaps/${section}.xml</loc></sitemap>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${rows.join("")}</sitemapindex>\n`;
}
