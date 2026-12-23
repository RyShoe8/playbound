import { JsonLd, ORGANIZATION_ID, breadcrumbSchema, faqSchema, graph, itemListSchema } from "@/components/JsonLd";
import { BestCouchCoop, COUCH_FAQ, COUCH_TRAIL, COUCH_SLUGS } from "@/components/guides/couch/BestCouchCoop";
import { gamesFor } from "@/lib/catalog";
import { pageMetadata } from "@/lib/seo";
import { absoluteUrl } from "@/lib/site";

const PATH = "/collections/best-couch-coop";
const DESCRIPTION =
  "Couch co-op games for two, four or eight people on one PC, many of them free. Use controllers, a keyboard or your phones, and see what fits your sofa tonight.";

export const metadata = pageMetadata({
  title: "Best Couch Co-op Games for PC",
  description: DESCRIPTION,
  path: PATH,
  type: "article",
});

export default async function BestCouchCoopPage() {
  const games = await gamesFor(COUCH_SLUGS);
  return (
    <>
      <JsonLd
        data={graph(
          {
            "@type": "Article",
            headline: "Best Couch Co-op Games for PC",
            description: DESCRIPTION,
            url: absoluteUrl(PATH),
            author: { "@id": ORGANIZATION_ID },
            publisher: { "@id": ORGANIZATION_ID },
            isAccessibleForFree: true,
          },
          itemListSchema("Best Couch Co-op Games for PC", DESCRIPTION, PATH, games),
          faqSchema(COUCH_FAQ),
          breadcrumbSchema(COUCH_TRAIL)
        )}
      />
      <BestCouchCoop />
    </>
  );
}
