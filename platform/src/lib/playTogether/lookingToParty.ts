import { avatarUrl } from "@/lib/avatarUrl";
import dbConnect from "@/lib/db";
import Presence from "@/lib/models/Presence";
import LibraryEntry from "@/lib/models/LibraryEntry";
import User from "@/lib/models/User";
import { listGames } from "@/lib/catalog";
import { publicAvailability } from "@/lib/friends/publicAvailability";
import { showsNameOnDiscord } from "@/lib/friends/discordName";
import PlayAvailability from "@/lib/models/PlayAvailability";
import { scheduledLookingEnd } from "@/lib/friends/availability";

/**
 * "Looking to party" — people who have raised their hand for a game right now.
 *
 * The flag lives on Presence with an hour's TTL, so the live set is simply
 * "unexpired", and privacy is honoured the same way the friends surfaces do it:
 * anyone appearing offline or hiding their activity is left out entirely rather
 * than listed without detail.
 */

export type LookingToPartyEntry = {
  id: string;
  username: string;
  image: string | null;
  /** Games they said they want to play. May be empty — "anything". */
  wantsToPlay: { slug: string; title: string }[];
  /** Games they actually have installed, so you can see what is realistic. */
  installedGames: { slug: string; title: string }[];
  /** What they are in right now, if anything. */
  currentGame: { slug: string; title: string } | null;
  expiresAt: string | null;
};

/** Users whose looking-to-party flag has not expired and who are visible. */
async function visibleLookingPresences(now = Date.now()) {
  await dbConnect();
  const available = await publicAvailability(undefined, now, true);
  const presences = [...available].flatMap(([userId, {availability, preferences}]) => {
    const end = scheduledLookingEnd(availability, now);
    if (!end) return [];
    const picks = preferences.mode === "games" ? [...new Set(preferences.games)] : [];
    return [{
      userId, lookingForPlayersUntil: new Date(end), lookingForPlayersGameIds: picks,
    }];
  });

  if (presences.length === 0) return { presences: [], users: [] };

  const userIds = presences.map((p) => String(p.userId));
  const users = await User.find({ _id: { $in: userIds }, disabled: { $ne: true } })
    .select("username image preferences")
    .lean();

  const visible = users.filter((u) => {
    const prefs = (u as { preferences?: { appearOffline?: boolean; hideActivityFromFriends?: boolean } })
      .preferences;
    return !prefs?.appearOffline && !prefs?.hideActivityFromFriends;
  });

  const visibleIds = new Set(visible.map((u) => String(u._id)));
  return {
    presences: presences.filter((p) => visibleIds.has(String(p.userId))),
    users: visible,
  };
}

export async function countLookingToParty(): Promise<number> {
  try {
    const { presences } = await visibleLookingPresences();
    return presences.length;
  } catch (err) {
    console.error("countLookingToParty failed:", err);
    return 0;
  }
}

export async function getLookingToPartyCounts(): Promise<{
  total: number;
  byGame: Record<string, number>;
}> {
  const { presences } = await visibleLookingPresences();
  return lookingCounts(presences);
}

/** Keep the public counts anonymous. Only the Discord sync needs names. */
export async function discordLookingToParty(now: number) {
  const { presences, users } = await visibleLookingPresences(now);
  const schedules = users.length ? await PlayAvailability.find({ userId: { $in: users.map(user => user._id) }, showNameOnDiscord: false })
    .select("userId publishLooking showNameOnDiscord").lean<{ userId: unknown; publishLooking?: boolean; showNameOnDiscord?: boolean }[]>() : [];
  const scheduleOf = new Map(schedules.map(row => [String(row.userId), row]));
  const usernames = users
    .filter(user => showsNameOnDiscord((user as { preferences?: { showNameOnDiscord?: boolean } }).preferences?.showNameOnDiscord, scheduleOf.get(String(user._id))))
    .map(user => String(user.username ?? "").trim())
    // Keep international names, but omit contact details, mention syntax and generated placeholders.
    .filter(name => /^[\p{L}\p{M}\p{N}_ '’-]{3,20}$/u.test(name) && !/^pb_[0-9a-f]{12}$/i.test(name))
    .sort();
  return { ...lookingCounts(presences), usernames };
}

function lookingCounts(presences: { lookingForPlayersGameIds: string[] }[]) {
  const byGame: Record<string, number> = {};

  for (const p of presences) {
    for (const slug of p.lookingForPlayersGameIds) {
      if (slug) byGame[slug] = (byGame[slug] || 0) + 1;
    }
  }

  return { total: presences.length, byGame };
}

export async function countLookingToPartyByGame(): Promise<Record<string, number>> {
  try {
    return (await getLookingToPartyCounts()).byGame;
  } catch (err) {
    console.error("countLookingToPartyByGame failed:", err);
    return {};
  }
}

export async function listLookingToParty(limit = 100): Promise<LookingToPartyEntry[]> {
  const { presences, users } = await visibleLookingPresences();
  if (presences.length === 0) return [];

  const capped = presences.slice(0, limit);
  const userIds = capped.map((p) => String(p.userId));

  const [library, games, current] = await Promise.all([
    LibraryEntry.find({ userId: { $in: userIds }, installed: true })
      .select("userId gameSlug")
      .lean(),
    listGames(),
    Presence.find({userId:{$in:userIds}}).select("userId currentGameId").lean(),
  ]);

  const currentGames = new Map(current.map(row => [String(row.userId),String(row.currentGameId || "")]));
  const titleBySlug = new Map(games.map((g) => [g.slug, g.title]));
  const named = (slug: string) => ({ slug, title: titleBySlug.get(slug) || slug });

  const installedByUser = new Map<string, string[]>();
  for (const row of library) {
    const key = String(row.userId);
    if (!installedByUser.has(key)) installedByUser.set(key, []);
    installedByUser.get(key)!.push(String(row.gameSlug));
  }

  const userById = new Map(users.map((u) => [String(u._id), u]));

  return capped
    .map((p) => {
      const id = String(p.userId);
      const user = userById.get(id);
      if (!user) return null;

      const currentSlug = currentGames.get(id);
      return {
        id,
        username: String(user.username || "player"),
        image: avatarUrl(user.image, id),
        wantsToPlay: p.lookingForPlayersGameIds.filter(slug=>titleBySlug.has(slug)).map(named),
        installedGames: (installedByUser.get(id) || []).filter(slug=>titleBySlug.has(slug)).map(named),
        currentGame: currentSlug && titleBySlug.has(currentSlug) ? named(currentSlug) : null,
        expiresAt: p.lookingForPlayersUntil
          ? new Date(p.lookingForPlayersUntil).toISOString()
          : null,
      } satisfies LookingToPartyEntry;
    })
    .filter((entry): entry is LookingToPartyEntry => entry !== null);
}
