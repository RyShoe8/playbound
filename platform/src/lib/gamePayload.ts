import { optionalLaunchFixes } from "@/lib/launchFixes";
import { z } from "zod";
import type { Genre, QualityBar } from "@/lib/data/types";
import {
  LAUNCHER_INSTALL_KINDS,
  defaultLauncherInstallForWebsite,
  isPcInstallCandidate,
  type LauncherInstall,
  isGithubInstallKind,
} from "@/lib/launcherInstall";
import { CATALOG_STATUSES } from "@/lib/catalogStatus";
import { hardwareRequirementsBlockSchema } from "@/lib/hardware/schema";

/**
 * The closed set of genres a game may carry.
 *
 * Must stay in sync with the Genre union in src/lib/data/types.ts — the two
 * are separate so the type layer does not have to depend on zod. A value in
 * one but not the other will typecheck in some places and fail validation in
 * others.
 *
 * The second row was added for live-service titles, which the original list
 * (built around the open-source catalog) could not describe: an MMO, a
 * survival game or a battle-royale shooter had no honest option and would have
 * been forced into RPG or Simulation.
 */
export const GENRES = [
  "Strategy",
  "RTS",
  "FPS",
  "Racing",
  "Puzzle",
  "RPG",
  "Roguelike",
  "Simulation",
  "Platformer",
  "Sandbox",
  "Tower Defense",
  "Space",
  "Arcade",
  "MMO",
  "Survival",
  "Shooter",
  "Action",
  "Adventure",
  "Sports",
  "Fighting",
  "Social Deduction",
  "Deck Builder",
  "Idle",
  "Horror",
  "Stealth",
  "Immersive Sim",
  "MOBA",
  /*
   * Party Game covers the browser and living-room titles that Social Deduction
   * and Arcade both described badly — GameBuddies and PixReveal are the cases
   * that prompted it.
   */
  "Party Game",
  "Pinball",
  "Fantasy",
] as const;

export const LAUNCH_METHODS = ["browser", "install", "server"] as const;

/**
 * Drop array entries that are not in a closed set, instead of rejecting the
 * whole payload.
 *
 * A stored value outside the set is unfixable through the admin: the form only
 * renders checkboxes for values it knows, so an unrecognised one cannot be
 * seen or unticked, yet it is still submitted and still fails validation. The
 * record becomes permanently unsaveable — the error names the valid options
 * while the field appears to already hold one of them.
 *
 * Filtering makes bad data self-healing: the next save quietly discards it.
 * Genuinely empty selections are still caught by the schema's own min() rule.
 */
function dropUnknown(allowed: readonly string[]) {
  const set = new Set(allowed);
  return (value: unknown) =>
    Array.isArray(value) ? value.filter((v) => typeof v === "string" && set.has(v)) : value;
}

export const PLATFORMS = ["Windows", "macOS", "Linux", "Android", "iOS", "Web"] as const;

/** Platforms gear may claim (games OS list + common consoles / handhelds). */
export const GEAR_PLATFORMS = [
  ...PLATFORMS,
  "Xbox",
  "PlayStation",
  "Nintendo",
  "Steam Deck",
] as const;

export const FEATURES = [
  "Multiplayer",
  "Singleplayer",
  "Co-op",
  /*
   * Couch Co-Op is the umbrella for playing together on one machine. It sits
   * above Split-Screen Co-op and Hotseat, which are two specific ways of doing
   * it — a game sharing one screen without splitting it had no honest option.
   */
  "Couch Co-Op",
  "Split-Screen Co-op",
  "Hotseat",
  "LAN Support",
  "Dedicated Servers",
  "Cross-play",
  "Controller Support",
  "Flightstick Support",
  /*
   * Distinct from "Controller Support" on purpose: that tag means the game
   * natively reads a controller. This one means PlayBound translates
   * controller input into the game's own keyboard/mouse controls — see
   * src/lib/controlProfiles/. Named to read clearly as controller support at
   * a glance (it does contain "controller", so it also satisfies the
   * generic supportsController() pattern match — deliberately, since a
   * player asking "can I use a controller?" should get yes either way; the
   * native-vs-PlayBound-enhanced distinction still lives on the per-game
   * /controls page's status badge, which is the place that actually needs it).
   */
  "PlayBound Controller Support",
  "Family Friendly",
  "Mod Support",
  "Map Editor",
  "Level Editor",
  "Custom Maps",
  "Community Content",
  "Replays",
  "Ranked Ladder",
  "Spectator Mode",
  "Story Campaign",
  "Team Play",
] as const;

export const LAUNCHER_KINDS = LAUNCHER_INSTALL_KINDS;

const optionalTrimmed = z
  .union([z.string().trim().max(500), z.literal(""), z.null()])
  .optional()
  .transform((v) => (!v ? null : v));

/*
 * Mongo returns an unset path as null, so a recipe read back from the admin
 * API is not a recipe the admin API will accept: PATCH the document you were
 * just given and `needsDotNetMajor: null` comes back as "expected number,
 * received null". Every string field already tolerates null through
 * optionalTrimmed above; these are the flags and the one number that did not,
 * so anything doing a read-modify-write had to strip nulls first to get a save
 * through.
 *
 * They normalise to exactly what toPayloadLauncherInstall emits — absent
 * rather than null — so the round trip is a fixed point.
 */
const optionalFlag = z
  .union([z.boolean(), z.null()])
  .optional()
  // Annotated: `v || undefined` otherwise infers `true | undefined`, and the
  // admin form has to be able to pass `false` back when a box is unticked.
  .transform((v): boolean | undefined => v || undefined);

const optionalPositiveInt = z
  .union([z.number().int().positive(), z.null()])
  .optional()
  .transform((v): number | undefined => v || undefined);

/** Files installed beside the main download. Shared with edition recipes. */
export const installAddonsSchema = z
  .array(
    z.object({
      id: z.string().trim().min(1).max(120),
      name: z.string().trim().min(1).max(200),
      description: z.string().trim().max(500).optional(),
      url: z.string().trim().max(500).regex(/^https?:\/\/\S+$/, "Add-ons need a full URL"),
      fileName: z.string().trim().min(1).max(200),
      required: z.boolean().optional(),
      platforms: z.array(z.enum(["win32", "darwin", "linux"])).min(1).optional(),
      architectures: z.array(z.enum(["x64", "arm64", "ia32"])).min(1).optional(),
      sha256: z.string().regex(/^[a-f0-9]{64}$/i, "Must be a SHA-256").optional(),
      extract: z.boolean().optional(),
      dest: z.string().trim().max(200).optional(),
      reuse: z.boolean().optional(),
    })
  )
  .max(100);

/** A FreeSpace Open mod list alone can pass 40 words, so this is generous. */
export const launchArgsSchema = z.array(z.string().trim().max(1000)).max(60);

export const launcherInstallSchema = z
  .object({
    enabled: z.boolean().default(true),
    kind: z.enum(LAUNCHER_INSTALL_KINDS),
    repo: optionalTrimmed,
    assetPattern: optionalTrimmed,
    /*
     * Per-platform builds. The launcher has read all of these for a long time —
     * resolveDownload picks urlMac/urlMacX64/urlLinux over url, and
     * assetPatternsForEntry picks the mac and linux release assets — but none
     * of them were in this schema, and zod strips what it does not declare. So
     * a per-platform URL could be written in the seed and never through the
     * admin panel, which is where games are actually curated: every game added
     * there was Windows-only by construction.
     */
    assetPatternMac: optionalTrimmed,
    assetPatternLinux: optionalTrimmed,
    exeHint: optionalTrimmed,
    url: optionalTrimmed,
    urlMac: optionalTrimmed,
    urlMacX64: optionalTrimmed,
    urlWinArm64: optionalTrimmed,
    urlLinuxArm64: optionalTrimmed,
    urlLinux: optionalTrimmed,
    fileName: optionalTrimmed,
    fileNameMac: optionalTrimmed,
    fileNameLinux: optionalTrimmed,
    archiveInstallerName: optionalTrimmed,
    uploadId: optionalTrimmed,
    versionLabel: optionalTrimmed,
    steamAppId: optionalTrimmed,
    steamPrerequisites: z
      .array(
        z.object({
          appId: z.string().trim().regex(/^\d+$/, "Steam app ID must be numeric").max(20),
          name: z.string().trim().min(1).max(120),
        })
      )
      .max(10)
      .default([]),
    knownExePaths: z.array(z.string().trim().min(1).max(400)).max(20).default([]),
    registryTitles: z.array(z.string().trim().min(1).max(120)).max(10).default([]),
    installRoot: optionalTrimmed,
    connectArgs: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
    launchArgs: launchArgsSchema.nullish().transform((v) => (v?.length ? v : undefined)),
    addons: installAddonsSchema.nullish().transform((v) => (v?.length ? v : undefined)),
    note: optionalTrimmed,
    detectedVersion: optionalTrimmed,
    versionCheckStatus: optionalTrimmed,
    versionCheckNote: optionalTrimmed,
    // null and absent both mean "not pinned off", matching toPayloadLauncherInstall.
    autoUpdatePinned: z
      .union([z.boolean(), z.null()])
      .optional()
      .transform((v): boolean => v !== false),
    overlayUrl: optionalTrimmed,
    overlayFileName: optionalTrimmed,
    overlayDest: optionalTrimmed,
    unwrapSingleRoot: optionalFlag,
    needsDosBox: optionalFlag,
    /** Launch elevated. Curated per game — see launcherInstall.ts. */
    needsAdmin: optionalFlag,
    needsDirectDrawWrapper: optionalFlag,
    needsDotNetMajor: optionalPositiveInt,
    /** Per-game launch fixes, applied by the launcher. See launchFixes.ts. */
    fixes: optionalLaunchFixes,
  })
  .superRefine((val, ctx) => {
    if (!val.enabled) return;
    if (isGithubInstallKind(val.kind)) {
      if (!val.repo) {
        ctx.addIssue({ code: "custom", message: "GitHub install kinds need owner/repo", path: ["repo"] });
      }
      if (!val.assetPattern) {
        ctx.addIssue({
          code: "custom",
          message: "GitHub install kinds need an assetPattern",
          path: ["assetPattern"],
        });
      }
    }
    if (
      (val.kind === "direct-zip" ||
        val.kind === "direct-7z" ||
        val.kind === "direct-installer" ||
        val.kind === "direct-exe" ||
        val.kind === "external") &&
      !val.url
    ) {
      ctx.addIssue({ code: "custom", message: "This install kind needs a URL", path: ["url"] });
    }
    if (val.kind === "steamcmd" && !/^\d+$/.test(val.steamAppId || "")) {
      ctx.addIssue({
        code: "custom",
        message: "Anonymous SteamCMD installs need a numeric app ID",
        path: ["steamAppId"],
      });
    }
  });

export const TAGS = [
  "2D",
  "Pixel Art",
  "Classic",
  "Competitive",
  "LAN",
  "Mods",
  "Open World",
  "Sandbox",
  "Sci-Fi",
  "Fantasy",
  "Evil",
  "Space Trading",
  "Turn-Based",
  "Arena Shooter",
  "Kart Racing",
  "Browser",
  "Indie",
  /*
   * Added from catalog usage, not invented: each of these was already applied
   * to three or more games and was therefore filterable on /discover while
   * being invisible on /search, which read this list. Promoting them here is
   * what puts the two pages on one vocabulary.
   *
   * "Controller Support" also cleared that bar and is deliberately absent — it
   * is already in FEATURES, and listing it in both would render the same chip
   * twice in adjacent sections of the same filter panel.
   */
  "Retro",
  "Base Building",
  "Esports",
  "Open Source",
  "Cross-Platform",
  "Fangame",
  "Free To Play",
  "Historical",
  "Neo Geo",
  "Party",
  "PvP",
  "Soccer",
  "Tactical",
] as const;

/** Play modes belong in FEATURES. Strip them if they linger on tags. */
const PLAY_MODE_TAG_NAMES = new Set(["Multiplayer", "Singleplayer"]);

/** Tags retired from filters and admin pickers — stripped on read and save. */
const RETIRED_TAGS = new Set([
  "Deck Building",
  "C++",
  "Free to Play",
  "Doom Engine",
  "Pirate",
  "Freeware",
]);

function dropPlayModeTags(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.filter((v) => typeof v !== "string" || !PLAY_MODE_TAG_NAMES.has(v));
}

function dropRetiredTags(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.filter((v) => typeof v !== "string" || !RETIRED_TAGS.has(v));
}

export function normalizeTags(value: unknown): unknown {
  return dropRetiredTags(dropPlayModeTags(value));
}

const ART_BY_GENRE: Record<string, { from: string; to: string; icon: string }> = {
  Strategy: { from: "#312e81", to: "#a78bfa", icon: "Swords" },
  RTS: { from: "#7f1d1d", to: "#f59e0b", icon: "Radar" },
  FPS: { from: "#0c4a6e", to: "#22d3ee", icon: "Crosshair" },
  Racing: { from: "#14532d", to: "#84cc16", icon: "Flag" },
  Puzzle: { from: "#4c1d95", to: "#c084fc", icon: "Sparkles" },
  RPG: { from: "#1e3a5f", to: "#38bdf8", icon: "Sparkles" },
  Roguelike: { from: "#3b0764", to: "#e879f9", icon: "Skull" },
  Simulation: { from: "#1e293b", to: "#94a3b8", icon: "Cog" },
  Platformer: { from: "#0e7490", to: "#67e8f9", icon: "Zap" },
  Sandbox: { from: "#365314", to: "#a3e635", icon: "Blocks" },
  "Tower Defense": { from: "#7c2d12", to: "#fb923c", icon: "Landmark" },
  Space: { from: "#0f172a", to: "#6366f1", icon: "Rocket" },
  Arcade: { from: "#831843", to: "#f472b6", icon: "Target" },
  Pinball: { from: "#3f0d4a", to: "#f59e0b", icon: "Zap" },
  Pirate: { from: "#0c4a6e", to: "#f59e0b", icon: "Flag" },
  Stealth: { from: "#020617", to: "#475569", icon: "Eye" },
  "Immersive Sim": { from: "#172554", to: "#0f766e", icon: "Blocks" },
  Fantasy: { from: "#3b0764", to: "#c084fc", icon: "Sparkles" },
};

export function defaultArtFor(genres: string[] = [], slug = ""): { from: string; to: string; icon: string } {
  const primary = genres[0];
  if (primary && ART_BY_GENRE[primary]) return ART_BY_GENRE[primary];
  const palettes = Object.values(ART_BY_GENRE);
  let hash = 0;
  for (let i = 0; i < slug.length; i++) hash = (hash + slug.charCodeAt(i) * (i + 1)) % palettes.length;
  return palettes[hash] ?? { from: "#1e293b", to: "#0ea5e9", icon: "Gamepad2" };
}

/** Shared shapes for the deeper editorial fields. */
export const installStepSchema = z.object({
  platform: z.enum(["all", "windows", "macos", "linux", "android", "ios"]).default("all"),
  text: z.string().trim().min(1).max(2000),
  // Wrapped in z.optional so the key itself is optional in the inferred type,
  // matching InstallStep. A bare .transform() would make it required-but-
  // possibly-undefined, which is a different (and incompatible) shape.
  command: z.optional(
    z
      .union([z.string().trim().max(500), z.literal(""), z.null()])
      .transform((v) => (!v ? undefined : v))
  ),
});

export const faqEntrySchema = z.object({
  q: z.string().trim().min(1).max(300),
  a: z.string().trim().min(1).max(3000),
});

const qualityBarFieldsSchema = z.object({
  genuinelyFree: z.boolean().default(false),
  finished: z.boolean().default(false),
  activelyMaintained: z.boolean().default(false),
  standsAlone: z.boolean().default(false),
  highQuality: z.boolean().default(false),
  /** Accepted on input only — mapped to highQuality, never written back. */
  wontDisappear: z.boolean().optional(),
  verdict: z.string().trim().max(1000).default(""),
  lastVerified: z.string().trim().max(40).default(""),
});

const qualityBarSchema = qualityBarFieldsSchema.transform((bar) => ({
  genuinelyFree: bar.genuinelyFree,
  finished: bar.finished,
  activelyMaintained: bar.activelyMaintained,
  standsAlone: bar.standsAlone,
  highQuality: Boolean(bar.highQuality || bar.wontDisappear),
  verdict: bar.verdict,
  lastVerified: bar.lastVerified,
}));

/** Map legacy Mongo/seed bars onto the public QualityBar shape. */
export function normalizeQualityBar(
  bar: {
    genuinelyFree?: boolean;
    finished?: boolean;
    activelyMaintained?: boolean;
    standsAlone?: boolean;
    highQuality?: boolean;
    wontDisappear?: boolean;
    verdict?: string;
    lastVerified?: string;
  } | null | undefined
): QualityBar | null {
  if (!bar) return null;
  return {
    genuinelyFree: Boolean(bar.genuinelyFree),
    finished: Boolean(bar.finished),
    activelyMaintained: Boolean(bar.activelyMaintained),
    standsAlone: Boolean(bar.standsAlone),
    highQuality: Boolean(bar.highQuality ?? bar.wontDisappear),
    verdict: typeof bar.verdict === "string" ? bar.verdict : "",
    lastVerified: typeof bar.lastVerified === "string" ? bar.lastVerified : "",
  };
}

const optionalCents = z
  .union([z.number().int().min(0).max(1_000_000), z.null()])
  .optional()
  .transform((v) => (typeof v === "number" ? v : null));

const retailOfferSchema = z.object({
  retailer: z.string().trim().max(80),
  url: z.string().trim().max(2000),
  priceCents: z.number().int().min(0).max(1_000_000),
  listPriceCents: z.union([z.number().int().min(0).max(1_000_000), z.null()]).optional(),
  affiliate: z.boolean().optional().default(true),
  lastCheckedAt: z
    .union([z.string().trim().max(40), z.literal(""), z.null()])
    .optional()
    .transform((v) => {
      if (!v) return null;
      const d = new Date(v);
      return Number.isNaN(d.getTime()) ? null : d.toISOString();
    }),
    isActive: z.boolean().optional().default(true),
  matchSource: z.enum(["auto", "manual"]).optional().default("manual"),
});

function isHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export const gameAccessSchema = z
  .object({
    priceType: z.enum(["FREE", "PAID", "PAID_BASE_GAME_REQUIRED"]),
    regularPriceCents: optionalCents,
    currentPriceCents: optionalCents,
    qualifyingPriceCents: optionalCents,
    currency: z.literal("USD").optional(),
    purchaseRequired: z.boolean().optional(),
    requiresBaseGameAssets: z.boolean().optional(),
    requiresOwnedBaseGame: z.boolean().optional(),
    requiresGameSlugs: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
    requiredExternalGameName: z.string().trim().max(160).optional().nullable(),
    offers: z.array(retailOfferSchema).max(20).optional().default([]),
  })
  .transform((a) => {
    const purchaseRequired =
      a.priceType !== "FREE" ||
      Boolean(a.requiresBaseGameAssets) ||
      Boolean(a.requiresOwnedBaseGame);
    const offers =
      a.priceType === "PAID"
        ? (a.offers ?? []).filter((o) => o.retailer && o.priceCents > 0 && isHttpUrl(o.url))
        : [];
    const offerPrice = offers
      .filter((o) => o.isActive && o.priceCents > 0)
      .reduce<number | null>((best, o) => (best == null || o.priceCents < best ? o.priceCents : best), null);
    return {
      priceType: a.priceType,
      regularPriceCents: a.regularPriceCents ?? null,
      currentPriceCents: offerPrice ?? a.currentPriceCents ?? null,
      qualifyingPriceCents: a.qualifyingPriceCents ?? null,
      currency: "USD" as const,
      purchaseRequired,
      requiresBaseGameAssets: Boolean(a.requiresBaseGameAssets),
      requiresOwnedBaseGame: Boolean(a.requiresOwnedBaseGame),
      requiresGameSlugs: a.requiresGameSlugs ?? [],
      requiredExternalGameName: a.requiredExternalGameName || null,
      offers,
    };
  });

const optionalProse = (max: number) =>
  z
    .union([z.string().trim().max(max), z.literal(""), z.null()])
    .optional()
    .transform((v) => (!v ? undefined : v));

export const SOUNDTRACK_LINK_KINDS = ["free", "paid", "stream", "video"] as const;

export const soundtrackLinkSchema = z.object({
  kind: z.enum(SOUNDTRACK_LINK_KINDS),
  label: z.string().trim().min(1).max(80),
  url: z.string().trim().max(500).refine(isHttpUrl, "Soundtrack links must be http(s) URLs"),
  price: z
    .union([z.string().trim().max(40), z.literal(""), z.null()])
    .optional()
    .transform((v) => (!v ? null : v)),
});

export const soundtrackComposerLinkSchema = z.object({
  composer: z.string().trim().min(1).max(120),
  url: z.string().trim().max(500).refine(isHttpUrl, "Credit links must be http(s) URLs"),
});

/** Blank soundtrack blocks collapse to null so the page never shows an empty section. */
export const soundtrackSchema = z
  .object({
    summary: z
      .union([z.string().trim().max(1500), z.literal(""), z.null()])
      .optional()
      .transform((v) => (!v ? null : v)),
    includedWithGame: z.boolean().nullable().optional().transform((v) => v ?? null),
    includedNote: z
      .union([z.string().trim().max(500), z.literal(""), z.null()])
      .optional()
      .transform((v) => (!v ? null : v)),
    // Rows the editor added but never filled in are dropped, not rejected.
    links: z.preprocess(
      (v) => Array.isArray(v)
        ? v.filter((l) => l && typeof l === "object" &&
          (String((l as { url?: unknown }).url ?? "").trim() || String((l as { label?: unknown }).label ?? "").trim()))
        : v,
      z.array(soundtrackLinkSchema).max(24).default([])
    ),
    composers: z.preprocess(
      (v) => Array.isArray(v) ? v.filter((c) => typeof c === "string" && c.trim()) : v,
      z.array(z.string().trim().min(1).max(120)).max(32).default([])
    ),
    composerLinks: z.preprocess(
      (v) => Array.isArray(v)
        ? v.filter((l) => l && typeof l === "object" && String((l as { url?: unknown }).url ?? "").trim())
        : v,
      z.array(soundtrackComposerLinkSchema).max(32).optional()
    ),
  })
  .nullable()
  .optional()
  .transform((v) => {
    if (!v) return null;
    // A link is only reachable through its credit, so it goes when the name does.
    const { composerLinks: rawLinks, ...rest } = v;
    const composerLinks = (rawLinks ?? []).filter((l) => v.composers.includes(l.composer));
    const empty = v.composers.length === 0 && !v.summary && v.includedWithGame === null &&
      !v.includedNote && v.links.length === 0;
    return empty ? null : { ...rest, ...(composerLinks.length ? { composerLinks } : {}) };
  });

export const gamePayloadSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be lowercase kebab-case"),
  title: z.string().trim().min(1).max(120),
  tagline: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(8000),
  developerSlug: z.string().trim().min(1).max(80),
  developerName: z.string().trim().max(120).optional().nullable(),
  genres: z.preprocess(dropUnknown(GENRES), z.array(z.enum(GENRES)).default([])),
  tags: z.preprocess(normalizeTags, z.array(z.string().trim().min(1).max(40)).max(30).default([])),
  aliases: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  license: z.string().trim().min(1).max(120),
  engine: z.string().trim().max(120).optional(),
  releaseYear: z.number().int().min(1970).max(2100),
  sizeMB: z.number().min(0).max(1_000_000),
  platforms: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  features: z.array(z.string().trim().min(1).max(60)).max(40).default([]),
  maxPlayers: z.number().int().positive().max(100_000).nullable().default(null),
  launchMethods: z.preprocess(
    dropUnknown(LAUNCH_METHODS),
    z.array(z.enum(LAUNCH_METHODS)).min(1, "Pick at least one launch method")
  ),
  browserPlayable: z.boolean().default(false),
  steamDeck: z.boolean().default(false),
  website: z.string().trim().url().max(500),
  steamAppId: z
    .union([z.string().trim().regex(/^\d+$/, "Steam app id must be numeric"), z.literal(""), z.null()])
    .optional()
    .transform((v) => (!v ? null : v)),
  androidStoreUrl: z
    .union([z.string().trim().url().max(500), z.literal(""), z.null()])
    .optional()
    .transform((v) => (!v ? null : v)),
  iosStoreUrl: z
    .union([z.string().trim().url().max(500), z.literal(""), z.null()])
    .optional()
    .transform((v) => (!v ? null : v)),
  githubRepo: z
    .union([
      z.string().trim().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/, "Use owner/repo"),
      z.literal(""),
      z.null(),
    ])
    .optional()
    .transform((v) => (!v ? null : v)),
  communityLinks: z
    .object({
      officialDiscord: z
        .object({
          inviteUrl: z
            .union([z.string().trim().url().max(500), z.literal(""), z.null()])
            .optional()
            .transform((v) => (!v ? null : v)),
          serverName: z
            .union([z.string().trim().max(120), z.literal(""), z.null()])
            .optional()
            .transform((v) => (!v ? null : v)),
          verified: z.boolean().default(false),
          verifiedSourceUrl: z
            .union([z.string().trim().url().max(500), z.literal(""), z.null()])
            .optional()
            .transform((v) => (!v ? null : v)),
          verifiedAt: z
            .union([z.string().trim().max(40), z.literal(""), z.null()])
            .optional()
            .transform((v) => (!v ? null : v)),
        })
        .optional()
        .nullable(),
      playboundDiscord: z
        .object({
          guildId: z
            .union([z.string().trim().max(40), z.literal(""), z.null()])
            .optional()
            .transform((v) => (!v ? null : v)),
          channelId: z
            .union([z.string().trim().max(40), z.literal(""), z.null()])
            .optional()
            .transform((v) => (!v ? null : v)),
          channelName: z
            .union([z.string().trim().max(80), z.literal(""), z.null()])
            .optional()
            .transform((v) => (!v ? null : v)),
          inviteCode: z
            .union([z.string().trim().max(40), z.literal(""), z.null()])
            .optional()
            .transform((v) => (!v ? null : v)),
          inviteUrl: z
            .union([z.string().trim().url().max(500), z.literal(""), z.null()])
            .optional()
            .transform((v) => (!v ? null : v)),
          provisionedAt: z
            .union([z.string().trim().max(40), z.literal(""), z.null()])
            .optional()
            .transform((v) => (!v ? null : v)),
        })
        .optional()
        .nullable(),
    })
    .optional()
    .nullable(),
  gameOfWeek: z.boolean().default(false),
  hiddenGem: z.boolean().default(false),
  multiPassExclusive: z.boolean().optional(),
  masterCopy: z.boolean().default(false),
  complete: z.boolean().default(false),
  access: gameAccessSchema.optional().nullable(),
  art: z
    .object({
      from: z.string().trim().min(1).max(40),
      to: z.string().trim().min(1).max(40),
      icon: z.string().trim().min(1).max(40),
    })
    .optional(),
  coverImage: z
    .union([z.string().trim().max(500), z.literal(""), z.null()])
    .optional()
    .transform((v) => (!v ? null : v)),
  screenshots: z.array(z.string().trim().min(1).max(500)).max(20).default([]),
  videos: z.array(z.string().trim().min(1).max(500)).max(10).default([]),
  systemRequirements: z.object({
    min: z.string().trim().min(1).max(500),
    recommended: z.string().trim().min(1).max(500),
  }),
  hardwareRequirements: hardwareRequirementsBlockSchema.optional().nullable(),
  launcherInstall: launcherInstallSchema.optional().nullable(),
  /** Zero-K / 0 A.D. lobby credentials for richer server listings (admin only). */
  serverLobbyAuth: z
    .object({
      username: z.string().trim().max(120).optional().nullable(),
      password: z.string().trim().max(200).optional().nullable(),
    })
    .optional()
    .nullable()
    .transform((v) => {
      if (!v) return null;
      const username = (v.username || "").trim();
      const password = (v.password || "").trim();
      if (!username && !password) return null;
      return { username: username || null, password: password || null };
    }),
  published: z.boolean().default(false),
  status: z.enum(CATALOG_STATUSES).optional(),
  submissionId: z.string().optional().nullable(),
  managedBy: z.enum(["admin", "developer"]).default("admin"),
  ownerUserId: z
    .union([z.string().trim().min(1), z.literal(""), z.null()])
    .optional()
    .transform((v) => (!v ? null : v)),

  // ── Editorial depth ──────────────────────────────────────────
  // installSteps and faq are auto-derived at import (see lib/enrich.ts).
  // The rest is human judgement and is gated by editorialReadiness() before
  // a game can be published.
  verdictHighlight: z.string().trim().optional(),
  qualityBar: qualityBarSchema.optional().nullable(),
  longDescription: optionalProse(20000),
  whyWePickedIt: optionalProse(4000),
  thatOneThing: optionalProse(1000),
  installSteps: z.array(installStepSchema).max(30).default([]),
  firstPlaySteps: z.array(installStepSchema).max(30).default([]),
  multiplayerGamingSteps: z.array(installStepSchema).max(30).default([]),
  faq: z.array(faqEntrySchema).max(30).default([]),
  bestFor: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
  notFor: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
  comparableTo: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
  soundtrack: soundtrackSchema,
});

export type GamePayload = z.infer<typeof gamePayloadSchema>;

export type GameAccessPayload = NonNullable<GamePayload["access"]>;

export function toPayloadAccess(
  access: {
    priceType?: string;
    regularPriceCents?: number | null;
    currentPriceCents?: number | null;
    qualifyingPriceCents?: number | null;
    currency?: string;
    purchaseRequired?: boolean;
    requiresBaseGameAssets?: boolean;
    requiresOwnedBaseGame?: boolean;
    requiresGameSlugs?: string[];
    requiredExternalGameName?: string | null;
    offers?: unknown;
  } | null | undefined
): GameAccessPayload | null {
  if (!access?.priceType) return null;
  return gameAccessSchema.parse(access);
}

export type GamePayloadLauncherInstall = NonNullable<GamePayload["launcherInstall"]>;

export type CommunityLinksPayload = NonNullable<GamePayload["communityLinks"]>;

export function toPayloadCommunityLinks(
  links?: import("@/lib/data/types").GameCommunityLinks | null
): CommunityLinksPayload | null {
  if (!links) return null;
  return {
    officialDiscord: links.officialDiscord
      ? {
          inviteUrl: links.officialDiscord.inviteUrl ?? null,
          serverName: links.officialDiscord.serverName ?? null,
          verified: Boolean(links.officialDiscord.verified),
          verifiedSourceUrl: links.officialDiscord.verifiedSourceUrl ?? null,
          verifiedAt: links.officialDiscord.verifiedAt ?? null,
        }
      : null,
    playboundDiscord: links.playboundDiscord
      ? {
          guildId: links.playboundDiscord.guildId ?? null,
          channelId: links.playboundDiscord.channelId ?? null,
          channelName: links.playboundDiscord.channelName ?? null,
          inviteCode: links.playboundDiscord.inviteCode ?? null,
          inviteUrl: links.playboundDiscord.inviteUrl ?? null,
          provisionedAt: links.playboundDiscord.provisionedAt ?? null,
        }
      : null,
  };
}

function emptyOfficial() {
  return {
    inviteUrl: null as string | null,
    serverName: null as string | null,
    verified: false,
    verifiedSourceUrl: null as string | null,
    verifiedAt: null as string | null,
  };
}

function emptyPlaybound() {
  return {
    guildId: null as string | null,
    channelId: null as string | null,
    channelName: null as string | null,
    inviteCode: null as string | null,
    inviteUrl: null as string | null,
    provisionedAt: null as string | null,
  };
}

export function patchCommunityLinks(
  current: CommunityLinksPayload | null | undefined,
  patch: {
    officialDiscord?: Partial<ReturnType<typeof emptyOfficial>>;
    playboundDiscord?: Partial<ReturnType<typeof emptyPlaybound>>;
  }
): CommunityLinksPayload {
  return {
    officialDiscord: {
      ...emptyOfficial(),
      ...(current?.officialDiscord ?? {}),
      ...(patch.officialDiscord ?? {}),
    },
    playboundDiscord: {
      ...emptyPlaybound(),
      ...(current?.playboundDiscord ?? {}),
      ...(patch.playboundDiscord ?? {}),
    },
  };
}

/** Coerce CMS/seed LauncherInstall into the Zod/GamePayload shape (no undefined). */
export function toPayloadLauncherInstall(
  li: LauncherInstall | null | undefined
): GamePayloadLauncherInstall | null {
  if (!li?.kind) return null;
  return {
    enabled: li.enabled !== false,
    kind: li.kind,
    repo: li.repo ?? null,
    assetPattern: li.assetPattern ?? null,
    assetPatternMac: li.assetPatternMac ?? null,
    assetPatternLinux: li.assetPatternLinux ?? null,
    exeHint: li.exeHint ?? null,
    url: li.url ?? null,
    urlMac: li.urlMac ?? null,
    urlMacX64: li.urlMacX64 ?? null,
    urlWinArm64: li.urlWinArm64 ?? null,
    urlLinuxArm64: li.urlLinuxArm64 ?? null,
    urlLinux: li.urlLinux ?? null,
    fileName: li.fileName ?? null,
    fileNameMac: li.fileNameMac ?? null,
    fileNameLinux: li.fileNameLinux ?? null,
    archiveInstallerName: li.archiveInstallerName ?? null,
    uploadId: li.uploadId ?? null,
    versionLabel: li.versionLabel ?? null,
    steamAppId: li.steamAppId ?? null,
    steamPrerequisites: li.steamPrerequisites ?? [],
    knownExePaths: li.knownExePaths ?? [],
    registryTitles: li.registryTitles ?? [],
    installRoot: li.installRoot ?? null,
    connectArgs: li.connectArgs ?? [],
    launchArgs: li.launchArgs?.length ? li.launchArgs : undefined,
    addons: li.addons?.length ? li.addons : undefined,
    note: li.note ?? null,
    detectedVersion: li.detectedVersion ?? null,
    versionCheckStatus: li.versionCheckStatus ?? null,
    versionCheckNote: li.versionCheckNote ?? null,
    autoUpdatePinned: li.autoUpdatePinned !== false,
    overlayUrl: li.overlayUrl ?? null,
    overlayFileName: li.overlayFileName ?? null,
    overlayDest: li.overlayDest ?? null,
    unwrapSingleRoot: li.unwrapSingleRoot || undefined,
    needsDosBox: li.needsDosBox || undefined,
    needsAdmin: li.needsAdmin || undefined,
    needsDirectDrawWrapper: li.needsDirectDrawWrapper || undefined,
    needsDotNetMajor: li.needsDotNetMajor || undefined,
    // Round-tripped so saving a game in the admin panel never drops its fixes.
    fixes: li.fixes ?? undefined,
  };
}

export function withDefaultArt(payload: GamePayload): GamePayload & { art: NonNullable<GamePayload["art"]> } {
  return {
    ...payload,
    art: payload.art ?? defaultArtFor(payload.genres as Genre[], payload.slug),
  };
}

/** Ensure PC installable games always get a launcherInstall recipe. */
export function withDefaultLauncherInstall(payload: GamePayload): GamePayload {
  if (!isPcInstallCandidate(payload)) {
    return { ...payload, launcherInstall: toPayloadLauncherInstall(payload.launcherInstall) };
  }
  if (payload.launcherInstall?.kind) {
    const li = { ...payload.launcherInstall };
    if (isGithubInstallKind(li.kind) && !li.repo) {
      li.repo = payload.githubRepo || null;
    }
    if (li.kind === "external" && !li.url) {
      li.url = payload.website;
    }
    return { ...payload, launcherInstall: toPayloadLauncherInstall(li) };
  }
  return {
    ...payload,
    launcherInstall: toPayloadLauncherInstall(defaultLauncherInstallForWebsite(payload.website)),
  };
}

export function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export const emptyGameDraft = (): GamePayload => ({
  slug: "",
  title: "",
  tagline: "",
  description: "",
  developerSlug: "indie-web",
  developerName: null,
  genres: [],
  tags: [],
  aliases: [],
  license: "Free / Open Source",
  releaseYear: new Date().getFullYear(),
  sizeMB: 0,
  platforms: ["Windows"],
  features: [],
  maxPlayers: null,
  launchMethods: ["install"],
  browserPlayable: false,
  steamDeck: false,
  website: "https://example.com",
  steamAppId: null,
  androidStoreUrl: null,
  iosStoreUrl: null,
  githubRepo: null,
  communityLinks: null,
  gameOfWeek: false,
  hiddenGem: false,
  masterCopy: false,
  complete: false,
  art: defaultArtFor([], ""),
  coverImage: null,
  screenshots: [],
  videos: [],
  systemRequirements: {
    min: "See official site",
    recommended: "See official site",
  },
  hardwareRequirements: null,
  launcherInstall: null,
  serverLobbyAuth: null,
  published: false,
  status: "draft",
  submissionId: null,
  managedBy: "admin",
  ownerUserId: null,
  qualityBar: null,
  longDescription: undefined,
  whyWePickedIt: undefined,
  thatOneThing: undefined,
  installSteps: [],
  firstPlaySteps: [],
  multiplayerGamingSteps: [],
  faq: [],
  bestFor: [],
  notFor: [],
  comparableTo: [],
  soundtrack: null,
});
