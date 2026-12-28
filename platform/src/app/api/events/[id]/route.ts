import { preparationFor } from "@/lib/events/partyPreparation";
import {eventUsesPartyVoice} from "@/lib/playTogether/mediaConfig";
import { includesValorant, valorantSetupProblem } from "@/lib/events/tournamentRules";
import { competitionView } from "@/lib/events/competition";
import { currentCampaign } from "@/lib/events/campaignStore";
import { campaignArtwork } from "@/lib/events/campaignTemplates";
import { campaignSummary } from "@/lib/events/campaign";
import Party from "@/lib/models/Party";
import { canOpenScheduled } from "@/lib/events/scheduled";
import { inPreview } from "@/lib/preview";
import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { Types } from "mongoose";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { canViewAdmin } from "@/lib/adminAccess";
import dbConnect from "@/lib/db";
import {syncEventBooking} from "@/lib/events/hosting";
import PlatformEvent from "@/lib/models/PlatformEvent";
import EventRsvp from "@/lib/models/EventRsvp";
import Notification from "@/lib/models/Notification";
import Friend from "@/lib/models/Friend";
import User from "@/lib/models/User";
import { userFromLauncherBearer } from "@/lib/library";
import { getGame } from "@/lib/catalog";
import { getRsvpCounts } from "@/lib/events/rsvpCounts";
import { serializeEvent } from "@/lib/events/serialize";
import { joinableServerForEvent } from "@/lib/communityHosting/discovery";
import { getEventPresenceAggregates } from "@/lib/events/presenceAgg";
import { syncEventAttendance } from "@/lib/events/attendance";
import { eventDetailsProblem, eventUpdateSchema } from "@/lib/events/service";
import {
  cleanupEventDiscordVoice,
  placeEventDiscordVoice,
  renameEventDiscordVoice,
} from "@/lib/events/discordEventProvision";
import {
  notifyEventCancelled,
  notifyEventTimeChanged,
  notifyEventUpdated,
} from "@/lib/events/notifications";
import { defaultEndsAt } from "@/lib/events/time";
import { EVENT_TYPES, isEventStatus, supportsAdditionalGames } from "@/lib/events/types";
import {
  Tournament,
  TournamentMatch,
  TournamentParticipant,
  TournamentTeam,
} from "@/lib/models/Tournament";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  if (!Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    await dbConnect();
    const event = await PlatformEvent.findOne({ _id: id, eventType: { $in: EVENT_TYPES } }).lean();
    if (!event) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const session = await getServerSession(authOptions);
    const device = session?.user?.id ? null : await userFromLauncherBearer(_req);
    const viewer = session?.user?.id || device?._id?.toString();

    if (event.visibility === "unlisted") {
      const isAdmin = canViewAdmin(session?.user?.role || device?.role);
      const isOrg =
        viewer &&
        (String(event.organizerId || event.createdBy) === viewer);
      if (!isAdmin && !isOrg) {
        if (!viewer) return NextResponse.json({ error: "Not found" }, { status: 404 });
        // An invited launcher player must be able to see the plan before
        // deciding whether to RSVP. This does not grant lobby or PC access.
        const rsvp = await EventRsvp.exists({ eventId: event._id, userId: viewer });
        if (!rsvp) {
          const sender = String(event.organizerId || event.createdBy);
          const invited = event.eventType === "party" && await Notification.exists({
            userId: viewer, type: "friend_message", "meta.senderId": sender,
            dedupeKey: `planned-party:${event._id}`, href: `/events/${event._id}`,
          });
          if (!invited || await Friend.exists({ status: "blocked", $or: [
            { requesterId: sender, recipientId: viewer }, { requesterId: viewer, recipientId: sender },
          ] })) {
            return NextResponse.json({ error: "Not found" }, { status: 404 });
          }
        }
      }
    }

    const [counts, presence, game, hostedServer] = await Promise.all([
      getRsvpCounts(event._id),
      getEventPresenceAggregates({
        eventId: event._id,
        gameSlug: event.gameSlug,
      }),
      event.gameSlug ? getGame(event.gameSlug) : Promise.resolve(null),
      event.hostingMode==="hosted" ? joinableServerForEvent(String(event._id)) : Promise.resolve(null),
    ]);

    let myRsvp: string | null = null;
    if (viewer) {
      const r = await EventRsvp.findOne({
        eventId: event._id,
        userId: viewer,
      }).lean();
      myRsvp = r?.status || null;
    }

    // Soft sync attendance while live
    if (event.status === "live" || new Date() >= new Date(event.startsAt)) {
      void syncEventAttendance(String(event._id));
    }

    let organizer: { id: string; username: string } | null = null;
    const orgId = event.organizerId || event.createdBy;
    if (orgId) {
      const u = await User.findById(orgId).select({ username: 1 }).lean();
      if (u) organizer = { id: String(u._id), username: u.username || "admin" };
    }

    let tournament: Record<string, unknown> | null = null;
    if (event.eventType === "tournament") {
      const t = await Tournament.findOne({ eventId: event._id }).lean();
      if (t) {
        const [participants, matches] = await Promise.all([
          TournamentParticipant.find({ tournamentId: t._id }).lean(),
          TournamentMatch.find({ tournamentId: t._id })
            .sort({ round: 1, matchNumber: 1 })
            .lean(),
        ]);
        tournament = {
          ...(inPreview("party") && {board:await competitionView(event,t,participants,matches,viewer,(session?.user?.role||device?.role)==="admin")}),
          id: String(t._id),
          format: t.format,
          teamSize: t.teamSize,
          checkInRequired: t.checkInRequired,
          bracketGeneratedAt: t.bracketGeneratedAt,
          participants: participants.map((p) => ({
            id: String(p._id),
            userId: p.userId ? String(p.userId) : null,
            teamId: p.teamId ? String(p.teamId) : null,
            seed: p.seed,
            state: p.state,
            checkedInAt: p.checkedInAt,
          })),
          matches: matches.map((m) => ({
            id: String(m._id),
            round: m.round,
            matchNumber: m.matchNumber,
            participantAId: m.participantAId ? String(m.participantAId) : null,
            participantBId: m.participantBId ? String(m.participantBId) : null,
            scheduledAt: m.scheduledAt,
            status: m.status,
            scoreA: m.scoreA,
            scoreB: m.scoreB,
            winnerParticipantId: m.winnerParticipantId
              ? String(m.winnerParticipantId)
              : null,
          })),
        };
      }
    }

    const attended = await EventRsvp.countDocuments({
      eventId: event._id,
      attendedAt: { $ne: null },
    });
    const played = await EventRsvp.countDocuments({
      eventId: event._id,
      playedAt: { $ne: null },
    });

    const story=inPreview("party") && event.eventType==="campaign" ? await currentCampaign(id) : null;
    const summary=story ? campaignSummary(story,viewer) : null;
    return NextResponse.json({
      event: serializeEvent(event, counts, game?.coverImage || null),
      partyVoice:eventUsesPartyVoice(event.eventType),
      preparation:await preparationFor(event,viewer,myRsvp==="going",game).catch(()=>null),
      ...(story && summary && {campaign:summary,
        campaignArt:campaignArtwork(summary.template,game?.screenshots,game?.coverImage),
        canEditStory:!!viewer && viewer===story.organizerId && String(orgId)===viewer && event.status!=="cancelled",sampleCampaign:story.source==="local-demo"}),
      ...(viewer && canOpenScheduled(event, inPreview("party")) && (String(orgId)===viewer || myRsvp==="going")
        ? {lobby:{roomId:(await Party.findOne({ eventId:event._id, tournamentMatchId:null, status:{$ne:"ended"}}).select("_id").lean())?._id?.toString() || null,
          canOpen:String(orgId)===viewer}} : {}),
      game: game
        ? { slug: game.slug, title: game.title, coverImage: game.coverImage || null }
        : null,
      hostedServer,
      myRsvp,
      presence,
      organizer,
      tournament,
      metrics: {
        going: counts.going,
        maybe: counts.maybe,
        attended,
        played,
        attendanceRate: counts.going ? attended / counts.going : null,
        playRate: attended ? played / attended : null,
      },
    }, {headers:{"Cache-Control":"private, no-store"}});
  } catch (err) {
    // Let Next's own control-flow errors through — see unstable_rethrow.
    unstable_rethrow(err);
    console.error("Event detail error:", err);
    return NextResponse.json({ error: "Failed to load event" }, { status: 500 });
  }
}

export async function PATCH(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  if (!Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const session = await getServerSession(authOptions);
  const launcherUser = session?.user?.id ? null : await userFromLauncherBearer(req);
  const currentUserId = session?.user?.id || (launcherUser?._id ? launcherUser._id.toString() : null);
  const isAdmin = session?.user?.role === "admin" || launcherUser?.role === "admin";

  try {
    const body = eventUpdateSchema.parse(await req.json());
    await dbConnect();
    const event = await PlatformEvent.findOne({ _id: id, eventType: { $in: EVENT_TYPES } });
    if (!event) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const isOrganizer = currentUserId && (String(event.organizerId || event.createdBy) === currentUserId);
    if (!isAdmin && !isOrganizer) {
      return NextResponse.json({ error: "Admin or organizer access required" }, { status: 403 });
    }

    if(!isAdmin&&(body.hostingMode==="hosted"||event.hostingMode==="hosted"))return NextResponse.json({error:"Admin only"},{status:403});
    if (body.cancel) {
      if(event.status==="cancelled")return NextResponse.json({success:true});
      event.status = "cancelled";
      await event.save();
      await syncEventBooking(event);
      // Fire-and-forget: notify all going + maybe RSVPs about cancellation.
      void notifyEventCancelled({ eventId: id, eventTitle: event.title });
      return NextResponse.json({ success: true, event: serializeEvent(event.toObject()) });
    }

    const detailsProblem = await eventDetailsProblem({
      gameSlug: body.gameSlug,
      additionalGames: body.additionalGames,
      eventType: body.eventType ?? event.eventType,
      endsAt: body.endsAt !== undefined ? body.endsAt : event.endsAt,
    });
    if (detailsProblem) return NextResponse.json({ error: detailsProblem }, { status: 400 });

    /*
     * Both of these have a Discord side-effect, so the previous values are
     * captured before the assignment and acted on after the save — a rename
     * renames the event's channel, and changing the game moves it into (or
     * back out of) that game's area.
     */
    if(body.hostingMode!==undefined)event.hostingMode=body.hostingMode;
    const wasValorant = event.eventType === "tournament" && includesValorant(event);
    const previousTitle = event.title;
    const previousGameSlug = event.gameSlug || null;
    const previousStartsAt = new Date(event.startsAt).toISOString();
    const previousStatus = event.status;

    if (body.title != null) event.title = body.title;
    if (body.description != null) event.description = body.description;
    if (body.eventType != null) event.eventType = body.eventType;
    if (body.gameSlug !== undefined) event.gameSlug = body.gameSlug;
    if (body.coverImage !== undefined) event.coverImage = body.coverImage || null;
    if (body.editionSlug !== undefined) event.editionSlug = body.editionSlug;
    if (body.additionalGames) event.set("additionalGames", body.additionalGames);
    if (!supportsAdditionalGames(event.eventType) && event.additionalGames?.length) event.set("additionalGames", []);
    if (body.modSlugs) event.modSlugs = body.modSlugs;
    if (body.recommendedModSlugs) event.recommendedModSlugs = body.recommendedModSlugs;
    if (body.startsAt) event.startsAt = new Date(body.startsAt);
    if (body.endsAt !== undefined) {
      event.endsAt = body.endsAt
        ? new Date(body.endsAt)
        : defaultEndsAt(new Date(event.startsAt));
    }
    if (body.timezone) event.timezone = body.timezone;
    if (body.registrationDeadline !== undefined) {
      event.registrationDeadline = body.registrationDeadline
        ? new Date(body.registrationDeadline)
        : null;
    }
    if (body.maxParticipants !== undefined) {
      event.maxParticipants = body.maxParticipants;
    }
    if (event.eventType === "tournament" && includesValorant(event) &&
        (!wasValorant || event.isModified("maxParticipants"))) {
      const tournament = await Tournament.findOne({ eventId: event._id }).select("teamSize bracketGeneratedAt");
      if (!tournament || (!wasValorant && tournament.bracketGeneratedAt)) {
        return NextResponse.json({ error: "Create a new VALORANT tournament before seeding the bracket." }, { status: 409 });
      }
      const problem = valorantSetupProblem(tournament.teamSize, event.maxParticipants);
      if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    }
    if (body.status && isEventStatus(body.status)) {
      event.status = body.status;
      if (body.status !== "draft" && !event.publishedAt) event.publishedAt = new Date();
    }
    if (body.visibility) event.visibility = body.visibility;
    // Same rule as creation: only admins mark an event official or featured.
    if (isAdmin && body.hostType) event.hostType = body.hostType;
    if (isAdmin && body.featured !== undefined) event.featured = body.featured;
    if (body.discordInviteUrl !== undefined) {
      event.discordInviteUrl = body.discordInviteUrl || null;
    }

    if(isAdmin && !["draft","cancelled","completed"].includes(event.status) && ["status","hostingMode","gameSlug","editionSlug","startsAt","endsAt","maxParticipants"].some(k=>event.isModified(k))){
      const problem=await (await import("@/lib/events/hosting")).eventProblem(event,id);
      if(problem)return NextResponse.json({error:problem},{status:409});
    }
    await event.save();
    await syncEventBooking(event);

    // Soft-fails inside, so a Discord outage never fails the event edit.
    if (event.discordVoiceChannelId && !event.discordVoiceCleanedAt) {
      if (event.title !== previousTitle) {
        await renameEventDiscordVoice(event);
      }
      if ((event.gameSlug || null) !== previousGameSlug) {
        await placeEventDiscordVoice(event);
      }
    }

    const counts = await getRsvpCounts(event._id);

    // --- Lifecycle notifications (fire-and-forget) ---
    const eid = String(event._id);
    if (event.status === "cancelled" && previousStatus !== "cancelled") {
      void notifyEventCancelled({ eventId: eid, eventTitle: event.title });
    }
    if (body.startsAt && new Date(body.startsAt).toISOString() !== previousStartsAt) {
      // Reset reminder flags so the new time gets fresh reminders.
      event.set("remindersSent", { h24: false, h1: false, start: false });
      await event.save();
      void notifyEventTimeChanged({ eventId: eid, eventTitle: event.title });
    }
    if (
      (event.gameSlug || null) !== previousGameSlug &&
      event.status !== "cancelled"
    ) {
      void notifyEventUpdated({ eventId: eid, eventTitle: event.title, change: "game" });
    }

    return NextResponse.json({ success: true, event: serializeEvent(event.toObject(), counts) });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 });
    }
    console.error("Event update error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  if (!Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const session = await getServerSession(authOptions);
  const launcherUser = session?.user?.id ? null : await userFromLauncherBearer(req);
  const currentUserId = session?.user?.id || (launcherUser?._id ? launcherUser._id.toString() : null);
  const isAdmin = session?.user?.role === "admin" || launcherUser?.role === "admin";

  if (!currentUserId && !isAdmin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await dbConnect();
    const event = await PlatformEvent.findById(id);
    if (!event) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const isOrganizer = currentUserId && (String(event.organizerId || event.createdBy) === currentUserId);
    if (!isAdmin && !isOrganizer) {
      return NextResponse.json(
        { error: "Forbidden: Only the organizer or admin can delete this event" },
        { status: 403 }
      );
    }

    /*
     * Before the document goes, not after: the channel ids live on it, so a
     * delete-then-clean order would throw away the only record of what to
     * remove and orphan the channel in Discord permanently.
     *
     * Awaited rather than fired off, for the same reason — the request must
     * not return (and the serverless instance freeze) with the call in flight.
     */
    const cleaned = await cleanupEventDiscordVoice(event);
    if (!cleaned) {
      // The event still goes; deleting it must not depend on Discord being up.
      console.error(
        `[events] deleted ${id} but its Discord channels were not removed`,
        {
          voiceChannelId: event.discordVoiceChannelId,
          textChannelId: event.discordTextChannelId,
        }
      );
    }

    // Remove tournament sub-documents before the parent docs go,
    // so we still have the tournament _id to cascade from.
    const tournament = await Tournament.findOne({ eventId: event._id });
    if (tournament) {
      await Promise.all([
        TournamentParticipant.deleteMany({ tournamentId: tournament._id }),
        TournamentTeam.deleteMany({ tournamentId: tournament._id }),
        TournamentMatch.deleteMany({ tournamentId: tournament._id }),
      ]);
      await Tournament.deleteOne({ _id: tournament._id });
    }

    await PlatformEvent.findByIdAndDelete(id);
    await syncEventBooking({...event.toObject(),status:"cancelled"});
    await EventRsvp.deleteMany({ eventId: event._id });

    return NextResponse.json({ success: true, message: "Event removed" });
  } catch (err) {
    console.error("Event deletion error:", err);
    return NextResponse.json({ error: "Failed to delete event" }, { status: 500 });
  }
}
