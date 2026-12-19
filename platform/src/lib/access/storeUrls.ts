import { withAdtractionGameReference } from "@/lib/commerce/adtraction/attribution";

/** Parse storefront product URLs. No fetches — safe for the admin client. */

const LIVE_PRICE_RETAILERS = [
  "Steam",
  "GOG",
  "Epic Games Store",
  "Fanatical",
] as const;

export function retailerHasLivePrice(name: string): boolean {
  return (LIVE_PRICE_RETAILERS as readonly string[]).includes(name);
}

/** Bundle IDs and app IDs are separate namespaces, even when their digits match. */
export function parseSteamBundleId(url: string): string | null {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol) || u.hostname !== "store.steampowered.com" || u.username || u.password || u.port) return null;
    const id = u.pathname.match(/^\/bundle\/([1-9]\d{0,9})(?:\/[^/]*)?\/?$/i)?.[1];
    return id && Number(id) <= 0xffffffff ? id : null;
  } catch {
    return null;
  }
}

export function parseSteamAppId(url: string): string | null {
  try {
    const u = new URL(url);
    if (!/(^|\.)steampowered\.com$/i.test(u.hostname) && u.hostname.toLowerCase() !== "s.team") {
      return null;
    }
    const m = u.pathname.match(/^\/app\/(\d+)/i);
    return m?.[1] || null;
  } catch {
    return null;
  }
}

export function parseGogSlug(url: string): string | null {
  try {
    const u = new URL(url);
    if (!/(^|\.)gog\.com$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/\/(?:en\/)?game\/([^/?#]+)/i);
    return m?.[1] ? decodeURIComponent(m[1]).trim() : null;
  } catch {
    return null;
  }
}

export function parseFanaticalSlug(url: string): string | null {
  try {
    const u = new URL(url);
    if (!/(^|\.)fanatical\.com$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/\/(?:[a-z]{2}\/)?(?:game|dlc|bundle)\/([^/?#]+)/i);
    return m?.[1] ? decodeURIComponent(m[1]).trim() : null;
  } catch {
    return null;
  }
}

export function detectRetailer(url: string): string | null {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.endsWith("steampowered.com") || host === "s.team") return "Steam";
    if (host.endsWith("gog.com")) return "GOG";
    if (host.endsWith("epicgames.com")) return "Epic Games Store";
    if (host.endsWith("fanatical.com")) return "Fanatical";
    if (host.endsWith("humblebundle.com") || host.endsWith("humble.com")) return "Humble Bundle";
    if (host.endsWith("itch.io")) return "itch.io";
    if (host.endsWith("greenmangaming.com")) return "Green Man Gaming";
    if (host.endsWith("gamersgate.com")) return "GamersGate";
    if (/(^|\.)ebay\./i.test(host)) return "eBay";
    if (host === "vintagestory.at" || host.endsWith(".vintagestory.at")) return "Vintage Story Store";
    return null;
  } catch {
    return null;
  }
}

export type StoreAffiliateStamp = {
  id?: string | null;
  param?: string | null;
  template?: string | null;
};

export type StoreAffiliateMap = Record<string, StoreAffiliateStamp>;

/** Accept an EPN campaign ID or the full eBay tracking link pasted by an admin. */
export function ebayCampaignId(value: string | null | undefined): string {
  const raw = String(value || "").trim();
  if (!/^https?:\/\//i.test(raw)) return raw;
  try {
    const url = new URL(raw);
    if (!/(^|\.)ebay\.(com|co\.uk|ca|com\.au|de|fr|it|es)$/i.test(url.hostname)) return "";
    const campaign = url.searchParams.get("campid") || "";
    return /^\d+$/.test(campaign) ? campaign : "";
  } catch { return ""; }
}

/**
 * Apply store affiliate tracking on paid outbound URLs.
 *
 * Supports:
 * 1. Tracking URL templates (e.g. Adtraction for GOG):
 *    https://track.adtraction.com/t/t?a=...&as=...&t=2&tk=1&url={url}
 * 2. Query param stamping (e.g. Humble Bundle, itch):
 *    https://store.humblebundle.com/game?partner=playbound
 *
 * Leaves the URL alone when the offer is not marked affiliate, when tracking
 * config is missing, or when the link is already wrapped/tagged.
 */
export function withStoreAffiliate(
  url: string,
  opts: {
    affiliate?: boolean;
    id?: string | null;
    param?: string | null;
    template?: string | null;
    gameSlug?: string | null;
  }
): string {
  if (opts.affiliate === false) return url;
  const referenced = (value: string) => withAdtractionGameReference(value, opts.gameSlug);
  const raw = String(url || "").trim();
  if (!raw) return raw;

  let u: URL;
  try {
    u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return raw;
  } catch {
    return raw;
  }

  const template = typeof opts.template === "string" ? opts.template.trim() : "";
  if (template) {
    try {
      const templateHost = new URL(template.replace(/\{url\}|\{dest\}/g, "https://example.com")).hostname.toLowerCase();
      if (u.hostname.toLowerCase() === templateHost) return referenced(raw);
    } catch {
      // Continue if template parsing fails
    }
    if (template.includes("{url}")) {
      return referenced(template.replace(/\{url\}/g, encodeURIComponent(raw)));
    }
    if (template.includes("{dest}")) {
      return referenced(template.replace(/\{dest\}/g, encodeURIComponent(raw)));
    }
    if (template.endsWith("url=")) {
      return referenced(template + encodeURIComponent(raw));
    }
    return referenced(template.includes("?")
      ? `${template}&url=${encodeURIComponent(raw)}`
      : `${template}?url=${encodeURIComponent(raw)}`);
  }

  const param = typeof opts.param === "string" ? opts.param.trim() : "";
  const id = param === "campid" ? ebayCampaignId(opts.id) : typeof opts.id === "string" ? opts.id.trim() : "";
  if (!id || !param) return raw;
  if (!/^[A-Za-z0-9_-]+$/.test(param)) return raw;

  if (u.searchParams.has(param)) return raw;
  u.searchParams.set(param, id);
  return u.toString();
}

