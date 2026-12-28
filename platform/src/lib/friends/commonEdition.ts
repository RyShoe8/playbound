import { isBaseEditionSlug, BASE_EDITION_KEY } from "@/lib/playTogether/editionMatch";
import type { LibraryEditionRow } from "@/lib/library/installedEditions";

// Synthetic __base__ means "some installation". It never proves that an
// alternate can play against the original. Keep legacy title-only matches.
function options(row: LibraryEditionRow) {
  if (!row.installed) return [];
  const explicit = [
    ...new Set(
      [...(row.installedEditions || []), row.editionSlug].filter(
        (slug): slug is string => !!slug && slug !== BASE_EDITION_KEY,
      ),
    ),
  ];
  const alternatives = explicit.filter((e) => !isBaseEditionSlug(e));
  if (!explicit.length || explicit.some(isBaseEditionSlug)) alternatives.push("official");
  return alternatives;
}
export function commonEditions(rows: LibraryEditionRow[], required?: string | null) {
  const [first, ...others] = rows.map(options);
  const wanted = required && isBaseEditionSlug(required) ? "official" : required;
  return (first || []).filter((e) => (!wanted || wanted === e) && others.every((list) => list.includes(e)));
}
