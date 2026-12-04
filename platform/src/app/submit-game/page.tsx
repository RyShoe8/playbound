import Link from "next/link";
import type { Metadata } from "next";
import { SubmitGameForm } from "@/components/SubmitGameForm";
import { pageMetadata } from "@/lib/seo";
import { FreeHostingNote } from "@/components/submissions/FreeHostingNote";

export const metadata: Metadata = pageMetadata({
  title: "Submit a Game",
  description:
    "Know a great free or affordable game that clears the PlayBound Bar? Submit it for assessment against our four published criteria.",
  path: "/submit-game",
});

export default function SubmitGamePage() {
  return (
    <div className="mx-auto max-w-lg space-y-6 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">Submit a game</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Know a great free game, or an affordable paid game with lasting value through mods, total conversions, or excellent multiplayer? Tell us about it. Submissions are
          reviewed by the team — approved titles are added to the curated catalog manually.
        </p>
      </div>
      <FreeHostingNote noun="game" />
      <div className="flex gap-4 text-sm font-semibold text-primary"><Link href="/submit-mod">Submit a mod</Link><Link href="/submit-edition">Submit an edition</Link></div>
      <SubmitGameForm />
    </div>
  );
}
