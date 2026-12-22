/**
 * Which catalog games have dedicated servers, for the server browser's picker.
 *
 * Derived from the catalog, never listed by hand here. A game qualifies when:
 *  - PlayBound can run a server for it or one of its public editions (the same
 *    `rotationCatalog` rules hosting and the admin readiness page use), or
 *  - its catalog entry carries the "Dedicated Servers" feature, or
 *  - it has a public server list we already read.
 */
import dbConnect from "@/lib/db";
import Edition from "@/lib/models/Edition";
import { editions as seedEditions } from "@/lib/data/editions";
import { rotationCatalog } from "@/lib/communityHosting/rotationCatalog";
import { isNonDedicatedCatalogGame } from "@/lib/gameHost/nonDedicatedCatalog";
import { rentalTrial } from "@/lib/gameHost/stagingGames";
import { instanceMemo } from "@/lib/instanceMemo";
import { ensureCatalogIntegrations } from "@/lib/integrations/overlayLoader";
import { hasServerBrowser } from "./browserGames";

type GameRow = { slug: string; title: string; status?: string; published?: boolean; features?: string[] };
type EditionRow = Parameters<typeof rotationCatalog>[1][number];

/** Pure half: `games` are the ones the viewer may see, testing ones included. */
export function dedicatedServerSlugs(games: GameRow[], editionRows: EditionRow[], fallback: EditionRow[] = seedEditions): Set<string> {
  const hosted = new Set(
    [...rotationCatalog(games, editionRows, fallback, [], new Set(), true).values()].map((entry) => entry.gameSlug)
  );
  // Stored rows override seed rows, so a hidden edition stays hidden.
  const editions = new Map([...fallback, ...editionRows].map((e) => [`${e.gameSlug}:${e.slug}`, e]));
  for (const e of editions.values()) {
    if (e.status === "active" && e.visibility === "public" && !e.suppressesSeed && rentalTrial(e.gameSlug, e.slug)) {
      hosted.add(e.gameSlug);
    }
  }
  return new Set(
    games
      .filter((g) =>
        hasServerBrowser(g.slug) ||
        hosted.has(g.slug) ||
        Boolean(rentalTrial(g.slug)) ||
        (Boolean(g.features?.includes("Dedicated Servers")) && !isNonDedicatedCatalogGame(g.slug, g.title))
      )
      .map((g) => g.slug)
  );
}

function loadEditionRows(): Promise<EditionRow[]> {
  return instanceMemo("dedicated-server-editions", 60_000, async () => {
    await dbConnect();
    return Edition.find({})
      .select("gameSlug slug name status visibility features isDefault suppressesSeed -_id")
      .lean<EditionRow[]>();
  });
}

export async function loadDedicatedServerSlugs(games: GameRow[]): Promise<Set<string>> {
  const [rows] = await Promise.all([loadEditionRows(), ensureCatalogIntegrations()]);
  return dedicatedServerSlugs(games, rows);
}
