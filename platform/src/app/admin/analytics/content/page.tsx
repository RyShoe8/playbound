import { AnalyticsReport, type Options } from "@/components/admin/AnalyticsReport";
import { AnalyticsRange } from "@/components/admin/AnalyticsTrend";
import Link from "next/link";
import { cookies } from "next/headers";
import { periods } from "@/lib/admin/analyticsReport";
import { ADMIN_TZ_COOKIE, normalizeTimeZone, zonedDaysAgo } from "@/lib/admin/zonedTime";
import dbConnect from "@/lib/db";
import { connection } from "next/server";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import { SectionHeader } from "@/components/ui/bits";

async function loadContentAnalytics(days: number, tz: string) {
  await dbConnect();
  const now = new Date();
  const split = zonedDaysAgo(days, now, tz);
  const createdAt = { $gte: zonedDaysAgo(days*2, now, tz), $lt: zonedDaysAgo(0, now, tz) };
  const totals = {
    count: { $sum: { $cond: [{ $gte: ["$createdAt",split] },1,0] } },
    previous: { $sum: { $cond: [{ $lt: ["$createdAt",split] },1,0] } },
  };
  const [topPaths, topGuides] = await Promise.all([
    TelemetryEvent.aggregate<{ _id: string; count: number; previous: number }>([
      {
        $match: {
          event: "page_view",
          createdAt, isBot: { $ne: true },
        },
      },
      {
        $project: {
          createdAt: 1,
          path: {
            $let: {
              vars: {
                propPath: "$properties.path",
                url: { $ifNull: ["$url", ""] },
              },
              in: {
                $cond: [
                  {
                    $and: [
                      { $ne: ["$$propPath", null] },
                      { $ne: ["$$propPath", ""] },
                    ],
                  },
                  "$$propPath",
                  {
                    $cond: [{ $eq: ["$$url", ""] }, "—", "$$url"],
                  },
                ],
              },
            },
          },
        },
      },
      { $group: { _id: "$path", ...totals } },
      { $match: {count: {$gt:0}} },
      { $sort: { count: -1 } },
      { $limit: 15 },
    ]).option({ maxTimeMS: 15000 }),
    TelemetryEvent.aggregate<{
      _id: string;
      guideId: string | null;
      gameSlug: string | null;
      count: number;
      previous: number;
    }>([
      {
        $match: {
          event: "guide_viewed",
          createdAt, isBot: { $ne: true },
        },
      },
      {
        $group: {
          _id: {
            $ifNull: [
              "$properties.guideId",
              { $ifNull: ["$properties.gameSlug", "unknown"] },
            ],
          },
          guideId: { $first: "$properties.guideId" },
          gameSlug: { $first: "$properties.gameSlug" },
          ...totals,
        },
      },
      { $match: {count: {$gt:0}} },
      { $sort: { count: -1 } },
      { $limit: 15 },
    ]).option({ maxTimeMS: 15000 }),
  ]);

  return { topPaths, topGuides, expired: +createdAt.$gte < +now - 180 * 86400000 };
}

export default async function ContentAnalyticsPage({ searchParams }: { searchParams: Promise<Options & { detail?: string }> }) {
  await connection();
  const sp = await searchParams;
  if (!sp.detail) return <AnalyticsReport view="diagnostics" options={sp} />;
  const days = periods.find(p => String(p) === sp.days) ?? 28;
  const zone = (await cookies()).get(ADMIN_TZ_COOKIE)?.value;
  const tz = normalizeTimeZone(sp.tz || (zone ? decodeURIComponent(zone) : null));
  let data: Awaited<ReturnType<typeof loadContentAnalytics>> | null = null;
  let loadError = false;

  try {
    data = await loadContentAnalytics(days, tz);
  } catch (err) {
    console.error("Failed to load content analytics", err);
    loadError = true;
  }

  const maxPath = Math.max(1, ...(data?.topPaths.map((d) => d.count) || [1]));
  const maxGuide = Math.max(1, ...(data?.topGuides.map((d) => d.count) || [1]));

  return (
    <div className="space-y-8 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <Link className="text-sm font-semibold text-primary" href={"/admin/analytics/content?days=" + days}>← Diagnostics</Link>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight">Content</h1>
        <p className="mt-1 text-muted-foreground">Last {days} complete days · {tz} · Known bots excluded · Previous totals appear below current ones.</p>
        <AnalyticsRange view="diagnostics" days={days} tz={tz} />
      </div>

      {loadError || !data ? (
        <p className="text-sm text-muted-foreground">
          Could not load content analytics. Check the database connection.
        </p>
      ) : (
        <>
          <section>
            <SectionHeader title="Top paths" />
            {data.topPaths.length === 0 ? (
              <p className="text-sm text-muted-foreground">No page views yet.</p>
            ) : (
              <ul className="space-y-2 rounded-xl border border-border bg-card p-4">
                {data.topPaths.map((row) => (
                  <li key={row._id} className="flex items-center gap-3 text-sm">
                    <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
                      {row._id || "—"}
                    </span>
                    <div className="h-2 w-32 shrink-0 overflow-hidden rounded-full bg-secondary sm:w-48">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{
                          width: `${(row.count / maxPath) * 100}%`,
                        }}
                      />
                    </div>
                    <span className="w-10 shrink-0 text-right font-semibold">{row.count}<small className="block text-muted-foreground">{data.expired ? "—" : row.previous}</small></span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <SectionHeader title="Top guides" />
            {data.topGuides.length === 0 ? (
              <p className="text-sm text-muted-foreground">No guide views yet.</p>
            ) : (
              <ul className="space-y-2 rounded-xl border border-border bg-card p-4">
                {data.topGuides.map((row) => {
                  const label =
                    (typeof row.guideId === "string" && row.guideId) ||
                    (typeof row.gameSlug === "string" && `game:${row.gameSlug}`) ||
                    String(row._id);
                  return (
                    <li key={String(row._id)} className="flex items-center gap-3 text-sm">
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{label}</span>
                      <div className="h-2 w-32 shrink-0 overflow-hidden rounded-full bg-secondary sm:w-48">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{
                            width: `${(row.count / maxGuide) * 100}%`,
                          }}
                        />
                      </div>
                      <span className="w-10 shrink-0 text-right font-semibold">{row.count}<small className="block text-muted-foreground">{row.previous}</small></span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
