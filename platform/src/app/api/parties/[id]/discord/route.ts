import { NextResponse } from "next/server";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { syncPartyVoiceForMember } from "@/lib/playTogether/discordPartyProvision";
import { SITE_DISCORD_INVITE } from "@/lib/site";
import { mediaEnabled } from "@/lib/playTogether/media";
import dbConnect from "@/lib/db";
import Party from "@/lib/models/Party";

type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/parties/:id/discord — join or provision party Discord voice. */
export async function POST(req: Request, ctx: RouteContext) {
  const userId = await getFriendsUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await ctx.params;
    await dbConnect();
    const party = await Party.findById(id);
    if (!party) {
      return NextResponse.json({ error: "Party not found" }, { status: 404 });
    }
    if (party.status === "ended") {
      return NextResponse.json({ error: "Party has ended" }, { status: 400 });
    }

    const isMember = (party.members as Array<{ userId: unknown }>).some(
      (m) => String(m.userId) === userId
    );
    if (!isMember) {
      return NextResponse.json({ error: "You are not in this party" }, { status: 403 });
    }

    if (mediaEnabled()) return NextResponse.json({error:"Use Join voice inside PlayBound.",voiceUnavailable:true},{status:409});
    const voice = await syncPartyVoiceForMember(party, userId);
    const inviteUrl = voice.inviteUrl || party.discord?.inviteUrl || null;

    // Being in the room already counts as success — it is the outcome the
    // caller wanted, not a failure to produce an invite.
    if (!inviteUrl && !voice.inPartyVoice) {
      return NextResponse.json({
        error: "Party voice is temporarily unavailable. You can still join the PlayBound Discord.",
        voiceUnavailable: true,
        fallbackUrl: SITE_DISCORD_INVITE,
        needsDiscordLink: voice.needsDiscordLink,
      });
    }

    return NextResponse.json({
      party: {
        discord: {
          voiceChannelId: party.discord?.voiceChannelId || null,
          textChannelId: party.discord?.textChannelId || null,
          inviteUrl,
        },
      },
      needsDiscordLink: voice.needsDiscordLink,
      inviteUrl,
      moved: voice.moved,
      inPartyVoice: voice.inPartyVoice,
    });
  } catch (err) {
    console.error("POST /api/parties/[id]/discord failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
