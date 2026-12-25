import dbConnect from "@/lib/db";
import DiscordConnection from "@/lib/models/DiscordConnection";
import Notification from "@/lib/models/Notification";

/*
 * Direct messages on Discord, off until someone turns them on. The bot forwards
 * matching notifications (see discord-bot/pings.js); this file holds the switch
 * and the one notification that exists only for it.
 */

/** Asks the bot to send the first message, which proves it can reach this person. */
async function sendFirstPing(discordId: string): Promise<"sent" | "blocked" | "unavailable"> {
  const base = process.env.DISCORD_BOT_WEBHOOK_URL?.trim().replace(/\/$/, "");
  const secret = process.env.BOT_WEBHOOK_SECRET || process.env.DISCORD_BOT_WEBHOOK_SECRET;
  if (!base || !secret) return "unavailable";
  try {
    const res = await fetch(`${base}/pings/start`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
      body: JSON.stringify({ discordId }),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) return "sent";
    return res.status === 409 ? "blocked" : "unavailable";
  } catch (err) {
    console.warn("[discord] first ping failed:", err instanceof Error ? err.message : err);
    return "unavailable";
  }
}

export async function setDiscordPings(
  userId: string,
  on: boolean
): Promise<{ pings: boolean } | { error: string; status: number; joinServer?: boolean }> {
  await dbConnect();
  const connection = await DiscordConnection.findOne({ userId }).select("discordId pings").lean<{ discordId: string; pings?: boolean }>();
  if (!connection) return { error: "Connect Discord first.", status: 400 };
  if (on && !connection.pings) {
    const sent = await sendFirstPing(connection.discordId);
    if (sent === "blocked") {
      return { error: "Discord won’t let us message you yet. Join the PlayBound Discord and allow direct messages from its members, then try again.", status: 409, joinServer: true };
    }
    if (sent === "unavailable") return { error: "Discord isn’t answering right now. Try again in a minute.", status: 503 };
  }
  await DiscordConnection.updateOne({ userId }, on
    ? { $set: { pings: true, pingsSince: new Date() }, $unset: { pingsBlockedAt: 1 } }
    : { $set: { pings: false }, $unset: { pingsBlockedAt: 1 } });
  return { pings: on };
}

/** Tells the leader someone walked in, only when they asked for pings: everyone else is looking at the party. */
export async function notifyLeaderOfArrival(
  leaderId: string,
  joinerId: string,
  party: { id: string; gameTitle?: string | null; members: { userId: string; username: string }[] }
): Promise<void> {
  try {
    if (leaderId === joinerId || !(await DiscordConnection.exists({ userId: leaderId, pings: true }))) return;
    const name = party.members.find((member) => member.userId === joinerId)?.username || "Someone";
    const dedupeKey = `party-joined:${party.id}:${joinerId}`;
    await Notification.updateOne({ userId: leaderId, dedupeKey }, { $setOnInsert: {
      userId: leaderId, dedupeKey, type: "party_joined", title: `${name} joined your party`,
      body: party.gameTitle || null, href: `/party/${party.id}`, meta: { partyId: party.id },
    } }, { upsert: true });
  } catch (err) {
    console.error("notifyLeaderOfArrival failed:", err);
  }
}
