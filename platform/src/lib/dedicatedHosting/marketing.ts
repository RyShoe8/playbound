import { countGames } from "../catalogCounts";
/**
 * Numbers and lists the hosting marketing pages show.
 *
 * Every figure is computed from the catalog, the adapter registry and the
 * hosting tier at render time, so the pages never carry a hand-typed count
 * that drifts from what the product actually does.
 */
import { HOSTING_TIER_TAG, loadPublicTier, type PublicHostingGame } from "./publicTier";
import { packageLineup } from "./packageLineup";
import { hostingChoices } from "./publicLineup";
import { listEditionsForGames, isVirtualId } from "@/lib/editions";
import { editionSupportsMultiplayer } from "@/lib/multiplayer/support";
import { cacheLife, cacheTag } from "next/cache";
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

export type PartyGame = MarketingGame & { editions: string[]; origin?: OnlineOrigin; hostingOnly?: boolean };

export type HostingMarketing = {
  partyGames: PartyGame[];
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

// Use the same public offerings as the plan pages. Rental eligibility is
// sufficient for party discovery, independently of automatic room provisioning.
export function includeDedicatedGames(parties: PartyGame[], dedicated: PublicHostingGame[], games: Game[]) {
  const catalog = new Map(games.map(g => [g.slug, g]));
  const bySlug = new Map(parties.map(g => [g.slug, g]));
  for (const offer of dedicated) {
    const slug = offer.gameSlug;
    const game = catalog.get(slug);
    const existing = bySlug.get(slug);
    const editions = new Set(existing?.editions);
    for (const name of hostingChoices(offer)) if (name !== "Base game") editions.add(name);
    bySlug.set(slug, {
      ...(existing ?? (game ? toMarketingGame(game) : { slug, title: offer.title, art: FALLBACK_ART, hostingOnly: true })),
      editions: [...editions],
    });
  }
  return [...bySlug.values()].sort((a, b) => a.title.localeCompare(b.title));
}

export async function loadHostingMarketing(): Promise<HostingMarketing> {
  "use cache";
  cacheLife("minutes");
  cacheTag("party-limits", "games", "editions", "catalog", HOSTING_TIER_TAG, "hosting-inventory");
  const [games, limits, offers] = await Promise.all([
    listGames(),
    getPlatformLimits().catch(() => null),
    Promise.all((["basic", "pro", "extreme"] as const).map(async key => {
      const { tier, live } = await loadPublicTier(key);
      return packageLineup(tier, live);
    })),
  ]);
  const editions = await listEditionsForGames(games, { includeInactive: false });
  const connectGames = onlineAddedGames(games, listVirtualLanGames().map(a => a.gameSlug), couchOnlyGameSlugs());
  const origins = new Map(connectGames.map(g => [g.slug, g.origin]));
  const playableGames = games.flatMap(game => {
    const playable = (editions.get(game.slug) || []).filter(ed =>
      ed.visibility === "public" && ed.status === "active" && !isVirtualId(ed.id) && editionSupportsMultiplayer(ed, game)
    );
    const origin = origins.get(game.slug);
    if (!origin && !gameSupportsParty(game, playable)) return [];
    return [{ ...toMarketingGame(game), origin, editions: playable.map(ed => ed.name) }];
  });
  const partyGames = includeDedicatedGames(playableGames, offers.flat(), games);
  return {
    partyGames,
    partyGameCount: countGames(partyGames),
    connectGames,
    boost: { enabled: limits?.partyBoostEnabled === true, seats: limits?.partyBoostSeats ?? 4 },
    freePartySize: limits?.maxFreePartySize ?? 8,
    savedWorldRetentionDays: limits?.savedWorldRetentionDays ?? 30,
  };
}
