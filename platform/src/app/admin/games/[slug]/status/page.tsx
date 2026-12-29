import {DedicatedReadiness} from "@/components/admin/DedicatedReadiness";
import { GameCheckin } from "@/components/GameCheckin";
import { hasInternalCheckins } from "@/lib/gameCheckins";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { loadIntegrationReport } from "@/lib/integrations/report.server";
import { GameIntegrationStatus } from "@/components/admin/integrations/GameIntegrationStatus";
import { IntegrationRunList, RunIntegrationButton } from "@/components/admin/integrations/IntegrationRuns";
import { listRuns } from "@/lib/integrations/runs.server";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return { title: `Admin · Status ${slug}` } satisfies Metadata;
}

export default async function AdminGameStatusPage({ params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const { slug } = await params;
  const [report, runs] = await Promise.all([loadIntegrationReport(slug), listRuns({ slug, limit: 10 })]);
  if (!report) notFound();
  const published = report.catalogStatus === "published";
  return (
    <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">{report.title}</h1>
          <p className="mt-1 text-muted-foreground">
            Current checklist · {report.done} of {report.total} systems live or not applicable · {report.catalogStatus}
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <RunIntegrationButton
            slug={slug}
            disabled={published}
            reason={published ? "Published games change through the editor or a catalog wave" : undefined}
          />
          <Link href={`/admin/games/${slug}/edit`} prefetch={false} className="btn-secondary whitespace-nowrap">Edit game</Link>
          <Link href="/admin/games/integrations" prefetch={false} className="btn-secondary whitespace-nowrap">All games</Link>
        </div>
      </div>
      {hasInternalCheckins(slug, report.catalogStatus) && report.systems.install.status === "live" && (
        <GameCheckin key={slug} slug={slug} internal />
      )}
      <DedicatedReadiness slug={slug}/>
      <GameIntegrationStatus report={report} />
      {runs.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-bold">Game integrator runs</h2>
          <IntegrationRunList runs={runs} showGame={false} />
        </section>
      )}
    </div>
  );
}
