import { availableVerdict } from "@/components/guides/choices";
import { Directory } from "@/components/guides/Directory";
import { guideCovers } from "@/components/guides/catalog";
import { GuideShelf } from "@/components/guides/GuideShelf";
import { listGames } from "@/lib/catalog";
import { alternativePages } from "@/lib/data/alternatives";
import { pageMetadata } from "@/lib/seo";
import { JsonLd, graph, breadcrumbSchema, ORGANIZATION_ID } from "@/components/JsonLd";
import { absoluteUrl } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Games Like Your Favorites",
  description:
    "Alternatives to Command & Conquer, Age of Empires, Minecraft, Factorio and more — each assessed against the PlayBound Bar.",
  path: "/alternatives",
});

export default async function AlternativesIndexPage() {
  const covers = guideCovers(
    await listGames(),
    alternativePages.flatMap((p) => p.picks.map((pick) => pick.slug)),
  );
  const slugs = new Set(Object.keys(covers));
  return (
    <>
      <JsonLd
        data={graph(
          {
            "@type": "CollectionPage",
            name: "Games Like Your Favorites",
            url: absoluteUrl("/alternatives"),
            publisher: { "@id": ORGANIZATION_ID },
          },
          {
            "@type": "ItemList",
            numberOfItems: alternativePages.length,
            itemListElement: alternativePages.map((p, i) => ({
              "@type": "ListItem",
              position: i + 1,
              name: p.title,
              url: absoluteUrl(`/alternatives/${p.slug}`),
            })),
          },
          breadcrumbSchema([
            { name: "Home", path: "/" },
            { name: "Alternatives", path: "/alternatives" },
          ]),
        )}
      />

      <Directory group="alternatives">
        <GuideShelf
          group="alternatives"
          covers={covers}
          items={alternativePages.map((p) => ({
            slug: p.slug,
            title: `Games like ${p.commercialGame}`,
            summary: p.slug === "diablo" ? p.verdict : availableVerdict(p, slugs),
            aliases: p.aliases,
            keys: [p.topPick, ...p.picks.filter((pick) => pick.slug !== p.topPick).map((pick) => pick.slug)],
          }))}
        />
      </Directory>
    </>
  );
}
