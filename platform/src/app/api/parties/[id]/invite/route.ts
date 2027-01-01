import { launchSelection, changedSelection } from "@/lib/playTogether/party/launchSelection";
import { NextResponse } from "next/server";
import { getFriendsUserId } from "@/lib/friendsAuth";
import dbConnect from "@/lib/db";
import Party from "@/lib/models/Party";
import User from "@/lib/models/User";
import { checkInviteRecipient, ensurePartyInvite } from "@/lib/playTogether/invites";
import { createPartyInviteNotification } from "@/lib/playTogether/notify";
import { getGame } from "@/lib/catalog";
import { capacitySource, getPartySlotContext } from "@/lib/entitlements/pool";
import { partyCapacity, partySizeLimit } from "@/lib/entitlements/slots";
import { PARTY_MAX_SIZE, normalizePartyName } from "@/lib/playTogether/types";

type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/parties/:id/invite — invite friends to the party. */
export async function POST(req: Request, ctx: RouteContext) {
  const userId = await getFriendsUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await ctx.params;
    const body = await req.json();
    const friendIds: string[] = Array.isArray(body.friendIds) ? body.friendIds : [];

    if (friendIds.length === 0) {
      return NextResponse.json({ error: "No friends to invite" }, { status: 400 });
    }
    if (friendIds.some((id) => typeof id !== "string" || !id.trim())) {
      return NextResponse.json({ error: "Invalid recipient" }, { status: 400 });
    }
    if (friendIds.length > 20) {
      return NextResponse.json({ error: "Too many invites at once" }, { status: 400 });
    }

    await dbConnect();
    const party = await Party.findById(id).lean();
    if (!party) {
      return NextResponse.json({ error: "Party not found" }, { status: 404 });
    }
    if (party.status === "ended") {
      return NextResponse.json({ error: "Party has ended" }, { status: 400 });
    }

    const members = new Set((party.members as Array<{ userId: unknown }>).map((m) => String(m.userId)));
    if (!members.has(userId)) {
      return NextResponse.json({ error: "You are not in this party" }, { status: 403 });
    }

    if (body.selection !== undefined && body.selection !== launchSelection(party)) {
      return NextResponse.json({ error: changedSelection.error }, { status: 409 });
    }

    const gameSlug = String(party.gameSlug || "").trim();
    const [sender, game] = await Promise.all([
      User.findById(userId).select("username").lean(),
      gameSlug ? getGame(gameSlug, { includeTesting: true }) : Promise.resolve(null),
    ]);
    if (gameSlug && !game) return NextResponse.json({ error: "The selected game is unavailable." }, { status: 409 });
    const senderUsername = String(sender?.username || "A friend");
    const gameTitle = game?.title || null;
    const partyName = normalizePartyName(party.name);
    const memberCount = (party.members as unknown[]).length;

    const recipients = [...new Set(friendIds)];
    if (body.selection !== undefined) {
      const arriving = recipients.filter((id) => !members.has(id));
      const permissions = await Promise.all(arriving.map((id) => checkInviteRecipient(userId, id)));
      const denied = permissions.find((result) => "error" in result);
      if (denied && "error" in denied) return NextResponse.json(denied, { status: denied.status });
      if (!arriving.length) {
        return NextResponse.json({
          results: recipients.map((recipientId) => ({ recipientId, status: 200, alreadyMember: true })),
        });
      }

      // A few invitees may already be here. Count new seats once and include
      // any bonus the incoming group could provide. Joins still claim seats.
      const slots = await getPartySlotContext({
        leaderId: String(party.leaderId),
        memberCount,
        party: capacitySource(party),
        fresh: true,
        invitedUserIds: arriving,
      });
      const limit = Math.min(
        partyCapacity(slots),
        partySizeLimit(party.maxSize || PARTY_MAX_SIZE, slots),
        game?.maxPlayers || Infinity,
      );
      if (memberCount + arriving.length > limit) {
        return NextResponse.json(
          { error: "This party doesn’t have room for the group. Check the lobby or invite fewer friends." },
          { status: 409 },
        );
      }
      const latest = await Party.findById(id).lean();
      if (
        !latest ||
        latest.status === "ended" ||
        launchSelection(latest) !== body.selection ||
        latest.maxSize !== party.maxSize ||
        latest.members.length !== memberCount ||
        latest.members.some((m: { userId: unknown }) => !members.has(String(m.userId)))
      ) {
        return NextResponse.json(
          { error: "The party changed. Check the lobby before inviting." },
          { status: 409 },
        );
      }
    }

    const results = await Promise.all(
      recipients.map(async (recipientId: string) => {
        try {
          if (members.has(recipientId)) {
            return { recipientId, status: 200, alreadyMember: true };
          }
          const allowed =
            body.selection === undefined ? await checkInviteRecipient(userId, recipientId) : { ok: true };
          if (!("ok" in allowed)) {
            return {
              recipientId,
              status: allowed.status,
              error: allowed.error,
            };
          }

          // Complete the access record before exposing Join. Only the party
          // notification should reach the recipient for this action.
          const grant = await ensurePartyInvite({
            senderId: userId,
            recipientId,
            partyId: String(party._id),
            gameSlug,
            editionSlug: party.editionSlug || null,
            modSlug: party.modSlugs?.length === 1 ? party.modSlugs[0] : null,
          });
          await createPartyInviteNotification({
            grant,
            recipientId,
            senderId: userId,
            senderUsername,
            partyId: String(party._id),
            gameSlug: gameSlug || null,
            gameTitle,
            partyName,
            memberCount,
          });

          return { recipientId, status: 201 };
        } catch {
          return {
            recipientId,
            status: 500,
            error: "Failed to send invite",
          };
        }
      }),
    );

    return NextResponse.json({ results });
  } catch (err) {
    console.error("POST /api/parties/[id]/invite failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
