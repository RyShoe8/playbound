import { AlternativesGuide } from "@/components/guides/AlternativesGuide";
import { guideEntries } from "@/components/guides/catalog";
import { notFound } from "next/navigation";
import { gamesFor } from "@/lib/catalog";
import { alternativePages, alternativesBySlug } from "@/lib/data/alternatives";
import { pageMetadata } from "@/lib/seo";
import { JsonLd, graph, itemListSchema, faqSchema, breadcrumbSchema, ORGANIZATION_ID } from "@/components/JsonLd";
import { absoluteUrl } from "@/lib/site";

import { availableVerdict } from "@/components/guides/choices";
import { cache } from "react";

const readGuide = cache(async (slug: string) => {
  const original = alternativesBySlug.get(slug);
  if (!original) notFound();
  const games = await gamesFor(original.picks.map((p) => p.slug));
  if (!games.length) notFound();
  const verdict = availableVerdict(original, new Set(games.map((g) => g.slug)));
  return { page: { ...original, verdict }, games };
});

export function generateStaticParams() {
  // Diablo has its own guide page in ../diablo.
  return alternativePages.filter((p) => p.slug !== "diablo").map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { page } = await readGuide(slug);

  return pageMetadata({
    /*
     * Every game name stays in the title.
     *
     * This used to cut anything over 60 characters at its first " & ", which
     * traded an indexed keyword for a cosmetic one. Google indexes the whole
     * title tag and only truncates what it *displays*, so trimming ourselves
     * removed "Total Annihilation", "Transport Tycoon" and "Hearts of Iron"
     * from the index on the very pages built to rank for them — while a
     * display truncation would have cost nothing.
     *
     * It also split inside a game's own name. "Free Alternatives to Axis &
     * Allies & Hearts of Iron" became "Free Alternatives to Axis", which names
     * no game that exists.
     *
     * pageMetadata picks the first candidate that fits 60 characters as the
     * crawler counts them: with the brand if it can, without it if that is what
     * it takes to keep the full name, and only then the shorter "Alternatives
     * to" wording. Nothing is cut inside a game's name.
     */
    title: [
      page.title,
      page.title.replace(/^Free Alternatives to /, "Alternatives to "),
      `Free Alternatives to ${page.commercialGame}`,
    ],
    description: page.verdict,
    path: `/alternatives/${page.slug}`,
  });
}

export default async function AlternativesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { page, games } = await readGuide(slug);
  const entries = await guideEntries(games);
  const faq = [
    { q: `What should I play instead of ${page.commercialGame}?`, a: page.verdict },
    ...games.slice(0, 3).map((game) => ({
      q: `How is ${game.title} different from ${page.commercialGame}?`,
      a: page.picks.find((p) => p.slug === game.slug)!.differences,
    })),
  ];
  return (
    <>
      <JsonLd
        data={graph(
          {
            "@type": "Article",
            headline: page.title,
            description: page.verdict,
            url: absoluteUrl(`/alternatives/${page.slug}`),
            author: { "@id": ORGANIZATION_ID },
            publisher: { "@id": ORGANIZATION_ID },
            about: { "@type": "VideoGame", name: page.commercialGame },
            isAccessibleForFree: true,
          },
          itemListSchema(page.title, page.verdict, `/alternatives/${page.slug}`, games),
          faqSchema(faq),
          breadcrumbSchema([
            { name: "Home", path: "/" },
            { name: "Alternatives", path: "/alternatives" },
            { name: page.commercialGame, path: `/alternatives/${page.slug}` },
          ]),
        )}
      />

      <AlternativesGuide page={page} games={entries} faq={faq} />
    </>
  );
}
