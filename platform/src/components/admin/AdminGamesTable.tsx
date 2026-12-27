"use client";
import { countGames } from "@/lib/catalogCounts";

import { useDeferredValue, useMemo, useState } from "react";
import Link from "next/link";
import { Search, X, ArrowUp, ArrowDown, ChevronLeft, ChevronRight } from "@/components/icons";
import type { Game } from "@/lib/data/types";
import { CATALOG_STATUSES, type CatalogStatus } from "@/lib/catalogStatus";
import type { GameHealthArea, GameHealthStatus } from "@/lib/admin/gameHealth";
import type { AreaHealth, GameHealth } from "@/lib/admin/gameOpsHealth";
import { GameArt } from "@/components/GameArt";
import { LocalTime } from "@/components/LocalTime";
import { supportsMultiplayer, supportsLauncherParty } from "@/lib/multiplayer/support";
import { supportsController } from "@/lib/controller/support";

export type AdminGameRow = Game & {
  published: boolean;
  updatedAt?: string;
  /** Set when the game was last moved to published; absent on older rows. */
  publishedAt?: string | null;
  installCount?: number;
  /** Derived from telemetry on the server; absent means nothing recorded. */
  health?: GameHealth;
};

/** Worst first when sorting — a red light is what you came to the table for. */
const HEALTH_RANK: Record<GameHealthStatus, number> = { green: 0, yellow: 1, red: 2 };

/**
 * The admin games table, with search, status filtering, and inline status editing.
 */
function SortableHeader({ label, sortCol, sortDir, handleSort }: { label: string; sortCol: string; sortDir: "asc" | "desc"; handleSort: (label: string) => void }) {
return (
  <th
    className="px-4 py-3 font-semibold cursor-pointer select-none hover:bg-secondary/80 transition-colors"
    onClick={() => handleSort(label)}
  >
    <div className="flex items-center gap-1">
      {label}
      {sortCol === label ? (
        sortDir === "asc" ? (
          <ArrowUp className="size-3 text-primary" />
        ) : (
          <ArrowDown className="size-3 text-primary" />
        )
      ) : (
        <ArrowDown className="size-3 opacity-0" />
      )}
    </div>
  </th>
);
}

export function AdminGamesTable({
  games,
  editionCounts,
  modCounts,
  editionControllerSupport,
  healthWindowDays = 7,
}: {
  games: AdminGameRow[];
  /** Plain object rather than a Map — this crosses the server/client boundary. */
  editionCounts: Record<string, number>;
  modCounts?: Record<string, number>;
  editionControllerSupport?: Record<string, boolean>;
  /** Window the health lights were computed over, for the tooltips. */
  healthWindowDays?: number;
}) {
  const [rows, setRows] = useState(games);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sortCol, setSortCol] = useState<string>("Updated");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(50);
  const [pendingSlug, setPendingSlug] = useState<string | null>(null);
  const [statusPendingSlug, setStatusPendingSlug] = useState<string | null>(null);
  /**
   * Health comes from telemetry now, computed on the server over a rolling
   * window. Games with no events in that window simply have no entry, which
   * reads as green — nothing has gone wrong lately.
   */
  function healthOf(g: AdminGameRow, area: GameHealthArea): AreaHealth {
    return g.health?.[area] ?? { status: "green", failed: 0, attempts: 0 };
  }

  function healthTitle(label: string, health: AreaHealth): string {
    if (health.attempts === 0) return `${label}: nothing recorded in the last ${healthWindowDays} days`;
    const pct = Math.round((health.failed / health.attempts) * 100);
    return `${label}: ${health.failed} of ${health.attempts} failed (${pct}%) in the last ${healthWindowDays} days. Click for the log.`;
  }

  function handleSort(col: string) {
    if (sortCol === col) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortCol(col);
      setSortDir("desc");
    }
  }

  async function changeStatus(slug: string, nextStatus: CatalogStatus) {
    const prev = rows.find((g) => g.slug === slug);
    const prevStatus = (prev?.status || "draft") as CatalogStatus;
    if (prevStatus === nextStatus) return;
    setStatusPendingSlug(slug);
    const nowIso = new Date().toISOString();
    setRows((list) =>
      list.map((g) =>
        g.slug === slug
          ? {
              ...g,
              status: nextStatus,
              published: nextStatus === "published",
              updatedAt: nowIso,
              adminUpdatedAt: nowIso,
            }
          : g
      )
    );
    try {
      const res = await fetch(`/api/admin/games/${encodeURIComponent(slug)}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || `Failed (${res.status})`);
      }
    } catch (err) {
      setRows((list) =>
        list.map((g) =>
          g.slug === slug
            ? {
                ...g,
                status: prevStatus,
                published: prevStatus === "published",
                updatedAt: prev?.updatedAt,
                adminUpdatedAt: prev?.adminUpdatedAt,
              }
            : g
        )
      );
      console.error(err);
      alert(err instanceof Error ? err.message : "Could not update status");
    } finally {
      setStatusPendingSlug(null);
    }
  }

  async function toggleComplete(slug: string, next: boolean) {
    const prev = rows.find((g) => g.slug === slug);
    setPendingSlug(slug);
    const nowIso = new Date().toISOString();
    setRows((list) =>
      list.map((g) =>
        g.slug === slug
          ? { ...g, complete: next, updatedAt: nowIso, adminUpdatedAt: nowIso }
          : g
      )
    );
    try {
      const res = await fetch(`/api/admin/games/${encodeURIComponent(slug)}/complete`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ complete: next }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || `Failed (${res.status})`);
      }
    } catch (err) {
      setRows((list) =>
        list.map((g) =>
          g.slug === slug
            ? {
                ...g,
                complete: Boolean(prev?.complete),
                updatedAt: prev?.updatedAt,
                adminUpdatedAt: prev?.adminUpdatedAt,
              }
            : g
        )
      );
      console.error(err);
      alert(err instanceof Error ? err.message : "Could not update Complete");
    } finally {
      setPendingSlug(null);
    }
  }


  const filtered = useMemo(() => {
    let result = rows;
    const q = deferredQuery.trim().toLowerCase();

    if (q) {
      result = rows.filter((g) =>
        [
          g.title,
          g.slug,
          g.developerSlug,
          ...(g.aliases ?? []),
          ...(g.platforms ?? []),
          ...(g.genres ?? []),
          ...(g.tags ?? []),
        ]
          .filter(Boolean)
          .some((field) => String(field).toLowerCase().includes(q))
      );
    }

    if (statusFilter !== "all") {
      result = result.filter((g) => (g.status || "draft") === statusFilter);
    }

    return result.slice().sort((a, b) => {
      let aVal: string | number = 0;
      let bVal: string | number = 0;

      switch (sortCol) {
        case "Game":
          aVal = (a.title || "").toLowerCase();
          bVal = (b.title || "").toLowerCase();
          break;
        case "Slug":
          aVal = (a.slug || "").toLowerCase();
          bVal = (b.slug || "").toLowerCase();
          break;
        case "Installs":
          aVal = a.installCount ?? 0;
          bVal = b.installCount ?? 0;
          break;
        case "Install":
          aVal = HEALTH_RANK[healthOf(a, "install").status];
          bVal = HEALTH_RANK[healthOf(b, "install").status];
          break;
        case "Join":
          aVal = HEALTH_RANK[healthOf(a, "party").status];
          bVal = HEALTH_RANK[healthOf(b, "party").status];
          break;
        case "Party":
          aVal = HEALTH_RANK[healthOf(a, "partyOps").status];
          bVal = HEALTH_RANK[healthOf(b, "partyOps").status];
          break;
        case "MP":
          // Unsupported first, since that is the exception worth finding.
          aVal = supportsMultiplayer(a) ? 1 : 0;
          bVal = supportsMultiplayer(b) ? 1 : 0;
          break;
        case "Controller":
          aVal = (supportsController(a) || Boolean(editionControllerSupport?.[a.slug])) ? 1 : 0;
          bVal = (supportsController(b) || Boolean(editionControllerSupport?.[b.slug])) ? 1 : 0;
          break;
        case "Status":
          aVal = (a.status || "").toLowerCase();
          bVal = (b.status || "").toLowerCase();
          break;
        case "Mods":
          aVal = modCounts?.[a.slug] ?? 0;
          bVal = modCounts?.[b.slug] ?? 0;
          break;
        case "Complete":
          aVal = Number(Boolean(a.complete));
          bVal = Number(Boolean(b.complete));
          break;
        case "Published":
          aVal = a.status === "published" && a.publishedAt ? new Date(a.publishedAt).getTime() : 0;
          bVal = b.status === "published" && b.publishedAt ? new Date(b.publishedAt).getTime() : 0;
          break;
        case "Updated":
        default:
          aVal = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
          bVal = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
          break;
      }

      if (aVal < bVal) return sortDir === "asc" ? -1 : 1;
      if (aVal > bVal) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
  }, [rows, deferredQuery, statusFilter, sortCol, sortDir, modCounts, editionControllerSupport]);

  const totalPages = pageSize > 0 ? Math.max(1, Math.ceil(filtered.length / pageSize)) : 1;
  const paginatedRows = useMemo(() => {
    if (pageSize <= 0) return filtered;
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);


  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative max-w-sm flex-1 min-w-[240px]">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name, slug, developer, platform…"
            aria-label="Search games"
            className="h-9 w-full rounded-lg border border-input bg-secondary/50 pr-9 pl-9 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/40 [&::-webkit-search-cancel-button]:appearance-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setPage(1);
              }}
              aria-label="Clear search"
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          )}
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by status"
          className="h-9 rounded-lg border border-input bg-secondary/50 px-3 text-sm font-medium outline-none focus:border-ring focus:ring-2 focus:ring-ring/40"
        >
          <option value="all">All statuses</option>
          {[...CATALOG_STATUSES].reverse().map((status) => (
            <option key={status} value={status}>
              {status.charAt(0).toUpperCase() + status.slice(1)}
            </option>
          ))}
        </select>
      </div>

      {(query || statusFilter !== "all") && (
        <p className="text-xs text-muted-foreground">
          {countGames(filtered)} of {countGames(rows)} game{countGames(rows) === 1 ? "" : "s"}
        </p>
      )}

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-border bg-secondary/40 text-left text-xs tracking-wide text-muted-foreground uppercase">
              <SortableHeader label="Game" sortCol={sortCol} sortDir={sortDir} handleSort={handleSort} />
              <SortableHeader label="Slug" sortCol={sortCol} sortDir={sortDir} handleSort={handleSort} />
              <SortableHeader label="Mods" sortCol={sortCol} sortDir={sortDir} handleSort={handleSort} />
              <SortableHeader label="Installs" sortCol={sortCol} sortDir={sortDir} handleSort={handleSort} />
              <SortableHeader label="MP" sortCol={sortCol} sortDir={sortDir} handleSort={handleSort} />
              <SortableHeader label="Controller" sortCol={sortCol} sortDir={sortDir} handleSort={handleSort} />
              <SortableHeader label="Install" sortCol={sortCol} sortDir={sortDir} handleSort={handleSort} />
              <SortableHeader label="Join" sortCol={sortCol} sortDir={sortDir} handleSort={handleSort} />
              <SortableHeader label="Party" sortCol={sortCol} sortDir={sortDir} handleSort={handleSort} />
              <SortableHeader label="Status" sortCol={sortCol} sortDir={sortDir} handleSort={handleSort} />
              <SortableHeader label="Complete" sortCol={sortCol} sortDir={sortDir} handleSort={handleSort} />
              <SortableHeader label="Published" sortCol={sortCol} sortDir={sortDir} handleSort={handleSort} />
              <SortableHeader label="Updated" sortCol={sortCol} sortDir={sortDir} handleSort={handleSort} />
              <th className="px-4 py-3 font-semibold" />
            </tr>
          </thead>
          <tbody>
            {paginatedRows.length === 0 ? (
              <tr>
                <td colSpan={14} className="px-4 py-8 text-center text-muted-foreground">
                  No games match the current filters.
                </td>
              </tr>
            ) : (
              paginatedRows.map((g) => {
                const editions = editionCounts[g.slug] ?? 0;
                const mods = modCounts?.[g.slug] ?? 0;
                const isComplete = Boolean(g.complete);
                const toggling = pendingSlug === g.slug;
                const statusChanging = statusPendingSlug === g.slug;
                const currentStatus = (g.status || "draft") as CatalogStatus;
                return (
                  <tr key={g.slug} className="border-b border-border bg-card last:border-0 hover:bg-muted/50 transition-colors">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <GameArt game={g} showTitle={false} iconSize="sm" className="size-8 rounded-md" />
                        <span className="font-semibold">{g.title}</span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">{g.slug}</td>
                    <td className="px-4 py-2.5 tabular-nums text-muted-foreground">
                      {mods}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-muted-foreground">
                      {g.installCount ?? 0}
                    </td>
                    <td className="px-4 py-2.5">
                      {(() => {
                        const mp = supportsMultiplayer(g);
                        return (
                          <span
                            title={
                              mp
                                ? "Multiplayer — includes co-op, hotseat, LAN and split-screen"
                                : "No multiplayer support found in features or tags"
                            }
                            className={`inline-block rounded px-2 py-0.5 text-[11px] font-bold ${
                              mp
                                ? "bg-emerald-500/15 text-emerald-500"
                                : "bg-red-500/15 text-red-500"
                            }`}
                          >
                            {mp ? "Yes" : "No"}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-2.5">
                      {(() => {
                        const directCtrl = supportsController(g);
                        const editionCtrl = Boolean(editionControllerSupport?.[g.slug]);
                        const ctrl = directCtrl || editionCtrl;
                        // "No" only when someone answered it. A game nobody has
                        // checked reads Unknown, so gaps stop looking resolved.
                        const answered = typeof g.hasControllerSupport === "boolean" ||
                          (g.controls?.schemes ?? []).some((s) => s?.scheme === "controller" && typeof s.supported === "boolean");
                        const unlisted = g.controls?.unlistedControllerSource;
                        const label = ctrl ? "Yes" : answered ? "No" : unlisted ? "Unlisted" : "Unknown";
                        return (
                          <span
                            title={
                              ctrl
                                ? editionCtrl && !directCtrl
                                  ? "Controller Support enabled via edition (e.g. OpenMW)"
                                  : "Controller / Flightstick Support enabled"
                                : answered
                                  ? "Marked as not supporting controllers"
                                  : unlisted
                                    ? `Native controller support isn't listed at ${unlisted}`
                                    : "Nobody has recorded controller support for this game yet"
                            }
                            className={`inline-block rounded px-2 py-0.5 text-[11px] font-bold ${
                              ctrl
                                ? "bg-emerald-500/15 text-emerald-500"
                                : answered
                                  ? "bg-red-500/15 text-red-500"
                                  : "bg-amber-500/15 text-amber-500"
                            }`}
                          >
                            {label}
                          </span>
                        );
                      })()}
                    </td>
                    {(["install", "party", "partyOps"] as const).map((area) => {
                      const health = healthOf(g, area);
                      const label =
                        area === "party" ? "Join" : area === "partyOps" ? "Party" : "Install";
                      /*
                       * Party health only means something for a game the
                       * launcher can actually party. For a browser game or a
                       * singleplayer one it was a permanently green dot
                       * measuring nothing — noise dressed as a signal.
                       */
                      if (area === "partyOps" && !supportsLauncherParty(g)) {
                        return (
                          <td key={area} className="px-4 py-2.5">
                            <span
                              title={
                                supportsMultiplayer(g)
                                  ? "Multiplayer, but not partyable through the launcher"
                                  : "Not a multiplayer game"
                              }
                              className="text-muted-foreground"
                              aria-label={`Party not applicable for ${g.title}`}
                            >
                              —
                            </span>
                          </td>
                        );
                      }
                      return (
                        <td key={area} className="px-4 py-2.5">
                          {/*
                            The dot is the link now — it used to be a click-to-
                            cycle button with the word "log" beside it, and the
                            colour is read from telemetry rather than set by
                            hand, so there is nothing left to cycle.
                          */}
                          <Link
                            href={`/admin/ops?game=${encodeURIComponent(g.slug)}&area=${area}`}
                            title={healthTitle(label, health)}
                            aria-label={`${label} health ${health.status} for ${g.title}. ${healthTitle(label, health)}`}
                            className="inline-flex items-center rounded-full p-1 transition-colors hover:bg-secondary"
                          >
                            <span
                              className={`size-3.5 rounded-full border border-black/10 ${
                                health.status === "green"
                                  ? "bg-emerald-500"
                                  : health.status === "yellow"
                                    ? "bg-amber-400"
                                    : "bg-red-500"
                              }`}
                            />
                          </Link>
                        </td>
                      );
                    })}
                    <td className="px-4 py-2.5">
                      <select
                        disabled={statusChanging}
                        value={currentStatus}
                        onChange={(e) => void changeStatus(g.slug, e.target.value as CatalogStatus)}
                        aria-label={`Status for ${g.title}`}
                        className={`rounded-md border px-2 py-1 text-xs font-bold outline-none cursor-pointer transition-colors disabled:opacity-50 ${
                          currentStatus === "published"
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                            : currentStatus === "playtest"
                              ? "border-primary/30 bg-primary/10 text-primary"
                            : currentStatus === "testing"
                              ? "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                              : currentStatus === "ready"
                                ? "border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400"
                              : currentStatus === "watchlist"
                                ? "border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
                                : "border-border bg-secondary/60 text-muted-foreground"
                        }`}
                      >
                        {CATALOG_STATUSES.map((statusVal) => (
                          <option key={statusVal} value={statusVal} className="bg-popover text-popover-foreground capitalize">
                            {statusVal.charAt(0).toUpperCase() + statusVal.slice(1)}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        disabled={toggling}
                        onClick={() => void toggleComplete(g.slug, !isComplete)}
                        title="Mark whether catalog info for this title is fully entered"
                        className={
                          isComplete
                            ? "rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary disabled:opacity-60"
                            : "rounded-md border border-border bg-secondary/60 px-2 py-0.5 text-xs font-bold text-muted-foreground disabled:opacity-60"
                        }
                      >
                        {isComplete ? "Yes" : "No"}
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {currentStatus === "published" && g.publishedAt ? (
                        <LocalTime
                          value={new Date(g.publishedAt).toISOString()}
                        />
                      ) : (
                        <span className="text-muted-foreground/40">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      <LocalTime
                        value={g.updatedAt ? new Date(g.updatedAt).toISOString() : null}
                      />
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <Link
                        href={`/admin/games/${g.slug}/editions`}
                        className="mr-3 text-xs font-semibold text-muted-foreground hover:underline"
                      >
                        Editions
                        {editions > 0 && (
                          <span className="ml-1 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-bold">
                            {editions}
                          </span>
                        )}
                      </Link>
                      <Link
                        prefetch={false} href={`/admin/games/${g.slug}/edit`}
                        className="font-semibold text-primary hover:underline"
                      >
                        Edit
                      </Link>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {filtered.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground pt-1">
          <div className="flex items-center gap-2">
            <span>Rows per page:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="h-7 rounded border border-input bg-secondary/50 px-2 text-xs font-semibold outline-none"
            >
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={250}>250</option>
              <option value={-1}>All ({filtered.length})</option>
            </select>
            {pageSize > 0 && (
              <span>
                Showing {Math.min((page - 1) * pageSize + 1, filtered.length)}–
                {Math.min(page * pageSize, filtered.length)} of {filtered.length}
              </span>
            )}
          </div>

          {pageSize > 0 && totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="flex size-7 items-center justify-center rounded border border-border bg-secondary hover:bg-secondary/80 disabled:opacity-40"
                aria-label="Previous page"
              >
                <ChevronLeft className="size-4" />
              </button>
              <span className="px-2 font-semibold">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="flex size-7 items-center justify-center rounded border border-border bg-secondary hover:bg-secondary/80 disabled:opacity-40"
                aria-label="Next page"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
