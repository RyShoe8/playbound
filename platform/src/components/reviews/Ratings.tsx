import Link from "next/link";
import { ExternalLink, Newspaper, Users } from "@/components/icons";
import { cn } from "@/lib/utils";
import { formatOutletScore, normalizedScore, toneForScore, type RatingTone } from "@/lib/ratings";
import type { Ratings } from "@/lib/ratingsData";

const TONE_BG: Record<RatingTone, string> = {
  positive: "bg-emerald-500 text-black",
  mixed: "bg-amber-400 text-black",
  negative: "bg-red-500 text-white",
};

/** The square score tile used for both ratings and for each outlet's score. */
export function ScoreTile({
  value,
  tone,
  size = "md",
  className,
}: {
  value: string | null;
  tone: RatingTone | null;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md font-extrabold tabular-nums",
        size === "sm" && "h-7 min-w-7 px-1 text-xs",
        size === "md" && "h-10 min-w-10 px-1.5 text-base",
        size === "lg" && "h-16 min-w-16 px-2 text-2xl",
        tone ? TONE_BG[tone] : "border border-border bg-muted text-muted-foreground",
        className
      )}
    >
      {value ?? "tbd"}
    </span>
  );
}

/**
 * Compact pair for the hero: Editorial and Community side by side. Renders
 * nothing when neither has anything to show, so unreviewed games keep a clean
 * hero. Links to the Reviews tab, where the numbers are explained.
 */
export function RatingBadges({ ratings, href }: { ratings: Ratings; href: string }) {
  const { editorial, community } = ratings;
  if (editorial.totalCount === 0 && community.count === 0) return null;
  return (
    <Link
      href={href}
      className="desk-ratings-link inline-flex flex-wrap items-center gap-3 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-white transition hover:bg-black/55"
    >
      <span className="inline-flex items-center gap-2">
        <ScoreTile size="sm" value={editorial.score == null ? null : String(editorial.score)} tone={editorial.verdict?.tone ?? null} />
        <span className="text-xs leading-tight">
          <span className="block font-semibold">Editorial</span>
          <span className="block text-white/70">
            {editorial.score == null ? "No reviews yet" : `${editorial.scoredCount} ${editorial.scoredCount === 1 ? "review" : "reviews"}`}
          </span>
        </span>
      </span>
      <span className="inline-flex items-center gap-2">
        {community.score == null ? <span aria-hidden className="inline-grid place-items-center bg-white/10 text-amber-300 rounded-lg size-8">★</span> :
          <ScoreTile size="sm" value={community.score.toFixed(1)} tone={community.verdict?.tone ?? null} className="rounded-full" />}
        <span className="text-xs leading-tight">
          <span className="block font-semibold">Community</span>
          <span className="block text-white/70">
            {community.count ? community.count + (community.count === 1 ? " rating" : " ratings") : "Rate this game"}
          </span>
        </span>
      </span>
    </Link>
  );
}

function SummaryCard({
  icon: Icon,
  title,
  tile,
  verdict,
  detail,
}: {
  icon: typeof Users;
  title: string;
  tile: React.ReactNode;
  verdict: string;
  detail: string;
}) {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-border bg-card p-5">
      {tile}
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          <Icon className="size-3.5" /> {title}
        </p>
        <p className="mt-0.5 font-bold">{verdict}</p>
        <p className="text-sm text-muted-foreground">{detail}</p>
      </div>
    </div>
  );
}

/** Both aggregates, explained, at the top of a Reviews tab. */
export function RatingsSummary({ ratings, subject, artwork }: { ratings: Ratings; subject: string; artwork?:string }) {
  const { editorial, community } = ratings;
  return (
    <div className="pb-scores grid gap-3 sm:grid-cols-2" style={artwork ? {backgroundImage:"url("+JSON.stringify(artwork)+")"} : undefined}>
      <SummaryCard
        icon={Newspaper}
        title="Editorial Rating"
        tile={<ScoreTile size="lg" value={editorial.score == null ? null : String(editorial.score)} tone={editorial.verdict?.tone ?? null} />}
        verdict={editorial.verdict?.label ?? "No reviews yet"}
        detail={
          editorial.score == null
            ? `Shown as soon as an outlet review of ${subject} with a score is in.`
            : `Average of ${editorial.scoredCount} published outlet ${editorial.scoredCount === 1 ? "review" : "reviews"}, out of 100.`
        }
      />
      <SummaryCard
        icon={Users}
        title="Community Rating"
        tile={
          <ScoreTile
            size="lg"
            className="rounded-full"
            value={community.score == null ? null : community.score.toFixed(1)}
            tone={community.verdict?.tone ?? null}
          />
        }
        verdict={community.verdict?.label ?? "No ratings yet"}
        detail={
          community.score == null
            ? `Shown as soon as a PlayBound player rates ${subject}.`
            : `From ${community.count} PlayBound player ${community.count === 1 ? "rating" : "ratings"}, out of 10.`
        }
      />
    </div>
  );
}

/** Outlet snippets, highest score first, each linking out to the full review. */
export function EditorialReviewList({ ratings }: { ratings: Ratings }) {
  if (ratings.reviews.length === 0) return null;
  return (
    <section>
      <h3 className="text-xl font-bold">Editorial reviews</h3>
      <p className="mb-3 text-xs text-muted-foreground">
        Scores are shown out of 100. Each source keeps its original grade.
      </p>
      <div className="pb-press">
        {ratings.reviews.map((r) => {
          const n = normalizedScore(r);
          return (
            <article key={r.id} className="pb-review">
              <span className="pb-byline" aria-hidden>{r.mark || r.outlet.slice(0,2)}</span>
              <ScoreTile value={n == null ? "—" : String(n)} tone={n == null ? null : toneForScore(n)} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                  <span className="font-bold">{r.outlet}</span>
                  {r.author && <span className="text-muted-foreground">by {r.author}</span>}
                  {formatOutletScore(r) && <span className="text-muted-foreground">· scored {formatOutletScore(r)}</span>}
                  {r.publishedAt && (
                    <time dateTime={r.publishedAt} className="text-muted-foreground">
                      ·{" "}
                      {new Date(r.publishedAt).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" })}
                    </time>
                  )}
                </p>
                {r.summary || r.snippet ? <p className="pb-copy">
                  <small>{r.summary ? r.excerptSource ? "Summary of published excerpt" : "Review summary" : "Outlet preview"}</small>
                  {r.summary || r.snippet}
                </p> : <p className="pb-copy">{n == null ? "Source link only" : "Score only"}</p>}
                <a
                  href={r.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
                >
                  {r.excerptSource ? "Original source" : "Read the full review"} <ExternalLink className="size-3.5" />
                </a>
                {r.excerptSource && <a className="ml-4 text-sm text-primary" href={r.excerptSource}
                  rel="noopener noreferrer nofollow" target="_blank">Excerpt on Metacritic</a>}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
