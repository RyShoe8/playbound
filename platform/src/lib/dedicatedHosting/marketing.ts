/**
 * Numbers and lists the hosting marketing pages show.
 *
 * Every figure is computed from the catalog, the adapter registry and the
 * hosting tier at render time, so the pages never carry a hand-typed count
 * that drifts from what the product actually does.
 */
import { cacheLife } from "next/cache";
import { listGames } from "@/lib/catalog";
import type { Game, GameArt } from "@/lib/data/types";
import { listVirtualLanGames } from "@/lib/multiplayer/adapters";
import { couchOnlyGameSlugs } from "@/lib/multiplayer/hostModes";
import { gameSupportsParty } from "@/lib/multiplayer/support";
import { getPlatformLimits } from "@/lib/entitlements/pool";

/** How a game played before PlayBound Connect put it online. */
export type OnlineOrigin = "lan" | "couch";

export const ONLINE_ORIGIN_LABEL: Record<OnlineOrigin, { before: string; how: string }> = {
  lan: { before: "LAN-only game", how: "Your party shares one private network, so the game's own LAN discovery finds everyone." },
  couch: { before: "Couch co-op game", how: "The host runs the game and friends play from home as controllers plugged into it." },
};

export type MarketingGame = {
  slug: string;
  title: string;
  coverImage?: string;
  art: GameArt;
};

export type ConnectGame = MarketingGame & { origin: OnlineOrigin };

export type HostingMarketing = {
  partyGameCount: number;
  connectGames: ConnectGame[];
  boost: { enabled: boolean; seats: number };
  freePartySize: number;
  savedWorldRetentionDays: number;
};

const FALLBACK_ART: GameArt = { from: "#1e293b", to: "#0f172a", icon: "Gamepad2" } as GameArt;

function toMarketingGame(g: Game): MarketingGame {
  return { slug: g.slug, title: g.title, coverImage: g.coverImage || undefined, art: g.art || FALLBACK_ART };
}

/** Pure: which published games gained online play through Connect, and how. */
export function onlineAddedGames(
  games: Array<Pick<Game, "slug" | "title" | "coverImage" | "art">>,
  lanSlugs: Iterable<string>,
  couchSlugs: Iterable<string>
): ConnectGame[] {
  const lan = new Set(lanSlugs);
  const couch = new Set(couchSlugs);
  const out: ConnectGame[] = [];
  for (const g of games) {
    const origin: OnlineOrigin | null = lan.has(g.slug) ? "lan" : couch.has(g.slug) ? "couch" : null;
    if (!origin) continue;
    out.push({ ...toMarketingGame(g as Game), origin });
  }
  return out.sort((a, b) => a.title.localeCompare(b.title));
}

export async function loadHostingMarketing(): Promise<HostingMarketing> {
  "use cache";
  cacheLife("hours");
  const [games, limits] = await Promise.all([
    listGames().catch(() => [] as Game[]),
    getPlatformLimits().catch(() => null),
  ]);
  return {
    partyGameCount: games.filter((g) => gameSupportsParty(g)).length,
    connectGames: onlineAddedGames(
      games,
      listVirtualLanGames().map((a) => a.gameSlug),
      couchOnlyGameSlugs()
    ),
    boost: { enabled: limits?.partyBoostEnabled === true, seats: limits?.partyBoostSeats ?? 4 },
    freePartySize: limits?.maxFreePartySize ?? 8,
    savedWorldRetentionDays: limits?.savedWorldRetentionDays ?? 30,
  };
}
