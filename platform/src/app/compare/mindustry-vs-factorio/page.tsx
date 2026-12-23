import { JsonLd, ORGANIZATION_ID, breadcrumbSchema, faqSchema, graph } from "@/components/JsonLd";
import { MindustryVsFactorio, VERSUS_FAQ, VERSUS_TRAIL } from "@/components/guides/versus/MindustryVsFactorio";
import { pageMetadata } from "@/lib/seo";
import { absoluteUrl } from "@/lib/site";

const PATH = "/compare/mindustry-vs-factorio";
const DESCRIPTION =
  "Mindustry is free and puts your factory under attack. Factorio costs $35 and never goes on sale. Cut the same belt in both, then see what your group would pay.";

export const metadata = pageMetadata({
  title: ["Mindustry vs Factorio: Which Should You Play?", "Mindustry vs Factorio"],
  description: DESCRIPTION,
  path: PATH,
  type: "article",
});

export default function MindustryVsFactorioPage() {
  return (
    <>
      <JsonLd
        data={graph(
          {
            "@type": "Article",
            headline: "Mindustry vs Factorio",
            description: DESCRIPTION,
            url: absoluteUrl(PATH),
            author: { "@id": ORGANIZATION_ID },
            publisher: { "@id": ORGANIZATION_ID },
            isAccessibleForFree: true,
          },
          faqSchema(VERSUS_FAQ),
          breadcrumbSchema(VERSUS_TRAIL)
        )}
      />
      <MindustryVsFactorio />
    </>
  );
}
