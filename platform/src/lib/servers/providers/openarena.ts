import { attachGeo } from "../geo";
import type { GameServer } from "../types";
import { MAX_SERVERS } from "../types";

/**
 * OpenArena server list via deathmask dpmaster HTTP/XML (same qstat feed as Xonotic).
 * http://dpmaster.deathmask.net/?game=openarena&xml=1
 */

const DEATHMASK_XML =
  "http://dpmaster.deathmask.net/?game=openarena&xml=1&showplayers=1";

/** Decode entities then strip HTML + Quake colors (deathmask encodes <font> as &lt;font&gt;). */
function stripQuakeColors(text: string): string {
  return String(text || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return Number.isFinite(code) ? String.fromCharCode(code) : "";
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => {
      const code = parseInt(h, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : "";
    })
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, "&")
    .replace(/<[^>]+>/g, "")
    .replace(/\^(\d|x[0-9a-fA-F]{6})/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function tagText(body: string, tag: string): string {
  const m = body.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? m[1].trim() : "";
}

function ruleValue(body: string, ruleName: string): string | null {
  const m = body.match(
    new RegExp(`<rule\\s+name="${ruleName}"[^>]*>([\\s\\S]*?)<\\/rule>`, "i")
  );
  return m ? stripQuakeColors(m[1].trim()) : null;
}

function toInt(raw: string | null | undefined, fallback: number | null): number | null {
  if (raw == null || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Urban Terror servers from the same dpmaster feed. Its player total includes
 * bots and most listed servers are full of them, so each row needs the
 * server's own bot number. Other games answering on this master are left out.
 */
export function parseUrbanTerrorXml(xml: string): GameServer[] {
  const servers = parseDeathmaskXml(xml, "Urban Terror", (body) => {
    if (ruleValue(body, "game") !== "q3ut4") return null;
    const total = toInt(tagText(body, "numplayers"), null);
    const bots = toInt(ruleValue(body, "bots"), null);
    return { players: total === null || bots === null ? null : Math.max(0, total - bots), bots };
  });
  // The feed lists no servers at all while it refreshes. That is not zero players.
  if (!servers.length) throw new Error("Urban Terror server list unavailable while the master refreshes");
  return servers;
}

function parseDeathmaskXml(
  xml: string,
  label: string,
  population: (body: string) => Pick<GameServer, "players" | "bots"> | null = (body) => ({
    players: toInt(tagText(body, "numplayers"), 0),
  }),
): GameServer[] {
  const servers: GameServer[] = [];
  const re = /<server\b([^>]*)>([\s\S]*?)<\/server>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const attrs = m[1] || "";
    const body = m[2] || "";
    const status = (attrs.match(/\bstatus="([^"]*)"/i) || [])[1] || "";
    if (status && status.toUpperCase() !== "UP") continue;

    const address = (attrs.match(/\baddress="([^"]*)"/i) || [])[1] || "";
    if (!address || !/:\d+$/.test(address)) continue;

    const [host, portStr] = address.split(":");
    const port = Number(portStr);
    if (!host || !Number.isFinite(port) || port <= 0) continue;

    const nameRaw = tagText(body, "name") || tagText(body, "hostname") || address;
    const name = stripQuakeColors(nameRaw) || address;
    const counted = population(body);
    if (!counted) continue;
    const maxPlayers = toInt(tagText(body, "maxplayers"), null);
    const map = stripQuakeColors(tagText(body, "map") || "") || null;
    const gameType =
      stripQuakeColors(tagText(body, "gametype") || "") ||
      ruleValue(body, "gamename") ||
      label;

    servers.push({
      id: `${host}:${port}`,
      name,
      host,
      port,
      ...counted,
      maxPlayers,
      map,
      gameType,
      location: null,
      protected: /^(1|true|yes)$/i.test(ruleValue(body, "g_needpass") || tagText(body, "password")) ||
        /^(1|true|yes)$/i.test(ruleValue(body, "needpass") || ""),
    });
  }

  return servers.sort(
    (a, b) => (b.players ?? -1) - (a.players ?? -1) || a.name.localeCompare(b.name)
  );
}

async function fetchDeathmask(url: string, label: string): Promise<string> {
  const res = await fetch(url, {
    headers: {
      "user-agent": "PlayBound/1.0",
      accept: "application/xml,text/xml,*/*",
    },
    next: { revalidate: 45 },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`${label} deathmask returned ${res.status}`);
  return res.text();
}

export async function fetchOpenArenaServers(): Promise<GameServer[]> {
  const xml = await fetchDeathmask(DEATHMASK_XML, "OpenArena");
  return attachGeo(parseDeathmaskXml(xml, "OpenArena").slice(0, MAX_SERVERS));
}

const urbanTerrorList = async () =>
  parseUrbanTerrorXml(await fetchDeathmask("http://dpmaster.deathmask.net/?game=urbanterror&xml=1", "Urban Terror"));

export async function fetchUrbanTerrorServers(): Promise<GameServer[]> {
  return attachGeo((await urbanTerrorList()).slice(0, MAX_SERVERS));
}

/** People on servers that report their bots separately. */
export async function fetchUrbanTerrorPlayerCount(): Promise<{ players: number; servers: number }> {
  const rows = (await urbanTerrorList()).filter((row) => row.players !== null);
  if (!rows.length) throw new Error("Urban Terror player count unavailable");
  return { players: rows.reduce((sum, row) => sum + (row.players ?? 0), 0), servers: rows.length };
}
