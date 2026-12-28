import { connection } from "next/server";
import { cookies } from "next/headers";
import Link from "next/link";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { findPeople, journeyKinds, loadPerson } from "@/lib/admin/analyticsPeople";
import { periodFor, routes } from "@/lib/admin/analyticsReport";
import { ADMIN_TZ_COOKIE, normalizeTimeZone, zonedDaysAgo } from "@/lib/admin/zonedTime";
import { AnalyticsRange } from "@/components/admin/AnalyticsTrend";

type Options = { days?: string; tz?: string; q?: string; user?: string; kind?: string; cursor?: string; window?: string };
const panel = "min-w-0 rounded-xl border border-border bg-card p-4";
const selected = "rounded-lg border border-border px-3 py-2 hover:bg-secondary aria-[current=page]:border-primary aria-[current=page]:bg-primary/10";

export default async function People({ searchParams }: { searchParams: Promise<Options> }) {
  await connection();
  const session = await getServerSession(authOptions);
  if (session?.user?.role !== "admin") return <p className="p-6">Only administrators can view individual activity.</p>;
  const sp = await searchParams;
  const days = periodFor(sp.days);
  const zone = (await cookies()).get(ADMIN_TZ_COOKIE)?.value;
  const tz = normalizeTimeZone(sp.tz || (zone && decodeURIComponent(zone)));
  const end = zonedDaysAgo(0, new Date(), tz);
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0,50) : "";
  const user = typeof sp.user === "string" ? sp.user : "";
  const period = sp.window === "previous" || sp.window === "today" ? sp.window : "current";
  const kind = sp.kind && Object.hasOwn(journeyKinds, sp.kind) ? sp.kind : "";
  const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: tz, month: "short", day: "numeric", year: "numeric" });
  const range = (offset: number) => day(zonedDaysAgo(offset+days, end, tz)) + " – " + day(zonedDaysAgo(offset+1, end, tz));
  const href = (change: Record<string,string>) => {
    const params = new URLSearchParams();
    for (const [key,value] of Object.entries({ days: String(days), tz, q, user, kind, window: period, ...change }))
      if (value) params.set(key,value);
    return routes.people + "?" + params;
  };
  const [people, person] = await Promise.all([
    findPeople(q).catch(() => null),
    user ? loadPerson(user,days,tz,end,period,kind,sp.cursor).catch(() => undefined) : null,
  ]);
  return <main className="min-w-0 space-y-5 px-4 py-6 sm:px-6 lg:px-8">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-3xl font-extrabold tracking-tight">User journeys</h1>
        <p className="mt-1 text-sm text-muted-foreground">Signed-in activity only · {days} complete days · {tz}</p></div>
      <AnalyticsRange view="people" days={days} tz={tz} />
    </header>
    <div className="grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <aside className={panel}>
        <form className="mb-4 space-y-2" method="get" action={routes.people}>
          <input type="hidden" name="days" value={days}/><input type="hidden" name="tz" value={tz}/>
          <label className="text-sm font-semibold" htmlFor="find-person">Find a PlayBounder</label>
          <div className="flex gap-2"><input key={q} id="find-person" type="search" name="q" placeholder="Username" maxLength={50} defaultValue={q}
            className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2 py-2 text-sm" />
          <button className="rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground">Search</button></div>
        </form>
        <h2 className="mb-2 text-xs font-semibold text-muted-foreground">{q ? "Matching usernames" : "Newest accounts"}</h2>
        {!people ? <p role="alert">Search is unavailable.</p> : !people.length ? <p>No matching usernames.</p> :
          <div className="grid grid-cols-2 gap-1 lg:grid-cols-1">{people.map(p => <Link key={p.id} prefetch={false}
            href={href({ user: p.id, kind:"" }) + "#person"} aria-current={user === p.id ? "page" : undefined}
            className="truncate rounded-lg px-2 py-2 text-sm hover:bg-secondary aria-[current=page]:bg-primary/15 aria-[current=page]:text-primary">{p.name}</Link>)}</div>}
      </aside>
      {!person ? <section className={panel}>{!user ? "Select a username to see the pages they visited, games they played and actions they took." :
        person === null ? "Account unavailable." : "Could not load this journey. Try again."}</section> :
        <section id="person" className="min-w-0 scroll-mt-20 space-y-4">
          <div className={panel}>
            <h2 className="break-words text-xl font-bold">{person.name}</h2>
            {person.joined && <p className="text-sm text-muted-foreground">Joined {day(person.joined)}</p>}
            <div className="my-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
              {person.counts.map(c => <Link prefetch={false} key={c.label} className={selected} aria-current={kind === c.label ? "page" : undefined}
                href={href({ kind: kind === c.label ? "" : c.label })}>
                <span className="block text-xs">{c.label}</span><b className="text-xl">{c.current}</b>
                <span className="block text-xs text-muted-foreground">was {c.previous}</span>
              </Link>)}
            </div>
            <p className="text-xs text-muted-foreground">Actions in the last {days} complete days vs the previous {days}, including clicks and attempts. Select a category to filter the timeline.</p>
          </div>
          <div className={panel} id="timeline">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">{kind || "All activity"}</h2>
              {(kind || sp.cursor) && <Link className="text-sm font-semibold text-primary" href={href({kind:""})}>Show all activity</Link>}
            </div>
            <div className="mb-4 flex flex-wrap gap-2 text-xs">{(["today","current","previous"] as const).map(key => <Link key={key} prefetch={false}
              className={selected} aria-current={key === period ? "page" : undefined} href={href({window: key})}>
              {key === "today" ? "Today so far" : (key === "previous" ? "Previous" : "Current") + " · " + range(key === "previous" ? days : 0)}</Link>)}</div>
            {period === "previous" && days === 90 && <p className="text-xs text-muted-foreground">The oldest page views may have expired after 180 days.</p>}
            {!person.rows.length && <p className="py-6 text-sm text-muted-foreground">No matching activity for these dates.</p>}
            <ol>{person.rows.map((row,i) => <li key={i}>
              {(!i || day(person.rows[i-1].at) !== day(row.at)) && <h3 className="mb-1 mt-5 text-sm font-bold">{day(row.at)}</h3>}
              {i > 0 && day(person.rows[i-1].at) === day(row.at) && +person.rows[i-1].at - +row.at >= 1800000 &&
                <p className="my-2 text-center text-xs text-muted-foreground">{Math.floor((+person.rows[i-1].at - +row.at)/60000)} minutes between actions</p>}
              <div className="flex items-baseline gap-3 border-t border-border py-3 text-sm">
                <time className="w-20 shrink-0 text-xs tabular-nums text-muted-foreground" dateTime={row.at.toISOString()}>{row.at.toLocaleTimeString("en-US",{timeZone:tz,hour:"numeric",minute:"2-digit",second:"2-digit"})}</time>
                <span className="min-w-0 flex-1 break-words"><b>{row.label}</b>{row.detail && <span className="block text-muted-foreground">{row.detail}</span>}</span>
                {row.launcher && <span className="text-xs text-primary">Launcher</span>}
              </div>
            </li>)}</ol>
            {person.next && <Link prefetch={false} href={href({cursor: person.next}) + "#timeline"} className="text-sm font-bold text-primary">Older activity →</Link>}
          </div>
        </section>}
    </div>
  </main>;
}
