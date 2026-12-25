"use client";
import { countGames } from "@/lib/catalogCounts";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  campaignLevels,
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

const CATALOG_STATUSES = ["all", "campaign scope", "published", "playtest", "ready", "testing", "draft", "watchlist"] as const;

/** Games × systems. Click a game for its Status page; filter to find gaps. */
export function IntegrationGrid({ reports }: { reports: GameIntegrationReport[] }) {
  const [query, setQuery] = useState("");
  const [catalogStatus, setCatalogStatus] = useState<(typeof CATALOG_STATUSES)[number]>("published");
  const [system, setSystem] = useState<IntegrationSystem | "any">("any");
  const [status, setStatus] = useState<IntegrationStatus | "gaps" | "any">("any");

  const [level, setLevel] = useState("");
  const [capture, setCapture] = useState("");
  const reviewing = system === "campaigns";
  const assessment = (r: GameIntegrationReport) => r.campaignReview?.declined ? "Declined" : r.campaignReview?.level ??
    (r.systems.campaigns.status === "na" ? "Not applicable" : "Needs review");

  const captures = [...new Set(reports.flatMap(r => r.campaignReview ? [r.campaignReview.capture] : []))].sort();
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const systems = system === "any" ? INTEGRATION_SYSTEMS : [system];
    const matches = (s: IntegrationStatus) =>
      status === "any" ? true : status === "gaps" ? s === "todo" || s === "failed" || s === "blocked" : s === status;
    const filtered = reports.filter(
      (r) =>
        (catalogStatus === "all" || r.catalogStatus === catalogStatus ||
          (catalogStatus === "campaign scope" && ["published","ready","testing"].includes(r.catalogStatus))) &&
        (!reviewing || !capture || r.campaignReview?.capture === capture) &&
        (!reviewing || !level || (level === "queued" ? r.campaignReview?.queued : assessment(r) === level)) &&
        (!q || r.title.toLowerCase().includes(q) || r.slug.includes(q)) &&
        (status === "any" || systems.some((s) => matches(r.systems[s].status)))
    );
    if (reviewing && level === "queued") {
      filtered.sort((a, b) => (a.campaignReview?.priority ?? Number.MAX_SAFE_INTEGER) - (b.campaignReview?.priority ?? Number.MAX_SAFE_INTEGER));
    }
    return filtered;
  }, [reports, query, catalogStatus, system, status, reviewing, level, capture]);

  const totals = useMemo(() => {
    const out = {} as Record<IntegrationSystem, number>;
    for (const s of INTEGRATION_SYSTEMS) {
      out[s] = rows.filter((r) => ["todo","failed","blocked"].includes(r.systems[s].status)).length;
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
          {CATALOG_STATUSES.filter(s=>reviewing || s!=="campaign scope").map((s) => (
            <option key={s} value={s}>{s === "all" ? "All statuses" : s === "campaign scope" ? "Published, Ready & Testing" : s[0].toUpperCase() + s.slice(1)}</option>
          ))}
        </select>
        <select aria-label="System" value={system} onChange={(e) => {
          const next = e.target.value as typeof system;
          if(next === "campaigns" && catalogStatus === "published") setCatalogStatus("campaign scope");
          if(next !== "campaigns" && catalogStatus === "campaign scope") setCatalogStatus("published");
          setSystem(next);
        }} className={select}>
          <option value="any">Any system</option>
          {INTEGRATION_SYSTEMS.map((s) => (
            <option key={s} value={s}>{INTEGRATION_SYSTEM_LABELS[s]}</option>
          ))}
        </select>
        {reviewing && <select className={select} aria-label="Campaign assessment" value={level} onChange={e => {
          const value = e.target.value;
          if ((value === "queued" || value === "Declined") && catalogStatus === "campaign scope") setCatalogStatus("all");
          setLevel(value);
        }}>
          <option value="">All assessments</option>
          <option value="queued">Queued for implementation</option>
          <option value="Declined">Declined</option>
          {campaignLevels.map(label=><option key={label}>{label}</option>)}
        </select>}
        {reviewing && <select className={select} aria-label="Campaign result capture" value={capture} onChange={e=>setCapture(e.target.value)}>
          <option value="">All result sources</option>
          {captures.map(label=><option key={label}>{label}</option>)}
        </select>}
        <select aria-label="Integration status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className={select}>
          <option value="any">Any state</option>
          <option value="gaps">Gaps (to do, failed, blocked)</option>
          {INTEGRATION_STATUSES.map((s) => (
            <option key={s} value={s}>{INTEGRATION_STATUS_LABELS[s]}</option>
          ))}
        </select>
        <span className="text-xs text-muted-foreground">{countGames(rows)} games</span>
        {reviewing && (level || capture || query || status!=="any") && <button type="button" className="text-sm underline" onClick={()=>{
          setCapture("");setLevel("");setQuery("");setStatus("any");
        }}>Clear filters</button>}
      </div>

      {reviewing && <p className="text-sm text-muted-foreground">Supported games have a technical path. Verified games have an accepted match on the matching build. Partial results need more data. Unsupported applies to the current setup.</p>}
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-secondary/60 text-left">
            <tr>
              <th className="sticky left-0 z-10 bg-secondary px-3 py-2 font-semibold">Game</th>
              <th className="px-2 py-2 font-semibold">Done</th>
              {reviewing ? <><th>Assessment</th><th>Format</th><th className="text-left">Evidence and next check</th></> : INTEGRATION_SYSTEMS.map((s) => (
                <th key={s} className="px-1 py-2 text-center text-xs font-semibold" title={`${INTEGRATION_SYSTEM_LABELS[s]}: ${totals[s]} to do, blocked or failed in this view`}>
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
                {reviewing ? <>
                  <td className="whitespace-nowrap px-3 text-center font-semibold">{assessment(r)}</td>
                  <td className="px-2"><span className="capitalize">{r.campaignReview?.format ?? "—"}</span>
                    <div className="text-xs text-muted-foreground">{r.campaignReview?.capture}</div>
                    {r.campaignReview?.queued && <strong className="text-xs text-primary">Queued for implementation</strong>}</td>
                  <td className="min-w-72 py-3 pr-3">
                    <IntegrationStatusBadge status={r.systems.campaigns.status} title={r.systems.campaigns.detail} />
                    <span className="ml-2">{r.systems.campaigns.detail}</span>
                    {r.campaignReview?.finding&&<p className="mt-1 text-sm">{r.campaignReview.finding}</p>}
                    {r.campaignReview?.preview && <details className="my-2 max-w-2xl rounded-lg border border-border px-3 py-2 text-sm">
                      <summary className="cursor-pointer font-semibold text-primary">Preview {r.campaignReview.preview.name}</summary>
                      <p className="my-2">{r.campaignReview.preview.summary}</p>
                      <ol className="list-decimal space-y-2 pl-5">
                        {r.campaignReview.preview.chapters.map(chapter=><li key={chapter.name}>
                          <strong>{chapter.name}</strong><p className="leading-relaxed">{chapter.briefing}</p>
                        </li>)}
                      </ol>
                    </details>}
                    {r.campaignReview && <div className="mt-1 text-xs text-muted-foreground">
                      Reviewed {r.campaignReview.reviewed} · {r.campaignReview.reference
                        ? <a className="underline" href={r.campaignReview.reference} target="_blank" rel="noreferrer">Reference</a>
                        : "PlayBound integration"}
                    </div>}
                  </td>
                </> : INTEGRATION_SYSTEMS.map((s) => (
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
        ✓ live · • to do · ! blocked · ✕ failed · – not applicable. Hover a cell for the detail.
      </p>
    </div>
  );
}
