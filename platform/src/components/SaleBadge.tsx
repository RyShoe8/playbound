import { cn } from "@/lib/utils";

/**
 * The "−40%" pill. Solid and loud on purpose: a sale is time-limited, and a
 * muted label next to the price is exactly how one went unnoticed before.
 * `onPlay` inverts it for use inside the green Get Game button.
 */
export function SaleBadge({
  percentOff,
  onPlay = false,
  className,
}: {
  percentOff: number;
  onPlay?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-1.5 py-0.5 text-[0.8em] leading-none font-extrabold tabular-nums",
        onPlay ? "bg-black/80 text-play" : "bg-play text-play-foreground shadow-[0_0_14px_-4px_var(--play)]",
        className
      )}
    >
      −{percentOff}%
    </span>
  );
}
