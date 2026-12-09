import { INTEGRATION_STATUS_LABELS, type IntegrationStatus } from "@/lib/integrations/types";

const TONE: Record<IntegrationStatus, string> = {
  live: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
  unverified: "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/30",
  todo: "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30",
  running: "bg-violet-500/15 text-violet-600 dark:text-violet-400 border-violet-500/30",
  blocked: "bg-orange-500/15 text-orange-700 dark:text-orange-400 border-orange-500/30",
  failed: "bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30",
  na: "bg-secondary text-muted-foreground border-border",
};

/** Single-letter dot for the grid, full label elsewhere. */
const DOT: Record<IntegrationStatus, string> = {
  live: "✓",
  unverified: "?",
  todo: "•",
  running: "…",
  blocked: "!",
  failed: "✕",
  na: "–",
};

export function IntegrationStatusBadge({ status, compact = false, title }: { status: IntegrationStatus; compact?: boolean; title?: string }) {
  return (
    <span
      title={title ?? INTEGRATION_STATUS_LABELS[status]}
      className={`inline-flex items-center justify-center rounded-md border font-bold ${TONE[status]} ${
        compact ? "size-6 text-xs" : "px-2 py-0.5 text-xs whitespace-nowrap"
      }`}
    >
      {compact ? DOT[status] : INTEGRATION_STATUS_LABELS[status]}
    </span>
  );
}
