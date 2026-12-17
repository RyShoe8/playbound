import { gameTarget, marketplaceNames, isPhysicalCopy, type CopyPlatform, type Listing } from "./marketplaceSearch";

/**
 * eBay's official Browse API, used for the "Physical copies · eBay" box.
 * eBay refuses (HTTP 403) the search page when Vercel fetches it, so the
 * listings come from here instead. Needs a Production keyset from the eBay
 * developer program in EBAY_CLIENT_ID (App ID) and EBAY_CLIENT_SECRET
 * (Cert ID). Affiliate links are still built by physicalCopyLink from the
 * eBay Partner Network campaign stored with the eBay store.
 */

const API = "https://api.ebay.com";
const SCOPE = "https://api.ebay.com/oauth/api_scope";
/** eBay's "PC Video Games" category, as on the old search URL. */
const PC_GAMES_CATEGORY = "139973";

export function ebayBrowseConfigured(env: NodeJS.ProcessEnv = process.env) {
  return Boolean(env.EBAY_CLIENT_ID?.trim() && env.EBAY_CLIENT_SECRET?.trim());
}

let cachedToken: { value: string; expiresAt: number } | null = null;

/** Application token (client credentials). eBay issues them for two hours; reuse until 5 min before expiry. */
let pendingToken: Promise<string> | undefined;
function appToken(fetchImpl: typeof fetch): Promise<string> {
  // Both platform searches start together. Share the credential exchange.
  return pendingToken ??= requestToken(fetchImpl).finally(() => { pendingToken = undefined; });
}

async function requestToken(fetchImpl: typeof fetch, now = Date.now()): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > now) return cachedToken.value;
  const id = process.env.EBAY_CLIENT_ID!.trim();
  const secret = process.env.EBAY_CLIENT_SECRET!.trim();
  const response = await fetchImpl(`${API}/identity/v1/oauth2/token`, {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ grant_type: "client_credentials", scope: SCOPE }).toString(),
    cache: "no-store",
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    const code = detail?.error === "invalid_client" ? " (invalid_client, check production App ID and Cert ID)" : "";
    throw new Error(`eBay token request returned HTTP ${response.status}${code}`);
  }
  const body = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!body.access_token) throw new Error("eBay token response had no access_token");
  cachedToken = { value: body.access_token, expiresAt: now + Math.max(60, (body.expires_in ?? 7200) - 300) * 1000 };
  return cachedToken.value;
}

/** Test hook: forget the cached token. */
export function resetEbayTokenForTests() {
  cachedToken = null;
}

type Money = { value?: string; currency?: string };
type ItemSummary = {
  itemId?: string;
  legacyItemId?: string;
  title?: string;
  price?: Money;
  shippingOptions?: { shippingCost?: Money; shippingCostType?: string }[];
};

const cents = (m: Money | undefined) => {
  if (!m || m.currency !== "USD") return null;
  const n = Number(m.value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
};

/** The two cheapest matching Buy It Now copies, price including the listed US shipping. */
export function listingsFromBrowse(items: ItemSummary[], game: string, platform: CopyPlatform = "pc"): Listing[] {
  const target = gameTarget(game);
  const found = new Map<string, Listing>();
  for (const item of items) {
    const id = item.legacyItemId || item.itemId?.match(/^v1\|(\d{9,15})\|/)?.[1];
    const title = (item.title || "").trim();
    if (!id || !/^\d{9,15}$/.test(id) || !isPhysicalCopy(title, target, platform)) continue;
    const price = cents(item.price);
    // Require an explicit fixed shipping cost so the shown total is real.
    const ship = item.shippingOptions?.find((o) => o.shippingCostType !== "CALCULATED" && cents(o.shippingCost) != null);
    const shippingCents = ship ? cents(ship.shippingCost) : null;
    if (!price || shippingCents == null) continue;
    found.set(id, { id, title, priceCents: price + shippingCents, shippingCents });
  }
  return [...found.values()].sort((a, b) => a.priceCents - b.priceCents).slice(0, 2);
}

export async function searchEbayBrowse(game: string, platform: CopyPlatform = "pc", fetchImpl: typeof fetch = fetch): Promise<Listing[]> {
  const token = await appToken(fetchImpl);
  const [primary, alternate] = marketplaceNames(game);
  const first = await searchTitle(primary, game, platform, token, fetchImpl);
  // One extra request at most, only on a cache miss with no usable listing.
  if (first.length || !alternate) return first;
  return searchTitle(alternate, game, platform, token, fetchImpl);
}

async function searchTitle(query: string, game: string, platform: CopyPlatform, token: string, fetchImpl: typeof fetch) {
  const url = new URL(`${API}/buy/browse/v1/item_summary/search`);
  url.search = new URLSearchParams({
    q: `${query} ${platform === "mac" ? "Mac" : "PC"}`,
    category_ids: PC_GAMES_CATEGORY,
    filter: "buyingOptions:{FIXED_PRICE},deliveryCountry:US",
    sort: "price",
    limit: "50",
  }).toString();
  const response = await fetchImpl(url, {
    headers: {
      authorization: `Bearer ${token}`,
      "x-ebay-c-marketplace-id": "EBAY_US",
      "x-ebay-c-enduserctx": "contextualLocation=country%3DUS",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(5500),
  });
  if (response.status === 401) cachedToken = null;
  if (!response.ok) throw new Error(`eBay Browse search returned HTTP ${response.status}`);
  const body = (await response.json()) as { itemSummaries?: ItemSummary[] };
  const items = body.itemSummaries ?? [];
  const kept = listingsFromBrowse(items, game, platform);
  console.info(`[physical-copies] eBay Browse "${game}" (${platform}): ${items.length} results, ${kept.length} shown`);
  return kept;
}

export { appToken as ebayApplicationToken };
