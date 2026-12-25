"use client";

import { useState } from "react";
import { useFilteredGames } from "./compatibility/useFilteredGames";
import type { GuideGame } from "./guides/catalog";
import { Backdrop, SetupPlanner, Facts, GamePanel, Price } from "./guides/GamePanels";
import { GuideIcon } from "./guides/GuideIcon";

function Cabinet({ games }: { games: GuideGame[] }) {
  const [position, setPosition] = useState(0);
  const game = games[position];
  const move = (step: number) => setPosition((position + step + games.length) % games.length);
  return (
    <div className="cabinet">
      <div className="tube" aria-live="polite">
        <Backdrop game={game} key={game.slug} priority />
        <div>
          <div className="kicker">
            Game {position + 1} of {games.length} &nbsp; / &nbsp; <Price game={game} />
          </div>
          <h2>{game.title}</h2>
          <p>{game.tagline}</p>
        </div>
      </div>
      <div className="deck">
        {games.length > 1 && (
          <button type="button" className="arcade-key" aria-label="Previous game" onClick={() => move(-1)}>
            ◀
          </button>
        )}
        <a className="btn go" href={`#pick-${game.slug}`}>
          Explore game ↓
        </a>
        {games.length > 1 && (
          <>
            <button type="button" className="arcade-key" aria-label="Next game" onClick={() => move(1)}>
              ▶
            </button>
            <button
              type="button"
              className="shuffle"
              onClick={() => move(1 + Math.floor(Math.random() * (games.length - 1)))}
            >
              <GuideIcon name="refresh" /> Surprise me
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function CollectionGamesList({ games }: { games: GuideGame[] }) {
  const filtered = useFilteredGames(games);
  const [chosen, setChosen] = useState("All picks");
  const options = [
    { name: "All picks", matches: filtered },
    { name: "Start a party", matches: filtered.filter((g) => g.partyLaunchable) },
    { name: "Controller", matches: filtered.filter((g) => g.controller) },
    { name: "Under 1 GB", matches: filtered.filter((g) => g.sizeMB > 0 && g.sizeMB < 1000) },
    { name: "Steam Deck", matches: filtered.filter((g) => g.steamDeck) },
  ].filter((option, i) => i === 0 || (option.matches.length > 0 && option.matches.length < filtered.length));
  const active = options.find((o) => o.name === chosen) ?? options[0];
  const visible = active.matches;
  if (!visible.length)
    return (
      <div className="wrap band" id="picker">
        <p id="picks">
          No games match your device and discovery preferences. Switch to All Games to see every title.
        </p>
        <div id="facts" />
      </div>
    );
  return (
    <>
      <section className="arcade" id="picker">
        <div className="wrap">
          {options.length > 1 && (
            <div className="row" role="group" aria-label="Narrow the collection">
              {options.map((o) => (
                <button
                  type="button"
                  className="btn"
                  key={o.name}
                  aria-pressed={active === o}
                  onClick={() => setChosen(o.name)}
                >
                  {o.name} · {o.matches.length}
                </button>
              ))}
            </div>
          )}
          <Cabinet games={visible} key={visible.map((g) => g.slug).join(",")} />
        </div>
      </section>
      <section className="wrap band" id="picks">
        <div className="kicker">
          {visible.length} {visible.length === 1 ? "game" : "games"} · {active.name}
        </div>
        <h2>{visible.length === 1 ? "A closer look" : "What to play first"}</h2>
        {visible.map((game, i) => (
          <GamePanel key={game.slug} index={i} game={game} featured={game.slug === games[0].slug} />
        ))}
      </section>
      <section className="contrast band" id="facts">
        <div className="wrap">
          <h2>Before everyone downloads</h2>
          <Facts games={visible} />
          <SetupPlanner games={visible} />
        </div>
      </section>
    </>
  );
}
