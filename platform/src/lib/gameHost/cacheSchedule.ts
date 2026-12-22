import dbConnect from "@/lib/db";
import PlatformEvent from "@/lib/models/PlatformEvent";
import CommunityServer from "@/lib/models/CommunityServer";
import DedicatedSubscription from "@/lib/models/DedicatedSubscription";
import Party from "@/lib/models/Party";
import { defaultEndsAt } from "@/lib/events/time";
import { updateHostCacheSchedule } from "@/lib/gameHost/client";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The schedule runs every ten minutes, so each lead covers one missed slot. */
const PARTY_LEAD = 40 * MINUTE;
/** Tournaments and campaigns can need several large games, restored one at a time. */
const EVENT_LEAD = 6 * HOUR;
/** Player-created events get the party treatment, so nobody can reserve the disk for weeks. */
const COMMUNITY_HOLD = 4 * HOUR;
const COMMUNITY_GAMES = 10;
const SUBSCRIBER_WINDOW = 30 * DAY;

export type CacheHold = { slug: string; until: number };
type ScheduledEvent = {
  eventType?: string | null;
  hostType?: string | null;
  hostingMode?: string | null;
  gameSlug?: string | null;
  additionalGames?: Array<{ gameSlug?: string | null }> | null;
  startsAt: Date | string;
  endsAt?: Date | string | null;
};

function officialEvent(event: ScheduledEvent) {
  return event.hostType === "playbound" || event.hostingMode === "hosted";
}

/** Games whose server files should be on the game host now, and until when. */
export function cacheHoldsForEvents(events: ScheduledEvent[], now = new Date()): CacheHold[] {
  const holds = new Map<string, number>();
  const community = new Set<string>();
  const ordered = [...events].sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt));
  for (const event of ordered) {
    const official = officialEvent(event);
    const large = official && (event.eventType === "tournament" || event.eventType === "campaign");
    const startsAt = new Date(event.startsAt);
    const endsAt = event.endsAt ? new Date(event.endsAt) : defaultEndsAt(startsAt);
    const until = official ? +endsAt : Math.min(+endsAt, +startsAt + COMMUNITY_HOLD);
    if (+now < +startsAt - (large ? EVENT_LEAD : PARTY_LEAD) || +now >= until) continue;
    const slugs = [event.gameSlug, ...(large ? (event.additionalGames || []).map((game) => game.gameSlug) : [])];
    for (const slug of slugs) {
      if (!slug) continue;
      if (!official && !holds.has(slug)) {
        if (community.size >= COMMUNITY_GAMES) continue;
        community.add(slug);
      }
      holds.set(slug, Math.max(holds.get(slug) || 0, until));
    }
  }
  return [...holds].map(([slug, until]) => ({ slug, until }));
}

/** Games that paying customers run now or used in the last month. */
async function subscriberGames(now: Date): Promise<string[]> {
  const since = new Date(+now - SUBSCRIBER_WINDOW);
  const subscriptions = await DedicatedSubscription.distinct("_id", { status: { $in: ["active", "past_due"] } });
  if (!subscriptions.length) return [];
  const [servers, parties] = await Promise.all([
    CommunityServer.distinct("gameSlug", {
      ownerType: "user",
      dedicatedSubscriptionId: { $in: subscriptions },
      $or: [{ desiredState: "running" }, { lastOccupiedAt: { $gte: since } }, { onlineSince: { $gte: since } }],
    }),
    Party.distinct("gameSlug", { subscriptionId: { $in: subscriptions }, lastActivity: { $gte: since } }),
  ]);
  return [...new Set([...servers, ...parties])].filter((slug): slug is string => typeof slug === "string" && slug.length > 0);
}

/**
 * Tell the game host which game files to keep and which to fetch ahead of time.
 * The host replaces its previous list, so a cancelled event needs no cleanup.
 */
export async function syncHostCacheSchedule(now = new Date()): Promise<{ holds: number; subscribers: number; sent: boolean }> {
  await dbConnect();
  const events = await PlatformEvent.find({
    status: { $in: ["published", "registration_open", "registration_closed", "live"] },
    startsAt: { $lte: new Date(+now + EVENT_LEAD) },
    $or: [{ endsAt: { $gt: now } }, { endsAt: null, startsAt: { $gt: new Date(+now - 2 * HOUR) } }],
  })
    .select("eventType hostType hostingMode gameSlug additionalGames startsAt endsAt")
    .lean();
  const holds = cacheHoldsForEvents(events, now);
  const subscribers = await subscriberGames(now);
  return { holds: holds.length, subscribers: subscribers.length, sent: await updateHostCacheSchedule({ holds, subscribers }) };
}
