import { getEditionBySlug } from "@/lib/editions";
import { currentPlan, friendPlanKey } from "./friendPlan";
import { Types } from "mongoose";
import { z } from "zod";
import dbConnect from "@/lib/db";
import PlatformEvent from "@/lib/models/PlatformEvent";
import { getGame } from "@/lib/catalog";
import { supportsMultiplayer } from "@/lib/multiplayer/support";
import { defaultEndsAt } from "@/lib/events/time";
import { Tournament } from "@/lib/models/Tournament";
import {
  EVENT_TYPES,
  EVENT_VISIBILITIES,
  HOST_TYPES,
  MAX_ADDITIONAL_GAMES,
  PUBLIC_LISTABLE_STATUSES,
  isEventStatus,
  supportsAdditionalGames,
} from "@/lib/events/types";
import { getRsvpCountsForEvents } from "@/lib/events/rsvpCounts";
import { includesValorant, VALORANT_TEAM_SIZE, valorantSetupProblem } from "./tournamentRules";
import { serializeEvent } from "@/lib/events/serialize";

export const eventCreateSchema = z.object({
  plannedParty: z.boolean().optional(),
  planRequestId: z.string().uuid().optional(),
  title: z.string().min(3).max(150),
  description: z.string().max(4000).optional().default(""),
  eventType: z.enum(EVENT_TYPES).default("party"),
  gameSlug: z.string().nullable().optional(),
  coverImage: z.string().url().nullable().optional().or(z.literal("")),
  hostingMode:z.enum(["hosted","event"]).optional(),
  editionSlug: z.string().nullable().optional(),
  additionalGames: z
    .array(z.object({ gameSlug: z.string().min(1).max(200), editionSlug: z.string().max(200).nullable().default(null) }))
    .max(MAX_ADDITIONAL_GAMES)
    .optional(),
  modSlugs: z.array(z.string()).optional(),
  recommendedModSlugs: z.array(z.string()).optional(),
  startsAt: z.string().min(1),
  endsAt: z.string().optional().nullable(),
  timezone: z.string().max(80).optional(),
  registrationDeadline: z.string().optional().nullable(),
  maxParticipants: z.number().int().positive().nullable().optional(),
  status: z.string().optional(),
  visibility: z.enum(EVENT_VISIBILITIES).optional(),
  hostType: z.enum(HOST_TYPES).optional(),
  featured: z.boolean().optional(),
  discordInviteUrl: z.string().url().nullable().optional().or(z.literal("")),
  // Tournament extras (optional)
  tournamentFormat: z
    .enum(["single_elim", "double_elim", "round_robin", "ffa"])
    .optional(),
  teamSize: z.number().int().min(1).max(16).optional(),
  checkInRequired: z.boolean().optional(),
});

export const eventUpdateSchema = eventCreateSchema.partial().extend({
  cancel: z.boolean().optional(),
});

export async function validateGameSlug(slug: string | null | undefined) {
  if (!slug) return true;
  const game = await getGame(slug);
  return Boolean(game && supportsMultiplayer(game));
}

/** The first problem with an event's games and dates, or null. */
export async function eventDetailsProblem(event: {
  eventType?: string | null;
  gameSlug?: string | null;
  endsAt?: string | Date | null;
  additionalGames?: Array<{ gameSlug: string }> | null;
}): Promise<string | null> {
  if (event.gameSlug && !(await validateGameSlug(event.gameSlug))) return "Unknown game";
  for (const game of event.additionalGames || []) {
    if (!(await validateGameSlug(game.gameSlug))) return "Unknown game";
  }
  if (event.eventType === "campaign" && !event.endsAt) return "Choose when the campaign ends";
  return null;
}

export async function listPublicEvents(opts?: {
  includePast?: boolean;
  gameSlug?: string | null;
  eventType?: string | null;
  limit?: number;
}) {
  const uri = process.env.MONGODB_URI;
  if (!uri || uri === "[SENSITIVE]" || (!uri.startsWith("mongodb://") && !uri.startsWith("mongodb+srv://"))) {
    return [];
  }
  try {
    await dbConnect();
    const now = new Date();
  const filter: Record<string, unknown> = {
    visibility: { $ne: "unlisted" },
    status: {
      $in: opts?.includePast
        ? [...PUBLIC_LISTABLE_STATUSES, "cancelled"]
        : PUBLIC_LISTABLE_STATUSES.filter((s) => s !== "completed"),
    },
  };
  if (opts?.gameSlug) filter.gameSlug = opts.gameSlug;
  if (opts?.eventType && !EVENT_TYPES.some(type => type === opts.eventType)) return [];
  filter.eventType = opts?.eventType || { $in: EVENT_TYPES };
  if (!opts?.includePast) {
    // Still-active or upcoming (allow live window slightly after endsAt is missing)
    filter.$or = [
      { endsAt: { $gte: now } },
      { endsAt: null, startsAt: { $gte: new Date(now.getTime() - 6 * 3600_000) } },
      { status: "live" },
    ];
  }

  const events = await PlatformEvent.find(filter)
    .sort({ featured: -1, startsAt: 1 })
    .limit(opts?.limit ?? 50)
    .lean();

  const ids = events.map((e) => e._id as Types.ObjectId);
  const counts = await getRsvpCountsForEvents(ids);

  const gameCoverMap = new Map<string, string | null>();
  const neededSlugs = [
    ...new Set(
      events
        .filter((e) => !e.coverImage && e.gameSlug)
        .map((e) => e.gameSlug!)
    ),
  ];
  if (neededSlugs.length > 0) {
    await Promise.all(
      neededSlugs.map(async (slug) => {
        const g = await getGame(slug);
        if (g?.coverImage) gameCoverMap.set(slug, g.coverImage);
      })
    );
  }

    return events.map((e) =>
      serializeEvent(
        e,
        counts.get(String(e._id)),
        e.gameSlug ? gameCoverMap.get(e.gameSlug) || null : null
      )
    );
  } catch (err) {
    console.error("[events] listPublicEvents failed:", err);
    return [];
  }
}

export async function createPlatformEvent(
  body: z.infer<typeof eventCreateSchema>,
  organizerId: string
) {
  if (body.plannedParty && body.editionSlug) {
    const game = body.gameSlug && await getGame(body.gameSlug);
    const build = game && await getEditionBySlug(game, body.editionSlug);
    if (!game || !build || build.slug !== body.editionSlug || build.status !== "active" ||
        build.visibility !== "public" || !supportsMultiplayer({ ...game, editions: [build] })) {
      throw Object.assign(new Error("Choose an available multiplayer edition."), { status: 400 });
    }
  }
  const problem = await eventDetailsProblem(body.plannedParty && body.editionSlug ? {...body, gameSlug:null} : body);
  if (problem) throw Object.assign(new Error(problem), { status: 400 });
  const valorant = body.eventType === "tournament" && includesValorant(body);
  const teamSize = body.teamSize ?? (valorant ? VALORANT_TEAM_SIZE : 1);
  if (valorant) {
    const setupProblem = valorantSetupProblem(teamSize, body.maxParticipants);
    if (setupProblem) throw Object.assign(new Error(setupProblem), { status: 400 });
  }
  const startsAt = new Date(body.startsAt);
  if (Number.isNaN(startsAt.getTime())) {
    throw Object.assign(new Error("Invalid startsAt"), { status: 400 });
  }
  const endsAt = body.endsAt ? new Date(body.endsAt) : defaultEndsAt(startsAt);
  const status =
    body.status && isEventStatus(body.status) ? body.status : "registration_open";

  await dbConnect();
  const fields = {
    title: body.title,
    description: body.description || "",
    eventType: body.eventType || EVENT_TYPES[0],
    gameSlug: body.gameSlug || null,
    coverImage: body.coverImage || null,
    hostingMode:body.hostingMode||"event",
    editionSlug: body.editionSlug || null,
    additionalGames: supportsAdditionalGames(body.eventType) ? body.additionalGames || [] : [],
    modSlugs: body.modSlugs || [],
    recommendedModSlugs: body.recommendedModSlugs || [],
    organizerId,
    createdBy: organizerId,
    hostType: body.hostType || "playbound",
    startsAt,
    endsAt,
    timezone: body.timezone || "America/New_York",
    registrationDeadline: body.registrationDeadline
      ? new Date(body.registrationDeadline)
      : null,
    maxParticipants: body.maxParticipants ?? null,
    status,
    visibility: body.visibility || "public",
    featured: Boolean(body.featured),
    discordInviteUrl: body.discordInviteUrl || null,
    publishedAt: status === "draft" ? null : new Date(),
  };
  let doc;
  if (body.plannedParty) {
    const ahead = startsAt.getTime() - Date.now();
    if (body.eventType !== "party" || body.visibility !== "unlisted" || ahead <= 0 || ahead > 6 * 3600_000) {
      throw Object.assign(new Error("Choose a party time in the next six hours."), { status: 400 });
    }
    if (!(endsAt > startsAt) || !PUBLIC_LISTABLE_STATUSES.includes(status) || status === "completed" || status === "live")
      throw Object.assign(new Error("Review the planned party time and status."), { status: 400 });
    const scheduleKey = friendPlanKey(organizerId, body.planRequestId, fields);
    // A retry matches the original plan only. A reused key with different
    // details hits the existing unique index instead of returning the wrong room.
    const filter = { scheduleKey, ...currentPlan(organizerId, fields) };
    try {
      doc = await PlatformEvent.findOneAndUpdate(filter, { $setOnInsert: { ...fields, scheduleKey } },
        { upsert: true, returnDocument: "after", runValidators: true });
    } catch (error) {
      if ((error as {code?:number}).code !== 11000) throw error;
      doc = await PlatformEvent.findOne(filter);
    }
    if (!doc) throw Object.assign(new Error("This plan changed or was cancelled. Review it before inviting."), { status: 409 });
  } else {
    doc = await PlatformEvent.create(fields);
  }

  // Auto-create the Tournament doc so callers outside the API route
  // (admin scripts, future mobile API) don't silently miss it.
  if ((body.eventType || EVENT_TYPES[0]) === "tournament") {
    await Tournament.create({
      eventId: doc._id,
      format: body.tournamentFormat || "single_elim",
      teamSize,
      checkInRequired: body.checkInRequired !== false,
    });
  }

  return doc;
}
