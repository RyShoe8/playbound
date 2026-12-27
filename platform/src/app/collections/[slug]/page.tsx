import { guideEntries } from "@/components/guides/catalog";
import { GuideCrumbs, GuideFaq, GuidePage } from "@/components/guides/parts";
import { GuideEnd } from "@/components/guides/GuideEnd";
import "@/components/guides/couch/couch.css";
import "@/components/guides/catalog.css";
import { getCollection, listCollections } from "@/lib/collections";
import { notFound } from "next/navigation";
import { listGames } from "@/lib/catalog";
import { catalogMembers } from "@/lib/catalogCounts";
import { CollectionGamesList } from "@/components/CollectionGamesList";

import { pageMetadata } from "@/lib/seo";
import { JsonLd, graph, collectionPageSchema, faqSchema, breadcrumbSchema } from "@/components/JsonLd";

export async function generateStaticParams() {
  // Couch co-op has its own guide page in ../best-couch-coop.
  return (await listCollections()).filter((c) => c.slug !== "best-couch-coop").map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const collection = await getCollection(slug);
  if (!collection) return { title: "Collection Not Found" };

  const games = catalogMembers(await listGames(), collection.gameSlugs);
  const names = games
    .slice(0, 4)
    .map((g) => g.title)
    .join(", ");

  return pageMetadata({
    // Short names ("Best RTS Games") fall under the 30-character floor on their own.
    title: [
      `${collection.title}: ${games.length} Games Picked by PlayBound`,
      `${collection.title}: ${games.length} Top Picks`,
      `${collection.title} — ${games.length} Games`,
      collection.title,
    ],
    description: `${games.length} games hand-picked by PlayBound${names ? `, including ${names}` : ""}. ${collection.description}`,
    path: `/collections/${collection.slug}`,
  });
}

export default async function CollectionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const collection = await getCollection(slug);
  if (!collection) notFound();

  const allGames = catalogMembers(await listGames(), collection.gameSlugs);
  if (allGames.length === 0) notFound();

  const entries = await guideEntries(allGames);
  const trail = [
    { name: "PlayBound", path: "/" },
    { name: "Collections", path: "/collections" },
    { name: collection.title, path: `/collections/${collection.slug}` },
  ];
  const faq = [
    {
      q: `Where should I start?`,
      a: allGames[0]
        ? `PlayBound's top pick is ${allGames[0].title} — ${allGames[0].tagline} It runs on ${allGames[0].platforms.join(", ")}.`
        : collection.description,
    },
    {
      q: `Do these games clear the PlayBound Bar?`,
      a: "Yes. Every game in this collection has been tested, played, and assessed against PlayBound's published criteria — worth playing, worth what it costs, and respectful of the player's time.",
    },
  ];

  return (
    <>
      <JsonLd data={graph(collectionPageSchema(collection, allGames), faqSchema(faq), breadcrumbSchema(trail))} />
      <GuidePage
        look="couch"
        className="field"
        nav={[
          ["picker", "Pick a game"],
          ["picks", "The lineup"],
          ["facts", "Compare"],
          ["faq", "Questions"],
        ]}
      >
        <header className="marquee">
          <div className="wrap">
            <GuideCrumbs trail={trail} />
            <h1>{collection.title}</h1>
            <p className="lead">{collection.description}</p>
          </div>
        </header>
        <CollectionGamesList games={entries} />
        <GuideFaq items={faq} />
        <GuideEnd current="collections" />
      </GuidePage>
    </>
  );
}
