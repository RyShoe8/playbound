import { NextResponse } from "next/server";
import { requireAdminViewSession } from "@/lib/requireAdmin";
import { DEDICATED_ONLY_GAMES, HOSTABLE_GAMES, HOSTABLE_SLUG_ALIASES } from "@/lib/gameHost/catalog";
import {inspectRecipe} from "@/lib/gameHost/readiness";
import { dedicatedOverviewSlugs, overviewRecipeStatus, pendingOverviewEditions, startupCapacityBlock } from "@/lib/gameHost/adminOverviewGames";
import {
  fetchGameHostHealth,
  fetchGameHostMetrics,
  getGameHostPublicIp,
  isGameHostConfigured,
  listHostRooms,
  listManagedHostRooms,
} from "@/lib/gameHost/client";
import { clientVersionForHostableGame, expectedServerVersionForHostableGame, hostableGameVersionRows, versionsLikelyMismatch } from "@/lib/gameHost/versions";
import { listActivePartiesForConnectAdmin } from "@/lib/playTogether/adminActiveParties";
import dbConnect from "@/lib/db";
import CommunityHostingConfig from "@/lib/models/CommunityHostingConfig";
import { PENDING_DEDICATED_GAMES, pendingEditions, pendingGameRequirement, isPendingEditionOnlyGame } from "@/lib/dedicatedHosting/pendingGames";
import Edition from "@/lib/models/Edition";
import CatalogGame from "@/lib/models/CatalogGame";
import { isNonDedicatedCatalogGame } from "@/lib/gameHost/nonDedicatedCatalog";

export async function GET() {
  const { error } = await requireAdminViewSession();
  if (error) return error;
  await dbConnect();
  const storedSettings = await CommunityHostingConfig.findOne({ key: "global" }).select({ monitoring: 1 }).lean();
  const monitoring = storedSettings?.monitoring || new CommunityHostingConfig({ key: "global" }).monitoring;

  const configured = isGameHostConfigured();
  if (!configured) {
    const activeParties = await listActivePartiesForConnectAdmin([]);
    return NextResponse.json({
      configured: false,
      host: null,
      health: null,
      metrics: null,
      monitoring,
      rooms: [],
      games: [],
      activeParties: activeParties.parties,
      partySummary: activeParties.summary,
      alerts: [
        {
          type: "info",
          title: "Connect not configured",
          message: "Set GAME_HOST_URL and GAME_HOST_SECRET on Vercel to monitor the VPS agent.",
        },
      ],
    });
  }

  const [healthResult, metricsResult, roomsResult, managedResult] = await Promise.all([
    fetchGameHostHealth(),
    fetchGameHostMetrics(),
    listHostRooms(),
    listManagedHostRooms(),
  ]);

  const alerts: Array<{ type: "warning" | "error" | "info"; title: string; message: string }> = [];

  if (!healthResult.configured) {
    const unreachableHint =
      /fetch failed|timeout|ECONNREFUSED|ENOTFOUND|ETIMEDOUT/i.test(healthResult.error);
    alerts.push({
      type: "error",
      title: "Game host unreachable",
      message: unreachableHint
        ? `${healthResult.error} — Vercel cannot reach the VPS on port 8741. Open 8741/tcp in the Contabo firewall panel (in addition to ufw on the VM). Confirm GAME_HOST_URL=http://147.93.133.235:8741 and GAME_HOST_SECRET on Vercel Production.`
        : healthResult.error,
    });
  }

  const metrics = metricsResult.ok ? metricsResult.metrics : null;
  if (!metricsResult.ok) {
    alerts.push({
      type: "warning",
      title: metricsResult.outdatedAgent ? "VPS agent outdated" : "Metrics unavailable",
      message: metricsResult.error,
    });
  } else if (metrics) {
    if ((metrics.cpu?.usagePercent ?? 0) >= monitoring.cpuCriticalPercent) {
      alerts.push({
        type: "warning",
        title: "High CPU",
        message: `CPU usage is ${metrics.cpu?.usagePercent}% on the VPS.`,
      });
    }
    const rootDisk = metrics.storage?.find((s) => s.path === "/");
    if (rootDisk && rootDisk.usedPercent >= monitoring.diskCriticalPercent) {
      alerts.push({
        type: "warning",
        title: "Low disk space",
        message: `Root filesystem is ${rootDisk.usedPercent}% full.`,
      });
    }
  }

  const health = healthResult.configured ? healthResult.health : null;
  const gameStatus = health?.gameStatus || {};
  const versionRows = hostableGameVersionRows(health?.gameVersions || {});
  const versionBySlug = Object.fromEntries(versionRows.map((v) => [v.slug, v]));
  // The database's Dedicated Servers taxonomy includes games awaiting a VPS
  // recipe or installed files. They must remain visible for operator testing.
  const [catalogGames, editions] = await Promise.all([
    CatalogGame.find({ $or: [
      { features: "Dedicated Servers" },
      { slug: { $in: PENDING_DEDICATED_GAMES.map(g => g.gameSlug) } },
    ] }).select({ slug: 1, title: 1 }).lean(),
    pendingEditions.size ? Edition.find({
      $or: Array.from(pendingEditions.keys(), key => {
        const [gameSlug, slug] = key.split(":");
        return { gameSlug, slug };
      }),
      status: "active", suppressesSeed: { $ne: true },
    }).select("gameSlug slug name").lean() : [],
  ]);
  const gameSlugs = dedicatedOverviewSlugs(
    Object.keys({ ...HOSTABLE_GAMES, ...DEDICATED_ONLY_GAMES }),
    gameStatus, HOSTABLE_SLUG_ALIASES,
    catalogGames.filter(game => !isPendingEditionOnlyGame(game.slug) && !isNonDedicatedCatalogGame(game.slug, game.title))
      .map(game => game.slug)
  ).filter((slug) => !isNonDedicatedCatalogGame(slug));
  // Admin inventory includes draft/testing/watchlist titles. Public catalog
  // visibility must not decide whether an operator can test a VPS recipe.
  const catalogTitles = await CatalogGame.find({ slug: { $in: [...gameSlugs, ...editions.map(ed => ed.gameSlug)] } })
    .select({ slug: 1, title: 1 }).lean();
  const titleBySlug = new Map(catalogTitles.map((game) => [game.slug, game.title]));
  const editionTitles = pendingOverviewEditions(editions, titleBySlug, gameSlugs);
  for (const key of editionTitles.keys()) if (!gameSlugs.includes(key)) gameSlugs.push(key);
  const games = gameSlugs.filter((slug) => !isNonDedicatedCatalogGame(slug, titleBySlug.get(slug))).map((slug) => {
    const game = HOSTABLE_GAMES[slug] ?? DEDICATED_ONLY_GAMES[slug];
    const agentAlias = Object.keys(HOSTABLE_SLUG_ALIASES).find((alias) => HOSTABLE_SLUG_ALIASES[alias] === slug && gameStatus[alias]);
    const status = gameStatus[slug] ?? (agentAlias ? gameStatus[agentAlias] : undefined);
    const availability = overviewRecipeStatus(Boolean(game), status, health?.games?.[slug]);
    if(status)availability.ready=inspectRecipe(health??undefined,gameStatus[slug]?slug:agentAlias||slug).ready;
    const versions = versionBySlug[slug];
    const clientVersion = versions?.clientVersion ?? clientVersionForHostableGame(slug);
    const serverVersion = versions?.serverVersion ?? health?.gameVersions?.[slug] ?? expectedServerVersionForHostableGame(slug);
    return {
      slug,
      requirement: pendingEditions.get(slug) ?? pendingGameRequirement(slug),
      capacityBlock: startupCapacityBlock(slug, metrics?.memory?.totalBytes),
      title: editionTitles.get(slug) ?? DEDICATED_ONLY_GAMES[slug]?.title ?? titleBySlug.get(slug) ?? game?.title ?? slug.replace(/-/g, " "),
      ...availability,
      defaultPort: game?.defaultPort ?? null,
      protocol: game?.protocol ?? null,
      clientVersion,
      serverVersion,
      serverVersionSource: versions?.serverVersionSource ?? "expected",
      versionMismatch: versions?.versionMismatch ?? versionsLikelyMismatch(clientVersion, serverVersion, slug),
    };
  }).sort((a, b) => a.title.localeCompare(b.title));

  if (healthResult.configured) {
    for (const game of games) {
      if (game.versionMismatch) {
        alerts.push({
          type: "warning",
          title: `${game.title} version skew`,
          message: `Launcher ships client ${game.clientVersion} but the VPS server reports ${game.serverVersion}. Party joins may fail until install.sh is re-run.`,
        });
      }
    }
  }

  for (const game of games) {
    if (game.slug === "wolfenstein-enemy-territory" && game.installed && !game.ready) {
      alerts.push({
        type: "error",
        title: "Wolfenstein ET not ready",
        message: "etlded exists but etmain/pak0.pk3 is missing — run Ensure missing games on the VPS.",
      });
      break;
    }
  }

  const vpsRooms = roomsResult.ok ? roomsResult.rooms : [];
  const managedRooms = managedResult.ok ? managedResult.rooms : [];
  const allRooms = [...new Map([...vpsRooms, ...managedRooms].map((room) => [room.roomId, room])).values()];
  const activeParties = await listActivePartiesForConnectAdmin(
    vpsRooms.map((room) => ({
      partyId: room.partyId,
      port: room.port,
    }))
  );

  return NextResponse.json({
    configured: true,
    host: getGameHostPublicIp() || health?.publicIp || null,
    health,
    metrics,
    monitoring,
    lastSpawnTest: health?.lastSpawnTest ?? {},
    rooms: allRooms,
    roomsError: [!roomsResult.ok ? `Party rooms: ${roomsResult.error}` : null, !managedResult.ok ? `Community rooms: ${managedResult.error}` : null].filter(Boolean).join("; ") || null,
    activeParties: activeParties.parties,
    partySummary: activeParties.summary,
    games,
    alerts,
  });
}
