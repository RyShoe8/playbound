import Link from "next/link";
import { Metadata } from "next";
import { WorkspaceSections } from "@/components/shell/WorkspaceSections";
import { FriendsView } from "@/components/friends/FriendsView";
import { partyGamesForViewer } from "@/lib/multiplayer/partyGames.server";
import { GENRES } from "@/lib/gamePayload";
import { privateMetadata } from "@/lib/seo";

/*
 * Not indexed. Everything here is scoped to the signed-out visitor's empty
 * session, so a crawler sees a friends list with no friends — a thin page that
 * competes for nothing and dilutes the quality signal across the site.
 */
export const metadata: Metadata = privateMetadata("Friends");

export default async function FriendsPage() {
  const games = await partyGamesForViewer();
  return (
    <div className="w-full space-y-4 px-4 py-8 sm:px-6 lg:px-8">
      <div className="phone-hide"><WorkspaceSections area="play" active="friends" /></div>
      <Link className="phone-only text-sm font-semibold text-primary" href="/multiplayer?section=schedule">Scheduled parties →</Link>
      <FriendsView
        games={games}
        genres={[...GENRES]}
      />
    </div>
  );
}
