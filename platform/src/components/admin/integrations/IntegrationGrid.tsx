"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  INTEGRATION_STATUSES,
  INTEGRATION_STATUS_LABELS,
  INTEGRATION_SYSTEMS,
  INTEGRATION_SYSTEM_LABELS,
  INTEGRATION_SYSTEM_SHORT,
  type GameIntegrationReport,
  type IntegrationStatus,
  type IntegrationSystem,
} from "@/lib/integrations/types";
import { IntegrationStatusBadge } from "./IntegrationStatusBadge";

const CATALOG_STATUSES = ["all", "published", "playtest", "ready", "testing", "draft", "watchlist"] as const;

/** Games × systems. Click a game for its Status page; filter to find gaps. */
export function IntegrationGrid({ reports }: { reports: GameIntegrationReport[] }) {
  const [query, setQuery] = useState("");
  const [catalogStatus, setCatalogStatus] = useState<(typeof CATALOG_STATUSES)[number]>("published");
  const [system, setSystem] = useState<IntegrationSystem | "any">("any");
  const [status, setStatus] = useState<IntegrationStatus | "gaps" | "any">("any");

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const systems = system === "any" ? INTEGRATION_SYSTEMS : [system];
    const matches = (s: IntegrationStatus) =>
      status === "any" ? true : status === "gaps" ? s === "todo" || s === "failed" || s === "blocked" : s === status;
    return reports.filter(
      (r) =>
        (catalogStatus === "all" || r.catalogStatus === catalogStatus) &&
        (!q || r.title.toLowerCase().includes(q) || r.slug.includes(q)) &&
        (status === "any" || systems.some((s) => matches(r.systems[s].status)))
    );
  }, [reports, query, catalogStatus, system, status]);

  const totals = useMemo(() => {
    const out = {} as Record<IntegrationSystem, number>;
    for (const s of INTEGRATION_SYSTEMS) {
      out[s] = rows.filter((r) => r.systems[s].status === "todo" || r.systems[s].status === "failed").length;
    }
    return out;
  }, [rows]);

  const select = "h-9 rounded-lg border border-input bg-secondary/50 px-3 text-sm font-medium outline-none focus:border-ring";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search games"
          className="h-9 min-w-[220px] rounded-lg border border-input bg-secondary/50 px-3 text-sm outline-none focus:border-ring"
        />
        <select aria-label="Catalog status" value={catalogStatus} onChange={(e) => setCatalogStatus(e.target.value as typeof catalogStatus)} className={select}>
          {CATALOG_STATUSES.map((s) => (
            <option key={s} value={s}>{s === "all" ? "All statuses" : s[0].toUpperCase() + s.slice(1)}</option>
          ))}
        </select>
        <select aria-label="System" value={system} onChange={(e) => setSystem(e.target.value as typeof system)} className={select}>
          <option value="any">Any system</option>
          {INTEGRATION_SYSTEMS.map((s) => (
            <option key={s} value={s}>{INTEGRATION_SYSTEM_LABELS[s]}</option>
          ))}
        </select>
        <select aria-label="Integration status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className={select}>
          <option value="any">Any state</option>
          <option value="gaps">Gaps (to do, failed, blocked)</option>
          {INTEGRATION_STATUSES.map((s) => (
            <option key={s} value={s}>{INTEGRATION_STATUS_LABELS[s]}</option>
          ))}
        </select>
        <span className="text-xs text-muted-foreground">{rows.length} games</span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-secondary/60 text-left">
            <tr>
              <th className="sticky left-0 z-10 bg-secondary px-3 py-2 font-semibold">Game</th>
              <th className="px-2 py-2 font-semibold">Done</th>
              {INTEGRATION_SYSTEMS.map((s) => (
                <th key={s} className="px-1 py-2 text-center text-xs font-semibold" title={`${INTEGRATION_SYSTEM_LABELS[s]}: ${totals[s]} to do or failed in this view`}>
                  {INTEGRATION_SYSTEM_SHORT[s]}
                  <div className="text-[10px] font-normal text-muted-foreground">{totals[s] || ""}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.slug} className="border-t border-border hover:bg-secondary/30">
                <td className="sticky left-0 z-10 bg-background px-3 py-1.5">
                  <Link href={`/admin/games/${r.slug}/status`} prefetch={false} className="font-semibold hover:underline">
                    {r.title}
                  </Link>
                  <div className="text-[11px] text-muted-foreground">{r.catalogStatus}</div>
                </td>
                <td className="px-2 py-1.5 text-xs tabular-nums text-muted-foreground">{r.done}/{r.total}</td>
                {INTEGRATION_SYSTEMS.map((s) => (
                  <td key={s} className="px-1 py-1.5 text-center">
                    <IntegrationStatusBadge
                      compact
                      status={r.systems[s].status}
                      title={`${INTEGRATION_SYSTEM_LABELS[s]}: ${INTEGRATION_STATUS_LABELS[r.systems[s].status]}. ${r.systems[s].detail}`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        ✓ live · ? unverified · • to do · ! blocked · ✕ failed · – not applicable. Hover a cell for the detail.
      </p>
    </div>
  );
}
