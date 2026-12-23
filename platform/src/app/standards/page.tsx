import { countGames } from "@/lib/catalogCounts";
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
  { q: "How much can a game cost?", a: "We don’t have a price limit. If a $5 game gets your group together every Friday, that’s a steal. If a free game makes you pay to compete, we’ll pass." },
  { q: "Do you play the games yourselves?", a: "Yes. We install them, play them and try the parts we’re excited to tell you about. If the best way to play needs a mod or a different edition, we’ll tell you which one." },
  { q: "What if I just want to play on my own?", a: "So do we sometimes. A great single-player story earns a spot just as easily as a game we keep coming back to with friends." },
  { q: "What’s That One Thing?", a: "It’s the first thing we’d tell you about the game over dinner. Maybe it’s a boss fight you barely survived. Maybe it’s the song you’re still humming the next morning. Look for it on the game page." },
  { q: "Does the game have to be open source?", a: "No. We like seeing what players can do when they’re free to change a game. We also love plenty of games you buy and play just as they came." },
];

export default async function StandardsPage() {
  const games = await listGames();
  // Publication is the editorial decision. Older records can lack a scorecard.
  const published = countGames(games);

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
        <h2 className="text-2xl font-bold">How we check game details</h2>
        <dl className="mt-4 space-y-4 text-sm leading-relaxed">
          {[
            ["Will it work on my computer?", "We tell you what we tried, which version we played and what we learned from the developer or other players. If your computer or game version is different, your results may be too."],
            ["How recent is that answer?", "Look for the date beside the answer. We take answers down after 90 days unless we check them again."],
            ["What does a download check tell me?", "We check whether we can still find the file or the latest release. That date tells you when we checked the link. You’ll find setup help under Installation."],
            ["Which edition should I get?", "Compare editions to see what changes. If we only know which systems the original game runs on, we say so. A missing detail means we’re still looking for the answer."],
            ["Can I keep my saves?", "We use the same folder locations as the PlayBound launcher. Before you switch editions, make a copy of your saves in case the new version can’t open them."],
            ["What do I need for a mod?", "Check the game, edition and version the mod needs. Your computer also has to meet the requirements for the original game."],
            ["Where do the numbers come from?", "Players choose whether to share their results. Over 30 days we count the first install attempt and the first completed play session for each copy of the launcher. We leave out retries, keep uncertain results separate and hide groups smaller than 50. The numbers can give you an idea of what to expect on your computer."],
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
