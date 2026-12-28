/** Shared media links, Steam inference and deduplication for admin Refresh. */
import { isScreenshotCandidate } from "@/lib/mediaImageFilter";
import { mergeUniqueMediaUrls } from "@/lib/mediaDedupe";
import { collectVideosFromHtml, tryFetchPageMeta } from "@/lib/pageMeta";
import { normalizeVideoUrl } from "@/lib/mediaEmbed";
import { pickSteamAppEntry } from "@/lib/steamAppDetails";

;

export const MAX_SCREENSHOTS = 20;
export const MAX_VIDEOS = 10;

export interface GameMediaBundle {
  coverImage: string | null;
  screenshots: string[];
  videos: string[];
}

export function emptyGameMedia(): GameMediaBundle {
  return { coverImage: null, screenshots: [], videos: [] };
}

function toHttpsUrl(url: string): string {
  if (url.startsWith("http://")) return `https://${url.slice("http://".length)}`;
  return url;
}

/** Append/dedupe URLs by fingerprint; fill cover only if empty; clamp to payload limits. */
export function mergeGameMedia(
  existing: GameMediaBundle,
  incoming: GameMediaBundle
): GameMediaBundle {
  return {
    coverImage: existing.coverImage || incoming.coverImage || null,
    screenshots: mergeUniqueMediaUrls(
      existing.screenshots,
      incoming.screenshots,
      MAX_SCREENSHOTS
    ),
    videos: mergeUniqueMediaUrls(existing.videos, incoming.videos, MAX_VIDEOS),
  };
}

/**
 * Resolve a Steam app id from an explicit value, store URL, or Steam CDN media URL.
 */
export function inferSteamAppId(opts: {
  steamAppId?: string | null;
  website?: string | null;
  screenshots?: string[] | null;
  coverImage?: string | null;
}): string | null {
  const explicit = opts.steamAppId?.trim();
  if (explicit && /^\d+$/.test(explicit)) return explicit;

  const candidates = [
    opts.website,
    opts.coverImage,
    ...(opts.screenshots ?? []),
  ].filter((v): v is string => Boolean(v?.trim()));

  for (const c of candidates) {
    const store = c.match(/store\.steampowered\.com\/app\/(\d+)/i);
    if (store?.[1]) return store[1];
    const cdn = c.match(/\/steam\/apps\/(\d+)\//i);
    if (cdn?.[1]) return cdn[1];
  }
  return null;
}

type SteamMovie = {
  highlight?: boolean;
  mp4?: { max?: string; "480"?: string };
  webm?: { max?: string; "480"?: string };
  hls_h264?: string;
  hlsH264?: string;
};

function steamMovieUrl(movie: SteamMovie): string | null {
  const raw =
    movie.mp4?.max ||
    movie.mp4?.["480"] ||
    movie.webm?.max ||
    movie.webm?.["480"] ||
    movie.hls_h264 ||
    movie.hlsH264 ||
    null;
  return raw ? toHttpsUrl(raw) : null;
}

/** Pull cover/screenshots/videos from an already-fetched Steam appdetails payload. */
export function parseSteamStoreMedia(data: Record<string, unknown>): GameMediaBundle {
  const coverImage = data.header_image ? toHttpsUrl(String(data.header_image)) : null;
  const screenshots = Array.isArray(data.screenshots)
    ? (data.screenshots as { path_full?: string }[])
        .map((s) => (s.path_full ? toHttpsUrl(s.path_full) : null))
        .filter((u): u is string => Boolean(u))
        .slice(0, MAX_SCREENSHOTS)
    : [];

  const videos: string[] = [];
  if (Array.isArray(data.movies)) {
    const movies = [...(data.movies as SteamMovie[])].sort((a, b) => {
      const ah = a.highlight ? 0 : 1;
      const bh = b.highlight ? 0 : 1;
      return ah - bh;
    });
    for (const movie of movies) {
      const url = steamMovieUrl(movie);
      if (url && !videos.includes(url)) videos.push(url);
      if (videos.length >= MAX_VIDEOS) break;
    }
  }

  return { coverImage, screenshots, videos };
}

async function fetchSteamStorePageVideos(appId: string): Promise<string[]> {
  try {
    const storeUrl = `https://store.steampowered.com/app/${appId}`;
    const res = await fetch(storeUrl, {
      headers: {
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
        accept: "text/html",
        "accept-language": "en-US,en;q=0.9",
      },
      next: { revalidate: 0 },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    return collectVideosFromHtml(html, storeUrl).slice(0, MAX_VIDEOS);
  } catch {
    return [];
  }
}

/** Steam store gallery only (no editorial fields). */
export async function fetchSteamStoreMedia(appId: string): Promise<GameMediaBundle> {
  const res = await fetch(
    `https://store.steampowered.com/api/appdetails?appids=${appId}&l=english`,
    {
      headers: { "user-agent": "PlayBoundAdmin/1.0" },
      next: { revalidate: 0 },
      signal: AbortSignal.timeout(15_000),
    }
  );
  if (!res.ok) throw new Error(`Steam API request failed (${res.status})`);
  const json = (await res.json()) as Record<
    string,
    { success?: boolean; data?: Record<string, unknown> }
  >;
  const entry = pickSteamAppEntry(json, appId);
  if (!entry?.success || !entry.data) throw new Error("Steam app not found or unavailable");
  const bundle = parseSteamStoreMedia(entry.data);
  if (bundle.videos.length === 0) {
    const pageVideos = await fetchSteamStorePageVideos(appId);
    if (pageVideos.length) {
      return { ...bundle, videos: pageVideos.slice(0, MAX_VIDEOS) };
    }
  }
  return bundle;
}

/** Open Graph / page meta images and videos (soft-fails via tryFetchPageMeta). */
export async function fetchWebsiteMedia(url: string): Promise<GameMediaBundle | null> {
  const result = await tryFetchPageMeta(url);
  if (!result.ok) return null;
  const { meta } = result;
  const candidates = meta.images.filter((img) => isScreenshotCandidate(img, { requireRaster: false }));
  const screenshots = candidates
    .filter((img) => isScreenshotCandidate(img, { requireRaster: true }))
    .slice(0, MAX_SCREENSHOTS);
  // Prefer raster gallery shots for cover; fall back to first non-junk OG image.
  const coverImage = screenshots[0] ?? candidates[0] ?? null;
  const videos = meta.videos
    .map((v) => normalizeVideoUrl(v) || v)
    .filter(Boolean)
    .slice(0, MAX_VIDEOS);
  return {
    coverImage,
    screenshots: screenshots.length ? screenshots : coverImage ? [coverImage] : [],
    videos,
  };
}

/** Pull screenshot candidates from a GitHub README when the website gallery is thin. */
export async function fetchGithubReadmeMedia(repo: string): Promise<GameMediaBundle | null> {
  const m = repo.trim().match(/^([\w.-]+)\/([\w.-]+)$/);
  if (!m) return null;
  const full = `${m[1]}/${m[2]}`;

  for (const branch of ["develop", "main", "master"]) {
    try {
      const res = await fetch(`https://raw.githubusercontent.com/${full}/${branch}/README.md`, {
        headers: { "user-agent": "PlayBoundAdmin/1.0" },
        signal: AbortSignal.timeout(10_000),
        next: { revalidate: 0 },
      });
      if (!res.ok) continue;
      const text = await res.text();
      const images: string[] = [];
      for (const match of text.matchAll(/!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g)) {
        const url = match[1];
        if (!url || !isScreenshotCandidate(url, { requireRaster: true })) continue;
        if (!images.includes(url)) images.push(url);
        if (images.length >= MAX_SCREENSHOTS) break;
      }
      if (images.length) {
        return {
          coverImage: images[0] ?? null,
          screenshots: images.slice(0, MAX_SCREENSHOTS),
          videos: [],
        };
      }
      // README found but no usable images — stop trying other branches.
      return null;
    } catch {
      /* try next branch */
    }
  }
  return null;
}
