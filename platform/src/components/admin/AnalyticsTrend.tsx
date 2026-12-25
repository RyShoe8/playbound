"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { periods, routes, type View, type Period } from "@/lib/admin/analyticsReport";
import { useMemo, useState } from "react";
import type { Metric, Point } from "@/lib/admin/analyticsReport";

const Chart = dynamic(() => import("./AnalyticsChart"), {
  ssr: false, loading: () => <div className="h-56 animate-pulse rounded-lg bg-muted/40 sm:h-64" />,
});

const short = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
function format(v: Point, metric: Metric) {
  if (v === null) return "—";
  if (metric.rate) return v.toFixed(1) + "%";
  if (metric.key === "hours" && v > 0 && v < 0.1) return "<0.1";
  return v.toLocaleString("en-US", { maximumFractionDigits: metric.key === "hours" ? 1 : 0 });
}

function change(metric: Metric) {
  const [before, now] = metric.totals;
  if (now === null) return "No eligible accounts";
  if (before === null || (!metric.rate && before === 0)) return "No baseline";
  const delta = metric.rate ? now - before : 100 * (now - before) / before;
  return (delta > 0 ? "+" : "") + delta.toFixed(1) + (metric.rate ? " pp" : "%") + " vs prior";
}

function Sparkline({ metric }: { metric: Metric }) {
  const values = metric.daily.slice(metric.daily.length / 2);
  const data = values.filter(v => v != null);
  if (data.length < 2) return null;
  const min = Math.min(...data), span = Math.max(Math.max(...data) - min, 0.01);
  const path = values.map((v, i) => v === null ? "" :
    (values[i - 1] == null ? "M" : "L") + (i * 80 / (values.length - 1)).toFixed(1) + " " + (24 - (v - min) * 22 / span).toFixed(1)
  ).join(" ");
  return <svg viewBox="0 0 80 26" className="hidden h-6 w-16 text-muted-foreground group-aria-pressed:text-primary lg:block" aria-hidden>
    <path d={path} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" fill="none" />
  </svg>;
}

// Native history keeps metric and comparison changes local, including browser back/forward.
function choose(key: string, value: string) {
  const url = new URL(window.location.href);
  if (value) url.searchParams.set(key, value);
  else url.searchParams.delete(key);
  window.history.replaceState(null, "", url);
}

export function AnalyticsRange({ view, days, tz }: { view: View; days: Period; tz: string }) {
  const search = useSearchParams();
  return <nav aria-label="Reporting period" className="flex flex-wrap gap-2">
    {periods.map(n => {
      const query = new URLSearchParams({ days: String(n), tz });
      const selected = search.get("metric");
      if (selected) query.set("metric", selected);
      if (search.get("compare") === "off") query.set("compare", "off");
      return <Link prefetch={false} key={n} aria-current={days === n ? "page" : undefined}
        className="rounded-full border border-border bg-secondary px-3 py-1.5 text-sm font-semibold transition-colors hover:bg-secondary/70 aria-[current=page]:border-primary aria-[current=page]:bg-primary/15"
        href={routes[view] + "?" + query}>{n} days</Link>;
    })}
  </nav>;
}

export function AnalyticsTrend({ metrics, dates }: { metrics: Metric[]; dates: string[] }) {
  const search = useSearchParams();
  const metric = metrics.find(m => m.key === search.get("metric")) ?? metrics[0];
  const [compare, setCompare] = useState(search.get("compare") !== "off");
  const labels = useMemo(() => {
    const start = dates.length - metric.daily.length - (metric.lag ?? 0);
    return dates.slice(start, start + metric.daily.length).map(d => short.format(new Date(d)));
  }, [dates, metric]);
  const n = labels.length / 2;
  return (
    <section className="min-w-0 space-y-4" aria-label="Trends">
      <div role="group" aria-label="Choose a metric" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {metrics.map(m => (
          <button key={m.key} type="button" aria-pressed={metric === m} onClick={() => choose("metric", m.key)}
            className="group rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-primary/50 aria-pressed:border-primary aria-pressed:bg-primary/10 sm:p-4">
            <span className="block text-xs font-medium tracking-wide text-muted-foreground uppercase group-aria-pressed:text-foreground">{m.label}</span>
            <span className="mt-1 flex flex-wrap items-center justify-between gap-1">
              <span className="text-2xl font-bold tabular-nums">{format(m.totals[1], m)}</span>
              <Sparkline metric={m} />
            </span>
            <span className="mt-1 block text-xs text-muted-foreground">{compare ? change(m) : m.rate ? "Complete cohorts" : "Selected period"}</span>
          </button>
        ))}
      </div>
      <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold tracking-tight" aria-live="polite">{metric.label} by day</h2>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input className="size-4 accent-primary" type="checkbox" checked={compare}
              onChange={e => { setCompare(e.target.checked); choose("compare", e.target.checked ? "" : "off"); }} /> Compare periods
          </label>
        </div>
        <div className="my-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-2"><i className="w-5 border-t-2 border-primary"/>{labels[n]} – {labels.at(-1)}</span>
          {compare && <span className="flex items-center gap-2"><i className="w-5 border-t-2 border-dashed border-muted-foreground"/>{labels[0]} – {labels[n-1]}</span>}
          {metric.lag && <span>Only groups with a full observation window</span>}
        </div>
        {metric.daily.slice(compare ? 0 : n).every(v => v === null)
          ? <p className="py-14 text-center text-sm text-muted-foreground">No eligible accounts in this period.</p>
          : <Chart metric={metric} dates={labels} compare={compare} />}
        <p className="mt-3 border-t border-border pt-3 text-sm text-muted-foreground">{metric.description}</p>
        <details className="mt-2">
          <summary className="cursor-pointer text-sm font-semibold text-primary">Daily data</summary>
          <table className="mt-3 w-full text-right text-xs tabular-nums sm:text-sm">
            <thead><tr><th className="text-left">Date</th><th>Value</th>{compare && <><th>Prior date</th><th>Prior</th></>}</tr></thead>
            <tbody>{labels.slice(n).map((label, i) => <tr key={i} className="border-t border-border">
              <td className="py-2 text-left">{label}</td><td>{format(metric.daily[n+i], metric)}</td>
              {compare && <><td>{labels[i]}</td><td>{format(metric.daily[i], metric)}</td></>}
            </tr>)}</tbody>
          </table>
        </details>
      </div>
    </section>
  );
}
