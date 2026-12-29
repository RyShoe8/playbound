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
  source:
    "Linked art" | "Edition art" | "Game cover" | "Screenshot" | "Inherited" | "Missing" | "Catalog fallback";
  linked?: ReturnType<typeof import("../artwork/linked").linkEvidence>;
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

export function canMeasure(src: string, linked = false) {
  // Keep third-party sites, API paths and signed URLs out of automatic batches.
  try {
    if (!src || /[\\\s]/.test(src)) return false;
    const url = new URL(src, "https://playbound.invalid");
    if (url.port || url.username || url.password || url.search || url.hash || /%2f|%5c/i.test(url.pathname))
      return false;
    if (src.startsWith("/") && !src.startsWith("//"))
      return /^\/(games|editions|images|uploads|media)\//.test(url.pathname);
    return /^https:\/\//i.test(src) && (linked || canOptimizeImage(src));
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

// The offline review gives the inventory a baseline. A live measurement
// (including a failed load) always takes precedence for the current URL.
export function measurement(row: ArtworkRow, role: "wide" | "cover", sizes: Measurements) {
  const src = row[role];
  if (!src) return;
  if (Object.hasOwn(sizes, src)) return sizes[src];
  const original = role === "wide" ? row.linked?.wide : row.linked?.poster;
  return original?.url === src ? original : undefined;
}

export function rowArtworkCheck(row: ArtworkRow, role: "wide" | "cover", sizes: Measurements) {
  const src = row[role];
  const value = measurement(row, role, sizes);
  return artworkCheck(src, role, src && value ? { [src]: value } : sizes);
}

export function reviewBatch(rows: ArtworkRow[], sizes: Measurements) {
  const urls = new Set<string>();
  for (const row of rows) {
    for (const src of [row.wide, row.cover]) {
      if (
        src &&
        !Object.hasOwn(sizes, src) &&
        canMeasure(src, row.linked?.wide?.url === src || row.linked?.poster?.url === src)
      )
        urls.add(src);
      if (urls.size === 8) return [...urls];
    }
  }
  return [...urls];
}

// Count rows, not slots. A single row using its own cover for both roles is
// not a duplicate, and hidden entries should not affect the public count.
export function repeatedArtwork(rows: ArtworkRow[]) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (!row.public) continue;
    for (const src of new Set([row.wide, row.cover])) {
      if (src) counts.set(src, (counts.get(src) || 0) + 1);
    }
  }
  return counts;
}

function csvCell(value: string | number | undefined | null) {
  let text = String(value ?? "");
  if (/^\s*[=+@\-]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export type ArtworkRole = "wide" | "cover";
export type ArtworkDecision = {
  gameSlug: string;
  editionSlug?: string;
  title: string;
  kind: ArtworkRow["kind"];
  role: ArtworkRole;
  original: string | null;
  dimensions?: Measurement;
  decision: "Keep" | "Replace" | "Needs source";
  permission: "Unverified" | "Confirmed" | "Restricted";
  source: string;
  notes: string;
  reviewedAt: string;
};
export type ArtworkDecisions = Record<string, ArtworkDecision>;

// A shared image does not imply a shared decision. A refreshed source, title
// or edition must be reviewed again, even when the filename is unchanged.
export function reviewKey(row: ArtworkRow, role: ArtworkRole) {
  return JSON.stringify([row.gameSlug, row.editionSlug, row.kind, row.editor, row.title,
    row.public, row.linked?.product, role, row[role]]);
}

// Use the same review baseline and live overrides as the on-screen filters.
export function artworkCsv(rows: ArtworkRow[], sizes: Measurements, decisions: ArtworkDecisions = {}) {
  const header = [
    "Game slug",
    "Edition slug",
    "Title",
    "Kind",
    "Status",
    "Game installs",
    "Source",
    "Product",
    "Wide check",
    "Wide width",
    "Wide height",
    "16x9 crop height",
    "Wide URL",
    "Poster check",
    "Cover width",
    "Cover height",
    "Cover URL",
    "Review path",
    ...["Wide", "Poster"].flatMap(label => ["decision", "permission", "source", "notes", "reviewed at"].map(field => label + " " + field)),
  ];
  const body = rows.map((row) => {
    const wide = measurement(row, "wide", sizes);
    const cover = measurement(row, "cover", sizes);
    const w = wide && "width" in wide ? wide : undefined;
    const c = cover && "width" in cover ? cover : undefined;
    return [
      row.gameSlug,
      row.editionSlug,
      row.title,
      row.kind,
      row.status,
      row.installs,
      row.linked?.source || row.source,
      row.linked?.product,
      rowArtworkCheck(row, "wide", sizes),
      w?.width,
      w?.height,
      w && cropQuality(w.width, w.height).lines,
      row.wide,
      rowArtworkCheck(row, "cover", sizes),
      c?.width,
      c?.height,
      row.cover,
      row.editor,
      ...(["wide", "cover"] as const).flatMap(role => {
        const review = decisions[reviewKey(row, role)];
        return [review?.decision, review?.permission, review?.source, review?.notes, review?.reviewedAt];
      }),
    ];
  });
  return "\uFEFF" + [header, ...body].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

// Unlinked art can be perfectly usable. Only rank evidence for the selected URLs.
export function artworkPriority(row: ArtworkRow, sizes: Measurements) {
  if (!row.public) return;
  if (!row.wide || !row.cover) return { rank: 0, reason: "Missing art" };
  const wide = measurement(row, "wide", sizes);
  const cover = measurement(row, "cover", sizes);
  if ((wide && "error" in wide) || (cover && "error" in cover))
    return { rank: 1, reason: "Recheck failed load" };
  if (wide && cropQuality(wide.width, wide.height).lines < 720)
    return { rank: 2, reason: "Below 720p" };
  if (row.source === "Inherited" && row.kind === "Edition")
    return { rank: 3, reason: "Check edition identity" };
  if (!wide || !cover) return { rank: 4, reason: "Check dimensions" };
  if (cropQuality(wide.width, wide.height).lines < 1080)
    return { rank: 5, reason: "Below 1080p" };
  if (cover.width < 1200 || cover.height < 1800) return { rank: 6, reason: "Small poster" };
}
