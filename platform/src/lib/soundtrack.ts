import type { Game } from "@/lib/data/types";

export function mapSoundtrack(raw: unknown): Game["soundtrack"] {
  if (!raw || typeof raw !== "object") return undefined;
  const value = JSON.parse(JSON.stringify(raw)) as NonNullable<Game["soundtrack"]>;
  const links = Array.isArray(value.links) ? value.links.filter((l) => l?.url && l?.label) : [];
  const composers = Array.isArray(value.composers) ? value.composers.filter(Boolean) : [];
  if (!composers.length && !links.length && !value.summary && !value.includedNote &&
    typeof value.includedWithGame !== "boolean") return undefined;
  return {
    composers,
    summary: value.summary || null,
    includedWithGame: typeof value.includedWithGame === "boolean" ? value.includedWithGame : null,
    includedNote: value.includedNote || null,
    links: links.map((l) => ({ kind: l.kind, label: l.label, url: l.url, price: l.price || null })),
  };
}

