import { hasServerBrowser } from "@/lib/servers/browserGames";
import { firestormDirectory } from "@/lib/servers/providers/firestorm";
import { NextResponse } from "next/server";
import dbConnect from "@/lib/db";
import Party from "@/lib/models/Party";
import { getGame } from "@/lib/catalog";
import { listEditionsForGame } from "@/lib/editions";
import { gameRequiresPurchase } from "@/lib/access/resolver";
import { countLookingToPartyByGame } from "@/lib/playTogether/lookingToParty";
import { getGameLiveStats } from "@/lib/liveActivity";
import { catalogParty } from "@/lib/multiplayer/catalogParty";
import { OPEN_PARTY_STATUSES } from "@/lib/playTogether/party/serialize";
import { PARTY_MAX_SIZE } from "@/lib/playTogether/types";
import {
  getMultiplayerActivitySnapshot,
  type GameMultiplayerActivity,
  type MultiplayerActivityResponse,
} from "@/lib/multiplayer/activity";

export type { GameMultiplayerActivity, MultiplayerActivityResponse };

function isMmoGame(game: { tags?: string[]; features?: string[]; genre?: string; slug?: string }): boolean {
  const haystack = [game.genre || "", ...(game.tags ?? []), ...(game.features ?? []), game.slug || ""].join(" ").toLowerCase();
  return haystack.includes("mmo") || haystack.includes("mmorpg") || haystack.includes("runescape") || haystack.includes("everquest");
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const requestedSlug = url.searchParams.get("slug");

  try {
    // 1. If a single game is requested, return fast
    if (requestedSlug) {
      let hasDb = false;
      try {
        if (process.env.MONGODB_URI && process.env.MONGODB_URI !== "[SENSITIVE]") {
          await dbConnect();
          hasDb = true;
        }
      } catch (dbErr) {
        console.warn("Multiplayer activity: DB connection failed, using offline fallback:", dbErr);
      }

      const publicGame = await getGame(requestedSlug);
      let game = publicGame;
      if (!game) {
        const { requestIncludesTesting } = await import("@/lib/requestIncludesTesting");
        if (await requestIncludesTesting(req)) game = await getGame(requestedSlug, { includeTesting: true });
      }
      if (!game) {
        return NextResponse.json({ error: "Game not found" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
      }

      const [stats, ltpCounts, openPartyCount, directory] = await Promise.all([
        getGameLiveStats(requestedSlug).catch(() => ({
          playingNow: 0,
          multiplayerPlayers: 0,
          platformPlayers: 0,
          serverCount: 0,
        })),
        hasDb
          ? countLookingToPartyByGame().catch((): Record<string, number> => ({}))
          : Promise.resolve<Record<string, number>>({}),
        hasDb
          ? Party.countDocuments({
              visibility: "public",
              status: { $in: [...OPEN_PARTY_STATUSES] },
              gameSlug: requestedSlug,
              $expr: { $lt: [{ $size: { $ifNull: ["$members", []] } }, { $ifNull: ["$maxSize", PARTY_MAX_SIZE] }] },
            }).catch(() => 0)
          : Promise.resolve(0),
        requestedSlug === "firestorm" ? firestormDirectory().catch(() => null) : null,
      ]);

      const usersLooking = ltpCounts[requestedSlug] || 0;
      const isMmo = isMmoGame(game);
      const activity: GameMultiplayerActivity = {
        gameSlug: game.slug,
        gameTitle: game.title,
        coverImage: game.coverImage || null,
        heroImage: null,
        tags: game.tags,
        genre: game.genres?.[0] || undefined,
        isFree: !gameRequiresPurchase(game.access),
        openPartyCount,
        usersLookingCount: usersLooking,
        ...(directory ? { firestormRooms: directory.rooms } : {}),
        serversOnline: directory?.servers ?? stats.serverCount ?? 0,
        serverPlayerCount: directory?.players ?? stats.multiplayerPlayers ?? 0,
        platformPlayerCount: stats.platformPlayers || 0,
        isMmo,
        supportsDirectJoin: hasServerBrowser(game.slug),
        supportsParty: catalogParty(game, await listEditionsForGame(game, { includeInactive: false })).launchable,
        score: openPartyCount * 20 + usersLooking * 10 + (stats.multiplayerPlayers || 0),
        updatedAt: new Date().toISOString(),
      };

      return NextResponse.json(
        {
          activity,
          asOf: new Date().toISOString(),
        },
        {
          headers: {
            "Cache-Control": publicGame ? "public, s-maxage=30, stale-while-revalidate=60" : "private, no-store",
          },
        }
      );
    }

    // 2. Full multiplayer discovery catalog snapshot (cached)
    const response = await getMultiplayerActivitySnapshot();

    return NextResponse.json({ ...response, roomOffers: process.env.PLAYBOUND_ROOM_OFFERS === "1", roomsEnabled: process.env.PLAYBOUND_ROOMS_READ === "1" && process.env.PLAYBOUND_ROOMS_LAUNCHER === "1" }, {
      headers: {
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("Multiplayer activity endpoint error:", err);
    return NextResponse.json(
      { error: "Failed to load multiplayer activity" },
      { status: 500 }
    );
  }
}
