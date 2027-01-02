import { createHash } from "node:crypto";
import { publicAvailability } from "@/lib/friends/publicAvailability";
import { Types } from "mongoose";
import dbConnect from "@/lib/db";
import PlayInvite from "@/lib/models/PlayInvite";
import Friend from "@/lib/models/Friend";
import User from "@/lib/models/User";
import { getGame } from "@/lib/catalog";
import { PLAY_INVITE_TTL_MS } from "@/lib/playTogether/types";
import {
  createPlayInviteNotification,
  updatePlayInviteNotice,
  markPartyInvitesJoined,
  createPlayInviteResponseNotification,
} from "@/lib/playTogether/notify";
import { nextInviteStatus } from "@/lib/playTogether/inviteRules";
import type { PlayInviteStatus } from "@/lib/playTogether/types";

async function areFriends(a: string, b: string): Promise<boolean> {
  const aObj = Types.ObjectId.isValid(a) ? new Types.ObjectId(a) : null;
  const bObj = Types.ObjectId.isValid(b) ? new Types.ObjectId(b) : null;
  const aMatches = aObj ? [a, aObj] : [a];
  const bMatches = bObj ? [b, bObj] : [b];
  const row = await Friend.findOne({
    status: "accepted",
    $or: [
      { requesterId: { $in: aMatches }, recipientId: { $in: bMatches } },
      { requesterId: { $in: bMatches }, recipientId: { $in: aMatches } },
    ],
  })
    .select("_id")
    .lean();
  return Boolean(row);
}

/** Friendship + allowPlayInvites checks shared by play invites and party invites. */
export async function checkInviteRecipient(
  senderId: string,
  recipientId: string
): Promise<{ ok: true } | { error: string; status: 400 | 403 | 404 }> {
  if (senderId === recipientId) {
    return { error: "Cannot invite yourself", status: 400 };
  }
  if (!Types.ObjectId.isValid(senderId) || !Types.ObjectId.isValid(recipientId)) return { error: "Invalid recipient", status: 400 };
  const blocked = await Friend.exists({ status: "blocked", $or: [
    { requesterId: senderId, recipientId }, { requesterId: recipientId, recipientId: senderId },
  ] });
  if (blocked) return { error: "Recipient unavailable", status: 403 };
  const friends = await areFriends(senderId, recipientId);
  if (!friends && !(await publicAvailability(recipientId)).has(recipientId)) {
    return { error: "Can only invite friends", status: 403 };
  }
  const recipient = await User.findById(recipientId).select("preferences disabled").lean();
  if (!recipient) {
    return { error: "Recipient not found", status: 404 };
  }
  if (recipient.disabled || (!friends && (recipient.preferences?.appearOffline || recipient.preferences?.hideActivityFromFriends))) {
    return { error: "Recipient unavailable", status: 403 };
  }
  if (recipient.preferences?.allowPlayInvites === false) {
    return { error: "This friend does not accept play invites", status: 403 };
  }
  return { ok: true };
}

function serializeInvite(doc: Record<string, unknown>) {
  return {
    id: String(doc._id),
    senderId: String(doc.senderId),
    recipientId: String(doc.recipientId),
    gameSlug: String(doc.gameSlug),
    editionSlug: (doc.editionSlug as string) || null,
    modSlug: (doc.modSlug as string) || null,
    partyId: doc.partyId ? String(doc.partyId) : null,
    connectCode: (doc.connectCode as string) || null,
    partyRequest: Boolean(doc.partyRequest),
    status: doc.status as PlayInviteStatus,
    expiresAt: (doc.expiresAt as Date).toISOString(),
    createdAt: (doc.createdAt as Date).toISOString(),
    respondedAt: doc.respondedAt ? (doc.respondedAt as Date).toISOString() : null,
  };
}

// The party route has already checked membership, seats and recipient preferences.
// Keep the pending grant separate from a direct play invitation for the same game.
// A retry reuses the grant, including when delivery of its notification failed.
export async function ensurePartyInvite(opts: {
  senderId: string;
  recipientId: string;
  partyId: string;
  gameSlug: string;
  editionSlug: string | null;
  modSlug: string | null;
}) {
  // Simultaneous requests all see the same previous grant, so they all derive
  // the same id. MongoDB keeps ids unique, so one insert wins and the rest reuse it.
  for (let attempt = 0; attempt < 5; attempt++) {
    const now = new Date();
    // One read decides both reuse and the next id. With two, another request's
    // insert could land between them and count as the previous grant.
    const latest = await PlayInvite.findOne(opts).sort({ createdAt: -1, _id: -1 })
      .select("_id status expiresAt").lean();
    if (latest?.status === "pending" && +latest.expiresAt > +now) {
      return { id: String(latest._id), expiresAt: latest.expiresAt as Date };
    }
    const _id = partyGrantId(opts, latest ? String(latest._id) : null);
    const expiresAt = new Date(+now + PLAY_INVITE_TTL_MS);
    try {
      await PlayInvite.create({ _id, ...opts, status: "pending", expiresAt });
      return { id: String(_id), expiresAt };
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
    }
  }
  throw Error("Could not prepare the party invitation.");
}

function partyGrantId(opts: Parameters<typeof ensurePartyInvite>[0], previousId: string | null) {
  const key = JSON.stringify([opts.partyId, opts.senderId, opts.recipientId, opts.gameSlug, opts.editionSlug, opts.modSlug, previousId]);
  return new Types.ObjectId(createHash("sha256").update(key).digest("hex").slice(0, 24));
}

export async function sendPlayInvite(opts: {
  senderId: string;
  recipientId: string;
  gameSlug: string;
  editionSlug?: string | null;
  modSlug?: string | null;
  /** Connect room code for in-game joins; see PlayInvite.connectCode. */
  connectCode?: string | null;
  partyRequest?: boolean;
}) {
  await dbConnect();
  const allowed = await checkInviteRecipient(opts.senderId, opts.recipientId);
  if (!("ok" in allowed)) return allowed;

  const game = await getGame(opts.gameSlug, { includeTesting: true });
  if (!game) return { error: "Game not found", status: 404 as const };

  const now = new Date();
  const existing = await PlayInvite.findOne({
    senderId: opts.senderId,
    recipientId: opts.recipientId,
    gameSlug: opts.gameSlug,
    partyId: null,
    editionSlug: opts.editionSlug || null,
    modSlug: opts.modSlug || null,
    partyRequest: opts.partyRequest === true,
    status: "pending",
    expiresAt: { $gt: now },
  }).lean();
  if (existing) {
    // A game hosting a new room re-invites with the new code: move the
    // pending invite to it rather than refusing.
    if (opts.connectCode && opts.connectCode !== existing.connectCode) {
      const moved = await PlayInvite.findOneAndUpdate(
        { _id: existing._id, status: "pending", expiresAt: { $gt: now } },
        { $set: { connectCode: opts.connectCode, expiresAt: new Date(now.getTime() + PLAY_INVITE_TTL_MS) } },
        { returnDocument: "after" }
      ).lean();
      if (moved) {
        await updatePlayInviteNotice(opts.recipientId, String(moved._id), { expiresAt: moved.expiresAt });
        return { invite: serializeInvite(moved), status: 201 as const };
      }
    }
    return { error: "Invite already pending", status: 409 as const, inviteId: String(existing._id) };
  }

  const invite = await PlayInvite.create({
    senderId: opts.senderId,
    recipientId: opts.recipientId,
    gameSlug: opts.gameSlug,
    editionSlug: opts.editionSlug || null,
    modSlug: opts.modSlug || null,
    partyId: null,
    connectCode: opts.connectCode || null,
    partyRequest: opts.partyRequest === true,
    status: "pending",
    expiresAt: new Date(now.getTime() + PLAY_INVITE_TTL_MS),
  });

  const sender = await User.findById(opts.senderId).select("username").lean();
  await createPlayInviteNotification({
    recipientId: opts.recipientId,
    senderId: opts.senderId,
    senderUsername: String(sender?.username || "A friend"),
    inviteId: String(invite._id),
    expiresAt: invite.expiresAt,
    gameSlug: opts.gameSlug,
    gameTitle: game.title,
    partyRequest: opts.partyRequest === true,
  });

  return { invite: serializeInvite(invite), status: 201 as const };
}

export async function respondPlayInvite(opts: {
  inviteId: string;
  userId: string;
  action: "accept" | "decline" | "cancel";
}) {
  await dbConnect();
  const invite = await PlayInvite.findById(opts.inviteId);
  if (!invite) return { error: "Invite not found", status: 404 as const };

  const now = new Date();
  const transition = nextInviteStatus(
    invite.status as PlayInviteStatus,
    opts.action === "cancel" ? "cancel" : opts.action,
    now,
    new Date(invite.expiresAt)
  );
  if (transition.status === "expired" && invite.status === "pending") {
    invite.status = "expired";
    invite.respondedAt = now;
    await invite.save();
    return { error: "Invite expired", status: 410 as const };
  }
  if (transition.error || invite.status !== "pending") {
    return { error: transition.error || "Invite is no longer pending", status: 409 as const };
  }

  if (opts.action === "cancel") {
    if (String(invite.senderId) !== opts.userId) {
      return { error: "Only the sender can cancel", status: 403 as const };
    }
    invite.status = "cancelled";
    invite.respondedAt = now;
    await invite.save();
    await updatePlayInviteNotice(String(invite.recipientId), opts.inviteId, { status: "cancelled" }, !!invite.partyId);
    return { invite: serializeInvite(invite), status: 200 as const };
  }

  if (String(invite.recipientId) !== opts.userId) {
    return { error: "Only the recipient can respond", status: 403 as const };
  }

  let partyResult = null;
  if (opts.action === "accept" && invite.partyRequest) {
    const { createParty, joinParty } = await import("@/lib/playTogether/party");
    const created = await createParty({
      userId: opts.userId,
      gameSlug: invite.gameSlug,
      editionSlug: invite.editionSlug || null,
      visibility: "friends",
      wantVoice: false,
    });
    if (!("party" in created)) return created;
    if (created.party.gameSlug !== invite.gameSlug || (invite.editionSlug && invite.editionSlug !== created.party.editionSlug)) {
      return { error: "Your active party is for another game. End it before starting this one.", status: 409 as const };
    }
    const joined = await joinParty(created.party.id, String(invite.senderId));
    if (!("party" in joined)) return joined;
    partyResult = joined;
    invite.partyId = new Types.ObjectId(created.party.id);
  } else if (opts.action === "accept" && invite.partyId) {
    // Leave a failed join pending. The player may need to free a seat or retry.
    const { joinParty } = await import("@/lib/playTogether/party");
    const joined = await joinParty(String(invite.partyId), opts.userId);
    if (!("party" in joined)) return joined;
    partyResult = joined;
  }

  invite.status = transition.status;
  invite.respondedAt = now;
  await invite.save();
  await updatePlayInviteNotice(opts.userId, opts.inviteId, { status: transition.status }, !!invite.partyId && !invite.partyRequest);

  const [recipient, game] = await Promise.all([
    User.findById(opts.userId).select("username").lean(),
    invite.gameSlug ? getGame(invite.gameSlug, { includeTesting: true }) : null,
  ]);
  await createPlayInviteResponseNotification({
    recipientId: String(invite.senderId),
    fromUserId: opts.userId,
    fromUsername: String(recipient?.username || "A friend"),
    inviteId: String(invite._id),
    gameSlug: invite.gameSlug,
    gameTitle: game?.title || invite.gameSlug || "Party invitation",
    accepted: opts.action === "accept",
    partyId: partyResult && "party" in partyResult ? partyResult.party.id : null,
  });

  return {
    invite: serializeInvite(invite),
    party: partyResult && "party" in partyResult ? partyResult.party : null,
    status: 200 as const,
  };
}

// The normal Join button uses the party endpoint so the launcher can sync
// installed builds first. Resolve any outstanding invitations to this room
// only after that endpoint has confirmed membership.
export async function finishPartyInvites(userId: string, partyId: string) {
  const now = new Date();
  try {
    const result = await PlayInvite.updateMany(
      { recipientId: userId, partyId, status: "pending", expiresAt: { $gt: now } },
      { $set: { status: "accepted", respondedAt: now } },
    );
    if (result.modifiedCount) await markPartyInvitesJoined(userId, partyId, now);
  } catch (err) {
    // The seat was already claimed. An inbox failure must not ask the player to rejoin.
    console.error("finishPartyInvites failed:", err);
  }
}

export async function listPlayInvitesForUser(userId: string) {
  await dbConnect();
  const now = new Date();
  // Expiry maintenance runs separately. Listing one inbox should never
  // update every user's records, or hide an invite whose room was renewed.
  const rows = await PlayInvite.find({
    $or: [{ senderId: userId }, { recipientId: userId }],
    status: { $in: ["pending", "accepted"] },
    gameSlug: { $ne: "" },
    expiresAt: { $gt: now },
  })
    .sort({ createdAt: -1 })
    .limit(40)
    .lean();

  const userIds = new Set<string>();
  for (const r of rows) {
    userIds.add(String(r.senderId));
    userIds.add(String(r.recipientId));
  }
  const users = await User.find({ _id: { $in: [...userIds] } })
    .select("username")
    .lean();
  const nameById = new Map(users.map((u) => [String(u._id), String(u.username || "Player")]));

  return rows.map((r) => ({
    ...serializeInvite(r),
    senderUsername: nameById.get(String(r.senderId)) || "Player",
    recipientUsername: nameById.get(String(r.recipientId)) || "Player",
    direction: String(r.recipientId) === userId ? "incoming" : "outgoing",
  }));
}

export async function expireStalePlayInvites(now = new Date()) {
  await dbConnect();
  const res = await PlayInvite.updateMany(
    { status: "pending", expiresAt: { $lte: now } },
    { $set: { status: "expired", respondedAt: now } }
  );
  return { expired: res.modifiedCount || 0 };
}

