import { AlertTriangle, ShieldCheck } from "@/components/icons";
import type { Game } from "@/lib/data/types";

import { checkedDate } from "@/lib/publicFacts";

export function InstallHealthNotice({ game }: { game: Game }) {
  const install = game.launcherInstall;
  if (!install) return null;

  if (install.versionCheckStatus === "broken") {
    return (
      <div
        role="status"
        className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm"
      >
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden />
        <div className="min-w-0">
          <p className="font-medium text-amber-200">One-click install is temporarily unavailable</p>
          <p className="text-amber-200/80">
            The last automated source check failed. Check the publisher’s site for current download options.
          </p>
        </div>
      </div>
    );
  }

  const date = checkedDate(install.versionCheckStatus, install.lastVersionCheckAt);
  if (!date) return null;

  return (
    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <ShieldCheck className="size-3.5 text-emerald-500" aria-hidden />
      Release source checked <time dateTime={date}>{date}</time>
    </p>
  );
}
