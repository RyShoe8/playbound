import type { Game } from "@/lib/data/types";
import { toHomeCardGame } from "@/lib/discoverListing";
import { supportsLauncherParty } from "@/lib/multiplayer/support";
import { supportsController } from "@/lib/controller/support";
import { getCatalogLiveStats, playingNowBySlug } from "@/lib/liveActivity";
import { isPlayableVideoUrl } from "@/lib/mediaEmbed";
import { COUCH_GAMES } from "./couch/couchGames";
import { LOOT_GAMES } from "./diablo/lootGames";
import { TRAILERS } from "./trailers";

const curatedMedia = new Map(
  [
    ...Object.values(COUCH_GAMES),
    ...Object.values(LOOT_GAMES),
    { slug: "mindustry", images: ["mind-hero", "mind-war", "mind-lava"], video: TRAILERS.mindustry },
    { slug: "factorio", images: ["fac-hero", "fac-night", "fac-start"], video: TRAILERS.factorio },
    { slug: "openttd", images: ["ttd-2", "ttd-3"] },
  ].flatMap((entry) =>
    "slug" in entry
      ? [
          [
            entry.slug,
            {
              images: entry.images.map((name) => `/guides/img/${name}.webp`),
              trailer:
                "youtube" in entry && entry.youtube
                  ? `https://www.youtube.com/watch?v=${entry.youtube}`
                  : "video" in entry
                    ? entry.video?.src
                    : undefined,
            },
          ] as const,
        ]
      : [],
  ),
);

// Send only the fields used in guides. In particular, keep installer recipes,
// the full game descriptions and the rest of the live snapshot on the server.
export async function guideEntries(games: Game[]) {
  const live = await getCatalogLiveStats().catch(() => null);
  const counts = live ? playingNowBySlug(live) : {};
  return games.map((game) => {
    const install = game.launcherInstall;
    const curated = curatedMedia.get(game.slug);
    const videos = game.videos?.filter(isPlayableVideoUrl) ?? [];
    if (!videos.length && curated?.trailer) videos.push(curated.trailer);
    return {
      ...toHomeCardGame(game),
      launcherInstall: install && {
        kind: install.kind,
        enabled: install.enabled,
        url: install.kind === "external" ? install.url : undefined,
      },
      partyLaunchable: supportsLauncherParty(game),
      controller: supportsController(game),
      maxPlayers: game.maxPlayers,
      players: counts[game.slug] || 0,
      license: game.license,
      hook: game.thatOneThing || game.verdictHighlight || game.tagline,
      verdict: game.qualityBar?.verdict,
      bestFor: game.bestFor?.[0],
      notFor: game.notFor?.[0],
      min: game.systemRequirements?.min,
      screenshots: [...new Set([...(curated?.images ?? []), ...(game.screenshots ?? [])].filter(Boolean))].slice(
        0,
        3,
      ),
      videos: videos.slice(0, 1),
    };
  });
}

export type GuideGame = Awaited<ReturnType<typeof guideEntries>>[number];
export type GuideCover = Pick<Game, "slug" | "title" | "art" | "coverImage">;

export function guideCovers(games: Game[], slugs: string[]): Record<string, GuideCover> {
  const wanted = new Set(slugs);
  return Object.fromEntries(
    games
      .filter((g) => wanted.has(g.slug))
      .map(({ slug, title, art, coverImage, screenshots }) => [
        slug,
        { slug, title, art, coverImage: curatedMedia.get(slug)?.images[0] || coverImage || screenshots?.[0] },
      ]),
  );
}
