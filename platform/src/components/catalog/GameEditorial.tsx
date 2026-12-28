import { Sparkles } from "@/components/icons";
import type { ReactNode } from "react";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { QualityBarPanel } from "@/components/QualityBarPanel";

type Props = {
  game: Pick<Game, "title" | "thatOneThing" | "qualityBar" | "verdictHighlight" | "whyWePickedIt">;
  edition?: Pick<Edition, "whyWePickedIt">;
  artwork?: string;
  weeklyLink?: ReactNode;
  /** The long description. The verdict comes after it (Ryan, Dec 23 2026). */
  children?: ReactNode;
};

export function GameEditorial({ game, edition, weeklyLink, children, artwork }: Props) {
  const highlight = edition ? undefined : game.thatOneThing?.trim();
  const bar = edition ? undefined : game.qualityBar;
  const verdict = bar?.verdict?.trim();
  const extra = edition ? undefined : game.verdictHighlight?.trim();
  const payoff = extra && extra !== verdict && extra !== highlight ? extra : undefined;

  return (
    <>
      {highlight && (
        <section id="that-one-thing" className="game-panel game-highlight">
          {artwork && <span aria-hidden="true" className="highlight-art" style={{backgroundImage:"url("+JSON.stringify(artwork)+")"}}/>}
          <h2 className="game-kicker"><Sparkles /> That One Thing</h2>
          <p>{highlight}</p>
        </section>
      )}
      {children}
      {weeklyLink}
      {(verdict || payoff) && (
        <section id="our-verdict" className="game-panel">
          <h2>Our Verdict</h2>
          {verdict && <p>{verdict}</p>}
          {payoff && <p>{payoff}</p>}
          {bar && <details className="mt-3">
            <summary className="cursor-pointer text-sm font-semibold text-primary">How we assessed {game.title}</summary>
            <div className="mt-3">
              <QualityBarPanel bar={bar} gameTitle={game.title} dismissible={false} showVerdict={false} />
            </div>
          </details>}
        </section>
      )}
    </>
  );
}
