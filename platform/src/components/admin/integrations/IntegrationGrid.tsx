"use client";
import { CampaignCaptureGuide } from "./CampaignCaptureGuide";
import { CampaignResearch } from "./CampaignResearch";
import { countGames, uniqueGames } from "@/lib/catalogCounts";
import { inQueue, previewReport, queues, reviewCounts, reviewedSession, type WorkQueue } from "@/lib/integrations/evidenceReview";
import { partyCoverage, partyLabels, type PartyFilter } from "@/lib/multiplayer/partyCoverage";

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
  type IntegrationEntry,
  type IntegrationStatus,
  type IntegrationSystem,
} from "@/lib/integrations/types";
import { isOpen, OPEN_KINDS, openTotals, type OpenKind } from "@/lib/integrations/inbox";
import { IntegrationStatusBadge } from "./IntegrationStatusBadge";
import { PartyComparison } from "./PartyComparison";

const scoringLabels = {
  automatic: "Automatic scoring",
  lookup: "Match lookup only",
  file: "Offline files only",
  none: "No automatic reader",
};

const gaps = ["failed", "blocked", "todo"] as const;
const followUps = ["player", "rental", "notOffered"] as const;

const CATALOG_STATUSES = ["all", "campaign scope", "published", "playtest", "ready", "testing", "draft", "watchlist"] as const;

// Filtering by technical potential must still surface games whose current
// invitation or LAN session can't verify a result.
function assessment(r: GameIntegrationReport) {
  const review = r.campaignReview;
  if (review?.declined) return "Declined";
  return review?.alternative?.level ?? review?.level ??
    (r.systems.campaigns.status === "na" ? "Not applicable" : "Needs review");
}

export function matchesCampaignAssessment(r: GameIntegrationReport, level: string) {
  if (!level) return true;
  if (level === "queued") return !!r.campaignReview?.queued && !r.campaignReview.declined;
  if (level === "party-review") return !!r.campaignReview?.alternative;
  return assessment(r) === level;
}

/** Games × systems. Click a game for its Status page; filter to find gaps. */
export function IntegrationGrid({ reports, initialState, initialCatalog = "all" }:
  { reports: GameIntegrationReport[]; initialState?: OpenKind; initialCatalog?: "all" | "published" }) {
  const [query, setQuery] = useState("");
  const [queue, setQueue] = useState<WorkQueue>("all");
  const [preview, setPreview] = useState(false);
  const [catalogStatus, setCatalogStatus] = useState<(typeof CATALOG_STATUSES)[number]>(initialCatalog);
  const [system, setSystem] = useState<IntegrationSystem | "any">("any");
  const [status, setStatus] = useState<IntegrationStatus | OpenKind | "gaps" | "any">(initialState ?? "any");

  const [level, setLevel] = useState("");
  const [scoring, setScoring] = useState("");
  const [capture, setCapture] = useState("");
  const reviewing = system === "campaigns";
  const [partyFilter, setPartyFilter] = useState<PartyFilter>("all");
  const party = system === "party";
  const scope = useMemo(() => reports.filter(r => catalogStatus === "all" || r.catalogStatus === catalogStatus ||
    (catalogStatus === "campaign scope" && ["published","ready","testing"].includes(r.catalogStatus))), [reports, catalogStatus]);
  const coverage = useMemo(() => partyCoverage(scope, catalogStatus === "published"), [scope, catalogStatus]);
  const omitted = useMemo(() => {
    if (catalogStatus !== "published") return [];
    const visible = new Set(coverage.get("all")?.map(r => r.slug));
    return uniqueGames(scope).filter(r => !visible.has(r.slug));
  }, [scope, coverage, catalogStatus]);
  function showParty(group: PartyFilter) {
    setQueue("all");
    setSystem("party");
    setPartyFilter(group);
    setStatus("any");
    setQuery("");
  }
  const captures = [...new Set(reports.flatMap(r => r.campaignReview ? [r.campaignReview.capture] : []))].sort();
  const filteredReports = useMemo(() => {
    const q = query.trim().toLowerCase();
    const systems = system === "any" ? INTEGRATION_SYSTEMS : [system];
    const matches = (entry: IntegrationEntry) =>
      status === "any" || (status === "gaps" ? gaps.some(kind => isOpen(entry, kind))
        : Object.hasOwn(OPEN_KINDS, status) ? isOpen(entry, status as OpenKind) : entry.status === status);
    const filtered = (coverage.get(party ? partyFilter : "all") ?? []).filter(
      (r) =>
        inQueue(r, queue) &&
        (!reviewing || !scoring || r.campaignReview?.scoring === scoring) &&
        (!reviewing || !capture || r.campaignReview?.capture === capture) &&
        (!reviewing || matchesCampaignAssessment(r, level)) &&
        (!q || r.title.toLowerCase().includes(q) || r.slug.includes(q)) &&
        (status === "any" || systems.some((s) => matches(preview && s === "tested" ? reviewedSession(r) : r.systems[s])))
    );
    if (reviewing && level === "queued") {
      filtered.sort((a, b) => (a.campaignReview?.priority ?? Number.MAX_SAFE_INTEGER) - (b.campaignReview?.priority ?? Number.MAX_SAFE_INTEGER));
    }
    return filtered;
  }, [coverage, party, partyFilter, query, system, status, reviewing, level, capture, scoring, queue, preview]);
  const comparison = useMemo(() => filteredReports.map(previewReport), [filteredReports]);
  const rows = preview ? comparison : filteredReports;
  const configured = useMemo(() => reviewCounts(filteredReports), [filteredReports]);
  const reviewed = useMemo(() => reviewCounts(comparison), [comparison]);
  const counts = preview ? reviewed : configured;
  const inspectable = rows.filter(r => r.clientInspection && !r.campaignReview?.declined && !r.campaignReview?.queued);

  const totals = useMemo(() => {
    const out = {} as Record<IntegrationSystem, string>;
    for (const s of INTEGRATION_SYSTEMS) {
      const open = openTotals(rows, [s]);
      out[s] = gaps.filter(kind => open[kind]).map(kind => open[kind] + " " + OPEN_KINDS[kind].toLowerCase()).join(", ");
    }
    return out;
  }, [rows]);

  const select = "h-9 rounded-lg border border-input bg-secondary/50 px-3 text-sm font-medium outline-none focus:border-ring";

  return (
    <div className="space-y-3">
      {!reviewing && <section className="rounded-xl border border-border p-4 space-y-3" aria-label="Party coverage">
        <h2 className="font-semibold">Party launch · {catalogStatus === "all" ? "all statuses" : catalogStatus} · {coverage.get("launchable")?.length} of {coverage.get("all")?.length} games eligible</h2>
        <p className="text-sm text-muted-foreground">Eligible games have a network mode, couch streaming, or launch together. Each game counts once across active public editions. This checks configuration only. A successful match and server availability require separate checks.</p>
        <div className="flex flex-wrap gap-2">
          {(["all", "launchable", ...Object.keys(partyLabels)] as PartyFilter[]).map(group => (
            <button type="button" key={group} aria-pressed={party && partyFilter === group}
              className="rounded-lg border border-border px-3 py-2 text-sm hover:bg-secondary aria-pressed:border-primary aria-pressed:bg-primary/10"
              onClick={() => showParty(group)}>
              {group === "all" ? "All games" : group === "launchable" ? "Eligible" : partyLabels[group]}
              <strong className={group === "conflict" && coverage.get(group)?.length ? "ml-2 text-amber-500" : "ml-2"}>{coverage.get(group)?.length}</strong>
            </button>
          ))}
        </div>
        {catalogStatus === "published" && <PartyComparison eligible={coverage.get("launchable") ?? []} />}
        {inspectable.length > 0 && <details className="text-sm">
          <summary className="cursor-pointer">Review party clients for campaign scoring ({inspectable.length})</summary>
          <p className="mt-2 text-muted-foreground">These games still need a result check. Compare the installed clients with the party instructions before testing. The fingerprint changes when a package or join method changes. It cannot verify a match.</p>
          <ul className="mt-2 max-h-80 divide-y divide-border overflow-auto">
            {inspectable.map(r => {
              const client = r.clientInspection!;
              return <li key={r.slug} className="space-y-1 py-2">
                <Link className="font-semibold underline" prefetch={false} href={`/admin/games/${r.slug}/status`}>{r.title}</Link>
                <span> · {client.distribution} · {client.adapter} · {client.modes.join(", ") || "Launch together"}</span>
                {!!client.clients.length && <p className="text-muted-foreground">{client.clients.join(" · ")}</p>}
                <code className="block select-all break-all text-xs">Party fingerprint {client.signature}</code>
              </li>;
            })}
          </ul>
        </details>}
        {!!omitted.length && <details className="text-sm">
          <summary className="cursor-pointer">{omitted.length} published {omitted.length===1 ? "game" : "games"} outside the public catalog</summary>
          {omitted.map(r => <p key={r.slug} className="mt-1">
            <Link className="underline" prefetch={false} href={`/admin/games/${r.slug}/status`}>{r.title}</Link>
            {" · "}{r.partyCheck?.state === "excluded" && r.partyCheck.detail || "Excluded by the public catalog visibility rules"}
          </p>)}
        </details>}
      </section>}
      <div className="flex flex-wrap items-center gap-2">
        <select className={select} aria-label="Work queue" value={queue} onChange={e=>setQueue(e.target.value as WorkQueue)}>
          {Object.entries(queues).map(([id,name]) => <option key={id} value={id}>{name}</option>)}
        </select>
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
          setPartyFilter("all");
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
          <option value="queued">Queued for result verification</option>
          <option value="party-review">Party reviewed · other routes open</option>
          <option value="Declined">Declined</option>
          {campaignLevels.map(label=><option key={label}>{label}</option>)}
        </select>}
        {reviewing && <select className={select} aria-label="Automatic scoring" value={scoring} onChange={e=>setScoring(e.target.value)}>
          <option value="">All scoring methods</option>
          {Object.entries(scoringLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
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
          {followUps.map(kind => <option key={kind} value={kind}>{OPEN_KINDS[kind]}</option>)}
        </select>
        <span className="text-xs text-muted-foreground">{countGames(rows)} games</span>
        {reviewing && (level || scoring || capture || query || status!=="any") && <button type="button" className="text-sm underline" onClick={()=>{
          setScoring("");setCapture("");setLevel("");setQuery("");setStatus("any");setQueue("all");
        }}>Clear filters</button>}
      </div>

      {reviewing && <p className="text-sm text-muted-foreground">Only games with automatic scoring qualify for new campaigns. Verified means PlayBound accepted a real result for the current build. A game can reach 21/21 with a party that cannot report results. Choose “Party reviewed · other routes open” to see what still needs investigation.</p>}
      <section className="space-y-2 rounded-xl border border-border p-4 text-sm" aria-label="Evidence comparison">
        <div className="flex flex-wrap justify-between gap-2">
          <strong>Complete checklists · {configured.complete} current · {reviewed.complete} with gameplay evidence</strong>
          <label className="flex items-center gap-2"><input type="checkbox" checked={preview} onChange={e=>setPreview(e.target.checked)} />Preview evidence scoring</label>
        </div>
        <p>{counts.live} of {counts.applicable} applicable checks live · {counts.excluded} not applicable · {configured.editions} pending editions · {configured.sessions} base games with reviewed play</p>
        <p className="text-muted-foreground">Current checklist gaps · {configured.campaignOnly} campaign only · {configured.declinedOnly} declined campaign only · {configured.other} other work. The preview replaces the legacy Tested flag with reviewed play on the current build. Work queues and availability stay unchanged.</p>
        {filteredReports.some(r=>r.evidence?.unavailable) && <p role="alert">Playtest records unavailable. Retry before making decisions.</p>}
      </section>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-secondary/60 text-left">
            <tr>
              <th className="sticky left-0 z-10 bg-secondary px-3 py-2 font-semibold">Game</th>
              <th className="px-2 py-2 font-semibold">Done</th>
              {party ? <><th>Party eligibility</th><th>Configured modes</th><th>Evidence and next check</th></> :
              reviewing ? <><th>Assessment</th><th>Format</th><th className="text-left">Evidence and next check</th></> : INTEGRATION_SYSTEMS.map((s) => (
                <th key={s} className="px-1 py-2 text-center text-xs font-semibold" title={`${INTEGRATION_SYSTEM_LABELS[s]}: ${totals[s] || "nothing open"} in this view`}>
                  {INTEGRATION_SYSTEM_SHORT[s]}
                  <div className="text-[10px] font-normal text-muted-foreground">{totals[s]}</div>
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
                {party ? <>
                  <td className="pr-3 py-2"><IntegrationStatusBadge status={r.systems.party.status} />
                    <div>{r.partyCheck && partyLabels[r.partyCheck.state]}</div></td>
                  <td className="pr-3 capitalize">{r.partyCheck?.modes.join(", ") || "—"}</td>
                  <td className="py-2 text-sm">{r.systems.party.detail}
                    <div className="flex gap-3 text-xs text-primary">
                      <Link prefetch={false} href={`/admin/games/${r.slug}/multiplayer`}>Multiplayer settings</Link>
                      <Link prefetch={false} href={`/admin/games/${r.slug}/install`}>Install settings</Link>
                    </div>
                  </td>
                </> : reviewing ? <>
                  <td className="whitespace-nowrap px-3 text-center font-semibold">{r.evidence?.campaign ?? assessment(r)}</td>
                  <td className="px-2"><span className="capitalize">{r.campaignReview?.format ?? "—"}</span>
                    {r.campaignReview && <div className="text-xs font-semibold">{scoringLabels[r.campaignReview.scoring]}</div>}
                    <div className="text-xs text-muted-foreground">{r.campaignReview?.capture}</div>
                    {r.campaignReview?.queued && <strong className="text-xs text-primary">Queued for result verification</strong>}</td>
                  <td className="min-w-72 py-3 pr-3">
                    <IntegrationStatusBadge status={r.systems.campaigns.status} title={r.systems.campaigns.detail} />
                    <span className="ml-2">{r.systems.campaigns.detail}</span>
                    {r.campaignReview?.alternative
                      ? <CampaignResearch alternative={r.campaignReview.alternative} />
                      : r.campaignReview?.finding && <p className="mt-1 text-sm">{r.campaignReview.finding}</p>}
                    <CampaignCaptureGuide slug={r.slug} host={r.campaignHost} />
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
                    {s === "editions" && !!r.editionIssues?.length ? (
                      <Link prefetch={false} href={`/admin/games/${r.slug}/status#edition-checks`}
                        className="inline-flex items-center gap-1 rounded px-1 font-semibold hover:bg-secondary"
                        title={r.systems.editions.detail}
                        aria-label={`${r.title} editions. ${r.systems.editions.detail}`}>
                        <IntegrationStatusBadge compact status={r.systems.editions.status} title={r.systems.editions.detail} />
                        {r.editionIssues.length}
                      </Link>
                    ) : <IntegrationStatusBadge
                      compact
                      status={r.systems[s].status}
                      pending={followUps.some(kind => isOpen(r.systems[s], kind))}
                      title={[`${INTEGRATION_SYSTEM_LABELS[s]}: ${INTEGRATION_STATUS_LABELS[r.systems[s].status]}. ${r.systems[s].detail}`,
                        ...followUps.filter(kind => isOpen(r.systems[s], kind)).map(kind => OPEN_KINDS[kind])].join(" · ")}
                    />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        ✓ live · • to do · ! blocked · ✕ failed · – not applicable · * also waiting for a live player check, a rental requirement or an offer. Hover a cell for the detail.
      </p>
    </div>
  );
}
