import dbConnect from "@/lib/db";
import Party from "@/lib/models/Party";
import User from "@/lib/models/User";
import { listGames } from "@/lib/catalog";
import { listPublicEvents } from "@/lib/events/service";
import { getLookingToPartyCounts } from "@/lib/playTogether/lookingToParty";
import { PARTY_IDLE_TIMEOUT_MS, PARTY_MAX_SIZE } from "@/lib/playTogether/types";
import { SITE_URL } from "@/lib/site";

/**
 * What the Discord bot shows. No names or other personal details leave the
 * site: public parties appear by game and seats, and people looking to party
 * only as a count, because that setting promises signed-in viewers only.
 */
export type DiscordCard = {
  key: string;
  title: string;
  text: string;
  url: string;
  button: string;
  imageUrl: string | null;
};
export type DiscordEvent = {
  id: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
  url: string;
};

const viaDiscord = (path: string) => `${SITE_URL}${path}?via=discord`;
const absolute = (url?: string | null) =>
  !url ? null : url.startsWith("https://") ? url : url.startsWith("/") ? `${SITE_URL}${url}` : null;

export async function discordCards(now = Date.now()): Promise<DiscordCard[]> {
  await dbConnect();
  const [parties, looking, games] = await Promise.all([
    // Only parties someone can still walk into: joining is refused once a game launches.
    Party.find({
      visibility: "public",
      status: { $in: ["forming", "ready"] },
      gameSlug: { $nin: [null, ""] },
      lastActivity: { $gte: new Date(now - PARTY_IDLE_TIMEOUT_MS) },
      unlistedOnDiscord: { $ne: true },
      tournamentMatchId: null,
    }).select("leaderId members maxSize gameSlug").sort({ createdAt: 1 }).limit(50)
      .lean<{ _id: unknown; leaderId: unknown; members?: unknown[]; maxSize?: number; gameSlug: string }[]>(),
    getLookingToPartyCounts(),
    listGames(),
  ]);
  const bySlug = new Map(games.map((game) => [game.slug, game]));
  const leaders = await User.find({
    _id: { $in: parties.map((party) => party.leaderId) },
    disabled: { $ne: true },
    "preferences.appearOffline": { $ne: true },
    "preferences.hideActivityFromFriends": { $ne: true },
  }).select("_id").lean();
  const visible = new Set(leaders.map((user) => String(user._id)));

  const cards: DiscordCard[] = [];
  for (const party of parties) {
    const game = bySlug.get(party.gameSlug);
    const players = party.members?.length || 0;
    const open = (party.maxSize || PARTY_MAX_SIZE) - players;
    if (!game || open < 1 || !players || !visible.has(String(party.leaderId))) continue;
    cards.push({
      key: `party:${party._id}`,
      title: game.title,
      text: `${players} ${players === 1 ? "player" : "players"} waiting, ${open} open ${open === 1 ? "seat" : "seats"}`,
      url: viaDiscord(`/party/${party._id}`),
      button: "Join",
      imageUrl: absolute(game.coverImage),
    });
  }
  if (looking.total > 0) {
    const titles = Object.entries(looking.byGame)
      .sort((a, b) => b[1] - a[1])
      .flatMap(([slug]) => bySlug.get(slug)?.title ?? [])
      .slice(0, 5);
    cards.push({
      key: "looking",
      title: looking.total === 1 ? "1 person is looking to play" : `${looking.total} people are looking to play`,
      text: titles.length ? titles.join(", ") : "Up for anything",
      url: viaDiscord("/looking-to-party"),
      button: "Play together",
      imageUrl: null,
    });
  }
  return cards;
}

/** Public tournaments and campaigns that have not started, for Discord's own calendar. */
export async function discordEvents(now = Date.now()): Promise<DiscordEvent[]> {
  const events = await listPublicEvents({ limit: 50 });
  return events.flatMap((event) => {
    if (event.eventType !== "tournament" && event.eventType !== "campaign") return [];
    if (event.visibility !== "public" || !event.endsAt) return [];
    const start = Date.parse(event.startsAt);
    const end = Date.parse(event.endsAt);
    if (!(start > now) || !(end > start)) return [];
    return [{
      id: event.id,
      title: event.title,
      description: event.description,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      url: `${SITE_URL}/events/${event.id}`,
    }];
  });
}
