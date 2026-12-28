import { getServerSession } from "next-auth/next";
import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { Types } from "mongoose";
import { filterDiscoverableBySlug } from "@/lib/access/discover";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/db";
import { parseScheduleCursor, scheduledPartyFilter, type ScheduledParty } from "@/lib/events/partySchedule";
import { defaultEndsAt } from "@/lib/events/time";
import { userFromLauncherBearer } from "@/lib/library";
import EventRsvp from "@/lib/models/EventRsvp";
import PlatformEvent from "@/lib/models/PlatformEvent";

const headers = { "Cache-Control": "private, no-store" };
const pageSize = 25;

export async function GET(request: Request) {
  const after = new URL(request.url).searchParams.get("after");
  const cursor = after ? parseScheduleCursor(after) : null;
  if (after && !cursor) return NextResponse.json({ error: "Invalid cursor" }, { status: 400, headers });
  const session = await getServerSession(authOptions);
  const viewer = session?.user?.id || (await userFromLauncherBearer(request))?._id?.toString();
  const user = viewer ? new Types.ObjectId(viewer) : null;
  try {
    await dbConnect();
    const rsvps = user ? await EventRsvp.distinct("eventId", {
      userId: user, status: { $in: ["going", "maybe"] },
    }) : [];
    const attending = new Set(rsvps.map(String));
    const now = new Date();
    const rows = await PlatformEvent.find(scheduledPartyFilter(now, user, rsvps, cursor))
      .select("_id title gameSlug editionSlug organizerId createdBy startsAt endsAt status")
      .sort({ startsAt: 1, _id: 1 }).limit(pageSize + 1).lean();
    const page = rows.slice(0, pageSize);
    const last = page.at(-1);
    const next = last && rows.length > pageSize ? last.startsAt.getTime() + "." + last._id : null;
    const events = page.map((row): ScheduledParty => ({
      id: String(row._id), title: row.title, gameSlug: row.gameSlug || null, editionSlug: row.editionSlug || null,
      startsAt: row.startsAt.toISOString(),
      endsAt: (row.endsAt ?? defaultEndsAt(row.startsAt)).toISOString(),
      live: row.status === "live" || row.startsAt <= now,
      mine: Boolean(viewer && (String(row.organizerId ?? row.createdBy) === viewer || attending.has(String(row._id)))),
    }));
    // Discovery preferences only apply to suggestions, never hide a commitment.
    const visible = await filterDiscoverableBySlug(events, event => event.mine ? null : event.gameSlug);
    return NextResponse.json({ events: visible, next }, { headers });
  } catch (error) {
    unstable_rethrow(error);
    console.error("Party schedule unavailable", error);
    return NextResponse.json({ error: "Schedule unavailable" }, { status: 503, headers });
  }
}
