import Link from "next/link";
import { notFound } from "next/navigation";
import { Award, Check } from "@/components/icons";
import { gamesFor } from "@/lib/catalog";
import { alternativePages, alternativesBySlug } from "@/lib/data/alternatives";
import { pageMetadata, sizeLabel } from "@/lib/seo";
import { GameArt } from "@/components/GameArt";
import { PlayCta } from "@/components/GameCard";
import { Badge } from "@/components/ui/bits";
import {
  JsonLd,
  graph,
  itemListSchema,
  faqSchema,
  breadcrumbSchema,
  ORGANIZATION_ID,
} from "@/components/JsonLd";
import { absoluteUrl } from "@/lib/site";

/*
 * These 27 pages were already listed here, and were still rendered per request
 * and served `private, no-store`: the discovery-mode cookie read in the page
 * body overrode static generation entirely. Removing that read is what lets
 * this export do what it always looked like it was doing.
 */
export function generateStaticParams() {
  // Diablo has its own guide page in ../diablo.
  return alternativePages.filter((p) => p.slug !== "diablo").map((p) => ({ slug: p.slug }));
}

/*
 * ISR, matched to the live-activity window — see developers/page.tsx for the
 * reasoning. Admin writes still land immediately via revalidateTag("catalog").
 */

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = alternativesBySlug.get(slug);
  if (!page) return { title: "Not Found" };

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

export default async function AlternativesPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = alternativesBySlug.get(slug);
  if (!page) notFound();

  /*
   * The whole article, as written. Discovery mode is not applied here.
   *
   * Two reasons, and the second is why this differs from the catalog listings
   * that do still filter in the browser.
   *
   * It cost the page its cacheability for almost nothing. Resolving the mode
   * means reading a cookie, which opts the route out of prerendering — and
   * across the 27 alternatives pages exactly one contains a pick that FREE
   * mode would drop. The other 26 paid for a filter that removed nothing.
   *
   * More importantly this is editorial, not a grid. Filtering here did not
   * hide a card: `top`, the FAQ and the ItemList schema are all derived from
   * this list, so a FREE viewer was served a different top pick, a different
   * set of questions and different structured data at the same URL. Discovery
   * mode is a browsing preference for the catalog; it should not rewrite an
   * article about which games we recommend and why.
   *
   * The one affected page is /alternatives/world-of-warcraft, whose top pick
   * (EverQuest) is paid. It now appears for everyone, priced, as written.
   */
  const games = await gamesFor(page.picks.map((p) => p.slug));
  const bySlug = new Map(games.map((g) => [g.slug, g]));
  const ordered = page.picks
    .map((pick) => ({ pick, game: bySlug.get(pick.slug) }))
    .filter((x) => x.game);
  const top = ordered.find((x) => x.pick.slug === page.topPick) ?? ordered[0];

  const faq = [
    {
      q: `What is the best free alternative to ${page.commercialGame}?`,
      a: page.verdict,
    },
    {
      q: `Are these ${page.commercialGame} alternatives really free?`,
      a: "Yes. Every game listed here is free to start, with no trial masquerading as a full game and no paid competitive advantage. Optional cosmetics and premium extras are allowed. Each game has been tested and played, then assessed against PlayBound's four published criteria — including whether it has That One Thing worth telling a friend about.",
    },
    {
      q: `Do I need to pay for multiplayer in these ${page.commercialGame} alternatives?`,
      a: "No. None of these games charge for multiplayer. Public servers are community-run and free to join, and there is no subscription of any kind.",
    },
    ...ordered.slice(0, 3).map(({ pick, game }) => ({
      q: `How is ${game!.title} different from ${page.commercialGame}?`,
      a: pick.differences,
    })),
  ];

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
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
          itemListSchema(
            page.title,
            page.verdict,
            `/alternatives/${page.slug}`,
            ordered.map((x) => x.game!)
          ),
          faqSchema(faq),
          breadcrumbSchema([
            { name: "Home", path: "/" },
            { name: "Alternatives", path: "/alternatives" },
            { name: page.commercialGame, path: `/alternatives/${page.slug}` },
          ])
        )}
      />

      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-primary">
        <Award className="size-4" /> Free alternatives
      </div>
      <h1 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">
        {page.title}
      </h1>

      {/* Verdict block leads. Self-contained and quotable verbatim. */}
      <div className="mt-6 rounded-xl border-l-4 border-primary bg-card p-6">
        <h2 className="text-xs font-semibold tracking-wide text-primary uppercase">
          Short answer
        </h2>
        <p className="mt-2 text-lg leading-relaxed font-medium">{page.verdict}</p>
      </div>

      <p className="mt-6 leading-relaxed text-muted-foreground">{page.intro}</p>

      {top?.game && (
        <section className="mt-10">
          <h2 className="text-2xl font-bold">Our pick: {top.game.title}</h2>
          <div className="mt-4 overflow-hidden rounded-xl border border-border">
            <div className="relative h-40">
              <GameArt game={top.game} showTitle={false} className="absolute inset-0" />
              <div className="absolute inset-0 bg-gradient-to-t from-card to-transparent" />
            </div>
            <div className="bg-card p-5">
              <div className="flex flex-wrap items-center gap-2">
                {top.game.genres.map((g) => (
                  <Badge key={g} tone="outline">
                    {g}
                  </Badge>
                ))}
                <Badge tone="outline">{sizeLabel(top.game.sizeMB)}</Badge>
                <Badge tone="outline">{top.game.license}</Badge>
              </div>
              <p className="mt-3 leading-relaxed text-muted-foreground">
                {top.pick.pitch}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                <span className="font-semibold text-foreground">
                  How it differs from {page.commercialGame}:{" "}
                </span>
                {top.pick.differences}
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <PlayCta game={top.game} />
                <Link
                  href={`/games/${top.game.slug}`}
                  className="inline-flex items-center rounded-lg border border-border px-4 py-2 text-sm font-bold transition-colors hover:border-primary/40"
                >
                  Full details
                </Link>
                <Link
                  href={`/games/${top.game.slug}?tab=install`}
                  className="inline-flex items-center rounded-lg border border-border px-4 py-2 text-sm font-bold transition-colors hover:border-primary/40"
                >
                  How to install
                </Link>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Comparison table — extracts cleanly, unlike prose. */}
      <section className="mt-12">
        <h2 className="text-2xl font-bold">
          All free {page.commercialGame} alternatives compared
        </h2>
        <div className="mt-4 overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-sm">
            <thead className="bg-card">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">Game</th>
                <th scope="col" className="px-4 py-3 font-semibold">Genre</th>
                <th scope="col" className="px-4 py-3 font-semibold">Size</th>
                <th scope="col" className="px-4 py-3 font-semibold">Licence</th>
                <th scope="col" className="px-4 py-3 font-semibold">Platforms</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {ordered.map(({ game }) => (
                <tr key={game!.slug}>
                  <td className="px-4 py-3 font-semibold">
                    <Link
                      href={`/games/${game!.slug}`}
                      className="text-primary hover:underline"
                    >
                      {game!.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                    {game!.genres.slice(0, 2).join(" · ")}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                    {sizeLabel(game!.sizeMB)}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                    {game!.license}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {game!.platforms.join(", ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-12 space-y-6">
        {ordered.map(({ pick, game }) => (
          <div key={game!.slug} className="rounded-xl border border-border bg-card p-5">
            <h3 className="text-lg font-bold">
              <Link href={`/games/${game!.slug}`} className="hover:text-primary">
                {game!.title}
              </Link>
            </h3>
            <p className="mt-2 leading-relaxed text-muted-foreground">{pick.pitch}</p>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              <span className="font-semibold text-foreground">The difference: </span>
              {pick.differences}
            </p>
            {game!.qualityBar?.verdict && (
              <p className="mt-3 flex gap-2 border-t border-border pt-3 text-sm text-muted-foreground">
                <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                {game!.qualityBar.verdict}
              </p>
            )}
          </div>
        ))}
      </section>

      <section className="mt-12">
        <h2 className="text-2xl font-bold">Questions</h2>
        <div className="mt-3 divide-y divide-border rounded-xl border border-border bg-card">
          {faq.map((item) => (
            <div key={item.q} className="p-4">
              <h3 className="font-semibold">{item.q}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                {item.a}
              </p>
            </div>
          ))}
        </div>
      </section>

      <p className="mt-10 border-t border-border pt-6 text-sm text-muted-foreground">
        Every game here has been assessed against{" "}
        <Link href="/standards" className="font-semibold text-primary hover:underline">
          the PlayBound Bar
        </Link>{" "}
        — four published criteria for whether a free game is actually worth your time.
        Every title is tested and played before it is added.
      </p>
    </div>
  );
}
