import { CampaignCaptureGuide } from "./CampaignCaptureGuide";
import { CampaignResearch } from "./CampaignResearch";
import { IntegrationMedia } from "./IntegrationMedia";
import Link from "next/link";
import {
  INSTALL_PLATFORM_LABELS,
  INTEGRATION_SYSTEMS,
  INTEGRATION_SYSTEM_LABELS,
  type GameIntegrationReport,
} from "@/lib/integrations/types";
import { IntegrationStatusBadge } from "./IntegrationStatusBadge";
import { previewReport, reviewCounts } from "@/lib/integrations/evidenceReview";

/** One game's checklist: every system, its state, and what it is missing. */
export function GameIntegrationStatus({ report: current }: { report: GameIntegrationReport }) {
  const report = previewReport(current);
  const evidence = report.evidence;
  const launchArt = report.experience?.find(item => item.label === "Launch artwork");
  const experience = report.experience?.filter(item => item !== launchArt);
  const counts = reviewCounts([report]);
  return (
    <div className="space-y-6">
      <section className="space-y-2 rounded-xl border border-border p-4 text-sm">
        <h2 className="text-lg font-bold">Gameplay evidence preview</h2>
        <p>{counts.live} of {counts.applicable} applicable checks live · {counts.excluded} not applicable · {report.done}/{report.total} including exclusions</p>
        <p>Base game · {report.systems.tested.detail}</p>
        {evidence?.editions.map(e => {
          const tests = evidence.sessions.filter(s=>s.edition === e.slug);
          return <div className="border-t border-border pt-2" key={e.slug}>
            <strong>{e.name}</strong> · {e.version || "Build unknown"} · {e.platforms.join(", ") || "Platforms unknown"} · Verification flag · {e.flag}
            <p className="text-muted-foreground">{evidence.unavailable ? "Evidence unavailable" : tests.length ? tests.map(s=>[s.platform,s.distribution,s.version,s.observed].join(" · ")).join(" / ") : "No reviewed session for this build"}</p>
          </div>;
        })}
        <Link className="inline-block text-primary underline" href="/admin/catalog-evidence" prefetch={false}>Review catalog evidence</Link>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-bold">One-click install by platform</h2>
        {report.installPlatforms.length ? (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {report.installPlatforms.map((p) => (
              <li key={p.platform} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                <span className="w-20 font-semibold">{INSTALL_PLATFORM_LABELS[p.platform]}</span>
                <IntegrationStatusBadge status={p.status} />
                <span className="text-muted-foreground">{p.detail}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">The game lists no platforms.</p>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold">Systems</h2>
        <ul className="divide-y divide-border rounded-xl border border-border">
          {INTEGRATION_SYSTEMS.map((s) => {
            const entry = report.systems[s];
            return (
              <li key={s} id={s === "media" ? "media" : undefined} className="grid scroll-mt-24 gap-1 px-4 py-2.5 text-sm sm:grid-cols-[11rem_7.5rem_1fr] sm:items-center sm:gap-3">
                <span className="font-semibold">{INTEGRATION_SYSTEM_LABELS[s]}</span>
                <span><IntegrationStatusBadge status={entry.status} /></span>
                <div className="min-w-0 text-muted-foreground">
                  {s === "campaigns" && evidence?.campaign && <strong>{evidence.campaign} · </strong>}{entry.detail}
                  {s === "media" && launchArt?.status === "review" && <span className="block text-xs">{launchArt.detail}</span>}
                  {s === "editions" && !!report.editionIssues?.length && (
                    <details id="edition-checks" open className="mt-2 scroll-mt-24">
                      <summary className="cursor-pointer font-medium text-primary">Review editions ({report.editionIssues.length})</summary>
                      <ul className="mt-1 divide-y divide-border">
                        {report.editionIssues.map(item => (
                          <li key={item.id} className="flex flex-wrap gap-x-2 py-2">
                            <Link prefetch={false} className="font-medium text-primary underline" href={`/admin/games/${report.slug}/editions/${item.id}/edit`}>{item.name}</Link>
                            {item.gaps.length > 0 && <span>Check install for {item.gaps.join(", ")}</span>}
                            {item.pending && <span>Awaiting verification</span>}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  {s === "campaigns" && report.campaignReview && <span className="block text-xs">
                    {report.campaignReview.queued && <strong className="block">Queued for implementation</strong>}
                    {report.campaignReview.alternative
                      ? <CampaignResearch alternative={report.campaignReview.alternative} />
                      : report.campaignReview.finding && <span className="block">{report.campaignReview.finding}</span>}
                    {report.campaignReview.level} · {report.campaignReview.capture} · Reviewed {report.campaignReview.reviewed}
                    {report.campaignReview.reference && <> · <a className="underline" href={report.campaignReview.reference} target="_blank" rel="noreferrer">Reference</a></>}
                  </span>}
                  {entry.source && <span className="ml-2 text-[11px] opacity-70">({entry.source})</span>}
                  {s === "campaigns" && report.campaignReview?.scoring === "file" && <CampaignCaptureGuide slug={report.slug} />}
                </div>
                {s === "media" && !!report.media?.length && <IntegrationMedia slug={report.slug} rows={report.media} />}
              </li>
            );
          })}
        </ul>
      </section>
      {experience?.length ? <section className="space-y-3">
        <h2 className="text-lg font-semibold">Launcher experience · {experience.filter(item=>item.status==="review").length} to review</h2>
        <p className="text-sm text-muted-foreground">Automatic configuration checks. These do not certify gameplay or change the integration score.</p>
        <ul className="grid gap-3 md:grid-cols-2">
          {experience.map(item=><li key={item.label} className="rounded-xl border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>{item.label}</strong>
              <span className={item.status==="review"?"text-amber-500":"text-muted-foreground"}>{item.status==="na"?"Not applicable":item.status==="review"?"Review":"Configured"}</span>
            </div>
            {item.status!=="na" && <p className="mt-1 text-sm text-muted-foreground">{item.detail}</p>}
          </li>)}
        </ul>
      </section> : null}
    </div>
  );
}
