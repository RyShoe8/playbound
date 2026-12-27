import type { Comparison } from "@/lib/data/comparisons";
import { withOutboundUtm } from "@/lib/utm";
import { HeroSplit } from "./versus/HeroSplit";
import { GuideCrumbs, GuideFaq, GuidePage, type GuideQuestion } from "./parts";
import { GamePanel, Backdrop, SetupPlanner, Price } from "./GamePanels";
import { questionsFor } from "./choices";
import type { GuideGame } from "./catalog";
import { MatchQuiz } from "./MatchQuiz";
import { GuideEnd } from "./GuideEnd";
import "./versus/versus.css";
import "./catalog.css";

export function ComparisonGuide({
  cmp,
  games,
  faq,
}: {
  cmp: Comparison;
  games: GuideGame[];
  faq: GuideQuestion[];
}) {
  const [a, b] = games;
  const names = { a: a.title, b: b?.title ?? cmp.bExternal!.name };
  return (
    <GuidePage
      look="versus"
      className="field"
      nav={[
        ["top", "Verdict"],
        ["quiz", "Pick a side"],
        ["facts", "Side by side"],
        ["games", "Gameplay"],
        ["faq", "Questions"],
      ]}
    >
      <HeroSplit
        label={cmp.title}
        left={<Backdrop game={a} priority />}
        right={
          b ? (
            <Backdrop game={b} priority className="r" />
          ) : (
            <div className="r scenery external-world" aria-hidden="true">
              <i />
            </div>
          )
        }
      >
        <div className="txt">
          <div className="wrap">
            <GuideCrumbs
              trail={[
                { name: "PlayBound", path: "/" },
                { name: "Comparisons", path: "/compare" },
                { name: cmp.title, path: `/compare/${cmp.slug}` },
              ]}
            />
            <h1>
              {names.a} <em>vs</em> {names.b}
            </h1>
            <p className="lead">{cmp.verdict}</p>
          </div>
        </div>
      </HeroSplit>
      <div className="pick">
        {(["a", "b"] as const).map((side, i) => (
          <div key={side} className={i === 0 ? "m" : "f"}>
            <div className="kicker">{games[i] ? <Price game={games[i]} /> : "Paid"}</div>
            <h2>Choose {names[side]} if…</h2>
            <p>{i === 0 ? cmp.chooseA : cmp.chooseB}</p>
            <a className="btn" href={`#side-${side}`}>
              Explore {names[side]} ↓
            </a>
          </div>
        ))}
      </div>
      <MatchQuiz names={names} reasons={{ a: cmp.chooseA, b: cmp.chooseB }} questions={questionsFor(cmp)} />
      <section className="contrast band" id="facts">
        <div className="wrap">
          <h2>Side by side</h2>
          <p className="lead">{cmp.intro}</p>
          <div className="facts matchup">
            <table>
              <thead>
                <tr>
                  <th scope="col">Feature</th>
                  <th scope="col">{names.a}</th>
                  <th scope="col">{names.b}</th>
                </tr>
              </thead>
              <tbody>
                {cmp.rows.map((row) => (
                  <tr key={row.aspect}>
                    <th scope="row">{row.aspect}</th>
                    <td>{row.a}</td>
                    <td>{row.b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <SetupPlanner games={games} />
        </div>
      </section>
      <section className="wrap band" id="games">
        <h2>Before you install</h2>
        {games.map((game, i) => (
          <div id={i === 0 ? "side-a" : "side-b"} key={game.slug}>
            <GamePanel game={game} index={i} />
          </div>
        ))}
        {!b && cmp.bExternal && (
          <div className="band" id="side-b">
            <h3>{cmp.bExternal.name}</h3>
            <p className="lead">{cmp.bExternal.note}</p>
            <a
              className="btn go"
              href={withOutboundUtm(cmp.bExternal.website, { campaign: "compare", content: cmp.slug })}
              target="_blank"
              rel="noreferrer"
            >
              Official site ↗
            </a>
          </div>
        )}
      </section>
      <GuideFaq items={faq} />
      <GuideEnd current="compare" />
    </GuidePage>
  );
}
