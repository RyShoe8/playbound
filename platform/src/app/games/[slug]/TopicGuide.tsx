import { notFound } from "next/navigation";
import Link from "next/link";
import { getGame } from "@/lib/catalog";
import { pageMetadata, privateMetadata } from "@/lib/seo";
import { absoluteUrl } from "@/lib/site";
import { topics, type GuideTopic } from "@/lib/publicFacts/evidence";
import { reviewedGuide } from "@/lib/publicFacts/store";
import { breadcrumbSchema, gameId, graph, JsonLd, ORGANIZATION_ID } from "@/components/JsonLd";
import { FactInteractions } from "@/components/catalog/FactInteractions";
import { Answer } from "@/components/catalog/ReviewedAnswers";

export type Props = { params: Promise<{ slug: string }> };
async function resolve({ params }: Props, topic: GuideTopic) {
  const { slug } = await params;
  const game = await getGame(slug);
  if (!game || game.slug !== slug) return;
  const item = await reviewedGuide(game, topic);
  if (item) return { game, item, title: game.title + " · " + topics[topic], path: `/games/${slug}/${topic}` };
}

export async function metadataFor(props: Props, topic: GuideTopic) {
  const data = await resolve(props, topic);
  if (!data) return privateMetadata("Game guide");
  return pageMetadata({ title: data.title, description: data.item.answer, path: data.path });
}

export async function TopicGuide({ params, topic }: Props & { topic: GuideTopic }) {
  const data = await resolve({ params }, topic);
  if (!data) notFound();
  const { game, title, item, path } = data;
  const parent = "/games/" + game.slug;
  return <article className="mx-auto max-w-3xl space-y-6 px-5 py-10">
    <JsonLd data={graph(
      breadcrumbSchema([{ name: "Home", path: "/" }, { name: game.title, path: parent }, { name: topics[topic], path }]),
      { "@type": "Article", headline: title, url: absoluteUrl(path), description: item.answer,
        about: { "@id": gameId(game.slug) }, author: { "@id": ORGANIZATION_ID },
        dateModified: item.published, citation: item.source },
    )} />
    <Link className="text-sm text-primary underline" href={parent}>← {game.title}</Link>
    <h1 className="text-3xl font-bold">{title}</h1>
    <FactInteractions section={topic} surface="game" gameSlug={game.slug}><Answer item={item} full /></FactInteractions>
    {(topic === "editions" || topic === "mods") && <Link className="underline" href={parent + "?tab=" + topic}>Browse {topic}</Link>}
    <Link href="/standards#catalog-evidence" className="block text-sm underline">How we check game details</Link>
  </article>;
}
