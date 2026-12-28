"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { periods, routes, periodLabel, changeLabel, formatValue as format, type Period } from "@/lib/admin/analyticsReport";
import { useMemo, useRef } from "react";
import type { Metric } from "@/lib/admin/analyticsReport";

const Chart = dynamic(() => import("./AnalyticsChart"), {
  ssr: false, loading: () => <div className="h-56 animate-pulse rounded-lg bg-muted/40 sm:h-64" />,
});

const short = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
function Delta({ metric }: { metric: Metric }) {
  const [before, now] = metric.totals;
  const inverse = ["failureRate", "failures", "risk", "riskValue", "lost", "down", "refunds", "disputes", "failed"].includes(metric.key);
  const tone = before == null || now == null || now === before || !before ? "text-muted-foreground"
    : (now > before) !== inverse ? "text-play" : "text-rose-400";
  return <span className={tone}>{changeLabel(metric.totals, metric.rate)}</span>;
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

export function AnalyticsRange({ view, days, tz }: { view: keyof typeof routes; days: Period | undefined; tz: string }) {
  const search = useSearchParams();
  return <nav aria-label="Reporting period" className="flex flex-wrap gap-2">
    {periods.map(n => {
      const query = new URLSearchParams({ days: String(n) });
      if (view !== "subscriptions") query.set("tz", tz);
      for (const key of ["product", "plan", "user", "q", "kind", "window", "detail"]) {
        const value = search.get(key);
        if (value) query.set(key, value);
      }
      const selected = search.get("metric");
      if (selected) query.set("metric", selected);
      if (search.get("compare") === "off") query.set("compare", "off");
      return <Link prefetch={false} key={n} aria-current={days === n ? "page" : undefined}
        className="rounded-full border border-border bg-secondary px-3 py-1.5 text-sm font-semibold transition-colors hover:bg-secondary/70 aria-[current=page]:border-primary aria-[current=page]:bg-primary/15"
        href={routes[view] + "?" + query} title={n === 90 ? "90 complete days" : undefined}>{periodLabel(n)}</Link>;
    })}
  </nav>;
}

export function AnalyticsTrend({ metrics, dates }: { metrics: Metric[]; dates: string[] }) {
  const search = useSearchParams();
  const metric = metrics.find(m => m.key === search.get("metric")) ?? metrics[0];
  const compare = search.get("compare") !== "off";
  const chart = useRef<HTMLDivElement>(null);
  const extra = metrics.slice(4);
  const groups = [...new Set(extra.map(m => m.group ?? "More metrics"))];
  const select = (key: string) => {
    choose("metric", key);
    const rect = chart.current?.getBoundingClientRect();
    if (rect && (rect.top < 0 || rect.top > window.innerHeight * 0.7)) chart.current?.scrollIntoView({ block: "start" });
  };
  const labels = useMemo(() => {
    const start = dates.length - metric.daily.length - (metric.lag ?? 0);
    return dates.slice(start, start + metric.daily.length).map(d => short.format(new Date(d)));
  }, [dates, metric]);
  const n = labels.length / 2;
  return (
    <section className="min-w-0 space-y-4" aria-label="Trends">
      <div role="group" aria-label="Choose a metric" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {metrics.slice(0,4).map(m => (
          <button key={m.key} type="button" aria-pressed={metric === m} onClick={() => select(m.key)}
            className="group flex min-w-0 flex-col justify-between rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-primary/50 aria-pressed:border-primary aria-pressed:bg-primary/10 sm:p-4">
            <span className="block text-xs font-medium tracking-wide text-muted-foreground uppercase group-aria-pressed:text-foreground">{m.label}</span>
            <span className="mt-1 flex w-full flex-wrap items-center justify-between gap-1">
              <span className="break-all text-xl font-bold tabular-nums sm:text-2xl">{format(m.totals[1], m)}</span>
              <Sparkline metric={m} />
            </span>
            <span className="mt-1 block text-xs text-muted-foreground">{compare ? <><Delta metric={m}/> · was {format(m.totals[0], m)}</> : "Selected period"}</span>
          </button>
        ))}
      </div>
      <div className={extra.length ? "grid items-start gap-4 lg:grid-cols-[minmax(24rem,2fr)_minmax(0,3fr)]" : ""}>
      {extra.length > 0 && <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <h2 className="font-bold">Compare metrics</h2>
          <span className="text-xs text-muted-foreground">Select a row to chart it</span>
        </div>
        {groups.map(group => <div key={group} role="group" aria-label={group}>
          <div className="grid grid-cols-[minmax(0,1fr)_21%_21%_19%] items-center bg-secondary/60 px-3 py-2 text-right text-xs text-muted-foreground">
            <strong className="text-left text-foreground">{group}</strong><span>Current</span><span>Previous</span><span>Change</span>
          </div>
          {extra.filter(m => (m.group ?? "More metrics") === group).map(m =>
            <button type="button" key={m.key} aria-pressed={m === metric} onClick={() => select(m.key)}
              className="grid w-full grid-cols-[minmax(0,1fr)_21%_21%_19%] items-center border-t border-border/60 px-3 py-2.5 text-right text-xs tabular-nums transition-colors hover:bg-secondary/60 aria-pressed:bg-primary/10 aria-pressed:text-foreground aria-pressed:shadow-[inset_3px_0_var(--primary)] sm:text-sm">
              <span className="pr-1 text-left font-medium">{m.label}</span>
              <strong className="break-words">{format(m.totals[1],m)}</strong>
              <span className="break-words text-muted-foreground">{format(m.totals[0],m)}</span>
              <span className="break-words"><Delta metric={m}/></span>
            </button>)}
        </div>)}
      </div>}
      <div ref={chart} className="order-first min-w-0 scroll-mt-24 rounded-xl border border-border bg-card p-4 sm:p-5 lg:sticky lg:top-20 lg:order-last">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div aria-live="polite">
            <h2 className="text-xl font-bold tracking-tight">{metric.label}</h2>
            <p className="mt-1 flex flex-wrap items-baseline gap-2 text-sm tabular-nums text-muted-foreground">
              <strong className="text-2xl text-foreground">{format(metric.totals[1], metric)}</strong>
              {compare && <>vs {format(metric.totals[0], metric)} · <Delta metric={metric}/></>}
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input className="size-4 accent-primary" type="checkbox" checked={compare}
              onChange={e => { choose("compare", e.target.checked ? "" : "off"); }} /> Show previous
          </label>
        </div>
        <div className="my-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-2"><i className="w-5 border-t-2 border-primary"/>{labels[n]} – {labels.at(-1)}</span>
          {compare && <span className="flex items-center gap-2"><i className="w-5 border-t-2 border-dashed border-muted-foreground"/>{labels[0]} – {labels[n-1]}</span>}
          {metric.lag && <span>Only groups with a full observation window</span>}
        </div>
        {metric.daily.slice(compare ? 0 : n).every(v => v === null)
          ? <p className="py-14 text-center text-sm text-muted-foreground">No comparable data for this period.</p>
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
      </div>
    </section>
  );
}
