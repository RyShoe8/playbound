import dbConnect from "@/lib/db";
import DiscordPlay from "@/lib/models/DiscordPlay";
import Party from "@/lib/models/Party";
import { createParty, joinParty } from "@/lib/playTogether/party";

type PlayRow = { _id: string; gameSlug: string; home?: boolean; partyId?: string | null };
type PlayResult = { partyId: string } | { error: string; status: number };

/** Codes come from the bot: 16 to 32 URL-safe characters. */
const CODE = /^[A-Za-z0-9_-]{16,32}$/;

/** The party a /play button currently leads to, or null when the next person opens one. */
export async function discordPlay(code: string): Promise<{ gameSlug: string; partyId: string | null } | null> {
  if (!CODE.test(code)) return null;
  await dbConnect();
  const row = await DiscordPlay.findById(code).lean<PlayRow>();
  return row && { gameSlug: row.gameSlug, partyId: await liveParty(row.partyId) };
}

async function liveParty(partyId?: string | null) {
  if (!partyId) return null;
  return (await Party.exists({ _id: partyId, status: { $ne: "ended" }, visibility: "public" })) ? partyId : null;
}

/** Joins the button's party, or opens it if nobody has. */
export async function startDiscordPlay(code: string, userId: string, leaderOs?: string | null): Promise<PlayResult> {
  const gone = { error: "This Play button has expired. Type /play again in Discord.", status: 404 };
  if (!CODE.test(code)) return gone;
  await dbConnect();
  const row = await DiscordPlay.findById(code).lean<PlayRow>();
  if (!row) return gone;
  const live = await liveParty(row.partyId);
  if (live) return { partyId: live };

  // Never evict someone from a party they are already in just because they pressed Play.
  const current = await Party.findOne({ "members.userId": userId, status: { $ne: "ended" } })
    .select("gameSlug visibility").lean<{ _id: unknown; gameSlug?: string; visibility?: string }>();
  if (current && (current.gameSlug !== row.gameSlug || current.visibility !== "public")) {
    return { error: "You’re already in a party. Leave it first, then press Play again.", status: 409 };
  }
  let partyId = current ? String(current._id) : "";
  if (!partyId) {
    const created = await createParty({
      userId, gameSlug: row.gameSlug, visibility: "public", leaderOs, unlistedOnDiscord: !row.home,
    });
    if ("error" in created) return created;
    partyId = created.party.id;
  }
  const claimed = await DiscordPlay.updateOne({ _id: code, partyId: row.partyId ?? null }, { $set: { partyId } });
  if (claimed.modifiedCount) return { partyId };

  // Two friends pressed Play together. Everyone ends up in the first party.
  const first = await liveParty((await DiscordPlay.findById(code).lean<PlayRow>())?.partyId);
  if (!first || first === partyId) return { partyId };
  const joined = await joinParty(first, userId, undefined, "discord");
  return "error" in joined ? { partyId } : { partyId: first };
}
