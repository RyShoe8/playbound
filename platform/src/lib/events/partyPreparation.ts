import { Types } from "mongoose";
import EventRsvp from "@/lib/models/EventRsvp";
import PlatformEvent from "@/lib/models/PlatformEvent";
import type { Game } from "@/lib/data/types";
import { isPcInstallCandidate } from "@/lib/launcherInstall";
import { isBaseEditionSlug } from "@/lib/playTogether/editionMatch";
import { experienceRollout } from "@/lib/experienceRollout";
import { PUBLIC_LISTABLE_STATUSES } from "./types";
import { defaultEndsAt } from "./time";

type Plan = {
  _id: unknown;
  eventType?: string | null;
  startsAt: Date;
  endsAt?: Date | null;
  status: string;
  gameSlug?: string | null;
  editionSlug?: string | null;
  organizerId?: unknown;
  createdBy?: unknown;
};
const openStatuses = PUBLIC_LISTABLE_STATUSES.filter((s) => s !== "completed");
const slug = /^[a-z0-9][a-z0-9-]{0,119}$/;
const horizon = 6 * 3600_000;

// Query commitments directly. Trimming the public feed to the first page
// before checking attendance can hide the member's own unlisted party.
export async function nextCommitment(viewer: string, now = new Date()) {
  if (!experienceRollout().plans || !Types.ObjectId.isValid(viewer)) return null;
  const user = new Types.ObjectId(viewer);
  const going = await EventRsvp.distinct("eventId", { userId: user, status: "going" });
  const row = await PlatformEvent.findOne({
    eventType: "party",
    status: { $in: openStatuses },
    startsAt: { $lte: new Date(+now + horizon) },
    $and: [
      { $or: [{ organizerId: user }, { organizerId: null, createdBy: user }, { _id: { $in: going } }] },
      { $or: [{ endsAt: { $gt: now } }, { endsAt: null, startsAt: { $gt: new Date(+now - 7200000) } }] },
    ],
  })
    .select("title startsAt endsAt gameSlug editionSlug")
    .sort({ startsAt: 1, _id: 1 })
    .lean();
  if (!row) return null;
  return {
    id: String(row._id),
    title: row.title,
    gameSlug: row.gameSlug || null,
    editionSlug: row.editionSlug || null,
    startsAt: row.startsAt.toISOString(),
    endsAt: (row.endsAt ?? defaultEndsAt(row.startsAt)).toISOString(),
  };
}

// Preparation is an explicit, view-only request. A new RSVP, cancellation,
// reschedule or different edition invalidates an outstanding request.
export async function preparationFor(
  event: Plan,
  viewer: string | undefined,
  going: boolean,
  game: Game | null | undefined,
  now = new Date(),
) {
  if (
    !experienceRollout().plans ||
    !viewer ||
    event.eventType !== "party" ||
    !(event.startsAt > now) ||
    !openStatuses.some((status) => status === event.status) ||
    event.status === "live" ||
    (!going && String(event.organizerId ?? event.createdBy) !== viewer) ||
    !game ||
    game.slug !== event.gameSlug ||
    !slug.test(game.slug) ||
    game.playboundSupported === false ||
    !isPcInstallCandidate(game)
  )
    return null;
  const editionSlug = isBaseEditionSlug(event.editionSlug) ? undefined : event.editionSlug!;
  let title = game.title;
  let systems = game.platforms;
  if (editionSlug) {
    if (!slug.test(editionSlug)) return null;
    const { getEditionBySlug } = await import("@/lib/editions");
    const edition = await getEditionBySlug(game, editionSlug);
    if (
      !edition ||
      edition.slug !== editionSlug ||
      edition.visibility !== "public" ||
      edition.status !== "active" ||
      edition.installMethod === "browser"
    )
      return null;
    if (edition.platforms?.length) systems = edition.platforms;
    title += " · " + edition.name;
  }
  const platforms = systems.filter((p) => /windows|macos|linux/i.test(p));
  if (!platforms.length) return null;
  return {
    title,
    platforms,
    target: {
      gameSlug: game.slug,
      editionSlug,
      eventId: String(event._id),
      eventStartsAt: event.startsAt.toISOString(),
    },
  };
}

export type PreparedGame = NonNullable<Awaited<ReturnType<typeof preparationFor>>>;
export async function confirmPreparation(
  viewer: string,
  target: {
    eventId: string;
    eventStartsAt?: string | null;
    gameSlug?: string | null;
    editionSlug?: string | null;
  },
  now = new Date(),
) {
  const event = await PlatformEvent.findById(target.eventId)
    .select("eventType startsAt endsAt status gameSlug editionSlug organizerId createdBy")
    .lean();
  if (
    !event ||
    !event.gameSlug ||
    event.gameSlug !== target.gameSlug ||
    event.startsAt.toISOString() !== target.eventStartsAt
  )
    return null;
  const { getGame } = await import("@/lib/catalog");
  const [game, going] = await Promise.all([
    getGame(event.gameSlug),
    EventRsvp.exists({ userId: viewer, eventId: event._id, status: "going" }),
  ]);
  const result = await preparationFor(event, viewer, !!going, game, now);
  return result && result.target.editionSlug === (target.editionSlug || undefined) ? result : null;
}
