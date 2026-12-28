import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { SectionHeader } from "@/components/ui/bits";
import { ADMIN_TZ_COOKIE, normalizeTimeZone } from "@/lib/admin/zonedTime";
import { loadDiagnostics, loadEngagement, loadActivity, loadCampaignStarts } from "@/lib/admin/analyticsSummary";
import { percent, periods, routes, type Report, type View } from "@/lib/admin/analyticsReport";
import { AnalyticsTrend, AnalyticsRange } from "./AnalyticsTrend";

export type Options = { days?: string; tz?: string; metric?: string; compare?: string };
const headings = { overview: "Analytics", journey: "Retention", diagnostics: "Diagnostics" };
const pill = "inline-flex items-center rounded-full border border-border bg-secondary px-3 py-1.5 text-sm font-semibold transition-colors hover:bg-secondary/70";
const panel = "min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5";
const number = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 1 });
const short = (date: string) => new Date(date).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });

export async function AnalyticsReport({ view, options }: { view: View; options: Options }) {
  await connection();
  const days = periods.find(p => String(p) === options.days) ?? 28;
  const zone = (await cookies()).get(ADMIN_TZ_COOKIE)?.value;
  const tz = normalizeTimeZone(options.tz || (zone ? decodeURIComponent(zone) : null));
  const end = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const params = new URLSearchParams({ days: String(days), tz });
  if (options.compare === "off") params.set("compare", "off");
  let report: Report | undefined;
  let first = 0;
  let previousFirst = 0;
  let previousPlayers = 0;
  let players = 0, active = 0;
  try {
    if (view === "diagnostics") report = await loadDiagnostics(days, tz, end);
    else {
      const [data, activity, campaign] = await Promise.all([
        loadEngagement(days, tz, end),
        view === "overview" ? loadActivity(days, tz, end) : [],
        view === "overview" ? loadCampaignStarts(days, tz, end).catch(() => null) : null,
      ]);
      first = data.journey[0].totals[1] ?? 0;
      previousFirst = data.journey[0].totals[0] ?? 0;
      players = data.overview.find(m => m.key === "players")?.totals[1] ?? 0;
      active = data.overview.find(m => m.key === "active")?.totals[1] ?? 0;
      previousPlayers = data.overview.find(m => m.key === "players")?.totals[0] ?? 0;
      const all = [...data.overview, ...activity, campaign ?? {
        key: "campaigns", label: "Campaigns", description: "Campaign data is unavailable. Try again later.",
        daily: Array(2 * days).fill(null), totals: [null, null] as [null, null],
      }];
      const group = (name: string, ...keys: string[]) => keys.map(key => ({ ...all.find(m => m.key === key)!, group: name }));
      report = { ...data, metrics: view === "journey" ? data.journey : [
        ...group("Overview", "active", "total", "launcher", "plays"),
        ...group("Growth", "accounts", "links", "players"),
        ...group("Installs", "installs", "manual", "clicks", "claims"),
        ...group("Play time", "hours", "session", "playtime", "sessions"),
        ...group("Community", "parties", "campaigns", "posts"),
        ...group("Launcher", "signed", "failureRate", "failures"),
      ] };
    }
  } catch (error) {
    console.error("Analytics report unavailable", error);
  }
  const from = report?.dates.at(-days) ?? "", to = report?.dates.at(-1) ?? "";
  const detail = new URLSearchParams(params);
  detail.set("from", from);
  detail.set("to", to);
  return <div className="min-w-0 space-y-6 px-4 py-6 sm:px-6 lg:px-8">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">{headings[view]}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {report && <>{short(from)} – {short(to)}, {to.slice(0, 4)} vs {short(report.dates.at(-2*days)!)} – {short(report.dates.at(-days-1)!)} · </>}{tz} · {days} complete days · Bots excluded
        </p>
      </div>
      <AnalyticsRange view={view} days={days} tz={tz} />
    </header>
    {!report ? <p role="alert" className={panel}>This report is temporarily unavailable. Refresh to try again.</p> : <>
      <AnalyticsTrend dates={report.dates} metrics={report.metrics} />
      {view !== "diagnostics" && <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className={panel}>
          <SectionHeader title="Most played games" subtitle="Ranked by hours across browser and launcher. Previous totals appear below each value." />
          {report.games?.length ? <table className="w-full text-right text-sm tabular-nums">
            <thead className="text-xs text-muted-foreground"><tr><th className="text-left">Game</th><th>Plays</th><th>Hours</th></tr></thead>
            <tbody>{report.games.map(game => <tr key={game.slug} className="border-t border-border">
              <td className="max-w-32 truncate py-2 text-left"><Link prefetch={false} className="font-semibold hover:text-primary" href={routes.journey + "?" + detail + "&game=" + encodeURIComponent(game.slug)}>{typeof game.title === "string" && game.title || game.slug}</Link></td>
              <td>{number(game.launches)}<small className="block text-muted-foreground">{number(game.previousLaunches)}</small></td><td>{number(game.hours)}<small className="block text-muted-foreground">{number(game.previousHours)}</small></td>
            </tr>)}</tbody>
          </table> : <p className="text-sm text-muted-foreground">No gameplay recorded.</p>}
          <Link prefetch={false} className="mt-4 inline-flex text-sm font-semibold text-primary" href={routes.journey + "?" + detail}>Game and edition activity →</Link>
        </section>
        <div className="space-y-4">
        <section className={panel}>
          <SectionHeader title="Player mix" subtitle="Signed-in launcher players" />
          {players ? <>
            <div className="mb-4 flex h-3 overflow-hidden rounded-full bg-muted-foreground">
              <div className="bg-primary" style={{ width: (percent(first, players) ?? 0) + "%" }}/>
            </div>
            {[["First-time", first, previousFirst], ["Returning", players-first, previousPlayers-previousFirst]].map(([name, value, previous], i) =>
              <div className="flex items-center gap-2 py-2 text-sm" key={name}>
                <i className={"size-2 rounded-sm " + (i ? "bg-muted-foreground" : "bg-primary")}/>{name}
                <b className="ml-auto tabular-nums">{number(Number(value))}</b><span className="text-xs text-muted-foreground">was {number(Number(previous))}</span>
                <span className="w-14 text-right text-muted-foreground">{percent(Number(value), players)?.toFixed(1)}%</span>
              </div>)}
            <p className="my-3 text-xs text-muted-foreground">Returning players first played before {short(from)}.</p>
          </> : <p className="mb-3 text-sm text-muted-foreground">No signed-in launches in this period.</p>}
          <Link prefetch={false} className="text-sm font-semibold text-primary" href={routes.journey + "?" + params}>Retention →</Link> <Link prefetch={false} className="ml-3 text-sm font-semibold text-primary" href={routes.people + "?" + params}>User journeys →</Link>
        </section>
        <section className={panel}>
          <SectionHeader title="Member activity" subtitle="Active PlayBounders by action. People can appear in more than one row." />
          {report.breakdown.map(row => row.rate ? null : <div key={row.label} className="mt-3 flex items-center gap-3 text-sm">
            <span className="w-2/5">{row.label}<small className="block text-muted-foreground">Previously {number(row.previous ?? 0)}</small></span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-secondary">
              <div className="h-full rounded-full bg-primary" style={{ width: (percent(row.value, active) ?? 0) + "%" }} />
            </div>
            <b className="min-w-12 text-right tabular-nums">{number(row.value)}</b>
          </div>)}
        </section>
        </div>
      </div>}
      {view === "journey" && <div>
        <section className={panel}>
          <SectionHeader title="From signup to return" subtitle="Only groups with a full observation window." />
          {report.cohorts?.map(c => {
            const rate = percent(c.converted, c.eligible);
            return <div key={c.label} className="mt-5 space-y-2">
              <div className="flex justify-between text-sm"><b>{c.label}</b><b>{rate === null ? "—" : rate.toFixed(1) + "%"}</b></div>
              <div className="h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full bg-primary" style={{ width: (rate ?? 0) + "%" }} /></div>
              <p className="text-xs text-muted-foreground">{number(c.converted)} of {number(c.eligible)} {c.lag === 6 ? "signups" : "first-time players"} · {short(report.dates.at(-days-c.lag)!)} – {short(report.dates.at(-1-c.lag)!)}</p>
            </div>;
          })}
        </section>

      </div>}
      {view === "diagnostics" && <div className="grid gap-4 lg:grid-cols-2">
        <section className={panel}>
          <SectionHeader title="Launcher coverage" subtitle="Installations and accounts are counted separately." />
          {report.breakdown.map(row => <p key={row.label} className="flex justify-between gap-2 border-b border-border py-2 text-sm last:border-0">{row.label}<b>{row.value === null ? "—" : row.rate ? row.value.toFixed(1) + "%" : number(row.value)}</b></p>)}
        </section>
        <section className={panel}>
          <SectionHeader title="Investigate" subtitle="Open the underlying activity for this period." />
          <div className="flex flex-wrap gap-2">
            <Link prefetch={false} className={pill} href={routes.overview + "?" + detail}>Event explorer</Link>
            <Link prefetch={false} className={pill} href={routes.diagnostics + "?" + params + "&detail=1"}>Top paths and guides</Link>
            <Link prefetch={false} className={pill} href="/admin/ops">Operations →</Link>
          </div>
        </section>
      </div>}
      <p className="text-xs text-muted-foreground">Updated {new Date(report.generatedAt).toLocaleString("en-US", { timeZone: tz, dateStyle: "medium", timeStyle: "short" })} · {tz}. Late launcher reports may change recent totals.</p>
    </>}
  </div>;
}
