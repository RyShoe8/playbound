/**
 * Live prices from storefront APIs.
 *
 * Admin pastes a product URL; we detect the store and ask that store what it
 * costs in USD today. Offers never decide FREE vs VALUE — they only fill
 * current/regular prices. Qualifying stays a PlayBound judgement, defaulting
 * to the store's list price the first time we see it.
 */

import { z } from "zod";
import { epicListings, epicUsdPrice, parseEpicProductSlug } from "@/lib/epicStore";
import { detectRetailer, parseFanaticalSlug, parseGogSlug, parseSteamAppId, parseSteamBundleId } from "./storeUrls";
import type { Cents } from "./types";
import { pickSteamAppEntry } from "@/lib/steamAppDetails";

export type StorePriceLookup = {
  retailer: string;
  url: string;
  priceCents: Cents;
  listPriceCents: Cents | null;
};

export class StorePriceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorePriceError";
  }
}

function dollarsToCents(raw: unknown): Cents | null {
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) {
    return Math.round(raw * 100);
  }
  if (typeof raw === "string") {
    const n = Number.parseFloat(raw.replace(/[^0-9.]/g, ""));
    if (!Number.isFinite(n) || n < 0) return null;
    return Math.round(n * 100);
  }
  return null;
}

function centsInt(raw: unknown): Cents | null {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0) return null;
  return Math.round(raw);
}

const UA = "PlayBoundAdmin/1.0";

const steamItem = z.object({
  id: z.number().int(),
  item_type: z.number().int(),
  success: z.literal(1),
  visible: z.literal(true),
  included_appids: z.array(z.number().int()).optional(),
  best_purchase_option: z.object({
    bundleid: z.number().int().positive(),
    final_price_in_cents: z.union([z.string().regex(/^\d+$/), z.number()]),
    formatted_final_price: z.string(),
    original_price_in_cents: z.union([z.string().regex(/^\d+$/), z.number()]).optional(),
  }),
});

/** Anonymous US pricing avoids Steam's personalized complete-your-collection totals. */
async function steamPurchase(kind: "appid" | "bundleid", id: string) {
  const input = {
    ids: [{ [kind]: Number(id) }],
    context: { country_code: "US", language: "english" },
    data_request: { include_all_purchase_options: true },
  };
  const res = await fetch(
    `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`,
    { headers: { "user-agent": UA }, cache: "no-store", signal: AbortSignal.timeout(4500) }
  );
  if (!res.ok) throw new StorePriceError(`Steam bundle lookup failed (${res.status}).`);
  const result = await res.json().catch(() => null);
  const item = steamItem.safeParse(result?.response?.store_items?.[0]).data;
  if (!item || item.id !== Number(id) || item.item_type !== (kind === "appid" ? 0 : 2)) {
    throw new StorePriceError("Steam did not return an available bundle for that listing.");
  }
  return item;
}

async function lookupSteamBundle(id: string, appId?: string): Promise<StorePriceLookup> {
  const item = await steamPurchase("bundleid", id);
  const option = item.best_purchase_option;
  if (option.bundleid !== Number(id) || (appId && !item.included_appids?.includes(Number(appId)))) {
    throw new StorePriceError("Steam could not confirm that this bundle includes the selected game.");
  }
  const price = Number(option.final_price_in_cents);
  // price_before_bundle_discount is the sum of the components, not a prior bundle
  // price. Using it as the list price would advertise a permanent sale.
  const list = Number(option.original_price_in_cents ?? price);
  const usd = option.formatted_final_price.replaceAll(",", "");
  if (!/^\$\d+\.\d{2}$/.test(usd) || Number(usd.slice(1).replace(".", "")) !== price ||
      !Number.isSafeInteger(price) || price <= 0 || !Number.isSafeInteger(list) || list < price) {
    throw new StorePriceError("Steam did not report a valid USD price for that bundle.");
  }
  return {
    retailer: "Steam",
    url: `https://store.steampowered.com/bundle/${id}/`,
    priceCents: price,
    listPriceCents: list,
  };
}

async function lookupSteam(url: string, expectedAppId?: string): Promise<StorePriceLookup> {
  const bundleId = parseSteamBundleId(url);
  if (bundleId) return lookupSteamBundle(bundleId, expectedAppId);
  const appId = parseSteamAppId(url);
  if (!appId) throw new StorePriceError("That does not look like a Steam store URL.");
  const res = await fetch(
    `https://store.steampowered.com/api/appdetails?appids=${encodeURIComponent(appId)}&cc=us&l=english`,
    { headers: { "user-agent": UA }, next: { revalidate: 0 } }
  );
  if (!res.ok) throw new StorePriceError(`Steam did not return a price (${res.status}).`);
  const json = (await res.json()) as Record<
    string,
    {
      success?: boolean;
      data?: {
        is_free?: boolean;
        price_overview?: { final?: number; initial?: number; currency?: string };
      };
    }
  >;
  const entry = pickSteamAppEntry(json, appId);
  if (!entry?.success || !entry.data) {
    throw new StorePriceError("Steam has no listing at that URL.");
  }
  if (entry.data.is_free && !entry.data.price_overview) {
    throw new StorePriceError("That Steam listing is free — it is not a purchase source.");
  }
  const live = centsInt(entry.data.price_overview?.final);
  const list = centsInt(entry.data.price_overview?.initial);
  // Only consider Steam's own best purchase option when there is no standalone offer.
  // Never turn a free game, a giveaway or a failed app lookup into a paid bundle.
  if (!entry.data.price_overview && entry.data.is_free === false) {
    const app = await steamPurchase("appid", appId);
    if (expectedAppId && expectedAppId !== appId) {
      throw new StorePriceError("The Steam app does not match the selected game.");
    }
    return lookupSteamBundle(String(app.best_purchase_option.bundleid), appId);
  }
  if (live == null || live <= 0) {
    throw new StorePriceError("Steam did not report a USD price for that app.");
  }
  return {
    retailer: "Steam",
    url: `https://store.steampowered.com/app/${appId}`,
    priceCents: live,
    listPriceCents: list && list > 0 ? list : live,
  };
}

/** Steam's batch price lookup accepts many app ids only with this filter. */
const STEAM_BATCH_SIZE = 50;

export type SteamBatchPrice = { priceCents: Cents; listPriceCents: Cents };

/**
 * Current Steam prices for many apps in a few requests.
 *
 * `appdetails` takes a comma-separated `appids` list when the response is
 * narrowed to `filters=price_overview`, which makes refreshing every Steam
 * offer in the catalog cheap enough to do on each price run. That matters
 * because Steam sales start and end on a schedule a once-a-day, budgeted
 * lookup routinely missed (Bang Average Football kept its full price on
 * PlayBound while Steam had it discounted).
 *
 * Apps missing from the result (no USD price, a failed chunk, or Steam keying
 * the entry under a different id) are simply absent: callers fall back to the
 * one-app `lookupStorePrice`, which handles those cases.
 *
 * Exported with an injectable fetch for tests.
 */
export async function lookupSteamPricesBatch(
  appIds: readonly string[],
  fetcher: typeof fetch = fetch
): Promise<Map<string, SteamBatchPrice>> {
  const out = new Map<string, SteamBatchPrice>();
  const unique = [...new Set(appIds.filter((id) => /^\d+$/.test(id)))];
  for (let i = 0; i < unique.length; i += STEAM_BATCH_SIZE) {
    const chunk = unique.slice(i, i + STEAM_BATCH_SIZE);
    try {
      const res = await fetcher(
        `https://store.steampowered.com/api/appdetails?appids=${chunk.join(",")}&filters=price_overview&cc=us&l=english`,
        { headers: { "user-agent": UA }, next: { revalidate: 0 } } as RequestInit
      );
      if (!res.ok) continue;
      const json = (await res.json()) as Record<
        string,
        { success?: boolean; data?: { price_overview?: { final?: number; initial?: number; currency?: string } } | unknown[] }
      > | null;
      if (!json || typeof json !== "object") continue;
      for (const id of chunk) {
        const entry = json[id];
        if (!entry?.success || !entry.data || Array.isArray(entry.data)) continue;
        const overview = entry.data.price_overview;
        if (overview?.currency && overview.currency !== "USD") continue;
        const live = centsInt(overview?.final);
        const list = centsInt(overview?.initial);
        if (live == null || live <= 0) continue;
        out.set(id, { priceCents: live, listPriceCents: list && list > 0 ? list : live });
      }
    } catch {
      // One failed chunk leaves its apps to the single-app fallback.
    }
  }
  return out;
}

/**
 * A GOG slug as words, for GOG's fuzzy title search.
 *
 * Exported for tests: this is the whole reason a valid product URL could come
 * back "no listing matching that URL".
 */
export function gogSlugToQuery(slug: string): string {
  return String(slug || "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeTitleWords(value: string): string[] {
  return String(value || "")
    .toLowerCase()
    .replace(/[™®©]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

/**
 * Does this product's title match the words the URL slug gave us?
 *
 * Guard for the single-result fallback below. Requiring most of the slug's
 * words to appear in the title stops a lone unrelated result from being
 * accepted just because it was the only thing returned. Two-word queries need
 * both words, since 1-of-2 falls under the threshold.
 *
 * Exported for tests.
 */
export function gogTitleMatchesQuery(title: string, query: string): boolean {
  const queryWords = normalizeTitleWords(query);
  if (queryWords.length === 0) return false;
  const titleWords = new Set(normalizeTitleWords(title));
  const hits = queryWords.filter((w) => titleWords.has(w)).length;
  return hits / queryWords.length >= 0.6;
}

async function lookupGog(url: string): Promise<StorePriceLookup> {
  const slug = parseGogSlug(url);
  if (!slug) throw new StorePriceError("That does not look like a GOG product URL.");
  const catalog = new URL("https://catalog.gog.com/v1/catalog");
  catalog.searchParams.set("limit", "20");
  /*
   * Words, not the raw slug. GOG's `like:` is a fuzzy text search over titles,
   * so handing it `ground_control_2_operation_exodus` matched on the stray "2"
   * and returned 732 products — Resident Evil 2, Metro 2033, Street Fighter
   * Alpha 2 — with the actual game nowhere in the page, so the exact-slug check
   * below always failed. The same query as words returns exactly one product,
   * and it is the right one.
   */
  const query = gogSlugToQuery(slug);
  catalog.searchParams.set("query", `like:${query}`);
  catalog.searchParams.set("productType", "in:game,pack");
  catalog.searchParams.set("countryCode", "US");
  catalog.searchParams.set("locale", "en-US");
  catalog.searchParams.set("currencyCode", "USD");
  const res = await fetch(catalog, { headers: { "user-agent": UA }, next: { revalidate: 0 } });
  if (!res.ok) throw new StorePriceError(`GOG did not return a price (${res.status}).`);
  const json = (await res.json()) as {
    products?: Array<{
      slug?: string;
      title?: string;
      storeLink?: string;
      price?: {
        finalAmount?: string;
        baseAmount?: string;
        finalMoney?: { amount?: string };
        baseMoney?: { amount?: string };
        isFree?: boolean;
      };
    }>;
  };
  const products = json.products ?? [];
  /*
   * Still an exact slug match: the URL names one product and we price that
   * one, never a same-named edition the search happened to rank first.
   */
  let hit = products.find((p) => p.slug === slug);

  /*
   * GOG's store URL slug is not always its catalog slug. /game/thief_gold is
   * served by the product whose catalog slug — and whose own storeLink — say
   * "thief_bundle", so there is nothing in the response to match the URL
   * against and an exact-slug check can never succeed for it.
   *
   * A single result whose title still matches the slug's words is
   * unambiguous enough to take: the query came from the URL, one product came
   * back, and it is named what the URL said. Anything less certain — several
   * results, or one that does not match by title — still errors rather than
   * guessing at a price.
   */
  if (!hit && products.length === 1 && gogTitleMatchesQuery(products[0].title || "", query)) {
    hit = products[0];
  }

  if (!hit) {
    // Distinguish "GOG knows nothing about this" from "the search found things
    // but not this slug" — the second means the URL is stale or renamed, and
    // the old message gave no way to tell them apart.
    throw new StorePriceError(
      products.length === 0
        ? "GOG returned no products for that URL."
        : `GOG has no listing with the slug "${slug}". The product may have been renamed — open the store page and copy the current URL.`
    );
  }
  if (hit.price?.isFree) {
    throw new StorePriceError("That GOG listing is free — it is not a purchase source.");
  }
  const live =
    dollarsToCents(hit.price?.finalMoney?.amount ?? hit.price?.finalAmount);
  const list =
    dollarsToCents(hit.price?.baseMoney?.amount ?? hit.price?.baseAmount);
  if (live == null || live <= 0) {
    throw new StorePriceError("GOG did not report a USD price for that product.");
  }
  return {
    retailer: "GOG",
    url: `https://www.gog.com/en/game/${slug}`,
    priceCents: live,
    listPriceCents: list && list > 0 ? list : live,
  };
}

async function lookupEpic(url: string): Promise<StorePriceLookup> {
  const slug = parseEpicProductSlug(url)?.toLowerCase();
  if (!slug || !/^[a-z0-9_-]+$/.test(slug)) throw new StorePriceError("Paste an Epic Games Store product URL.");
  const keywords = slug.replace(/-[0-9a-f]{6,8}$/i, "").replace(/[-_]+/g, " ");
  try {
    const hit = (await epicListings(keywords)).find(offer => offer.slug === slug);
    if (!hit) throw new StorePriceError("No current US listing matched that exact Epic product URL.");
    const price = await epicUsdPrice(hit.id);
    if (!price) throw new StorePriceError("No USD price is available for this Epic listing.");
    if (!price.priceCents) throw new StorePriceError("This Epic listing is currently free. A paid price was not saved.");
    return { retailer: "Epic Games Store", url: `https://store.epicgames.com/p/${slug}`, ...price };
  } catch (error) {
    if (error instanceof StorePriceError) throw error;
    throw new StorePriceError("Epic pricing is temporarily unavailable. Try again shortly.");
  }
}

async function lookupFanatical(url: string): Promise<StorePriceLookup> {
  const slug = parseFanaticalSlug(url);
  if (!slug) throw new StorePriceError("That does not look like a Fanatical product URL.");
  const res = await fetch(`https://www.fanatical.com/api/products/${encodeURIComponent(slug)}`, {
    headers: { "user-agent": UA, accept: "application/json" },
    next: { revalidate: 0 },
  });
  if (!res.ok) throw new StorePriceError(`Fanatical did not return a price (${res.status}).`);
  const json = (await res.json()) as {
    current_price?: Record<string, number>;
    price?: Record<string, number>;
    discount_price?: Record<string, number>;
  };
  const live =
    dollarsToCents(json.current_price?.USD ?? json.discount_price?.USD ?? json.price?.USD);
  const list = dollarsToCents(json.price?.USD);
  if (live == null || live <= 0) {
    throw new StorePriceError("Fanatical did not report a USD price for that product.");
  }
  return {
    retailer: "Fanatical",
    url: `https://www.fanatical.com/en/game/${slug}`,
    priceCents: live,
    listPriceCents: list && list > 0 ? list : live,
  };
}

export async function lookupStorePrice(url: string, steamAppId?: string): Promise<StorePriceLookup> {
  const trimmed = url.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new StorePriceError("Paste a full https:// store URL.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new StorePriceError("Paste a full https:// store URL.");
  }

  const retailer = detectRetailer(trimmed);
  if (retailer === "Steam") return lookupSteam(trimmed, steamAppId);
  if (retailer === "GOG") return lookupGog(trimmed);
  if (retailer === "Epic Games Store") return lookupEpic(trimmed);
  if (retailer === "Fanatical") return lookupFanatical(trimmed);
  if (
    retailer === "Humble Bundle" ||
    retailer === "itch.io" ||
    retailer === "Green Man Gaming" ||
    retailer === "eBay"
  ) {
    throw new StorePriceError(
      `${retailer} does not expose a public price API we can use yet. Use Steam, GOG, Epic, or Fanatical, or type the price.`
    );
  }
  throw new StorePriceError(
    "Unknown store. Use a Steam, GOG, Epic Games Store, or Fanatical product URL, or type the price."
  );
}
