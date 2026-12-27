import { NextResponse } from "next/server";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { startDiscordPlay } from "@/lib/discord/play.server";
import { detectOs } from "@/lib/presence/server";

/** POST /api/play/:code — open or find the party behind a Discord Play button. */
export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const userId = await getFriendsUserId(req);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { code } = await ctx.params;
    const result = await startDiscordPlay(code, userId, detectOs(req.headers.get("user-agent")));
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json(result);
  } catch (err) {
    console.error("POST /api/play/[code] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
