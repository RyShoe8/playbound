import { NextResponse } from "next/server";
import { getFriendsUserId } from "@/lib/friendsAuth";
import dbConnect from "@/lib/db";
import DiscordConnection from "@/lib/models/DiscordConnection";
import { setDiscordPings } from "@/lib/discord/pings.server";

export async function GET(req: Request) {
  const userId = await getFriendsUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await dbConnect();
    // The launcher needs our public Discord app id to show a game on the player's profile.
    const clientId = process.env.DISCORD_CLIENT_ID || null;
    const connection = await DiscordConnection.findOne({ userId }).lean();
    
    if (!connection) {
      return NextResponse.json({ linked: false, clientId });
    }

    return NextResponse.json({
      linked: true,
      clientId,
      username: connection.username,
      globalName: connection.globalName,
      avatar: connection.avatar,
      linkedAt: connection.linkedAt,
      pings: Boolean(connection.pings),
      pingsBlocked: Boolean(connection.pings && connection.pingsBlockedAt),
    });
  } catch (error) {
    console.error("Error fetching Discord connection:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

/** PATCH /api/account/discord — turn direct messages from the bot on or off. */
export async function PATCH(req: Request) {
  const userId = await getFriendsUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  if (typeof body?.pings !== "boolean") {
    return NextResponse.json({ error: "pings must be true or false" }, { status: 400 });
  }
  try {
    const result = await setDiscordPings(userId, body.pings);
    if ("error" in result) {
      const { status, ...rest } = result;
      return NextResponse.json(rest, { status });
    }
    return NextResponse.json(result);
  } catch (error) {
    console.error("Error changing Discord messages:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
