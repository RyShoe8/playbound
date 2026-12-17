/**
 * Hosts Next's image optimizer is allowed to fetch from — the same list as
 * `images.remotePatterns` in next.config.ts, which cannot be imported here
 * because this runs in client components. imageHosts.test.ts fails if the two
 * drift.
 *
 * A remote image on a host in this list should go through the optimizer
 * (resized, re-encoded, cached at the edge). Anything else must be marked
 * `unoptimized` or next/image rejects it outright. Marking everything
 * unoptimized, as CoverImage used to, served ~130 of 156 catalog covers —
 * the ones on Vercel Blob, GOG and Steam — at their full original size.
 */
import catalogImagePaths from "./catalogImagePaths.json";

const generalHosts = [
  "**.public.blob.vercel-storage.com",
  "cdn.cloudflare.steamstatic.com",
  "shared.akamai.steamstatic.com",
  "steamcdn-a.akamaihd.net",
  "opengraph.githubassets.com",
  "avatars.githubusercontent.com",
  "repository-images.githubusercontent.com",
  "cdn.microlink.io",
  "cdn1.epicgames.com",
  "cdn2.unrealengine.com",
  "**.unrealengine.com",
  "images.gog-statics.com",
  "m.media-amazon.com",
  "media.alienwarearena.com",
  "**.steamstatic.com",
  "shared.fastly.steamstatic.com",
  "sttc.gamersgate.com",
  "images.greenmangaming.com",
  "store.ubisoft.com",
  "**.ubisoft.com",
  "**.cheapshark.com",
  "images.2game.com",
  "**.gog-statics.com",
  "www.rallysimfans.hu",
  "mechlivinglegends.net",
];

export const OPTIMIZED_IMAGE_HOSTS: readonly string[] = [
  ...generalHosts,
  ...catalogImagePaths.map(rule => rule.hostname),
];

// Only these seven CDN paths are approved. An unrelated GitHub image must
// still bypass optimization, even when the hostname itself matches.
function pathMatches(pattern: string, pathname: string): boolean {
  const parts = pattern.split("/");
  const actual = pathname.split("/");
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] === "**") return i === parts.length - 1;
    if (parts[i] === "*" ? !actual[i] : parts[i] !== actual[i]) return false;
  }
  return parts.length === actual.length;
}

function hostMatches(pattern: string, host: string): boolean {
  if (pattern === host) return true;
  if (pattern.startsWith("**.")) return host.endsWith(pattern.slice(2));
  if (pattern.startsWith("*.")) {
    const suffix = pattern.slice(1);
    return host.endsWith(suffix) && !host.slice(0, -suffix.length).includes(".");
  }
  return false;
}

/** True when next/image may optimize this URL; false means pass `unoptimized`. */
export function canOptimizeImage(src: string | null | undefined): boolean {
  if (!src) return false;
  if (!/^https?:\/\//i.test(src)) return true; // local or relative asset
  try {
    const { protocol, hostname, pathname } = new URL(src);
    if (protocol !== "https:") return false;
    return generalHosts.some(pattern => hostMatches(pattern, hostname)) ||
      catalogImagePaths.some(rule => rule.hostname === hostname && pathMatches(rule.pathname, pathname));
  } catch {
    return false;
  }
}
