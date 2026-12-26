import { listDiscoverableGames } from "@/lib/access/discover";
import { directoryGame, readDirectory } from "@/lib/multiplayer/directorySource";

const headers = { "Cache-Control": "private, no-store" };
const error = (status: number, code: string) => Response.json({code}, {status, headers});

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const launcher = query.get("client") === "launcher";
  if (process.env.PLAYBOUND_ROOMS_READ !== "1" ||
    (launcher ? process.env.PLAYBOUND_ROOMS_LAUNCHER : process.env.PLAYBOUND_ROOMS_WEB) !== "1") {
    return error(404, "disabled");
  }
  const cursor = query.get("cursor") || undefined;
  if (cursor && !/^[\w-]{24}\.[\w-]{24}$/.test(cursor)) return error(400, "invalid_cursor");
  const game = query.get("game");
  try {
    const games = (await listDiscoverableGames()).filter(g => (!game || g.slug === game) && directoryGame(g));
    if (game && !games.length) return error(404, "unknown_game");
    const result = await readDirectory(games,cursor);
    return result ? Response.json(result, {headers}) : error(409, "refresh_required");
  } catch {
    return error(503, "directory_unavailable");
  }
}
