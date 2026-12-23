import { countGames } from "@/lib/catalogCounts";
import {MultiPassBadge} from "@/components/MultiPassBadge";
import Link from "next/link";
import { connection } from "next/server";
import { cookies } from "next/headers";
import dbConnect from "@/lib/db";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import User from "@/lib/models/User";
import { LocalTime } from "@/components/LocalTime";
import { listAllGames } from "@/lib/catalog";
import { listDevelopers } from "@/lib/developers";
import { listAllMods } from "@/lib/mods";
import { PeriodStatTile, SectionHeader, StatTile } from "@/components/ui/bits";
import { emptyPeriodCounts, periodTelemetryCounts } from "@/lib/admin/analyticsPeriods";
import { ADMIN_TZ_COOKIE, normalizeTimeZone, zonedDateEndExclusive, zonedDateStart, zonedDaysAgo } from "@/lib/admin/zonedTime";
import { TimezoneField } from "@/components/admin/AdminTimezone";
import { GAMEPLAY_ID, PLAYER_ID, PLAY_END_MATCH, PLAY_START_MATCH } from "@/lib/admin/gameplayEvents";

function formatDuration(ms: number): string {
  if (!ms || ms < 0) return "—";
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m`;
  return `${totalSeconds}s`;
}

function formatTotalPlayTime(ms: number): string {
  if (!ms || ms < 0) return "0h";
  const totalHours = ms / (1000 * 60 * 60);
  if (totalHours >= 1) return `${totalHours.toFixed(1)}h`;
  const totalMinutes = ms / (1000 * 60);
  return `${Math.round(totalMinutes)}m`;
}

type SearchParams = Promise<{
  game?: string;
  edition?: string;
  from?: string;
  to?: string;
  tz?: string;
}>;

const MOBILE_OUTBOUND_SURFACES = [
  "mobile_cta",
  "install_tab_mobile",
  "library_mobile",
  "library_mobile_install",
  "library_install",
];

function gameplayHref(id: { gameSlug: string; editionSlug: string | null }): string {
  const game = encodeURIComponent(id.gameSlug);
  const edition = encodeURIComponent(id.editionSlug || "__base__");
  return `/admin/analytics/gameplay?game=${game}&edition=${edition}`;
}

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

  const now = new Date();
  const d7 = zonedDaysAgo(7, now, filters.tz);
  const d14 = zonedDaysAgo(14, now, filters.tz);

  // Use edition-aware launcher events instead of duplicate renderer reports.
  const recentFilter: Record<string, unknown> = {
    $or: [
      ...PLAY_START_MATCH.$or,
      ...PLAY_END_MATCH.$or,
      {
        event: "official_download_clicked",
        "properties.surface": { $in: MOBILE_OUTBOUND_SURFACES },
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

  const [
    totalSessions7d,
    totalPlayTimeAgg,
    uniquePlayers7d,
    topGamesByTime,
    topGamesBySessions,
    dailySessions,
    recentEvents,
    mobileOutboundClicks7d,
    sessionsByPlatformRaw,
  ] = await Promise.all([
    // Canonical launcher or browser start, once per session.
    TelemetryEvent.countDocuments({
      ...PLAY_START_MATCH,
      createdAt: { $gte: d7 },
    }),

    // Canonical launcher or browser end, with edition-aware duration.
    TelemetryEvent.aggregate<{ _id: null; totalMs: number; count: number; avgMs: number }>([
      {
        $match: {
          ...PLAY_END_MATCH,
          createdAt: { $gte: d7 },
          "properties.durationMs": { $exists: true, $gt: 0 },
        },
      },
      {
        $group: {
          _id: null,
          totalMs: { $sum: "$properties.durationMs" },
          count: { $sum: 1 },
          avgMs: { $avg: "$properties.durationMs" },
        },
      },
    ]),

    // Unique players (by userId or sessionId)
    TelemetryEvent.aggregate<{ _id: null; count: number }>([
      {
        $match: {
          ...PLAY_START_MATCH,
          createdAt: { $gte: d7 },
        },
      },
      {
        $group: {
          _id: PLAYER_ID,
        },
      },
      { $count: "count" },
    ]),

    // Each game/edition combination has its own play-time row.
    TelemetryEvent.aggregate<{
      _id: { gameSlug: string; editionSlug: string | null };
      title: string;
      editionName: string | null;
      totalMs: number;
      sessions: number;
      avgMs: number;
      players: number;
    }>([
      {
        $match: {
          ...PLAY_END_MATCH,
          createdAt: { $gte: d7 },
          "properties.durationMs": { $exists: true, $gt: 0 },
          "properties.gameSlug": { $exists: true },
        },
      },
      {
        $group: {
          _id: GAMEPLAY_ID,
          title: { $first: "$properties.gameTitle" },
          editionName: { $first: "$properties.editionName" },
          totalMs: { $sum: "$properties.durationMs" },
          sessions: { $sum: 1 },
          avgMs: { $avg: "$properties.durationMs" },
          players: { $addToSet: PLAYER_ID },
        },
      },
      { $addFields: { players: { $size: "$players" } } },
      { $sort: { totalMs: -1 } },
      { $limit: 15 },
    ]),

    // Top games and editions by session count.
    TelemetryEvent.aggregate<{
      _id: { gameSlug: string; editionSlug: string | null };
      title: string;
      editionName: string | null;
      sessions: number;
      players: number;
    }>([
      {
        $match: {
          ...PLAY_START_MATCH,
          createdAt: { $gte: d7 },
          "properties.gameSlug": { $exists: true },
        },
      },
      {
        $group: {
          _id: GAMEPLAY_ID,
          title: { $first: "$properties.gameTitle" },
          editionName: { $first: "$properties.editionName" },
          sessions: { $sum: 1 },
          players: { $addToSet: PLAYER_ID },
        },
      },
      { $addFields: { players: { $size: "$players" } } },
      { $sort: { sessions: -1 } },
      { $limit: 15 },
    ]),

    // Daily play sessions (14 days)
    TelemetryEvent.aggregate<{ _id: string; count: number }>([
      {
        $match: {
          ...PLAY_START_MATCH,
          createdAt: { $gte: d14 },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: filters.tz },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),

    // Recent events (sessions + mobile outbound clicks)
    TelemetryEvent.find(recentFilter)
      .sort({ createdAt: -1 })
      .limit(40)
      .select("event userId sessionId country browser os device createdAt properties")
      .lean(),

    TelemetryEvent.countDocuments({
      event: "official_download_clicked",
      "properties.surface": { $in: MOBILE_OUTBOUND_SURFACES },
      createdAt: { $gte: d7 },
    }),

    TelemetryEvent.aggregate<{ _id: string; count: number }>([
      {
        $match: {
          ...PLAY_START_MATCH,
          createdAt: { $gte: d7 },
        },
      },
      {
        $group: {
          _id: {
            $let: {
              vars: {
                p: { $ifNull: ["$properties.platform", ""] },
              },
              in: {
                $cond: [
                  { $or: [{ $eq: ["$$p", ""] }, { $eq: ["$$p", null] }] },
                  "unknown",
                  "$$p",
                ],
              },
            },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { count: -1 } },
    ]),
  ]);

  const playTimeData = totalPlayTimeAgg[0] || { totalMs: 0, count: 0, avgMs: 0 };
  const uniquePlayersCount = uniquePlayers7d[0]?.count || 0;
  const sessionsByPlatform = sessionsByPlatformRaw.map((row) => ({
    platform: String(row._id || "unknown"),
    count: row.count,
  }));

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
    totalSessions7d,
    mobileOutboundClicks7d,
    sessionsByPlatform,
    totalPlayTimeMs: playTimeData.totalMs,
    avgSessionMs: playTimeData.avgMs,
    uniquePlayers7d: uniquePlayersCount,
    topGamesByTime,
    topGamesBySessions,
    dailySessions,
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
  const cookieTz = (await cookies()).get(ADMIN_TZ_COOKIE)?.value;
  const tz = normalizeTimeZone(sp.tz || (cookieTz ? decodeURIComponent(cookieTz) : null));
  let data: Awaited<ReturnType<typeof loadGameplayAnalytics>> | null = null;
  let loadError = false;
  let catalog = { games: 0, mods: 0, developers: 0 };
  let telemetryEvents = emptyPeriodCounts();
  let gameInstalls = emptyPeriodCounts();
  let gameInstallsTotal = 0;
  let modInstalls = emptyPeriodCounts();
  let modInstallsTotal = 0;
  let modManualDownloads = emptyPeriodCounts();
  let modManualDownloadsTotal = 0;

  try {
    // Must come before the Promise.all, not inside it. Promise.all starts
    // every entry immediately, so the bare TelemetryEvent queries below would
    // otherwise fire while the connection is still opening — and with
    // bufferCommands:false Mongoose rejects rather than queuing them. That
    // only showed up on a cold start, which is why the page failed
    // intermittently rather than always.
    await dbConnect();

    const [
      gameplay,
      games,
      mods,
      developers,
      events,
      gameInstallPeriods,
      gameInstallCount,
      modInstallPeriods,
      modInstallCount,
      modManualDownloadPeriods,
      modManualDownloadCount,
    ] = await Promise.all([
      loadGameplayAnalytics({
        game: sp.game,
        edition: sp.edition,
        from: sp.from,
        to: sp.to,
        tz,
      }),
      listAllGames(),
      listAllMods(),
      listDevelopers(),
      periodTelemetryCounts(TelemetryEvent, undefined, {}, tz),
      periodTelemetryCounts(TelemetryEvent, "game_installed", {}, tz),
      TelemetryEvent.countDocuments({ event: "game_installed" }),
      periodTelemetryCounts(TelemetryEvent, "mod_installed", {}, tz),
      TelemetryEvent.countDocuments({ event: "mod_installed" }),
      periodTelemetryCounts(TelemetryEvent, "mod_download_clicked", {}, tz),
      TelemetryEvent.countDocuments({ event: "mod_download_clicked" }),
    ]);
    data = gameplay;
    catalog = {
      games: countGames(games),
      mods: mods.length,
      developers: developers.length,
    };
    telemetryEvents = events;
    gameInstalls = gameInstallPeriods;
    gameInstallsTotal = gameInstallCount;
    modInstalls = modInstallPeriods;
    modInstallsTotal = modInstallCount;
    modManualDownloads = modManualDownloadPeriods;
    modManualDownloadsTotal = modManualDownloadCount;
  } catch (err) {
    console.error("Failed to load gameplay analytics", err);
    loadError = true;
  }

  const maxDaily = Math.max(
    1,
    ...(data?.dailySessions.map((d) => d.count) || [1])
  );

  return (
    <div className="space-y-8 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">Gameplay</h1>
        <p className="mt-1 text-muted-foreground">
          Launcher editions use <code className="text-xs">edition_launched</code> /{" "}
          <code className="text-xs">game_ended</code>; browser play uses game_started / game_finished.{" "}
          Each edition has its own gameplay totals. Mobile store and official-site
          opens are outbound clicks, not confirmed play sessions.
        </p>
      </div>

      {loadError || !data ? (
        <p className="text-sm text-muted-foreground">
          Could not load gameplay data. Check the database connection.
        </p>
      ) : (
        <>
          {/* ── Summary tiles ─────────────────────────────────────────── */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1.5">
              <StatTile
                label="Play sessions (7d)"
                value={String(data.totalSessions7d)}
              />
              {data.sessionsByPlatform.length > 0 ? (
                <p className="px-1 text-[11px] leading-snug text-muted-foreground">
                  {data.sessionsByPlatform
                    .map((row) => `${row.platform} ${row.count}`)
                    .join(" · ")}
                </p>
              ) : (
                <p className="px-1 text-[11px] text-muted-foreground">No platform split yet</p>
              )}
            </div>
            <StatTile
              label="Mobile outbound clicks (7d)"
              value={String(data.mobileOutboundClicks7d)}
              hint="Game, store, and official-site links"
            />
            <StatTile
              label="Total play time (7d)"
              value={formatTotalPlayTime(data.totalPlayTimeMs)}
            />
            <StatTile
              label="Avg session"
              value={formatDuration(data.avgSessionMs)}
              hint="Finished sessions only"
            />
            <StatTile
              label="Unique players (7d)"
              value={String(data.uniquePlayers7d)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <PeriodStatTile
              label="Game installs"
              primary={String(gameInstallsTotal)}
              hint={`${catalog.games} across all statuses`}
              href="/admin/games"
              periods={gameInstalls}
            />
            <PeriodStatTile
              label="Mod installs"
              primary={String(modInstallsTotal)}
              hint={`Confirmed launcher installs · ${catalog.mods} mods in catalog`}
              href="/admin/mods"
              periods={modInstalls}
            />
            <PeriodStatTile
              label="Manual mod link clicks"
              primary={String(modManualDownloadsTotal)}
              hint="Download-page clicks; installation not verified"
              href="/admin/analytics?event=mod_download_clicked"
              periods={modManualDownloads}
            />
            <StatTile
              label="Developers"
              value={String(catalog.developers)}
              href="/admin/developers"
            />
            <PeriodStatTile
              label="Events"
              hint="All telemetry events"
              periods={telemetryEvents}
            />
          </div>

          {/* ── Daily play sessions chart ──────────────────────────────── */}
          <section>
            <SectionHeader
              title="Daily play sessions"
              subtitle="Last 14 days"
            />
            {data.dailySessions.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No play sessions recorded yet.
              </p>
            ) : (
              <ul className="space-y-2 rounded-xl border border-border bg-card p-4">
                {data.dailySessions.map((day) => (
                  <li
                    key={day._id}
                    className="flex items-center gap-3 text-sm"
                  >
                    <span className="w-24 shrink-0 font-mono text-xs text-muted-foreground">
                      {day._id}
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-secondary">
                      <div
                        className="h-full rounded-full bg-play"
                        style={{
                          width: `${Math.max(4, (day.count / maxDaily) * 100)}%`,
                        }}
                      />
                    </div>
                    <span className="w-12 shrink-0 text-right font-semibold">
                      {day.count}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* ── Top games by play time ─────────────────────────────────── */}
          <section>
            <SectionHeader
              title="Top games and editions by play time"
              subtitle="Last 7 days"
            />
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="bg-secondary/40 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Game</th>
                    <th className="px-4 py-3 font-semibold">Sessions</th>
                    <th className="px-4 py-3 font-semibold">Total Time</th>
                    <th className="px-4 py-3 font-semibold">Avg Duration</th>
                    <th className="px-4 py-3 font-semibold">Players</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topGamesByTime.length === 0 ? (
                    <tr className="bg-card">
                      <td
                        colSpan={5}
                        className="px-4 py-6 text-muted-foreground"
                      >
                        No gameplay data in the last 7 days.
                      </td>
                    </tr>
                  ) : (
                    data.topGamesByTime.map((row) => (
                      <tr
                        key={`${row._id.gameSlug}:${row._id.editionSlug || "__base__"}`}
                        className="border-t border-border bg-card"
                      >
                        <td className="px-4 py-2.5">
                          <Link
                            href={gameplayHref(row._id)}
                            className="font-semibold text-primary hover:underline"
                          >
                            {row.title || row._id.gameSlug}
                          </Link>
                          <span className="block text-xs text-muted-foreground">
                            {editionLabel(row._id.editionSlug, row.editionName)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono">
                          {row.sessions}
                        </td>
                        <td className="px-4 py-2.5 font-mono">
                          {formatTotalPlayTime(row.totalMs)}
                        </td>
                        <td className="px-4 py-2.5 font-mono">
                          {formatDuration(row.avgMs)}
                        </td>
                        <td className="px-4 py-2.5 font-mono">
                          {row.players}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* ── Top games by session count ─────────────────────────────── */}
          <section>
            <SectionHeader
              title="Top games and editions by sessions"
              subtitle="Last 7 days"
            />
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead className="bg-secondary/40 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Game</th>
                    <th className="px-4 py-3 font-semibold">Sessions</th>
                    <th className="px-4 py-3 font-semibold">Players</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topGamesBySessions.length === 0 ? (
                    <tr className="bg-card">
                      <td
                        colSpan={3}
                        className="px-4 py-6 text-muted-foreground"
                      >
                        No gameplay data in the last 7 days.
                      </td>
                    </tr>
                  ) : (
                    data.topGamesBySessions.map((row) => (
                      <tr
                        key={`${row._id.gameSlug}:${row._id.editionSlug || "__base__"}`}
                        className="border-t border-border bg-card"
                      >
                        <td className="px-4 py-2.5">
                          <Link
                            href={gameplayHref(row._id)}
                            className="font-semibold text-primary hover:underline"
                          >
                            {row.title || row._id.gameSlug}
                          </Link>
                          <span className="block text-xs text-muted-foreground">
                            {editionLabel(row._id.editionSlug, row.editionName)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono">
                          {row.sessions}
                        </td>
                        <td className="px-4 py-2.5 font-mono">
                          {row.players}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* ── Recent activity ────────────────────────────────────────── */}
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
                  href="/admin/analytics/gameplay"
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
                                <span className="font-semibold">
                                  {data.usernamesById[String(doc.userId)]}<MultiPassBadge name={data.usernamesById[String(doc.userId)]}/>
                                </span>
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
