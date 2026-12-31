import { afterEach, expect, it, vi } from "vitest";
import type { Game } from "../data/types";
import type { Edition } from "../editionTypes";
import { isScreenshotCandidate } from "../mediaImageFilter";
import { mediaRows } from "../integrations/media";
import { projectEditionArtwork, type RecordLink } from "./linked";
import { reviewedSource } from "./reviewedMedia";
import { eligibleShots, layoutFor } from "./selection";
import projects from "./projectGalleries.json";
import records from "./links.json";

afterEach(() => vi.unstubAllEnvs());

it.each(Object.entries(projects))("only applies to the reviewed gallery for %s", (build, row) => {
  const [gameSlug, slug] = build.split("/");
  const parent = { slug: gameSlug, status: "published" } as Game;
  const ctx = { slug, id: row.id, status: "active", visibility: "public" };
  const edition = { ...ctx, gameSlug, name: row.title, links: { website: row.product },
    branding: { heroImage: row.cover, screenshots: row.original.slice() } } as Edition;
  const original = { build, product: row.product, title: row.title, cover: row.cover, shots: row.original.slice() };
  const preview = reviewedSource(original, ctx);
  const projected = projectEditionArtwork(parent, edition);
  const replacement = "replacementCover" in row ? row.replacementCover : undefined;
  expect(preview.shots).toEqual(replacement ? row.screenshots : [...row.original, ...row.screenshots]);
  expect(preview.cover).toBe(replacement ?? row.cover);
  expect(new Set(row.screenshots).size).toBe(row.screenshots.length);
  expect(row.screenshots.some(url => (row.original as string[]).includes(url))).toBe(false);
  if (replacement) {
    expect(row.screenshots).toHaveLength(row.original.length);
    expect(row.screenshots[0]).toBe(replacement);
    expect(projected.branding.heroImage).toBe(replacement);
    expect(projected.branding.screenshots).toEqual(row.screenshots);
    expect(projected.branding.screenshots).not.toBe(row.screenshots);
    const edited = { ...original, shots: row.original.slice() };
    edited.shots[edited.shots.length - 1] = "/last-slot-edited.jpg";
    expect(reviewedSource(edited, ctx)).toBe(edited);
    const reordered = { ...original, shots: row.original.slice().reverse() };
    expect(reviewedSource(reordered, ctx)).toBe(reordered);
  }
  // Some existing slots already have a reviewed CDN correction.
  const record: RecordLink | undefined = (records as Record<string, RecordLink>)[build];
  const expected = preview.shots?.slice();
  for (const fix of record?.screenshotRepairs ?? []) {
    if (expected && expected[fix.index] === fix.original) expected[fix.index] = fix.url;
  }
  expect(projected.branding.screenshots).toEqual(expected);
  expect(edition.branding.screenshots).toEqual(row.original);
  expect(projectEditionArtwork(parent, projected)).toEqual(projected);
  const stills = replacement ? row.screenshots.slice(1) : row.screenshots;
  expect(mediaRows(parent, [projected])[1].count).toBeGreaterThanOrEqual(stills.length);
  expect(eligibleShots({ ...preview, shots: row.screenshots })).toEqual(stills);
  for (const url of [...row.sources, ...row.screenshots]) {
    const u = new URL(url);
    expect(u.protocol).toBe("https:");
    expect(u.username + u.password + u.port + u.hash).toBe("");
  }
  const wide = stills[0];
  expect(projectEditionArtwork(parent, { ...edition, mediaLayout: layoutFor(preview, wide) }).linkedArt?.wide).toBe(wide);
  for (const change of [{ product: "" }, { title: "Renamed" }, { build: "other/game" },
    { cover: "/custom.webp" }, { shots: ["/saved.webp"] }]) {
    const updated = { ...original, ...change };
    expect(reviewedSource(updated, ctx)).toBe(updated);
  }
  for (const change of [{ id: "different" }, { status: "archived" }, { visibility: "hidden" }]) {
    expect(reviewedSource(original, { ...ctx, ...change })).toBe(original);
  }
  expect(projectEditionArtwork(parent, { ...edition, virtual: true }).branding).toBe(edition.branding);
  expect(projectEditionArtwork({ ...parent, status: "testing" }, edition).branding).toBe(edition.branding);
  vi.stubEnv("PLAYBOUND_WIDE_ART", "0");
  expect(projectEditionArtwork(parent, edition)).toBe(edition);
});

it("narrows the Flathub namespace exception to actual screenshot files", () => {
  const url = projects["caesar-3/julius"].screenshots[0];
  expect(isScreenshotCandidate(url)).toBe(true);
  expect(isScreenshotCandidate(url, { width: 1 })).toBe(false);
  for (const invalid of [url.replace("dl.flathub.org", "example.com"),
    url.replace("screenshots", "icons"), url.replace("image-1_orig", "logo"), url + "?tag=/pixel.png"]) {
    expect(isScreenshotCandidate(invalid)).toBe(false);
  }
});
