"use client";
import { pageHref } from "@/lib/designPreview";
import { compareRecommendedServers, compareServerRows, serverLocationLabel as formatLocation } from "@/lib/servers/sort";
import { matchesServerSearch } from "@/lib/servers/search";
import { PremiumSelect } from "@/components/ui/PremiumSelect";
import { Checkbox } from "@/components/ui/Checkbox";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  choosablePublicEditions,
  type EditionOption,
} from "@/lib/servers/editionOptions";
import { Lock, RefreshCw, Server, Users } from "lucide-react";
import { launcherJoinUrl, launcherPlayUrl, isOneClickSlug } from "@/lib/launcher";
import type { GameServer } from "@/lib/servers/types";
import {uniqueServers,serverInfo} from "../../public/library-owned/serverTools.mjs";
import { estimateLatencyMs } from "@/lib/servers/latencyEstimate";
import { EmptyHint } from "@/components/ui/bits";
import { LauncherInstallButton } from "@/components/LauncherInstallButton";
import { cn } from "@/lib/utils";
import { telemetry } from "@/lib/telemetry";
import { useCompatibilityFilter } from "@/hooks/useCompatibilityFilter";
import { isGameCompatible } from "@/lib/compatibility/compatibility";
import { usePartyStore } from "@/stores/partyStore";

const WITH_PLAYERS_PREF = "playbound_servers_with_players";

function readWithPlayersPref(): boolean {
  try {
    const v = localStorage.getItem(WITH_PLAYERS_PREF);
    if (v === null) return true;
    return v === "true";
  } catch {
    return true;
  }
}

function subscribeWithPlayersPref(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener("playbound:players-pref", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("playbound:players-pref", onChange);
  };
}

const serverWithPlayersPref = () => true;

type IndexGame = {
  slug: string;
  title: string;
  supported: boolean;
  /** False when the game has dedicated servers but no public list to read. */
  publicList?: boolean;
  platforms?: string[];
  browserPlayable?: boolean;
  steamDeck?: boolean;
  testing?: boolean;
  status?: string;
};

type CatalogMod = {
  slug: string;
  title: string;
  baseGameSlug: string;
  baseSupported?: boolean;
  baseHasServers?: boolean;
};


type Props = {
  installedGameSlugs: string[];
  installedModSlugs: string[];
  signedIn: boolean;
  /** When set, hide games whose resolved access is VALUE (FREE discovery mode). */
  allowedSlugs?: string[] | null;
  installedOnly?: boolean;
  onInstalledOnlyChange?: (val: boolean) => void;
  hideInstalledToggle?: boolean;
};

type ApiResponse = {
  supported: boolean;
  servers: GameServer[];
  updatedAt?: string;
  error?: string;
};

type ViewerGeo = {
  countryCode: string | null;
  lat: number | null;
  lon: number | null;
};

type SortKey = "name" | "players" | "map" | "location" | "est";
type SortDir = "asc" | "desc";

const SORT_DEFAULT_DIR: Record<SortKey, SortDir> = {
  name: "asc",
  players: "desc",
  map: "asc",
  location: "asc",
  est: "asc",
};

function formatEstMs(ms: number | null): string {
  if (ms == null) return "—";
  return `~${ms} ms`;
}

function norm(s: string): string {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function filterServersForMod(servers: GameServer[], mod: CatalogMod): {
  matched: boolean;
  servers: GameServer[];
} {
  const needles = [mod.slug, mod.title].map(norm).filter(Boolean);
  const matched = servers.filter((s) => {
    const gt = norm(s.gameType || "");
    if (!gt) return false;
    return needles.some((n) => gt.includes(n) || n.includes(gt));
  });
  if (matched.length) return { matched: true, servers: matched };
  return { matched: false, servers };
}


export function GlobalServerBrowser({
  installedGameSlugs,
  installedModSlugs,
  signedIn,
  allowedSlugs = null,
  installedOnly: propInstalledOnly,
  onInstalledOnlyChange,
  hideInstalledToggle = false,
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryGame = searchParams.get("game")?.trim() || "";
  const queryMod = searchParams.get("mod")?.trim() || "";
  const queryEdition = searchParams.get("edition")?.trim() || "";

  const installedGames = useMemo(() => new Set(installedGameSlugs), [installedGameSlugs]);
  const installedMods = useMemo(() => new Set(installedModSlugs), [installedModSlugs]);

  const [games, setGames] = useState<IndexGame[]>([]);
  const [mods, setMods] = useState<CatalogMod[]>([]);
  const [editions, setEditions] = useState<EditionOption[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [gameSlug, setGameSlug] = useState(queryGame);
  const [modSlug, setModSlug] = useState(queryMod);
  const [editionSlug, setEditionSlug] = useState(queryEdition);
  const [internalInstalledOnly, setInternalInstalledOnly] = useState(false);
  const installedOnly = propInstalledOnly !== undefined ? propInstalledOnly : internalInstalledOnly;
  const setInstalledOnly = onInstalledOnlyChange || setInternalInstalledOnly;
  const withPlayersOnly = useSyncExternalStore(
    subscribeWithPlayersPref, readWithPlayersPref, serverWithPlayersPref
  );
  const [search, setSearch] = useState("");
  const [data, setData] = useState<ApiResponse | null>(null);
  const [viewer, setViewer] = useState<ViewerGeo | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [filterNote, setFilterNote] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("players");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [recommendedOrder, setRecommendedOrder] = useState(true);
  const { mode, device } = useCompatibilityFilter();
  const { activeParty, createParty, setPublicServer } = usePartyStore();
  const [partyTargeting, setPartyTargeting] = useState<string | null>(null);
  const lastViewedSlug = useRef<string | null>(null);
  const urlSyncSkip = useRef(true);

  async function handleJoinWithParty(server: GameServer) {
    const srvKey = server.id || `${server.host}:${server.port}`;
    const targetSlug = server.gameSlug || effectiveGameSlug;
    if (!targetSlug) return;
    setPartyTargeting(srvKey);
    try {
      let partyId = activeParty?.id;
      if (!partyId) {
        const newParty = await createParty({
          gameSlug: targetSlug,
          hostMode: "public",
          name: `${server.name} Party`,
          visibility: "public",
        });
        partyId = newParty?.id;
      }
      if (partyId) {
        await setPublicServer(partyId, {
          id: server.id || srvKey,
          name: server.name,
          host: server.host,
          port: server.port,
          mod: server.mod || null,
          protected: server.protected,
        });
        router.push(pageHref(`/party/${partyId}`));
      }
    } catch (err) {
      console.error("Failed to join server with party:", err);
    } finally {
      setPartyTargeting(null);
    }
  }

  function setSort(key: SortKey) {
    setRecommendedOrder(false);
    if (!recommendedOrder && key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(SORT_DEFAULT_DIR[key]);
    }
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [serversRes, modsRes] = await Promise.all([
          fetch("/api/launcher/servers", { cache: "no-store", credentials: "same-origin" }),
          fetch("/api/launcher/mods", { cache: "no-store", credentials: "same-origin" }),
        ]);
        const serversJson = serversRes.ok ? await serversRes.json() : { games: [] };
        const modsJson = modsRes.ok ? await modsRes.json() : { mods: [] };
        if (cancelled) return;
        const allowed = allowedSlugs ? new Set(allowedSlugs) : null;
        const supported = (serversJson.games || []).filter(
          (g: IndexGame) => g.supported && (!allowed || allowed.has(g.slug))
        );
        setGames(supported);
        const allowedMods = allowed
          ? (modsJson.mods || []).filter((m: CatalogMod) => allowed.has(m.baseGameSlug))
          : modsJson.mods || [];
        setMods(allowedMods);
        if (queryGame && supported.some((g: IndexGame) => g.slug === queryGame)) {
          setGameSlug(queryGame);
        } else {
          setGameSlug((prev) =>
            prev && supported.some((g: IndexGame) => g.slug === prev) ? prev : ""
          );
        }
        if (queryMod) setModSlug(queryMod);
        if (queryEdition) setEditionSlug(queryEdition);
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) setCatalogLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [queryGame, queryMod, queryEdition, allowedSlugs]);

  const visibleGames = useMemo(() => {
    let list = games;
    if (mode === "compatible") {
      list = list.filter((g) =>
        isGameCompatible(
          {
            platforms: g.platforms,
            browserPlayable: g.browserPlayable,
            steamDeck: g.steamDeck,
          },
          device.type
        )
      );
    }
    if (installedOnly) list = list.filter((g) => installedGames.has(g.slug));
    return list;
  }, [games, installedOnly, installedGames, mode, device.type]);

  const effectiveGameSlug = visibleGames.some((g) => g.slug === gameSlug) ? gameSlug : "";

  // Load editions when game changes.
  useEffect(() => {
    let cancelled = false;
    if (!effectiveGameSlug) {
      return;
    }
    (async () => {
      try {
        const res = await fetch(
          `/api/games/${encodeURIComponent(effectiveGameSlug)}/editions`,
          { cache: "no-store" }
        );
        if (!res.ok || cancelled) return;
        const json = await res.json();
        const list = (json.editions || []) as EditionOption[];
        if (!cancelled) setEditions(list);
      } catch {
        if (!cancelled) setEditions([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [effectiveGameSlug]);

  const editionOptions = useMemo(
    () => choosablePublicEditions(effectiveGameSlug ? editions : []),
    [effectiveGameSlug, editions]
  );
  const editionMode = editionOptions.length >= 1;

  const editionNameBySlug = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of editionOptions) map.set(e.slug, e.name);
    return map;
  }, [editionOptions]);

  const visibleMods = useMemo(() => {
    if (editionMode) return [];
    let list = mods.filter(
      (m) => m.baseGameSlug === effectiveGameSlug && (m.baseSupported || m.baseHasServers)
    );
    if (installedOnly) list = list.filter((m) => installedMods.has(m.slug));
    return list;
  }, [mods, effectiveGameSlug, installedOnly, installedMods, editionMode]);

  const effectiveModSlug = useMemo(() => {
    if (editionMode) return "";
    return modSlug && visibleMods.some((m) => m.slug === modSlug) ? modSlug : "";
  }, [visibleMods, modSlug, editionMode]);

  const effectiveEditionSlug = useMemo(() => {
    if (!editionMode) return "";
    return editionSlug && editionOptions.some((e) => e.slug === editionSlug) ? editionSlug : "";
  }, [editionMode, editionSlug, editionOptions]);

  // Keep URL shareable (game + edition/mod) on whatever page embeds the browser.
  useEffect(() => {
    if (!catalogLoaded) return;
    if (urlSyncSkip.current) {
      urlSyncSkip.current = false;
      return;
    }
    const basePath = window.location.pathname || "/multiplayer";
    const params = new URLSearchParams(window.location.search);
    if (effectiveGameSlug) {
      params.set("game", effectiveGameSlug);
    } else {
      params.delete("game");
    }
    if (editionMode && effectiveEditionSlug) {
      params.set("edition", effectiveEditionSlug);
    } else {
      params.delete("edition");
    }
    if (!editionMode && effectiveModSlug) {
      params.set("mod", effectiveModSlug);
    } else {
      params.delete("mod");
    }
    const qs = params.toString();
    const next = qs ? `${basePath}?${qs}` : basePath;
    const current = `${window.location.pathname}${window.location.search}`;
    if (current !== next) {
      router.replace(next, { scroll: false });
    }
  }, [
    catalogLoaded,
    effectiveGameSlug,
    effectiveEditionSlug,
    effectiveModSlug,
    editionMode,
    router,
  ]);

  const requestSeq = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const viewerGeoFetched = useRef(false);
  const listCache = useRef(new Map<string, ApiResponse>());

  const loadServers = useCallback(
    async (slug: string, mod: CatalogMod | null, edition = "", editionLabel = "") => {
      const isCommunity = !slug || slug === "community";
      const seq = ++requestSeq.current;
      const isStale = () => seq !== requestSeq.current;

      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;

      const applyFilters = (raw: GameServer[]) => {
        let servers = uniqueServers(raw);
        setFilterNote("");
        if (isCommunity) {
          setFilterNote("Showing PlayBound community servers.");
          return servers;
        }
        if (mod) {
          const filtered = filterServersForMod(servers, mod);
          setFilterNote(
            filtered.matched
              ? `Showing servers matching ${mod.title}.`
              : `No gameType match for ${mod.title} — showing all ${slug} servers.`
          );
          servers = filtered.matched ? filtered.servers : servers;
        } else if (edition) {
          const needle = edition.toLowerCase();
          const matched = servers.filter((s) => (s.gameType || "").toLowerCase() === needle);
          const label = editionLabel || edition;
          const taggedByEdition = servers.some((s) =>
            (s.gameType || "").toLowerCase() === needle
          );
          if (taggedByEdition) {
            setFilterNote(`Showing servers for ${label}.`);
            servers = matched;
          } else {
            const anyTagged = servers.some((s) => s.gameType);
            setFilterNote(
              anyTagged
                ? `${slug} servers aren't tagged by edition — showing all of them.`
                : `Showing all ${slug} servers; this game doesn't report editions.`
            );
          }
        }
        return servers;
      };

      const cacheKey = isCommunity ? "community" : slug;
      const cached = listCache.current.get(cacheKey);
      if (cached) {
        const servers = applyFilters(Array.isArray(cached.servers) ? cached.servers : []);
        setData({ ...cached, servers });
      } else {
        setData(null);
      }

      setLoading(true);
      if (!cached) setFilterNote("");
      try {
        const needGeo = !viewerGeoFetched.current;
        const [serversRes, geoRes] = await Promise.all([
          fetch(isCommunity ? "/api/community-servers" : `/api/games/${encodeURIComponent(slug)}/servers`, {
            credentials: "same-origin",
            signal: ac.signal,
          }),
          needGeo
            ? fetch("/api/geo/me", { cache: "no-store", signal: ac.signal }).catch(() => null)
            : Promise.resolve(null),
        ]);
        if (isStale() || ac.signal.aborted) return;

        const json = serversRes.ok
          ? ((await serversRes.json()) as ApiResponse)
          : { supported: false, servers: [] };
        if (isStale()) return;

        listCache.current.set(cacheKey, json);
        if (listCache.current.size > 12) {
          const oldest = listCache.current.keys().next().value;
          if (oldest) listCache.current.delete(oldest);
        }

        if (geoRes?.ok) {
          const geo = await geoRes.json();
          viewerGeoFetched.current = true;
          setViewer({
            countryCode: geo.countryCode ?? null,
            lat: geo.lat ?? null,
            lon: geo.lon ?? null,
          });
        } else if (needGeo) {
          viewerGeoFetched.current = true;
        }

        const servers = applyFilters(Array.isArray(json.servers) ? json.servers : []);
        setData({ ...json, servers });
        if (slug && lastViewedSlug.current !== slug) {
          lastViewedSlug.current = slug;
          void telemetry.track("server_viewed", { gameSlug: slug });
        }
      } catch {
        if (ac.signal.aborted || isStale()) return;
        if (!cached) setData({ supported: false, servers: [] });
      } finally {
        if (!isStale()) setLoading(false);
      }
    },
    []
  );

  /*
   * Mods and edition names arrive asynchronously after the first load. Read
   * them through refs so their arrival does not refetch the list — the browser
   * loads once per selection and otherwise only on Refresh.
   */
  const modsRef = useRef(mods);
  const editionNamesRef = useRef(editionNameBySlug);
  // Declared before the load effect so it runs first in the same commit.
  useEffect(() => {
    modsRef.current = mods;
    editionNamesRef.current = editionNameBySlug;
  }, [mods, editionNameBySlug]);

  useEffect(() => {
    const mod = effectiveModSlug
      ? modsRef.current.find((m) => m.slug === effectiveModSlug) || null
      : null;
    const editionLabel = effectiveEditionSlug
      ? editionNamesRef.current.get(effectiveEditionSlug) || effectiveEditionSlug
      : "";
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadServers(effectiveGameSlug, mod, effectiveEditionSlug, editionLabel);
    return () => {
      abortRef.current?.abort();
    };
  }, [effectiveGameSlug, effectiveModSlug, effectiveEditionSlug, loadServers]);

  const estFor = useCallback(
    (s: GameServer) => {
      if (viewer?.lat == null || viewer?.lon == null) return null;
      if (s.location?.lat == null || s.location?.lon == null) return null;
      return estimateLatencyMs(viewer.lat, viewer.lon, s.location.lat, s.location.lon);
    },
    [viewer]
  );

  const selectedGame = games.find((g) => g.slug === effectiveGameSlug);
  const hostedOnly = selectedGame?.publicList === false;

  const listedServers = useMemo(() => {
    const list = data?.servers || [];
    // Without a public list, a Steam player total is the only non-server row.
    return hostedOnly ? list.filter((s) => s.gameType !== "steam-concurrent") : list;
  }, [data, hostedOnly]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = listedServers;
    /*
     * Most master lists are mostly empty servers — an idle box still answers a
     * query — so an unfiltered browser buries the handful worth joining. Null
     * counts are dropped too: a server that does not report its population is
     * not evidence of anyone being on it.
     */
    if (withPlayersOnly) {
      list = list.filter((s) => Number(s.players) > 0);
    }
    if (q) {
      list = list.filter((s) => {
        const editionLabel = s.gameType
          ? editionNameBySlug.get(s.gameType) || s.gameType
          : "";
        return matchesServerSearch(s, q, editionLabel);
      });
    }
    const sorted = list.slice().sort((a, b) => recommendedOrder
      ? compareRecommendedServers(a, b, estFor)
      : compareServerRows(a, b, sortKey, sortDir, estFor));
    return sorted;
  }, [listedServers, search, withPlayersOnly, sortKey, sortDir, recommendedOrder, estFor, editionNameBySlug]);

  const totalPlayers = useMemo(
    () => rows.reduce((sum, s) => sum + (Number(s.players) || 0), 0),
    [rows]
  );

  const selectedTitle = selectedGame?.title || effectiveGameSlug;

  function sortLabel(key: SortKey, label: string, title?: string) {
    const active = !recommendedOrder && sortKey === key;
    const arrow = active ? (sortDir === "asc" ? " ↑" : " ↓") : "";
    return (
      <th className="px-3 py-2.5 font-semibold" title={title}
        aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : "none"}>
        <button
          type="button"
          onClick={() => setSort(key)}
          title={title}
          className={cn(
            "inline-flex items-center gap-0.5 uppercase tracking-wide transition-colors",
            active ? "text-foreground" : "hover:text-foreground"
          )}
        >
          {label}
          {arrow}
        </button>
      </th>
    );
  }

  function selectGame(next: string) {
    setRecommendedOrder(true);
    setGameSlug(next);
    setModSlug("");
    setEditionSlug("");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-[160px] flex-1 flex-col gap-1 text-xs font-semibold text-muted-foreground">
          Game
          <PremiumSelect
            value={effectiveGameSlug}
            onChange={(e) => selectGame(e.target.value)}
            disabled={!catalogLoaded || visibleGames.length === 0}
            className="h-10 rounded-xl border border-border bg-secondary px-3 text-sm font-bold text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/40 disabled:opacity-50"
          >
            <option value="">PlayBound Community Servers</option>
            {visibleGames.map((g) => (
              <option key={g.slug} value={g.slug}>
                {g.title}
                {g.testing ? " · Testing" : ""}
              </option>
            ))}
          </PremiumSelect>
        </label>

        {editionMode ? (
          <label className="flex min-w-[160px] flex-1 flex-col gap-1 text-xs font-semibold text-muted-foreground">
            Edition
            <PremiumSelect
              value={effectiveEditionSlug}
              onChange={(e) => {
                setRecommendedOrder(true);
                setEditionSlug(e.target.value);
                setModSlug("");
              }}
              disabled={!effectiveGameSlug}
              className="h-10 rounded-xl border border-border bg-secondary px-3 text-sm font-bold text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/40 disabled:opacity-50"
            >
              <option value="">All editions</option>
              {editionOptions.map((e) => (
                <option key={e.slug} value={e.slug}>
                  {e.name}
                </option>
              ))}
            </PremiumSelect>
          </label>
        ) : (
          <label className="flex min-w-[160px] flex-1 flex-col gap-1 text-xs font-semibold text-muted-foreground">
            Mod
            <PremiumSelect
              value={effectiveModSlug}
              onChange={(e) => {
                setRecommendedOrder(true);
                setModSlug(e.target.value);
                setEditionSlug("");
              }}
              disabled={!effectiveGameSlug}
              className="h-10 rounded-xl border border-border bg-secondary px-3 text-sm font-bold text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/40 disabled:opacity-50"
            >
              <option value="">Base game</option>
              {visibleMods.map((m) => (
                <option key={m.slug} value={m.slug}>
                  {m.title}
                </option>
              ))}
            </PremiumSelect>
          </label>
        )}

        <label className="flex min-w-[180px] flex-[1.2] flex-col gap-1 text-xs font-semibold text-muted-foreground">
          Search
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Name, map, players…"
            className="h-10 rounded-xl border border-border bg-secondary px-3 text-sm font-semibold text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/40"
          />
        </label>
        {!hideInstalledToggle && (
          <div
            className={cn(
              "flex h-10 items-center rounded-xl border border-border bg-secondary px-3.5 text-sm font-semibold",
              !signedIn && "opacity-60"
            )}
            title={!signedIn ? "Sign in and sync the launcher to use Installed only" : undefined}
          >
            <Checkbox
              checked={installedOnly}
              disabled={!signedIn}
              onCheckedChange={setInstalledOnly}
              label="Installed only"
            />
          </div>
        )}
        <div className="flex h-10 items-center rounded-xl border border-border bg-secondary px-3.5 text-sm font-semibold">
          <Checkbox
            checked={withPlayersOnly}
            onCheckedChange={(next) => {
              try {
                localStorage.setItem(WITH_PLAYERS_PREF, String(next));
                window.dispatchEvent(new Event("playbound:players-pref"));
              } catch {
                /* ignore */
              }
            }}
            label="Servers With Players"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            listCache.current.delete(effectiveGameSlug);
            const mod = effectiveModSlug
              ? mods.find((m) => m.slug === effectiveModSlug) || null
              : null;
            const editionLabel = effectiveEditionSlug
              ? editionNameBySlug.get(effectiveEditionSlug) || effectiveEditionSlug
              : "";
            void loadServers(effectiveGameSlug, mod, effectiveEditionSlug, editionLabel);
          }}
          className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border bg-secondary px-3 text-xs font-bold"
        >
          <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      {!signedIn && !hideInstalledToggle && (
        <p className="text-xs text-muted-foreground">
          <Link href="/login?callbackUrl=/multiplayer" className="font-semibold text-primary hover:underline">
            Sign in
          </Link>{" "}
          and connect the launcher to filter by installed games
          {editionMode ? "" : " and mods"}.
        </p>
      )}
      {recommendedOrder && <p className="text-xs text-muted-foreground">Populated servers first, then lowest estimated ping. Click a column to change the order.</p>}
      {filterNote && <p className="text-xs text-muted-foreground">{filterNote}</p>}
      {data?.error && (
        <p className="text-xs font-semibold text-destructive">
          Couldn&apos;t refresh live list: {data.error}
        </p>
      )}
      {data?.supported ? (
        <p className="text-sm font-semibold text-muted-foreground">
          {totalPlayers} server player{totalPlayers === 1 ? "" : "s"} · {rows.length} tracked server
          {rows.length === 1 ? "" : "s"}
          {!effectiveGameSlug && " · PlayBound Community Servers"}
        </p>
      ) : null}
      {effectiveGameSlug === "openra" ? (
        <p className="text-xs text-muted-foreground">
          Joining a listed server never needs port forwarding. Hosting from your PC does —
          PlayBound turns on OpenRA&apos;s UPnP so most home routers open UDP 1234 automatically.
          Campus Wi-Fi and CGNAT still block hosting; use a public server in that case.
        </p>
      ) : null}

      {!catalogLoaded ? (
        <p className="text-sm text-muted-foreground">Loading server catalog…</p>
      ) : visibleGames.length === 0 ? (
        <EmptyHint icon={Server}>
          {installedOnly
            ? "No installed games have live server browsers. Install a multiplayer title or turn off Installed only."
            : "No live servers for games compatible with this device. Switch to All Games to browse every title."}
        </EmptyHint>
      ) : loading && !data ? (
        <p className="text-sm text-muted-foreground">Loading servers…</p>
      ) : data && !data.supported ? (
        <EmptyHint icon={Server}>Live listings for {selectedTitle || "community servers"} aren&apos;t wired yet.</EmptyHint>
      ) : rows.length === 0 ? (
        <EmptyHint icon={Server}>
          {data?.error
            ? "No servers returned (see error above)."
            : effectiveGameSlug && listedServers.length === 0 && !effectiveEditionSlug && !effectiveModSlug
              ? `No public ${selectedTitle} servers are running right now.`
            : withPlayersOnly
              ? "No servers report active players right now. Turn off Servers With Players to see all servers."
              : effectiveEditionSlug
                ? `No servers for ${editionNameBySlug.get(effectiveEditionSlug) || effectiveEditionSlug}.`
                : "No servers match."}
        </EmptyHint>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-border bg-secondary/50 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                {sortLabel("name", "Server")}
                {sortLabel("players", "Server Players")}
                {sortLabel("map", "Map / Mode")}
                {sortLabel("location", "Location")}
                {sortLabel("est", "Ping", "Estimated ping based on location; not a measured connection ping")}
                <th className="px-3 py-2.5 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const {endpoint:addr,title,occupancy} = serverInfo(s);
                const targetGameSlug = s.gameSlug || effectiveGameSlug;
                const editionLabel = s.gameType
                  ? editionNameBySlug.get(s.gameType) || s.gameType
                  : null;
                const isInstalled = targetGameSlug ? installedGames.has(targetGameSlug) : false;
                return (
                  <tr key={targetGameSlug+":"+addr} className="border-b border-border last:border-0">
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        {s.gameTitle && (
                          <span className="font-extrabold text-foreground">{s.gameTitle}</span>
                        )}
                        {s.pageUrl ? (
                          <Link href={s.pageUrl} className="font-semibold text-foreground/90 hover:text-primary hover:underline">
                            {title}
                          </Link>
                        ) : (
                          <span className="font-semibold text-foreground/90">{title}</span>
                        )}
                      </div>
                      <div className="mt-1 flex items-center gap-2 flex-wrap">
                        {(s.sourceType === "playbound_hosted" || !effectiveGameSlug) && (
                          <span className="inline-flex rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-bold text-primary">
                            PlayBound Hosted
                          </span>
                        )}
                        {s.editionSlug && (
                          <span className="text-xs text-muted-foreground">Edition: {s.editionSlug}</span>
                        )}
                        {editionLabel && (
                          <span className="text-xs text-muted-foreground">{editionLabel}</span>
                        )}
                        {s.protected && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                            <Lock className="size-3" /> Password
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span className="inline-flex items-center gap-1">
                        <Users className="size-3.5 text-muted-foreground" />
                        {occupancy}
                      </span>
                      {s.bots ? (
                        <span className="block text-xs text-muted-foreground">{s.bots} bots</span>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 text-muted-foreground">{s.map || "—"}</td>
                    <td className="px-3 py-3 text-muted-foreground">{formatLocation(s)}</td>
                    <td className="px-3 py-3 tabular-nums text-muted-foreground">{formatEstMs(estFor(s))}</td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {s.gameType === "steam-concurrent" ? (
                          isInstalled ? (
                            <a
                              href={launcherPlayUrl(targetGameSlug)}
                              onClick={() => {
                                void telemetry.track("server_join_clicked", {
                                  serverId: `${s.host}:${s.port}`,
                                  gameSlug: targetGameSlug,
                                  phase: "play",
                                });
                              }}
                              className="rounded-full bg-play px-3 py-1 text-xs font-bold text-play-foreground hover:brightness-110"
                            >
                              Play
                            </a>
                          ) : (
                            <LauncherInstallButton
                              slug={targetGameSlug}
                              label="Install"
                              className="px-3 py-1 text-xs"
                            />
                          )
                        ) : (
                          <>
                            {isInstalled &&
                            isOneClickSlug(targetGameSlug) ? (
                              <a
                                href={launcherJoinUrl(
                                  targetGameSlug,
                                  s.host,
                                  s.port,
                                  s.name,
                                  s.mod
                                )}
                                onClick={() => {
                                  void telemetry.track("server_join_clicked", {
                                    serverId: `${s.host}:${s.port}`,
                                    gameSlug: targetGameSlug,
                                  });
                                }}
                                className="rounded-full bg-play px-3 py-1 text-xs font-bold text-play-foreground hover:brightness-110"
                              >
                                Join
                              </a>
                            ) : (
                              <LauncherInstallButton
                                slug={targetGameSlug}
                                label="Install"
                                className="px-3 py-1 text-xs"
                              />
                            )}
                            {signedIn && (
                              <button
                                type="button"
                                disabled={partyTargeting === (s.id || addr)}
                                onClick={() => handleJoinWithParty(s)}
                                className="rounded-full bg-primary/20 hover:bg-primary/30 border border-primary/40 px-2.5 py-1 text-xs font-bold text-primary transition-colors disabled:opacity-50"
                                title="Target this server with your party or start a party for it"
                              >
                                {partyTargeting === (s.id || addr) ? "Connecting…" : "Join With Party"}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                await navigator.clipboard.writeText(addr);
                                setCopied(addr);
                                setTimeout(() => setCopied(null), 1500);
                              }}
                              className="rounded-full border border-border bg-secondary px-3 py-1 text-xs font-bold"
                            >
                              {copied === addr ? "Copied" : "Copy"}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
