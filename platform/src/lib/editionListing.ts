import { editionIdentifier } from "@/lib/editionIdentifier";
import { supportsController } from "@/lib/controller/support";
import { experienceRollout } from "./experienceRollout";
import type { Game } from "@/lib/data/types";
import { editionSupportsPartyPlay } from "./multiplayer/support";
import { editionNeedsBase, externalPrerequisite, isBaseRelease } from "./editionInstalled";
import type { Edition } from "@/lib/editionTypes";
import { toDiscoverListingGame, type DiscoverListingGame } from "./discoverListing";
import { isBaseGameEditionRow } from "./editionRedirects";

/**
 * The Editions directory lists alternate builds. An official row is the game
 * itself (its Steam or store release), which already has its own game card.
 */
export function toEditionListing(game: Game, editions: Edition[]): DiscoverListingGame[] {
  return editions.filter(e => !e.virtual && !isBaseGameEditionRow(e) && e.visibility === "public" && e.status === "active").map(e => ({
    ...toDiscoverListingGame(game),
    slug: game.slug + "/editions/" + e.slug,
    parentGameSlug: game.slug,
    parentGameTitle: game.title,
    editionSlug: e.slug,
    editionParty: editionSupportsPartyPlay(e),
    standaloneParty: !!e.isStandalone && !isBaseRelease(e) && !editionNeedsBase(e) && !["steam","gog","epic"].includes(e.installMethod),
    title: e.name,
    shortLabel: editionIdentifier(e),
    releaseYear: e.releaseYear,
    tagline: e.shortDescription,
    linkedArt: e.linkedArt,
    coverImage: e.branding.heroImage || game.coverImage,
    ...(experienceRollout().wideArt && {pickArt: e.branding.heroImage || e.branding.screenshots?.[0]}),
    platforms: e.platforms?.length ? e.platforms : game.platforms,
    features: e.features?.length ? e.features : game.features,
    tags: e.tags?.length ? e.tags : game.tags,
    hasControllerSupport: supportsController(e) ||
      (!externalPrerequisite(e) && e.hasControllerSupport !== false && supportsController(game)),
    browserPlayable: e.installMethod === "browser",
    sizeMB: e.installConfig.playbound_installer?.sizeMB ?? e.installConfig.official_download?.sizeMB ?? (externalPrerequisite(e) ? 0 : game.sizeMB),
  }));
}
