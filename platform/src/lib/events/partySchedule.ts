import { Types } from "mongoose";
import { PUBLIC_LISTABLE_STATUSES } from "./types";

export type ScheduledParty = {
  id: string;
  title: string;
  gameSlug: string | null;
  editionSlug?: string | null;
  startsAt: string;
  endsAt: string;
  mine: boolean;
  live: boolean;
};
export type PartySchedule = { events: ScheduledParty[]; next: string | null };

export function parseScheduleCursor(value: string) {
  const match = /^(\d{1,15})\.([0-9a-f]{24})$/.exec(value);
  if (!match) return null;
  return { startsAt: new Date(Number(match[1])), id: new Types.ObjectId(match[2]) };
}

export function scheduledPartyFilter(
  now: Date, user: Types.ObjectId | null, rsvps: Types.ObjectId[],
  cursor: ReturnType<typeof parseScheduleCursor>
) {
  // Match the event detail permission check. A legacy creator is only the
  // organizer when no explicit organizer exists. Never accept viewer IDs from query parameters.
  const access = [
    { visibility: "public" },
    ...(user ? [
      { organizerId: user },
      { organizerId: null, createdBy: user },
      { _id: { $in: rsvps } },
    ] : []),
  ];
  return {
    eventType: "party",
    status: { $in: PUBLIC_LISTABLE_STATUSES.filter(s => s !== "completed") },
    $and: [
      { $or: access },
      { $or: [
        { endsAt: { $gt: now } },
        { endsAt: null, startsAt: { $gt: new Date(now.getTime() - 2 * 3600_000) } },
      ] },
      ...(cursor ? [{ $or: [
        { startsAt: { $gt: cursor.startsAt } },
        { startsAt: cursor.startsAt, _id: { $gt: cursor.id } },
      ] }] : []),
    ],
  };
}
