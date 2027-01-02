"use client";

import Link from "next/link";
import { IntegrationTotals } from "@/components/admin/integrations/IntegrationTotals";
import { ServerFileCheck } from "./ServerFileCheck";
import { useMemo, useState } from "react";
import { filterOpenChecks, type integrationInbox, type OpenCheck } from "@/lib/integrations/inbox";
import { INTEGRATION_STATUS_LABELS, INTEGRATION_SYSTEM_LABELS } from "@/lib/integrations/types";

export function IntegrationChecks({ inbox }: { inbox: ReturnType<typeof integrationInbox> }) {
  const { checks, games, totals } = inbox;
  const [status, setStatus] = useState<OpenCheck["status"] | "all">("all");
  const [system, setSystem] = useState("");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(200);
  const systems = useMemo(() => {
    const counts = new Map<OpenCheck["system"], number>();
    for (const check of checks) counts.set(check.system, (counts.get(check.system) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]);
  }, [checks]);
  const visible = filterOpenChecks(checks, status, system, query);
  const tabs = [["all", "All", checks.length], ["failed", "Failed", totals.failed], ["blocked", "Blocked", totals.blocked]] as const;

  return (
    <section id="integration" className="space-y-3 scroll-mt-20">
      <h2 className="text-lg font-bold">Integration problems</h2>
      <IntegrationTotals totals={totals} />
      {([["Live player checks", inbox.players], ["Rental requirements", inbox.rentals], ["Not offered yet", inbox.notOffered]] as const).map(([label, rows]) =>
        rows.length > 0 && (
          <details key={label} className="rounded-lg border border-border bg-card p-3 text-sm">
            <summary className="cursor-pointer font-medium">{label} ({rows.length})</summary>
            <ul className="mt-2 divide-y divide-border">
              {rows.map(row => (
                <li key={row.slug + "/" + row.system} className="py-2">
                  <Link href={"/admin/games/" + row.slug + "/status"} className="font-medium hover:underline">{row.title}</Link>
                  {" · "}{INTEGRATION_SYSTEM_LABELS[row.system]}
                  <p className="text-muted-foreground">{row.detail}</p>
                </li>
              ))}
            </ul>
          </details>
        ))}
      {!checks.length ? (
        <p className="text-sm text-muted-foreground">No failed or blocked integration steps.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {checks.length} open {checks.length === 1 ? "check" : "checks"} across {games} {games === 1 ? "game" : "games"}.
            {" "}Each game counts once per system. A blocked check stays open until its remaining requirements are met.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Check status" className="flex rounded-lg bg-secondary p-1 text-sm">
              {tabs.map(([value, label, count]) => (
                <button type="button" key={value} aria-pressed={status === value}
                  onClick={() => setStatus(value)}
                  className={`rounded-md px-2 py-1.5 font-medium sm:px-3 ` + (status === value ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                  {label} <span className="ml-1 tabular-nums">{count}</span>
                </button>
              ))}
            </div>
            <select aria-label="Integration system" value={system} onChange={e => setSystem(e.target.value)}
              className="h-10 max-w-full rounded-lg border border-border bg-card px-3 text-sm">
              <option value="">All systems</option>
              {systems.map(([key, count]) => <option key={key} value={key}>{INTEGRATION_SYSTEM_LABELS[key]} ({count})</option>)}
            </select>
            <input type="search" aria-label="Search games and check details" placeholder="Search games or details"
              value={query} onChange={e => setQuery(e.target.value)}
              className="h-10 min-w-0 flex-1 basis-48 rounded-lg border border-border bg-card px-3 text-sm" />
          </div>
          <div className="flex items-center gap-3 text-sm text-muted-foreground" role="status">
            {visible.length ? `Showing ${Math.min(limit, visible.length)} of ${visible.length} matching checks` : "No matching checks."}
            {(status !== "all" || system || query) && (
              <button type="button" className="font-medium text-foreground hover:underline"
                onClick={() => { setStatus("all"); setSystem(""); setQuery(""); setLimit(200); }}>Clear filters</button>
            )}
          </div>
          {visible.length > 0 && (
            <ul className="divide-y divide-border rounded-xl border border-border bg-card">
              {visible.slice(0, limit).map(check => (
                <li key={`${check.slug}:${check.system}`} className="grid gap-2 px-4 py-3 text-sm lg:grid-cols-[14rem_10rem_minmax(0,1fr)] lg:gap-4">
                  <Link href={`/admin/games/${check.slug}/status`} prefetch={false} className="font-semibold hover:underline">
                    {check.title}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">{check.catalogStatus}</span>
                  </Link>
                  <div className="flex flex-wrap items-baseline gap-2 lg:block">
                    <span className="font-medium">{INTEGRATION_SYSTEM_LABELS[check.system]}</span>
                    <span className={`text-xs font-semibold lg:block ` + (check.status === "failed" ? "text-red-700 dark:text-red-400" : "text-amber-800 dark:text-amber-400")}>
                      {INTEGRATION_STATUS_LABELS[check.status]}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="break-words leading-relaxed text-muted-foreground">{check.detail}</p>
                    {check.system === "dedicatedServer" && check.status === "blocked" && <ServerFileCheck slug={check.slug} />}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {visible.length > limit && <button type="button" onClick={() => setLimit(limit + 200)}
            className="rounded-lg border border-border px-3 py-2 text-sm hover:bg-secondary">Show more checks</button>}
        </>
      )}
    </section>
  );
}
