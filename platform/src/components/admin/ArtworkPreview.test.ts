import { it, expect } from "vitest";
import {
  artworkCsv,
  reviewKey,
  artworkPriority,
  repeatedArtwork,
  artworkCheck,
  rowArtworkCheck,
  canMeasure,
  cropSize,
  reviewBatch,
  type ArtworkRow,
} from "@/lib/admin/artwork";
import { cropQuality, launchPreviewFit } from "./ArtworkPreview";
it("measures the usable crop instead of just the longest edge", () => {
  expect(cropSize(1920, 1080, 2, 3)).toEqual({ width: 720, height: 1080 });
  expect(cropSize(1200, 1800, 16, 9)).toEqual({ width: 1200, height: 675 });
  expect(cropQuality(1200, 1800).lines).toBe(675);
  expect(cropQuality(2560, 650).quality).toBe("Below 720p");
  expect(cropQuality(1920, 1080).quality).toBe("Full HD");
  expect(cropQuality(2560, 1440).lines).toBe(1440);
});

it("keeps untrusted, non-media and signed references out of measurement batches", () => {
  for (const link of [
    "javascript:void(0)",
    "//example.org/a.jpg",
    "/api/games/file",
    "/games/../api/file",
    "/games/%2Fapi",
    "/games/file?sig=private",
    "https://unknown.invalid/art.jpg",
    "https://u:p@cdn.cloudflare.steamstatic.com/a",
    "https://cdn.cloudflare.steamstatic.com:1234/a",
  ]) {
    expect(canMeasure(link)).toBe(false);
  }
  expect(canMeasure("/games/x.jpg")).toBe(true);
  expect(canMeasure("https://cdn.cloudflare.steamstatic.com/a")).toBe(true);
});
it("checks each distinct candidate once and stops after eight images", () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({
    cover: "/games/shared.png",
    wide: "/games/" + i,
  })) as ArtworkRow[];
  expect(reviewBatch(rows, { "/games/0": { error: "Load failed" } })).toEqual([
    "/games/shared.png",
    ...Array.from({ length: 7 }, (_, i) => "/games/" + (i + 1)),
  ]);
});
it("reports missing, failed, manual and unmeasured sources separately from crop quality", () => {
  const src = "/games/hero.png";
  expect(artworkCheck(null, "cover", {})).toBe("Missing");
  expect(artworkCheck(src, "wide", {})).toBe("Unchecked");
  expect(artworkCheck("https://unknown.invalid/a", "wide", {})).toBe("Manual review");
  expect(artworkCheck(src, "wide", { [src]: { error: "Load failed" } })).toBe("Load failed");
  const poster = { [src]: { width: 1200, height: 1800 } };
  expect(artworkCheck(src, "wide", poster)).toBe("Below 720p");
  expect(artworkCheck(src, "cover", poster)).toBe("Poster size");
  expect(artworkCheck(src, "wide", { [src]: { width: 2560, height: 1440 } })).toBe("Wide target");
});

it("uses verified measurements for filters and export until the live URL is checked", () => {
  const wide = "https://project.example/scene.jpg";
  const row = {
    wide,
    linked: { source: "Project", wide: { url: wide, width: 1920, height: 1080 } },
  } as ArtworkRow;
  expect(rowArtworkCheck(row, "wide", {})).toBe("Full HD");
  expect(reviewBatch([row], {})).toEqual([wide]);
  expect(rowArtworkCheck(row, "wide", { [wide]: { error: "Load failed" } })).toBe("Load failed");
  expect(rowArtworkCheck({ ...row, wide: wide + "x" }, "wide", {})).toBe("Manual review");
  expect(reviewBatch([{ ...row, wide: wide + "x" }], {})).toEqual([]);
});

it("counts shared posters once per public entry and exports the matching crop with escaped titles", () => {
  const row = {
    gameSlug: "one",
    title: '=SUM(1,2) "Blue"',
    public: true,
    wide: "/games/x",
    cover: "/games/x",
  } as ArtworkRow;
  const rows = [row, { ...row, wide: null, gameSlug: "two" }, { ...row, public: false }];
  expect(repeatedArtwork(rows).get("/games/x")).toBe(2);
  const csv = artworkCsv([row], { "/games/x": { width: 3840, height: 1240 } });
  expect(csv).toContain(`"'=SUM(1,2) ""Blue"""`);
  expect(csv).toContain('"Full HD","3840","1240","1240"');
  expect(csv).not.toContain("two");
});

it("triages current public art before inherited and unmeasured images", () => {
  const row = { public: true, wide: "/games/a", cover: "/games/b", kind: "Edition", source: "Inherited" } as ArtworkRow;
  expect(artworkPriority({ ...row, public: false }, {})).toBeUndefined();
  expect(artworkPriority({ ...row, cover: null }, {})?.rank).toBe(0);
  expect(artworkPriority(row, { "/games/a": { error: "Timed out" } })?.rank).toBe(1);
  expect(artworkPriority(row, { "/games/a": { width: 1920, height: 620 } })?.rank).toBe(2);
  expect(artworkPriority(row, {})?.rank).toBe(3);
  expect(artworkPriority({ ...row, kind: "Virtual edition" }, {})?.rank).toBe(4);
});

it("scopes reviews to an exact entry, artwork role and original source", () => {
  const row = { gameSlug: "game", title: "Title", wide: "/a", cover: "/a", kind: "Game" } as ArtworkRow;
  const key = reviewKey(row, "wide");
  expect(reviewKey(row, "cover")).not.toEqual(key);
  for (const change of [{ editionSlug: "edition" }, { title: "Next" }, { wide: "/a?v=2" }, { wide: null }])
    expect(reviewKey({ ...row, ...change }, "wide")).not.toEqual(key);
});

it("keeps the selected panorama, project title and portrait intact in launch previews", () => {
  for (const [w, h] of [[1920, 620], [1055, 780], [1536, 1024], [600, 900]])
    expect(launchPreviewFit(w, h)).toBe(true);
  for (const [w, h] of [[1920, 1080], [1550, 1000], [2400, 1000]])
    expect(launchPreviewFit(w, h)).toBe(false);
});
