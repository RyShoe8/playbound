import Link from "next/link";
import { loadIntegrationReport } from "@/lib/integrations/report.server";
import { INTEGRATION_SYSTEMS, INTEGRATION_SYSTEM_LABELS } from "@/lib/integrations/types";

/**
 * Admins only: how integrated this game is, on the game page itself, with a
 * link to its Status tab. Rendered inside Suspense so the page never waits on it.
 */
export async function GameAdminStatusBar({ slug }: { slug: string }) {
  const report = await loadIntegrationReport(slug).catch(() => null);
  if (!report) return null;
  const problems = INTEGRATION_SYSTEMS.filter((s) => ["failed", "blocked"].includes(report.systems[s].status));
  const todo = INTEGRATION_SYSTEMS.filter((s) => report.systems[s].status === "todo");
  return (
    <div className="border-b border-border bg-secondary/60 px-4 py-2 text-sm sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-semibold">
          Admin · {report.done} of {report.total} systems done
        </span>
        {problems.length > 0 && (
          <span className="text-red-600 dark:text-red-400">
            Needs attention: {problems.map((s) => INTEGRATION_SYSTEM_LABELS[s]).join(", ")}
          </span>
        )}
        {todo.length > 0 && (
          <span className="text-muted-foreground">To do: {todo.map((s) => INTEGRATION_SYSTEM_LABELS[s]).join(", ")}</span>
        )}
        <span className="flex-1" />
        <Link href={`/admin/games/${slug}/status`} prefetch={false} className="font-semibold text-primary hover:underline">
          Status
        </Link>
        <Link href={`/admin/games/${slug}/edit`} prefetch={false} className="font-semibold text-primary hover:underline">
          Edit
        </Link>
      </div>
    </div>
  );
}
