import { supportsController } from "@/lib/controller/support";
import type { Game } from "@/lib/data/types";

/** Fields consumed by the Discover filters and game cards. */
export type DiscoverListingGame = Pick<Game,
  | "slug" | "title" | "genres" | "tags" | "features" | "sizeMB"
  | "launchMethods" | "art" | "linkedArt" | "coverImage" | "browserPlayable"
  | "steamDeck" | "platforms" | "access"
  | "status" | "website" | "multiPassExclusive"
  | "hasControllerSupport" | "partyLaunchable" | "maxPlayers"
> & { shortLabel?: string; tagline?: string; releaseYear?: number; pickArt?: string; parentGameSlug?: string; parentGameTitle?: string; editionSlug?: string; editionParty?: boolean; standaloneParty?: boolean; multiplayer?: boolean; isMultiplayer?: boolean };

export function toDiscoverListingGame(game: Game): DiscoverListingGame {
  const multiplayer = game as Game & { multiplayer?: boolean; isMultiplayer?: boolean };
  return {
    slug: game.slug,
    partyLaunchable: game.partyLaunchable,
    title: game.title,
    tagline: game.tagline,
    releaseYear: game.releaseYear,
    genres: game.genres,
    tags: game.tags,
    features: game.features,
    sizeMB: game.sizeMB,
    launchMethods: game.launchMethods,
    art: game.art,
    ...(game.linkedArt && { linkedArt: game.linkedArt }),
    coverImage: game.coverImage,
    browserPlayable: game.browserPlayable,
    steamDeck: game.steamDeck,
    platforms: game.platforms,
    access: game.access,
    ...(game.multiPassExclusive?{multiPassExclusive:true}:{}),
    status: game.status,
    website: game.website,
    maxPlayers: game.maxPlayers,
    hasControllerSupport: supportsController(game),
    multiplayer: multiplayer.multiplayer,
    isMultiplayer: multiplayer.isMultiplayer,
  };
}

/** Larger home cards add a short pitch and store links to the browse row. */
export type HomeCardGame = DiscoverListingGame &
  Pick<Game, "tagline" | "releaseYear" | "androidStoreUrl" | "iosStoreUrl"> & {
    launcherInstall?: { kind?: string; url?: string };
  };

export function toHomeCardGame(game: Game): HomeCardGame {
  const install = game.launcherInstall as { kind?: string; url?: string } | undefined;
  return {
    ...toDiscoverListingGame(game),
    tagline: game.tagline,
    releaseYear: game.releaseYear,
    androidStoreUrl: game.androidStoreUrl,
    iosStoreUrl: game.iosStoreUrl,
    ...(install?.kind === "external" ? { launcherInstall: { kind: install.kind, url: install.url } } : {}),
  };
}
