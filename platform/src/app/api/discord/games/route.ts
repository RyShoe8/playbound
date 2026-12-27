import { NextResponse } from "next/server";
import { botAuthorized } from "@/lib/botAuth";
import { listGames } from "@/lib/catalog";
import { listEditionsForGames } from "@/lib/editions";
import { supportsLauncherParty } from "@/lib/multiplayer/support";

/** GET /api/discord/games — the games the bot's /play command can start a party for. */
export async function GET(req: Request) {
  if (!botAuthorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const games = await listGames();
    const editions = await listEditionsForGames(games, { includeInactive: false });
    return NextResponse.json({
      games: games
        .filter((game) => supportsLauncherParty({ ...game, editions: editions.get(game.slug) || [] }))
        .map(({ slug, title }) => ({ slug, title })),
    });
  } catch (err) {
    console.error("GET /api/discord/games failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
