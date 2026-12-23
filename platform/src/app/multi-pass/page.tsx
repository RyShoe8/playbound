import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { multiPassPublic } from "@/lib/multiPass/visibility";
import { MultiPassMark } from "@/components/MultiPassBadge";
import { mostPopularGameSlugs } from "@/lib/catalog";
import { exclusiveLibrary } from "@/lib/multiPass/access";
import { passGames } from "@/lib/multiPass/passGames";
import { plans } from "@/lib/multiPass/plans";
import { config } from "@/lib/multiPass/store";
import { pageMetadata } from "@/lib/seo";
import { PassFlow } from "./PassFlow";
import { connection } from "next/server";
import { Suspense } from "react";
export const metadata: Metadata = multiPassPublic ? pageMetadata({
  title: "Multi Pass | Bigger Parties for Your Whole Crew",
  description:
    "Bring up to 12 more friends to your PlayBound parties. One pass covers the whole party, from $5 a month.",
  path: "/multi-pass",
}) : { robots: { index: false } };

// Preview builds show the page for review. Nothing can be bought there while it is hidden.
const visible = () => multiPassPublic || process.env.VERCEL_ENV === "preview" || process.env.PLAYBOUND_LOCAL_PREVIEW === "1";

export default function MultiPass() {
  if (!visible()) notFound();
  return <Suspense fallback={<p>Loading Multi Pass…</p>}><MultiPassContent /></Suspense>;
}

async function MultiPassContent() {
  await connection();
  const [{ games, boost, free }, settings, popular, exclusives] = await Promise.all([
    passGames(), config(), mostPopularGameSlugs(1000).catch(() => [] as string[]), exclusiveLibrary(null, false),
  ]);
  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex items-center gap-5" data-hosting-extra>
        <MultiPassMark size={76} />
        <div className="space-y-1">
          <h1 className="text-3xl font-extrabold tracking-tight lg:text-4xl">Multi Pass makes room for the whole crew.</h1>
          <p className="text-lg text-muted-foreground">Bigger parties for everyone you play with. Pick your games, choose your party size and go.</p>
        </div>
      </header>
      {!multiPassPublic && <p className="rounded-xl border border-primary/30 bg-primary/10 p-4 text-sm"><strong>Preview only.</strong> Multi Pass is hidden from the public, so nothing can be bought here.</p>}
      <PassFlow
        list={games}
        free={free}
        boost={boost}
        popular={popular}
        exclusives={exclusives.map(({ slug, title, coverImage }) => ({ slug, title, coverImage }))}
        plans={plans.map((plan, i) => ({ ...plan, available: settings.plans[i].available }))}
        onSale={multiPassPublic}
      />
    </div>
  );
}
