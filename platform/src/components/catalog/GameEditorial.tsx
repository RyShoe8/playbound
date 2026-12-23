import type { ReactNode } from "react";
import { Sparkles } from "@/components/icons";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { QualityBarPanel } from "@/components/QualityBarPanel";

type Props = {
  game: Pick<Game, "title" | "thatOneThing" | "qualityBar" | "verdictHighlight" | "whyWePickedIt">;
  edition?: Pick<Edition, "whyWePickedIt">;
  weeklyLink?: ReactNode;
};

export function GameEditorial({ game, edition, weeklyLink }: Props) {
  const highlight = game.thatOneThing?.trim();
  // The review evaluates the game. An edition can have its own recommendation.
  const bar = edition ? undefined : game.qualityBar;
  const verdict = bar?.verdict?.trim();
  const reason = (edition ?? game).whyWePickedIt?.trim();
  const extra = edition ? undefined : game.verdictHighlight?.trim();
  const payoff = extra && extra !== verdict && extra !== highlight ? extra : undefined;
  if (!highlight && !verdict && !payoff && !reason) return null;

  return (
    <div className="divide-y divide-border overflow-hidden rounded-2xl border border-primary/25 bg-card">
      {highlight && (
        <section id="that-one-thing" className="scroll-mt-28 bg-gradient-to-br from-primary/15 to-transparent p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight">
            <Sparkles aria-hidden className="size-5 shrink-0 text-primary" />
            That One Thing
          </h2>
          {edition && <p className="mt-1 text-sm text-muted-foreground">What stands out about {game.title}</p>}
          <p className="mt-2 leading-relaxed sm:text-lg">{highlight}</p>
        </section>
      )}
      {(verdict || payoff) && (
        <section id="our-verdict" className="scroll-mt-28 p-5 sm:p-6">
          <h2 className="text-lg font-bold">Our Verdict</h2>
          {verdict && <p className="mt-2 leading-relaxed">{verdict}</p>}
          {payoff && <p className="mt-2 leading-relaxed">{payoff}</p>}
          {bar && <details className="mt-3">
            <summary className="cursor-pointer text-sm font-semibold text-primary">How we assessed {game.title}</summary>
            <div className="mt-3">
              <QualityBarPanel bar={bar} gameTitle={game.title} dismissible={false} showVerdict={false} />
            </div>
          </details>}
        </section>
      )}
      {reason && reason !== verdict && reason !== payoff && reason !== highlight ? (
        <section id="why-we-picked-it" className="scroll-mt-28 p-5 sm:p-6">
          <h2 className="text-lg font-bold">Why we picked it</h2>
          <p className="mt-2 leading-relaxed text-muted-foreground">{reason}</p>
          {weeklyLink}
        </section>
      ) : reason && weeklyLink ? <div className="px-5 pb-4">{weeklyLink}</div> : null}
    </div>
  );
}
