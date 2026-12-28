import { AnalyticsRange } from "@/components/admin/AnalyticsTrend";
import { periodFor } from "@/lib/admin/analyticsReport";
import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { campaignAnalytics, campaignNextSteps } from "@/lib/admin/campaignAnalytics";
import { ADMIN_TZ_COOKIE, normalizeTimeZone, zonedDaysAgo } from "@/lib/admin/zonedTime";
import { StatTile } from "@/components/ui/bits";
import { campaignPart, previewCards } from "../../../../../public/library-owned/campaignSamples.mjs";

function rate(count: number, eligible: number) {
  return eligible ? Math.round(100 * count / eligible) + "%" : "—";
}

export default async function CampaignAnalyticsPage({ searchParams }: {
  searchParams: Promise<{ days?: string; tz?: string }>;
}) {
  await connection();
  const sp = await searchParams;
  const days = periodFor(sp.days);
  const lifetime = sp.days === "0";
  const zone = (await cookies()).get(ADMIN_TZ_COOKIE)?.value;
  const tz = normalizeTimeZone(sp.tz || (zone ? decodeURIComponent(zone) : null));
  const end = zonedDaysAgo(0, new Date(), tz);
  const now = new Date(+end - 1);
  const from = lifetime ? null : zonedDaysAgo(days, end, tz);
  const earlier = zonedDaysAgo(days * 2, end, tz);
  const priorEnd = new Date(+(from ?? end) - 1);
  const [results, steps, prior, past] = await Promise.all([
    campaignAnalytics(from, now).catch(() => null), campaignNextSteps(from, now).catch(() => null),
    from ? campaignAnalytics(earlier, now, priorEnd).catch(() => null) : null,
    from ? campaignNextSteps(earlier, priorEnd).catch(() => null) : null,
  ]);
  function totals(data: typeof results) {
    const rows = data?.campaigns ?? [];
    return {
      groups: rows.reduce((sum,r) => sum+r.groups,0),
      due: rows.reduce((sum,r) => sum+r.due,0),
      finished: rows.reduce((sum,r) => sum+r.finished,0),
      first: rows.reduce((sum,r) => sum+(r.chapters[0]?.finished ?? 0),0),
    };
  }
  const { groups, due, finished, first } = totals(results);
  const before = totals(prior);
  const rows = results?.campaigns ?? [];
  const comparison = (value: string | number | undefined) => lifetime ? "" : "Previously " + (value ?? "—");
  const date = (d: Date) => d.toLocaleDateString("en-US", {timeZone:tz, month:"short", day:"numeric"});
  return <main className="space-y-5 p-4 lg:p-8">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-2xl font-extrabold">Campaigns</h1>
      <Link className="text-sm font-semibold text-primary" href="/admin/events#campaigns">Manage campaigns →</Link>
    </header>
    <div className="flex flex-wrap items-center gap-3">
      <AnalyticsRange view="campaigns" days={lifetime ? undefined : days} tz={tz}/>
      <Link className="text-sm font-semibold text-primary" href={"?days=0&tz=" + encodeURIComponent(tz)}>All time</Link>
      <span className="text-sm text-muted-foreground">{from ? date(from) + " – " + date(now) + " vs " + date(earlier) + " – " + date(priorEnd) : "All completed days"} · {tz}</span>
    </div>
    {!results ? <p role="alert">Campaign results are unavailable. Refresh to try again.</p> : <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Groups started" value={groups.toLocaleString()} hint={comparison(prior ? before.groups : undefined)}/>
        <StatTile label="Players" value={results.players.toLocaleString()} hint={comparison(prior?.players)}/>
        <StatTile label="First mission finished" value={rate(first, groups)} hint={first + " of " + groups + " · " + comparison(prior ? rate(before.first,before.groups) : undefined)}/>
        <StatTile label="Campaign finished" value={rate(finished, due)} hint={finished + " of " + due + " due · " + comparison(prior ? rate(before.finished,before.due) : undefined)}/>
      </div>
      <p className="text-sm text-muted-foreground">Each mission, race or match counts only groups whose scheduled date has arrived. Runs are grouped by first scheduled mission. Results update as groups play, so older groups have had more time to finish. Previews and bots are excluded.</p>
      {steps && <section>
        <h2 className="mb-3 text-lg font-bold">After a mission</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <StatTile label="Picked a time" value={steps.time.toLocaleString()} hint={comparison(past?.time)}/>
          <StatTile label="Used the party room" value={steps.room.toLocaleString()} hint={comparison(past?.room)}/>
          <StatTile label="Kept going" value={steps.go.toLocaleString()} hint={comparison(past?.go)}/>
          <StatTile label="Planned times played" value={rate(steps.played, steps.times)} hint={steps.played + " of " + steps.times + " · " + comparison(past ? rate(past.played,past.times) : undefined)}/>
          <StatTile label="Rooms where someone came" value={rate(steps.joined, steps.rooms)} hint={steps.joined + " of " + steps.rooms + " · " + comparison(past ? rate(past.joined,past.rooms) : undefined)}/>
        </div>
      </section>}
      {!groups && <p className="rounded-2xl border border-border bg-card p-5">No groups started a campaign in this period.</p>}
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {rows.map(row => {
          const old = prior?.campaigns.find(p => p.slug === row.slug);
          const card = previewCards.find(m => (m.collection ? m.key : m.slug) === row.slug);
          return <section key={row.slug} className="rounded-2xl border border-border bg-card p-5">
            <p className="text-xs font-semibold text-muted-foreground">{card?.game}</p>
            <h2 className="mt-1 text-xl font-bold">{card?.title ?? row.slug}</h2>
            <p className="mb-5 mt-1 text-sm">{row.groups} {row.groups === 1 ? "group" : "groups"} · {row.players} players · {row.finished} finished{prior && <small className="block text-muted-foreground">Previously {old?.groups ?? 0} groups · {old?.players ?? 0} players · {old?.finished ?? 0} finished</small>}</p>
            <h3 className="mb-3 text-sm font-semibold">Groups that finished each {campaignPart(card?.slug??row.slug).one}</h3>
            <ol className="space-y-3">
              {row.chapters.map(ch => <li key={ch._id.index}>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span>{ch._id.index + 1}. {ch.name}</span>
                  <span className="shrink-0 tabular-nums">{ch.due ? ch.finished + " of " + ch.due + " · " + rate(ch.finished, ch.due) : "Not due yet"}</span>
                </div>
                {prior && <p className="text-right text-xs text-muted-foreground">Previously {old?.chapters.find(item => item._id.index === ch._id.index)?.finished ?? 0} finished</p>}
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
                  <div className="h-full rounded-full bg-primary" style={{ width: ch.due ? rate(ch.finished, ch.due) : 0 }}/>
                </div>
              </li>)}
            </ol>
          </section>;
        })}
      </div>
    </>}
  </main>;
}
