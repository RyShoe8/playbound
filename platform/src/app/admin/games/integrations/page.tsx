import { Suspense } from "react";
import { HostingCoverage } from "@/components/admin/integrations/HostingCoverage";
import type { Metadata } from "next";
import { connection } from "next/server";
import { loadIntegrationReports } from "@/lib/integrations/report.server";
import { openKinds, openTotals } from "@/lib/integrations/inbox";
import { IntegrationTotals } from "@/components/admin/integrations/IntegrationTotals";
import { IntegrationGrid } from "@/components/admin/integrations/IntegrationGrid";

export const metadata: Metadata = { title: "Admin · Integration status" };

export default async function AdminIntegrationGridPage({ searchParams }: { searchParams?: Promise<{ state?: string | string[] }> }) {
  // Never prerendered — see the layout.
  await connection();
  const [reports, query] = await Promise.all([loadIntegrationReports(), searchParams]);
  const state = openKinds.find(kind => kind === query?.state);
  return (
    <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">Integration status</h1>
        <p className="mt-1 text-muted-foreground">
          Every game against every PlayBound system, computed from the catalog, editions, mods and the code registries.
          Read-only.
        </p>
      </div>
      <IntegrationTotals totals={openTotals(reports)} />
      <Suspense fallback={<p>Checking hosting coverage…</p>}><HostingCoverage reports={reports} /></Suspense>
      <div id="games" className="scroll-mt-20">
        {/* A new filter link must replace the filters chosen on the page. */}
        <IntegrationGrid key={state ?? "any"} reports={reports} initialState={state} />
      </div>
    </div>
  );
}
