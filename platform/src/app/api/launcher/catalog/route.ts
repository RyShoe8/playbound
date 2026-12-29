import { launcherArt } from "@/lib/artwork/card";
import { experienceRollout } from "@/lib/experienceRollout";
import { launcherBrowserFields } from "@/lib/servers/browserGames";
import {privateRecipe} from "@/lib/multiPass/recipe";
import {isAlternateEdition} from "@/lib/editionTypes";
import { NextResponse } from "next/server";
import { pulseEditionsFor, pulseEdition } from "@/lib/servers/pulseCoverage";
import { installerRecipeForClient } from "@/lib/launcherRecipeCompatibility";
import { unstable_rethrow } from "next/navigation";
import { listGames } from "@/lib/catalog";
import { catalogParty, catalogRecipe, isPublicPartyEdition } from "@/lib/multiplayer/catalogParty";
import {
  isPcInstallCandidate,
  toLauncherCatalogEntry,
  sizeLabelFromMB,
  absoluteMediaUrl,
} from "@/lib/launcherInstall";
import { editionDetection } from "@/lib/editionInstalled";
import { requestIncludesTesting } from "@/lib/requestIncludesTesting";
import { gameAccessTiers, tierFor } from "@/lib/access/tiers";
import { accessFieldsForLauncher } from "@/lib/launcherCommerce";
import type { GameAccess } from "@/lib/access/types";
import { formatEditionChipNames } from "@/lib/data/editions";
import { partyEditionsForGames } from "@/lib/multiplayer/partyEditions.server";
import { TAGS, FEATURES } from "@/lib/gamePayload";
import { supportsController } from "@/lib/controller/support";
import { getMultiplayerAdapter } from "@/lib/multiplayer/adapters";
import { canUseCouch } from "@/lib/multiplayer/hostModes";

export async function GET(req: Request) {
  try {
    const includeTesting = await requestIncludesTesting(req);
    const origin = new URL(req.url).origin || "https://playbound.club";
    const [games, tiers] = await Promise.all([
      listGames({ includeTesting }),
      gameAccessTiers(),
    ]);
    const editionsBySlug = await partyEditionsForGames(games);
    const exclusive=new Set(games.filter(g=>g.multiPassExclusive).map(g=>g.slug));
    const { wideArt: includeArt } = experienceRollout();
    const entries = (
      await Promise.all(
        games.map(async (g) => {
        const publicActiveEditions = (editionsBySlug.get(g.slug) || []).filter(isPublicPartyEdition);
        const party = catalogParty(g, publicActiveEditions);
        const gameEditions = publicActiveEditions.filter(isAlternateEdition);
        /*
         * Named as a set, not one at a time. Tidying each name alone turned
         * YSoccer's "(Portable)" and "(Tournament)" editions into two rows
         * both called "YSoccer" in the launcher library — see
         * formatEditionChipNames.
         */
        const editionNames = formatEditionChipNames(gameEditions.map((e) => e.name));
        const supported = pulseEditionsFor(g.slug);
        const pulse = supported.length ? { pulseEditions: supported, pulseDefault: pulseEdition(g.slug) } : {};
        const wideArt = (edition?: typeof publicActiveEditions[number]) =>
          absoluteMediaUrl(edition?.branding?.heroImage || edition?.branding?.screenshots?.find(Boolean),origin);
        const baseHeroImage = wideArt(publicActiveEditions.find(e=>!isAlternateEdition(e)));
        const firstShot = absoluteMediaUrl(g.screenshots?.find(Boolean),origin);
        const artwork = includeArt ? {
          ...(g.linkedArt && { linkedArt:launcherArt(g.linkedArt) }),
          ...(baseHeroImage ? {baseHeroImage} : {}),
          ...(firstShot ? {screenshots:[firstShot]} : {}),
        } : {};
        const displayEditions = gameEditions.map((e, i) => ({
          slug: e.slug,
          name: editionNames[i],
          ...(includeArt && e.linkedArt && { linkedArt:launcherArt(e.linkedArt) }),
          heroImage: includeArt ? wideArt(e) ?? undefined : undefined,
          type: e.type,
          isDefault: e.isDefault,
          // Synthesized editions have no page of their own; the launcher
          // links their names to the game page instead.
          virtual: Boolean(e.virtual),
          platforms: e.platforms?.length ? e.platforms : g.platforms ?? [],
          features: Array.isArray(e.features) ? e.features : [],
          tags: Array.isArray(e.tags) ? e.tags : [],
          hasControllerSupport: supportsController(e) || (e.hasControllerSupport !== false && supportsController(g)),
          ...editionDetection(e),
        }));

        // PC-installable games: full launcher recipe
        if (isPcInstallCandidate(g)) {
          const recipe = catalogRecipe(g);
          if (!recipe?.enabled || !recipe.kind) return null;
          const entry = toLauncherCatalogEntry({
            slug: g.slug,
            title: g.title,
            tagline: g.tagline,
            sizeMB: g.sizeMB,
            art: g.art,
            launcherInstall: g.multiPassExclusive ? privateRecipe(recipe,origin,g.slug) : installerRecipeForClient(recipe, req),
            coverImage: g.coverImage,
            genres: g.genres,
            tags: g.tags,
            launchMethods: g.launchMethods,
            features: g.features,
            origin,
          });
          return entry
            ? {
                ...entry,
                ...pulse,
                searchAliases: g.aliases ?? [],
                developerSlug: g.developerSlug,
                /*
                 * How this game's dedicated server is started, so the launcher
                 * can host one on the player's own PC — see
                 * launcher/services/localServer.js. Declared on the multiplayer
                 * adapter rows and, until server control needed it, read by
                 * nothing.
                 */
                hostLaunch: getMultiplayerAdapter(g.slug)?.host ?? null,
                couchParty: canUseCouch(g.slug),
                hasControllerSupport: supportsController(g),
                isMultiplayer: party.multiplayer,
                partyLaunchable: party.launchable,
                status: g.status || "published",
                testing: g.status === "testing" || g.status === "ready",
                maxPlayers: g.slug === "stalker-anomaly" ? 5 : typeof g.maxPlayers === "number" ? g.maxPlayers : null,
                platforms: Array.isArray(g.platforms) ? g.platforms : [],
                browserPlayable: Boolean(g.browserPlayable),
                steamDeck: Boolean(g.steamDeck),
                createdAt: g.createdAt || null,
                publishedAt: g.publishedAt || null,
                releaseYear: g.releaseYear,
                ...artwork,
                editions: displayEditions,
                ...accessFieldsForLauncher(tierFor(tiers, g.slug), g.access as GameAccess | undefined),
              }
            : null;
        }

        // Browser / non-installable games: external entry → opens website
        const cover = absoluteMediaUrl(g.coverImage, origin);
        return {
          slug: g.slug,
          title: g.title,
          blurb: g.tagline,
          searchAliases: g.aliases ?? [],
          developerSlug: g.developerSlug,
          kind: "external" as const,
          ...pulse,
          url: g.website,
          art: [g.art.from, g.art.to],
          approxSize: sizeLabelFromMB(g.sizeMB) ?? "Browser",
          genres: Array.isArray(g.genres) ? g.genres : [],
          tags: Array.isArray(g.tags) ? g.tags : [],
          launchMethods: Array.isArray(g.launchMethods) ? g.launchMethods : [],
          features: Array.isArray(g.features) ? g.features : [],
          hasControllerSupport: supportsController(g),
          ...launcherBrowserFields(g.slug),
          isMultiplayer: party.multiplayer,
          partyLaunchable: party.launchable,
          status: g.status || "published",
          testing: g.status === "testing" || g.status === "ready",
          maxPlayers: typeof g.maxPlayers === "number" ? g.maxPlayers : null,
          platforms: Array.isArray(g.platforms) ? g.platforms : [],
          browserPlayable: Boolean(g.browserPlayable),
          steamDeck: Boolean(g.steamDeck),
          createdAt: g.createdAt || null,
                publishedAt: g.publishedAt || null,
                releaseYear: g.releaseYear,
          ...artwork,
          editions: displayEditions,
          ...(cover ? { coverImage: cover } : {}),
          ...accessFieldsForLauncher(tierFor(tiers, g.slug), g.access as GameAccess | undefined),
        };
        })
      )
    ).filter(Boolean);

    /*
     * The filter vocabulary ships with the catalog.
     *
     * The launcher used to hardcode its own tag list, which had drifted into
     * 37 mostly-invented values that matched almost nothing and looked nothing
     * like the site's. Sending the canonical lists here means the desktop app
     * inherits them the same way it inherits the games — one sync, always in
     * step. Older launchers ignore the extra fields.
     */
    return NextResponse.json(
      { games: entries.map(entry=>entry && exclusive.has(entry.slug)?{...entry,multiPassExclusive:true}:entry), tags: TAGS, features: FEATURES },
      {
        headers: {
          "Cache-Control": includeTesting
            ? "private, no-store"
            : "public, s-maxage=60, stale-while-revalidate=60",
        },
      }
    );
  } catch (err) {
    // Let Next's own control-flow errors through — see unstable_rethrow.
    unstable_rethrow(err);
    console.error("launcher catalog error:", err);
    return NextResponse.json({ error: "Failed to load catalog" }, { status: 500 });
  }
}
