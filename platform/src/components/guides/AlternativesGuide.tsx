import type { AlternativePage } from "@/lib/data/alternatives";
import { GuideCrumbs, GuideFaq, GuidePage, type GuideQuestion } from "./parts";
import { interests } from "./choices";
import { Backdrop, GamePanel, Facts, SetupPlanner } from "./GamePanels";
import { PickFinder } from "./PickFinder";
import { GuideEnd } from "./GuideEnd";
import { Embers } from "./diablo/Embers";
import type { GuideGame } from "./catalog";
import "./diablo/diablo.css";
import "./catalog.css";

export function AlternativesGuide({
  page,
  games,
  faq,
}: {
  page: AlternativePage;
  games: GuideGame[];
  faq: GuideQuestion[];
}) {
  const picks = games.map((game) => {
    const pick = page.picks.find((p) => p.slug === game.slug)!;
    return {
      game,
      label: interests[page.slug]?.[game.slug] || game.title,
      pitch: pick.pitch,
      difference: pick.differences,
    };
  });
  const top = picks.find((p) => p.game.slug === page.topPick) ?? picks[0];
  return (
    <GuidePage
      look="diablo"
      className="field"
      nav={[
        ["top", "Verdict"],
        ["finder", "Find yours"],
        ["picks", "Our picks"],
        ["facts", "Compare"],
        ["faq", "Questions"],
      ]}
    >
      <section className="hero" id="top">
        <Backdrop game={top.game} priority />
        <Embers />
        <div className="wrap t">
          <GuideCrumbs
            trail={[
              { name: "PlayBound", path: "/" },
              { name: "Alternatives", path: "/alternatives" },
              { name: page.commercialGame, path: `/alternatives/${page.slug}` },
            ]}
          />
          <h1>
            Games like <span>{page.commercialGame}</span>
          </h1>
          <p className="lead">{page.verdict}</p>
          <a className="btn go" href="#finder">
            Find your match ↓
          </a>
        </div>
      </section>
      <PickFinder picks={[top, ...picks.filter((p) => p !== top)]} subject={page.commercialGame} />
      <section id="picks" className="wrap band">
        <h2>{games.length > 1 ? "Where the games differ" : "A closer look"}</h2>
        <p className="lead">{page.intro}</p>
        {picks.map(({ game, pitch, difference }, i) => (
          <GamePanel
            key={game.slug}
            game={game}
            index={i}
            pitch={pitch}
            difference={difference}
            featured={game === top.game}
            subject={page.commercialGame}
          />
        ))}
      </section>
      <section id="facts" className="contrast band">
        <div className="wrap">
          <h2>Price and requirements</h2>
          <Facts games={games} />
          <SetupPlanner games={games} />
        </div>
      </section>
      <GuideFaq items={faq} />
      <GuideEnd current="alternatives" />
    </GuidePage>
  );
}
