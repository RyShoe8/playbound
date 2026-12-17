import { attachGeo } from "../geo";
import { isUpstreamTimeout } from "../errors";
import type { GameServer } from "../types";
import { MAX_SERVERS } from "../types";
import { fetchSteamConcurrentPlayers } from "./steam-concurrent";

/**
 * Public server lists for Source games via Steam's GetServerList.
 *
 * Team Fortress 2 and Counter-Strike 2 answer the same call with the same row
 * shape and differ only in appid and the label used when gamedir is missing, so
 * the logic lives here rather than being copied per game. CS2 previously
 * imported this from the TF2 module, which had it depending on an unrelated
 * game for its plumbing.
 *
 * Needs STEAM_WEB_API_KEY. Every failure path — no key, a refused request, a
 * malformed body, an empty list — degrades to the live concurrent player count,
 * which comes from a public endpoint and needs no key. A real aggregate number
 * is a better answer than an error, and it is what most visitors came for.
 */

const STEAM_LIST_URL = "https://api.steampowered.com/IGameServersService/GetServerList/v1/";

export type SteamServerListRow = {
  addr?: string;
  gameport?: number;
  password?: boolean | number;
  private?: boolean | number;
  steamid?: string;
  name?: string;
  appid?: number;
  gamedir?: string;
  map?: string;
  secure?: boolean;
  dedicated?: boolean;
  players?: number;
  max_players?: number;
  bots?: number;
  /** 0 = public, 1 = private/password (Steam field naming varies). */
  gametype?: string;
};

function steamApiKey(): string | null {
  const key = process.env.STEAM_WEB_API_KEY?.trim();
  return key || null;
}

/** Parse `host:port` / `[ipv6]:port` Steam addr strings. */
function parseSteamAddr(addr: string | undefined): { host: string; port: number } | null {
  if (!addr || typeof addr !== "string") return null;
  const trimmed = addr.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("[")) {
    const m = trimmed.match(/^\[([^\]]+)\]:(\d+)$/);
    if (!m) return null;
    const port = Number(m[2]);
    if (!Number.isFinite(port) || port <= 0) return null;
    return { host: m[1], port };
  }

  const idx = trimmed.lastIndexOf(":");
  if (idx <= 0) return null;
  const host = trimmed.slice(0, idx).trim();
  const port = Number(trimmed.slice(idx + 1));
  if (!host || !Number.isFinite(port) || port <= 0) return null;
  return { host, port };
}

/**
 * Pure mapper for tests — no network / GeoIP.
 *
 * `defaultGameDir` is the label used when Steam omits gamedir on a row. It is a
 * parameter because every Source game reports its own ("tf", "csgo"), and the
 * response is otherwise identical across them.
 */
export function mapSteamServerListRows(
  rows: SteamServerListRow[],
  defaultGameDir = "tf",
  appId?: number
): GameServer[] {
  const mapped: GameServer[] = [];
  const seen = new Set<string>();

  for (const row of rows) {
    if (!row || (appId !== undefined && row.appid != null && row.appid !== appId)) continue;
    const endpoint = parseSteamAddr(row.addr);
    if (!endpoint || endpoint.port > 65535 || !Number.isInteger(endpoint.port)) continue;
    // Unturned accepts direct joins at its query port. Source uses gameport
    // when the server advertises a separate gameplay endpoint.
    if (defaultGameDir !== "unturned" && row.gameport) {
      if (!Number.isInteger(row.gameport) || row.gameport < 1 || row.gameport > 65535) continue;
      endpoint.port = row.gameport;
    }
    const id = `${endpoint.host}:${endpoint.port}`;
    if (seen.has(id)) continue;
    seen.add(id);
    mapped.push({
      id,
      name: (row.name && String(row.name).trim()) || id,
      host: endpoint.host,
      port: endpoint.port,
      players: typeof row.players === "number" && Number.isInteger(row.players) && row.players >= 0 ? row.players : null,
      maxPlayers: typeof row.max_players === "number" && Number.isInteger(row.max_players) && row.max_players > 0 ? row.max_players : null,
      bots: typeof row.bots === "number" && Number.isInteger(row.bots) && row.bots >= 0 ? row.bots : null,
      map: row.map ? String(row.map) : null,
      gameType: row.gamedir || defaultGameDir,
      location: null,
      protected: row.password === true || row.password === 1 || row.private === true || row.private === 1,
    });
  }

  mapped.sort((a, b) => (b.players ?? -1) - (a.players ?? -1) || a.name.localeCompare(b.name));
  return mapped.slice(0, MAX_SERVERS);
}

export async function fetchSteamServerList(opts: {
  appId: number;
  label: string;
  defaultGameDir: string;
  /**
   * Prepend the platform-wide concurrent count to the server list.
   *
   * GetServerList enumerates community servers only, and for these games that
   * is a rounding error against the real population — CS2 was showing 609
   * players from its community list while 944,507 were in Valve matchmaking,
   * and TF2 140 against 57,854. Reporting only the list makes a game with a
   * million players look dead.
   *
   * The two overlap slightly, since the concurrent figure includes the people
   * on those community servers. At 0.06% of the total it is not worth the
   * arithmetic, and it could not be done accurately anyway: the list is capped
   * at MAX_SERVERS, so we never see every community server to subtract.
   */
  includeConcurrentTotal?: boolean;
  /** Keep server discovery separate from Steam concurrency for games such as Unturned. */
  serverListOnly?: boolean;
}): Promise<GameServer[]> {
  const { appId, label, defaultGameDir, includeConcurrentTotal, serverListOnly } = opts;
  const concurrent = () => fetchSteamConcurrentPlayers(appId, { label });

  // Observe a failed count immediately, even while server discovery is still
  // pending. A failed aggregate must not discard a valid list of rooms.
  const total = serverListOnly ? null : concurrent().then(
    rows => ({ rows }), error => ({ error })
  );
  const fallback = async () => {
    const result = await total;
    if (!result) return [];
    if ("error" in result) throw result.error;
    return result.rows;
  };
  const key = steamApiKey();
  if (!key) {
    if (serverListOnly) throw new Error(`${label} public server discovery requires STEAM_WEB_API_KEY`);
    return fallback();
  }

  const url = new URL(STEAM_LIST_URL);
  url.searchParams.set("key", key);
  url.searchParams.set("filter", `\\appid\\${appId}`);
  url.searchParams.set("limit", String(MAX_SERVERS));

  try {
    const res = await fetch(url.toString(), {
      headers: {
        "user-agent": "PlayBound/1.0",
        accept: "application/json",
      },
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(3_000),
    });
    // 403 is what a missing, expired or unentitled key returns.
    if (!res.ok) throw new Error(`Steam GetServerList returned ${res.status}`);

    const data = (await res.json()) as {
      response?: { servers?: SteamServerListRow[] };
    };
    const rows = Array.isArray(data?.response?.servers) ? data.response.servers : [];
    if (serverListOnly && !Array.isArray(data?.response?.servers)) throw new Error("Invalid Steam server-list response");
    if (rows.length === 0) return fallback();

    const servers = await attachGeo(mapSteamServerListRows(rows, defaultGameDir, appId));
    if (!servers.length) return fallback();
    if (!includeConcurrentTotal) return servers;
    // Total first, community servers under it.
    const result = await total;
    return result && "rows" in result ? [...result.rows, ...servers] : servers;
  } catch (err) {
    if (serverListOnly) throw new Error(`${label} public server list unavailable`, { cause: err });
    // A busy Steam list endpoint is expected occasionally, and the concurrent
    // count is a valid fallback. Preserve warnings for credentials, response,
    // parsing, and other failures that may need intervention.
    if (!isUpstreamTimeout(err)) {
      console.warn(
        `[servers] ${label}: server list unavailable, using concurrent count —`,
        err instanceof Error ? err.message : err
      );
    }
    return fallback();
  }
}
