/**
 * The Insights tab: how busy a server is and who plays there. Off until the
 * owner turns it on; turning it off deletes what was collected.
 */
import CommunityServer from "@/lib/models/CommunityServer";
import CommunityServerProfile from "@/lib/models/CommunityServerProfile";
import { ServerPlayerHour, ServerVisitor } from "@/lib/models/ServerPlayers";
import { managedQueryKind } from "@/lib/communityHosting/playerQuery";
import { parseStatus } from "@/lib/serverControl/rcon";
import { getServerSettingProfile } from "@/lib/serverControl/settings";
import type { ControlChannel } from "@/lib/serverControl/settings";
import { authorizeServer, recordActivity, type Fail } from "./access";

const HOUR = 3600_000;
const DAYS = 30;
/** Counts further apart than this say nothing about the time between them. */
const LONGEST_GAP_MS = 20 * 60_000;
const NEW_VISIT_MS = 45 * 60_000;
const MAX_NAMES = 128;

/** Names in a console's `status` reply, without bots. */
export function playerNames(channel: ControlChannel | undefined, status: string | null | undefined): string[] {
  if (!channel || !status) return [];
  try {
    return [...new Set(parseStatus(channel, status).filter((p) => !p.bot).map((p) => p.name.slice(0, 64)).filter(Boolean))].slice(0, MAX_NAMES);
  } catch { return []; }
}

/** One confirmed player count. `before` is when the last one was taken, or null after a gap or restart. */
export async function recordPlayers(serverId: unknown, count: number, names: string[], now: Date, before: Date | null) {
  if (count <= 0) return;
  const gap = before ? now.getTime() - before.getTime() : 0;
  const minutes = gap > 0 && gap <= LONGEST_GAP_MS ? Math.round(gap / 60_000) : 0;
  await ServerPlayerHour.updateOne(
    { serverId, hour: new Date(Math.floor(now.getTime() / HOUR) * HOUR) },
    { $max: { peak: count }, $inc: { minutes: count * minutes } }, { upsert: true });
  if (!names.length) return;
  const known = new Map((await ServerVisitor.find({ serverId, name: { $in: names } }).select({ name: 1, lastSeen: 1 }).lean()).map((v) => [v.name as string, v.lastSeen as Date]));
  await ServerVisitor.bulkWrite(names.map((name) => {
    const last = known.get(name);
    return { updateOne: { filter: { serverId, name }, upsert: true, update: {
      $setOnInsert: { firstSeen: now }, $set: { lastSeen: now },
      $inc: { minutes: last && before && last >= before ? minutes : 0, visits: !last || now.getTime() - last.getTime() > NEW_VISIT_MS ? 1 : 0 },
    } } };
  }), { ordered: false });
}

export async function countsPlayers(server: { gameSlug: string; profileKey: string }): Promise<boolean> {
  const profile = await CommunityServerProfile.findOne({ key: server.profileKey }).lean();
  return Boolean(managedQueryKind(server.gameSlug, profile));
}

export async function forgetPlayers(serverId: unknown) {
  await Promise.all([ServerPlayerHour.deleteMany({ serverId }), ServerVisitor.deleteMany({ serverId })]);
}

export async function getInsights(userId: string, serverId: string) {
  const auth = await authorizeServer(userId, serverId, "server:view_insights");
  if ("error" in auth) return auth;
  const canEdit = auth.permissions.includes("server:configure");
  const enabled = auth.server.playerHistory?.enabled === true;
  const since = new Date(Date.now() - DAYS * 24 * HOUR);
  const [hours, visitors, total, fresh] = enabled ? await Promise.all([
    ServerPlayerHour.find({ serverId, hour: { $gte: since } }).sort({ hour: 1 }).lean(),
    ServerVisitor.find({ serverId, lastSeen: { $gte: since } }).sort({ minutes: -1, lastSeen: -1 }).limit(50).lean(),
    ServerVisitor.countDocuments({ serverId, lastSeen: { $gte: since } }),
    ServerVisitor.countDocuments({ serverId, firstSeen: { $gte: since } }),
  ]) : [[], [], 0, 0];
  return {
    enabled, canEdit, days: DAYS, startedAt: (auth.server.playerHistory?.startedAt as Date | null)?.toISOString() || null,
    /** Whether this game tells PlayBound who is on, or only how many. */
    names: Boolean(getServerSettingProfile(auth.server.gameSlug, auth.server.editionSlug)?.controlChannel),
    hours: hours.map((h) => ({ at: (h.hour as Date).toISOString(), peak: h.peak as number, minutes: h.minutes as number })),
    players: visitors.map((v) => ({ name: v.name as string, firstSeen: (v.firstSeen as Date).toISOString(), lastSeen: (v.lastSeen as Date).toISOString(), minutes: v.minutes as number, visits: v.visits as number })),
    playerCount: total, newPlayers: fresh, status: 200 as const,
  };
}

export async function saveInsights(userId: string, serverId: string, enabled: unknown): Promise<{ ok: true } | Fail> {
  if (typeof enabled !== "boolean") return { error: "Turn player history on or off.", status: 400 };
  const auth = await authorizeServer(userId, serverId, "server:configure");
  if ("error" in auth) return auth;
  if (enabled && !(await countsPlayers(auth.server))) return { error: "This game doesn't report its players.", status: 400 };
  await CommunityServer.updateOne({ _id: serverId }, { $set: { "playerHistory.enabled": enabled, "playerHistory.startedAt": enabled ? auth.server.playerHistory?.startedAt || new Date() : null } });
  if (!enabled) await forgetPlayers(serverId);
  await recordActivity(serverId, { id: userId }, "settings_changed", `Player history ${enabled ? "on" : "off, and deleted"}`);
  return { ok: true };
}
