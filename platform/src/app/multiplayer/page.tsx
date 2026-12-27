import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/db";
import LibraryEntry from "@/lib/models/LibraryEntry";
import LibraryModEntry from "@/lib/models/LibraryModEntry";
import { MultiplayerHome } from "@/components/MultiplayerHome";
import { redirect } from "next/navigation";
import { pageMetadata } from "@/lib/seo";
import { listDiscoverableGames } from "@/lib/access/discover";
import { getMultiplayerActivitySnapshot } from "@/lib/multiplayer/activity";
import { listOpenPublicParties } from "@/lib/playTogether/party";
import { inPreview } from "@/lib/preview";
import { listPublicEvents } from "@/lib/events/service";
import { supportsMultiplayer } from "@/lib/multiplayer/support";
import { JsonLd, graph, itemListSchema, breadcrumbSchema } from "@/components/JsonLd";

export const metadata: Metadata = pageMetadata({
  title: "Multiplayer — Open Parties, Live Servers & Looking to Play · PlayBound",
  description:
    "See who’s playing, find a server with room for you, or start a party and send your friends the link.",
  path: "/multiplayer",
  images: ["/multiplayer/opengraph-image"],
});

export default async function MultiplayerPage({searchParams}: {searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  await connection();
  const query = await searchParams;
  if(query.section==="friends"){
    const next = new URLSearchParams();
    for(const [key,value] of Object.entries(query)){
      if(key!=="section" && value)for(const part of [value].flat())next.append(key,part);
    }
    redirect("/friends"+(next.size ? "?"+next : ""));
  }
  const session = await getServerSession(authOptions);
  let installedGameSlugs: string[] = [];
  let installedModSlugs: string[] = [];

  const [discoverable, initialActivity, initialParties, initialEvents] = await Promise.all([
    listDiscoverableGames().catch(() => []),
    getMultiplayerActivitySnapshot().catch(() => null),
    listOpenPublicParties(20).catch(() => []),
    inPreview("party") ? undefined : listPublicEvents({ limit: 40, eventType: "party" }).catch(() => []),
  ]);
  const allowedSlugs = discoverable.map((g) => g.slug);

  if (session?.user) {
    try {
      await dbConnect();
      const [games, mods] = await Promise.all([
        LibraryEntry.find({ userId: session.user.id, installed: true }).select("gameSlug").lean(),
        LibraryModEntry.find({ userId: session.user.id, installed: true }).select("modSlug").lean(),
      ]);
      installedGameSlugs = games.map((g) => String(g.gameSlug));
      installedModSlugs = mods.map((m) => String(m.modSlug));
    } catch (err) {
      console.error("Multiplayer page library load failed:", err);
    }
  }

  const multiplayerGames = discoverable.filter(supportsMultiplayer);

  return (
    <>
      <JsonLd
        data={graph(
          itemListSchema(
            "PlayBound Multiplayer Games",
            "Free and affordable games with live parties, community servers, or looking-to-play matchmaking on PlayBound.",
            "/multiplayer",
            multiplayerGames
          ),
          // Events are marked up on their own pages, not here: Google wants one
          // event per page, and a hub listing several is not eligible.
          breadcrumbSchema([{ name: "Multiplayer", path: "/multiplayer" }])
        )}
      />
      <Suspense
        fallback={
          <div className="flex min-h-[400px] items-center justify-center p-8 text-sm text-muted-foreground">
            Loading multiplayer hub…
          </div>
        }
      >
        <MultiplayerHome
          roomOffers={process.env.PLAYBOUND_ROOM_OFFERS === "1"}
          roomsEnabled={process.env.PLAYBOUND_ROOMS_READ === "1" && process.env.PLAYBOUND_ROOMS_WEB === "1"}
          installedGameSlugs={installedGameSlugs}
          installedModSlugs={installedModSlugs}
          signedIn={Boolean(session?.user)}
          allowedSlugs={allowedSlugs}
          initialActivity={initialActivity}
          initialParties={initialParties}
          initialEvents={initialEvents}
        />
      </Suspense>
    </>
  );
}
