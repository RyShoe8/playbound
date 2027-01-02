/**
 * Which catalog games have dedicated servers, for the server browser's picker.
 *
 * Derived from the catalog, never listed by hand here. A game qualifies when:
 *  - PlayBound can run a server for it or one of its public editions (the same
 *    `rotationCatalog` rules hosting and the admin readiness page use), or
 *  - a party can run a base server while rentals are still pending, or
 *  - its catalog entry carries the "Dedicated Servers" feature, or
 *  - it has a public server list we already read.
 */
import dbConnect from "@/lib/db";
import Edition from "@/lib/models/Edition";
import { editions as seedEditions } from "@/lib/data/editions";
import { mergeServerEditions, publicServerEdition } from "@/lib/gameHost/serverEditions";
import { rotationFromIndex, type rotationCatalog } from "@/lib/communityHosting/rotationCatalog";
import { isNonDedicatedCatalogGame } from "@/lib/gameHost/nonDedicatedCatalog";
import { getPartyHostableGame, PARTY_DEDICATED_GAMES } from "@/lib/gameHost/catalog";
import { isPendingDedicatedGame } from "@/lib/dedicatedHosting/pendingGames";
import { rentalTrial } from "@/lib/gameHost/stagingGames";
import { instanceMemo } from "@/lib/instanceMemo";
import { ensureCatalogIntegrations } from "@/lib/integrations/overlayLoader";
import { hasServerBrowser } from "./browserGames";

type GameRow = { slug: string; title: string; status?: string; published?: boolean; features?: string[] };
type EditionRow = Parameters<typeof rotationCatalog>[1][number];

/** Pure half: `games` are the ones the viewer may see, testing ones included. */
export function dedicatedServerSlugs(games: GameRow[], editionRows: EditionRow[], fallback: EditionRow[] = seedEditions): Set<string> {
  const editions = mergeServerEditions(editionRows, fallback);
  const rotation = rotationFromIndex(games, editions, [], new Set(), true);
  const hosted = new Set(Array.from(rotation.values(), entry => entry.gameSlug));
  for (const e of editions.values()) {
    if (publicServerEdition(e) && rentalTrial(e.gameSlug, e.slug)) {
      hosted.add(e.gameSlug);
    }
  }
  return new Set(
    games
      .filter((g) =>
        hasServerBrowser(g.slug) ||
        hosted.has(g.slug) ||
        // Rental approval is separate from an existing party room. Never
        // promote an edition-only recipe or expose private room details.
        (isPendingDedicatedGame(g.slug) && Object.hasOwn(PARTY_DEDICATED_GAMES, g.slug) &&
          !isNonDedicatedCatalogGame(g.slug, g.title) && Boolean(getPartyHostableGame(g.slug))) ||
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
