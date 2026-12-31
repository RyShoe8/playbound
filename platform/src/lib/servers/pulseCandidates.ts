import { isIPv4 } from "node:net";
import { pulseDirectory, pulseEdition, pulseMod, supportsPulseSelection } from "./pulseCoverage";
import { MIN_OCCUPANCY, TARGET_OCCUPANCY, serverLatencyMs, type ViewerLocation } from "./pickBestServer";
import type { GameServer, ServerListResult } from "./types";

// The master snapshots are refreshed every five minutes. A failed refresh
// can leave an otherwise plausible full list behind for days.
const MAX_AGE_MS = 10 * 60_000;

function recent(timestamp: string | undefined, now: number) {
  const age = now - Date.parse(timestamp ?? "");
  return age >= -30_000 && age <= MAX_AGE_MS;
}

// Never hand a local address, coordinator invite or lobby nickname to a
// client. The launcher independently validates each resolved IPv4 address.
export function publicEndpoint(host: string) {
  if (!host || host.length > 253) return false;
  if (!isIPv4(host)) return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(host) &&
    !/\.(?:localhost|local|lan|internal|home|arpa|invalid|test|example|onion)$/i.test(host);
  const [a,b,c] = host.split(".").map(Number);
  return a > 0 && a < 224 && a !== 10 && a !== 127 &&
    !(a === 100 && b >= 64 && b <= 127) && !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && (b === 168 || (b === 0 && [0, 2].includes(c)) || (b === 88 && c === 99))) &&
    !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) &&
    !(a === 203 && b === 0 && c === 113);
}

const luantiIds = new Map([["voxelibre","mineclone2"], ["mineclonia","mineclonia"],
  ["nodecore","nodecore"], ["exile","exile"], ["asuna","asuna"]]);

function matchesRoom(slug: string, edition: string, s: GameServer, hosted: boolean) {
  if (s.gameSlug && s.gameSlug !== slug && s.gameSlug !== pulseDirectory(slug, edition)) return false;
  const tagged = s.editionSlug && pulseEdition(slug, s.editionSlug);
  if (tagged && tagged !== edition) return false;
  if (slug === "arma-cold-war-assault-remastered") {
    // The launcher derives both the edition and any extra downloads from this
    // field. Never silently add a content pack when the player chose vanilla.
    const required = (s.mod || "").toLowerCase().split(";").map(m => m.trim())
      .filter(m => m && !["official", "base", "__base__"].includes(m));
    const pack = edition === "fdfmod" ? "fdf-mod-1.3" : edition === "csla-ii" ? "csla-2.2" : "";
    return pack ? required.length === 1 && required[0] === pack : required.length === 0;
  }
  if (slug === "luanti" && edition !== "official")
    return hosted ? tagged === edition : s.gameType?.toLowerCase() === luantiIds.get(edition);
  if (hosted) {
    if (tagged) return true;
    // Some default engine installations are represented by their parent.
    if (slug === "morrowind" || slug === "medal-of-honor-allied-assault") return true;
    return edition === pulseEdition(slug) || !!pulseMod(slug, edition);
  }
  if (slug === "teeworlds" || slug === "ddnet")
    return s.gameVersion === (edition === "ddnet" ? "tw-0.6" : "tw-0.7");
  if (slug === "0ad") return isIPv4(s.host) && /(?:^|· )init$/i.test(s.gameType || "");
  if (slug === "supertuxkart" || slug === "freeciv") return s.acceptingPlayers === true;
  if (slug === "space-station-14") return /^ss14:\/\/[^/?#@]+\/?$/i.test(s.id);
  return true;
}

function endpointsForClient(slug: string, client: string, rows: GameServer[]) {
  if (slug !== "teeworlds" && slug !== "ddnet") return rows;
  const protocol = client === "ddnet" ? "tw-0.6" : "tw-0.7";
  return rows.map(row => {
    const alt = row.alternateEndpoint;
    if (row.sourceType === "playbound_hosted" || alt?.gameVersion !== protocol) return row;
    return { ...row, ...alt, id: alt.host + ":" + alt.port, alternateEndpoint: undefined };
  });
}

/** Manual selection allows passworded and empty rooms. Use the same client
 * protocol checks as automatic joins, without their occupancy restrictions. */
export function partyServerList(slug: string, edition: string | null, rows: GameServer[]) {
  if (edition === null) return rows;
  const client = pulseEdition(slug, edition);
  // Some games have a manual browser even though automatic matching uses
  // hosted rooms only. Only exclude the directory when it belongs to a
  // different client (e.g. Classified and Open Fortress vs stock TF2).
  const otherDirectory = supportsPulseSelection(slug, client) &&
    !pulseDirectory(slug, client) && Boolean(pulseDirectory(slug, "official"));
  return endpointsForClient(slug, client, rows).filter(row => {
    if (row.editionSlug && pulseEdition(slug, row.editionSlug) !== client) return false;
    const hosted = row.sourceType === "playbound_hosted";
    if (otherDirectory) return hosted && matchesRoom(slug, client, row, true);
    if (slug === "teeworlds" || slug === "ddnet") return matchesRoom(slug, client, row, hosted);
    return true;
  });
}

/** Shared by the public one-click join and party selection, including revalidation. */
export function eligiblePulseServers(
  slug: string, edition: string | null | undefined, result: ServerListResult,
  now: number, version?: string,
): GameServer[] {
  if (!supportsPulseSelection(slug, edition)) return [];
  const fresh = !result.error && recent(result.updatedAt, now);
  const mod = pulseMod(slug, edition);
  const expected = pulseEdition(slug, edition);
  const directory = pulseDirectory(slug, edition);
  const seen = new Set<string>();
  return endpointsForClient(slug, expected, result.servers).filter(server => {
    const hosted = server.sourceType === "playbound_hosted";
    if (hosted) {
      if (!server.acceptingPlayers || !recent(server.populationCheckedAt, now)) return false;
    } else if (!fresh || !directory) {
      return false;
    }
    if (server.protected || server.acceptingPlayers === false || server.gameType === "steam-concurrent" ||
        !server.id || server.id.startsWith("steam-concurrent:") || !matchesRoom(slug, expected, server, hosted)) return false;
    if (mod) {
      // Never substitute a different engine mod or a match already in progress.
      if (server.mod !== mod || !server.acceptingPlayers) return false;
      if (version && server.gameVersion && version !== server.gameVersion) return false;
    }
    const { players, maxPlayers, bots, port, host } = server;
    if (players == null || maxPlayers == null || !Number.isInteger(players) || !Number.isInteger(maxPlayers)
      || players <= 0 || players >= maxPlayers) return false;
    // OpenRA master reports humans separately and removes bot slots itself.
    if (!mod && slug !== "srb2" && bots != null && bots >= players) return false;
    if (!Number.isInteger(port) || port <= 0 || port > 65535 || !publicEndpoint(host)) return false;
    const key = host.toLowerCase() + ":" + port;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Use geography only to narrow the work, never to invent a measured result. */
export function pulseShortlist(servers: GameServer[], viewer: ViewerLocation, fallbackId?: string) {
  const choices = servers.map(server => {
    const occupancy = server.players! / server.maxPlayers!;
    return { server, occupancy, latencyMs: serverLatencyMs(server, viewer) };
  });
  choices.sort((a, b) =>
    Number(b.server.id === fallbackId) - Number(a.server.id === fallbackId) ||
    Number(a.occupancy < MIN_OCCUPANCY) - Number(b.occupancy < MIN_OCCUPANCY) ||
    (a.latencyMs ?? 100) - (b.latencyMs ?? 100) ||
    Math.abs(a.occupancy - TARGET_OCCUPANCY) - Math.abs(b.occupancy - TARGET_OCCUPANCY) ||
    a.server.id.localeCompare(b.server.id)
  );
  // Several rooms can live on one machine. One measurement covers that host.
  const hosts = new Set<string>();
  const picks = [];
  for (const { server, latencyMs } of choices) {
    if (hosts.has(server.host)) continue;
    hosts.add(server.host);
    picks.push(publicChoice(server, latencyMs));
    if (picks.length === 4) break;
  }
  return picks;
}

export function publicChoice(server: GameServer, latencyMs: number | null) {
  const { id, name, host, port, players, maxPlayers, map, gameType, mod } = server;
  return { id, name, host, port, players, maxPlayers, map, gameType, mod: mod ?? null,
    country: server.location?.countryCode ?? null, latencyMs };
}
