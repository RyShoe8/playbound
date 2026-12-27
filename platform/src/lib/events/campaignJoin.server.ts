import { randomBytes } from "node:crypto";
import EventRsvp from "@/lib/models/EventRsvp";
import Friend from "@/lib/models/Friend";
import Notification from "@/lib/models/Notification";
import PlatformEvent from "@/lib/models/PlatformEvent";
import User from "@/lib/models/User";
import { checkRateLimit } from "@/lib/discussion/rateLimit";
import { checkInviteRecipient } from "@/lib/playTogether/invites";
import { campaignPart } from "../../../public/library-owned/campaignSamples.mjs";
import type { CampaignDocument } from "./campaignRepository";
import { coopPlan } from "./campaignCoop";
import { campaignTable } from "./campaignStore";

export type Failure = { error: string; status: number };
const fail = (error: string, status = 409): Failure => ({ error, status });

/** Why nobody can be added, or null. Two-sided campaigns keep the players they started with. */
function closed(doc: CampaignDocument): string | null {
  const c = doc.campaign;
  const plan = coopPlan(c.gameSlug, c.template.key);
  if (!plan || !doc.runner) return "This campaign keeps the players it started with.";
  if (doc.runner.ended || c.next >= c.chapters.length) return "This campaign is finished.";
  if (c.players.length >= plan.size) return "This campaign is full.";
  return null;
}
async function cancelled(id: string) {
  const event = await PlatformEvent.findOne({ _id: id, eventType: "campaign" }).select("status").lean<{ status?: string }>();
  return !event || event.status === "cancelled";
}

/** The organizer's join link. The same link is kept for the whole campaign. */
export async function campaignInvite(id: string, organizer: string, friendId?: string): Promise<{ path: string } | Failure> {
  const table = await campaignTable();
  const doc = await table.findOne({ _id: id, "campaign.organizerId": organizer });
  if (!doc) return fail("Only the player who started the campaign can invite people.", 403);
  const reason = closed(doc);
  if (reason) return fail(reason);
  if (await cancelled(id)) return fail("This campaign was cancelled.");
  await table.updateOne({ _id: id, joinCode: { $exists: false } }, { $set: { joinCode: randomBytes(12).toString("hex") } });
  const path = `/events/${id}?join=${(await table.findOne({ _id: id }, { projection: { joinCode: 1 } }))!.joinCode}`;
  if (friendId) {
    if (doc.campaign.players.some(p => p.id === friendId)) return fail("They’re already in this campaign.");
    const allowed = await checkInviteRecipient(organizer, friendId);
    if ("error" in allowed) return fail(String(allowed.error), allowed.status);
    const quota = await checkRateLimit(`friend-message:${organizer}`, { max: 30, windowMs: 3600000 });
    if (!quota.ok) return fail("Try sending again later.", 429);
    const c = doc.campaign;
    const name = c.players.find(p => p.id === organizer)?.name || "A friend";
    // One invite per mission, so asking again after the next one still reaches them.
    const dedupeKey = `campaign-join:${id}:${c.next}`;
    await Notification.updateOne({ userId: friendId, dedupeKey }, { $setOnInsert: {
      userId: friendId, type: "friend_message", title: `${name} invited you to a campaign`,
      body: `Join ${c.name} from ${campaignPart(c.gameSlug).title} ${c.next + 1}.`, href: path, meta: { senderId: organizer }, dedupeKey,
    } }, { upsert: true });
  }
  return { path };
}

/** What someone with the link sees before joining. */
export async function campaignOffer(id: string, code: string) {
  const doc = await (await campaignTable()).findOne({ _id: id, joinCode: code });
  if (!doc) return null;
  const c = doc.campaign;
  const part = campaignPart(c.gameSlug);
  return {
    name: c.name, gameSlug: c.gameSlug, players: c.players.filter(p => !p.bot).map(p => p.name),
    next: c.next < c.chapters.length ? `${part.title} ${c.next + 1}: ${c.chapters[c.next].name}` : "",
    closed: closed(doc) ?? (await cancelled(id) ? "This campaign was cancelled." : null),
    playing: doc.runner?.mission ? `${part.title} ${c.next + 1} is being played now. You can join when it ends.` : null,
  };
}

/** Joins between missions. Results already recorded keep their own list of players. */
export async function enterCampaign(id: string, code: string, userId: string): Promise<{ id: string } | Failure> {
  const table = await campaignTable();
  const user = await User.findById(userId).select("username").lean<{ username?: string }>();
  if (!user?.username) return fail("Finish setting up your PlayBound account first.");
  for (let attempt = 0; attempt < 4; attempt++) {
    const doc = await table.findOne({ _id: id, joinCode: code });
    if (!doc) return fail("This invite link no longer works. Ask for a new one.", 404);
    const c = doc.campaign;
    const member = c.players.some(p => p.id === userId);
    if (!member) {
      const reason = closed(doc);
      if (reason) return fail(reason);
      if (await cancelled(id)) return fail("This campaign was cancelled.");
      if (await Friend.exists({ status: "blocked", $or: [
        { requesterId: c.organizerId, recipientId: userId }, { requesterId: userId, recipientId: c.organizerId },
      ] })) return fail("You can’t join this campaign.", 403);
      if (doc.runner!.mission) return fail(`${campaignPart(c.gameSlug).title} ${c.next + 1} is being played now. You can join when it ends.`);
      const seq = doc.runner!.seq;
      const joined = await table.updateOne(
        { _id: id, "campaign.revision": c.revision, "runner.seq": seq, "runner.mission": { $exists: false } },
        { $push: { "campaign.players": { id: userId, name: user.username, team: c.players[0].team } }, $inc: { "campaign.revision": 1, "runner.seq": 1 } },
      );
      // Someone else joined or readied up first. Read it again.
      if (!joined.matchedCount) continue;
    }
    await EventRsvp.updateOne({ eventId: id, userId }, { $set: { status: "going" } }, { upsert: true });
    // They are expected at the time already planned for the next mission, and get its reminders.
    const planned = await PlatformEvent.find({ "campaign.id": id, "campaign.mission": c.next, status: { $nin: ["cancelled", "completed"] } }).select("_id").lean<{ _id: unknown }[]>();
    await Promise.all(planned.map(event => EventRsvp.updateOne({ eventId: event._id, userId }, { $set: { status: "going" } }, { upsert: true })));
    await PlatformEvent.updateOne({ _id: id }, { $max: { maxParticipants: coopPlan(c.gameSlug, c.template.key)?.size ?? 0 } });
    return { id };
  }
  return fail("The campaign is busy. Try again.");
}
