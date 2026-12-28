/**
 * Shared by next.config.ts and client-side covers. A URL the optimizer
 * rejects must use unoptimized, otherwise next/image returns a 400.
 */
import catalogImagePaths from "./catalogImagePaths.json";

// HTTPS, any path. List exact hosts separately from approved subdomain
// families so adding a CDN never grants its sibling domains access.
export const imageSubdomains = [
  "public.blob.vercel-storage.com",
  "steamstatic.com",
  "gog-statics.com",
  "unrealengine.com",
  "ubisoft.com",
  "cheapshark.com",
];

export const imageHosts = new Set([
  "steamcdn-a.akamaihd.net",
  "opengraph.githubassets.com",
  "avatars.githubusercontent.com",
  "repository-images.githubusercontent.com",
  "cdn.microlink.io",
  "cdn1.epicgames.com",
  "m.media-amazon.com",
  "media.alienwarearena.com",
  "sttc.gamersgate.com",
  "images.greenmangaming.com",
  "images.2game.com",
  "www.rallysimfans.hu",
  "mechlivinglegends.net",
]);

// Index once, rather than scanning the entire catalog for every cover.
export const imagePaths = new Map<string, Set<string>>();
for (const { hostname, pathname } of catalogImagePaths) {
  if (pathname === "/**") {
    imageHosts.add(hostname);
    imagePaths.delete(hostname);
  } else if (!imageHosts.has(hostname)) {
    const paths = imagePaths.get(hostname) ?? new Set<string>();
    paths.add(pathname);
    imagePaths.set(hostname, paths);
  }
}

const suffixes = imageSubdomains.map(domain => "." + domain);

// Only the listed CDN paths are approved. An unrelated GitHub image must
// still bypass optimization, even when the hostname itself matches.
function pathMatches(pattern: string, pathname: string): boolean {
  if (!pattern.includes("*")) return pattern === pathname;
  const parts = pattern.split("/");
  const actual = pathname.split("/");
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] === "**") return i === parts.length - 1;
    if (parts[i] === "*" ? !actual[i] : parts[i] !== actual[i]) return false;
  }
  return parts.length === actual.length;
}

/** True when next/image may optimize this URL; false means pass `unoptimized`. */
export function canOptimizeImage(src: string | null | undefined): boolean {
  if (!src) return false;
  if (!/^https?:\/\//i.test(src)) return true; // local or relative asset
  try {
    const { protocol, hostname, pathname } = new URL(src);
    if (protocol !== "https:") return false;
    if (imageHosts.has(hostname)) return true;
    if (!hostname.startsWith(".") && suffixes.some(suffix => hostname.endsWith(suffix))) return true;
    const paths = imagePaths.get(hostname);
    if (paths) {
      for (const path of paths) if (pathMatches(path, pathname)) return true;
    }
    return false;
  } catch {
    return false;
  }
}
