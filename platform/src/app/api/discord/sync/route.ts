import { NextResponse } from "next/server";
import { botAuthorized } from "@/lib/botAuth";
import { discordCards, discordEvents } from "@/lib/discord/feed.server";

/**
 * GET /api/discord/sync — everything the Discord bot should be showing now.
 * Fails as a whole: a partial answer would make the bot remove live cards.
 */
export async function GET(req: Request) {
  if (!botAuthorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const [cards, events] = await Promise.all([discordCards(), discordEvents()]);
    return NextResponse.json({ cards, events }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("GET /api/discord/sync failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
