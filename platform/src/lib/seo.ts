import type { Metadata } from "next";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { EDITION_TYPE_LABELS } from "@/lib/editionTypes";
import { isOpenToSearch } from "@/lib/searchRelease";
import { SITE_NAME, SITE_URL } from "@/lib/site";

/**
 * Builds an exact, custom OpenGraph preview image URL for any page on the site.
 */
export function buildOgImageUrl(params: {
  title: string;
  description?: string;
  path?: string;
  badge?: string;
  tags?: string[];
  image?: string | null;
}): string {
  const query = new URLSearchParams();
  query.set("title", params.title);
  if (params.description) query.set("description", params.description);
  if (params.path) query.set("path", params.path);
  if (params.badge) query.set("badge", params.badge);
  if (params.tags && params.tags.length > 0) query.set("tags", params.tags.join(","));
  if (params.image) query.set("image", params.image);
  return `/api/og?${query.toString()}`;
}

/**
 * Length as an SEO crawler measures it: on the HTML-encoded text. An apostrophe
 * is served as &#x27; (6 characters), so "Asheron's Call" counts as 19, not 14 —
 * which is how titles and descriptions that looked fine in the source still got
 * flagged as too long.
 */
export function htmlLength(text: string): number {
  return text
    .replace(/&/g, "&amp;")
    .replace(/'/g, "&#x27;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").length;
}

/** Meta descriptions get truncated around 160 chars; keep a little headroom. */
function clampDescription(text: string, max = 156): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (htmlLength(clean) <= max) return clean;
  let cut = clean;
  while (cut.length > 0 && htmlLength(cut) > max - 1) {
    const space = cut.lastIndexOf(" ");
    cut = space > 40 ? cut.slice(0, space) : cut.slice(0, -1);
  }
  return `${cut.replace(/[\s,;:.—-]+$/, "")}…`;
}

const TITLE_MAX = 60;
const TITLE_MIN = 30;
const TITLE_SUFFIX = ` · ${SITE_NAME}`;
const TITLE_PAD = " — Free PC Games";

/**
 * Choose a page title that lands between 30 and 60 characters once the root
 * layout's "· PlayBound" template is added.
 *
 * Pass candidates from most to least descriptive; the first that fits wins.
 * If none fits with the brand, the shortest one that fits on its own is used
 * without the suffix (absolute), and as a last resort it is cut at a word.
 * A title too short to rank gets a neutral descriptor appended.
 */
export function fitTitle(input: string | string[]): { text: string; absolute: boolean } {
  const list = (Array.isArray(input) ? input : [input]).map((t) => t.trim()).filter(Boolean);
  const brand = htmlLength(TITLE_SUFFIX);
  for (const t of list) {
    if (htmlLength(t) + brand > TITLE_MAX) continue;
    if (htmlLength(t) + brand >= TITLE_MIN) return { text: t, absolute: false };
    const padded = t + TITLE_PAD;
    if (htmlLength(padded) + brand <= TITLE_MAX) return { text: padded, absolute: false };
    return { text: t, absolute: false };
  }
  for (const t of list) {
    if (htmlLength(t) <= TITLE_MAX) return { text: t, absolute: true };
  }
  let cut = list[list.length - 1] ?? "";
  while (cut.length > 0 && htmlLength(cut) > TITLE_MAX) {
    const space = cut.lastIndexOf(" ");
    cut = space > 10 ? cut.slice(0, space) : cut.slice(0, -1);
  }
  return { text: tidyCut(cut), absolute: true };
}

/**
 * A title cut at a word boundary can still end on a separator or a connective
 * ("… — Heroes of Might and", "… (WoG /"). Drop those, and close nothing: an
 * unbalanced "(" is removed along with what follows it.
 */
export function tidyCut(text: string): string {
  let out = text.trim();
  const open = out.lastIndexOf("(");
  if (open > -1 && out.indexOf(")", open) === -1) out = out.slice(0, open);
  for (let i = 0; i < 6; i++) {
    const next = out
      .replace(/[\s\-–—:;,/&|+(]+$/u, "")
      .replace(/\s+(?:of|and|the|a|an|in|for|to|with|vs)$/iu, "")
      .trim();
    if (next === out) break;
    out = next;
  }
  return out || text.trim();
}

/**
 * Assemble a description from strongest fact to weakest, stopping once it is
 * long enough to be useful.
 *
 * clampDescription only ever enforced a ceiling, so a page whose lead sentence
 * was a short tagline shipped a ~100-character description — long enough to be
 * valid, short enough that search engines rewrite it from page copy instead.
 * Callers pass the specifics they have and the tail sentences fill the gap;
 * anything already past `min` stops early rather than padding for its own sake.
 */
export function buildDescription(
  parts: (string | false | null | undefined)[],
  min = 120,
  max = 156
): string {
  const usable = parts.map((p) => (p ? String(p).trim() : "")).filter(Boolean);
  let out = "";
  for (const part of usable) {
    const next = out ? `${out} ${part}` : part;
    // Once past `min`, refuse a part that would overflow — appending it only to
    // clamp it back would leave the description ending mid-clause ("no account,…").
    if (next.length > max && out.length >= min) break;
    out = next;
    if (out.length >= min) break;
  }
  return clampDescription(out, max);
}

export function sizeLabel(sizeMB: number): string {
  if (!sizeMB) return "small";
  return sizeMB >= 1000 ? `${(sizeMB / 1000).toFixed(1)} GB` : `${sizeMB} MB`;
}

/**
 * Builds page metadata with a canonical URL and exact-page OpenGraph preview.
 *
 * The canonical is the single most important field here: it collapses all nine
 * `?tab=` variants of a game page into one indexable URL, and it stops the
 * preview domain from being treated as authoritative.
 */
export function pageMetadata(opts: {
  title: string | string[];
  description: string;
  path: string;
  images?: string[];
  imageAlt?: string;
  type?: "website" | "article";
  publishedTime?: string;
  noIndex?: boolean;
  badge?: string;
  tags?: string[];
}): Metadata {
  const description = clampDescription(opts.description);
  const fitted = fitTitle(opts.title);
  const canonicalPath = opts.path.startsWith("/") ? opts.path : `/${opts.path}`;

  // When a page supplies its own image (or dedicated opengraph-image), use it.
  // Otherwise, automatically generate an exact preview card matching this page's title & path!
  const rawImages = opts.images?.length
    ? opts.images
    : [
        buildOgImageUrl({
          title: fitted.text,
          description,
          path: canonicalPath,
          badge: opts.badge,
          tags: opts.tags,
        }),
      ];

  const absoluteImages = rawImages.map((img) =>
    img.startsWith("http://") || img.startsWith("https://")
      ? img
      : `${SITE_URL}${img.startsWith("/") ? img : `/${img}`}`
  );

  const images = absoluteImages.map(url => ({
    url,
    alt: opts.imageAlt?.trim() || fitted.text,
  }));

  return {
    title: fitted.absolute ? { absolute: fitted.text } : fitted.text,
    description,
    alternates: { canonical: canonicalPath },
    /*
     * Pages outside the current search release are held the same way as pages a
     * route marks noIndex (see searchRelease.ts).
     *
     * follow stays true on purpose. This is for pages that should not have their
     * own search result, not for pages we want crawlers to avoid — they
     * still link to games we very much want crawled, and nofollow would strip
     * those internal paths for no benefit.
     */
    ...(opts.noIndex || !isOpenToSearch(canonicalPath) ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      type: opts.type ?? "website",
      url: canonicalPath,
      siteName: SITE_NAME,
      title: fitted.text,
      description,
      images,
      ...(opts.publishedTime ? { publishedTime: opts.publishedTime } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: fitted.text,
      description,
      images,
    },
  };
}

/** Metadata for routes that must never be indexed (auth, admin, personal). */
export function privateMetadata(title: string): Metadata {
  return {
    title,
    robots: { index: false, follow: false },
  };
}

/**
 * Game page description, assembled from catalog facts and pricing awareness.
 *
 * Front-loads verifiable specifics — pricing tier, license, platforms, and size —
 * ensuring paid titles never falsely claim to be free.
 */
export function gameDescription(game: Game): string {
  const genre = game.genres.slice(0, 2).join("/");
  const priceType = game.access?.priceType;
  const platforms = game.platforms.length ? game.platforms.join(", ") : "PC";
  const size = sizeLabel(game.sizeMB);

  let lead: string;
  let accessNote: string;

  if (priceType === "PAID") {
    lead = `${game.title} is a ${genre} game for ${platforms}.`;
    accessNote = game.sizeMB ? `Download size: ${size}. ${game.license}.` : `${game.license}.`;
  } else if (priceType === "PAID_BASE_GAME_REQUIRED") {
    lead = `${game.title} is an open engine & client for ${platforms}.`;
    accessNote = `Requires original base game assets. ${size}, ${game.license}.`;
  } else {
    const freeClaim = game.qualityBar?.genuinelyFree
      ? "Free forever, no pay-to-win"
      : "Free to play";
    lead = `${game.title} is a free ${genre} game for ${platforms}.`;
    accessNote = `${size}, ${game.license}. ${freeClaim}.`;
  }

  return buildDescription([
    lead,
    game.tagline,
    accessNote,
    game.longDescription || game.description,
  ]);
}

/**
 * Game page title.
 *
 * The root layout appends " · PlayBound" (12 characters), so target roughly
 * 40–50 characters here. Removes "Free" prefix for commercial titles.
 */
export function gameTitle(game: Game): string {
  const label = game.genres[0] ?? "Game";
  const priceType = game.access?.priceType;

  if (priceType === "PAID") {
    return `${game.title} — ${label}`;
  }

  if (priceType === "PAID_BASE_GAME_REQUIRED") {
    return `${game.title} — ${label} Engine`;
  }

  return `${game.title} — Free ${label}`;
}

/**
 * Edition page title.
 *
 * The root layout appends " · PlayBound". Avoids redundant game name repetition
 * if the edition name already mentions it.
 */
/**
 * Edition title candidates, most to least descriptive, for pageMetadata's
 * fitter. Long edition and game names used to be hard-cut mid-phrase; offering
 * shorter whole alternatives lets the fitter pick one that ends cleanly.
 */
export function editionTitleOptions(edition: Edition, game: Game): string[] {
  // Keep the parent identity in every fallback: labels such as "Browser
  // Edition" and "Steam" occur on many different games.
  const name = edition.name.replace(/\s*\(Default\)\s*$/i, "").trim();
  const qualified = name.toLowerCase().includes(game.title.toLowerCase())
    ? name
    : `${game.title} — ${name}`;
  return [...new Set([editionTitle(edition, game), qualified])];
}

export function editionTitle(edition: Edition, game: Game): string {
  const typeLabel = EDITION_TYPE_LABELS[edition.type] || "Edition";
  const lowerEd = edition.name.toLowerCase();
  const lowerGame = game.title.toLowerCase();

  const acronym = game.title
    .split(/[\s:-]+/)
    .map((w) => w[0]?.toLowerCase())
    .join("");

  const hasOverlap =
    lowerEd.includes(lowerGame) ||
    lowerGame.includes(lowerEd) ||
    (acronym.length >= 3 && lowerEd.includes(acronym)) ||
    Boolean(game.aliases?.some((a) => a.length >= 2 && lowerEd.includes(a.toLowerCase())));

  if (hasOverlap) {
    return `${edition.name} — ${typeLabel}`;
  }

  return `${edition.name} — ${game.title} ${typeLabel}`;
}

/**
 * Edition page meta description.
 *
 * Assembled from edition details, parent game identity, and prerequisite requirements.
 */
export function editionDescription(edition: Edition, game: Game): string {
  const typeLabel = (EDITION_TYPE_LABELS[edition.type] || "edition").toLowerCase();
  const lead = edition.shortDescription
    ? edition.shortDescription
    : `${edition.name} is a ${typeLabel} edition of ${game.title}.`;

  const requiresBase =
    game.access?.priceType === "PAID" ||
    game.access?.priceType === "PAID_BASE_GAME_REQUIRED" ||
    edition.requirements?.notes?.toLowerCase().includes("require") ||
    edition.requirements?.notes?.toLowerCase().includes("client");

  const requirementClause = requiresBase
    ? `Requires ${game.title} installation or game files.`
    : undefined;

  const featuresClause = edition.features?.length
    ? `Features ${edition.features.slice(0, 3).join(", ")}.`
    : undefined;

  const actionClause =
    edition.installMethod === "playbound_installer"
      ? "Install in one click with the PlayBound launcher."
      : undefined;

  return buildDescription([
    lead,
    requirementClause,
    featuresClause,
    edition.description,
    actionClause,
  ]);
}

