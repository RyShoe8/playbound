import { completionTimes } from "@/lib/completionTimes";
import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { getGame, listGames } from "@/lib/catalog";
import { listEditionsForGames } from "@/lib/editions";
import { baseReleaseSlugs, editionNeedsBase } from "@/lib/editionInstalled";
import { resolveInstallAction } from "@/lib/editionInstall";
import { requestIncludesTesting } from "@/lib/requestIncludesTesting";
import { absoluteMediaUrl } from "@/lib/launcherInstall";
import type { Edition } from "@/lib/editionTypes";
import { supportsController } from "@/lib/controller/support";

/**
 * GET /api/launcher/editions          — every installable edition
 * GET /api/launcher/editions?game=…   — editions for one game
 *
 * The launcher installs Editions, not Games. This is the metadata endpoint it
 * reads: each entry carries the parent game's identity plus the edition's own
 * install recipe, so the desktop app can install "Turtle WoW" rather than
 * "World of Warcraft".
 *
 * Games with no stored editions still appear here, represented by their
 * synthesized Official edition. That is what lets an existing launcher build
 * keep working unchanged while a newer one becomes edition-aware.
 */

/** Editions the desktop launcher can actually act on. */
function isLauncherInstallable(edition: Edition, handsOffToStores: boolean): boolean {
  if (edition.status === "archived" || edition.status === "coming_soon") return false;
  if (
    edition.installMethod === "playbound_installer" ||
    edition.installMethod === "official_download" ||
    edition.installMethod === "external_installer"
  ) {
    return true;
  }
  // Older launchers would install the parent game for these, so a launcher has to ask.
  return (
    handsOffToStores &&
    (edition.installMethod === "steam" ||
      edition.installMethod === "gog" ||
      edition.installMethod === "epic" ||
      edition.installMethod === "browser" ||
      edition.installMethod === "manual")
  );
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const origin = url.origin || "https://playbound.club";
    const gameSlug = url.searchParams.get("game");
    const handsOffToStores = url.searchParams.get("stores") === "1";
    const includeTesting = await requestIncludesTesting(req);

    const games = gameSlug
      ? [await getGame(gameSlug, { includeTesting })].filter((g) => g != null)
      : await listGames({ includeTesting });

    if (gameSlug && games.length === 0) {
      return NextResponse.json({ error: "Game not found" }, { status: 404 });
    }

    // Testers and admins also get hidden editions, so a new edition can be
    // installed and played from the launcher before it is made public.
    const byGame = await listEditionsForGames(games, { includeHidden: includeTesting });
    const entries = [];
    for (const game of games) {
      const editions = byGame.get(game.slug) || [];
      const baseSlugs = baseReleaseSlugs(editions);
      for (const edition of editions) {
        if (edition.visibility !== "public" && !(includeTesting && edition.visibility === "hidden")) continue;
        if (!isLauncherInstallable(edition, handsOffToStores)) continue;

        entries.push({
          // Identity — every launcher analytics event echoes these back.
          gameSlug: game.slug,
          gameTitle: game.title,
          editionId: edition.id,
          editionSlug: edition.slug,
          editionName: edition.name,
          completionTimes: completionTimes(game.slug, edition.virtual ? undefined : edition.slug),
          editionType: edition.type,
          isDefault: edition.isDefault,
          virtual: edition.virtual,
          isStandalone: Boolean(edition.isStandalone),
          requiresBaseGame: editionNeedsBase(edition),
          baseEditionSlugs: baseSlugs,

          shortDescription: edition.shortDescription || game.tagline,
          description: edition.description || "",
          longDescription: edition.longDescription || null,
          faq: Array.isArray(edition.faq) ? edition.faq : [],
          version: edition.version ?? null,
          // Accreditation, shown in the launcher's Edition Facts and Credits card.
          developerName: edition.developerName ?? null,
          developerSlug: edition.developerSlug ?? null,
          license: edition.license ?? null,
          releaseYear: edition.releaseYear ?? null,
          credits: Array.isArray(edition.credits) ? edition.credits : [],
          verificationLevel: edition.verificationLevel,
          verified: edition.verified,
          tags: edition.tags || [],
          features: edition.features || [],
          hasControllerSupport:
            supportsController(edition) ||
            (edition.hasControllerSupport !== false && supportsController(game)),
          genres: game.genres || [],
          /*
           * Edition first, game as fallback — same pattern as sizeMB below.
           * An edition can run somewhere its base game's own platforms list
           * does not: OpenMoHAA is a Linux/macOS-native rebuild of a
           * Windows-only retail game, and reporting the game's platforms
           * here told party cross-platform filtering (partyPlatforms.ts)
           * that Linux players could not play a game one of its own editions
           * runs natively.
           */
          platforms: (Array.isArray(edition.platforms) && edition.platforms.length > 0
            ? edition.platforms
            : game.platforms) || [],

          art: game.art,
          /*
           * Absolute, always. Editions may store a site-relative path like
           * "/games/holocure/editions/playbound.jpg", which the website
           * resolves fine — but the launcher renders from a file:// page, so a
           * leading slash points at the local filesystem and the image is
           * simply broken. The launcher catalog endpoint already absolutises
           * game covers this way; editions were missed.
           */
          coverImage: absoluteMediaUrl(
            edition.branding.heroImage ?? game.coverImage ?? null,
            origin
          ),
          sizeMB: edition.installConfig.playbound_installer?.sizeMB ?? edition.installConfig.official_download?.sizeMB ?? game.sizeMB,

          installMethod: edition.installMethod,
          // The recipe the launcher's existing install engine understands.
          installConfig: edition.installConfig,
          installAction: resolveInstallAction(edition),

          requirements: edition.requirements ?? game.systemRequirements ?? null,
          links: edition.links,
        });
      }
    }

    return NextResponse.json({ count: entries.length, editions: entries });
  } catch (err) {
    // Let Next's own control-flow errors through — see unstable_rethrow.
    unstable_rethrow(err);
    console.error("Launcher editions error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
