import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { toDiscoverListingGame, type DiscoverListingGame } from "./discoverListing";

export function toEditionListing(game: Game, editions: Edition[]): DiscoverListingGame[] {
  return editions.filter(e => !e.virtual && e.visibility === "public" && e.status === "active").map(e => ({
    ...toDiscoverListingGame(game),
    slug: game.slug + "/editions/" + e.slug,
    parentGameSlug: game.slug,
    editionSlug: e.slug,
    title: e.name,
    coverImage: e.branding.heroImage || game.coverImage,
    platforms: e.platforms?.length ? e.platforms : game.platforms,
    features: e.features?.length ? e.features : game.features,
    tags: e.tags?.length ? e.tags : game.tags,
    hardwareRequirements: e.hardwareRequirements || game.hardwareRequirements,
    hasControllerSupport: e.hasControllerSupport ?? game.hasControllerSupport,
    browserPlayable: e.installMethod === "browser",
    sizeMB: e.installConfig.official_download?.sizeMB || game.sizeMB,
  }));
}
