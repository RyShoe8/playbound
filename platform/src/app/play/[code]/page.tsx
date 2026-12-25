import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { getGame } from "@/lib/catalog";
import { discordPlay } from "@/lib/discord/play.server";
import { StartPlayButton } from "@/components/friends/StartPlayButton";
import { privateMetadata } from "@/lib/seo";

export const metadata = privateMetadata("Play together");

/** Where the Play button from the Discord /play command lands. */
export default function PlayPage(props: { params: Promise<{ code: string }> }) {
  return <Suspense fallback={<p className="p-6" role="status">Opening party…</p>}><Play {...props} /></Suspense>;
}

async function Play({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const play = await discordPlay(code);
  if (!play) notFound();
  if (play.partyId) redirect(`/party/${play.partyId}?via=discord`);
  const game = await getGame(play.gameSlug);
  if (!game) notFound();
  const signedIn = Boolean(await getFriendsUserId());
  const here = encodeURIComponent(`/play/${code}`);
  return (
    <div className="mx-auto flex min-h-[65vh] max-w-xl flex-col justify-center px-4 py-12 text-center sm:px-6">
      <div className="rounded-2xl border border-border bg-card p-8">
        <h1 className="text-3xl font-extrabold">Play {game.title}</h1>
        <p className="mt-4 text-muted-foreground">
          {signedIn
            ? "You’re the first one here. Open the party and everyone else who presses Play joins you."
            : "Sign up or sign in to open the party."}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {signedIn ? <StartPlayButton code={code} /> : (
            <>
              <Link href={`/signup?from=party&next=${here}`} className="rounded-lg bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground">Sign Up</Link>
              <Link href={`/login?callbackUrl=${here}`} className="rounded-lg border border-border px-5 py-2.5 text-sm font-bold">Sign In</Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
