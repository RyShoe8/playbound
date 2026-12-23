import type { SoundtrackLink } from "@/lib/data/types";

/** "John Broomhall (opening movie)" reads as a name with a quieter note beside it. */
export function creditParts(credit: string): { name: string; detail: string | null } {
  const match = /^(.+?)\s*\(([^()]+)\)$/.exec(credit.trim());
  return match ? { name: match[1], detail: match[2] } : { name: credit, detail: null };
}

/** "Steam: Official Soundtrack" becomes the album over its store; other labels show the site they open. */
export function linkParts(link: Pick<SoundtrackLink, "label" | "url">): { name: string; source: string | null } {
  const match = /^([^:]{2,24}):\s+(.+)$/.exec(link.label);
  if (match) return { name: match[2][0].toUpperCase() + match[2].slice(1), source: match[1] };
  try {
    return { name: link.label, source: new URL(link.url).hostname.replace(/^www\./, "") };
  } catch {
    return { name: link.label, source: null };
  }
}
