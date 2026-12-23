import { unstable_cache } from "next/cache";
import { bestPurchase, displayPriceCents, offerSale } from "@/lib/access/offers";
import { lookupSteamPricesBatch } from "@/lib/access/storePrices";
import { gamesFor, type Game } from "@/lib/catalog";
import { getGameLiveStats } from "@/lib/liveActivity";

/**
 * Live facts for the hand-built guide pages. Prices and player counts are read
 * when the page renders, so a sale ending never leaves a wrong number behind.
 */

export type GuidePrice = {
  /** What it costs today, in cents. 0 is free. */
  cents: number;
  /** The usual price, when today's is lower. */
  was?: number;
  store?: string;
  url?: string;
};

export const money = (cents: number) =>
  cents === 0 ? "Free" : `$${cents % 100 ? (cents / 100).toFixed(2) : cents / 100}`;

export function catalogPrice(game: Game | undefined, usual: number): GuidePrice {
  const offer = bestPurchase(game?.access);
  const cents = usual === 0 ? 0 : (displayPriceCents(game?.access) ?? usual);
  return {
    cents,
    was: offerSale(offer, game?.access)?.listPriceCents,
    store: offer?.retailer,
    url: offer?.url,
  };
}

export async function guideGames(slugs: string[]): Promise<Map<string, Game>> {
  const games = await gamesFor(slugs);
  return new Map(games.map((game) => [game.slug, game]));
}

const steamPriceRows = unstable_cache(
  async (ids: string[]) => {
    const rows = [...(await lookupSteamPricesBatch(ids))];
    // Throwing keeps an empty answer out of the cache.
    if (!rows.length) throw new Error("Steam returned no prices");
    return rows;
  },
  ["guide-steam-prices"],
  { revalidate: 3 * 60 * 60 }
);

/** Steam prices for games PlayBound does not list, falling back to the usual price given. */
export async function steamPrices(usual: Record<string, number>): Promise<Record<string, GuidePrice>> {
  const rows = new Map(await steamPriceRows(Object.keys(usual)).catch(() => []));
  return Object.fromEntries(
    Object.entries(usual).map(([id, cents]) => {
      const row = rows.get(id);
      return [
        id,
        {
          cents: row?.priceCents ?? cents,
          was: row && row.listPriceCents > row.priceCents ? row.listPriceCents : undefined,
          store: "Steam",
          url: `https://store.steampowered.com/app/${id}/`,
        },
      ];
    })
  );
}

/** How busy a game is, or null when our tracker has nothing to say. */
export async function guideActivity(slug: string): Promise<{ players: number; servers: number } | null> {
  const stats = await getGameLiveStats(slug).catch(() => null);
  return stats && stats.playingNow > 0 ? { players: stats.playingNow, servers: stats.serverCount } : null;
}
