import { unstable_cache } from "next/cache";
import dbConnect from "@/lib/db";
import { listGames } from "@/lib/catalog";
import { alternativePages } from "@/lib/data/alternatives";
import { comparisons } from "@/lib/data/comparisons";
import { instanceMemo } from "@/lib/instanceMemo";
import LibraryEntry from "@/lib/models/LibraryEntry";
import { libraryOverlap } from "./coPlay";
import { rankSimilarGames, type SimilarGame } from "./similarGames";

/** A bulk import of a whole store account says little about taste. */
const LARGEST_LIBRARY = 150;

async function sharedLibraries(): Promise<Map<string, number>> {
  if (!process.env.MONGODB_URI) return new Map();
  try {
    await dbConnect();
    // Only the lists of games leave the database, never whose they are.
    const rows = await LibraryEntry.aggregate<{ slugs: string[] }>([
      { $group: { _id: "$userId", slugs: { $addToSet: "$gameSlug" } } },
      { $match: { "slugs.1": { $exists: true }, [`slugs.${LARGEST_LIBRARY}`]: { $exists: false } } },
      { $project: { _id: 0, slugs: 1 } },
      { $limit: 20_000 },
    ]);
    return libraryOverlap(rows.map(row => row.slugs));
  } catch (error) {
    console.error("Similar games: library overlap unavailable:", error);
    return new Map();
  }
}

const compute = async (includeTesting: boolean) => {
  const [games, coPlay] = await Promise.all([listGames({ includeTesting }), sharedLibraries()]);
  return rankSimilarGames(games, {
    coPlay,
    curated: [
      ...alternativePages.map(page => page.picks.map(pick => pick.slug)),
      ...comparisons.filter(pair => !pair.bExternal).map(pair => [pair.aSlug, pair.bSlug]),
    ],
  });
};

/** The whole table is ranked at once and kept for a day, or until the catalog changes. */
const table = (includeTesting: boolean) =>
  instanceMemo(`similar-games:${includeTesting}`, 300_000, () =>
    unstable_cache(() => compute(includeTesting), ["similar-games-v1", String(includeTesting)], {
      revalidate: 86_400,
      tags: ["catalog"],
    })());

export async function similarGamesFor(slug: string, { includeTesting = false } = {}): Promise<SimilarGame[]> {
  return (await table(includeTesting))[slug] ?? [];
}
