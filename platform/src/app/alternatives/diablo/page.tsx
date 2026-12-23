import { JsonLd, ORGANIZATION_ID, breadcrumbSchema, faqSchema, graph, itemListSchema } from "@/components/JsonLd";
import { GamesLikeDiablo, DIABLO_FAQ, DIABLO_TRAIL } from "@/components/guides/diablo/GamesLikeDiablo";
import { LOOT_GAMES, LOOT_KEYS, type LootGame } from "@/components/guides/diablo/lootGames";
import { gamesFor } from "@/lib/catalog";
import { pageMetadata } from "@/lib/seo";
import { absoluteUrl } from "@/lib/site";

/** The games on the page that PlayBound lists. The rest link to their store. */
const LISTED = LOOT_KEYS.map((key): LootGame => LOOT_GAMES[key]).flatMap((game) => game.slug ?? []);
const PATH = "/alternatives/diablo";
const DESCRIPTION =
  "Ten games like Diablo, ranked by what you miss most: combat, loot, friends or price. Includes free games, offline games and a free Diablo 4 alternative.";

export const metadata = pageMetadata({
  title: ["Games Like Diablo: 10 Picks for Combat, Loot and Co-op", "Games Like Diablo"],
  description: DESCRIPTION,
  path: PATH,
  type: "article",
});

export default async function GamesLikeDiabloPage() {
  const games = await gamesFor(LISTED);
  return (
    <>
      <JsonLd
        data={graph(
          {
            "@type": "Article",
            headline: "Games Like Diablo",
            description: DESCRIPTION,
            url: absoluteUrl(PATH),
            author: { "@id": ORGANIZATION_ID },
            publisher: { "@id": ORGANIZATION_ID },
            isAccessibleForFree: true,
          },
          itemListSchema("Games Like Diablo", DESCRIPTION, PATH, games),
          faqSchema(DIABLO_FAQ),
          breadcrumbSchema(DIABLO_TRAIL)
        )}
      />
      <GamesLikeDiablo />
    </>
  );
}
