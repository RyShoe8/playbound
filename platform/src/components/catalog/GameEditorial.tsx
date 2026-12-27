import type { ReactNode } from "react";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { QualityBarPanel } from "@/components/QualityBarPanel";

type Props = {
  game: Pick<Game, "title" | "screenshots" | "coverImage" | "thatOneThing" | "qualityBar" | "verdictHighlight" | "whyWePickedIt">;
  edition?: Pick<Edition, "whyWePickedIt">;
  weeklyLink?: ReactNode;
  afterHighlight?: ReactNode;
  /** The long description. The verdict comes after it (Ryan, Dec 23 2026). */
  children?: ReactNode;
};

export function GameEditorial({ game, edition, weeklyLink, afterHighlight, children }: Props) {
  const artwork = game.screenshots?.find(Boolean) || game.coverImage;
  const highlight = edition ? undefined : game.thatOneThing?.trim();
  // The review evaluates the game. An edition can have its own recommendation.
  const bar = edition ? undefined : game.qualityBar;
  const verdict = bar?.verdict?.trim();
  const reason = (edition ?? game).whyWePickedIt?.trim();
  const extra = edition ? undefined : game.verdictHighlight?.trim();
  const payoff = extra && extra !== verdict && extra !== highlight ? extra : undefined;

  return (
    <>
      {highlight && (
        <section id="that-one-thing" className="game-panel game-highlight">
          {artwork && <span aria-hidden="true" className="highlight-art" style={{ backgroundImage: `url(${JSON.stringify(artwork)})` }} />}
          <h2 className="game-kicker">That One Thing</h2>
          <p>{highlight}</p>
        </section>
      )}
      {afterHighlight}
      {reason && reason !== verdict && reason !== payoff && reason !== highlight ? (
        <section id="why-we-picked-it" className="game-panel">
          <h2>Why we picked it</h2>
          <p>{reason}</p>
          {weeklyLink}
        </section>
      ) : reason && weeklyLink ? <div className="px-5">{weeklyLink}</div> : null}
      {children}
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
