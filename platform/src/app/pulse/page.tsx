import type { Metadata } from "next";
import Link from "next/link";
import { Activity, ArrowRight, Download, Library, MonitorPlay, Server } from "@/components/icons";
import { JsonLd, graph, breadcrumbSchema, ORGANIZATION_ID } from "@/components/JsonLd";
import { Badge } from "@/components/ui/bits";
import { pageMetadata } from "@/lib/seo";
import { absoluteUrl } from "@/lib/site";
import { ServerExample } from "./ServerExample";
import { pulseGames } from "@/lib/servers/pulseCoverage";

const description =
  "PlayBound Pulse is a free launcher feature that helps pick a server in supported games and slows competing PlayBound downloads while you play.";

export const metadata: Metadata = pageMetadata({
  title: "PlayBound Pulse — Free gameplay enhancements",
  description,
  path: "/pulse",
});

const steps = [
  {
    icon: Server,
    title: "When you join",
    text: "Your launcher can compare response times for compatible servers with players and room to join. If the results are unclear, PlayBound sticks with its usual choice.",
  },
  {
    icon: Download,
    title: "While you play",
    text: "Pulse can slow competing PlayBound downloads and put optional launcher tasks on hold. That can help even when a game handles its own matchmaking.",
  },
  {
    icon: Library,
    title: "Back in your library",
    text: "When your last game closes, Pulse lifts its temporary limits. Your own speed cap still applies, and anything you paused stays paused.",
  },
];

export default function PulsePage() {
  const games = pulseGames();
  return (
    <div className="w-full space-y-10 px-4 py-6 sm:px-6 lg:px-8">
      <JsonLd data={graph(
        {
          "@type": "WebPage",
          name: "PlayBound Pulse",
          url: absoluteUrl("/pulse"),
          description,
          publisher: { "@id": ORGANIZATION_ID },
        },
        breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Launcher", path: "/launcher" },
          { name: "PlayBound Pulse", path: "/pulse" },
        ])
      )} />

      <header className="grid items-center gap-7 rounded-3xl border border-border bg-gradient-to-br from-primary/20 via-card to-card p-4 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)] xl:gap-12 xl:p-10">
        <div className="min-w-0">
          <Badge tone="brand" className="gap-1.5 px-3 py-1 text-xs">
            <Activity className="size-4" /> Free with the launcher
          </Badge>
          <h1 className="mt-4 text-4xl font-extrabold tracking-tight sm:text-5xl">
            PlayBound <span className="text-primary">Pulse</span>
          </h1>
          <p className="mt-3 text-balance text-2xl font-bold tracking-tight">
            Your next download can wait. Your match can’t.
          </p>
          <p className="mt-4 max-w-xl leading-relaxed text-foreground/80 sm:text-lg">
            Press Play Online or Start Game as usual. In supported games, Pulse helps pick a server
            for you or your party. Once you’re in, the launcher cuts back on its own background work.
          </p>
          <Link href="/launcher" className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-bold text-primary-foreground hover:brightness-110">
            <MonitorPlay className="size-5" /> Get the desktop launcher
          </Link>
        </div>
        <ServerExample />
      </header>

      <section aria-labelledby="pulse-steps">
        <h2 id="pulse-steps" className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          What happens in the background?
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Check the game’s page for PlayBound Pulse to see what’s available for your edition and platform.
        </p>
        <ol className="mt-5 grid gap-4 md:grid-cols-3">
          {steps.map(({ icon: Icon, title, text }) => (
            <li key={title} className="rounded-xl border border-border bg-card p-5 sm:p-6">
              <Icon className="size-9" />
              <h3 className="mt-4 text-lg font-bold">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="pulse-games" className="grid gap-6 rounded-2xl border border-border bg-card p-5 sm:p-8 lg:grid-cols-2 lg:gap-10">
        <div>
          <h2 id="pulse-games" className="text-xl font-bold">Where can Pulse pick a server?</h2>
          <p className="mt-2 leading-relaxed text-muted-foreground">
            Want to hop into Team Fortress 2, play a round of OpenRA or race in SuperTuxKart?
            Choose Play Online. Pulse looks for a room with players, space for your group
            and a version your game can join. Some games need a specific edition.
          </p>
        </div>
        <div>
          <h2 className="text-xl font-bold">Playing couch co-op from different homes?</h2>
          <p className="mt-2 leading-relaxed text-muted-foreground">
            If your connection struggles with the video, Pulse can ease back on picture quality
            to help keep the action moving. It brings the quality back up as the connection
            recovers. Your voice and controller settings stay the way you like them.
          </p>
        </div>
        <details className="rounded-xl border border-border bg-background/60 lg:col-span-2">
            <summary className="cursor-pointer rounded-xl px-4 py-3 font-semibold text-primary hover:bg-primary/10">
              See all {games.length} supported games
            </summary>
            <p className="px-4 pb-3 text-sm text-muted-foreground">Room availability changes as people join and leave. Some games only have a match when a public PlayBound server is running.</p>
            <ul className="grid gap-x-6 px-4 pb-3 text-sm sm:grid-cols-2 xl:grid-cols-3">
              {games.map(({ slug, title, directory, hosted }) => (
                <li key={slug} className="border-t border-border py-2.5">
                  <strong>{title}</strong>
                  {!directory.length && <span className="block text-xs text-muted-foreground">Public PlayBound rooms only</span>}
                  {slug === "morrowind" && <span className="block text-xs text-muted-foreground">Requires TES3MP</span>}
                  {slug === "rollercoaster-tycoon" && <span className="block text-xs text-muted-foreground">Requires OpenRCT2</span>}
                  {slug === "alien-swarm" && <span className="block text-xs text-muted-foreground">Requires Reactive Drop</span>}
                  {slug === "earth-2140-trilogy" && <span className="block text-xs text-muted-foreground">Requires OpenE2140</span>}
                  {slug === "freedoom" && <span className="block text-xs text-muted-foreground">Requires Zandronum</span>}
                  {!!directory.length && !!hosted.length && <span className="block text-xs text-muted-foreground">Some editions use public PlayBound rooms only</span>}
                </li>
              ))}
            </ul>
        </details>
      </section>

      <section className="grid gap-6 border-t border-border pt-8 pb-4 sm:grid-cols-2 sm:gap-10">
        <div>
          <h2 className="text-lg font-bold">Already picked a place to play?</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Your invite, selected server, saved world or campaign takes priority. Pulse leaves
            your game’s connection alone and won’t switch servers mid-match.
          </p>
          <Link href="/connect" className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-primary hover:underline">
            Play together with Connect <ArrowRight className="size-4" />
          </Link>
        </div>
        <div>
          <h2 className="text-lg font-bold">Will my ping change?</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            It depends on your connection, the available servers and what’s downloading.
            If you’re already on a good server with a quiet connection, you may see no difference.
            You can turn Pulse off in launcher settings.
          </p>
          <Link href="/discover" className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-primary hover:underline">
            Explore games <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>
    </div>
  );
}
