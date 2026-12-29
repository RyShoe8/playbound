import { launcherArt } from "@/lib/artwork/card";
import { experienceRollout } from "@/lib/experienceRollout";
import { hardwareFacts } from "@/lib/publicFacts/details";
import { catalogParty, isPublicPartyEdition } from "@/lib/multiplayer/catalogParty";
import { editionServerCapacity } from "@/lib/gameHost/serverCapacity";
import {privateRecipe} from "@/lib/multiPass/recipe";
import { completionTimes } from "@/lib/completionTimes";
import { editionIdentifier } from "@/lib/editionIdentifier";
import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { getGame, listGames } from "@/lib/catalog";
import { editionSupportsPartyPlay } from "@/lib/multiplayer/support";
import { listEditionsForGames } from "@/lib/editions";
import { baseReleaseSlugs, editionNeedsBase, externalPrerequisite } from "@/lib/editionInstalled";
import { resolveInstallAction } from "@/lib/editionInstall";
import { requestIncludesTesting } from "@/lib/requestIncludesTesting";
import { absoluteMediaUrl } from "@/lib/launcherInstall";
import { isLauncherInstallable, launcherInstallMethod } from "@/lib/launcherEditionEligibility";
import { supportsController } from "@/lib/controller/support";
import { launcherEditionControls } from "@/lib/controls/editionGuide";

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
    const includeArt = experienceRollout().wideArt;
    for (const game of games) {
      const editions = byGame.get(game.slug) || [];
      const baseSlugs = baseReleaseSlugs(editions);
      const party = catalogParty(game, editions);
      for (const edition of editions) {
        if (edition.visibility !== "public" && !(includeTesting && edition.visibility === "hidden")) continue;
        if (!isLauncherInstallable(edition, handsOffToStores)) continue;
        const requiredSlug = externalPrerequisite(edition);
        const requiredGame = requiredSlug && (games.find(g => g.slug === requiredSlug) ?? await getGame(requiredSlug, { includeTesting }));

        const installer=edition.installConfig.playbound_installer;
        if(game.multiPassExclusive && (!installer||edition.installMethod!=="playbound_installer"))continue;
        entries.push({
          // Identity — every launcher analytics event echoes these back.
          gameSlug: game.slug,
          multiPassExclusive:!!game.multiPassExclusive,
          gameTitle: game.title,
          editionId: edition.id,
          editionSlug: edition.slug,
          editionName: edition.name,
          shortLabel: editionIdentifier(edition),
          serverCapacity: editionServerCapacity(game.slug, edition.slug),
          completionTimes: completionTimes(game.slug, edition.virtual ? undefined : edition.slug),
          editionType: edition.type,
          multiplayer: editionSupportsPartyPlay(edition),
          editionParty: party.launchable && isPublicPartyEdition(edition) && editionSupportsPartyPlay(edition),
          isDefault: edition.isDefault,
          virtual: edition.virtual,
          isStandalone: Boolean(edition.isStandalone),
          requiresBaseGame: editionNeedsBase(edition),
          ...(requiredSlug && { requiredGameTitle: requiredGame ? requiredGame.title : requiredSlug }),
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
          soundtrack: edition.soundtrack ?? null,
          verificationLevel: edition.verificationLevel,
          verified: edition.verified,
          verificationNote: edition.verificationNote,
          verifiedAt: edition.verifiedAt,
          tags: edition.tags || [],
          features: edition.features || [],
          controls: launcherEditionControls(game.slug, edition, game.platforms),
          hasControllerSupport:
            supportsController(edition) ||
            (!requiredSlug && edition.hasControllerSupport !== false && supportsController(game)),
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
          // Testers may browse private builds. Only suggest public releases.
          pickEligible: (game.status ?? "published") === "published" && isPublicPartyEdition(edition),
          // Unlike coverImage, a pick must never inherit unrelated parent art.
          ...(includeArt && {
            ...(edition.linkedArt && { linkedArt: launcherArt(edition.linkedArt) }),
            pickArt: absoluteMediaUrl(edition.branding.heroImage || edition.branding.screenshots?.[0], origin),
          }),
          coverImage: absoluteMediaUrl(
            edition.branding.heroImage ?? game.coverImage ?? null,
            origin
          ),
          // The edition's own media only; the launcher already holds the game's to fall back on.
          ...(edition.branding.screenshots?.length
            ? { screenshots: edition.branding.screenshots.map((src) => absoluteMediaUrl(src, origin)).filter(Boolean) }
            : {}),
          ...(edition.branding.videos?.length ? { videos: edition.branding.videos.filter(Boolean) } : {}),
          sizeMB: edition.installConfig.playbound_installer?.sizeMB ?? edition.installConfig.official_download?.sizeMB ?? (requiredSlug ? null : game.sizeMB),

          installMethod: launcherInstallMethod(edition, handsOffToStores),
          // The recipe the launcher's existing install engine understands.
          installConfig: game.multiPassExclusive && installer ? {playbound_installer:privateRecipe(installer,origin,game.slug,edition.virtual?"base":edition.slug)} : edition.installConfig,
          installAction: game.multiPassExclusive ? undefined : resolveInstallAction(edition),

          requirements: edition.requirements ?? (requiredSlug ? null : game.systemRequirements ?? null),
          hardwareFacts: hardwareFacts({game, edition}),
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
