"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {uniqueServers,serverInfo} from "../../../public/library-owned/serverTools.mjs";
import {estimateLatencyMs} from "@/lib/servers/latencyEstimate";
import { Lock, RefreshCw, Users } from "@/components/icons";
import { activityTotals } from "@/lib/servers/populationSummary";
import type { GameServer } from "@/lib/servers/types";
import { usePartyStore } from "@/stores/partyStore";

type ServersResponse = {
  supported?: boolean;
  servers?: GameServer[];
  error?: string;
};

function sumPlayers(servers: GameServer[]): number {
  return servers.reduce((n, s) => n + (Number(s.players) || 0), 0);
}

function formatPlayers(n: number): string {
  return n.toLocaleString();
}

function formatLocation(server: GameServer): string {
  const loc = server.location;
  if (!loc) return "";
  if (loc.region && loc.region.length > 2) return loc.region;
  const code = loc.countryCode?.toUpperCase();
  if (code && code !== "ZZ" && code !== "XX") return code;
  return "";
}

function serverKey(server: GameServer): string {
  return server.id || `${server.host}:${server.port}`;
}

type ServerListEntry = { at: number; servers: GameServer[]; error: string | null };

/*
 * One server list per game, shared by every mount.
 *
 * The API route is CDN-cached for 30s, so refetching more often than that
 * cannot return anything new — and the party panel mounts this in two places
 * (the count and the picker) and remounts on party updates. The cache makes a
 * remount instant instead of another round trip, and `inFlight` keeps two
 * mounts in the same tick from both asking.
 */
const SERVER_LIST_TTL_MS = 30_000;
const serverListCache = new Map<string, ServerListEntry>();
const serverListInFlight = new Map<string, Promise<ServerListEntry>>();

async function loadServerList(url: string, force = false): Promise<ServerListEntry> {
  const cached = serverListCache.get(url);
  if (!force && cached && Date.now() - cached.at < SERVER_LIST_TTL_MS) return cached;
  const pending = serverListInFlight.get(url);
  if (pending) return pending;

  const run = (async (): Promise<ServerListEntry> => {
    let entry: ServerListEntry;
    try {
      const res = await fetch(url, {
        cache: force ? "no-store" : "default",
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as ServersResponse;
      entry = {
        at: Date.now(),
        servers: Array.isArray(data.servers) ? data.servers : [],
        error: data.error || null,
      };
    } catch {
      // Keep the last good list rather than blanking a picker mid-scroll.
      entry = {
        at: Date.now(),
        servers: cached?.servers ?? [],
        error: "Couldn't load servers.",
      };
    }
    serverListCache.set(url, entry);
    return entry;
  })().finally(() => {
    serverListInFlight.delete(url);
  });

  serverListInFlight.set(url, run);
  return run;
}

/**
 * Server list for a game, read when it appears and when asked.
 *
 * No timer: the endpoint is a shared 30s cache, and a picker polling it in the
 * background would spend requests re-reading the same bytes. The refresh
 * button beside the list is how a stale count gets replaced.
 */
function useGameServers(slug: string | null | undefined, edition?: string | null) {
  const url = slug
    ? `/api/games/${encodeURIComponent(slug)}/servers?partyEdition=${encodeURIComponent(edition || "official")}`
    : null;
  const [loaded, setLoaded] = useState<{ url: string; entry: ServerListEntry } | null>(null);
  const [loading, setLoading] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /*
   * Derived during render rather than reset in an effect: switching games
   * falls back to whatever the cache already holds for the new one, which is
   * usually a complete list and always better than a flash of "loading".
   */
  const entry = url
    ? loaded?.url === url
      ? loaded.entry
      : serverListCache.get(url) ?? null
    : null;

  const refresh = useCallback(
    async (force = false) => {
      if (!url) return;
      setLoading(true);
      const next = await loadServerList(url, force);
      if (!mounted.current) return;
      setLoaded({ url, entry: next });
      setLoading(false);
    },
    [url]
  );

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    // Straight to the shared loader, so a cache hit lands without a spinner
    // and without a second render pass.
    void loadServerList(url).then((entry) => {
      if (!cancelled) setLoaded({ url, entry });
    });
    return () => {
      cancelled = true;
    };
  }, [url]);

  return { servers: entry?.servers ?? null, error: entry?.error ?? null, loading, refresh };
}

/** Live player count for the party's game, when a provider exists. */
export function PartyGameOnlineCount({ gameSlug, editionSlug }: { gameSlug: string; editionSlug?: string | null }) {
  const { servers, loading } = useGameServers(gameSlug, editionSlug);
  if (!servers || servers.length === 0) {
    return loading ? (
      <p className="mt-1.5 text-xs text-muted-foreground">{"Checking who's online…"}</p>
    ) : null;
  }
  const { players } = activityTotals(servers);
  if (players <= 0 && servers.every((s) => s.players == null)) return null;
  return (
    <p className="mt-1.5 text-xs text-muted-foreground flex items-center gap-1">
      <Users className="size-3" />
      {formatPlayers(players)} playing online
    </p>
  );
}

/**
 * Why the viewer cannot pick right now, or null when they can.
 *
 * `ready` is the ordering the panel teaches: the server is the last thing
 * settled before Join Game, so the list is inert — and says so — until the
 * leader has readied up.
 */
export type PartyPublicServerGate = "leader" | "ready" | "locked";

export function PartyPublicServerPicker({
  partyId,
  gameSlug,
  editionSlug,
  selectedId,
  selectedName,
  selectedHost,
  selectedPort,
  gate = null,
}: {
  partyId: string;
  gameSlug: string;
  editionSlug?: string | null;
  selectedId?: string | null;
  selectedName?: string | null;
  selectedHost?: string | null;
  selectedPort?: number | null;
  gate?: PartyPublicServerGate | null;
}) {
  const canPick = gate === null;
  /*
   * Members and in-game parties get the pick, not the catalogue: a list of
   * servers nobody at this screen can choose is noise, and skipping it skips
   * the fetch behind it too.
   */
  const showList = gate === null || gate === "ready";
  const setPublicServer = usePartyStore((s) => s.setPublicServer);
  const { servers: rows, error, loading, refresh } = useGameServers(showList ? gameSlug : null, editionSlug);
  const [geo,setGeo]=useState<{lat:number;lon:number}|null>(null);
  useEffect(()=>{
    if(!showList)return;
    const abort=new AbortController();
    void fetch("/api/geo/me",{signal:abort.signal,cache:"no-store"}).then(r=>r.ok?r.json():null)
      .then(g=>{if(Number.isFinite(g?.lat)&&Number.isFinite(g?.lon))setGeo(g)}).catch(()=>{});
    return ()=>abort.abort();
  },[showList]);
  const servers = useMemo(() => rows ? uniqueServers(rows).filter(row => row.port > 0 && row.gameType !== "steam-concurrent" && !row.id?.startsWith("steam-concurrent:")) : null, [rows]);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const list = [...(servers || [])].sort((a, b) => (b.players || 0) - (a.players || 0));
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((s) => {
      const hay = [s.name, s.host, s.map, s.gameType, formatLocation(s)].join(" ").toLowerCase();
      return hay.includes(q);
    });
  }, [servers, query]);

  async function pick(server: GameServer) {
    if (!canPick) return;
    const id = serverKey(server);
    setBusyId(id);
    try {
      await setPublicServer(partyId, {
        id,
        name: server.name,
        host: server.host,
        port: server.port,
        mod: server.mod || null,
        protected: server.protected,
      });
    } finally {
      setBusyId(null);
    }
  }

  const selectedKey =
    selectedId || (selectedHost && selectedPort ? `${selectedHost}:${selectedPort}` : null);
  const players = servers ? sumPlayers(servers) : 0;
  const hasSelection = Boolean(selectedName || selectedHost);

  const gateNote =
    gate === "leader"
      ? hasSelection
        ? null
        : "Your party leader picks the server — you'll join whatever they choose."
      : gate === "locked"
        ? "Locked while the party is in a game."
        : gate === "ready"
          ? "Ready up first. Choosing the server is the last step before Join Game."
          : null;

  return (
    <div className="w-full rounded-xl border border-border bg-secondary/30 p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            Public server
          </p>
          {hasSelection ? (
            <p className="mt-1.5 text-base font-semibold">
              {selectedName || `${selectedHost}:${selectedPort}`}
              {selectedHost && selectedPort ? (
                <span className="ml-2 font-mono text-sm font-normal text-muted-foreground">
                  {selectedHost}:{selectedPort}
                </span>
              ) : null}
            </p>
          ) : (
            <p className="mt-1.5 text-base text-muted-foreground">
              {canPick
                ? "Choose where the party plays, then hit Join Game."
                : "No server chosen yet."}
            </p>
          )}
        </div>
        {showList ? (
          <div className="flex items-center gap-2">
            {servers && servers.length > 0 ? (
              <span className="text-sm text-muted-foreground">
                {formatPlayers(players)} playing across {servers.length} server
                {servers.length === 1 ? "" : "s"}
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => void refresh(true)}
              className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground"
              title="Refresh server list"
            >
              <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        ) : null}
      </div>

      {gateNote ? (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 ${
            gate === "ready"
              ? "border border-primary/30 bg-primary/5"
              : "border border-border bg-background/60"
          }`}
        >
          <p className="text-xs font-semibold">{gateNote}</p>
        </div>
      ) : null}

      {!showList ? null : (
        <>
          {servers && servers.length > 8 ? (
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search servers…"
              className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
            />
          ) : null}

          {error ? <p className="text-xs text-destructive">{error}</p> : null}

          {loading && !servers ? (
            <p className="text-xs text-muted-foreground">Loading servers…</p>
          ) : filtered.length === 0 ? (
            <p className="text-xs text-muted-foreground">No public servers listed right now.</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto divide-y divide-border rounded-lg border border-border bg-background">
              {filtered.map((server) => {
                const id = serverKey(server);
                const selected =
                  selectedKey === id ||
                  (selectedHost === server.host && selectedPort === server.port);
                const loc = formatLocation(server);
                const {endpoint,title,occupancy}=serverInfo(server);
                const ping=geo&&server.location?.lat!=null&&server.location.lon!=null
                  ? estimateLatencyMs(geo.lat,geo.lon,server.location.lat,server.location.lon) : null;
                return (
                  <li key={endpoint} className="min-w-0 [overflow-wrap:anywhere]">
                    <button
                      type="button"
                      disabled={!canPick || busyId === id}
                      onClick={() => void pick(server)}
                      className={`w-full text-left px-4 py-3.5 text-sm transition-colors ${
                        selected ? "bg-primary/10" : canPick ? "hover:bg-secondary/80" : ""
                      } disabled:cursor-not-allowed disabled:opacity-70`}
                    >
                      <span className="flex flex-wrap items-start justify-between gap-3">
                        <span className="text-base font-semibold leading-snug min-w-0">
                          {server.protected ? (
                            <Lock className="inline size-3 mr-1 -mt-0.5" />
                          ) : null}
                          {title}
                        </span>
                        <span className="shrink-0 text-muted-foreground tabular-nums">
                          {occupancy} players
                          <span className="ml-3" title="Estimated from your region and the server location">{ping!=null ? "Est. "+ping+" ms" : "Ping unavailable"}</span>
                        </span>
                      </span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                        <span
                          className="min-w-0 max-w-full font-mono text-xs hover:text-foreground inline-flex items-center gap-1 cursor-pointer bg-secondary/70 hover:bg-secondary px-1.5 py-0.5 rounded border border-border/40 transition-colors"
                          onClick={(e) => {
                            e.stopPropagation();
                            const addr = endpoint;
                            void navigator.clipboard?.writeText(addr);
                            const t = e.currentTarget;
                            const prev = t.textContent;
                            t.textContent = "Copied!";
                            setTimeout(() => {
                              t.textContent = prev;
                            }, 1500);
                          }}
                          title="Click to copy server IP:port"
                        >
                          {endpoint}
                        </span>
                        {server.map ? <span>{server.map}</span> : null}
                        {loc ? <span>{loc}</span> : null}
                        {server.gameType ? <span>{server.gameType}</span> : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
