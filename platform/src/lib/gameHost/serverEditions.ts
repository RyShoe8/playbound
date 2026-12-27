import { editions as fallback } from "@/lib/data/editions";

type EditionRef = {
  gameSlug: string;
  slug: string;
  status?: string;
  visibility?: string;
  suppressesSeed?: boolean;
};

// Load every matching DB row before checking visibility. A hidden or retired
// record still owns its key and must never be replaced with the seed version.
export function serverEditionIndex<T extends EditionRef>(
  records: readonly T[],
) {
  return mergeServerEditions(records, fallback);
}

export function mergeServerEditions<T extends EditionRef, S extends EditionRef>(
  records: readonly T[], seeds: readonly S[],
) {
  const index = new Map<string, T | S>();
  for (const source of [seeds, records]) {
    for (const row of source) index.set(row.gameSlug + ":" + row.slug, row);
  }
  return index;
}

export function publicServerEdition(ed?: EditionRef) {
  return (
    ed?.status === "active" && ed.visibility === "public" && !ed.suppressesSeed
  );
}
