import { Types } from "mongoose";
import SavedWorld from "@/lib/models/SavedWorld";
import PlatformEvent from "@/lib/models/PlatformEvent";

import { supportsSavedWorlds, type SavedWorldSummary } from "@/lib/savedWorldGames";

export { supportsSavedWorlds, type SavedWorldSummary };

/** Worlds this user has played on for a game, most recent first. */
export async function listSavedWorlds(userId: string, gameSlug: string): Promise<SavedWorldSummary[]> {
  if (!supportsSavedWorlds(gameSlug) || !Types.ObjectId.isValid(userId)) return [];
  const rows = await SavedWorld.find({ gameSlug, memberIds: new Types.ObjectId(userId) })
    .sort({ lastPlayedAt: -1, createdAt: -1 })
    .limit(50)
    .select({ name: 1, lastPlayedAt: 1 })
    .lean();
  return rows.map((w) => ({
    id: String(w._id),
    name: w.name,
    lastPlayedAt: w.lastPlayedAt ? new Date(w.lastPlayedAt).toISOString() : null,
  }));
}

/** True when the user may load this world for this game. */
export async function canUseSavedWorld(userId: string, worldId: string, gameSlug: string): Promise<boolean> {
  if (!Types.ObjectId.isValid(worldId) || !Types.ObjectId.isValid(userId)) return false;
  return Boolean(
    await SavedWorld.exists({ _id: worldId, gameSlug, memberIds: new Types.ObjectId(userId) })
  );
}

/**
 * The world a hosted room should run, creating one on the party's first
 * start. Every current party member becomes a member of the world, so any of
 * them can load it next time.
 */
export async function resolvePartyWorld(party: {
  _id: unknown;
  gameSlug?: string | null;
  name?: string | null;
  leaderId?: unknown;
  savedWorldId?: unknown;
  members?: Array<{ userId: unknown }>;
  hostingSource?: string | null;
  eventId?: unknown;
}): Promise<string | null> {
  const gameSlug = String(party.gameSlug || "");
  if (!supportsSavedWorlds(gameSlug) || !party.leaderId) return null;
  const memberIds = (party.members || []).map((m) => new Types.ObjectId(String(m.userId)));
  const now = new Date();
  const eventId = party.eventId ? new Types.ObjectId(String(party.eventId)) : null;
  const worldId = party.savedWorldId ? String(party.savedWorldId) : "";
  if (Types.ObjectId.isValid(worldId)) {
    const updated = await SavedWorld.findOneAndUpdate(
      // Account cleanup empties the last member list before removing the host files.
      { _id: new Types.ObjectId(worldId), gameSlug, "memberIds.0": { $exists: true } },
      { $addToSet: { memberIds: { $each: memberIds } }, $set: { lastPlayedAt: now, ...(eventId ? { eventId } : {}) } },
      { new: true }
    ).select({ _id: 1 }).lean();
    if (updated) return String(updated._id);
  }
  const created = await SavedWorld.create({
    gameSlug,
    name: (typeof party.name === "string" && party.name.trim()) || (gameSlug === "morrowind" ? "Morrowind world" : "Vintage Story world"),
    createdBy: new Types.ObjectId(String(party.leaderId)),
    memberIds,
    lastPlayedAt: now,
    eventId,
    expiresWhenUnused: party.hostingSource === "subscription",
  });
  return String(created._id);
}

/**
 * Delete a world a party created on its own first start, when the leader
 * switches to a different one before anyone outside the party has used it.
 * Keeps the World dropdown from filling with empty auto-created worlds.
 */
export async function discardUnplayedPartyWorld(
  worldId: string,
  party: { createdAt?: Date | null; members?: Array<{ userId: unknown }> }
): Promise<void> {
  if (!Types.ObjectId.isValid(worldId) || !party.createdAt) return;
  const memberSet = new Set((party.members || []).map((m) => String(m.userId)));
  const world = await SavedWorld.findById(worldId).select({ createdAt: 1, memberIds: 1 }).lean();
  if (!world?.createdAt || new Date(world.createdAt) < new Date(party.createdAt)) return;
  if (!(world.memberIds || []).every((id) => memberSet.has(String(id)))) return;
  await SavedWorld.deleteOne({ _id: world._id });
}

/**
 * Delete opt-in hosting-plan worlds nobody has played for `retentionDays`.
 *
 * Only worlds marked `expiresWhenUnused` — the ones players were told about
 * when they saved. The game host's save folder goes first; a world whose
 * folder could not be removed (host down, room running) stays listed and is
 * retried on the next run.
 *
 * A campaign's worlds stay for the whole campaign. The usual wait starts when
 * it ends, so a break between sessions never costs players their world.
 */
export async function deleteUnusedSavedWorlds(
  retentionDays: number,
  now = new Date(),
  deleteOnHost: (id: string) => Promise<boolean> = defaultDeleteOnHost,
): Promise<number> {
  const days = Math.max(1, Math.floor(Number(retentionDays) || 0));
  const cutoff = new Date(now.getTime() - days * 24 * 3600 * 1000);
  const expired = await SavedWorld.find({
    expiresWhenUnused: true,
    $or: [{ lastPlayedAt: { $lt: cutoff } }, { lastPlayedAt: null, createdAt: { $lt: cutoff } }],
    eventId: { $nin: await PlatformEvent.distinct("_id", { eventType: "campaign", status: { $nin: ["draft", "cancelled"] }, endsAt: { $gte: cutoff } }) },
  }).select({ _id: 1 }).limit(200).lean();
  const gone: Types.ObjectId[] = [];
  for (const world of expired) {
    if (await deleteOnHost(String(world._id))) gone.push(world._id as Types.ObjectId);
  }
  if (!gone.length) return 0;
  const res = await SavedWorld.deleteMany({ _id: { $in: gone } });
  return res.deletedCount || 0;
}

async function defaultDeleteOnHost(id: string): Promise<boolean> {
  const { deleteSavedWorldOnHost } = await import("@/lib/gameHost/client");
  return deleteSavedWorldOnHost(id);
}
