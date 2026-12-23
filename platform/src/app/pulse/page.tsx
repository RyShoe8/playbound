import { pulseGames } from "@/lib/servers/pulseCoverage";
import { pageMetadata } from "@/lib/seo";
import { Hero, Action, Chapter, End } from "@/components/products/ProductStory";
import { SignalDemo } from "@/components/products/SignalDemo";
import styles from "@/components/products/story.module.css";
import css from "@/components/products/signal.module.css";

export const metadata = pageMetadata({
  title: "PlayBound Pulse — Preview party-aware server selection",
  path: "/pulse",
  description: "Try the interactive Pulse preview. Compare server choices for one player and a party, and see how PlayBound manages downloads during a match.",
});

function Bandwidth() {
  return <figure className={css.chart}>
    <div className={css.legend}><span>In the library</span><span>Playing</span><span>Game closed</span></div>
    <svg viewBox="0 0 520 192" aria-hidden="true">
      <defs>
        <linearGradient id="quiet" x2="0" y2="1">
          <stop stopColor="#4cdbf6" stopOpacity=".52"/><stop offset="1" stopColor="#4cdbf6" stopOpacity=".04"/>
        </linearGradient>
      </defs>
      {[35,75,115,155].map(y=><path key={y} d={`M0 ${y}h520`} stroke="#fff2"/>)}
      <path d="M143 12v175M377 12v175" stroke="#8fe6fd" strokeDasharray="4 4"/>
      <path d="M0 60L25 48L42 61L64 36L80 45L101 33L119 49L132 38Q143 35 146 90T170 145L196 142L222 149L239 140L258 147L298 143L325 149L359 145Q375 145 379 92T403 41L422 56L443 29L464 45L481 34L499 52L520 43V190H0Z" fill="url(#quiet)" stroke="#6ddff9" strokeWidth="3" strokeLinejoin="round"/>
    </svg>
    <figcaption>Illustration of PlayBound download activity during a session</figcaption>
  </figure>;
}

const requiredEditions: Record<string, string> = {
  morrowind: "TES3MP",
  "rollercoaster-tycoon": "OpenRCT2",
  "alien-swarm": "Reactive Drop",
  "earth-2140-trilogy": "OpenE2140",
  freedoom: "Zandronum",
};

export default function PulsePage() {
  const games = pulseGames();
  return <article className={styles.story}>
    <Hero product="pulse" title="Find a server" highlight="for everyone."
      description="A fast connection for you can be a rough one for a friend. Pulse looks for a room that works for the group. Switch from Solo to Party of 3 to see why the choice changes."
      actions={<Action href="#in-game">See what happens next</Action>}>
      <SignalDemo/>
    </Hero>
    <Chapter id="in-game" label="During the match" title="Give the game some breathing room." media={<Bandwidth/>} flip>
      <p>Imagine starting a match halfway through a big download. Pulse can slow PlayBound’s own transfers and put optional launcher work on hold while you play.</p>
      <p>Close your last game and the temporary limits lift. Your own speed cap still applies, and downloads you paused stay paused.</p>
    </Chapter>
    <section className={styles.section}>
      <p className={styles.kicker}>Inside the preview</p>
      <h2>What goes into the choice?</h2>
      <p className={styles.lede}>This demo uses sample timings. It never measures your connection or joins a server. In a Pulse-enabled launcher, you can turn the feature on or off in Settings.</p>
      <div className={styles.faq}>
        <details>
          <summary>Which {games.length} games support automatic server selection?</summary>
          <p>Choose Play Online or start a party with a supported edition. Room availability changes as people join and leave. Some games require an active public PlayBound server.</p>
          <ul className={styles.list}>
            {games.map(({ slug, title, directory, hosted }) => (
              <li key={slug}>
                <strong className="block text-foreground">{title}</strong>
                {requiredEditions[slug] && <small className="block">Requires {requiredEditions[slug]}</small>}
                {!directory.length && <small className="block">Public PlayBound rooms only</small>}
                {!!directory.length && !!hosted.length && <small className="block">Some editions use public PlayBound rooms only</small>}
              </li>
            ))}
          </ul>
        </details>
        <details><summary>How does Pulse help remote couch co-op?</summary><p>If your connection struggles with streaming, Pulse can temporarily lower picture quality to keep the game moving. As the connection recovers, quality rises again. Voice and controller settings stay the same.</p></details>
        <details><summary>Why skip the closest room?</summary><p>First, the room needs a compatible game version, players and enough open spots. For a party, a slightly longer trip for you may give everyone a more responsive game. If timing data is inconclusive, the launcher keeps its usual choice.</p></details>
        <details><summary>What if I already picked a server?</summary><p>Your selection wins. Pulse is designed to help when you let the launcher choose. Invites, selected servers, saved worlds and campaigns keep their original destinations. Pulse never moves you mid-match.</p></details>
        <details><summary>Will Pulse lower my ping?</summary><p>There’s no guaranteed improvement. Pulse can compare available rooms for supported games and limit its own background traffic. It can’t change the route your internet provider takes to a server.</p></details>
      </div>
    </section>
    <End title="Get the group together."><Action href="/connect">Explore Connect</Action><Action href="/launcher" secondary>Get the launcher</Action></End>
  </article>;
}
