import { parseGogSlug, parseSteamAppId } from "./access/storeUrls";
import type { Game } from "./data/types";
import type { EditionPayload } from "./editionPayload";
import { currentEditionSlug, isBaseGameEditionRow, retiredEditionRedirect } from "./editionRedirects";
import type { Edition } from "./editionTypes";
import { parseEpicProductSlug } from "./epicStore";

type Choice = Pick<EditionPayload | Edition, "gameSlug" | "slug" | "type" | "status" | "visibility" |
  "installMethod" | "installConfig" | "links" | "serverName">;

// Store URLs can vary by locale, title and tracking parameters. For browser
// games the query and hash can actually select a different game or build.
function destination(raw?: string | null) {
  if (!raw) return null;
  const steam = parseSteamAppId(raw) ?? /^steam:\/\/(?:install|run|rungameid)\/(\d+)\/?$/i.exec(raw)?.[1];
  if (steam) return "steam:" + steam;
  const gog = parseGogSlug(raw);
  if (gog) return "gog:" + gog.toLowerCase();
  const epic = parseEpicProductSlug(raw);
  if (epic) return "epic:" + epic.toLowerCase();
  try {
    const url = new URL(raw);
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|gclid$|fbclid$)/i.test(key)) url.searchParams.delete(key);
    }
    url.pathname = url.pathname.replace(/\/$/, "");
    return url.href;
  } catch {
    return null;
  }
}

// Compare the selected method, never leftover fields from another method
// or a project homepage shared by distinct installers.
function launchTarget(e: Choice) {
  const config = e.installConfig;
  if (e.type === "private" && e.serverName?.trim()) return null;
  switch (e.installMethod) {
    case "browser": return destination(config.browser?.playUrl || e.links.website);
    case "steam": return config.steam?.appId ? "steam:" + config.steam.appId : null;
    case "gog": return destination(config.gog?.productUrl);
    case "itch": return destination(config.itch?.pageUrl);
    case "epic": return config.epic?.productSlug ? "epic:" + config.epic.productSlug.toLowerCase() : destination(config.epic?.launchUrl);
    case "official_download": return destination(config.official_download?.url || e.links.website);
    case "external_installer": return destination(config.external_installer?.url);
    case "playbound_installer": {
      const recipe = config.playbound_installer;
      if (!recipe || recipe.requiresBaseDir || recipe.overlayUrl || recipe.extraOverlays?.length ||
          recipe.bundledModSlugs?.length || recipe.launchArgs?.length || recipe.connectArgs?.length ||
          recipe.fixes || ("addons" in recipe && recipe.addons?.length)) return null;
      return destination(recipe.url);
    }
    default: return null;
  }
}

/** Keep legacy records editable, including when archiving a duplicate. */
export function changesEditionChoice(previous: Choice, next: Choice): boolean {
  return previous.gameSlug !== next.gameSlug || previous.slug !== next.slug || previous.type !== next.type ||
    (previous.visibility !== "public" && next.visibility === "public") ||
    (previous.status !== "active" && next.status === "active") ||
    launchTarget(previous) !== launchTarget(next);
}

type Parent = Pick<Game, "slug" | "website" | "gogStoreUrl" | "epicStoreUrl" | "launcherInstall" |
  "access" | "steamAppId" | "externalIds">;

export function editionConflict(game: Parent, edition: Choice): string | null {
  const { slug } = edition;
  if (isBaseGameEditionRow(edition) || ["base", "default", game.slug].includes(slug)) {
    return "The base game is listed automatically. Add an edition only for a genuinely different build.";
  }
  if (retiredEditionRedirect(game.slug, slug) || currentEditionSlug(game.slug, slug) !== slug) {
    return "This edition address already redirects to another listing. Keep the existing destination.";
  }
  const target = launchTarget(edition);
  if (!target) return null;
  const recipe = game.launcherInstall;
  const destinations = [game.website, game.gogStoreUrl, game.epicStoreUrl, recipe?.url,
    ...(game.access?.offers ?? []).map(offer => offer.url)];
  const steamIds = [game.steamAppId, game.externalIds?.steam, recipe?.steamAppId];
  if (destinations.some(url => destination(url) === target) || steamIds.some(id => id && "steam:" + id === target)) {
    return "This edition opens the same game or store listing as the base game. Keep that link on the base game.";
  }
  return null;
}
