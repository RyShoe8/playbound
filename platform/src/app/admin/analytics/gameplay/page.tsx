import { AnalyticsReport, type Options } from "@/components/admin/AnalyticsReport";
import { mobileSurfaces } from "@/lib/admin/analyticsReport";
import {MultiPassBadge} from "@/components/MultiPassBadge";
import Link from "next/link";
import { connection } from "next/server";
import { cookies } from "next/headers";
import dbConnect from "@/lib/db";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import User from "@/lib/models/User";
import { LocalTime } from "@/components/LocalTime";
import { SectionHeader } from "@/components/ui/bits";
import { ADMIN_TZ_COOKIE, normalizeTimeZone, zonedDateEndExclusive, zonedDateStart } from "@/lib/admin/zonedTime";
import { TimezoneField } from "@/components/admin/AdminTimezone";
import { PLAY_END_MATCH, PLAY_START_MATCH } from "@/lib/admin/gameplayEvents";

function formatDuration(ms: number): string {
  if (!ms || ms < 0) return "—";
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m`;
  return `${totalSeconds}s`;
}

type SearchParams = Promise<Options & {
  activity?: string;
  game?: string;
  edition?: string;
  from?: string;
  to?: string;
  tz?: string;
}>;

function editionLabel(slug: string | null, name?: string | null): string {
  if (!slug) return "Base game";
  // Older launcher events sometimes used the install's default name for a
  // different edition. The slug is more trustworthy in that case.
  return name && (name !== "Official" || slug === "official") ? name : slug;
}

async function loadGameplayAnalytics(filters: {
  game?: string;
  edition?: string;
  from?: string;
  to?: string;
  tz: string;
}) {
  await dbConnect();

  // Use edition-aware launcher events instead of duplicate renderer reports.
  const recentFilter: Record<string, unknown> = {
    isBot: { $ne: true },
    $or: [
      ...PLAY_START_MATCH.$or,
      { ...PLAY_END_MATCH },
      {
        event: "official_download_clicked",
        "properties.surface": { $in: mobileSurfaces },
      },
    ],
  };
  if (filters.game) {
    recentFilter["properties.gameSlug"] = filters.game;
  }
  if (filters.edition) {
    recentFilter["properties.editionSlug"] = filters.edition === "__base__"
      ? { $in: [null, ""] }
      : filters.edition;
  }
  // Calendar days in the admin's timezone; "to" includes the whole day it names.
  const createdAt: { $gte?: Date; $lt?: Date } = {};
  const fromDate = filters.from ? zonedDateStart(filters.from, filters.tz) : null;
  const toDate = filters.to ? zonedDateEndExclusive(filters.to, filters.tz) : null;
  if (fromDate) createdAt.$gte = fromDate;
  if (toDate) createdAt.$lt = toDate;
  if (Object.keys(createdAt).length) recentFilter.createdAt = createdAt;

  const recentEvents = await TelemetryEvent.find(recentFilter)
    .sort({ createdAt: -1 })
    .limit(40)
    .select("event userId country os createdAt properties")
    .lean();

  /**
   * Resolve the ids on the recent events to usernames.
   *
   * Telemetry stores only a user id, which is unreadable in the table. One
   * lookup for the distinct ids on this page of results — never one per row —
   * and anonymous events simply have no id to resolve.
   */
  const userIds = [...new Set(recentEvents.map((d) => d.userId).filter(Boolean))];
  const usernamesById: Record<string, string> = {};
  if (userIds.length > 0) {
    try {
      const users = await User.find({ _id: { $in: userIds } })
        .select("username")
        .lean();
      for (const u of users as { _id: unknown; username?: string }[]) {
        if (u.username) usernamesById[String(u._id)] = u.username;
      }
    } catch (err) {
      // A failed lookup must not take the whole page down; the table falls
      // back to showing the raw id.
      console.error("Failed to resolve usernames for recent events:", err);
    }
  }

  return {
    recentEvents,
    usernamesById,
  };
}

export default async function GameplayAnalyticsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  // Never prerendered — see the layout. Each segment prerenders
  // independently, so the layout's opt-out does not cover this page.
  await connection();
  const sp = await searchParams;
  if (!sp.activity && !sp.from && !sp.to && !sp.game && !sp.edition) return <AnalyticsReport view="journey" options={sp} />;
  const cookieTz = (await cookies()).get(ADMIN_TZ_COOKIE)?.value;
  const tz = normalizeTimeZone(sp.tz || (cookieTz ? decodeURIComponent(cookieTz) : null));
  let data: Awaited<ReturnType<typeof loadGameplayAnalytics>> | null = null;
  let loadError = false;
  try {
    data = await loadGameplayAnalytics({ ...sp, tz });
  } catch (error) {
    console.error("Failed to load game activity", error);
    loadError = true;
  }
  return (
    <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <Link className="text-sm font-semibold text-primary" href={"/admin/analytics/gameplay?days=" + encodeURIComponent(sp.days || "28")}>← Player journey</Link>
      {loadError || !data ? <p role="alert">Could not load game activity.</p> : (
        <>
          <section>
            <SectionHeader
              title="Recent activity"
              subtitle={
                sp.game
                  ? `Filtered to ${sp.game}${sp.edition ? ` / ${sp.edition === "__base__" ? "Base game" : sp.edition}` : ""}`
                  : "Game and edition activity, plus mobile store launches · latest 40"
              }
            />
            <form
              action="/admin/analytics/gameplay"
              method="get"
              className="mb-4 flex flex-wrap items-end gap-3"
            >
              <TimezoneField />
              <input type="hidden" name="activity" value="1" />
              <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
                Game slug
                <input
                  name="game"
                  defaultValue={sp.game || ""}
                  placeholder="openra"
                  className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
                Edition slug
                <input
                  name="edition"
                  defaultValue={sp.edition || ""}
                  placeholder="All editions"
                  className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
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
              <button
                type="submit"
                className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
              >
                Filter
              </button>
              {(sp.game || sp.edition || sp.from || sp.to) && (
                <Link
                  href="/admin/analytics/gameplay?activity=1"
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
                    <th className="px-4 py-3 font-semibold">Game</th>
                    <th className="px-4 py-3 font-semibold">Duration</th>
                    <th className="px-4 py-3 font-semibold">Platform</th>
                    <th className="px-4 py-3 font-semibold">Player</th>
                    <th className="px-4 py-3 font-semibold">Country</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentEvents.length === 0 ? (
                    <tr className="bg-card">
                      <td
                        colSpan={7}
                        className="px-4 py-6 text-muted-foreground"
                      >
                        No matching events.
                      </td>
                    </tr>
                  ) : (
                    data.recentEvents.map((doc) => {
                      const props = (doc.properties || {}) as Record<string, unknown>;
                      return (
                        <tr
                          key={String(doc._id)}
                          className="border-t border-border bg-card"
                        >
                          {/* Formatted client-side: this is a server
                              component, so toLocaleString() here would use the
                              server's clock (UTC on Vercel) rather than the
                              viewer's. */}
                          <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs text-muted-foreground">
                            <LocalTime
                              value={
                                doc.createdAt
                                  ? new Date(doc.createdAt).toISOString()
                                  : null
                              }
                            />
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                doc.event === "game_started" || doc.event === "edition_launched"
                                  ? "bg-play/15 text-play"
                                  : doc.event === "official_download_clicked"
                                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                                    : "bg-primary/15 text-primary"
                              }`}
                            >
                              {doc.event === "game_started" || doc.event === "edition_launched"
                                ? "Started"
                                : doc.event === "official_download_clicked"
                                  ? "Outbound"
                                  : "Finished"}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-semibold">
                            {(props.gameTitle as string) || (props.gameSlug as string) || "—"}
                            {typeof props.editionSlug === "string" && props.editionSlug && (
                              <span className="block text-xs font-normal text-muted-foreground">
                                {editionLabel(props.editionSlug, typeof props.editionName === "string" ? props.editionName : null)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs">
                            {(doc.event === "game_finished" || doc.event === "game_ended") &&
                            typeof props.durationMs === "number"
                              ? formatDuration(props.durationMs)
                              : "—"}
                          </td>
                          <td className="px-4 py-2.5 text-muted-foreground">
                            {(props.platform as string) || (doc.event === "official_download_clicked" ? doc.os : null) || "—"}
                          </td>
                          {/* Username where we can resolve it. An id with no
                              matching user (deleted account) still shows the
                              id rather than an empty cell, so the event is not
                              silently attributed to nobody. */}
                          <td className="px-4 py-2.5 text-xs">
                            {doc.userId ? (
                              data.usernamesById[String(doc.userId)] ? (
                                <Link prefetch={false} className="font-semibold text-primary" href={"/admin/analytics/people?user=" + encodeURIComponent(String(doc.userId)) + "&tz=" + encodeURIComponent(tz) + "&days=" + (sp.days ?? 28)}>
                                  {data.usernamesById[String(doc.userId)]}<MultiPassBadge name={data.usernamesById[String(doc.userId)]}/>
                                </Link>
                              ) : (
                                <span
                                  className="font-mono text-muted-foreground"
                                  title="No account matches this id — it may have been deleted."
                                >
                                  {String(doc.userId)}
                                </span>
                              )
                            ) : (
                              <span className="text-muted-foreground">Anonymous</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            {doc.country || "—"}
                          </td>
                        </tr>
                      );
                    })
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
