import { Directory } from "@/components/guides/Directory";
import { guideCovers } from "@/components/guides/catalog";
import { catalogMembers } from "@/lib/catalogCounts";
import { listCollections } from "@/lib/collections";
import { listGames } from "@/lib/catalog";
import { CollectionDirectory } from "@/components/access/CollectionDirectory";
import { pageMetadata } from "@/lib/seo";
import { JsonLd, graph, breadcrumbSchema, ORGANIZATION_ID } from "@/components/JsonLd";
import { absoluteUrl } from "@/lib/site";

/*
 * ISR, matched to the live-activity window — see developers/page.tsx for the
 * reasoning. Admin writes still land immediately via revalidateTag("catalog").
 */

export const metadata = pageMetadata({
  title: "Curated Game Collections",
  description:
    "Hand-picked free and affordable games for different moods, including multiplayer favorites and games with great mods. Every title clears the PlayBound Bar.",
  path: "/collections",
});

export default async function CollectionsIndexPage() {
  /*
   * Every collection and every game, unfiltered. CollectionDirectory applies
   * the viewer's discovery mode in the browser; resolving it here would mean a
   * cookie read, which costs the route its prerendering to produce output that
   * is identical for anyone who has not changed the setting.
   */
  const [games, rawCollections] = await Promise.all([listGames(), listCollections()]);
  const collections = rawCollections
    .map((c) => ({
      ...c,
      gameSlugs: catalogMembers(games, c.gameSlugs).map((game) => game.slug),
    }))
    .filter((c) => c.gameSlugs.length);
  const covers = guideCovers(
    games,
    collections.flatMap((c) => c.gameSlugs),
  );
  return (
    <>
      <JsonLd
        data={graph(
          {
            "@type": "CollectionPage",
            name: "Curated Game Collections",
            url: absoluteUrl("/collections"),
            publisher: { "@id": ORGANIZATION_ID },
          },
          {
            "@type": "ItemList",
            numberOfItems: collections.length,
            itemListElement: collections.map((c, i) => ({
              "@type": "ListItem",
              position: i + 1,
              name: c.title,
              url: absoluteUrl(`/collections/${c.slug}`),
            })),
          },
          breadcrumbSchema([
            { name: "Home", path: "/" },
            { name: "Collections", path: "/collections" },
          ]),
        )}
      />

      <Directory group="collections">
        <CollectionDirectory collections={collections} covers={covers} />
      </Directory>
    </>
  );
}
