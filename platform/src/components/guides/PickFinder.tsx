"use client";

import { useState } from "react";
import type { GuideGame } from "./catalog";
import { Backdrop, Price } from "./GamePanels";
import { GuideIcon } from "./GuideIcon";

export function PickFinder({
  picks,
  subject,
}: {
  picks: { game: GuideGame; label: string; pitch: string; difference: string }[];
  subject: string;
}) {
  const [selected, setSelected] = useState(0);
  const { game, pitch, difference } = picks[selected];
  const solo = picks.length === 1;
  const [showDifference, setShowDifference] = useState(false);
  return (
    <section className="wrap finder" id="finder">
      <h2>{solo ? `How close is ${game.title}?` : `What do you love about ${subject}?`}</h2>
      <div className="row" role="group" aria-label={solo ? "Choose a view" : "Pick a favorite feature"}>
        {solo
          ? ["What feels familiar", "What changes"].map((label, i) => (
              <button
                key={label}
                className="btn"
                aria-pressed={showDifference === !!i}
                onClick={() => setShowDifference(!!i)}
              >
                {label}
              </button>
            ))
          : picks.map((pick, i) => (
              <button
                key={pick.game.slug}
                className="btn"
                aria-pressed={selected === i}
                onClick={() => setSelected(i)}
              >
                {pick.label}
              </button>
            ))}
      </div>
      <div className="reveal" aria-live="polite">
        <Backdrop key={game.slug} game={game} />
        <div>
          <div className="kicker">
            <GuideIcon name="flag" /> {selected === 0 ? "Our pick" : "Your match"} &nbsp; / &nbsp;{" "}
            <Price game={game} />
          </div>
          <h3>{game.title}</h3>
          <p>{showDifference ? difference : pitch}</p>
          <a className="btn go" href={`#pick-${game.slug}`}>
            Take a closer look ↓
          </a>
        </div>
      </div>
    </section>
  );
}
