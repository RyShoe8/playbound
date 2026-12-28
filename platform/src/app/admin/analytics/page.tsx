import { AnalyticsReport, type Options } from "@/components/admin/AnalyticsReport";
import Link from "next/link";
import { connection } from "next/server";
import { cookies } from "next/headers";
import dbConnect from "@/lib/db";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import User from "@/lib/models/User";
import { Types } from "mongoose";
import { formatEventName } from "@/lib/telemetry/eventLabels";
import { ADMIN_TZ_COOKIE, normalizeTimeZone, zonedDateEndExclusive, zonedDateStart } from "@/lib/admin/zonedTime";
import { TimezoneField } from "@/components/admin/AdminTimezone";
import { loadEventNames } from "@/lib/admin/analyticsEventNames";
import { SectionHeader } from "@/components/ui/bits";
import { LocalTime } from "@/components/LocalTime";

type SearchParams = Promise<Options & {
  events?: string;
  event?: string;
  from?: string;
  to?: string;
  tz?: string;
  includeBots?: string;
}>;

interface TelemetryDoc {
  _id: unknown;
  event: string;
  userId?: string | null;
  username?: string | null;
  sessionId?: string | null;
  url?: string | null;
  country?: string | null;
  browser?: string | null;
  os?: string | null;
  device?: string | null;
  isBot?: boolean;
  createdAt?: Date | string | null;
  properties?: Record<string, unknown>;
}

async function loadAnalytics(filters: {
  event?: string;
  from?: string;
  to?: string;
  includeBots?: boolean;
  tz: string;
}) {
  await dbConnect();

  const botCondition = filters.includeBots ? {} : { isBot: { $ne: true } };
  const recentFilter: Record<string, unknown> = { ...botCondition };
  if (filters.event) recentFilter.event = filters.event;
  /*
   * Date filters are calendar days in the admin's own timezone: "from" starts
   * at their midnight and "to" includes the whole of that day. (Parsing the raw
   * string used to mean UTC midnight, so "to" excluded the day it named.)
   */
  const createdAt: { $gte?: Date; $lt?: Date } = {};
  const fromDate = filters.from ? zonedDateStart(filters.from, filters.tz) : null;
  const toDate = filters.to ? zonedDateEndExclusive(filters.to, filters.tz) : null;
  if (fromDate) createdAt.$gte = fromDate;
  if (toDate) createdAt.$lt = toDate;
  if (Object.keys(createdAt).length) recentFilter.createdAt = createdAt;

  const SELECT = "event userId sessionId url country browser os device isBot createdAt properties";

  const [recent, eventNames] = await Promise.all([
    TelemetryEvent.find(recentFilter)
      .sort({ createdAt: -1 })
      .limit(50)
      .select(SELECT)
      .lean<TelemetryDoc[]>(),
    loadEventNames(Boolean(filters.includeBots)),
  ]);

  const uniqueUserIds = Array.from(new Set(recent.map((doc) => doc.userId))).filter(
    (id): id is string => typeof id === "string" && Types.ObjectId.isValid(id)
  );
  const users = await User.find({ _id: { $in: uniqueUserIds } }).select("username").lean<Array<{ _id: unknown; username: string }>>();
  const usernameMap = new Map(users.map((u) => [String(u._id), u.username]));

  const withUsername = (doc: TelemetryDoc) => ({
    ...doc,
    username: doc.userId ? usernameMap.get(doc.userId) || null : null,
  });

  return { eventNames, recent: recent.map(withUsername) };
}

function clientFromEvent(doc: TelemetryDoc): string {
  const props = doc.properties;
  if (props?.source === "launcher" || props?.installMethod === "launcher" || doc.browser === "Launcher") {
    return ["PlayBound Launcher", doc.os && doc.os !== "unknown" ? doc.os : "OS unreported", "desktop"].join(" · ");
  }
  return [doc.browser, doc.os, doc.device].filter(Boolean).join(" · ") || "—";
}

function pathFromEvent(doc: {
  event: string;
  url?: string | null;
  properties?: Record<string, unknown> | null;
}): string {
  const props = doc.properties || {};
  if (doc.event === "game_installed" || doc.event === "mod_installed") {
    const name = [props.modSlug, props.gameTitle, props.gameSlug].find(
      (value): value is string => typeof value === "string" && value.trim().length > 0
    );
    if (name) return typeof props.editionSlug === "string" && props.editionSlug ? `${name} · ${props.editionSlug}` : name;
  }
  if (typeof props.path === "string") return props.path;
  if (doc.url) {
    try {
      const u = new URL(doc.url);
      return `${u.pathname}${u.search}`;
    } catch {
      return doc.url;
    }
  }
  return "—";
}

export default async function AdminAnalyticsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  // Never prerendered — see the layout. Each segment prerenders
  // independently, so the layout's opt-out does not cover this page.
  await connection();
  const sp = await searchParams;
  if (!sp.events && !sp.from && !sp.to && !sp.event && !sp.includeBots) return <AnalyticsReport view="overview" options={sp} />;
  let data: Awaited<ReturnType<typeof loadAnalytics>> | null = null;
  let loadError = false;
  // The form's own tz field wins, then the cookie the admin layout sets, then UTC.
  const cookieTz = (await cookies()).get(ADMIN_TZ_COOKIE)?.value;
  const tz = normalizeTimeZone(sp.tz || (cookieTz ? decodeURIComponent(cookieTz) : null));

  try {
    data = await loadAnalytics({
      event: sp.event,
      from: sp.from,
      to: sp.to,
      includeBots: Boolean(sp.includeBots),
      tz,
    });
  } catch (err) {
    console.error("Failed to load telemetry analytics", err);
    loadError = true;
  }

  return (
    <div className="space-y-8 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">Event explorer</h1>
        <p className="mt-1 text-muted-foreground">
          <Link href="/admin/analytics/content" className="text-primary">← Diagnostics</Link> · Recent events are live. Times and days follow your timezone ({tz}).
        </p>
      </div>

      {loadError || !data ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-6 text-sm text-destructive">
          Could not load analytics. Make sure MongoDB is reachable.
        </div>
      ) : (
        <>
          <section>
            <SectionHeader
              title="Recent events"
              subtitle={
                sp.event
                  ? `Filtered to ${formatEventName(sp.event)}`
                  : sp.includeBots
                    ? "The 50 most recent events (including bots)"
                    : "The 50 most recent events"
              }
            />

            <form
              action="/admin/analytics"
              method="get"
              className="mb-4 flex flex-wrap items-end gap-3"
            >
              <TimezoneField />
              <input type="hidden" name="events" value="1" />
              <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
                Event
                <select
                  name="event"
                  defaultValue={sp.event || ""}
                  className="min-w-[14rem] rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                >
                  <option value="">All events</option>
                  {/* A filtered-to event with no recent volume must still be selectable. */}
                  {sp.event && !data.eventNames.some((e) => e.name === sp.event) && (
                    <option value={sp.event}>{formatEventName(sp.event)}</option>
                  )}
                  {data.eventNames.map((e) => (
                    <option key={e.name} value={e.name}>
                      {formatEventName(e.name)} ({e.count.toLocaleString("en-US")})
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
                From
                <input
                  name="from"
                  type="date"
                  defaultValue={sp.from || ""}
                  className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
                To
                <input
                  name="to"
                  type="date"
                  defaultValue={sp.to || ""}
                  className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </label>
              <label className="flex items-center gap-1.5 pb-2 text-xs font-semibold text-muted-foreground cursor-pointer select-none">
                <input
                  name="includeBots"
                  type="checkbox"
                  value="1"
                  defaultChecked={Boolean(sp.includeBots)}
                  className="rounded border-border"
                />
                Include bots
              </label>
              <button
                type="submit"
                className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
              >
                Filter
              </button>
              {(sp.event || sp.from || sp.to || sp.includeBots) && (
                <Link
                  href="/admin/analytics?events=1"
                  className="rounded-full border border-border bg-secondary px-4 py-2 text-sm font-bold"
                >
                  Clear
                </Link>
              )}
            </form>

            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="bg-secondary/40 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-semibold">When</th>
                    <th className="px-4 py-3 font-semibold">Event</th>
                    <th className="px-4 py-3 font-semibold">Game / path</th>
                    <th className="px-4 py-3 font-semibold">User</th>
                    <th className="px-4 py-3 font-semibold">Country</th>
                    <th className="px-4 py-3 font-semibold">Client</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent.length === 0 ? (
                    <tr className="bg-card">
                      <td
                        colSpan={6}
                        className="px-4 py-6 text-muted-foreground"
                      >
                        No matching events.
                      </td>
                    </tr>
                  ) : (
                    data.recent.map((doc) => (
                      <tr
                        key={String(doc._id)}
                        className="border-t border-border bg-card"
                      >
                        <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground whitespace-nowrap">
                          <LocalTime
                            value={
                              doc.createdAt
                                ? new Date(doc.createdAt).toISOString()
                                : null
                            }
                          />
                        </td>
                        <td className="px-4 py-2.5 font-semibold">
                          <span title={doc.event}>{formatEventName(doc.event)}</span>
                        </td>
                        <td className="max-w-[220px] truncate px-4 py-2.5 text-muted-foreground">
                          {pathFromEvent(doc)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs">
                          {doc.userId && doc.username ? <Link prefetch={false} className="font-semibold text-primary" href={"/admin/analytics/people?user=" + encodeURIComponent(doc.userId) + "&tz=" + encodeURIComponent(tz) + "&days=" + (sp.days ?? 28) + (!sp.from && !sp.to ? "&window=today" : "")}>{doc.username}</Link> : doc.userId || "—"}
                        </td>
                        <td className="px-4 py-2.5">{doc.country || "—"}</td>
                        <td className="px-4 py-2.5 text-muted-foreground">
                          <div className="flex items-center gap-1.5">
                            {clientFromEvent(doc)}
                            {doc.isBot && (
                              <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-500 uppercase tracking-wide">
                                Bot
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

        </>
      )}
    </div>
  );
}
