import published from "./data/youtubePublished.json";
import { youtubeId } from "./mediaEmbed";

// Keys are the provider's stable IDs. Never infer dates from game releases,
// catalog edits, filenames, or CDN cache timestamps.
const dates: Readonly<Record<string, string>> = published;

type Clip = { name: string; uploadDate: string; thumbnailUrl: string; source: string };
const direct = new Map<string, Clip>([
  ["https://www.openra.net/images/news/20260222-d2keffects.mp4", {
    name: "OpenRA — Dune 2000 combat effects",
    uploadDate: "2026-02-22",
    thumbnailUrl: "https://www.openra.net/images/news/20260222-d2keffects.webp",
    source: "https://www.openra.net/news/playtest-20260222/",
  }],
  ...["s3dna_levels", "ostrich"].map((file): [string, Clip] => [
    "https://raw.githubusercontent.com/cxong/cdogs-sdl/gh-pages/_posts/" + file + ".mp4",
    {
      name: "C-Dogs SDL — Super 2D Noah's Ark " + (file === "ostrich" ? "ostrich gameplay" : "levels"),
      uploadDate: "2026-03-04T11:53:49Z",
      thumbnailUrl: "https://raw.githubusercontent.com/cxong/cdogs-sdl/gh-pages/_posts/s3dna_e1l1.jpg",
      source: "https://github.com/cxong/cdogs-sdl/blob/gh-pages/_posts/2026-03-04-s2dna-retro.markdown",
    },
  ]),
]);

export function youtubeVideoKey(raw: string) {
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (!/^https?:$/.test(url.protocol) || !/^(?:(?:www|m)\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(url.hostname)) return null;
  if (url.hostname.endsWith("youtube-nocookie.com")) url.hostname = "www.youtube.com";
  const id = youtubeId(url.href);
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

export function verifiedVideos(title: string, urls: readonly string[] = []) {
  const records = new Map<string, Record<string, string>>();
  for (const raw of urls) {
    const clip = direct.get(raw);
    if (clip) {
      records.set(raw, {
        "@type": "VideoObject", name: clip.name, contentUrl: raw,
        uploadDate: clip.uploadDate, thumbnailUrl: clip.thumbnailUrl,
      });
      continue;
    }
    const id = youtubeVideoKey(raw);
    if (!id || records.has(id)) continue;
    const uploadDate = dates[id];
    if (!uploadDate || !Number.isFinite(Date.parse(uploadDate))) continue;
    records.set(id, {
      "@type": "VideoObject",
      name: title + " video " + (records.size + 1),
      uploadDate,
      thumbnailUrl: "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg",
      embedUrl: "https://www.youtube.com/embed/" + id,
    });
  }
  return [...records.values()];
}
