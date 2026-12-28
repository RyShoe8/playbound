import { canOptimizeImage } from "@/lib/imageHosts";

export type ArtworkRow = {
  gameSlug: string;
  editionSlug?: string;
  title: string;
  kind: "Game" | "Edition" | "Virtual edition" | "Fallback edition";
  public: boolean;
  status: string;
  editor: string;
  cover: string | null;
  wide: string | null;
  source: "Edition art" | "Game cover" | "Screenshot" | "Inherited" | "Missing" | "Catalog fallback";
  storedCover: string | null;
  firstShot: string | null;
  installs: number;
};

export type Measurement = { width: number; height: number } | { error: "Load failed" | "Timed out" };
export type Measurements = Record<string, Measurement>;

export function cropSize(width: number, height: number, across: number, down: number) {
  return {
    width: Math.min(width, Math.floor((height * across) / down)),
    height: Math.min(height, Math.floor((width * down) / across)),
  };
}

export function cropQuality(width: number, height: number) {
  const lines = cropSize(width, height, 16, 9).height;
  return {
    lines,
    quality:
      lines >= 1440 ? "1440p or higher" : lines >= 1080 ? "Full HD" : lines >= 720 ? "720p" : "Below 720p",
  };
}

export function canMeasure(src: string) {
  // Keep third-party sites, API paths and signed URLs out of automatic batches.
  try {
    if (!src || /[\\\s]/.test(src)) return false;
    const url = new URL(src, "https://playbound.invalid");
    if (url.port || url.username || url.password || url.search || url.hash || /%2f|%5c/i.test(url.pathname))
      return false;
    if (src.startsWith("/") && !src.startsWith("//"))
      return /^\/(games|editions|images|uploads|media)\//.test(url.pathname);
    return /^https:\/\//i.test(src) && canOptimizeImage(src);
  } catch {
    return false;
  }
}

export function artworkCheck(src: string | null, role: "wide" | "cover", sizes: Measurements) {
  if (!src) return "Missing";
  const value = Object.hasOwn(sizes, src) ? sizes[src] : null;
  if (!value) return canMeasure(src) ? "Unchecked" : "Manual review";
  if ("error" in value) return value.error;
  const { width, height } = value;
  if (role === "cover") return width >= 1200 && height >= 1800 ? "Poster size" : "Below poster target";
  const { lines, quality } = cropQuality(width, height);
  return lines >= 1440 ? "Wide target" : quality;
}

export function reviewBatch(rows: ArtworkRow[], sizes: Measurements) {
  const urls = new Set<string>();
  for (const row of rows) {
    for (const src of [row.wide, row.cover]) {
      if (src && !Object.hasOwn(sizes, src) && canMeasure(src)) urls.add(src);
      if (urls.size === 8) return [...urls];
    }
  }
  return [...urls];
}
