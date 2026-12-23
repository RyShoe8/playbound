import { Infinity as InfinityIcon } from "@/components/icons";

/** Shown on every submission form: accepted submissions are hosted free, forever. */
export function FreeHostingNote({ noun }: { noun: string }) {
  return (
    <div className="flex gap-3 rounded-xl border border-primary/25 bg-primary/10 p-4">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
        <InfinityIcon className="size-5" />
      </span>
      <div className="min-w-0 text-sm">
        <p className="font-bold">We&apos;ll host it for free, forever</p>
        <p className="mt-0.5 text-muted-foreground">
          If your {noun} is added to the catalog, PlayBound hosts it at no cost to you or your players. No fees, no expiry.
        </p>
      </div>
    </div>
  );
}
