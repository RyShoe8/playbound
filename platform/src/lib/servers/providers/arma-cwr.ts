import { isIP } from 'node:net';
import type { GameServer } from '../types';
import { MAX_SERVERS } from '../types';
import { attachGeo } from '../geo';

const SLUG = 'arma-cold-war-assault-remastered';
/** PapaBear counts connected humans; mission AI are not players. It does not
 * publish a reliable AI-unit count, so bots remains unknown.
 */
export function parseArmaCwrServers(payload: unknown, now = Date.now()): GameServer[] {
  if (!Array.isArray(payload)) throw new Error('ARMA server list returned an invalid response');
  const servers: GameServer[] = [];
  const seen = new Set<string>();
  for (const row of payload) {
    if (!row || typeof row !== 'object' || row.app !== 'CWR') continue;
    if (typeof row.address !== 'string' || !isIP(row.address) || !Number.isInteger(row.hostport) || row.hostport < 1 || row.hostport > 65535) continue;
    if (row.observedReachable === false || !Number.isFinite(row.lastSeenUnixMs) || now - row.lastSeenUnixMs > 5 * 60_000 || row.lastSeenUnixMs > now + 60_000) continue;
    const id = `arma-cwr:${row.address}:${row.hostport}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const count = (v: unknown, min: number) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= 1024 ? v : null;
    const mods = typeof row.mod === 'string' ? row.mod.slice(0, 200) : '';
    const modIds = mods.toLowerCase().split(';').map((s: string) => s.trim());
    const editionSlug = modIds.includes('fdf-mod-1.3') ? 'fdfmod' : modIds.includes('csla-2.2') ? 'csla-ii' : null;
    // CWR advertises two transport-reserved slots in both PapaBear and UDP.
    const rawMax = count(row.maxplayers, 3);
    const maxPlayers = rawMax === null ? null : rawMax - 2;
    const reported = count(row.numplayers, 0);
    servers.push({ id, gameSlug: SLUG, editionSlug, name: typeof row.hostname === 'string' ? row.hostname.slice(0, 160) : 'ARMA Remastered',
      host: row.address, port: row.hostport, players: reported !== null && (maxPlayers === null || reported <= maxPlayers) ? reported : null,
      maxPlayers, bots: null, mod: mods || null, map: typeof row.mapname === 'string' ? row.mapname.slice(0, 120) || null : null,
      gameType: mods || 'Remastered', protected: row.password === true, location: null });
  }
  return servers.sort((a, b) => (b.players ?? -1) - (a.players ?? -1)).slice(0, MAX_SERVERS);
}

export async function fetchArmaCwrServers(): Promise<GameServer[]> {
  const response = await fetch('https://papa-bear.cz/v1/servers?app=CWR', {
    headers: { accept: 'application/json', 'user-agent': 'PlayBound/1.0' },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`ARMA server list returned ${response.status}`);
  return attachGeo(parseArmaCwrServers(await response.json()));
}
