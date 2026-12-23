import {privateRecipe} from "@/lib/multiPass/recipe";
import {isAlternateEdition} from "@/lib/editionTypes";
import { NextResponse } from "next/server";
import { pulseEditionsFor, pulseEdition } from "@/lib/servers/pulseCoverage";
import { installerRecipeForClient } from "@/lib/launcherRecipeCompatibility";
import { unstable_rethrow } from "next/navigation";
import { listGames } from "@/lib/catalog";
import { launcherInstallBySlug } from "@/lib/data/launcherInstall";
import {
  isPcInstallCandidate,
  toLauncherCatalogEntry,
  sizeLabelFromMB,
  absoluteMediaUrl,
  type LauncherInstall,
  hasServerBrowser,
  supportsMultiplayer,
} from "@/lib/launcherInstall";
import { requestIncludesTesting } from "@/lib/requestIncludesTesting";
import { gameAccessTiers, tierFor } from "@/lib/access/tiers";
import { accessFieldsForLauncher } from "@/lib/launcherCommerce";
import type { GameAccess } from "@/lib/access/types";
import { formatEditionChipNames } from "@/lib/data/editions";
import { listEditionsForGames } from "@/lib/editions";
import { TAGS, FEATURES } from "@/lib/gamePayload";
import { supportsController } from "@/lib/controller/support";
import { getMultiplayerAdapter } from "@/lib/multiplayer/adapters";
import { supportsLauncherParty } from "@/lib/multiplayer/support";
import { canUseCouch } from "@/lib/multiplayer/hostModes";

export async function GET(req: Request) {
  try {
    const includeTesting = await requestIncludesTesting(req);
    const origin = new URL(req.url).origin || "https://playbound.club";
    const [games, tiers] = await Promise.all([
      listGames({ includeTesting }),
      gameAccessTiers(),
    ]);
    const editionsBySlug = await listEditionsForGames(games, { includeInactive: false });
    const exclusive=new Set(games.filter(g=>g.multiPassExclusive).map(g=>g.slug));
    const entries = (
      await Promise.all(
        games.map(async (g) => {
        const publicActiveEditions = (editionsBySlug.get(g.slug) || []).filter(
          (edition) => edition.visibility === "public"
        );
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
        const displayEditions = gameEditions.map((e, i) => ({
          slug: e.slug,
          name: editionNames[i],
          type: e.type,
          isDefault: e.isDefault,
          // Synthesized editions have no page of their own; the launcher
          // links their names to the game page instead.
          virtual: Boolean(e.virtual),
          platforms: Array.isArray(e.platforms) ? e.platforms : [],
          features: Array.isArray(e.features) ? e.features : [],
          tags: Array.isArray(e.tags) ? e.tags : [],
          hasControllerSupport: supportsController(e) || (e.hasControllerSupport !== false && supportsController(g)),
        }));

        // PC-installable games: full launcher recipe
        if (isPcInstallCandidate(g)) {
          const staticRecipe = launcherInstallBySlug[g.slug] || null;
          const storedRecipe = g.launcherInstall as LauncherInstall | undefined;
          const recipe = storedRecipe
            ? {
                ...staticRecipe,
                ...storedRecipe,
                // Supplemental payloads are curated in source and should not
                // disappear when an older database recipe supplies the base download.
                addons: storedRecipe.addons?.length ? storedRecipe.addons : staticRecipe?.addons,
              }
            : staticRecipe;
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
                ...(g.slug === "unturned" ? { multiplayer: true, hasServerBrowser: true } : {}),
                couchParty: canUseCouch(g.slug),
                isMultiplayer: supportsMultiplayer({ ...g, editions: publicActiveEditions }),
                partyLaunchable: g.slug === "rimworld" ? publicActiveEditions.some(e => e.slug === "rimworld-together") : supportsLauncherParty({ ...g, editions: publicActiveEditions, launcherInstall: recipe }),
                ...(g.slug === "rimworld" && publicActiveEditions.some(e => e.slug === "rimworld-together") ? { isMultiplayer: true, multiplayer: true, hasServerBrowser: true } : {}),
                status: g.status || "published",
                testing: g.status === "testing" || g.status === "ready",
                maxPlayers: g.slug === "stalker-anomaly" ? 5 : typeof g.maxPlayers === "number" ? g.maxPlayers : null,
                platforms: Array.isArray(g.platforms) ? g.platforms : [],
                browserPlayable: Boolean(g.browserPlayable),
                steamDeck: Boolean(g.steamDeck),
                createdAt: g.createdAt || null,
                publishedAt: g.publishedAt || null,
                releaseYear: g.releaseYear,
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
          multiplayer: g.slug === "unturned" || hasServerBrowser(g),
          hasServerBrowser: g.slug === "unturned" || hasServerBrowser(g),
          isMultiplayer: supportsMultiplayer(g),
          partyLaunchable: supportsLauncherParty({ ...g, launcherInstall: null }),
          status: g.status || "published",
          testing: g.status === "testing" || g.status === "ready",
          maxPlayers: typeof g.maxPlayers === "number" ? g.maxPlayers : null,
          platforms: Array.isArray(g.platforms) ? g.platforms : [],
          browserPlayable: Boolean(g.browserPlayable),
          steamDeck: Boolean(g.steamDeck),
          createdAt: g.createdAt || null,
                publishedAt: g.publishedAt || null,
                releaseYear: g.releaseYear,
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
            : "public, s-maxage=60, stale-while-revalidate=86400",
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
