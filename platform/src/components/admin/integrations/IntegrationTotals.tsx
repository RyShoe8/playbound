import Link from "next/link";
import { gridLink, OPEN_KINDS, openKinds, openTotals } from "@/lib/integrations/inbox";

/** The same totals on the inbox and the integrations page. Each opens the matching games. */
export function IntegrationTotals({ totals }: { totals: ReturnType<typeof openTotals> }) {
  return (
    <section aria-label="Integration totals" className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {openKinds.map(kind => (
          <Link key={kind} href={gridLink(kind)} prefetch={false}
            className="rounded-lg border border-border bg-card px-3 py-2 text-sm hover:bg-secondary/40">
            {OPEN_KINDS[kind]} <strong className="ml-1 tabular-nums">{totals[kind]}</strong>
          </Link>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        Every game in every catalog status, one count per system. The inbox and the integrations page share these totals.
      </p>
    </section>
  );
}
