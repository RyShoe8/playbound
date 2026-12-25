/**
 * Canonical site identity. Single source of truth for the public origin.
 *
 * Deliberately does NOT derive from NEXTAUTH_URL or VERCEL_URL: those resolve
 * to preview/staging hosts (e.g. playbound-five.vercel.app) and leak into
 * canonical + Open Graph URLs, telling crawlers the wrong host is authoritative.
 */

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://playbound.club"
).replace(/\/$/, "");

export const SITE_NAME = "PlayBound";

/** The public host, whatever origin happened to build this. */
const CANONICAL_HOST = "playbound.club";

/**
 * The bare host to print on artwork that is seen outside the site.
 *
 * SITE_URL is localhost in development and can be a preview host on Vercel, so
 * printing it directly means a share card that says "localhost:3000" or
 * "playbound-five.vercel.app" to everyone a link is sent to. Nobody looks at
 * their own share card while working on the site — that is precisely how this
 * one went on advertising "The Home of Free Gaming" long after it stopped
 * being true — so a wrong host here would not be noticed either.
 *
 * Anything that is not a real public origin therefore falls back rather than
 * being shown.
 */
function publicHostFrom(siteUrl: string): string {
  let host: string;
  try {
    host = new URL(siteUrl).host;
  } catch {
    return CANONICAL_HOST;
  }
  if (!host) return CANONICAL_HOST;
  // A port means a dev server; .vercel.app and .local mean a preview or a LAN
  // box. None of them are somewhere a reader could go.
  if (host.includes(":")) return CANONICAL_HOST;
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(host)) return CANONICAL_HOST;
  if (/\.(vercel\.app|local|localhost|test|internal)$/i.test(host)) return CANONICAL_HOST;
  return host;
}

export const SITE_TAGLINE = "Discover. Play. Connect.";

export const SITE_DESCRIPTION =
  "Great free and affordable PC games with lasting value: memorable solo adventures, strong multiplayer, and mods that give you more to play.";

/**
 * One line for the share card.
 *
 * SITE_DESCRIPTION is three clauses long and unreadable at the size a social
 * preview renders, so the card needs its own shorter line — but it must not be
 * a *separate* claim. The share image previously carried its own hardcoded
 * copy and went on saying "The Home of Free Gaming" long after the catalog
 * stopped being free-only, because nothing tied it to the description here.
 */
export const SITE_SOCIAL_SUBTITLE =
  "Great value games, standout mods, and multiplayer worth coming back to.";

/** Host for share artwork. Never a dev or preview origin — see publicHostFrom. */
export const SITE_PUBLIC_HOST = publicHostFrom(SITE_URL);

/** Public Discord invite (sidebar + Organization.sameAs). It opens #welcome and dies if that room is deleted. */
export const SITE_DISCORD_INVITE = "https://discord.gg/yc7WdxATar";

/**
 * True only for a real production deployment.
 *
 * On Vercel, VERCEL_ENV distinguishes production from preview — preview builds
 * must not be indexed. Off Vercel (self-hosting, Docker) VERCEL_ENV is absent,
 * so fall back to NODE_ENV rather than silently blocking all crawlers.
 */
export const IS_PRODUCTION = process.env.VERCEL_ENV
  ? process.env.VERCEL_ENV === "production"
  : process.env.NODE_ENV === "production";

export function absoluteUrl(path = "/"): string {
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Social / entity profiles. Used for Organization.sameAs. */
export const SITE_SAME_AS: string[] = [SITE_DISCORD_INVITE];

/**
 * The published quality standard. Referenced by /standards, game pages,
 * llms.txt and JSON-LD. Changing wording here changes it everywhere.
 */
export const QUALITY_BAR = [
  {
    key: "genuinelyFree" as const,
    title: "Worth the cost",
    description:
      "Would we buy it again? A $10 game with a dozen great mods can keep us busy for years. A free download that stops right when things get good is a tough sell. Optional extras are fine. Paying for an advantage isn’t.",
  },
  {
    key: "finished" as const,
    title: "Ready to play",
    description:
      "If the developers stopped working on it tomorrow, would we still play it tonight? We want a good game today, even if there’s more on the way.",
  },
  {
    key: "activelyMaintained" as const,
    title: "Tested by PlayBound",
    description:
      "We install it and play it. If we’re telling you to bring three friends, we want to know how to get all four of you into the same game.",
  },
  {
    key: "highQuality" as const,
    title: "That One Thing",
    description:
      "Every game here has something we can’t wait to tell a friend about. A ridiculous weapon. A soundtrack we listen to at work. A co-op mode that nearly ended a friendship. You know the one.",
  },
];

export type QualityCriterionKey = (typeof QUALITY_BAR)[number]["key"];
