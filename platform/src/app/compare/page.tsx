import { Directory } from "@/components/guides/Directory";
import { guideCovers } from "@/components/guides/catalog";
import { GuideShelf } from "@/components/guides/GuideShelf";
import { listGames } from "@/lib/catalog";
import { availableComparisons } from "@/lib/comparisonsAvailable";
import { pageMetadata } from "@/lib/seo";
import { JsonLd, graph, breadcrumbSchema, ORGANIZATION_ID } from "@/components/JsonLd";
import { absoluteUrl } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Game Comparisons — Which Should You Play?",
  description:
    "Head-to-head comparisons of PC games: Beyond All Reason vs Zero-K, 0 A.D. vs OpenRA, Luanti vs Minecraft and more. Clear verdicts, honest differences.",
  path: "/compare",
});

export default async function CompareIndexPage() {
  const [comparisons, games] = await Promise.all([availableComparisons(), listGames()]);
  const covers = guideCovers(
    games,
    comparisons.flatMap((c) => [c.aSlug, c.bSlug]),
  );
  return (
    <>
      <JsonLd
        data={graph(
          {
            "@type": "CollectionPage",
            name: "Game Comparisons",
            url: absoluteUrl("/compare"),
            publisher: { "@id": ORGANIZATION_ID },
          },
          {
            "@type": "ItemList",
            numberOfItems: comparisons.length,
            itemListElement: comparisons.map((c, i) => ({
              "@type": "ListItem",
              position: i + 1,
              name: c.title,
              url: absoluteUrl(`/compare/${c.slug}`),
            })),
          },
          breadcrumbSchema([
            { name: "Home", path: "/" },
            { name: "Compare", path: "/compare" },
          ]),
        )}
      />

      <Directory group="compare">
        <GuideShelf
          group="compare"
          covers={covers}
          items={comparisons.map((c) => ({
            slug: c.slug,
            title: c.title,
            summary: c.verdict,
            keys: [c.aSlug, c.bSlug],
          }))}
        />
      </Directory>
    </>
  );
}
