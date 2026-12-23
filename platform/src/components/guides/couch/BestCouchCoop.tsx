import { cacheLife, cacheTag } from "next/cache";
import { supportsLauncherParty } from "@/lib/multiplayer/support";
import { catalogPrice, guideGames, money, type GuidePrice } from "@/lib/guides";
import { GuideIcon } from "../GuideIcon";
import { GuideLink } from "../GuideLink";
import { GuideMedia } from "../GuideMedia";
import { GuideCrumbs, GuideFaq, GuideFooter, GuidePage, Shot, type GuideQuestion } from "../parts";
import { COUCH_GAMES, EVENINGS, FOR_FOUR, FOR_TWO, RIVALS, type CouchGame, type CouchKey, type CouchPick } from "./couchGames";
import { CouchPicker } from "./CouchPicker";
import { PhoneDemo } from "./PhoneDemo";
import "./couch.css";

export const COUCH_TRAIL = [
  { name: "PlayBound", path: "/" },
  { name: "Collections", path: "/collections" },
  { name: "Best couch co-op games", path: "/collections/best-couch-coop" },
];

export const COUCH_FAQ: GuideQuestion[] = [
  { q: "Does everyone need to buy the game?", a: "No. One copy on the PC that runs it covers the whole couch. Every free game on this page costs nothing for any number of people." },
  { q: "Can two people share one keyboard?", a: "Some games allow it, and it’s always worse than you remember. Give one person the keyboard and everyone else a controller or a phone." },
  { q: "What’s good for people who don’t play games?", a: "BombSquad. If someone can throw a punch, they can play it, and losing is usually funnier than winning. SuperTuxKart is the next step up, since everyone already knows how a kart race works." },
  { q: "Is Stardew Valley really split-screen on PC?", a: "Yes. The host builds a cabin for each extra farmer, plugs in a controller for each, then picks Start Local Co-op in the options menu. The keyboard always belongs to player one." },
  { q: "Can we play on the TV instead of a monitor?", a: "Yes. Plug the PC into the TV with an HDMI cable and set the TV’s picture to Game mode, which cuts the delay between your thumb and the screen." },
];

const KEYS = Object.keys(COUCH_GAMES) as CouchKey[];
export const COUCH_SLUGS = KEYS.map((key) => COUCH_GAMES[key].slug);

function Pick({ pick, price }: { pick: CouchPick; price: GuidePrice }) {
  const game: CouchGame = COUCH_GAMES[pick.game];
  return (
    <article className="pick">
      <GuideMedia images={game.images} alt={game.title} video={game.video} youtube={game.youtube} pixelated={game.pixelated} />
      <div>
        <h3>{game.title}</h3>
        <p>{pick.about}</p>
        <dl className="spec">
          <dt>Players</dt>
          <dd>{pick.players}</dd>
          <dt>Controllers</dt>
          <dd>{pick.controllers}</dd>
          <dt>To buy</dt>
          <dd>
            {price.cents === 0
              ? "Nothing"
              : `${money(price.cents)} once, for everybody${price.was ? `. Usually ${money(price.was)}` : ""}`}
          </dd>
          <dt>Download</dt>
          <dd>{game.download}, {game.runsOn}</dd>
          {pick.tip ? (
            <>
              <dt>Good to know</dt>
              <dd>{pick.tip}</dd>
            </>
          ) : null}
          <dt className="pb">PlayBound adds</dt>
          <dd className="pb">{pick.adds}</dd>
        </dl>
        {pick.verdict ? (
          <blockquote className="say">“{pick.verdict[0]}”<cite>Our verdict, {pick.verdict[1]}</cite></blockquote>
        ) : null}
        <div className="row" style={{ marginTop: "22px" }}>
          <GuideLink className="btn go" href={`/games/${game.slug}`}>
            <GuideIcon name={price.cents ? "cart" : "download"} />
            {price.cents ? `Get ${game.title} for ${money(price.cents)}` : `Install ${game.title}`}
          </GuideLink>
        </div>
      </div>
    </article>
  );
}

export async function BestCouchCoop() {
  "use cache";
  cacheLife("hours");
  cacheTag("catalog");
  const games = await guideGames(COUCH_SLUGS);
  const prices = Object.fromEntries(
    KEYS.map((key) => [key, catalogPrice(games.get(COUCH_GAMES[key].slug), COUCH_GAMES[key].usual)])
  ) as Record<CouchKey, GuidePrice>;
  const labels = Object.fromEntries(
    KEYS.map((key) => [key, { cents: prices[key].cents, label: money(prices[key].cents) }])
  ) as Record<CouchKey, { cents: number; label: string }>;
  const picks = (list: CouchPick[]) => list.map((pick) => <Pick key={pick.game} pick={pick} price={prices[pick.game]} />);

  return (
    <GuidePage
      look="couch"
      nav={[
        ["couch", "Your couch"],
        ["two", "For two"],
        ["four", "For four"],
        ["versus", "Compete"],
        ["phones", "Phones as controllers"],
        ["evenings", "Evenings"],
        ["far", "Far-away friends"],
        ["all", "Compare"],
        ["faq", "Questions"],
      ]}
    >
      <CouchPicker
        prices={labels}
        heading={
          <>
            <GuideCrumbs trail={COUCH_TRAIL} />
            <h1>Best couch co-op games</h1>
            <p className="lead">
              Fill the sofa and tell us who’s holding what. The TV shows what you can play tonight, on one PC.
            </p>
          </>
        }
      />
      <section className="g2 grp" id="two">
        <div className="wrap">
          <h2>Two-player couch co-op</h2>
          <p className="lead">Small games with a real reason to bring a second person.</p>
          <div>{picks(FOR_TWO)}</div>
        </div>
      </section>
      <section className="g4 grp" id="four">
        <div className="wrap">
          <h2>4-player couch co-op on one PC</h2>
          <p className="lead">Everyone on the same side, for an evening or a whole winter.</p>
          <div>{picks(FOR_FOUR)}</div>
        </div>
      </section>
      <section className="gx grp" id="versus">
        <div className="wrap">
          <h2>Four players, no mercy</h2>
          <p className="lead">
            Strictly speaking these aren’t co-op. They’re here because somebody always asks for a rematch.
          </p>
          <div>{picks(RIVALS)}</div>
        </div>
      </section>
      <section className="band phone" id="phones">
        <div className="wrap pg">
          <div>
            <h2>No controllers? Use your phones</h2>
            <p className="lead">
              Scan the code on the screen and your phone is an extra controller. There’s no app to install, and
              your friends don’t need an account.
            </p>
            <div className="row" style={{ marginTop: "24px" }}>
              <GuideLink className="btn" href="/launcher"><GuideIcon name="download" />Get the PlayBound launcher</GuideLink>
            </div>
            <p style={{ marginTop: "14px", fontSize: "15px" }}>
              Works with a Windows PC running the game, for up to four phones.
            </p>
          </div>
          <PhoneDemo />
        </div>
      </section>
      <section className="band" id="evenings">
        <div className="wrap">
          <h2>Three evenings, already planned</h2>
          <div className="eve">
            {EVENINGS.map((evening) => (
              <article key={evening.title}>
                <div className="strip">
                  {evening.images.map((image) => <div key={image}><Shot name={image} /></div>)}
                </div>
                <div className="b">
                  <h3>{evening.title}</h3>
                  <ol>
                    {evening.plan.map(([when, what]) => <li key={when}><b>{when}</b><span>{what}</span></li>)}
                  </ol>
                  <GuideLink className="btn" href="/events/create"><GuideIcon name="events" />Schedule this party</GuideLink>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section className="band far" id="far">
        <div className="wrap pg">
          <GuideMedia images={["xmen-2", "xmen-0", "xmen-1"]} alt="Four mutants fighting Sentinels in X-Men Arcade Remake" />
          <div>
            <h2>One friend moved away?</h2>
            <p className="lead">
              Stretch the couch. They join your party, you pick the game, and they see your screen and take a
              controller from home. The game thinks they’re sitting next to you.
            </p>
            <p style={{ marginTop: "14px" }}>
              It’s how we’d play TMNT or X-Men with someone three time zones away, because neither has online
              play of its own.
            </p>
            <div className="row" style={{ marginTop: "22px" }}>
              <GuideLink className="btn go" href="/friends?game=tmnt-rescue-palooza"><GuideIcon name="friends" />Start a TMNT party</GuideLink>
              <GuideLink className="btn go" href="/friends?game=x-men-arcade-remake"><GuideIcon name="friends" />Start an X-Men party</GuideLink>
            </div>
          </div>
        </div>
      </section>
      <section className="band" id="all">
        <div className="wrap">
          <h2>Every game, side by side</h2>
          <div className="tb">
            <table>
              <thead>
                <tr>
                  {["Game", "On one screen", "Style", "Price", "Download", "Runs on", "With friends online"].map((title) => (
                    <th key={title} scope="col">{title}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {KEYS.map((key) => {
                  const game: CouchGame = COUCH_GAMES[key];
                  const listed = games.get(game.slug);
                  return (
                    <tr key={key}>
                      <th scope="row"><GuideLink href={`/games/${game.slug}`}>{game.title}</GuideLink></th>
                      <td>{[game.together && `${game.together} together`, game.against && `${game.against} against`].filter(Boolean).join(", ")}</td>
                      <td>{game.style}</td>
                      <td>{money(prices[key].cents)}{prices[key].was ? <><br />usually {money(prices[key].was)}</> : null}</td>
                      <td>{game.download}</td>
                      <td>{game.runsOn}</td>
                      <td>
                        {listed && supportsLauncherParty(listed) ? (
                          <GuideLink href={`/friends?game=${game.slug}`}>Play {game.title} in a party</GuideLink>
                        ) : (
                          "On the couch"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="src" style={{ marginTop: "14px" }}>US prices, refreshed from the stores through the day.</p>
        </div>
      </section>
      <GuideFaq items={COUCH_FAQ} />
      <GuideFooter
        sources={[
          "Player counts, from each game’s documentation and store page as recorded in our catalog",
          "Prices, from the Steam and GOG listings",
          "Stardew’s split-screen rules, from the official wiki",
        ]}
        title="Keep the evening going"
        links={[
          ["/hosting/bombsquad", "Host a BombSquad server"],
          ["/hosting/supertuxkart", "Host a SuperTuxKart server"],
          ["/hosting/quake-ii-enhanced", "Host a Quake II server"],
          ["/compare/tmnt-rescue-palooza-vs-x-men-arcade-remake", "TMNT vs X-Men: which brawler?"],
          ["/alternatives/mario-kart", "Games like Mario Kart"],
          ["/collections", "All game collections"],
        ]}
        tiles={[
          ["/collections/lan-party-favorites", "q2-1", "LAN party favorites"],
          ["/collections/best-online-co-op-games", "star-6", "Best online co-op games"],
          ["/compare/mindustry-vs-factorio", "mind-war", "Mindustry vs Factorio"],
          ["/alternatives/diablo", "poe2-2", "Games like Diablo"],
        ]}
      />
    </GuidePage>
  );
}
