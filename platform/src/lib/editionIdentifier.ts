import { editionLabels } from "./data/editionLabels";
import type { Edition } from "./editionTypes";

/** Short display copy only. The full edition name and launch target stay intact. */
export function editionIdentifier(edition: Pick<Edition, "shortLabel" | "slug" | "name" | "gameSlug" | "type" | "features" | "isStandalone">) {
  if (edition.shortLabel?.trim()) return edition.shortLabel.trim();
  const label = editionLabels[edition.gameSlug + "/" + edition.slug];
  if (label) return label;
  const traits = [edition.name, ...(edition.features || [])].join(" ");
  if (/\b(?:co-?op|cooperative)\b/i.test(traits)) return "Co-op";
  if (/\btotal conversion\b/i.test(traits)) return "Total conversion";
  if (/\bremaster(?:ed)?\b/i.test(traits) || edition.type === "remaster") return "Remaster";
  if (edition.type === "private") return "Private server";
  if (/\b(?:multiplayer|online play)\b/i.test(traits)) return "Multiplayer";
  if (/\b(?:source port|engine port)\b/i.test(traits)) return "Source port";
  if (edition.isStandalone) return "Standalone";
  return ({ official: "Official release", community: "Community edition", enhanced: "Enhanced edition", launcher: "Custom launcher" })[edition.type];
}
