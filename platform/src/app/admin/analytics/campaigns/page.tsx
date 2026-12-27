import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { campaignAnalytics, campaignNextSteps } from "@/lib/admin/campaignAnalytics";
import { ADMIN_TZ_COOKIE, normalizeTimeZone, zonedDaysAgo } from "@/lib/admin/zonedTime";
import { StatTile } from "@/components/ui/bits";
import { campaignPart, missions } from "../../../../../public/library-owned/campaignSamples.mjs";

function rate(count: number, eligible: number) {
  return eligible ? Math.round(100 * count / eligible) + "%" : "—";
}

export default async function CampaignAnalyticsPage({ searchParams }: {
  searchParams: Promise<{ days?: string }>;
}) {
  await connection();
  const periods = [7, 30, 90, 0];
  const requested = Number((await searchParams).days);
  const days = periods.includes(requested) ? requested : 30;
  const zone = (await cookies()).get(ADMIN_TZ_COOKIE)?.value;
  const tz = normalizeTimeZone(zone ? decodeURIComponent(zone) : null);
  const now = new Date();
  const from = days ? zonedDaysAgo(days - 1, now, tz) : null;
  const [results, steps] = await Promise.all([campaignAnalytics(from, now).catch(() => null), campaignNextSteps(from, now).catch(() => null)]);
  const rows = results?.campaigns ?? [];
  const groups = rows.reduce((sum, r) => sum + r.groups, 0);
  const due = rows.reduce((sum, r) => sum + r.due, 0);
  const finished = rows.reduce((sum, r) => sum + r.finished, 0);
  const first = rows.reduce((sum, r) => sum + (r.chapters[0]?.finished ?? 0), 0);
  return <main className="space-y-5 p-4 lg:p-8">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-2xl font-extrabold">Campaigns</h1>
      <Link className="text-sm font-semibold text-primary" href="/admin/events#campaigns">Manage campaigns →</Link>
    </header>
    <nav aria-label="Campaign start date" className="flex flex-wrap items-center gap-2 text-sm">
      <span className="mr-2 text-muted-foreground">Start date</span>
      {periods.map(n => <Link key={n} href={"?days=" + n} aria-current={days === n ? "page" : undefined}
        className="rounded-full border border-border px-3 py-1.5 aria-[current=page]:border-primary aria-[current=page]:bg-primary/10">
        {n ? "Last " + n + " days" : "All time"}
      </Link>)}
      <span className="text-xs text-muted-foreground">{tz}</span>
    </nav>
    {!results ? <p role="alert">Campaign results are unavailable. Refresh to try again.</p> : <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Groups started" value={groups.toLocaleString()} hint="One run per party or solo player"/>
        <StatTile label="Players" value={results.players.toLocaleString()} hint="Unique people in recorded results"/>
        <StatTile label="First mission finished" value={rate(first, groups)} hint={first + " of " + groups + " groups"}/>
        <StatTile label="Campaign finished" value={rate(finished, due)} hint={finished + " of " + due + " groups due to finish"}/>
      </div>
      <p className="text-sm text-muted-foreground">Each mission, race or match counts only groups whose scheduled date has arrived. Results update as groups play. Previews and bots are excluded.</p>
      {steps && <section>
        <h2 className="mb-3 text-lg font-bold">After a mission</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <StatTile label="Picked a time" value={steps.time.toLocaleString()} hint="Counted once per player and mission"/>
          <StatTile label="Used the party room" value={steps.room.toLocaleString()} hint="Opened it or came in"/>
          <StatTile label="Kept going" value={steps.go.toLocaleString()} hint="Went straight to the next one"/>
          <StatTile label="Planned times played" value={rate(steps.played, steps.times)} hint={steps.played + " of " + steps.times + " planned times so far"}/>
          <StatTile label="Rooms where someone came" value={rate(steps.joined, steps.rooms)} hint={steps.joined + " of " + steps.rooms + " party rooms"}/>
        </div>
      </section>}
      {!groups && <p className="rounded-2xl border border-border bg-card p-5">No groups started a campaign in this period.</p>}
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {rows.map(row => {
          const card = missions.find(m => m.key === row.slug) ?? missions.find(m => m.slug === row.slug);
          return <section key={row.slug} className="rounded-2xl border border-border bg-card p-5">
            <p className="text-xs font-semibold text-muted-foreground">{card?.game}</p>
            <h2 className="mt-1 text-xl font-bold">{card?.title ?? row.slug}</h2>
            <p className="mb-5 mt-1 text-sm">{row.groups} {row.groups === 1 ? "group" : "groups"} · {row.players} players · {row.finished} finished</p>
            <h3 className="mb-3 text-sm font-semibold">Groups that finished each {campaignPart(card?.slug ?? row.slug).one}</h3>
            <ol className="space-y-3">
              {row.chapters.map(ch => <li key={ch._id.index}>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span>{ch._id.index + 1}. {ch.name}</span>
                  <span className="shrink-0 tabular-nums">{ch.due ? ch.finished + " of " + ch.due + " · " + rate(ch.finished, ch.due) : "Not due yet"}</span>
                </div>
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
