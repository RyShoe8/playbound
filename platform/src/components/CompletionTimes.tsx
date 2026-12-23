import { Clock3 } from "@/components/icons";
import { completionTimes } from "@/lib/completionTimes";

export function CompletionTimes({ gameSlug, editionSlug }: { gameSlug: string; editionSlug?: string }) {
  const times = completionTimes(gameSlug, editionSlug);
  if (!times) return null;
  return (
    <section className="game-panel game-completion" aria-labelledby="game-completion-title">
      <h2 id="game-completion-title" className="flex items-center gap-2">
        <Clock3 aria-hidden className="size-6 shrink-0" /> How long to beat
      </h2>
      {times.scope && <p className="mt-2 text-xs text-muted-foreground">{times.scope}</p>}
      <dl className="divide-y divide-border/50 text-sm">
        {times.rows.map(row => (
          <div key={row.label} className="flex items-center justify-between gap-3 py-2">
            <dt className="min-w-0">
              <span>{row.label}</span>
              <span className="block text-xs text-muted-foreground">
                {row.sample ?? row.reports + " player reports"}
              </span>
            </dt>
            <dd className="text-lg font-bold whitespace-nowrap text-[#82d8ff] tabular-nums">{row.duration}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">
        Player estimates from <a className="underline underline-offset-2" href={times.sourceUrl} target="_blank" rel="noopener noreferrer">HowLongToBeat</a>
      </p>
    </section>
  );
}
