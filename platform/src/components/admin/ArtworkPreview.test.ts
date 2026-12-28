import { it, expect } from "vitest";
import { artworkCheck, canMeasure, cropSize, reviewBatch, type ArtworkRow } from "@/lib/admin/artwork";
import { cropQuality } from "./ArtworkPreview";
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
