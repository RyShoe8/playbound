import dbConnect from "@/lib/db";
import EventRsvp from "@/lib/models/EventRsvp";
import PlatformEvent from "@/lib/models/PlatformEvent";
import {
  Tournament,
  TournamentParticipant,
} from "@/lib/models/Tournament";
import {
  EVENT_TYPES,
  canRsvp,
  deriveEventStatus,
  isRsvpStatus,
  type RsvpStatus,
} from "@/lib/events/types";
import { defaultEndsAt } from "@/lib/events/time";
import { getRsvpCounts } from "@/lib/events/rsvpCounts";

export type SetRsvpResult =
  | { ok: true; status: RsvpStatus; counts: Awaited<ReturnType<typeof getRsvpCounts>> }
  | { ok: false; error: string; code: number };

export async function setEventRsvp(opts: {
  eventId: string;
  userId: string;
  status: string;
}): Promise<SetRsvpResult> {
  if (!isRsvpStatus(opts.status)) {
    return { ok: false, error: "Invalid RSVP status", code: 400 };
  }

  await dbConnect();
  const event = await PlatformEvent.findOne({ _id: opts.eventId, eventType: { $in: EVENT_TYPES } });
  if (!event) return { ok: false, error: "Event not found", code: 404 };

  const endsAt = event.endsAt || defaultEndsAt(new Date(event.startsAt));
  const status = deriveEventStatus({
    status: event.status as Parameters<typeof deriveEventStatus>[0]["status"],
    startsAt: new Date(event.startsAt),
    endsAt: new Date(endsAt),
    registrationDeadline: event.registrationDeadline,
  });

  if (status === "cancelled") {
    return { ok: false, error: "Event is cancelled", code: 400 };
  }
  if (status === "completed") {
    return { ok: false, error: "Event has ended", code: 400 };
  }
  if (!canRsvp(status)) {
    return { ok: false, error: "RSVP is closed for this event", code: 400 };
  }

  // Campaign membership is bound to the roster checked by the match reader.
  if (event.eventType === "campaign") {
    return {ok:false,error:"Teams are set for this campaign.",code:400};
  }
  if (event.eventType === "tournament" && await Tournament.exists({ eventId:event._id, bracketGeneratedAt:{$ne:null} })) {
    return {ok:false,error:"The bracket is locked. Ask the organizer about a substitution.",code:400};
  }

  const existing = await EventRsvp.findOne({
    eventId: event._id,
    userId: opts.userId,
  });

  if (opts.status === "going") {
    const deadline = event.registrationDeadline
      ? new Date(event.registrationDeadline)
      : new Date(event.startsAt);
    if (new Date() > deadline && existing?.status !== "going") {
      return { ok: false, error: "Registration deadline has passed", code: 400 };
    }
    // Optimistic upsert → verify capacity, roll back if exceeded.
    // This narrows the race window to effectively zero compared to the
    // previous read-count → upsert pattern, without requiring transactions.
    if (event.maxParticipants) {
      const alreadyGoing = existing?.status === "going";
      if (!alreadyGoing) {
        // Tentatively set the RSVP to "going"
        await EventRsvp.findOneAndUpdate(
          { eventId: event._id, userId: opts.userId },
          {
            $set: { status: "going" },
            $setOnInsert: { eventId: event._id, userId: opts.userId },
          },
          { upsert: true }
        );
        // Now atomically count — if we just pushed past the cap, roll back.
        const goingNow = await EventRsvp.countDocuments({
          eventId: event._id,
          status: "going",
        });
        if (goingNow > event.maxParticipants) {
          // Roll back: revert to previous status or delete if brand new
          if (existing) {
            await EventRsvp.updateOne(
              { eventId: event._id, userId: opts.userId },
              { $set: { status: existing.status } }
            );
          } else {
            await EventRsvp.deleteOne({ eventId: event._id, userId: opts.userId });
          }
          return { ok: false, error: "Event is at capacity", code: 409 };
        }
        // Already upserted above — skip the generic upsert below.
      } else {
        // Already going; the generic upsert below is a no-op re-set.
        await EventRsvp.findOneAndUpdate(
          { eventId: event._id, userId: opts.userId },
          {
            $set: { status: opts.status },
            $setOnInsert: { eventId: event._id, userId: opts.userId },
          },
          { upsert: true, returnDocument: "after" }
        );
      }
    } else {
      await EventRsvp.findOneAndUpdate(
        { eventId: event._id, userId: opts.userId },
        {
          $set: { status: opts.status },
          $setOnInsert: { eventId: event._id, userId: opts.userId },
        },
        { upsert: true, returnDocument: "after" }
      );
    }
  } else {
    await EventRsvp.findOneAndUpdate(
      { eventId: event._id, userId: opts.userId },
      {
        $set: { status: opts.status },
        $setOnInsert: { eventId: event._id, userId: opts.userId },
      },
      { upsert: true, returnDocument: "after" }
    );
  }

  // Tournament: keep participant row in sync with going RSVP.
  if (event.eventType === "tournament") {
    const tournament = await Tournament.findOne({ eventId: event._id });
    if (tournament) {
      if (opts.status === "going") {
        await TournamentParticipant.findOneAndUpdate(
          { tournamentId: tournament._id, userId: opts.userId },
          {
            $setOnInsert: {
              tournamentId: tournament._id,
              userId: opts.userId,
              state: "registered",
            },
          },
          { upsert: true }
        );
      } else {
        const { leaveTeam } = await import("@/lib/events/teams");
        await leaveTeam({ tournamentId: tournament._id, userId: opts.userId }).catch(
          () => null
        );
        await TournamentParticipant.deleteOne({
          tournamentId: tournament._id,
          userId: opts.userId,
          state: { $in: ["registered", "checked_in"] },
        });
      }
    }
  }

  const counts = await getRsvpCounts(event._id);
  return { ok: true, status: opts.status, counts };
}
