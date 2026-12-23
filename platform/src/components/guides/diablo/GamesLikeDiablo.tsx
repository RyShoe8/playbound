import { cacheLife, cacheTag } from "next/cache";
import { catalogPrice, guideActivity, guideGames, money, steamPrices, type GuidePrice } from "@/lib/guides";
import { GuideIcon } from "../GuideIcon";
import { GuideLink } from "../GuideLink";
import { GuideMedia } from "../GuideMedia";
import { GuideCrumbs, GuideFaq, GuideFooter, GuidePage, Shot, type GuideQuestion } from "../parts";
import { TRAILERS } from "../trailers";
import { Embers } from "./Embers";
import { LootFinder } from "./LootFinder";
import { LOOT_GAMES, LOOT_KEYS, type LootGame, type LootKey } from "./lootGames";
import "./diablo.css";

export const DIABLO_TRAIL = [
  { name: "PlayBound", path: "/" },
  { name: "Alternatives", path: "/alternatives" },
  { name: "Games like Diablo", path: "/alternatives/diablo" },
];

export const DIABLO_FAQ: GuideQuestion[] = [
  { q: "Can I play any of these on a plane?", a: "Grim Dawn, Torchlight II, Titan Quest, Last Epoch, Diablo + Hellfire and Shattered Pixel Dungeon all have offline play. In Last Epoch, make an offline character before you leave, because online characters can’t cross over. Both Path of Exile games and Warframe need a connection." },
  { q: "Do the free ones make you pay to win?", a: "Path of Exile’s most useful purchase is stash space, and you’ll want some if you play for months. Warframe sells its Platinum currency, which buys gear you could also earn or trade for. Veloren and Shattered Pixel Dungeon have no shop at all on PC." },
  { q: "Path of Exile 1 or 2 first?", a: "Start with 2 if you want a fight and a story. Start with 1 if you want the wildest character building and a smaller download, at about 40 GB against roughly 150 GB." },
  { q: "Which one runs on an old laptop?", a: "Diablo + Hellfire asks for 2 GB of memory and 1 GB of space. Shattered Pixel Dungeon needs even less. Titan Quest and Torchlight II are the gentlest of the full-sized ones." },
  { q: "Can I buy Diablo II or IV instead?", a: "Of course. Both are on Steam, and both were discounted in the 2026 winter sale. If you’ve never played II, it still deserves an evening." },
];

const linkFor = (game: LootGame) =>
  game.slug ? `/games/${game.slug}` : `https://store.steampowered.com/app/${game.steam}/`;

export async function GamesLikeDiablo() {
  "use cache";
  cacheLife("hours");
  cacheTag("catalog");
  const all: Record<LootKey, LootGame> = LOOT_GAMES;
  const listed = LOOT_KEYS.filter((key) => all[key].slug);
  const elsewhere = LOOT_KEYS.filter((key) => all[key].steam);
  const [games, steam, busy] = await Promise.all([
    guideGames(listed.map((key) => all[key].slug!)),
    steamPrices(Object.fromEntries(elsewhere.map((key) => [all[key].steam!, all[key].usual]))),
    guideActivity("warframe"),
  ]);
  const prices = Object.fromEntries(
    LOOT_KEYS.map((key) => {
      const game = all[key];
      return [key, game.steam ? steam[game.steam] : catalogPrice(games.get(game.slug!), game.usual)];
    })
  ) as Record<LootKey, GuidePrice>;
  const tag = (key: LootKey) =>
    prices[key].was ? `${money(prices[key].cents)} right now, usually ${money(prices[key].was)}` : money(prices[key].cents);

  return (
    <GuidePage
      look="diablo"
      nav={[
        ["globes", "Find yours"],
        ["which", "By Diablo"],
        ["combat", "Combat"],
        ["loot", "Loot"],
        ["friends", "Friends"],
        ["ours", "On PlayBound"],
        ["price", "Real cost"],
        ["all", "Compare"],
        ["faq", "Questions"],
      ]}
    >
      <section className="hero" id="top">
        <GuideMedia images={["poe2-2", "poe2-0"]} alt="A fight in Path of Exile 2" video={TRAILERS.poe2} quiet priority sizes="100vw" />
        <Embers />
        <div className="wrap t">
          <GuideCrumbs trail={DIABLO_TRAIL} />
          <h1>Games like Diablo</h1>
          <p className="lead">
            Nobody misses all of Diablo. You miss the fighting, or the loot, or the three idiots you played it
            with. Fill the globes with what you miss and we’ll find the rest.
          </p>
        </div>
      </section>
      <LootFinder prices={prices} />
      <section className="band" id="which">
        <div className="wrap">
          <h2>Which Diablo are you replacing?</h2>
          <p className="lead">
            They’re four quite different games, so one “best alternative” was never going to work.
          </p>
        </div>
        <div className="wrap">
          <div className="which">
            <article>
              <Shot name="d1-1" alt="A blood-soaked room in the first Diablo" />
              <h3>The first one</h3>
              <p>
                Slow, frightening, one hole in the ground. Nothing has replaced it, so play it. It’s {tag("d1")} on GOG, and it starts on a modern PC through DevilutionX.
              </p>
              <GuideLink href="/games/diablo-hellfire">Diablo + Hellfire on PlayBound</GuideLink>
            </article>
            <article>
              <Shot name="grimdawn-0" alt="Grim Dawn" />
              <h3>Diablo II</h3>
              <p>
                You want builds, a grim mood and no internet connection asking how you are. Grim Dawn combines
                two classes per character and plays entirely offline.
              </p>
              <GuideLink href="https://store.steampowered.com/app/219990/Grim_Dawn/">
                Grim Dawn on Steam, {tag("grim")}
              </GuideLink>
            </article>
            <article>
              <Shot name="tl2-1" alt="Torchlight II" />
              <h3>Diablo III</h3>
              <p>
                Bright, quick and generous. Torchlight II has the bounce, takes six players online or on a
                LAN, and gives you a pet that runs to town to sell your junk.
              </p>
              <GuideLink href="https://store.steampowered.com/app/200710/Torchlight_II/">
                Torchlight II on Steam, {tag("tl2")}
              </GuideLink>
            </article>
            <article>
              <Shot name="poe2-1" alt="Path of Exile 2" />
              <h3>Diablo IV</h3>
              <p>
                A big, gloomy campaign with a long tail. Path of Exile 2 left early access on December 11 and
                became free. It has six acts and co-op for up to six.
              </p>
              <GuideLink href="https://store.steampowered.com/app/2694490/Path_of_Exile_2/">
                Path of Exile 2 on Steam, free
              </GuideLink>
            </article>
          </div>
        </div>
      </section>
      <section className="deep" id="combat">
        <GuideMedia
          images={["poe2-4", "poe2-0"]}
          alt="Path of Exile 2 boss fight"
          video={TRAILERS.poe2Boss}
        />
        <div className="wrap" style={{ width: "100%" }}>
          <div className="b">
            <h2>If you miss the fighting</h2>
            <p>
              <b>Path of Exile 2</b> slows the genre down so each enemy deserves your attention. You roll out
              of the way, read the wind-up and pick your moment. There are more than 150 bosses, and they’ve
              all been waiting for you.
            </p>
            <p>
              <b>Warframe</b> goes the other way. It’s a third-person shooter where you slide, leap and
              wall-run through a spaceship. The camera is wrong for Diablo and the loot brain is exactly
              right.
            </p>
            <div className="row">
              <GuideLink className="btn go" href="/games/warframe">
                <GuideIcon name="download" />
                Install Warframe free
              </GuideLink>
              <GuideLink className="btn" href="/friends?game=warframe">
                <GuideIcon name="friends" />
                Start a Warframe party
              </GuideLink>
            </div>
          </div>
        </div>
      </section>
      <section className="deep r" id="loot">
        <GuideMedia images={["poe-s0", "poe-s7", "poe-s1"]} alt="Path of Exile" video={TRAILERS.poe} />
        <div className="wrap" style={{ width: "100%" }}>
          <div className="b">
            <h2>If you miss the loot</h2>
            <p>
              <b>Path of Exile</b> turns skills into loot. Your fireball is a gem you found on the floor, and
              the gems you link to it can split it, chain it or hand it to a totem. The passive tree is the
              size of a night sky.
            </p>
            <p>
              The catch is homework. A badly planned character can hit a wall, and most players keep a guide
              open. The story runs about 30 hours, going by 158 player reports.
            </p>
            <div className="row">
              <GuideLink className="btn go" href="/games/path-of-exile">
                <GuideIcon name="download" />
                Install Path of Exile free
              </GuideLink>
              <GuideLink className="btn" href="/friends?game=path-of-exile">
                <GuideIcon name="friends" />
                Start a Path of Exile party
              </GuideLink>
            </div>
          </div>
        </div>
      </section>
      <section className="deep" id="friends">
        <GuideMedia images={["vel-cover"]} alt="Veloren’s block world" youtube="MciDefXh62A" />
        <div className="wrap" style={{ width: "100%" }}>
          <div className="b">
            <h2>If you miss your friends</h2>
            <p>
              <b>Veloren</b> is free for everybody and will run on a server that’s yours. You dodge and roll
              through dark caves together, build weapons out of parts, then glide off a mountain because
              somebody dared you.
            </p>
            <p>
              It’s an open-world adventure more than a dungeon crawler, and it’s still in development. For a
              group on different budgets and different computers, nothing here is easier to agree on.
            </p>
            <div className="row">
              <GuideLink className="btn go" href="/games/veloren">
                <GuideIcon name="download" />
                Install Veloren free
              </GuideLink>
              <GuideLink className="btn" href="/hosting/veloren">
                <GuideIcon name="servers" />
                Host a Veloren server
              </GuideLink>
              <GuideLink className="btn" href="/friends?game=veloren">
                <GuideIcon name="friends" />
                Start a Veloren party
              </GuideLink>
            </div>
          </div>
        </div>
      </section>
      <section className="band ours" id="ours">
        <div className="wrap">
          <h2>Five you can start from PlayBound tonight</h2>
          <p className="lead">
            What we thought when we reviewed them, and what our launcher does that a plain download doesn’t.
          </p>
          <div className="five">
            <article>
              <GuideMedia images={["poe-s6"]} alt="Path of Exile" />
              <div>
                <h3>Path of Exile</h3>
                <blockquote>
                  “Path of Exile makes character building feel like engineering, then gives that machine
                  enough monsters to prove whether it works.”<cite>Our verdict, August 20, 2026</cite>
                </blockquote>
              </div>
              <div>
                <ul>
                  <li>
                    <GuideIcon name="friends" />
                    <span>Your party launches together and lands in the same voice channel</span>
                  </li>
                  <li>
                    <GuideIcon name="games" />
                    <span>Installs with everything else in one library</span>
                  </li>
                </ul>
                <GuideLink href="/games/path-of-exile">Path of Exile details</GuideLink>
              </div>
            </article>
            <article>
              <GuideMedia images={["war-3"]} alt="Warframe" />
              <div>
                <h3>Warframe</h3>
                <blockquote>
                  “Absurdly deep, constantly evolving, and somehow still free.”
                  <cite>Our verdict, August 13, 2026</cite>
                </blockquote>
              </div>
              <div>
                <ul>
                  <li>
                    <GuideIcon name="friends" />
                    <span>Your squad launches together, with voice</span>
                  </li>
                  <li>
                    <GuideIcon name="globe" />
                    <span>{busy ? `Player counts tracked, so you know it’s busy. ${busy.players.toLocaleString("en-US")} at last count` : "Player counts tracked, so you know it’s busy"}</span>
                  </li>
                </ul>
                <GuideLink href="/games/warframe">Warframe details</GuideLink>
              </div>
            </article>
            <article>
              <GuideMedia images={["vel-1"]} alt="Veloren" />
              <div>
                <h3>Veloren</h3>
                <blockquote>
                  “It’s rough in places, still evolving, and that makes discovering it now feel like getting
                  in early on something special.”<cite>Our verdict, July 29, 2026</cite>
                </blockquote>
              </div>
              <div>
                <ul>
                  <li>
                    <GuideIcon name="servers" />
                    <span>A free server from your party in one click, running in the cloud</span>
                  </li>
                  <li>
                    <GuideIcon name="download" />
                    <span>A one-click install on Mac as well as Windows</span>
                  </li>
                  <li>
                    <GuideIcon name="library" />
                    <span>Single-player worlds backed up</span>
                  </li>
                </ul>
                <GuideLink href="/games/veloren">Veloren details</GuideLink>
              </div>
            </article>
            <article>
              <GuideMedia images={["d1-0"]} alt="Diablo + Hellfire" />
              <div>
                <h3>Diablo + Hellfire</h3>
                <blockquote>
                  “Diablo turns every staircase into a decision about how far your equipment and remaining
                  potions can carry you.”<cite>Our verdict, November 5, 2026</cite>
                </blockquote>
              </div>
              <div>
                <ul>
                  <li>
                    <GuideIcon name="controllers" />
                    <span>A controller profile for a game built around a mouse</span>
                  </li>
                  <li>
                    <GuideIcon name="download" />
                    <span>The DevilutionX version in one click on Mac</span>
                  </li>
                  <li>
                    <GuideIcon name="library" />
                    <span>Save backups on Windows</span>
                  </li>
                </ul>
                <GuideLink href="/games/diablo-hellfire">Diablo + Hellfire details</GuideLink>
              </div>
            </article>
            <article>
              <GuideMedia images={["spd-0"]} alt="Shattered Pixel Dungeon" pixelated />
              <div>
                <h3>Shattered Pixel Dungeon</h3>
                <blockquote>
                  “The rare roguelike where dying doesn’t feel like failure. It feels like you just learned
                  something useful.”<cite>Our verdict, July 29, 2026</cite>
                </blockquote>
              </div>
              <div>
                <ul>
                  <li>
                    <GuideIcon name="controllers" />
                    <span>A controller profile, so you can lose from the sofa</span>
                  </li>
                  <li>
                    <GuideIcon name="wrench" />
                    <span>Our launch fix for the crash and the blank window</span>
                  </li>
                  <li>
                    <GuideIcon name="library" />
                    <span>Save backups on Windows, Mac and Linux</span>
                  </li>
                </ul>
                <GuideLink href="/games/shattered-pixel-dungeon">Shattered Pixel Dungeon details</GuideLink>
              </div>
            </article>
          </div>
        </div>
      </section>
      <section className="band" id="price">
        <div className="wrap">
          <h2>What each one really costs</h2>
          <p className="lead">Free games have shops and paid games have sales. Here’s both, for one player.</p>
          <div className="bars">
            {[...LOOT_KEYS].sort((a, b) => prices[a].cents - prices[b].cents).map((key) => (
              <div key={key}>
                <b>{all[key].title}</b>
                <div className="t">
                  <i className={prices[key].cents ? "" : "fz"} style={{ ["--p" as string]: prices[key].cents / 100 }} />
                  <em>{money(prices[key].cents)}</em>
                  {prices[key].was ? <span>usually {money(prices[key].was)}</span> : null}
                  <small>{all[key].shop}</small>
                </div>
              </div>
            ))}
          </div>
          <p className="src" style={{ marginTop: "18px" }}>
            US prices on Steam and GOG, refreshed through the day. The bar shows today’s price.
          </p>
        </div>
      </section>
      <section className="band" style={{ background: "#1a1011" }} id="turn">
        <div className="wrap out">
          <div>
            <h2>One turn at a time</h2>
            <p className="lead">
              <b>Shattered Pixel Dungeon</b> keeps the cursed rings, the unidentified potions and the terrible
              decisions, and removes the clicking. It’s 60 MB, free, and very good on a train.
            </p>
            <p style={{ marginTop: "14px" }}>
              Death is permanent and you play alone, so it’s a cousin of Diablo and not a replacement for it.
            </p>
            <div className="row" style={{ marginTop: "22px" }}>
              <GuideLink className="btn go" href="/games/shattered-pixel-dungeon">
                <GuideIcon name="download" />
                Install Shattered Pixel Dungeon
              </GuideLink>
            </div>
          </div>
          <div>
            <h2>Why The Battle for Wesnoth is gone</h2>
            <p className="lead">
              It used to be on this list. It’s a wonderful free game about moving elves around a hex map, and
              it has no loot at all. Leaving it here helped nobody.
            </p>
            <p style={{ marginTop: "14px" }}>
              If hexes were secretly what you wanted,{" "}
              <GuideLink href="/games/battle-for-wesnoth">The Battle for Wesnoth is right here</GuideLink>.
            </p>
          </div>
        </div>
      </section>
      <section className="band" id="all">
        <div className="wrap">
          <h2>All ten, side by side</h2>
          <div className="tb">
            <table>
              <thead>
                <tr>
                  {["Game", "Combat", "Where loot comes in", "Group size", "Offline", "Price today"].map((title) => (
                    <th key={title} scope="col">{title}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {LOOT_KEYS.map((key) => {
                  const game: LootGame = all[key];
                  return (
                    <tr key={key}>
                      <th scope="row"><GuideLink href={linkFor(game)}>{game.title}</GuideLink></th>
                      <td>{game.combat}</td>
                      <td>{game.loot}</td>
                      <td>{game.group}</td>
                      <td>{game.offline ? "Yes" : key === "veloren" ? "Solo world" : "No"}</td>
                      <td>{money(prices[key].cents)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
      <GuideFaq items={DIABLO_FAQ} />
      <GuideFooter
        sources={[
          "Prices, player modes and release dates, from the Steam and GOG listings",
          "Last Epoch’s party size and offline rules, from its developer’s FAQ",
          "Install, party and hosting support, from PlayBound’s own catalog",
        ]}
        title="Keep looting"
        links={[
          ["/friends?game=diablo-hellfire", "Start a Diablo party"],
          ["/hosting/veloren", "Host a Veloren server"],
          ["/games/diablo-hellfire/editions/devilutionx", "DevilutionX for modern PCs"],
          ["/collections/best-mmo-games", "Best MMO games"],
          ["/alternatives/destiny-2", "Games like Destiny 2"],
          ["/alternatives", "All game alternatives"],
        ]}
        tiles={[
          ["/games/diablo-hellfire", "d1-0", "Diablo + Hellfire: price and install"],
          ["/collections/best-online-co-op-games", "war-1", "Best online co-op games"],
          ["/collections/best-couch-coop", "tmnt-1", "Best couch co-op games"],
          ["/compare/mindustry-vs-factorio", "mind-war", "Mindustry vs Factorio"],
        ]}
      />
    </GuidePage>
  );
}
