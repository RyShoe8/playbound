import { notFound } from "next/navigation";
import { ComparisonGuide } from "@/components/guides/ComparisonGuide";
import { guideEntries } from "@/components/guides/catalog";
import { getGame } from "@/lib/catalog";
import { comparisonsBySlug } from "@/lib/data/comparisons";
import { availableComparisons } from "@/lib/comparisonsAvailable";
import { pageMetadata, sizeLabel } from "@/lib/seo";
import { JsonLd, graph, faqSchema, breadcrumbSchema, ORGANIZATION_ID } from "@/components/JsonLd";
import { absoluteUrl } from "@/lib/site";

export async function generateStaticParams() {
  // Mindustry vs Factorio has its own guide page in ../mindustry-vs-factorio.
  return (await availableComparisons())
    .filter((c) => c.slug !== "mindustry-vs-factorio")
    .map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const cmp = comparisonsBySlug.get(slug);
  if (!cmp) return { title: "Not Found" };

  return pageMetadata({
    title: [`${cmp.title} — Which Should You Play?`, `${cmp.title}: Which to Play?`, cmp.title],
    description: cmp.verdict,
    path: `/compare/${cmp.slug}`,
  });
}

export default async function ComparePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const cmp = comparisonsBySlug.get(slug);
  if (!cmp) notFound();

  // Prefer a published listing even when we also have an external fallback.
  const [gameA, gameB] = await Promise.all([getGame(cmp.aSlug), getGame(cmp.bSlug)]);
  if (!gameA || (!gameB && !cmp.bExternal)) notFound();

  const rows = cmp.rows.map((row) =>
    row.aspect.toLowerCase() === "download size"
      ? {
          ...row,
          a: gameA.sizeMB > 0 ? sizeLabel(gameA.sizeMB) : row.a,
          b: gameB && gameB.sizeMB > 0 ? sizeLabel(gameB.sizeMB) : row.b,
        }
      : row,
  );

  const nameA = gameA.title;
  const nameB = gameB?.title ?? cmp.bExternal!.name;

  const faq = [
    { q: `${nameA} or ${nameB} — which should I play?`, a: cmp.verdict },
    { q: `Who should choose ${nameA}?`, a: cmp.chooseA },
    { q: `Who should choose ${nameB}?`, a: cmp.chooseB },
  ];
  const games = await guideEntries(gameB ? [gameA, gameB] : [gameA]);
  return (
    <>
      <JsonLd
        data={graph(
          {
            "@type": "Article",
            headline: cmp.title,
            description: cmp.verdict,
            url: absoluteUrl(`/compare/${cmp.slug}`),
            author: { "@id": ORGANIZATION_ID },
            publisher: { "@id": ORGANIZATION_ID },
            isAccessibleForFree: true,
          },
          faqSchema(faq),
          breadcrumbSchema([
            { name: "Home", path: "/" },
            { name: "Compare", path: "/compare" },
            { name: cmp.title, path: `/compare/${cmp.slug}` },
          ]),
        )}
      />

      <ComparisonGuide cmp={{ ...cmp, rows }} games={games} faq={faq} />
    </>
  );
}
