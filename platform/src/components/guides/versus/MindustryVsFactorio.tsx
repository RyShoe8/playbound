import { cacheLife, cacheTag } from "next/cache";
import { guideActivity, guideGames, catalogPrice, money, steamPrices } from "@/lib/guides";
import { modsForGame } from "@/lib/mods";
import { withOutboundUtm } from "@/lib/utm";
import { GuideCrumbs, GuideFaq, GuideFooter, GuidePage, type GuideQuestion } from "../parts";
import { GuideIcon } from "../GuideIcon";
import { GuideLink } from "../GuideLink";
import { GuideMedia } from "../GuideMedia";
import { TRAILERS } from "../trailers";
import { BeltLab } from "./BeltLab";
import { FiveMinuteRace, type RaceLane } from "./FiveMinuteRace";
import { GroupCost } from "./GroupCost";
import { HeroSplit } from "./HeroSplit";
import { PickQuiz } from "./PickQuiz";
import "./versus.css";

export const VERSUS_TRAIL = [
  { name: "PlayBound", path: "/" },
  { name: "Comparisons", path: "/compare" },
  { name: "Mindustry vs Factorio", path: "/compare/mindustry-vs-factorio" },
];

export const VERSUS_FAQ: GuideQuestion[] = [
  { q: "Is Mindustry really free, or is that a trial?", a: "The full desktop game is free and open source, with pay-what-you-want downloads from the developer. The Steam release costs money and adds conveniences such as achievements and Workshop. The phone versions are paid too." },
  { q: "Can I try Factorio before paying $35?", a: "Yes. There’s a free demo with the opening of the game. If moving a belt one tile to the left already feels urgent, you have your answer." },
  { q: "Can I turn the enemies off?", a: "Factorio’s map settings let you change how much pressure the enemies put on you. Mindustry has a sandbox mode for building freely, but its campaign is built around the fighting." },
  { q: "Which one runs on an old laptop?", a: "Mindustry, easily. It asks for 1 GB of memory and takes about 250 MB. Factorio asks for 8 GB of memory and 5 GB of space, and big factories keep asking for more." },
  { q: "Do my saves move between computers?", a: "The PlayBound launcher backs up Mindustry saves after each session on Windows, Mac and Linux. For Factorio it does the same with worlds in the standard save folder. Sign in with a free account to get them back on another PC." },
  { q: "Can I play either with a controller?", a: "Mindustry has controller and touch controls. Factorio’s controller support is partial, so some menus still want a mouse." },
];

const HOURS: [string, number | null, number][] = [
  ["The main story", 19.5, 50.5],
  ["Story and side goals", 41, 92.5],
  ["Everything", null, 217.5],
];

const TOGETHER: [string, string, string][] = [
  ["Playing together", "Co-op against the enemy, or against each other", "Co-op on one shared factory"],
  ["Join strangers", "Public servers in the PlayBound browser", "Public games in Factorio’s own browser"],
  ["Playing with your party", "Join the party, pick Mindustry, play", "Join the party, pick Factorio, play. The server is free"],
  ["An always-on server", "From $9 a month for the whole group", "From $9 a month for the whole group"],
  ["What everyone needs", "Nothing. It’s free", "Their own copy"],
];

/** Mindustry is $9.99 on Steam and Space Age is $35 when neither is on sale. */
const STEAM_MINDUSTRY = "1127400";
const STEAM_SPACE_AGE = "645390";

export async function MindustryVsFactorio() {
  "use cache";
  cacheLife("hours");
  cacheTag("catalog");
  const [games, steam, mods, busy] = await Promise.all([
    guideGames(["factorio"]),
    steamPrices({ [STEAM_MINDUSTRY]: 999, [STEAM_SPACE_AGE]: 3500 }),
    modsForGame("mindustry").catch(() => []),
    guideActivity("mindustry"),
  ]);
  const factorio = catalogPrice(games.get("factorio"), 3500);
  const price = money(factorio.cents);
  const paid = steam[STEAM_MINDUSTRY];
  const modCount = mods.filter((mod) => mod.downloadKind !== "external").length || 19;

  const lanes: RaceLane[] = [
    {
      side: "m",
      title: "Want to play Mindustry?",
      total: "Free",
      status: [[0, "Getting PlayBound"], [120, "Installing"], [200, "Installed"], [225, "Playing"]],
      steps: [
        {
          at: 0,
          title: "Click this button.",
          text: "It downloads PlayBound, which is also free. 134 MB.",
          action: (
            <GuideLink className="btn go" href="/api/launcher/download">
              <GuideIcon name="download" />Download PlayBound free
            </GuideLink>
          ),
        },
        { at: 75, title: "Install PlayBound.", text: "You’ve installed things before. You’ll be great." },
        { at: 120, until: 200, title: "Find Mindustry and press Install.", text: "250 MB. No checkout, and you don’t need an account." },
        { at: 225, title: "Press Play.", text: "You are now responsible for a conveyor belt." },
      ],
    },
    {
      side: "f",
      title: "Want to play Factorio?",
      total: price,
      status: [[0, "At the checkout"], [50, "Looking for a wallet"], [130, "Paying"], [180, "Still downloading"]],
      steps: [
        {
          at: 0,
          title: "Click this button.",
          text: "It’s a very good button. It leads to a checkout.",
          action: (
            <a
              className="btn go"
              href={withOutboundUtm(factorio.url ?? "https://www.gog.com/en/game/factorio", { campaign: "guide", content: "mindustry-vs-factorio" })}
              target="_blank"
              rel="noreferrer sponsored"
            >
              <GuideIcon name="cart" />Buy Factorio for {price}
            </a>
          ),
        },
        { at: 50, title: "Find your wallet.", text: "It’s in the other coat." },
        { at: 130, title: `Pay ${price}.`, text: "You could wait for a sale, but the developer says there won’t be one." },
        { at: 180, until: 980, title: "Download 2.5 GB.", text: "You now own {done}% of a factory." },
      ],
    },
  ];

  return (
    <GuidePage
      look="versus"
      nav={[
        ["answer", "Short answer"],
        ["race", "Five minutes"],
        ["belt", "Cut the belt"],
        ["campaign", "What it’s like"],
        ["missions", "Co-op campaigns"],
        ["time", "Hours"],
        ["cost", "Cost"],
        ["friends", "With friends"],
        ["only", "On PlayBound"],
        ["quiz", "Help me pick"],
        ["faq", "Questions"],
      ]}
    >
      <HeroSplit
        left={<GuideMedia images={["mind-hero", "mind-war", "mind-core"]} alt="A Mindustry base covered in conveyors and turrets" video={TRAILERS.mindustry} quiet priority sizes="100vw" />}
        right={<GuideMedia images={["fac-hero", "fac-night", "fac-smelt"]} alt="A dense Factorio factory of belts and assemblers" video={TRAILERS.factorio} quiet priority sizes="100vw" className="r" />}
      >
        <GuideCrumbs trail={VERSUS_TRAIL} />
        <div className="txt">
          <div className="wrap">
            <h1>Mindustry vs Factorio</h1>
            <p className="lead">
              Both games hand you a conveyor belt and a problem. In Mindustry the problem shoots back. In
              Factorio the problem is whoever built this place three hours ago, and that was you.
            </p>
          </div>
        </div>
      </HeroSplit>
      <section className="pick" id="answer">
        <div className="m">
          <p className="big">$0</p>
          <h2>Pick Mindustry for a factory with a war on</h2>
          <p>
            Your turrets only fire what your belts deliver, so every layout gets tested by something trying to
            flatten it. Maps have edges, goals and an ending. It runs on nearly anything.
          </p>
          <div className="row">
            <GuideLink className="btn go" href="/games/mindustry">
              <GuideIcon name="download" />
              Install Mindustry
            </GuideLink>
            <GuideLink className="btn" href="/friends?game=mindustry">
              <GuideIcon name="friends" />
              Start a Mindustry party
            </GuideLink>
          </div>
        </div>
        <div className="f">
          <p className="big">{money(factorio.cents)}</p>
          <h2>Pick Factorio for one factory you live in</h2>
          <p>
            A single world that grows from hand-dug ore to trains, robots and a rocket. Nothing else does
            logistics this deeply. It has no plans to go on sale, so waiting won’t help.
          </p>
          <div className="row">
            <GuideLink className="btn go" href="/games/factorio">
              <GuideIcon name="cart" />
              Get Factorio
            </GuideLink>
            <GuideLink className="btn" href="/hosting/factorio">
              <GuideIcon name="servers" />
              Host a Factorio server
            </GuideLink>
          </div>
        </div>
      </section>
      <section className="band race" id="race">
        <div className="wrap">
          <FiveMinuteRace lanes={lanes} />
          <p className="fair">
            To be fair, Factorio is worth the {price}, and there’s a free demo. Once you own it, PlayBound finds
            your copy and starts that for you too.
          </p>
          <p className="src" style={{ marginTop: "12px" }}>
            Our math, not a lab test: both downloads on the same 25 Mbps connection, with minutes to spare for
            reading buttons. The Factorio link is an affiliate link.
          </p>
        </div>
      </section>
      <section className="band lab" id="belt">
        <div className="wrap">
          <h2>Cut the same belt in both games</h2>
          <p className="lead">
            This is the whole difference, and it takes ten seconds to feel. Copper leaves the drill on the left.
            Now break the belt and watch what each game does about it.
          </p>
          <BeltLab />
          <p className="src" style={{ marginTop: "16px" }}>
            A small model we drew to show the idea. It isn’t footage, and the numbers are ours.
          </p>
        </div>
      </section>
      <section id="campaign">
        <div className="wrap band" style={{ paddingBottom: "64px" }}>
          <h2>What playing each one is actually like</h2>
          <p className="lead">Two campaigns, lined up by how far in you are.</p>
        </div>
        <div className="stage">
          <span className="when">First hour</span>
          <div>
            <GuideMedia images={["mind-lava"]} alt="Mindustry starting sector" />
            <div className="t">
              <h3>Copper in, bullets out</h3>
              <p>
                You land on Serpulo with a core and a patch of ore. Mine copper, run it home, then put turrets
                between the core and whatever is walking toward it. The first lesson is that a turret with no
                belt is a garden ornament.
              </p>
            </div>
          </div>
          <div>
            <GuideMedia images={["fac-start"]} alt="Factorio starting area" />
            <div className="t">
              <h3>You are the conveyor belt</h3>
              <p>
                You chop trees and mine ore by hand beside a crashed ship. Then a drill feeds a furnace, the
                furnace feeds a machine, and a finished part drops into a chest you never touched. That moment
                sells the next fifty hours.
              </p>
            </div>
          </div>
        </div>
        <div className="stage">
          <span className="when">First real trouble</span>
          <div>
            <GuideMedia images={["mind-war"]} alt="Mindustry base under attack" />
            <div className="t">
              <h3>They found the weak junction</h3>
              <p>
                Coal becomes graphite, power lines go up, and aircraft start ignoring your walls. A neat base
                on a quiet map turns out to hang off one badly placed junction. You learn this while it’s on
                fire.
              </p>
            </div>
          </div>
          <div>
            <GuideMedia images={["fac-belts"]} alt="Factorio conveyor belts" />
            <div className="t">
              <h3>Science is hungry</h3>
              <p>
                Labs want a steady supply of science packs, so every new color means another production line.
                On default settings your pollution also annoys the locals, and now the factory needs walls and
                ammunition too.
              </p>
            </div>
          </div>
        </div>
        <div className="stage">
          <span className="when">When it gets big</span>
          <div>
            <GuideMedia images={["mind-boom"]} alt="Mindustry combat" />
            <div className="t">
              <h3>Your factory builds an army</h3>
              <p>
                Now you manufacture the attackers. Units push out and break enemy bases, and captured sectors
                keep supplying the rest of the planet. Tower defense quietly became real-time strategy.
              </p>
            </div>
          </div>
          <div>
            <GuideMedia images={["fac-oil"]} alt="Factorio oil processing" />
            <div className="t">
              <h3>Oil, trains and robots</h3>
              <p>
                Refineries bring pipes. Distant ore brings railways, and railways bring signals. Then
                construction robots start building your blueprints for you, and you stop thinking in machines
                and start thinking in districts.
              </p>
            </div>
          </div>
        </div>
        <div className="stage">
          <span className="when">The far end</span>
          <div>
            <GuideMedia images={["mind-planet"]} alt="Mindustry planet view" />
            <div className="t">
              <h3>A second planet, new rules</h3>
              <p>
                Erekir throws out your habits: beryllium instead of copper, drills that face walls, ducts
                instead of belts, and heat you have to aim. It’s a second campaign, not a harder first one.
              </p>
            </div>
          </div>
          <div>
            <GuideMedia images={["fac-key"]} alt="Factorio key art" />
            <div className="t">
              <h3>The rocket, then four more worlds</h3>
              <p>
                Launching a rocket is the base game’s big finish. The Space Age expansion costs another $35
                and sends you to Vulcanus, Fulgora, Gleba and Aquilo, each with an industry that breaks the
                last one’s logic.
              </p>
            </div>
          </div>
        </div>
      </section>
      <section className="mis" id="missions">
        <div className="wrap band" style={{ paddingBottom: "40px" }}>
          <h2>Or skip the blank map and play our campaigns</h2>
          <p className="lead">
            PlayBound runs a three-chapter co-op campaign in each game for two to six people. Your crew gets a
            mission, a map and a strange letter. We check the result and save your progress.
          </p>
        </div>
        <div className="wrap two">
          <article className="m">
            <GuideMedia images={["mind-core", "mind-sand"]} alt="A Mindustry core under attack" />
            <div className="let">
              <p className="fr">Relay 7, three chapters</p>
              <h3>Five knocks</h3>
              <blockquote>
                Five knocks came up the copper line just before the drills started. We shut everything down
                and tapped five back.
              </blockquote>
              <ol>
                <li>
                  <b>Fork</b> Survive 5 waves
                </li>
                <li>
                  <b>Maze</b> Survive 10 waves
                </li>
                <li>
                  <b>Fortress</b> Survive 15 waves
                </li>
              </ol>
              <GuideLink className="btn go" href="/events/campaigns/series-mindustry">
                <GuideIcon name="flag" />
                Play the Mindustry campaign
              </GuideLink>
            </div>
          </article>
          <article className="f">
            <GuideMedia images={["fac-start", "fac-smelt"]} alt="An early Factorio factory" />
            <div className="let">
              <p className="fr">Freight office, three chapters</p>
              <h3>Return postage</h3>
              <blockquote>
                A supply capsule came through the freight office roof with an order for a hundred green
                circuits and a photograph of this office. In the photograph we still have a roof.
              </blockquote>
              <ol>
                <li>
                  <b>Copper line</b> Make 100 green circuits
                </li>
                <li>
                  <b>Night shift</b> Make 100 red science packs
                </li>
                <li>
                  <b>Foundry</b> Make 150 steel plates
                </li>
              </ol>
              <GuideLink className="btn go" href="/events/campaigns/series-factorio">
                <GuideIcon name="flag" />
                Play the Factorio campaign
              </GuideLink>
            </div>
          </article>
        </div>
        <div className="wrap" style={{ paddingBottom: "clamp(56px,8vw,112px)" }}>
          <p style={{ marginTop: "22px" }}>
            Each chapter starts on a fresh map, so nobody has to babysit a save. Come back tomorrow or next
            week and carry on from the last chapter you finished.
          </p>
        </div>
      </section>
      <section className="band" id="time">
        <div className="wrap">
          <h2>One is a good month. The other is a hobby.</h2>
          <div className="hrs">
            {HOURS.map(([label, mindustryHours, factorioHours]) => (
              <div className="hr" key={label}>
                <b>{label}</b>
                <div>
                  {mindustryHours ? (
                    <p><i className="m" style={{ width: `${mindustryHours * 0.3}%` }} />Mindustry {mindustryHours} h</p>
                  ) : (
                    <span className="src">No Mindustry figure reported</span>
                  )}
                  <p><i className="f" style={{ width: `${factorioHours * 0.3}%` }} />Factorio {factorioHours} h</p>
                </div>
              </div>
            ))}
          </div>
          <p className="src" style={{ marginTop: "20px" }}>
            Player-reported times from{" "}
            <GuideLink href="https://howlongtobeat.com/game/70963">HowLongToBeat for Mindustry</GuideLink> and{" "}
            <GuideLink href="https://howlongtobeat.com/game/17455">for Factorio</GuideLink>. Mindustry’s story
            time comes from only 5 players, against 346 for Factorio, so treat it as a rough guide.
          </p>
        </div>
      </section>
      <section className="band cost" id="cost">
        <div className="wrap">
          <h2>What it costs your whole group</h2>
          <GroupCost
            copy={factorio.cents}
            expansion={steam[STEAM_SPACE_AGE].cents}
            freeNote={`Free from the developer and through PlayBound. The Steam version is a paid copy of the same game: ${money(paid.cents)}${paid.was ? ` right now, usually ${money(paid.was)}` : ""}.`}
          />
          <p className="src" style={{ marginTop: "24px" }}>US prices, read from the stores and refreshed through the day.</p>
        </div>
      </section>
      <section className="band" id="friends">
        <div className="wrap">
          <h2>Getting your friends in</h2>
          <p className="lead">Join the party, pick the game, play. PlayBound handles the rest for both of them.</p>
          <table>
            <thead>
              <tr>
                <th scope="col"><span className="sr-only">What</span></th>
                <th scope="col">Mindustry</th>
                <th scope="col">Factorio</th>
              </tr>
            </thead>
            <tbody>
              {TOGETHER.map(([what, mindustry, factory]) => (
                <tr key={what}>
                  <th scope="row">{what}</th>
                  <td data-l="Mindustry">{mindustry}</td>
                  <td data-l="Factorio">{factory}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row" style={{ marginTop: "26px" }}>
            <GuideLink className="btn go" href="/friends?game=mindustry"><GuideIcon name="friends" />Start a Mindustry party</GuideLink>
            <GuideLink className="btn go" href="/friends?game=factorio"><GuideIcon name="friends" />Start a Factorio party</GuideLink>
            <GuideLink className="btn" href="/hosting/mindustry"><GuideIcon name="servers" />Host a Mindustry server</GuideLink>
            <GuideLink className="btn" href="/hosting/factorio"><GuideIcon name="servers" />Host a Factorio server</GuideLink>
          </div>
        </div>
      </section>
      <section className="band only" id="only">
        <div className="wrap">
          <h2>What you get by starting either one here</h2>
          <p className="lead">The games are the same everywhere. This is the part PlayBound adds.</p>
          <div className="duo">
            <div>
              <h3>Mindustry</h3>
              <blockquote>
                “Mindustry is what happens when a tower defense game decides it wants to be a factory
                simulator and then accidentally becomes an RTS.”
                <cite>Why we picked it, last reviewed July 29, 2026</cite>
              </blockquote>
              <ul>
                <li>
                  <GuideIcon name="mods" />
                  <div>
                    <b>{modCount} mods that install themselves</b>Progressed Materials, Omaloon, Ohno Missiles and
                    more. Pick one and it’s in your game.
                  </div>
                </li>
                <li>
                  <GuideIcon name="globe" />
                  <div>
                    <b>A live server list</b>
                    {busy
                      ? `At last count, ${busy.players.toLocaleString("en-US")} people were playing${busy.servers ? ` across ${busy.servers} public servers` : ""}.`
                      : "See who’s playing on public servers before you jump in."}
                  </div>
                </li>
                <li>
                  <GuideIcon name="servers" />
                  <div>
                    <b>A server you can rent by the slot</b>From $9 a month for the whole group, and you can
                    stop it to run a different game.
                  </div>
                </li>
                <li>
                  <GuideIcon name="library" />
                  <div>
                    <b>Saves that survive a dead laptop</b>Backed up after each session on Windows, Mac and
                    Linux with a free account.
                  </div>
                </li>
              </ul>
            </div>
            <div>
              <h3>Factorio</h3>
              <blockquote>
                “You solve one jam on the iron line and immediately notice three more opportunities to make
                the factory smarter.”<cite>Why we picked it, last reviewed October 1, 2026</cite>
              </blockquote>
              <ul>
                <li>
                  <GuideIcon name="friends" />
                  <div>
                    <b>A free server with your party</b>One click starts it in the cloud while you play.
                    Nobody hosts from home and nobody touches a router.
                  </div>
                </li>
                <li>
                  <GuideIcon name="check" />
                  <div>
                    <b>It finds the copy you already own</b>Bought on Steam, GOG or Factorio.com, it goes in
                    the same library as everything else.
                  </div>
                </li>
                <li>
                  <GuideIcon name="servers" />
                  <div>
                    <b>An always-on factory</b>Rent slots from $9 a month so friends can fix the iron while
                    you sleep.
                  </div>
                </li>
                <li>
                  <GuideIcon name="library" />
                  <div>
                    <b>World saves backed up</b>On Windows, Mac and Linux, from the standard save folder. Mods
                    and blueprints aren’t included.
                  </div>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>
      <section className="band quiz" id="quiz">
        <div className="wrap">
          <h2>Four questions, one crate</h2>
          <PickQuiz />
        </div>
      </section>
      <section className="band" id="skip">
        <div className="wrap">
          <h2>When to skip each one</h2>
          <div className="no">
            <div>
              <h3>Skip Mindustry if</h3>
              <ul>
                <li>You want to build in peace</li>
                <li>You prefer defending with fixed towers and no supply lines</li>
                <li>You want characters or a story to care about</li>
              </ul>
            </div>
            <div>
              <h3>Skip Factorio if</h3>
              <ul>
                <li>Laying out belts and ratios sounds like homework</li>
                <li>You want characters and a story</li>
                <li>You can’t leave a messy problem alone and need to sleep tonight</li>
              </ul>
            </div>
          </div>
        </div>
      </section>
      <GuideFaq items={VERSUS_FAQ} />
      <GuideFooter
        sources={[
          "Prices and sales, from the Steam and GOG listings",
          "System requirements, from each game’s own listing",
          "Party, server and save support, from PlayBound’s own catalog",
        ]}
        title="Your next factory"
        links={[
          ["/games/mindustry", "Mindustry on PlayBound"],
          ["/games/factorio", "Factorio on PlayBound"],
          ["/hosting/mindustry", "Host a Mindustry server"],
          ["/hosting/factorio", "Host a Factorio server"],
          ["/games/mindustry/servers", "Mindustry servers live now"],
          ["/alternatives/factorio", "Games like Factorio"],
        ]}
        tiles={[
          ["/games/openttd", "ttd-3", "Prefer trains to turrets? OpenTTD is free"],
          ["/collections/best-strategy-and-city-building-games", "fac-night", "Best strategy and city-building games"],
          ["/collections/best-couch-coop", "stk-0", "Best couch co-op games"],
          ["/alternatives/diablo", "poe2-2", "Games like Diablo"],
        ]}
      />
    </GuidePage>
  );
}
