import Link from "next/link";
import type { LaunchHealthRow } from "@/lib/admin/launchHealthShared";

export function LaunchHealthCard({ rows, unavailable, days, gameSlug }: { rows: LaunchHealthRow[]; unavailable: boolean; days: number; gameSlug: string }) {
  const failures = rows.filter(row => row.failed > 0 || row.shortSessions > 0);
  const shown = failures.slice(0, 50);
  const formatRate = (rate: number | null) => rate === null ? "—" : `${rate.toFixed(1)}%`;
  return (
    <section className="rounded-xl border border-border bg-card p-5" aria-labelledby="launch-health-heading">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="launch-health-heading" className="text-lg font-bold">Which games need a launch fix?</h2>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">Ranked by reported early exits, then launch failures and sessions under one minute. Launch and session rates are separate, split by edition and operating system.</p>
        </div>
        <form action="/admin/ops" className="flex items-center gap-2">
          {gameSlug && <input type="hidden" name="game" value={gameSlug} />}
          <input type="hidden" name="family" value="launcher" />
          <label htmlFor="launch-health-days" className="text-sm">Window</label>
          <select id="launch-health-days" name="days" defaultValue={days} className="rounded-md border border-border bg-background px-2 py-1.5 text-sm">
            <option value="1">24 hours</option><option value="7">7 days</option><option value="30">30 days</option>
          </select>
          <button className="rounded-md bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground">Apply</button>
        </form>
      </div>
      {unavailable ? <p role="status" className="mt-4 text-sm text-muted-foreground">Launch telemetry is unavailable. Refresh to try again.</p>
        : !rows.length ? <p className="mt-4 text-sm text-muted-foreground">No launch outcomes reported in this window. This does not establish compatibility.</p>
        : !failures.length ? <p className="mt-4 text-sm text-muted-foreground">No launch failures reported across {rows.reduce((sum, row) => sum + row.outcomes, 0)} recorded outcomes.</p>
        : <>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Launch issues over the last {days} days</caption>
              <thead className="border-b border-border text-xs text-muted-foreground"><tr>
                <th scope="col" className="p-2">Game / edition</th><th scope="col" className="p-2">System</th><th scope="col" className="p-2">Early exits</th><th scope="col" className="p-2">Sessions under 60s</th><th scope="col" className="p-2">All failures</th><th scope="col" className="p-2">Outcomes</th><th scope="col" className="p-2">Failure codes</th><th scope="col" className="p-2">Next step</th>
              </tr></thead>
              <tbody>{shown.map(row => <tr key={JSON.stringify([row.slug, row.edition, row.platform])} className="border-b border-border/50 align-top">
                <th scope="row" className="p-2 font-medium"><Link prefetch={false} href={`/admin/ops?game=${encodeURIComponent(row.slug)}&family=launcher&days=${days}`} className="text-primary hover:underline">{row.slug}</Link><div className="text-xs font-normal text-muted-foreground">{row.edition}</div></th>
                <td className="p-2">{row.platform}</td>
                <td className="p-2 font-semibold">{row.earlyExits} <span className="font-normal text-muted-foreground">({formatRate(row.earlyExitRate)})</span></td>
                <td className="p-2">{row.shortSessions} <span className="text-muted-foreground">({formatRate(row.shortSessionRate)} of {row.endedSessions} ended sessions)</span>{row.endedSessions < 10 && <div className="text-xs text-muted-foreground">Small session sample</div>}</td>
                <td className="p-2">{row.failed} <span className="text-muted-foreground">({formatRate(row.failureRate)})</span></td>
                <td className="p-2">{row.outcomes}{row.lowSample && <div className="text-xs text-muted-foreground">Small sample</div>}</td>
                <td className="p-2"><ul className="space-y-1">{row.codes.slice(0, 3).map(item => <li key={item.code} className="break-all text-xs">{item.code} × {item.count}</li>)}</ul></td>
                <td className="p-2"><Link prefetch={false} href={`/admin/games/${encodeURIComponent(row.slug)}/edit`} className="block text-primary hover:underline">Edit game recipe</Link><Link prefetch={false} href={`/admin/games/${encodeURIComponent(row.slug)}/editions`} className="mt-1 block text-primary hover:underline">Edition recipes</Link></td>
              </tr>)}</tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Showing {shown.length} of {failures.length} affected game/edition/system combinations. Early exits are launcher reports, not confirmed crashes; Steam handoffs, missing runtimes and missing game data are excluded from that column. Short sessions are completed sessions under 60 seconds, not confirmed crashes; a player may have quit normally. Incomplete sessions are excluded. Sessions are not added to launch failures or their denominator. Fewer than 10 outcomes are marked as a small sample.</p>
        </>}
    </section>
  );
}
