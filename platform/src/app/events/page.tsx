import Link from "next/link";
import { connection } from "next/server";
import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { filterDiscoverableBySlug } from "@/lib/access/discover";
import { getGame } from "@/lib/catalog";
import { listPublicEvents } from "@/lib/events/service";
import { NewEventsSchedule } from "@/components/new/NewEventsSchedule";
import { JsonLd, graph, breadcrumbSchema } from "@/components/JsonLd";
import { absoluteUrl } from "@/lib/site";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Tournaments and campaigns",
  description: "Enter a tournament or take a team through a five-map PlayBound campaign.",
  path: "/events",
});

export default async function EventsPage() {
  // Per-request by nature: live data, the signed-in viewer, or both.
  // Reads the database before it reads anything request-scoped, which
  // Cache Components will not allow during a prerender.
  await connection();
  const eventsRaw = await listPublicEvents({ limit: 80 });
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
      <header className="new-page-heading"><div><p className="new-eyebrow">Competition</p><h1>Events</h1><p>Want to settle a rivalry tonight? Enter a tournament. For a longer run, bring your team back for each campaign mission and see how the story ends.</p></div>
        {<Link href="/events/create" className="new-button primary"><Plus className="size-4" /> Create event</Link>}
      </header>
      <div className="pb-event-index">
        <NewEventsSchedule events={[...events].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))} titles={Object.fromEntries(titles)} />
      </div>
    </div>;
}
