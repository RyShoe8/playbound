import { afterEach, expect, it, vi } from "vitest";
import type { Game } from "../data/types";
import type { Edition } from "../editionTypes";
import { gameArtwork, editionArtwork, linkEvidence, type Scene } from "./linked";
import scenes from "./scenes.json";
import links from "./links.json";

afterEach(() => vi.unstubAllEnvs());

const catalog: Record<string, Scene> = scenes;
const products: Record<string, { title: string; product?: string }> = links;

it.each(Object.keys(catalog))("keeps the reviewed scene tied to its original gallery for %s", key => {
  const row = catalog[key];
  const [slug, editionSlug] = key.split("/");
  const screenshots: string[] = [];
  const game = {
    slug, title: row.gameTitle, coverImage: row.gameCover, status: "published", screenshots,
    linkedArt: row.parentPoster && row.poster?.url !== row.gameCover ? { poster: row.poster?.url } : undefined,
  } as Game;
  const editionShots: string[] = [];
  const edition = {
    id: row.editionId, slug: editionSlug, gameSlug: slug, name: row.title,
    status: "active", visibility: "public", branding: { heroImage: row.editionCover, screenshots: editionShots },
  } as Edition;
  const shots = row.editionGallery ? editionShots : screenshots;
  if (row.index != null && row.wide) shots[row.index] = row.original || row.wide.url;
  if (row.posterIndex != null && row.poster) screenshots[row.posterIndex] = row.poster.url;
  const project = (parent = game, child = edition) => editionSlug ? editionArtwork(parent, child) : gameArtwork(parent);
  const art = project();
  const evidence = linkEvidence(slug, editionSlug, art);
  for (const role of ["wide", "poster", "logo"] as const) {
    const asset = row[role];
    if (!asset) continue;
    expect(art?.[role]).toBe(asset.url);
    expect(evidence?.[role]).toEqual(asset);
    expect(asset.width * asset.height).toBeGreaterThan(0);
    const url = new URL(asset.url);
    expect(url.protocol).toBe("https:");
    expect(url.username + url.password + url.hash + url.port).toBe("");
    expect(url.search).toMatch(/^(\?t=\d+)?$/);
    if (url.hostname.endsWith(".steamstatic.com")) {
      const product = row.editionGallery && (products[key]?.product || row.editionCover?.match(/\/apps\/(\d+)\//)?.[1]) || row.steamId;
      expect(url.pathname).toContain("/apps/" + product + "/");
    }
  }
  expect(project({ ...game, title: "Renamed" })?.scene).toBeUndefined();
  expect(project({ ...game, coverImage: row.gameCover + "#new" })?.scene).toBeUndefined();
  if (editionSlug) {
    expect(project(game, { ...edition, visibility: "hidden" })).toBeUndefined();
    expect(project(game, { ...edition, id: "new" })?.scene).toBeUndefined();
    expect(project(game, { ...edition, branding: { heroImage: "/custom.jpg" } })?.scene).toBeUndefined();
  }
  if (row.wide && row.index != null) {
    expect(art?.scene).toBe(row.editionGallery ? "edition" : "game");
    const original = shots[row.index];
    shots[row.index] = original + "#edited";
    expect(project()?.scene).toBeUndefined();
    shots[row.index] = original;
  }
  vi.stubEnv("PLAYBOUND_WIDE_ART", "0");
  expect(project()).toBeUndefined();
});
