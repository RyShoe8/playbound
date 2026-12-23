import { inPreview } from "@/lib/preview";
import { Clock3 } from "@/components/icons";
import { completionTimes } from "@/lib/completionTimes";

export function CompletionTimes({ gameSlug, editionSlug }: { gameSlug: string; editionSlug?: string }) {
  const times = completionTimes(gameSlug, editionSlug);
  if (!times) return null;
  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      <h2 className="flex items-center gap-2 font-bold">
        <Clock3 aria-hidden className="size-4 text-primary" /> How long to beat
      </h2>
      {times.scope && <p className="mt-2 text-xs text-muted-foreground">{times.scope}</p>}
      <dl className="mt-3 divide-y divide-border/50 text-sm">
        {times.rows.map(row => (
          <div key={row.label} className="flex items-baseline justify-between gap-2 py-2" title={row.sample ?? row.reports + " player reports"}>
            <dt>
              <span>{row.label}</span>
              {(row.sample || inPreview("catalog")) && (
                <span className="block text-xs text-muted-foreground">
                  {row.sample ?? row.reports+" player reports"}
                </span>
              )}
            </dt>
            <dd className="font-bold whitespace-nowrap tabular-nums">{row.duration}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">
        Player estimates from <a className="underline underline-offset-2" href={times.sourceUrl} target="_blank" rel="noopener noreferrer">HowLongToBeat</a>
      </p>
    </section>
  );
}
