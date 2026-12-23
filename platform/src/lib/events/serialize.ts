import type { Types } from "mongoose";
import { defaultEndsAt, formatEventWhen } from "@/lib/events/time";
import { deriveEventStatus, type EventGame, type EventStatus, type EventType } from "@/lib/events/types";
import type { RsvpCounts } from "@/lib/events/rsvpCounts";
import { SITE_URL } from "@/lib/site";

function eventCoverUrl(pathOrUrl?: string | null): string | null {
  const value = String(pathOrUrl || "").trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith("//")) return `https:${value}`;
  return `${SITE_URL}${value.startsWith("/") ? value : `/${value}`}`;
}

export type SerializedEvent = {
  id: string;
  title: string;
  description: string;
  eventType: EventType;
  gameSlug: string | null;
  coverImage: string | null;
  editionSlug: string | null;
  additionalGames: EventGame[];
  modSlugs: string[];
  recommendedModSlugs: string[];
  organizerId: string | null;
  hostType: string;
  startsAt: string;
  endsAt: string | null;
  timezone: string;
  registrationDeadline: string | null;
  maxParticipants: number | null;
  status: EventStatus;
  visibility: string;
  featured: boolean;
  discordInviteUrl: string | null;
  publishedAt: string | null;
  createdAt: string | null;
  when: { dateLine: string; timeLine: string; rangeLine: string };
  counts?: RsvpCounts;
};

type EventLike = {
  _id: Types.ObjectId | string;
  title: string;
  description: string;
  eventType?: string | null;
  gameSlug?: string | null;
  coverImage?: string | null;
  editionSlug?: string | null;
  additionalGames?: Array<{ gameSlug: string; editionSlug?: string | null }> | null;
  modSlugs?: string[] | null;
  recommendedModSlugs?: string[] | null;
  organizerId?: Types.ObjectId | string | null;
  createdBy?: Types.ObjectId | string | null;
  hostType?: string | null;
  startsAt: Date | string;
  endsAt?: Date | string | null;
  managedCampaign?: boolean;
  timezone?: string | null;
  registrationDeadline?: Date | string | null;
  maxParticipants?: number | null;
  status?: string | null;
  visibility?: string | null;
  featured?: boolean | null;
  discordInviteUrl?: string | null;
  publishedAt?: Date | string | null;
  createdAt?: Date | string | null;
};

export function serializeEvent(
  e: EventLike,
  counts?: RsvpCounts,
  fallbackCover?: string | null
): SerializedEvent {
  const startsAt = new Date(e.startsAt);
  const endsAt = e.endsAt ? new Date(e.endsAt) : defaultEndsAt(startsAt);
  const rawStatus = (e.status || "registration_open") as EventStatus;
  // Managed campaigns finish when the last result arrives, even weeks after creation.
  const managed = e.eventType === "campaign" && e.managedCampaign;
  const status = managed ? rawStatus : deriveEventStatus({
    status: rawStatus,
    startsAt,
    endsAt,
    registrationDeadline: e.registrationDeadline
      ? new Date(e.registrationDeadline)
      : null,
  });
  const timezone = e.timezone || "";
  const when = managed && !e.endsAt
    ? { dateLine: "Play at your own pace", timeLine: "", rangeLine: "" }
    : formatEventWhen(startsAt, { endsAt });

  return {
    id: String(e._id),
    title: e.title,
    description: e.description || "",
    eventType: (e.eventType || "party") as EventType,
    gameSlug: e.gameSlug || null,
    coverImage: eventCoverUrl(e.coverImage || fallbackCover),
    editionSlug: e.editionSlug || null,
    additionalGames: (e.additionalGames || []).map((game) => ({ gameSlug: game.gameSlug, editionSlug: game.editionSlug || null })),
    modSlugs: e.modSlugs || [],
    recommendedModSlugs: e.recommendedModSlugs || [],
    organizerId: e.organizerId
      ? String(e.organizerId)
      : e.createdBy
        ? String(e.createdBy)
        : null,
    hostType: e.hostType || "playbound",
    startsAt: startsAt.toISOString(),
    endsAt: managed && !e.endsAt ? null : endsAt.toISOString(),
    timezone,
    registrationDeadline: e.registrationDeadline
      ? new Date(e.registrationDeadline).toISOString()
      : null,
    maxParticipants: e.maxParticipants ?? null,
    status,
    visibility: e.visibility || "public",
    featured: Boolean(e.featured),
    discordInviteUrl: e.discordInviteUrl || null,
    publishedAt: e.publishedAt ? new Date(e.publishedAt).toISOString() : null,
    createdAt: e.createdAt ? new Date(e.createdAt).toISOString() : null,
    when,
    ...(counts ? { counts } : {}),
  };
}
