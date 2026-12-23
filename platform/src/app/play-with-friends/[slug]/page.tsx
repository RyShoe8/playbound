import { adapterTypeLabel } from "@/lib/publicFacts/details";
import { originalMultiplayer } from "@/lib/launcherEnhancements";
import Link from "next/link";
import { getGame, listGames } from "@/lib/catalog";
import { notFound } from "next/navigation";
import { Users, Gamepad2, Wifi } from "@/components/icons";
import {
  getMultiplayerAdapter,
  getOfficialPartySteps,
  isPlayBoundManagedMultiplayer,
  MULTIPLAYER_ADAPTERS,
} from "@/lib/multiplayer/adapters";
import {
  hostModeOptions,
  defaultHostMode,
  publicLobbyPortFor,
} from "@/lib/multiplayer/hostModes";
import { pageMetadata } from "@/lib/seo";
import { PlayCta } from "@/components/GameCard";
import { Badge } from "@/components/ui/bits";
import {
  JsonLd,
  graph,
  faqSchema,
  breadcrumbSchema,
  howToSchema,
  ORGANIZATION_ID,
  gameId,
} from "@/components/JsonLd";
import { absoluteUrl } from "@/lib/site";

/*
 * ISR, matched to the live-activity window — see developers/page.tsx.
 *
 * generateStaticParams is what makes `revalidate` count on a dynamic segment;
 * without it Next renders per request and serves `private, no-store`, which is
 * what these 59 pages were doing despite reaching no request-time API.
 *
 * Empty rather than the adapter keys. Listing them looked right — they are a
 * static module and the page 404s outside them — but MULTIPLAYER_ADAPTERS has
 * entries whose game is not published, and those call notFound() during the
 * build rather than at request time. dynamicParams defaults to true, so every
 * slug still renders on first request and is cached after.
 */

export async function generateStaticParams() {
  /*
   * Adapters that actually have a published game, which is the same gate the
   * sitemap uses. The adapter map alone is wider than the catalog, and those
   * extra slugs call notFound() — during a build that is an error rather than
   * a 404, which is exactly how the previous attempt at this failed.
   */
  const games = await listGames();
  return games
    .filter((g) => g.slug in MULTIPLAYER_ADAPTERS)
    .map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const game = await getGame(slug);
  if (!game || !(slug in MULTIPLAYER_ADAPTERS)) return { title: "Not Found" };

  const description = `Playing ${game.title} with friends? Find out who starts the game, which menu to open and how to get everyone into the same match.`;

  return pageMetadata({
    title: `How to Play ${game.title} With Friends`,
    description,
    path: `/play-with-friends/${game.slug}`,
    imageAlt: game.coverImage ? `${game.title} cover art` : undefined,
    images: game.coverImage ? [game.coverImage] : undefined,
  });
}

export default async function PlayWithFriendsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const game = await getGame(slug);

  /*
   * A page only exists where PlayBound has something real to say. Games
   * absent from MULTIPLAYER_ADAPTERS fall through getMultiplayerAdapter()'s
   * generic "official" default — that default describes ignorance, not a
   * curated fact, so it must not produce a page.
   */
  if (!game || !(slug in MULTIPLAYER_ADAPTERS)) notFound();

  const original = originalMultiplayer(slug);
  const adapter = getMultiplayerAdapter(slug);
  const managed = isPlayBoundManagedMultiplayer(slug);
  const modes = hostModeOptions(slug);
  const preferred = defaultHostMode(slug);
  const lobbyPort = publicLobbyPortFor(slug);
  const crossPlay = game.features.some((f) => /cross-?play/i.test(f));
  const multiPlatform = game.platforms.length > 1;

  const leadAnswer = managed
    ? `Start a party, pick ${game.title} and invite your friends. ${modes.length ? "Choose " + modes.map(m=>m.label).join(" or ") + " in the party. " : ""}${adapterTypeLabel(adapter.adapterType)}`
    : adapterTypeLabel("official");

  const faq: { q: string; a: string }[] = [
    {
      q: `How do I play ${game.title} with friends?`,
      a: leadAnswer,
    },
  ];

  if (game.maxPlayers) {
    faq.push({
      q: `How many players can play ${game.title} together?`,
      a: `${game.title} supports up to ${game.maxPlayers} players in one session.`,
    });
  }

  if (managed) {
    faq.push({
      q: `Do I need to forward a port to host ${game.title}?`,
      a:
        modes.some((m) => m.mode === "self")
          ? "For a private game, leave your router alone. PlayBound Connect lets your party reach your computer. You may need to open a port if you want people outside the party to join."
          : "You don’t need to change your router settings to join a server.",
    });
  }

  if (multiPlatform) {
    faq.push({
      q: `Can players on different platforms play ${game.title} together?`,
      a: crossPlay
        ? `Yes. ${game.title} supports cross-play across ${game.platforms.join(", ")}.`
        : `${game.title} is available on ${game.platforms.join(", ")}, though cross-play support isn't confirmed — check the game's own platform requirements before your party mixes systems.`,
    });
  }

  faq.push({
    q: `Does PlayBound run ${game.title}'s multiplayer servers?`,
    a: modes.some(m=>m.mode==="dedicated")
      ? "Yes, if you choose PlayBound server. If you choose a public server, the person who set it up runs the match."
      : "Use the join steps below. Starting a party brings the group together, but it doesn’t create a dedicated server.",
  });

  const steps = managed ? adapter.selfHost?.inGameSteps ?? adapter.client?.inGameSteps ?? [] : getOfficialPartySteps(slug, null);
  const howToSteps = [
    { text: "Start a party in PlayBound and share the invite link with your friends." },
    { text: `Choose ${game.title} and check that everyone has the same edition.` },
    ...(managed && modes.length ? [{text: "Pick " + modes.map(mode=>mode.label).join(" or ") + " in the party."}] : []),
    { text: "When everyone’s ready, launch the game from the party." },
    ...(steps.length ? steps.map(text=>({text})) :
      [{text: managed ? adapterTypeLabel(adapter.adapterType) : "Have one player invite the others in the game, or agree on a server name and join it together."}]),
  ];

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <JsonLd
        data={graph(
          {
            "@type": "Article",
            headline: `How to Play ${game.title} With Friends`,
            description: leadAnswer,
            url: absoluteUrl(`/play-with-friends/${game.slug}`),
            about: { "@id": gameId(game.slug) },
            author: { "@id": ORGANIZATION_ID },
            publisher: { "@id": ORGANIZATION_ID },
            isAccessibleForFree: true,
          },
          faqSchema(faq),
          howToSchema(game, howToSteps, {
            path: `/play-with-friends/${game.slug}`,
            name: `How to play ${game.title} with friends`,
            description: leadAnswer,
          }),
          breadcrumbSchema([
            { name: "Home", path: "/" },
            { name: game.title, path: `/games/${game.slug}` },
            { name: "Play With Friends", path: `/play-with-friends/${game.slug}` },
          ])
        )}
      />

      <div className="flex items-center gap-2 text-sm font-semibold text-primary">
        <Users className="size-4" /> Play together
      </div>
      <h1 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">
        How to Play {game.title} With Friends
      </h1>

      {/* Verdict first — this is what gets quoted. */}
      <div className="mt-6 rounded-xl border-l-4 border-primary bg-card p-6">
        <h2 className="text-xs font-semibold tracking-wide text-primary uppercase">
          Short answer
        </h2>
        <p className="mt-2 text-lg leading-relaxed font-medium">{leadAnswer}</p>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <PlayCta game={game} />
        <Link
          href={`/games/${game.slug}`}
          className="inline-flex items-center rounded-lg border border-border px-4 py-2 text-sm font-bold transition-colors hover:border-primary/40"
        >
          Full game details
        </Link>
      </div>

      {managed && modes.length > 0 && (
        <section className="mt-12">
          <h2 className="text-2xl font-bold">Ways to play together</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {modes.map((mode) => (
              <div
                key={mode.mode}
                className={`rounded-xl border p-5 ${
                  mode.mode === preferred ? "border-primary bg-card" : "border-border bg-card"
                }`}
              >
                <div className="flex items-center gap-2">
                  {mode.mode === "self" ? (
                    <Gamepad2 className="size-4 text-primary" />
                  ) : (
                    <Wifi className="size-4 text-primary" />
                  )}
                  <h3 className="font-bold">{mode.label}</h3>
                  {mode.mode === preferred && (
                    <Badge tone="outline" className="ml-auto">
                      Default
                    </Badge>
                  )}
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{mode.hint}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mt-12">
        <h2 className="text-2xl font-bold">At a glance</h2>
        <div className="mt-4 overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-sm">
            <tbody className="divide-y divide-border">
              {original && <tr>
                <th scope="row" className="px-4 py-3 font-semibold">Original multiplayer</th>
                <td className="px-4 py-3 text-muted-foreground">{{ local: "Local play on one device", lan: "Local network (LAN)", online: "Online play" }[original]}</td>
              </tr>}
              <tr>
                <th scope="row" className="px-4 py-3 font-semibold whitespace-nowrap">
                  Max players
                </th>
                <td className="px-4 py-3 text-muted-foreground">
                  {game.maxPlayers ? `${game.maxPlayers}` : "Not yet verified"}
                </td>
              </tr>
              <tr>
                <th scope="row" className="px-4 py-3 font-semibold whitespace-nowrap">
                  Platforms
                </th>
                <td className="px-4 py-3 text-muted-foreground">{game.platforms.join(", ")}</td>
              </tr>
              <tr>
                <th scope="row" className="px-4 py-3 font-semibold whitespace-nowrap">
                  How PlayBound connects you
                </th>
                <td className="px-4 py-3 text-muted-foreground">
                  {adapterTypeLabel(adapter.adapterType)}
                </td>
              </tr>
              {managed && lobbyPort && (
                <tr>
                  <th scope="row" className="px-4 py-3 font-semibold whitespace-nowrap">
                    Public lobby port
                  </th>
                  <td className="px-4 py-3 text-muted-foreground">
                    {lobbyPort.port}/{lobbyPort.protocol} — only needed to open a self-hosted room
                    to players outside your party
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-12">
        <h2 className="text-2xl font-bold">Step by step</h2>
        <ol className="mt-4 space-y-3">
          {howToSteps.map((step, i) => (
            <li id={`step-${i + 1}`} key={i} className="flex gap-3 rounded-xl border border-border bg-card p-4">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                {i + 1}
              </span>
              <span className="text-sm leading-relaxed">{step.text}</span>
            </li>
          ))}
        </ol>
      </section>

      {!managed && (
        <section className="mt-12 rounded-xl border border-border bg-card p-5">
          <h2 className="text-lg font-bold">Can’t see your friends in the game?</h2>
          <p className="mt-2 leading-relaxed text-muted-foreground">
            Being in the same PlayBound party doesn’t put you in the same match. Check that everyone picked the same edition and region, then have one person share the room name or send an invite in the game.
          </p>
          <p className="mt-3 text-sm">
            <a
              href={game.website}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-primary hover:underline"
            >
              {game.title}&apos;s official site →
            </a>
          </p>
        </section>
      )}

      {managed && (
        <section className="mt-12 rounded-xl border border-border bg-card p-5">
          <h2 className="text-lg font-bold">Who should host?</h2>
          <p className="mt-2 leading-relaxed text-muted-foreground">
            If you pick My computer, choose a friend who plans to stay until the end. When the host quits, the match ends too. If you join a public server, you can come and go.
          </p>
          <p className="mt-3 text-sm">
            <Link href="/connect" className="font-semibold text-primary hover:underline">
              How PlayBound Connect works →
            </Link>
          </p>
        </section>
      )}

      <section className="mt-12">
        <h2 className="text-2xl font-bold">Questions</h2>
        <div className="mt-3 divide-y divide-border rounded-xl border border-border bg-card">
          {faq.map((item) => (
            <div key={item.q} className="p-4">
              <h3 className="font-semibold">{item.q}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
