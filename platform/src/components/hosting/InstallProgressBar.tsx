"use client";

import { describeInstall } from "@/lib/gameHost/installText";
import type { InstallProgress } from "@/lib/gameHost/client";

/** Progress of a starting server: its game files first, then the game itself. */
export function InstallProgressBar({ install, className = "" }: { install: InstallProgress; className?: string }) {
  const { title, ready, percent } = describeInstall(install);
  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="flex flex-wrap justify-between gap-x-3 text-sm">
        <span className="font-medium">{title}</span>
        {percent !== null ? <span className="tabular-nums text-muted-foreground">{percent}%</span> : null}
      </div>
      <div
        role="progressbar"
        aria-label={title}
        aria-valuetext={`${title}. ${ready}`}
        {...(percent !== null ? { "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": percent } : {})}
        className="h-2 overflow-hidden rounded-full bg-secondary"
      >
        <div
          className={`h-full rounded-full bg-primary ${percent === null ? "w-full animate-pulse opacity-50 motion-reduce:animate-none" : "transition-[width] duration-700"}`}
          style={percent === null ? undefined : { width: `${Math.max(2, percent)}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground">{ready}</p>
    </div>
  );
}
