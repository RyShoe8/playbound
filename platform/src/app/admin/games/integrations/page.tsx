import { Suspense } from "react";
import { HostingCoverage } from "@/components/admin/integrations/HostingCoverage";
import type { Metadata } from "next";
import { connection } from "next/server";
import { loadIntegrationReports } from "@/lib/integrations/report.server";
import { IntegrationGrid } from "@/components/admin/integrations/IntegrationGrid";

export const metadata: Metadata = { title: "Admin · Integration status" };

export default async function AdminIntegrationGridPage() {
  // Never prerendered — see the layout.
  await connection();
  const reports = await loadIntegrationReports();
  return (
    <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">Integration status</h1>
        <p className="mt-1 text-muted-foreground">
          Every game against every PlayBound system, computed from the catalog, editions, mods and the code registries.
          Read-only.
        </p>
      </div>
      <Suspense fallback={<p>Checking hosting coverage…</p>}><HostingCoverage reports={reports} /></Suspense>
      <IntegrationGrid reports={reports} />
    </div>
  );
}
