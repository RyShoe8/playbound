import Link from "next/link";
import { Layers, Wrench } from "@/components/icons";
import { modNounFor } from "@/lib/modNoun";

/**
 * "Submit your edition" / "Submit your mod" on every game page. Both forms
 * read ?game=<slug> and preselect this game as the base game.
 */
export function GameSubmitCtas({ gameSlug, gameTitle }: { gameSlug: string; gameTitle: string }) {
  const mod = modNounFor(gameSlug).one;
  const q = `?game=${encodeURIComponent(gameSlug)}`;
  const card =
    "group flex min-w-0 items-start gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40";
  const icon = "flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary";
  return (
    <section aria-labelledby="submit-ctas-heading" className="mt-10">
      <h2 id="submit-ctas-heading" className="text-lg font-bold">
        Made something for {gameTitle}?
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">Share it here. We&apos;ll host it for free, forever.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Link href={`/submit-edition${q}`} className={card}>
          <span className={icon}><Layers className="size-5" /></span>
          <span className="min-w-0">
            <span className="block font-bold group-hover:text-primary">Submit your edition →</span>
            <span className="block text-xs text-muted-foreground">A source port, remaster, or standalone release of {gameTitle}.</span>
          </span>
        </Link>
        <Link href={`/submit-mod${q}`} className={card}>
          <span className={icon}><Wrench className="size-5" /></span>
          <span className="min-w-0">
            <span className="block font-bold group-hover:text-primary">Submit your {mod} →</span>
            <span className="block text-xs text-muted-foreground">Add a {mod} for {gameTitle} to the catalog.</span>
          </span>
        </Link>
      </div>
    </section>
  );
}
