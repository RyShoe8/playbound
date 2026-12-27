import type { PrivateGame } from "../dedicatedHosting/privateRuntimes";
/**
 * HTTP client for the PlayBound game-host agent on the public VPS.
 * Soft-fails when GAME_HOST_URL / GAME_HOST_SECRET are unset.
 */


const TIMEOUT_MS = 12_000;
/** Room create may auto-download a dedicated binary (e.g. etlded) on first use. */
const CREATE_ROOM_TIMEOUT_MS = 5 * 60 * 1000;
const ENSURE_TIMEOUT_MS = 10 * 60 * 1000;
const TEST_SPAWN_TIMEOUT_MS = 15 * 60 * 1000;

export type ManagedLogSnapshot = { available: boolean; lines: string[]; truncated: boolean };

export async function logsOnHost(id: string): Promise<ManagedLogSnapshot> {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw new Error("Invalid server");
  const response = await hostFetch(`/managed/${id}/logs`, { method: "GET" }, 8_000);
  if (!response?.ok) throw new Error("Server output is temporarily unavailable. Please retry.");
  const data = await response.json() as ManagedLogSnapshot;
  if (typeof data.available !== "boolean" || typeof data.truncated !== "boolean" || !Array.isArray(data.lines) || data.lines.length > 200 || data.lines.some((line) => typeof line !== "string") || data.lines.join("\n").length > 80_000) {
    throw new Error("Invalid server output response");
  }
  return data;
}

export async function installationUpdatesOnHost(input?: {
  action: import("./installationTypes").InstallationUpdateAction; key?: string; id?: string; actor: string;
}): Promise<import("./installationTypes").InstallationUpdateSnapshot> {
  const response = await hostFetch("/updates", input ? { method: "POST", body: JSON.stringify(input) } : { method: "GET" }, 12_000);
  if (!response) throw new Error("Game host is not configured");
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Installation updates unavailable");
  if (!Array.isArray(data.targets) || !Array.isArray(data.jobs)) throw new Error("Incomplete installation update snapshot");
  return data;
}

/** Send the files the host should keep or fetch ahead of time. False when the host cannot take them. */
export async function updateHostCacheSchedule(schedule: { holds: Array<{ slug: string; until: number }>; subscribers: string[] }): Promise<boolean> {
  const response = await hostFetch("/cache/schedule", { method: "PUT", body: JSON.stringify(schedule) }, 12_000);
  return Boolean(response?.ok);
}

/** Start fetching a game's server files before the party asks for a room. */
export async function preloadGameOnHost(gameSlug: string, partyId: string): Promise<void> {
  // The room start restores the files anyway, so a failure here only costs the head start.
  try { await hostFetch("/cache/preload", { method: "POST", body: JSON.stringify({ gameSlug, partyId }) }, 5_000); }
  catch (error) { console.warn(`[game-host] preload ${gameSlug} failed:`, error instanceof Error ? error.message : error); }
}

/** Official Hedgewars lobby rooms, queried from the VPS (the lobby refuses Render). */
export async function fetchHedgewarsBrowser(): Promise<unknown[]> {
  const response = await hostFetch("/server-browser/hedgewars", { method: "GET" }, 15_000);
  if (!response) throw new Error("Game host is not configured");
  const data = (await response.json().catch(() => null)) as { servers?: unknown; error?: unknown } | null;
  if (!response.ok || !Array.isArray(data?.servers)) {
    throw new Error(typeof data?.error === "string" ? data.error : "Hedgewars lobby unavailable");
  }
  return data.servers;
}

export async function fetchFirestormBrowser(): Promise<unknown> {
  const response = await hostFetch("/server-browser/firestorm", { method: "GET" }, 5500);
  if (!response?.ok) throw new Error("Firestorm directory unavailable");
  return response.json();
}

export async function fetchRimworldBrowser(): Promise<unknown[]> {
  const response = await hostFetch("/server-browser/rimworld", { method: "GET" }, 20_000);
  if (!response?.ok) {
    const body = await response?.json().catch(() => null) as { error?: unknown } | null;
    const reason = typeof body?.error === "string" ? body.error : "";
    // The agent distinguishes a missing install from a failed browser query.
    // Keep diagnostics useful without reflecting arbitrary process output into
    // a public server-list response.
    if (reason === "RimWorld Together is not installed" ||
        reason === "RimWorld browser did not return a listing" ||
        reason === "Invalid RimWorld browser listing") {
      throw new Error(reason);
    }
    throw new Error("RimWorld server browser is unavailable");
  }
  const data = await response.json() as { servers?: unknown[] };
  if (!Array.isArray(data.servers)) throw new Error("Invalid RimWorld server listing");
  return data.servers;
}

export type NetworkAction="status"|"sync"|"block"|"release"|"detail"|"auto"|"observe"|"elevate"|"baseline";
export type RoomTraffic={
  cpuCores?:number|null;rssBytes?:number;pps:number;out:number;rx:number;tx:number;attempts:number;invalid:number;rejected:number;filtered:number;
  level:string;mode:string;active:boolean;reasons:string[];hours:number;ready:boolean;supported:boolean;phase:string;players:number|null;
};
export type TrafficEvent={at:number;key:string;kind:string;game:string;level:string;active:boolean;reasons:string[];version:number;pps?:number;filtered?:number};
export type Protection={
  valid:boolean;enabled:boolean;at:number;version:number;
  node?:{cpu:number;memory:number;conntrack:number|null;rx:number;tx:number;rxDrops:number;txDrops:number;pressure:boolean};
  events:TrafficEvent[];rooms:Record<string,RoomTraffic>;series?:number[][];
};
export async function hostNetwork(action:NetworkAction="status",key?:string,actor?:string,period?:number):Promise<NetworkReport>{
  const response=await hostFetch("/network", action==="status"?{method:"GET",cache:"no-store"}:
    {method:"POST",body:JSON.stringify({action,key,actor,period})},action==="status"?3500:12000);
  if (!response?.ok) throw Error("Game host network service unavailable");
  const data=await response.json();
  if(!data?.ok || !Array.isArray(data.rooms) || !Array.isArray(data.history))throw Error("Incomplete network snapshot");
  return data;
}
export type NetworkReport = {
  protection?:Protection|null;
  updated:number; expires:number; blocked:string[]; orphans:number; rateDrops?:Record<string,number>;
  rooms:Array<{key:string;game:string;port:number;ports:string[];limits?:string[];reserved:number;kind:string;state:string}>;
  history:Array<{code:string;key:string;detail:string;at:number}>;
};

export type GameHostRoom = {
  networkAccess?: string;
  roomId: string;
  partyId: string;
  communityServerId?: string | null;
  status?: "pending" | "running";
  join?: { kind: "steam"; serverId: string | null };
  pid?: number | null;
  resources?: { available: boolean; rssBytes?: number; cpuCores?: number | null; sampleIntervalMs?: number; scope?: string; collectedAt?: string };
  resourceScope?: string | null;
  resourceLimits?: CustomerResourceLimits | null;
  identityProfile?: `${PrivateGame}-unix-v1` | "teeworlds-unix-v1" | "re-volt-rvgl-unix-v1" | "arma-3-unix-v1" | "arma-cold-war-assault-remastered-unix-v1" | "star-wars-jedi-knight-ii-unix-v1" | "openspades-unix-v1" | "unreal-tournament-unix-v1" | "fistful-of-frags-unix-v1" | "ddnet-unix-v1" | "openrct2-unix-v1" | "tf2-classified-unix-v1" | "alien-swarm-reactive-drop-unix-v1" | "no-more-room-in-hell-unix-v1" | null;
  networkProfile?: "public-game-v1" | null;
  host: string;
  port: number;
  gameSlug: string;
  name?: string;
  roomCode?: string | null;
  createdAt?: number;
  processStartedAt?: number;
  /** Since when a game that used to answer has not. Missing on older agents. */
  unresponsiveSince?: number | null;
  /**
   * What the agent actually started this room with — the recipe's defaults
   * plus whatever host-chosen settings it accepted. Read it rather than
   * trusting our own record: a room can outlive the deploy that made it.
   */
  settings?: Record<string, string | number | boolean>;
};

/** Where a starting server is. Byte counts and the ready time are null while they cannot be estimated. */
export type InstallProgress = {
  phase: "downloading" | "starting";
  bytesDone: number | null;
  bytesTotal: number | null;
  /** Epoch milliseconds. */
  readyAt: number | null;
};

export type ManagedHostStatus = {
  install?: InstallProgress;
  status: "pending" | "recovering" | "running" | "failed" | "stopped";
  error?: string;
  room?: GameHostRoom;
  at?: number;
};

export async function getRvglLobbyDisplay(roomId: string): Promise<{ image?: string; error?: string }> {
  if (!/^room_[a-f0-9]{16}$/.test(roomId)) return { error: "Invalid room" };
  try {
    const response = await hostFetch(`/rooms/${roomId}/rvgl-lobby`, { method: "GET" }, 8_000);
    if (!response) return { error: "Game host is not configured" };
    const data = await response.json() as { image?: string; error?: string };
    return response.ok ? { image: data.image } : { error: data.error || "Lobby display unavailable" };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Lobby display unavailable" };
  }
}

export async function sendRvglLobbyControl(roomId: string, input: unknown): Promise<{ ok?: boolean; error?: string }> {
  if (!/^room_[a-f0-9]{16}$/.test(roomId)) return { error: "Invalid room" };
  try {
    const response = await hostFetch(`/rooms/${roomId}/rvgl-lobby`, {
      method: "POST", body: JSON.stringify(input),
    }, 8_000);
    if (!response) return { error: "Game host is not configured" };
    const data = await response.json() as { ok?: boolean; error?: string };
    return response.ok ? { ok: true } : { error: data.error || "Could not control lobby" };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not control lobby" };
  }
}

/** Private capacity belongs to paid hosting, never the public /health list. */
export async function availablePrivateWorkers(): Promise<Array<{game:string; region:string; maxSlots:number}>> {
  try {
    const res = await hostFetch("/managed/capacity", {method:"GET"}, 8000);
    if (!res?.ok) return [];
    const { workers } = await res.json();
    return Array.isArray(workers) ? workers.filter(w => typeof w?.game === "string" &&
      typeof w.region === "string" && Number.isInteger(w.maxSlots) && w.maxSlots >= 2) : [];
  } catch { return []; }
}

/** Claim a fresh, pre-isolated worker before a paid server is saved. No retry
 * after a lost response: the operator must reconcile its one-use marker. */
export async function claimPrivateHostRoom(gameSlug: string, regionKey: string, slots: number): Promise<{id: string; maxSlots: number} | null> {
  try {
    const res = await hostFetch("/managed/enroll", {
      method: "POST", body: JSON.stringify({ gameSlug, regionKey, slots }),
    });
    if (!res || res.status !== 201) return null;
    const data: unknown = await res.json();
    if (!data || typeof data !== "object" || !("id" in data) || typeof data.id !== "string" || !/^[a-f0-9]{24}$/.test(data.id)) return null;
    // Older agents only guarantee the requested allocation.
    const maxSlots = "maxSlots" in data ? data.maxSlots : slots;
    if (typeof maxSlots !== "number" || !Number.isInteger(maxSlots) || maxSlots < slots || maxSlots > 64) return null;
    return { id: data.id, maxSlots };
  } catch { return null; }
}

export async function listManagedHostRooms(): Promise<
  | { ok: true; rooms: GameHostRoom[]; jobs: Record<string, ManagedHostStatus> }
  | { ok: false; error: string }
> {
  try {
    const res = await hostFetch("/managed", { method: "GET" });
    if (!res) return { ok: false, error: "Game host is not configured" };
    const data = (await res.json()) as { rooms?: GameHostRoom[]; jobs?: Record<string, ManagedHostStatus>; error?: string };
    if (!res.ok) return { ok: false, error: data.error || `Game host returned ${res.status}` };
    // An incomplete response is not evidence that every runtime disappeared.
    if (!Array.isArray(data.rooms) || !data.jobs || typeof data.jobs !== "object" || Array.isArray(data.jobs)) {
      return { ok: false, error: "Game host returned an incomplete managed-runtime snapshot" };
    }
    return { ok: true, rooms: data.rooms, jobs: data.jobs };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Game host unreachable" };
  }
}

export async function queryManagedHostOccupancy(communityServerId: string): Promise<{ players: number | null; maxPlayers: number | null; bots?: number | null } | null> {
  if (!/^[a-zA-Z0-9_-]{6,80}$/.test(communityServerId)) return null;
  try {
    const response = await hostFetch(`/managed/${communityServerId}/players`, { method: "GET" });
    if (!response?.ok) return null;
    const data = await response.json() as { players?: unknown; maxPlayers?: unknown; bots?: unknown };
    const players = typeof data.players === "number" && Number.isInteger(data.players) && data.players >= 0 ? data.players : null;
    const maxPlayers = typeof data.maxPlayers === "number" && Number.isInteger(data.maxPlayers) && data.maxPlayers > 0 ? data.maxPlayers : null;
    const bots = typeof data.bots === "number" && Number.isInteger(data.bots) && data.bots >= 0 ? data.bots : null;
    if (players === null && maxPlayers === null) return null;
    return { players, maxPlayers, bots };
  } catch { return null; }
}

export type CustomerResourceLimits = { cpuMillis: number; memoryMiB: number };

export async function requestManagedHostRoom(opts: {
  startingPark?: string;
  sealedToken?: string;
  communityServerId: string;
  gameSlug: string;
  editionSlug?: string | null;
  mod?: string | null;
  name: string;
  settings?: Record<string, string | number | boolean>;
  customerOwned?: boolean;
  privateWorker?: boolean;
  resourceLimits?: CustomerResourceLimits;
  /** Internal only. Never accept this from the customer settings form. */
  identityProfile?: `${PrivateGame}-unix-v1` | "teeworlds-unix-v1" | "re-volt-rvgl-unix-v1" | "arma-3-unix-v1" | "arma-cold-war-assault-remastered-unix-v1" | "star-wars-jedi-knight-ii-unix-v1" | "openspades-unix-v1" | "unreal-tournament-unix-v1" | "fistful-of-frags-unix-v1" | "ddnet-unix-v1" | "openrct2-unix-v1" | "tf2-classified-unix-v1" | "alien-swarm-reactive-drop-unix-v1" | "no-more-room-in-hell-unix-v1";
}): Promise<ManagedHostStatus | { status: "failed"; error: string }> {
  try {
    const res = await hostFetch("/managed", { method: "POST", ...(opts.startingPark ? {headers:{"x-playbound-park":"1"}} : {}), body: JSON.stringify(opts) });
    if (!res) return { status: "failed", error: "Game host is not configured" };
    const data = (await res.json()) as ManagedHostStatus;
    return res.ok ? data : { status: "failed", error: data.error || `Game host returned ${res.status}` };
  } catch (error) {
    // The agent accepted the request but the connection dropped before its
    // answer arrived (undici reports this as "terminated"). The room may be
    // starting, so leave it pending: the next reconcile reads the agent's state.
    if (managedStartInterrupted(error)) return { status: "pending", error: "Connection to the game host was interrupted; waiting for its state" };
    return { status: "failed", error: error instanceof Error ? error.message : "Game host unreachable" };
  }
}

/** A response cut off mid-flight, not a refused or timed-out request. */
export function managedStartInterrupted(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const cause = (error as Error & { cause?: { code?: unknown; message?: unknown } }).cause;
  const code = typeof cause?.code === "string" ? cause.code : "";
  return error.message === "terminated" || /^(UND_ERR_SOCKET|ECONNRESET|EPIPE)$/.test(code) ||
    /other side closed|socket hang up/i.test(typeof cause?.message === "string" ? cause.message : "");
}

export async function getHunterLogin(id:string,member:string,runtimeId:string) {
  const config=hostConfig();
  if (!config || !/^https:\/\//.test(config.base) || ![id,member].every(v=>/^[a-f0-9]{24}$/.test(v))) return null;
  const response=await hostFetch("/managed/"+id+"/hunter", {
    method:"POST",body:JSON.stringify({member,runtimeId}),cache:"no-store",redirect:"error",
  });
  if (!response?.ok) return null;
  const {username,password}=await response.json();
  return /^pb[a-f0-9]{12}$/.test(username) && /^[a-zA-Z0-9_-]{20}$/.test(password) ? {username,password} : null;
}

export async function stopManagedHostRoom(communityServerId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await hostFetch(`/managed/${encodeURIComponent(communityServerId)}`, { method: "DELETE" }, 60_000);
    if (!res) return { ok: false, error: "Game host is not configured" };
    const data = (await res.json()) as { ok?: boolean; error?: string };
    return res.ok ? { ok: true } : { ok: false, error: data.error || `Game host returned ${res.status}` };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Game host unreachable" };
  }
}

export type WorldBackupInfo = { id: string; createdAt: string; bytes: number; files: number; kind: "manual" | "automatic" | "before-restore" };

export async function filesOnHost(communityServerId: string, body: Record<string, unknown>): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; error: string }> {
  if (!/^[a-fA-F0-9]{24}$/.test(communityServerId)) return { ok: false, error: "Invalid server" };
  try {
    const response = await hostFetch(`/managed/${communityServerId}/files`, { method: "POST", body: JSON.stringify(body) }, 20_000);
    if (!response) return { ok: false, error: "Game host unavailable" };
    const data = await response.json() as Record<string, unknown>;
    return response.ok ? { ok: true, data } : { ok: false, error: typeof data.error === "string" ? data.error : "File management is unavailable on the host" };
  } catch { return { ok: false, error: "Could not reach the file manager. Please retry." }; }
}

/** One world-data backup operation for a paid server, run by the agent on the host. */
export async function worldBackupOnHost(
  communityServerId: string,
  body: { action: "list" | "create" | "restore"; gameSlug: string; retention?: number; backupId?: string; kind?: "automatic" }
): Promise<{ ok: true; backups?: WorldBackupInfo[]; backup?: WorldBackupInfo; automatic?: boolean } | { ok: false; error: string }> {
  if (!/^[a-fA-F0-9]{24}$/.test(communityServerId)) return { ok: false, error: "Invalid server" };
  try {
    // Copying a large world can take a while; the agent does it off its main thread.
    const res = await hostFetch(`/managed/${communityServerId}/world-backups`, { method: "POST", body: JSON.stringify(body) }, 120_000);
    if (!res) return { ok: false, error: "Game host is not configured" };
    const data = (await res.json()) as { backups?: WorldBackupInfo[]; backup?: WorldBackupInfo; automatic?: boolean; error?: string };
    return res.ok ? { ok: true, backups: data.backups, backup: data.backup, automatic: data.automatic === true } : { ok: false, error: data.error || `Game host returned ${res.status}` };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Game host unreachable" };
  }
}

export type GameHostHealth = {
  ok?: boolean;
  publicIp?: string | null;
  rooms?: number;
  games?: Record<string, boolean>;
  occupancyQueries?: string[];
  campaignRooms?: boolean;
  campaignRoutes?: string[];
  /** Games this agent can run a one-on-one campaign for. */
  campaignDuels?: string[];
  /** Missing on hosts that still need two players for a co-op mission. */
  campaignSolo?: boolean;
  gameStatus?: Record<string, { installed: boolean; ready: boolean; revision?: string|null; storage?: "rogly" }>;
  gameVersions?: Record<string, string | null>;
  gameVersionsCachedAt?: number | null;
  lastSpawnTest?: Record<string, LastSpawnTestEntry>;
};

export type LastSpawnTestEntry = {
  revision?: string|null;
  version?: string | null;
  ok: boolean;
  error?: string | null;
  at: string;
  durationMs?: number | null;
  port?: number | null;
  resources?: { rssBytes?: number; cpuCores?: number | null; sampleIntervalMs?: number; scope?: string } | null;
};

export type SpawnTestResult = {
  ok: boolean;
  error?: string;
  durationMs?: number;
  port?: number | null;
  skipped?: boolean;
  gameSlug?: string;
  resources?: {
    available?: boolean;
    rssBytes?: number;
    cpuCores?: number | null;
    sampleIntervalMs?: number;
    processCount?: number;
    scope?: string;
  };
  results?: Record<string, SpawnTestResult>;
  lastSpawnTest?: Record<string, LastSpawnTestEntry>;
};

export type GameHostMetrics = {
  collectedAt?: string;
  uptimeSec?: number;
  publicIp?: string | null;
  agentVersion?: string;
  cpu?: {
    cores?: number;
    load1?: number;
    load5?: number;
    load15?: number;
    usagePercent?: number | null;
  };
  memory?: {
    totalBytes?: number;
    usedBytes?: number;
    freeBytes?: number;
    usedPercent?: number;
  };
  storage?: Array<{
    path: string;
    totalBytes: number;
    usedBytes: number;
    freeBytes: number;
    usedPercent: number;
    error?: string;
  }>;
  bandwidth?: {
    iface?: string | null;
    rxMbps?: number;
    txMbps?: number;
    rxBytesTotal?: number;
    txBytesTotal?: number;
  };
};

function hostConfig(): { base: string; secret: string; publicIp: string } | null {
  const rawBase = process.env.GAME_HOST_URL?.trim();
  const secret = process.env.GAME_HOST_SECRET;
  if (!rawBase || !secret) return null;
  let base = rawBase.replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(base)) {
    base = `http://${base}`;
  }
  try {
    const parsed = new URL(base);
    if (!parsed.port && parsed.protocol === "http:") {
      parsed.port = "8741";
    }
    base = parsed.origin;
  } catch {
    // preserve base if URL parsing fails
  }
  return {
    base,
    secret,
    publicIp: process.env.GAME_HOST_PUBLIC_IP?.trim() || "",
  };
}

export function isGameHostConfigured(): boolean {
  return hostConfig() !== null;
}

export function getGameHostPublicIp(): string | null {
  return hostConfig()?.publicIp || null;
}

export async function fetchGameHostHealth(): Promise<
  { configured: true; health: GameHostHealth } | { configured: false; error: string }
> {
  const cfg = hostConfig();
  if (!cfg) return { configured: false, error: "Game host is not configured" };
  try {
    const res = await fetch(`${cfg.base}/health`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const health = (await res.json().catch(() => ({}))) as GameHostHealth;
    if (!res.ok) {
      return { configured: false, error: `Game host health returned ${res.status}` };
    }
    return { configured: true, health };
  } catch (err) {
    return {
      configured: false,
      error: err instanceof Error ? err.message : "Game host unreachable",
    };
  }
}

export async function fetchGameHostMetrics(): Promise<
  | { ok: true; metrics: GameHostMetrics }
  | { ok: false; error: string; outdatedAgent?: boolean }
> {
  try {
    const res = await hostFetch("/metrics", { method: "GET" });
    if (!res) return { ok: false, error: "Game host is not configured" };
    const metrics = (await res.json().catch(() => ({}))) as GameHostMetrics;
    if (!res.ok) {
      if (res.status === 404) {
        return {
          ok: false,
          outdatedAgent: true,
          error:
            "VPS agent is outdated — SSH in and run `sudo bash install.sh` in platform/game-host after git pull",
        };
      }
      return { ok: false, error: `Game host metrics returned ${res.status}` };
    }
    return { ok: true, metrics };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Game host unreachable",
    };
  }
}

/** A party room the agent is still starting, or one that recently failed to. Older agents do not report these. */
export type PartyRoomStart =
  | { status: "pending"; install: InstallProgress | null }
  | { status: "failed"; error: string; at: number };

export async function listHostRooms(): Promise<
  { ok: true; rooms: GameHostRoom[]; starts?: Record<string, PartyRoomStart> } | { ok: false; error: string }
> {
  try {
    const res = await hostFetch("/rooms", { method: "GET" });
    if (!res) return { ok: false, error: "Game host is not configured" };
    const data = (await res.json().catch(() => ({}))) as { rooms?: GameHostRoom[]; starts?: Record<string, PartyRoomStart>; error?: string };
    if (!res.ok) {
      return { ok: false, error: data.error || `Game host returned ${res.status}` };
    }
    return { ok: true, rooms: data.rooms || [], ...(data.starts ? { starts: data.starts } : {}) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Game host unreachable",
    };
  }
}

/**
 * Delete an expired party world's save folder on the host. True when it is
 * gone (or the host is not configured), false when the host refused or was
 * unreachable, so the caller keeps the record and retries later.
 */
export async function deleteSavedWorldOnHost(savedWorldId: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(savedWorldId)) return false;
  try {
    const res = await hostFetch(`/saved-worlds/${savedWorldId}`, { method: "DELETE" }, 30_000);
    return res === null || res.ok;
  } catch {
    return false;
  }
}

async function hostFetch(
  path: string,
  init: RequestInit,
  timeoutMs = TIMEOUT_MS
): Promise<Response | null> {
  const cfg = hostConfig();
  if (!cfg) return null;
  return fetch(`${cfg.base}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${cfg.secret}`,
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
}

export async function createHostRoom(opts: {
  gameSlug: string;
  partyId: string;
  name?: string;
  /*
   * There is deliberately no maxPlayers here. One was sent for a long time and
   * the agent never read it — startRoom does not destructure it — so it did
   * nothing. Server slots are now a declared setting (see serverControl), and
   * that is the only channel: party size is who is in the party, which is not
   * the same question as how many slots the room has. A three-person party
   * does not want a three-slot server nobody else can join.
   */
  editionSlug?: string | null;
  /** Explicit override for games edition alone can't disambiguate — see Party.openRaMod. */
  mod?: string | null;
  /** Host-chosen server settings, already coerced against the game's schema. */
  settings?: Record<string, string | number | boolean>;
  /**
   * Party leader's PlayBound username. TES3MP sets the client login to this
   * name; the agent promotes it to staffRank 2 after authenticate.
   */
  leaderUsername?: string | null;
  /**
   * Stable identity for a game's persistent world across sessions — the
   * party leader's user id. Parties end every session, so partyId cannot key
   * a save a group reloads week after week. Recipes without saves ignore it.
   */
  saveKey?: string | null;
}): Promise<GameHostRoom | { error: string; /** We stopped waiting, but the host may not have stopped. */ interrupted?: boolean }> {
  const cfg = hostConfig();
  if (!cfg) return { error: "Game host is not configured" };

  try {
    const res = await hostFetch(
      "/rooms",
      {
        method: "POST",
        body: JSON.stringify({
          gameSlug: opts.gameSlug,
          partyId: opts.partyId,
          name: opts.name,
          editionSlug: opts.editionSlug || null,
          mod: opts.mod || null,
          settings: opts.settings || undefined,
          leaderUsername: opts.leaderUsername || null,
          saveKey: opts.saveKey || null,
        }),
      },
      CREATE_ROOM_TIMEOUT_MS
    );
    if (!res) return { error: "Game host is not configured" };
    const data = (await res.json().catch(() => ({}))) as GameHostRoom & {
      error?: string;
    };
    if (!res.ok) {
      return { error: data.error || `Game host returned ${res.status}` };
    }
    if (!data.roomId || !data.port) {
      return { error: "Game host returned an incomplete room" };
    }
    const host = data.host || cfg.publicIp;
    if (!host) return { error: "Game host did not return a public IP" };
    return {
      roomId: data.roomId,
      partyId: data.partyId || opts.partyId,
      host,
      port: Number(data.port),
      gameSlug: data.gameSlug || opts.gameSlug,
      name: data.name,
      // What the agent accepted, which is not always what was asked for.
      settings: data.settings,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Game host unreachable";
    console.warn("[gameHost] create room failed:", message);
    const interrupted = managedStartInterrupted(err) || (err instanceof Error && err.name === "TimeoutError");
    return { error: message, ...(interrupted ? { interrupted } : {}) };
  }
}

export async function triggerTestSpawn(opts: {
  gameSlug?: string;
  all?: boolean;
}): Promise<
  | { ok: true; result: SpawnTestResult; lastSpawnTest?: Record<string, LastSpawnTestEntry> }
  | { ok: false; message: string; result?: SpawnTestResult; lastSpawnTest?: Record<string, LastSpawnTestEntry> }
> {
  try {
    const body = opts.all ? { all: true } : { gameSlug: opts.gameSlug };
    if (!opts.all && !opts.gameSlug) {
      return { ok: false, message: "gameSlug or all is required" };
    }
    const res = await hostFetch(
      "/test-spawn",
      { method: "POST", body: JSON.stringify(body) },
      TEST_SPAWN_TIMEOUT_MS
    );
    if (!res) {
      return { ok: false, message: "Game host is not configured" };
    }
    if (res.status === 404) {
      return {
        ok: false,
        message:
          "Agent missing /test-spawn — run updated install.sh on the VPS after git pull",
      };
    }
    const data = (await res.json().catch(() => ({}))) as SpawnTestResult & {
      error?: string;
      lastSpawnTest?: Record<string, LastSpawnTestEntry>;
    };
    if (!res.ok) {
      return {
        ok: false,
        message: data.error || `Game host returned ${res.status}`,
        result: data,
        lastSpawnTest: data.lastSpawnTest,
      };
    }
    return {
      ok: true,
      result: data,
      lastSpawnTest: data.lastSpawnTest,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Game host unreachable",
    };
  }
}

export async function ensureMissingHostGames(): Promise<{
  ok: boolean;
  skipped?: boolean;
  games?: Record<string, boolean>;
  results?: Record<string, { ok?: boolean; skipped?: boolean; error?: string }>;
  message?: string;
}> {
  try {
    const res = await hostFetch(
      "/ensure-missing",
      { method: "POST", body: "{}" },
      ENSURE_TIMEOUT_MS
    );
    if (!res) {
      return { ok: true, skipped: true, message: "Game host is not configured" };
    }
    if (res.status === 404) {
      return {
        ok: false,
        message:
          "Agent missing /ensure-missing — run updated install.sh on the VPS once",
      };
    }
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      games?: Record<string, boolean>;
      results?: Record<string, { ok?: boolean; skipped?: boolean; error?: string }>;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, message: data.error || `Game host returned ${res.status}` };
    }
    return {
      ok: Boolean(data.ok),
      games: data.games,
      results: data.results,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Game host unreachable",
    };
  }
}

/**
 * Run one command on a room's game server, through the agent.
 *
 * The control password lives on the VPS and is never sent here, so this is the
 * only way the platform can reach a running server — which is the point. The
 * command itself must be composed from declared settings by
 * src/lib/serverControl/rcon.ts, never assembled from anything a host typed.
 */
export async function sendRoomCommand(
  roomId: string,
  command: string
): Promise<{ ok: true; response: string } | { ok: false; error: string }> {
  if (!roomId) return { ok: false, error: "No room to command" };
  try {
    const res = await hostFetch(`/rooms/${encodeURIComponent(roomId)}/rcon`, {
      method: "POST",
      body: JSON.stringify({ command }),
    }, command === "/server-save" ? 40_000 : command === "/players online" ? 13_000 : TIMEOUT_MS);
    if (!res) return { ok: false, error: "Game host is not configured" };
    const data = (await res.json().catch(() => ({}))) as { response?: string; error?: string };
    if (!res.ok) return { ok: false, error: data.error || `Game host returned ${res.status}` };
    return { ok: true, response: String(data.response ?? "") };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Game host unreachable" };
  }
}

/**
 * Merge login names into a TES3MP room's admin allowlist (staffRank promote hook).
 * Used when the party leader's in-game name is not their PlayBound username.
 */
export async function updateRoomAdmins(
  roomId: string,
  names: string[]
): Promise<{ ok: true; admins: string[] } | { ok: false; error: string }> {
  if (!roomId) return { ok: false, error: "No room" };
  try {
    const res = await hostFetch(`/rooms/${encodeURIComponent(roomId)}/admins`, {
      method: "POST",
      body: JSON.stringify({ names }),
    });
    if (!res) return { ok: false, error: "Game host is not configured" };
    const data = (await res.json().catch(() => ({}))) as { admins?: string[]; error?: string };
    if (!res.ok) return { ok: false, error: data.error || `Game host returned ${res.status}` };
    return { ok: true, admins: Array.isArray(data.admins) ? data.admins : [] };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Game host unreachable" };
  }
}

export type Tes3mpAccountRow = {
  accountName: string;
  online: boolean;
  staffRank: number;
  /** TES3MP player id while online; what /invite takes. */
  pid?: number | null;
  /** The account overlay commands run as. */
  isAdmin?: boolean;
  /** Allied with the admin account. */
  ally?: boolean;
  /** Admin has invited them; they have not /join-ed yet. */
  invitePending?: boolean;
};

export async function listRoomTes3mpAccounts(
  roomId: string
): Promise<
  | { ok: true; accounts: Tes3mpAccountRow[]; adminAccount: string | null; startupRun: boolean }
  | { ok: false; error: string }
> {
  if (!roomId) return { ok: false, error: "No room" };
  try {
    const res = await hostFetch(`/rooms/${encodeURIComponent(roomId)}/tes3mp/accounts`, {
      method: "GET",
    });
    if (!res) return { ok: false, error: "Game host is not configured" };
    const data = (await res.json().catch(() => ({}))) as {
      accounts?: Tes3mpAccountRow[];
      adminAccount?: string | null;
      startupRun?: boolean;
      error?: string;
    };
    if (!res.ok) return { ok: false, error: data.error || `Game host returned ${res.status}` };
    return {
      ok: true,
      accounts: Array.isArray(data.accounts) ? data.accounts : [],
      adminAccount: data.adminAccount || null,
      startupRun: Boolean(data.startupRun),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Game host unreachable" };
  }
}

export async function claimRoomTes3mpAdmin(
  roomId: string,
  accountName?: string | null
): Promise<
  | {
      ok: true;
      accountName: string;
      accounts: Tes3mpAccountRow[];
      adminAccount: string | null;
    }
  | { ok: false; error: string; accounts?: Tes3mpAccountRow[]; adminAccount?: string | null }
> {
  if (!roomId) return { ok: false, error: "No room" };
  try {
    const res = await hostFetch(`/rooms/${encodeURIComponent(roomId)}/tes3mp/claim-admin`, {
      method: "POST",
      body: JSON.stringify({ accountName: accountName || null }),
    });
    if (!res) return { ok: false, error: "Game host is not configured" };
    const data = (await res.json().catch(() => ({}))) as {
      accountName?: string;
      accounts?: Tes3mpAccountRow[];
      adminAccount?: string | null;
      error?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        error: data.error || `Game host returned ${res.status}`,
        accounts: Array.isArray(data.accounts) ? data.accounts : undefined,
        adminAccount: data.adminAccount ?? null,
      };
    }
    return {
      ok: true,
      accountName: String(data.accountName || accountName || ""),
      accounts: Array.isArray(data.accounts) ? data.accounts : [],
      adminAccount: data.adminAccount || null,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Game host unreachable" };
  }
}

/**
 * Overlay command buttons: /invite <pid> ("Make Ally") and /runstartup, run
 * by the room's online TES3MP admin account.
 */
export async function runRoomTes3mpCommand(
  roomId: string,
  command: "invite" | "runstartup",
  targetPid?: number | null
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!roomId) return { ok: false, error: "No room" };
  try {
    const res = await hostFetch(`/rooms/${encodeURIComponent(roomId)}/tes3mp/command`, {
      method: "POST",
      body: JSON.stringify({ command, targetPid: targetPid ?? null }),
    });
    if (!res) return { ok: false, error: "Game host is not configured" };
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return { ok: false, error: data.error || `Game host returned ${res.status}` };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Game host unreachable" };
  }
}

export async function setRoomTes3mpHour(
  roomId: string,
  hour: number
): Promise<{ ok: true; hour: number } | { ok: false; error: string }> {
  if (!roomId) return { ok: false, error: "No room" };
  try {
    const res = await hostFetch(`/rooms/${encodeURIComponent(roomId)}/tes3mp/set-hour`, {
      method: "POST",
      body: JSON.stringify({ hour }),
    });
    if (!res) return { ok: false, error: "Game host is not configured" };
    const data = (await res.json().catch(() => ({}))) as { hour?: number; error?: string };
    if (!res.ok) return { ok: false, error: data.error || `Game host returned ${res.status}` };
    return { ok: true, hour: Number(data.hour) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Game host unreachable" };
  }
}

export async function deleteHostRoom(roomId: string): Promise<boolean> {
  if (!roomId) return false;
  try {
    const res = await hostFetch(`/rooms/${encodeURIComponent(roomId)}`, {
      method: "DELETE",
    });
    if (!res) return false;
    if (!res.ok && res.status !== 404) {
      console.warn("[gameHost] delete room failed:", res.status);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[gameHost] delete room error:", err);
    return false;
  }
}

export async function archiveArtifactOnHost(input: {
  url: string;
  relativePath: string;
  sizeBytes: number;
  sha256?: string | null;
}): Promise<{ success: boolean; queued?: boolean; message?: string }> {
  try {
    const res = await hostFetch("/mirror/archive", {
      method: "POST",
      body: JSON.stringify(input),
    });
    if (!res) return { success: false, message: "Game host is not configured" };
    const data = (await res.json().catch(() => ({}))) as { error?: string; status?: string };
    return res.ok
      ? { success: true, queued: data.status === "uploading" }
      : { success: false, message: data.error || `Game host returned ${res.status}` };
  } catch (err) {
    return { success: false, message: err instanceof Error ? err.message : "Game host unreachable" };
  }
}

/** Queue a direct source-to-S3 stream on the VPS; no permanent VPS file is written. */
export async function archiveArtifactToS3OnHost(input: {
  url: string; relativePath: string; sizeBytes: number; sha256?: string | null;
}): Promise<{ success: boolean; message?: string }> {
  try {
    const res = await hostFetch("/mirror/s3-archive", { method: "POST", body: JSON.stringify(input) });
    if (!res) return { success: false, message: "Game host is not configured" };
    const data = await res.json().catch(() => ({})) as { error?: string; status?: string };
    return res.ok ? { success: true } : { success: false, message: data.error || `Game host returned ${res.status}` };
  } catch (error) {
    return { success: false, message: error instanceof Error ? error.message : "Game host unreachable" };
  }
}

export async function resolveModdbOnHost(page: string, filename?: string): Promise<{
  url: string; filename: string; md5: string; sizeBytes: number; id: string; title: string;
}> {
  const res = await hostFetch("/mirror/moddb-resolve", {
    method: "POST", body: JSON.stringify({ page, filename }),
  }, 75_000);
  if (!res) throw new Error("ModDB archive resolver is not configured");
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `ModDB resolver returned HTTP ${res.status}`);
  if (typeof data.url !== "string" || typeof data.filename !== "string" ||
      !Number.isSafeInteger(data.sizeBytes) || data.sizeBytes <= 0 || !/^[a-f0-9]{32}$/i.test(data.md5 || "")) {
    throw new Error("ModDB resolver returned incomplete package metadata");
  }
  return data;
}

export async function s3ArchiveStatusOnHost(relativePath: string): Promise<{
  status: "missing" | "uploading" | "verified" | "failed";
  error?: string; bytesReceived?: number; sizeBytes?: number; sha256?: string;
} | null> {
  try {
    const res = await hostFetch(`/mirror/s3-archive/${encodeURIComponent(relativePath)}`, { method: "GET" });
    if (!res) return null;
    const data = await res.json() as { status?: string; error?: string; bytesReceived?: number; sizeBytes?: number; sha256?: string };
    // Older agents return HTTP 400 for failed jobs. This is a terminal job
    // result, not an unavailable status endpoint; surface it so retry unlocks.
    if (!res.ok && !(res.status === 400 && data.status === "failed")) return null;
    if (!["missing", "uploading", "verified", "failed"].includes(data.status || "")) return null;
    return data as { status: "missing" | "uploading" | "verified" | "failed"; error?: string; bytesReceived?: number; sizeBytes?: number; sha256?: string };
  } catch {
    return null;
  }
}

export async function listS3ArchiveJobsOnHost(prefix: string): Promise<Array<{
  relativePath: string; sizeBytes: number; startedAt: number; status: string;
}>> {
  const res = await hostFetch(`/mirror/s3-jobs?prefix=${encodeURIComponent(prefix)}`, {method:"GET"});
  if (!res?.ok) return [];
  const data = await res.json();
  return Array.isArray(data.jobs) ? data.jobs : [];
}

export async function archivedArtifactStatusOnHost(
  relativePath: string
): Promise<{
  status: "missing" | "uploading" | "verified";
  message?: string;
  bytesReceived?: number;
  sizeBytes?: number;
} | null> {
  try {
    const res = await hostFetch(`/mirror/archive/${encodeURIComponent(relativePath)}`, { method: "GET" });
    if (!res) return null;
    const data = (await res.json().catch(() => ({}))) as {
      status?: string;
      error?: string;
      bytesReceived?: number;
      sizeBytes?: number;
    };
    if (!res.ok || !["missing", "uploading", "verified"].includes(String(data.status))) {
      return { status: "missing", message: data.error || `Game host returned ${res.status}` };
    }
    const out: {
      status: "missing" | "uploading" | "verified";
      message?: string;
      bytesReceived?: number;
      sizeBytes?: number;
    } = {
      status: data.status as "missing" | "uploading" | "verified",
      message: data.error,
    };
    if (Number.isFinite(Number(data.bytesReceived))) out.bytesReceived = Number(data.bytesReceived);
    if (Number.isFinite(Number(data.sizeBytes)) && Number(data.sizeBytes) > 0) {
      out.sizeBytes = Number(data.sizeBytes);
    }
    return out;
  } catch (err) {
    return { status: "missing", message: err instanceof Error ? err.message : "Game host unreachable" };
  }
}

export async function deleteArchivedArtifactOnHost(relativePath: string): Promise<{ success: boolean; message?: string }> {
  try {
    const res = await hostFetch(`/mirror/archive/${encodeURIComponent(relativePath)}`, {
      method: "DELETE",
    });
    if (!res) return { success: false, message: "Game host is not configured" };
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    return res.ok || res.status === 404
      ? { success: true }
      : { success: false, message: data.error || `Game host returned ${res.status}` };
  } catch (err) {
    return { success: false, message: err instanceof Error ? err.message : "Game host unreachable" };
  }
}

/** Server-to-agent only. Never proxy a caller-supplied payload to this route. */
export async function campaignHost(command: {
  action:"start"|"progress"|"stop";route?:string;stage?:number;attempt:string;gameSlug:string;map:string;build:string;seats:(number|string|null)[];recapEvent?:string;
}){
  const res=await hostFetch("/campaign-rooms",{method:"POST",body:JSON.stringify(command)},command.action==="start"?CREATE_ROOM_TIMEOUT_MS:TIMEOUT_MS);
  if(!res?.ok)throw Error("Campaign host unavailable");
  const data=await res.json();
  return {host:data.host || hostConfig()?.publicIp,port:data.port,running:data.running,report:data.report};
}
