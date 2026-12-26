import Link from "next/link";
import { Puzzle } from "@/components/icons";
import { catalogTitles, formatCount } from "../../public/library-owned/catalogControls.mjs";

export function CatalogHeading({ mode, count }: { mode: keyof typeof catalogTitles; count: number }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="flex items-center gap-2.5 text-3xl font-extrabold tracking-tight">
        {mode === "mods" && <Puzzle className="size-6 text-primary" />}
        {catalogTitles[mode]}
        <span role="status" aria-live="polite" aria-atomic="true"
          className="inline-flex min-w-9 items-center justify-center rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-base font-bold leading-5 tracking-normal text-primary tabular-nums">
          {formatCount(count)}
        </span>
      </h1>
      {mode === "mods" && <Link href="/submit-mod" className="text-sm font-bold text-primary">Submit a mod</Link>}
    </div>
  );
}
