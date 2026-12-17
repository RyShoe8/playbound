"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LocalTime } from "@/components/LocalTime";
import type { OpsFamily } from "@/lib/admin/opsEvents";
import { formatEventName } from "@/lib/telemetry/eventLabels";

type OpsItem = {
  _id: string;
  event: string;
  properties?: Record<string, unknown>;
  userId?: string | null;
  createdAt: string;
};

export function AdminOpsConsole({
  initialFamily,
  initialGame,
}: {
  initialFamily: OpsFamily;
  initialGame: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [family, setFamily] = useState<OpsFamily>(initialFamily);
  const [gameSlug, setGameSlug] = useState(initialGame);
  const [items, setItems] = useState<OpsItem[]>([]);
  /** userId → username for the ids on the current page. */
  const [usernames, setUsernames] = useState<Record<string, string>>({});
  const [total, setTotal] = useState(0);
  const [range, setRange] = useState("24h");
  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");
  const load = useCallback(async (signal: AbortSignal) => {
    const params = new URLSearchParams();
    params.set("family", family);
    params.set("limit", "80");
    if (gameSlug.trim()) params.set("gameSlug", gameSlug.trim());
    const now = Date.now();
    const hours = range === "1h" ? 1 : range === "7d" ? 168 : 24;
    params.set("from", new Date(now - hours * 60 * 60 * 1000).toISOString());
    try {
      const res = await fetch(`/api/admin/telemetry?${params.toString()}`, { signal });
      if (!res.ok) throw new Error("Could not refresh events (HTTP " + res.status + ")");
      const data = (await res.json()) as {
        items?: OpsItem[];
        usernames?: Record<string, string>;
        total?: number;
      };
      if (signal.aborted) return;
      setError('');
      setItems(Array.isArray(data.items) ? data.items : []);
      setUsernames(data.usernames || {});
      setTotal(Number(data.total) || 0);
    } catch (err) {
      if (!signal.aborted) setError(err instanceof Error ? err.message : "Events unavailable");
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [family, gameSlug, range]);

  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      await load(controller.signal);
      if (!controller.signal.aborted) timer = setTimeout(refresh, 5000);
    }
    let timer = setTimeout(refresh, 0);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [load]);

  /*
   * Keep the URL in step with the game filter.
   *
   * The failure-rate card above is server-rendered from ?game=, while this
   * filter was local state — so typing a slug narrowed the event table while
   * the card kept reporting the whole catalog under a heading that looked
   * scoped. One source of truth instead: the filter writes the query param,
   * the server re-renders the card, and the two always agree.
   *
   * Debounced because this fires per keystroke, and `replace` so filtering
   * does not fill the back button with every prefix of a slug.
   */
  useEffect(() => {
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      if (family !== "all") params.set("family", family);
      const trimmed = gameSlug.trim();
      if (trimmed) params.set("game", trimmed);
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }, 400);
    return () => clearTimeout(timer);
  }, [gameSlug, family, pathname, router]);

  return (
    <div className="space-y-4">
      {error && <p role="alert">{error} · Retrying automatically</p>}
      <div className="flex flex-wrap items-center gap-2">
        {(["all", "launcher", "party", "servers"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFamily(f)}
            className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${
              family === f ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"
            }`}
          >
            {f === "servers" ? "Community Servers" : f}
          </button>
        ))}
        {(["1h", "24h", "7d"] as const).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRange(r)}
            className={`rounded-full px-3 py-1 text-xs font-bold ${
              range === r ? "bg-secondary text-foreground" : "text-muted-foreground"
            }`}
          >
            {r}
          </button>
        ))}
        <input
          value={gameSlug}
          onChange={(e) => setGameSlug(e.target.value)}
          placeholder="Filter game slug"
          className="h-8 rounded-lg border border-input bg-secondary/50 px-3 text-sm"
        />
      </div>

      <p className="text-xs text-muted-foreground">
        {loading ? "Loading…" : `${total} events`} · refreshes every 5s
      </p>

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-border bg-secondary/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="px-3 py-2">Time</th>
              <th className="px-3 py-2">Event</th>
              <th className="px-3 py-2">Game</th>
              <th className="px-3 py-2">User</th>
              <th className="px-3 py-2">Detail</th>
              <th className="px-3 py-2">Scope</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                  No events in this window.
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const props = item.properties || {};
                const slug = typeof props.gameSlug === "string" ? props.gameSlug : "";
                const partyId = typeof props.partyId === "string" ? props.partyId : "";
                const detail =
                  (typeof props.message === "string" && props.message) ||
                  (typeof props.code === "string" && props.code) ||
                  (typeof props.host === "string" && `${props.host}:${props.port || ""}`) ||
                  "";
                const isFailure = item.event.includes("failed") || item.event === "error" || item.event.includes("blocked");
                const isRecovery = item.event.includes("recovery") || item.event.includes("rotated");
                const edition = typeof props.editionSlug === "string" ? props.editionSlug : "";
                const profileKey = typeof props.profileKey === "string" ? props.profileKey : "";
                return (
                  <tr key={String(item._id)} className="border-b border-border last:border-0 hover:bg-muted/10 transition-colors">
                    <td className="px-3 py-2 text-muted-foreground">
                      <LocalTime value={item.createdAt} />
                    </td>
                    <td className={`px-3 py-2 font-semibold ${isFailure ? "text-red-500 font-bold" : isRecovery ? "text-amber-500 font-medium" : ""}`}>
                      {formatEventName(item.event)}
                    </td>
                    <td className="px-3 py-2">
                      {slug ? (
                        <div className="flex flex-col">
                          <Link prefetch={false} href={`/admin/games/${slug}/edit`} className="text-primary hover:underline font-medium">
                            {slug}
                          </Link>
                          {edition && <span className="text-[11px] text-muted-foreground">{edition}</span>}
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    {/* Username when the id still resolves; the id tail is the
                        fallback for deleted accounts and anonymous events. */}
                    <td
                      className={`px-3 py-2 text-xs ${
                        item.userId && usernames[String(item.userId)]
                          ? "font-semibold text-foreground"
                          : "font-mono text-muted-foreground"
                      }`}
                      title={item.userId ? String(item.userId) : undefined}
                    >
                      {item.userId
                        ? usernames[String(item.userId)] || String(item.userId).slice(-8)
                        : "—"}
                    </td>
                    <td className="max-w-xs truncate px-3 py-2 text-muted-foreground" title={detail}>
                      {detail || "—"}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-muted-foreground">
                      {partyId ? `party:${partyId.slice(-8)}` : profileKey ? profileKey : "—"}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
