import { admitLegacyJoin } from "@/lib/multiplayer/legacyJoin";
import {canEnterGame} from "@/lib/multiPass/access";
import {getFriendsUserId} from "@/lib/friendsAuth";
import { NextResponse } from "next/server";

interface RouteContext {
  params: Promise<{ slug: string; id: string }>;
}

/**
 * POST /api/multiplayer/:slug/sessions/:id/join
 * Resolves a 6-character room code to session details, STUN/TURN endpoints,
 * and game version validation.
 */
export async function POST(req: Request, context: RouteContext) {
  try {
    const { slug, id } = await context.params;
    if(!await canEnterGame(slug,await getFriendsUserId(req)))return NextResponse.json({error:"Game access required"},{status:403});
    const code = id;
    if (!code) {
      return NextResponse.json({ error: "Missing room code" }, { status: 400 });
    }

    const joined = await admitLegacyJoin(req, code, slug);
    if (joined instanceof Response) return joined;
    const { session } = joined;
    return NextResponse.json({
      sessionId: session.sessionId,
      gameSlug: session.gameSlug,
      joinCode: session.joinCode,
      status: session.status,
      gameVersion: session.gameVersion,
      modVersion: session.modVersion,
      playerCount: session.playerCount,
      maxPlayers: session.maxPlayers,
      clientToken: joined.clientToken,
      versionMismatch: false,
      stunServers: joined.stunServers,
      turnServers: joined.turnServers,
      extraConfig: session.extraConfig,
    });
  } catch (err) {
    console.error("POST /api/multiplayer/[slug]/sessions/[code]/join failed:", err);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
