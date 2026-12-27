import Link from "next/link";
import { connection } from "next/server";
import type { Metadata } from "next";
import { Bug, CalendarDays, Download, Gamepad2, Inbox, Megaphone, Plus, Shield, Users, SlidersHorizontal } from "@/components/icons";
import dbConnect from "@/lib/db";
import User from "@/lib/models/User";
import NewsletterSubscriber from "@/lib/models/NewsletterSubscriber";
import GameSubmission from "@/lib/models/GameSubmission";
import BugReport from "@/lib/models/BugReport";
import { cookies } from "next/headers";
import { ADMIN_TZ_COOKIE, normalizeTimeZone } from "@/lib/admin/zonedTime";
import { loadActiveMembers } from "@/lib/admin/analyticsSummary";
import CatalogMod from "@/lib/models/CatalogMod";
import CatalogGame from "@/lib/models/CatalogGame";
import Party from "@/lib/models/Party";
import { normalizeStatus } from "@/lib/catalogStatus";
import type { Game } from "@/lib/data/types";
import { GameArt } from "@/components/GameArt";
import { PeriodStatTile, SectionHeader, StatTile } from "@/components/ui/bits";
import { unstable_cache } from "next/cache";
import {
  emptyPeriodCounts, periodDocumentCounts,
} from "@/lib/admin/analyticsPeriods";
import { getAdminLauncherDownloadUrl } from "@/lib/launcherDownload";

export const metadata: Metadata = { title: "Admin" };

async function computeDashboardKpis() {
  try {
    await dbConnect();
    const [
      totalUsers,
      verifiedUsers,
      newUsers,
      bugReports,
      newsletterNew,
      newsletterActive,
      submissions,
      openBugs,
      pendingSubs,
      parties,
      partiesTotal,
      activeParties,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ emailVerified: true }),
      periodDocumentCounts(User),
      periodDocumentCounts(BugReport),
      periodDocumentCounts(NewsletterSubscriber, { subscribed: true }),
      NewsletterSubscriber.countDocuments({ subscribed: true }),
      periodDocumentCounts(GameSubmission),
      BugReport.countDocuments({ status: { $in: ["open", "reviewing"] } }),
      GameSubmission.countDocuments({ status: "pending" }),
      periodDocumentCounts(Party),
      Party.countDocuments(),
      Party.countDocuments({ status: { $ne: "ended" } }),
    ]);

    return {
      totalUsers,
      verifiedUsers,
      newUsers,
      bugReports,
      newsletterNew,
      newsletterActive,
      submissions,
      openBugs,
      pendingSubs,
      parties,
      partiesTotal,
      activeParties,
    };
  } catch (err) {
    console.error("Failed to load admin dashboard KPIs:", err);
    const empty = emptyPeriodCounts();
    return {
      totalUsers: 0,
      verifiedUsers: 0,
      newUsers: empty,
      bugReports: empty,
      newsletterNew: empty,
      newsletterActive: 0,
      submissions: empty,
      openBugs: 0,
      pendingSubs: 0,
      parties: empty,
      partiesTotal: 0,
      activeParties: 0,
    };
  }
}

function loadDashboardKpis() {
  return unstable_cache(computeDashboardKpis, ["admin-dashboard-kpis-v5"], {
    revalidate: 60,
    tags: ["admin-kpis"],
  })();
}

/** The dashboard needs twelve small rows, not every editable catalog record. */
const loadDashboardCatalog = unstable_cache(async () => {
  await dbConnect();
  const [docs, brokenGames, brokenMods] = await Promise.all([
    CatalogGame.find()
      .sort({ adminUpdatedAt: -1, updatedAt: -1 })
      .limit(12)
      .select("slug title genres status published license art coverImage")
      .lean<Array<Pick<Game, "slug" | "title" | "genres" | "license" | "art" | "coverImage"> & { status?: string; published?: boolean }>>(),
    CatalogGame.countDocuments({ "launcherInstall.versionCheckStatus": "broken" }),
    CatalogMod.countDocuments({ versionCheckStatus: "broken" }),
  ]);
  return {
    games: docs.map((doc) => {
      const status = normalizeStatus(doc);
      return { ...doc, status, published: status === "published" };
    }),
    brokenVersions: brokenGames + brokenMods,
  };
}, ["admin-dashboard-catalog-v1"], { revalidate: 60, tags: ["catalog"] });

export default async function AdminPage() {
  // Never prerendered — see the layout. Each segment prerenders
  // independently, so the layout's opt-out does not cover this page.
  await connection();
  const zone = (await cookies()).get(ADMIN_TZ_COOKIE)?.value;
  const tz = normalizeTimeZone(zone ? decodeURIComponent(zone) : null);
  const end = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const [activity, kpis, catalog] = await Promise.all([
    loadActiveMembers(tz, end).catch(() => null),
    loadDashboardKpis(),
    loadDashboardCatalog(),
  ]);
  const { games, brokenVersions } = catalog;
  const adminLauncherUrl = getAdminLauncherDownloadUrl();

  return (
    <div className="space-y-8 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-extrabold tracking-tight">
            <Shield className="size-7 text-primary" /> Administration
          </h1>
          <p className="mt-1 text-muted-foreground">
            Platform activity, work queues and the game catalog.
          </p>
        </div>
        <a
          href={adminLauncherUrl}
          className="inline-flex items-center gap-2 rounded-full border border-border bg-secondary px-4 py-2 text-sm font-bold transition-colors hover:bg-secondary/70"
        >
          <Download className="size-4" />
          Unsigned launcher (admin)
        </a>
      </div>

      <section>
        <SectionHeader title="Platform Overview" subtitle="Period columns compare to the prior day / week / month" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <PeriodStatTile
            label="Total PlayBounders"
            primary={String(kpis.totalUsers)}
            hint={`${kpis.verifiedUsers} verified · new below`}
            href="/admin/users"
            periods={kpis.newUsers}
          />
          <StatTile
            label="Active members · 28 days"
            value={activity ? activity.current.toLocaleString("en-US") : "—"}
            trend={activity ? { value: activity.previous.toLocaleString("en-US"), label: "prior" } : undefined}
            hint={activity ? "Complete days · View analytics →" : "Analytics temporarily unavailable"}
            href="/admin/analytics"
          />
          <PeriodStatTile
            label="Parties"
            primary={String(kpis.partiesTotal)}
            hint={`${kpis.activeParties} active now · created below`}
            href="/admin/connect/parties"
            periods={kpis.parties}
          />
          <PeriodStatTile
            label="Bug reports"
            hint={`${kpis.openBugs} open`}
            href="/admin/bugs"
            periods={kpis.bugReports}
          />
          <PeriodStatTile
            label="Newsletter Subs"
            primary={String(kpis.newsletterActive)}
            hint="Active subscribers · new below"
            periods={kpis.newsletterNew}
          />
          <PeriodStatTile
            label="Version Issues"
            primary={String(brokenVersions)}
            hint="Broken game/mod recipe probes"
            href="/admin/version-issues"
          />
          <PeriodStatTile
            label="Submissions"
            hint={`${kpis.pendingSubs} pending`}
            href="/admin/submissions"
            periods={kpis.submissions}
          />
        </div>
      </section>

      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Games Catalog</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">Managed in Admin → Games (MongoDB)</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin/games"
              className="flex items-center gap-2 rounded-full border border-border bg-secondary px-4 py-2 text-sm font-bold transition-colors hover:bg-secondary/70"
            >
              <Gamepad2 className="size-4" /> Manage games
            </Link>
            <Link
              href="/admin/users"
              className="flex items-center gap-2 rounded-full border border-border bg-secondary px-4 py-2 text-sm font-bold transition-colors hover:bg-secondary/70"
            >
              <Users className="size-4" /> Users
            </Link>
            <Link
              href="/admin/submissions"
              className="flex items-center gap-2 rounded-full border border-border bg-secondary px-4 py-2 text-sm font-bold transition-colors hover:bg-secondary/70"
            >
              <Inbox className="size-4" /> Submissions
              {kpis.pendingSubs > 0 ? ` (${kpis.pendingSubs})` : ""}
            </Link>
            <Link
              href="/admin/connect/parties"
              className="flex items-center gap-2 rounded-full border border-border bg-secondary px-4 py-2 text-sm font-bold transition-colors hover:bg-secondary/70"
            >
              <SlidersHorizontal className="size-4" /> Parties & limits
            </Link>
            <Link
              href="/admin/bugs"
              className="flex items-center gap-2 rounded-full border border-border bg-secondary px-4 py-2 text-sm font-bold transition-colors hover:bg-secondary/70"
            >
              <Bug className="size-4" /> Bugs
              {kpis.openBugs > 0 ? ` (${kpis.openBugs})` : ""}
            </Link>
            <Link
              href="/admin/feedback"
              className="flex items-center gap-2 rounded-full border border-border bg-secondary px-4 py-2 text-sm font-bold transition-colors hover:bg-secondary/70"
            >
              <Megaphone className="size-4" /> Feedback
            </Link>
            <Link
              href="/admin/events/new"
              className="flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground transition-all hover:brightness-110"
            >
              <Plus className="size-4" /> New Event
            </Link>
          </div>
        </div>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-border bg-secondary/40 text-left text-xs tracking-wide text-muted-foreground uppercase">
                <th className="px-4 py-3 font-semibold">Game</th>
                <th className="px-4 py-3 font-semibold">Genres</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">License</th>
              </tr>
            </thead>
            <tbody>
              {games.slice(0, 12).map((g) => (
                <tr key={g.slug} className="border-b border-border bg-card last:border-0">
                  <td className="px-4 py-2.5">
                    <Link prefetch={false} href={`/admin/games/${g.slug}/edit`} className="flex items-center gap-2.5 hover:underline">
                      <GameArt game={g} showTitle={false} iconSize="sm" className="size-8 rounded-md" />
                      <span className="font-semibold">{g.title}</span>
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">{g.genres.join(", ")}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{g.published ? "Published" : "Draft"}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{g.license}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <CalendarDays className="size-3.5" /> Catalog text and metadata publish from Admin without a code deploy.
        Cover files can still live under <code className="rounded bg-secondary px-1 py-0.5">public/games</code> or as
        absolute URLs. Launcher install recipes are edited on each game (Admin) and sync to the desktop
        app via API — no launcher rebuild needed for new titles.
      </p>
    </div>
  );
}
