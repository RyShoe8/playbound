import { FeatureStory } from "@/components/FeatureStory";
import Link from "next/link";
import type { Metadata } from "next";
import {
  ArrowRight,
  Gamepad2,
  MonitorPlay,
  Network,
  Server,
  Shield,
  Users,
  Wifi,
} from "@/components/icons";
import { pageMetadata } from "@/lib/seo";
import { JsonLd, graph, breadcrumbSchema, ORGANIZATION_ID } from "@/components/JsonLd";
import { absoluteUrl } from "@/lib/site";
import { HOSTABLE_GAMES } from "@/lib/gameHost/catalog";
import { listVirtualLanGames } from "@/lib/multiplayer/adapters";
import { Badge } from "@/components/ui/bits";

export const metadata: Metadata = pageMetadata({
  title: "PlayBound Connect — Play together from home",
  description:
    "PlayBound Connect hosts the room for games that need a server, and puts your party on one shared network for games that only find friends over LAN. No port forwarding either way.",
  path: "/connect",
});

const hostedTitles = Object.values(HOSTABLE_GAMES).map((g) => g.title);
const lanGames = listVirtualLanGames();

export default function ConnectPage() {
  return (
    <div className="w-full space-y-12 px-4 py-12 sm:px-6 lg:px-8">
      <JsonLd
        data={graph(
          {
            "@type": "WebPage",
            name: "PlayBound Connect",
            url: absoluteUrl("/connect"),
            description:
              "Hosted multiplayer for free games. Click Join Game and land in the same server.",
            publisher: { "@id": ORGANIZATION_ID },
          },
          breadcrumbSchema([
            { name: "Home", path: "/" },
            { name: "Connect", path: "/connect" },
          ])
        )}
      />

      <FeatureStory screenshot src="/hosting-party.png" alt="Three players in a PlayBound Xonotic party with readiness indicators"
        label="Friday Night Arena" caption="Pick Xonotic, invite the group and see who’s ready. PlayBound can run the match so everyone gets to play." href="/games/xonotic">
        <Badge tone="brand">
          <Wifi className="size-3" /> PlayBound Connect
        </Badge>
        <h1 className="mt-3 max-w-2xl text-4xl font-extrabold tracking-tight">
          Get everyone into the same game.
        </h1>
        <p className="mt-4 max-w-xl text-lg leading-relaxed text-muted-foreground">
          Remember hauling your computer to a friend’s house just to play one game? Leave it where it is. Start a party and pick your game. Connect shows you how to get everyone into the same match, even when the game expects you in the same room.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/launcher"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground hover:brightness-110"
          >
            <MonitorPlay className="size-4" /> Get the launcher
          </Link>
          <Link
            href="/friends"
            className="inline-flex h-11 items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-bold hover:border-primary/40"
          >
            <Users className="size-4" /> Open Friends
          </Link>
        </div>
      </FeatureStory>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {[
          {
            icon: Server,
            title: "Private matches",
            text: "Want a match just for your group? Pick a game we host and choose a PlayBound server. We’ll get the room ready.",
          },
          {
            icon: Network,
            title: "Play over a home network",
            text: "Connect makes your computers look like they’re in the same house. Open the game’s LAN menu to find your friends.",
          },
          {
            icon: Users,
            title: "Public servers",
            text: "Choose a map and check the player count before you drop into a community match.",
          },
          {
            icon: Gamepad2,
            title: "Remote couch co-op",
            text: "One person runs the game and shares the screen. Everyone else grabs a controller and joins from their own couch.",
          },
          {
            icon: Shield,
            title: "In-game invites",
            text: "Get everyone ready in PlayBound, then use the game’s own lobby or matchmaking to meet up.",
          },
        ].map(({ icon: Icon, title, text }) => (
          <div key={title} className="rounded-xl border border-border bg-card p-5">
            <Icon className="size-5 text-primary" />
            <h2 className="mt-3 text-base font-bold">{title}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{text}</p>
          </div>
        ))}
      </section>

      <section className="rounded-xl border border-border bg-card p-6">
        <h2 className="text-lg font-extrabold">Games we host for parties</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Pick a game below and choose a PlayBound server in your party. Some games take you straight in. Others ask you to pick the room or enter its address. Check the party for the last step.
        </p>
        <ul className="mt-4 flex flex-wrap gap-2">
          {hostedTitles.map((title) => (
            <li
              key={title}
              className="rounded-full border border-border bg-secondary/50 px-3 py-1 text-xs font-semibold"
            >
              {title}
            </li>
          ))}
        </ul>
      </section>

      {lanGames.length > 0 && (
        <section className="rounded-xl border border-border bg-card p-6">
          <h2 className="text-lg font-extrabold">Games that play over a virtual LAN</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            If you’ve ever opened the LAN menu and found an empty list, this is for you. Connect gives your party a private network. One of you starts the game and the others look for it in that same LAN menu.
          </p>
          <div className="mt-4 space-y-4">
            {lanGames.map((game) => (
              <div key={game.gameSlug} className="rounded-lg border border-border bg-secondary/30 p-4">
                <h3 className="text-sm font-bold">{game.title}</h3>
                {game.virtualLan?.inGameSteps?.length ? (
                  <>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Click Join Game in your party, then in the game:
                    </p>
                    <ol className="mt-2 space-y-1 text-sm text-muted-foreground">
                      {game.virtualLan.inGameSteps.map((step, i) => (
                        <li key={step} className="flex gap-2">
                          <span className="font-bold text-primary">{i + 1}.</span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  </>
                ) : null}
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            The launcher connects your computers. Follow your game’s steps above to meet up in the match.
          </p>
        </section>
      )}

      <p className="text-sm">
        <Link href="/multiplayer?tab=servers" className="font-semibold text-primary hover:underline">
          Browse live public servers
        </Link>
        {" · "}
        <Link href="/looking-to-party" className="font-semibold text-primary hover:underline">
          Looking to party
        </Link>
      </p>

      <p className="flex flex-wrap justify-center gap-x-6 gap-y-3">
        <Link href="/pulse" className="inline-flex items-center gap-1 text-sm font-bold text-primary hover:underline">
          How PlayBound Pulse helps during play <ArrowRight className="size-4" />
        </Link>
        <Link href="/launcher" className="inline-flex items-center gap-1 text-sm font-bold text-primary hover:underline">
          How the launcher fits in <ArrowRight className="size-4" />
        </Link>
      </p>
    </div>
  );
}
