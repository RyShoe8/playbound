import { afterEach, expect, it, vi } from "vitest";
import type { Game } from "../data/types";
import type { Edition } from "../editionTypes";
import { mediaRows } from "../integrations/media";
import { isScreenshotCandidate } from "../mediaImageFilter";
import { projectGameArtwork, projectEditionArtwork } from "./linked";
import stills from "./reviewedStills.json";
import reviewed from "./reviewedMedia.json";

afterEach(() => vi.unstubAllEnvs());
const slug = "risk-of-rain-2";
const base = reviewed.games[slug];
const game = { slug, title: base.title, status: "published", steamAppId: "632360",
  coverImage: base.cover.from, screenshots: base.gallery.from } as Game;
const expansion = reviewed.editions["risk-of-rain-2/alloyed-collective"];
const edition = { slug: "alloyed-collective", gameSlug: slug, id: expansion.id,
  name: expansion.title, status: "active", visibility: "public", branding: { screenshots: [] } } as unknown as Edition;

it("separates the expansion from the base without changing the stored images or losing either card", () => {
  const main = projectGameArtwork(game);
  const dlc = projectEditionArtwork(main, edition);
  for (const url of [main.coverImage, main.linkedArt?.wide, ...main.screenshots!]) {
    expect(url).toContain("/apps/632360/");
  }
  for (const url of [dlc.branding.heroImage, dlc.linkedArt?.wide, ...dlc.branding.screenshots!]) {
    expect(url).toContain("/apps/2781620/");
  }
  expect(game.coverImage).toBe(base.cover.from);
  expect(edition.branding.screenshots).toEqual([]);
  expect(projectGameArtwork(main)).toEqual(main);
  expect(projectEditionArtwork(main, dlc)).toEqual(dlc);
  expect(mediaRows(main, [dlc]).map(r => r.count)).toEqual([6, 10]);
});

it("keeps a custom cover, reordered gallery, private edition and changed build intact", () => {
  const edited = { ...game, coverImage: "/manual.webp", screenshots: [...game.screenshots!].reverse() };
  expect(projectGameArtwork(edited)).toMatchObject(edited);
  for (const change of [{ id: "different" }, { virtual: true }, { visibility: "hidden" },
    { branding: { screenshots: ["manual"] } }, { installConfig: { steam: { appId: "888" } } }]) {
    const prior = { ...edition, ...change } as Edition;
    expect(projectEditionArtwork(game, prior).branding).toBe(prior.branding);
  }
  vi.stubEnv("PLAYBOUND_WIDE_ART", "0");
  expect(projectGameArtwork(game)).toBe(game);
  expect(projectEditionArtwork(game, edition)).toBe(edition);
});

it("repairs an exact unavailable slot and respects replacements, reordering and existing copies", () => {
  const { title, product, replace: [fix] } = reviewed.games.openttd;
  const current = { ...game, slug: "openttd", title, steamAppId: product, screenshots: ["/first", fix.from] };
  expect(projectGameArtwork(current).screenshots).toEqual(["/first", fix.to]);
  for (const screenshots of [[fix.from, "/first"], ["/first", "/custom"], [fix.to, fix.from]]) {
    expect(projectGameArtwork({ ...current, screenshots }).screenshots).toEqual(screenshots);
  }
  expect(projectGameArtwork({ ...current, status: "testing" }).screenshots).toBe(current.screenshots);
});

it("accepts a gallery shot under a pixel-art slug and still excludes trackers, icons and tiny images", () => {
  const dir = "https://mt8u2b96lweefbpb.public.blob.vercel-storage.com/games/shattered-pixel-dungeon/";
  expect(isScreenshotCandidate(dir + "shot-1786803221634.webp")).toBe(true);
  for (const file of ["pixel.gif", "shot-pixel.webp", "shot-logo.png", "shot-32x32.webp"]) {
    expect(isScreenshotCandidate(dir + file)).toBe(false);
  }
  expect(isScreenshotCandidate(dir + "shot-123.webp", {width:1,height:1})).toBe(false);
  expect(isScreenshotCandidate("https://example.org/pixel/shot-123.webp")).toBe(false);
});

it("retains an edition’s clips and grid logo while only showing the matching gameplay in its banner", () => {
  const row = reviewed.editions["openra/combined-arms"];
  const parent = { ...game, slug: "openra", title: "OpenRA",
    coverImage: "https://mt8u2b96lweefbpb.public.blob.vercel-storage.com/games/openra/cover-1786820561186.webp" };
  const ed = { ...edition, gameSlug: parent.slug, slug: "combined-arms", name: row.title, id: row.id,
    links: { github: row.product }, branding: { screenshots: row.original } } as Edition;
  const visible = projectEditionArtwork(parent, ed);
  expect(visible.branding.screenshots).toEqual([...row.original, ...row.screenshots]);
  expect(visible.linkedArt?.wide).toBe(row.screenshots[0]);
  expect(mediaRows(parent, [visible])[1]).toMatchObject({ count: 2, card: visible.linkedArt?.logo });
  expect(projectEditionArtwork(parent, visible)).toEqual(visible);
  expect(projectEditionArtwork(parent, { ...ed, branding: { screenshots: [] } }).linkedArt?.wide).toBeUndefined();
});

it("counts distinct reviewed single-frame GIFs once and ignores unknown animation", () => {
  const screenshots = [...stills, stills[0], "https://example.org/animated.gif"];
  expect(mediaRows({ ...game, screenshots }, [])[0].count).toBe(4);
});
