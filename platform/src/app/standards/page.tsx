import { FeatureStory, StoryImage } from "@/components/FeatureStory";
import Link from "next/link";
import { ArrowRight, Check, ShieldCheck } from "@/components/icons";
import { listGames } from "@/lib/catalog";
import { QUALITY_BAR } from "@/lib/site";
import { pageMetadata } from "@/lib/seo";
import { JsonLd, graph, breadcrumbSchema, faqSchema, ORGANIZATION_ID } from "@/components/JsonLd";
import { absoluteUrl } from "@/lib/site";

export const metadata = pageMetadata({
  title: "The PlayBound Bar — Our Standard",
  description:
    "Four criteria every game must clear to make the PlayBound catalog: worth the cost, ready to play, tested by PlayBound, and That One Thing.",
  path: "/standards",
});

const FAQ = [
  {
    q: "What does PlayBound mean by 'worth the cost'?",
    a: "The game is free, or it gives you far more than its price suggests. A deep discount, years of mods and total conversions, or a lively multiplayer community can add lasting value. There is no fixed price ceiling. Optional cosmetics and expansions are fine, but paid competitive advantages, disguised trials, and paywalled core content fail the bar. Price alone never makes a game good enough to recommend.",
  },
  {
    q: "How does a game earn a place on PlayBound?",
    a: "An editor installs the game, plays it and checks all four criteria. Every published game has cleared the bar, including games with an older review format.",
  },
  {
    q: "Do you actually play the games before listing them?",
    a: "Yes. We install it, launch it, and play it ourselves. We have spent hours building definitive editions and making multiplayer work because a store-page claim is not the same as a game we can confidently put in front of you. If we cannot get a real session going, it does not ship.",
  },
  {
    q: "Does every game need multiplayer?",
    a: "No. We love great single-player games. But good multiplayer is a major reason we choose a game: a lasting community, a memorable co-op night, or a competitive scene you can actually join makes a game more valuable. When we recommend multiplayer, we test how it works rather than relying on a store badge.",
  },
  {
    q: "Where can I check a review?",
    a: "Open Our Verdict on a game page. When a detailed assessment is available, expand it to see the criteria and the date we last checked the game.",
  },
  {
    q: "What is 'That One Thing'?",
    a: "It is the hook we would excitedly tell a friend about: a mechanic, story, art style, soundtrack, control scheme, community, or a special way the game brings people together. Every catalog game needs a specific answer. If we cannot name one, fair pricing alone is not enough.",
  },
  {
    q: "Does a game have to be open-source to be listed?",
    a: "No. Open source is a nice-to-have when present — permanence and community forks are genuine advantages — but it is not a PlayBound Bar criterion. A game earns a place by clearing the four published standards, whether or not its source is public.",
  },
  {
    q: "Who decides?",
    a: "PlayBound’s editors make the call. We publish our criteria so you can judge the recommendation for yourself.",
  },
];

export default async function StandardsPage() {
  const games = await listGames();
  // Publication is the editorial decision. Older records can lack a scorecard.
  const published = games.length;

  return (
    <div className="px-4 py-12 sm:px-6 lg:px-8">
      <JsonLd
        data={graph(
          {
            "@type": "AboutPage",
            name: "The PlayBound Bar",
            url: absoluteUrl("/standards"),
            description:
              "The four published criteria every game must clear to be listed on PlayBound.",
            publisher: { "@id": ORGANIZATION_ID },
          },
          faqSchema(FAQ),
          breadcrumbSchema([
            { name: "Home", path: "/" },
            { name: "The PlayBound Bar", path: "/standards" },
          ])
        )}
      />

      <FeatureStory src="/games/veloren/cover.webp" alt="A trail winds through the green hills and timber houses of Veloren"
        label="Veloren" href="/games/veloren" caption="Climb a ridge with a friend and open your gliders. Picking a place to land can change the entire afternoon.">
        <div className="flex items-center gap-2 text-sm font-semibold text-primary">
          <ShieldCheck className="size-4" aria-hidden /> Our standards
        </div>
        <h1 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">The PlayBound Bar</h1>
        <p className="mt-4 max-w-xl text-lg leading-relaxed text-muted-foreground">
          Before we recommend a game, we install it, play it and find the moment we’d tell a friend about.
          Then we ask whether the whole experience is worth your time and money.
        </p>
        {published > 0 && (
          <p className="mt-5 flex items-center gap-2 text-sm font-semibold sm:text-base">
            <Check className="size-5 shrink-0 text-primary" aria-hidden />
            {published.toLocaleString("en-US")} {published === 1 ? "published game has" : "published games have"} cleared the bar.
          </p>
        )}
        <Link href="/discover" className="mt-5 inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 font-bold text-primary-foreground hover:opacity-90">
          Explore the catalog <ArrowRight className="size-4" aria-hidden />
        </Link>
      </FeatureStory>

      <section className="mt-12">
        <h2 className="text-3xl font-extrabold tracking-tight">How we choose a game</h2>
        <ol className="mt-6 grid gap-5 sm:grid-cols-2">
          {QUALITY_BAR.map((criterion, i) => (
            <li key={criterion.key} className="rounded-2xl border border-border bg-card p-6">
              <h3 className="flex items-baseline gap-3 text-xl font-bold">
                <span className="font-mono text-sm text-primary">0{i + 1}</span>{criterion.title}
              </h3>
              <p className="mt-3 leading-relaxed text-muted-foreground">{criterion.description}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-12">
        <h2 className="text-3xl font-extrabold tracking-tight">What earns a second evening?</h2>
        <p className="mt-3 max-w-3xl leading-relaxed text-muted-foreground">
          A discount gets our attention. A new way to play with friends, a thriving mod scene or a skill
          you’re still learning after ten hours can make a game a bargain at full price.
        </p>
        <div className="mt-6 grid gap-7 md:grid-cols-2">
          <StoryImage src="/games/holocure/editions/playbound.webp" href="/games/holocure"
            alt="HoloCure PlayBound Edition artwork with a crowd of pixel characters and projectiles"
            label="A solo favorite becomes a group game."
            caption="PippleCultist’s HoloCure mod adds multiplayer. PlayBound sets up the mod loader and Connect lets friends join the LAN game from home." />
          <StoryImage src="/games/luanti/cover.webp" href="/games/luanti"
            alt="A staircase descends through a block-built interior in Luanti" label="A building project becomes a survival game."
            caption="Luanti is free. Its community makes entire games, so the same group can design a town one weekend and struggle to survive the first night the next." />
        </div>
      </section>

      <section id="catalog-evidence" className="mt-12 scroll-mt-24 rounded-2xl border border-border bg-card p-6">
        <h2 className="text-2xl font-bold">How to read the catalog</h2>
        <dl className="mt-4 space-y-4 text-sm leading-relaxed">
          {[
            ["Reviewed answers", "A second administrator reviews each submitted answer, source and limitation. Test results apply to the named build and platform. Community reports describe individual experiences. Editorial recommendations explain a trade-off. We hide answers when their review expires, within 90 days of observation."],
            ["Observed activity", "We count at most one initial attempt and one completed session per consenting installation in a 30-day UTC window. We omit retries and suppress groups below 50 installations, including small outcome groups. Missing or conflicting outcomes remain unknown. Volunteers and completed sessions may differ from the wider player population."],
            ["Source checks", "An automated check looks for a release or download at the listed source. The date applies to that check only. It cannot confirm installation or gameplay on your device."],
            ["Launcher settings", "Save folders and compatibility options come from the configuration for that game or edition. They describe what the launcher looks for or applies. A folder listing alone cannot confirm that saves transfer between versions."],
            ["Edition comparisons", "We show differences between active public editions. A platform marked as coming from the game listing is inherited. A missing detail means we lack a specific catalog entry."],
            ["Mod requirements", "Check the named game, edition and version before installing. Hardware figures for a mod are minimum requirements to meet alongside the game’s own requirements."],
          ].map(([term, explanation]) => <div key={term}>
            <dt className="font-semibold">{term}</dt>
            <dd className="mt-1 text-muted-foreground">{explanation}</dd>
          </div>)}
        </dl>
      </section>

      <section className="mt-12">
        <h2 className="text-2xl font-bold">Questions</h2>
        <div className="mt-4 divide-y divide-border rounded-xl border border-border bg-card">
          {FAQ.map((item) => (
            <details key={item.q} className="p-5">
              <summary className="cursor-pointer font-semibold">{item.q}</summary>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {item.a}
              </p>
            </details>
          ))}
        </div>
      </section>

      <div className="mt-12 flex flex-wrap gap-3">
        <Link
          href="/discover"
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90"
        >
          <Check className="size-4" /> See the games that cleared it
        </Link>
        <Link
          href="/weekly"
          className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2.5 text-sm font-bold transition-colors hover:border-primary/40"
        >
          Read the Weekly
        </Link>
      </div>
    </div>
  );
}
