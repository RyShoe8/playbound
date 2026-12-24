import { createHash } from "node:crypto";
import EventRsvp from "@/lib/models/EventRsvp";
import PlatformEvent from "@/lib/models/PlatformEvent";
import User from "@/lib/models/User";
import { newRunner } from "./campaignAutomation";
import { applyMissionSchedule, scheduleMissions } from "./campaignMissions";
import { campaignTable } from "./campaignStore";
import { campaignTemplate } from "./campaignTemplates";

/**
 * Open a player's own run of a co-op campaign. Each player has at most one
 * unfinished run per game, so a second tap or a second device lands on the
 * same campaign and never starts a second room.
 */
export async function startSolo(game: string, userId: string, now = new Date()): Promise<{ id: string } | { error: string }> {
  const user = await User.findById(userId).select("username").lean<{ username?: string }>();
  if (!user?.username) return { error: "Finish setting up your PlayBound account first." };
  const table = await campaignTable();
  const mine = { "runner.solo": userId, "campaign.gameSlug": game };
  for (const run of await table.find({ ...mine, "runner.ended": { $ne: true } }, { projection: { _id: 1, "runner.mission": 1 } }).toArray()) {
    const event = await PlatformEvent.findOne({ _id: run._id }).select("status").lean<{ status?: string }>();
    // A missing event is a start that was interrupted. The upsert below repairs it.
    if (event?.status !== "cancelled") {
      if (event) return { id: run._id };
      break;
    }
    // A cancelled run is over. A room it still holds is closed by the sweep.
    if (!run.runner?.mission) await table.updateOne({ _id: run._id }, { $set: { "runner.ended": true }, $inc: { "runner.seq": 1 } });
    else return { error: "Your last room is still closing. Try again in a minute." };
  }
  const finished = await table.countDocuments({ ...mine, "runner.ended": true });
  // Two requests at once compute the same id, so only one of them inserts.
  const id = createHash("sha256").update(["solo", userId, game, finished].join(":")).digest("hex").slice(0, 24);
  const campaign = scheduleMissions(game, id, userId, [{ id: userId, name: user.username }], now);
  applyMissionSchedule(campaign, undefined, now);
  await table.updateOne({ _id: id }, { $setOnInsert: { campaign, runner: { ...newRunner(id), solo: userId } } }, { upsert: true });
  await PlatformEvent.updateOne({ _id: id }, { $setOnInsert: {
    title: campaign.name, eventType: "campaign", managedCampaign: true,
    description: campaignTemplate(game, campaign.editionSlug, campaign.template).summary,
    gameSlug: game, editionSlug: campaign.editionSlug, organizerId: userId, hostType: "community",
    startsAt: now, endsAt: null, publishedAt: now, visibility: "unlisted", status: "published", maxParticipants: 1,
  } }, { upsert: true });
  await EventRsvp.updateOne({ eventId: id, userId }, { $setOnInsert: { status: "going" } }, { upsert: true });
  return { id };
}
