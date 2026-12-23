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
  return new Map(
    [...fallback, ...records].map((e) => [e.gameSlug + ":" + e.slug, e]),
  );
}

export function publicServerEdition(ed?: EditionRef) {
  return (
    ed?.status === "active" && ed.visibility === "public" && !ed.suppressesSeed
  );
}
