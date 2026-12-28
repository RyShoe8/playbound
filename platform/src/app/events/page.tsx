import { connection } from "next/server";
import type { Metadata } from "next";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { filterDiscoverableBySlug } from "@/lib/access/discover";
import { eventGameOptions } from "@/lib/events/gameOptions";
import { getGame, listGames } from "@/lib/catalog";
import { listPublicEvents } from "@/lib/events/service";
import { canAccessTesting } from "@/lib/requestIncludesTesting";
import { campaignCatalog } from "@/lib/events/campaignShelf.server";
import { NewEventsSchedule } from "@/components/new/NewEventsSchedule";
import { JsonLd, graph, breadcrumbSchema } from "@/components/JsonLd";
import { absoluteUrl } from "@/lib/site";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Tournaments and campaigns",
  description: "Enter a tournament or lead your team through a PlayBound campaign.",
  path: "/events",
});

export default async function EventsPage() {
  // Per-request by nature: live data, the signed-in viewer, or both.
  // Reads the database before it reads anything request-scoped, which
  // Cache Components will not allow during a prerender.
  await connection();
  const eventsRaw = await listPublicEvents({ limit: 80 });
  const session = await getServerSession(authOptions);
  const [catalog, gameOptions] = await Promise.all([
    campaignCatalog(session?.user?.id, canAccessTesting(session?.user)),
    session?.user ? listGames().then(games => eventGameOptions(games).sort((a,b) => a.title.localeCompare(b.title))) : undefined,
  ]);
  const events = await filterDiscoverableBySlug(eventsRaw.filter(event=>event.eventType==="tournament"||event.eventType==="campaign"), (e) => e.gameSlug);

  const titles = new Map<string, string>();
  await Promise.all(
    [
      ...new Set(
        events
          .map((e) => e.gameSlug)
          .filter(Boolean) as string[]
      ),
    ].map(async (slug) => {
      const g = await getGame(slug);
      if (g) titles.set(slug, g.title);
    })
  );

  return <div className="new-page new-events-page">
      <JsonLd data={graph(
        { "@type": "CollectionPage", name: "PlayBound Events", url: absoluteUrl("/events"), description: "Tournaments and campaigns on PlayBound." },
        breadcrumbSchema([{ name: "Events", path: "/events" }])
      )} />
      <NewEventsSchedule events={[...events].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))} titles={Object.fromEntries(titles)} catalog={catalog} gameOptions={gameOptions} />
    </div>;
}
