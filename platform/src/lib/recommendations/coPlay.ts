import { pairKey } from "./similarGames";

/** Fewer than this many people agreeing is a coincidence, and close to naming someone. */
const FEWEST_PEOPLE = 3;

/**
 * How often two games sit in the same library, 0 to 1. Popular games appear
 * together by chance, so the count is measured against how many people have
 * each one, and held back until enough people agree.
 */
export function libraryOverlap(libraries: string[][]): Map<string, number> {
  const owners = new Map<string, number>();
  const together = new Map<string, number>();
  for (const library of libraries) {
    const slugs = [...new Set(library)];
    slugs.forEach((slug, i) => {
      owners.set(slug, (owners.get(slug) ?? 0) + 1);
      for (const other of slugs.slice(i + 1)) {
        const key = pairKey(slug, other);
        together.set(key, (together.get(key) ?? 0) + 1);
      }
    });
  }
  const result = new Map<string, number>();
  for (const [key, count] of together) {
    if (count < FEWEST_PEOPLE) continue;
    const [a, b] = key.split("|");
    result.set(key, (count / Math.sqrt(owners.get(a)! * owners.get(b)!)) * (count / (count + 5)));
  }
  return result;
}
