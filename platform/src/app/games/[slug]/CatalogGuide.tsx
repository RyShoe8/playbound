import { viewerCanSeeTesting } from "@/lib/requestIncludesTesting";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { GameInstallContent } from "@/components/GameInstallContent";
import { InstallHealthNotice } from "@/components/InstallHealthNotice";
import { breadcrumbSchema, graph, howToSchema, JsonLd } from "@/components/JsonLd";
import { canonicalSlugFor, getGame } from "@/lib/catalog";
import { guideHref, guidePublished, type GuideKind } from "@/lib/publicFacts/guides";
import { pageMetadata, privateMetadata } from "@/lib/seo";
import { GameControlsContent } from "./GameControlsContent";

export type GuideProps = { params: Promise<{ slug: string }> };

export async function guideMetadata({ params }: GuideProps, kind: GuideKind) {
  const game = await getGame((await params).slug);
  if (!game || !guidePublished(game, kind)) return privateMetadata("Game guide");
  return pageMetadata({
    title: kind === "install" ? `How to install ${game.title}` : `${game.title} controls and key bindings`,
    description: kind === "install"
      ? `Follow the installation instructions for ${game.title} and check the system requirements before you start.`
      : `Find the documented controls, input layouts and setup notes for ${game.title}.`,
    path: guideHref(game, kind),
  });
}

export async function CatalogGuide({ params, kind }: GuideProps & { kind: GuideKind }) {
  const { slug } = await params;
  const game = await getGame(slug);
  if (!game) {
    const canonical = await canonicalSlugFor(slug);
    if (canonical) permanentRedirect(`/games/${canonical}?tab=${kind}`);
    // Preserve preview access without promoting test material to a public guide.
    if (await viewerCanSeeTesting() && await getGame(slug, { includeTesting: true })) {
      permanentRedirect(`/games/${slug}?tab=${kind}`);
    }
    notFound();
  }
  const url = guideHref(game, kind);
  if (!guidePublished(game, kind) || slug !== game.slug) permanentRedirect(url);
  const label = kind === "install" ? "Installation guide" : "Controls and key bindings";
  return <article className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6">
    <JsonLd data={graph(
      breadcrumbSchema([{ name: "Home", path: "/" }, { name: game.title, path: `/games/${game.slug}` }, { name: label, path: url }]),
      kind === "install" ? howToSchema(game, game.installSteps ?? [], { path: url }) : null,
    )} />
    <Link className="text-sm text-primary hover:underline" href={`/games/${game.slug}`}>← {game.title}</Link>
    <h1 className="text-3xl font-extrabold">{game.title} · {label}</h1>
    {kind === "controls" ? <GameControlsContent game={game} /> :
      <><InstallHealthNotice game={game} /><GameInstallContent game={game} /></>}
  </article>;
}
