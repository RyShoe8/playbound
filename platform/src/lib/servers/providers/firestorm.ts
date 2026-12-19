import { fetchFirestormBrowser } from "@/lib/gameHost/client";
export type FirestormRoom = { name: string; map: string; players: number; capacity: number };

export function parseFirestorm(payload: unknown) {
  if (!payload || typeof payload !== "object" || !("servers" in payload) || !Array.isArray(payload.servers)) {
    throw new Error("Invalid Firestorm directory");
  }
  let players = 0;
  let servers = 0;
  const rooms: FirestormRoom[] = [];
  for (const row of payload.servers) {
    if (!row || row.outdated !== false || typeof row.name !== "string" || !row.name.trim() ||
        !Number.isSafeInteger(row.players) || !Number.isSafeInteger(row.maxPlayers) ||
        row.players < 0 || row.maxPlayers < 1 || row.maxPlayers > 1024) continue;
    servers++;
    players += row.players;
    if (row.passworded !== false || row.players >= row.maxPlayers) continue;
    const prefix = typeof row.prefix === "string" ? row.prefix.trim() : "";
    rooms.push({
      name: [prefix, row.name.trim()].filter(Boolean).join(" ").slice(0, 160),
      map: typeof row.map === "string" ? row.map.slice(0, 80) : "",
      players: row.players,
      capacity: row.maxPlayers,
    });
  }
  rooms.sort((a,b) => b.players - a.players);
  return { players, servers, rooms };
}

// Totem Arts publishes names only. Never send these rows to direct-IP join.
export async function firestormDirectory() {
  try {
    return parseFirestorm(await fetchFirestormBrowser());
  } catch {
    const response = await fetch("https://totemarts.games/api/servers/firestorm", {
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) throw new Error("Firestorm directory unavailable");
    return parseFirestorm(await response.json());
  }
}
