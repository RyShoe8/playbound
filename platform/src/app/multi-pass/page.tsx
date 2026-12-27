import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { mediaEnabled } from "@/lib/playTogether/media";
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
  title: "Multi Pass | Guaranteed Party Slots",
  description:
    "Guarantee 4, 8, 12 or 16 PlayBound party slots from $5 a month, even when community slots run out.",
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
          <h1 className="text-3xl font-extrabold tracking-tight lg:text-4xl">Multi Pass guarantees your party slots.</h1>
          <p className="text-lg text-muted-foreground">From $5 a month, four of you can start a party even when every community slot is taken. When all {free} community slots are available, the same pass fits up to {free + 4} people.</p>
          {mediaEnabled() && <p className="text-sm text-muted-foreground">Party voice and a 720p30 screen share are free. With Multi Pass, you can stream up to 1080p60, share while a friend is streaming and use higher-quality audio.</p>}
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
