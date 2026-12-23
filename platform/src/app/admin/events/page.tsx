import { EVENT_TYPES } from "@/lib/events/types";
import { canWriteAdmin, canViewAdmin } from "@/lib/adminAccess";
import Link from "next/link";
import { eventInventory } from "@/lib/events/hosting";
import { validTimezone } from "@/lib/events/time";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/db";
import PlatformEvent from "@/lib/models/PlatformEvent";
import CapacityReservation from "@/lib/models/CapacityReservation";
import CommunityServer from "@/lib/models/CommunityServer";
import { getRsvpCountsForEvents } from "@/lib/events/rsvpCounts";
import { serializeEvent } from "@/lib/events/serialize";
import { CampaignManagement } from "@/components/events/CampaignManagement";
import { campaignAvailability } from "@/lib/events/campaignAvailability.server";
import { AdminEventsTable } from "@/components/events/AdminEventsTable";

export default async function AdminEventsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  await connection();
  const session = await getServerSession(authOptions);
  if (!canViewAdmin(session?.user?.role)) redirect("/");
  await dbConnect();
  const canManage = canWriteAdmin(session?.user?.role);
  const params = Object.fromEntries(
    Object.entries(await searchParams).filter(
      ([, value]) => typeof value === "string",
    ),
  );
  const { q = "", view = "upcoming", hosting = "", date = "" } = params;
  const page = Math.max(
    1,
    Math.min(100000, Math.floor(Number(params.page) || 1)),
  );
  const now = new Date(),
    size = 25;
  const currentTypes = { eventType: { $in: EVENT_TYPES } };
  const query: Record<string, unknown>[] = [currentTypes];
  const upcoming = {
    ...currentTypes,
    status: { $nin: ["cancelled", "draft", "completed"] },
    $or: [
      { endsAt: { $gte: now } },
      { endsAt: null, startsAt: { $gte: new Date(+now - 7200000) } },
    ],
  };
  if (view === "upcoming" || view === "attention") query.push(upcoming);
  if (view === "draft" || view === "cancelled") query.push({ status: view });
  if (view === "past")
    query.push({
      status: { $nin: ["draft", "cancelled"] },
      $or: [
        { status: "completed" },
        { endsAt: { $lt: now, $ne: null } },
        { endsAt: null, startsAt: { $lt: new Date(+now - 7200000) } },
      ],
    });
  if (q.trim()) {
    const pattern = new RegExp(
      q
        .trim()
        .slice(0, 100)
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "i",
    );
    query.push({
      $or: ["title", "gameSlug", "editionSlug"].map((field) => ({
        [field]: pattern,
      })),
    });
  }
  if (date && Number.isFinite(Date.parse(date)))
    query.push({
      startsAt: {
        $gte: new Date(date),
        $lt: new Date(Date.parse(date) + 86400000),
      },
    });
  const reservations = await CapacityReservation.find({
    state: { $in: ["active", "planned", "missed"] },
    protectedUntil: { $gte: now },
  })
    .select(
      "eventId profileKey state communityServerId decisionReason warmupAt",
    )
    .lean();
  const hostedOptions = new Map(
    (await eventInventory()).choices.map((c) => [c.key, c]),
  );
  const issues = new Map<string, string>();
  const bookedEvents = await PlatformEvent.find({
    ...currentTypes,
    _id: { $in: reservations.map((r) => r.eventId) },
  })
    .select("hostingMode gameSlug editionSlug maxParticipants")
    .lean();
  for (const event of bookedEvents) {
    const reservation = reservations.find(
      (r) => String(r.eventId) === String(event._id),
    );
    if (!reservation) continue;
    const key = event.gameSlug + ":" + (event.editionSlug || "base");
    const option = hostedOptions.get(key);
    const reason =
      event.hostingMode === "event"
        ? "Unexpected reservation"
        : key !== reservation.profileKey
          ? "Game changed"
          : !option?.hosted
            ? option?.reason || "Check game or edition"
            : event.maxParticipants && event.maxParticipants > option.max
              ? "Check player limit"
              : null;
    if (reason) issues.set(String(event._id), reason);
  }
  const ids = reservations.map((r) => r.eventId);
  const hosted = {
    $or: [{ hostingMode: "hosted" }, { hostingMode: null, _id: { $in: ids } }],
  };
  if (hosting === "hosted") query.push(hosted);
  if (hosting === "event") query.push({ $nor: [hosted] });
  if (view === "attention")
    query.push({
      $or: [
        { hostingMode: "hosted", _id: { $nin: ids } },
        {
          _id: {
            $in: reservations
              .filter(
                (r) =>
                  r.state === "missed" ||
                  r.decisionReason ||
                  issues.has(String(r.eventId)),
              )
              .map((r) => r.eventId),
          },
        },
      ],
    });
  const filter = query.length ? { $and: query } : {};
  const [docs, total, next, servers] = await Promise.all([
    PlatformEvent.find(filter)
      .sort({
        startsAt: view === "past" || view === "cancelled" ? -1 : 1,
        _id: 1,
      })
      .skip((page - 1) * size)
      .limit(size)
      .lean(),
    PlatformEvent.countDocuments(filter),
    PlatformEvent.findOne({ ...upcoming, startsAt: { $gte: now } })
      .sort({ startsAt: 1 })
      .select("title startsAt timezone hostingMode gameSlug editionSlug")
      .lean(),
    CommunityServer.find({
      _id: {
        $in: reservations.map((r) => r.communityServerId).filter(Boolean),
      },
    })
      .select(
        "linkedEventId profileKey runtimeState health playerCountCheckedAt",
      )
      .lean(),
  ]);
  const counts = await getRsvpCountsForEvents(docs.map((d) => d._id));
  const state = (d: {
    _id: unknown;
    gameSlug?: string | null;
    editionSlug?: string | null;
    hostingMode?: string | null;
    status?: string;
    endsAt?: Date | null;
  }) => {
    const r = reservations.find((r) => String(r.eventId) === String(d._id));
    if (
      d.status === "cancelled" ||
      d.status === "completed" ||
      (d.endsAt && d.endsAt < now)
    )
      return "Ended";
    const issue = issues.get(String(d._id));
    if (issue) return "Needs attention · " + issue;
    if (!r)
      return d.hostingMode === "hosted" ? "Reservation pending" : "Event only";
    if (r.profileKey !== d.gameSlug + ":" + (d.editionSlug || "base"))
      return "Needs attention · game changed";
    if (r.decisionReason)
      return r.decisionReason.replaceAll("_", " ").toLowerCase();
    const server = servers.find(
      (s) => String(s._id) === String(r.communityServerId),
    );
    if (
      server?.runtimeState === "running" &&
      String(server.linkedEventId) === String(d._id) &&
      server.profileKey === r.profileKey &&
      server.health === "healthy" &&
      server.playerCountCheckedAt &&
      +now - Number(server.playerCountCheckedAt) < 1800000
    )
      return "Live";
    return r.state === "missed"
      ? "Needs attention"
      : r.warmupAt <= now
        ? "Starting"
        : "Reserved";
  };
  const events = docs.map((d) => ({
    ...serializeEvent(d, counts.get(String(d._id))),
    rawStatus: d.status,
    hostingStatus: state(d),
  }));
  const href = (n: number) =>
    "?" + new URLSearchParams({ view, q, hosting, date, page: String(n) });
  return (
    <div className="space-y-5 p-4 lg:p-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold">Events</h1>
        {canManage && (
          <Link
            className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
            href="/admin/events/new"
          >
            New event
          </Link>
        )}
      </div>
      <CampaignManagement initial={await campaignAvailability()} canManage={canManage} />
      {next && (
        <div className="flex flex-wrap justify-between gap-2 rounded-xl border border-border bg-card p-4">
          <strong>Next · {next.title}</strong>
          <span>
            {next.startsAt.toLocaleString("en-US", {
              timeZone: validTimezone(next.timezone || "UTC")
                ? next.timezone || "UTC"
                : "UTC",
              timeZoneName: "short",
            })}{" "}
            · {state(next)}
          </span>
        </div>
      )}

      <form className="flex flex-wrap gap-2 text-sm [&_input]:rounded-lg [&_input]:border [&_input]:bg-background [&_input]:p-2 [&_select]:rounded-lg [&_select]:border [&_select]:bg-background [&_select]:p-2">
        <input
          className="grow"
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Search events, games or editions"
          aria-label="Search events"
        />
        <select name="view" aria-label="Event view" defaultValue={view}>
          {Object.entries({
            upcoming: "Live and upcoming",
            draft: "Drafts",
            past: "Past",
            cancelled: "Cancelled",
            attention: "Needs attention",
            all: "All events",
          }).map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
        <select name="hosting" defaultValue={hosting} aria-label="Hosting">
          <option value="">All hosting</option>
          <option value="hosted">PlayBound hosted</option>
          <option value="event">Event only</option>
        </select>
        <input
          name="date"
          type="date"
          aria-label="Start date UTC"
          title="Start date UTC"
          defaultValue={date}
        />
        <button className="rounded-lg bg-secondary px-4 font-semibold">
          Filter
        </button>
      </form>
      <AdminEventsTable events={events} canManage={canManage} />
      <nav className="flex justify-end gap-4 text-sm">
        <span className="mr-auto">
          {total} events · Page {page}
        </span>
        {page > 1 && <Link href={href(page - 1)}>← Previous</Link>}
        {total > page * size && <Link href={href(page + 1)}>Next →</Link>}
      </nav>
    </div>
  );
}
