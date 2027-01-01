/**
 * Game Editions — shared vocabulary.
 *
 * A Game is the franchise/base title. An Edition is a specific way to play it:
 * the official client, a community server like Turtle WoW, a remaster, a
 * PlayBound-curated build. A Game is never duplicated because it has several
 * editions.
 *
 *     Game  →  Edition  →  Installation
 *
 * Everything here is data rather than control flow on purpose: adding an
 * install method or a verification level should not require touching the
 * schema, the API, or the renderer. See src/lib/editions.ts for the data layer
 * and src/lib/editionInstall.ts for how a method turns into a user action.
 */

import type { LaunchFixes } from "@/lib/launchFixes";
import type { HardwareRequirementsBlock } from "@/lib/hardware/types";
import type { GameSoundtrack, InstallStep } from "@/lib/data/types";

/** What kind of experience this edition is. */
export const EDITION_TYPES = [
  "official",
  "community",
  "private",
  "remaster",
  "launcher",
  "enhanced",
] as const;
export type EditionType = (typeof EDITION_TYPES)[number];

export const EDITION_TYPE_LABELS: Record<EditionType, string> = {
  official: "Official",
  community: "Community",
  private: "Private server",
  remaster: "Remaster",
  launcher: "Launcher",
  enhanced: "Enhanced",
};

/** Lifecycle. Distinct from visibility: an archived edition may still be public. */
export const EDITION_STATUSES = ["active", "archived", "deprecated", "coming_soon"] as const;
export type EditionStatus = (typeof EDITION_STATUSES)[number];

export const EDITION_STATUS_LABELS: Record<EditionStatus, string> = {
  active: "Active",
  archived: "Archived",
  deprecated: "Deprecated",
  coming_soon: "Coming soon",
};

/**
 * Who can reach it.
 *   public   — listed and indexable
 *   unlisted — reachable by direct URL, absent from listings and sitemap
 *   hidden   — admin only
 */
export const EDITION_VISIBILITIES = ["public", "hidden", "unlisted"] as const;
export type EditionVisibility = (typeof EDITION_VISIBILITIES)[number];

/**
 * Certification. Ordered weakest → strongest so callers can compare rank
 * without hardcoding names; new levels slot in without breaking comparisons.
 */
export const VERIFICATION_LEVELS = [
  "deprecated",
  "install_verified",
  "community_verified",
  "playbound_verified",
  "official",
] as const;
export type VerificationLevel = (typeof VERIFICATION_LEVELS)[number];

/** The stored tier alone does not certify a draft or a withdrawn check. */
export function verificationPending(edition: Pick<Edition, "verified" | "verificationLevel">) {
  return edition.verified === false && edition.verificationLevel !== "deprecated";
}

/**
 * Nothing reaches players without the PlayBound team testing it, so there is
 * no "untested" level. Older records that still store it read as
 * PlayBound Verified; the stored value is only kept for the schema.
 */
export const LEGACY_VERIFICATION_LEVELS = ["untested"] as const;
export const DEFAULT_VERIFICATION_LEVEL: VerificationLevel = "playbound_verified";

export function normalizeVerificationLevel(value: unknown): VerificationLevel {
  return (VERIFICATION_LEVELS as readonly string[]).includes(value as string)
    ? (value as VerificationLevel)
    : DEFAULT_VERIFICATION_LEVEL;
}

export const VERIFICATION_LABELS: Record<VerificationLevel, string> = {
  official: "Official",
  playbound_verified: "PlayBound Verified",
  install_verified: "Install Verified",
  community_verified: "Community Verified",
  deprecated: "Deprecated",
};

export const VERIFICATION_DESCRIPTIONS: Record<VerificationLevel, string> = {
  official: "Published by the game's own developers.",
  playbound_verified: "Installed and played end to end by the PlayBound team.",
  install_verified: "PlayBound checked the installer and launch target. See the verification note for platforms tested.",
  community_verified: "Vouched for by established community members.",
  deprecated: "No longer maintained or recommended.",
};

/**
 * How an edition is installed. Each method carries its own config object
 * (see EditionInstallConfig) so no method's assumptions leak into another.
 */
export const INSTALL_METHODS = [
  "official_download",
  "steam",
  "epic",
  "gog",
  "itch",
  "playbound_installer",
  "external_installer",
  "manual",
  "browser",
  "mobile_store",
] as const;
export type InstallMethod = (typeof INSTALL_METHODS)[number];

export const INSTALL_METHOD_LABELS: Record<InstallMethod, string> = {
  official_download: "Official download",
  steam: "Steam",
  epic: "Epic Games",
  gog: "GOG",
  itch: "itch.io",
  playbound_installer: "PlayBound installer",
  external_installer: "External installer",
  manual: "Manual install",
  browser: "Play in browser",
  mobile_store: "Mobile app store",
};

/** Per-method configuration. Every field optional — validation is per method. */
/** A file the launcher fetches and drops inside the game folder. */
export type EditionModLoaderFile = {
  url: string;
  fileName: string;
  /** Folder under the game dir. Must not escape it. */
  dest: string;
  extract?: boolean;
  /** Path (under dest) proving extraction finished, so it isn't redone. */
  extractedMarker?: string;
  /**
   * With extract: unpack only this archive found inside the download (for
   * example SMAPI's "internal/windows/install.dat") into dest, not the bundle.
   */
  innerArchive?: string;
  /**
   * When set, the launcher re-downloads if the on-disk `.fileName.pbversion`
   * marker does not match. Existence alone is not enough — URL-only bumps
   * would never reach players who already have the file.
   */
  version?: string;
  /** Force re-download every ensure pass (prefer `version` for normal bumps). */
  replace?: boolean;
};

export interface EditionInstallConfig {
  official_download?: {
    url?: string;
    fileName?: string;
    sizeMB?: number;
    checksum?: string;
    /** Optional per-platform overrides, e.g. { windows: "…", linux: "…" } */
    platformUrls?: Record<string, string>;
  };
  // A DLC keeps its own store link. The parent ID is a prerequisite, never proof of ownership.
  steam?: { appId?: string; baseAppId?: string };
  epic?: { productSlug?: string; launchUrl?: string };
  gog?: { productUrl?: string };
  itch?: { pageUrl?: string };
  /**
   * Reuses the launcher's existing recipe vocabulary so the desktop app needs
   * no new install engine — an edition simply supplies the recipe a game used
   * to supply directly.
   */
  playbound_installer?: {
    /** Archive download size, separate from the parent game. */
    sizeMB?: number;
    /** Curated mods shipped together, excluding prerequisites and loaders. */
    bundledModSlugs?: string[];
    kind?: string;
    repo?: string | null;
    assetPattern?: string | null;
    /** macOS GitHub/release asset pattern (parallel to game-level launcherInstall). */
    assetPatternMac?: string | null;
    /** Linux GitHub/release asset pattern. */
    assetPatternLinux?: string | null;
    exeHint?: string | null;
    url?: string | null;
    /** macOS-specific download URL (usually a .dmg or .zip with a .app bundle). */
    urlMac?: string | null;
    /** Linux-specific download URL (usually a .tar.gz, .AppImage, or .deb). */
    urlLinux?: string | null;
    /** Intel-Mac build when it differs from urlMac (same meaning as the game recipe). */
    urlMacX64?: string | null;
    urlWinArm64?: string | null;
    urlLinuxArm64?: string | null;
    uploadId?: string | null;
    archiveInstallerName?: string | null;
    steamAppId?: string | null;
    steamPrerequisites?: { appId: string; name: string }[];
    addons?: import("./launcherInstall").LauncherInstallAddon[];
    needsDirectDrawWrapper?: boolean;
    needsDotNetMajor?: number | null;
    /** Per-edition launch fixes, layered over the game's. See launchFixes.ts. */
    fixes?: LaunchFixes | null;
    gameJoltBuildId?: string | null;
    fileName?: string | null;
    fileNameMac?: string | null;
    fileNameLinux?: string | null;
    versionLabel?: string | null;
    knownExePaths?: string[];
    /** Uninstall / ARP DisplayName strings used to locate the install. */
    registryTitles?: string[];
    /** Arguments passed to the installed executable when Play is pressed. */
    launchArgs?: string[];
    installRoot?: string | null;
    connectArgs?: string[];
    note?: string | null;
    /** MD5 of a pinned direct zip (hex). */
    checksumMd5?: string | null;
    md5?: string | null;
    /** After zip extract: open Discord for manual patch (Quarm). */
    postInstallDiscord?: string | boolean | null;
    /** Fetch latest eqw.dll from CoastalRedwood/eqw_takp. */
    postInstallEqw?: boolean;
    /** After install, build a complete Daggerfall ARENA2 from Bethesda's freeware release and point DFO Online at it. */
    postInstallDaggerfallData?: boolean;
    /** Merge the overlay into folders the base game already has instead of replacing them. */
    overlayMerge?: boolean;
    /** Overlay zip URL for locate-then-zip (P99Files). */
    overlayUrl?: string | null;
    overlayFileName?: string | null;
    /** Relative directory inside the installed game where the overlay is extracted. */
    overlayDest?: string | null;
    /**
     * GitHub/Windows zips often wrap the payload in a versioned folder.
     * Promote that single directory so overlayDest (e.g. data/) lands next
     * to the executable rather than beside the wrapper.
     */
    unwrapSingleRoot?: boolean;
    needsDosBox?: boolean;
    /**
     * Launch this edition elevated.
     *
     * Separate from the game's own flag because an edition carries its own
     * install recipe, and the launcher reads needsAdmin from whichever recipe
     * it installed from — so a game-level flag does not cover an edition
     * install. Curated, never inferred: Windows reports "needs elevation" and
     * "antivirus blocked this" as the same error.
     */
    needsAdmin?: boolean;
    /** Prompt user to pick an existing base client folder first. */
    requiresBaseDir?: boolean;
    /** The project launcher checks ownership itself, without using a local base install. */
    verifiesOwnership?: boolean;
    /**
     * Exe hint for the *base game* (not the edition) when verifying an
     * already-located install directory.  Defaults to exeHint when absent.
     */
    baseExeHint?: string;
    /**
     * Folders that sit side by side at the top of the base game. Set these when
     * the program lives in a subfolder (Bin32\\Game.exe), so the whole game is
     * copied instead of that one folder. Another edition's copy is then never
     * used as the base.
     */
    baseRootDirs?: string[];
    /** Nonempty original files required before downloading or replacing an edition. */
    baseRootFiles?: string[];
    /**
     * Patches applied after overlayUrl, in this order. `installerName` names a
     * setup program inside the archive. Clickteam setup programs are unpacked
     * without running; an NSIS one runs only for "locate-then-nsis" with its
     * checksumMd5 set here.
     */
    extraOverlays?: { url: string; fileName?: string | null; dest?: string | null; checksumMd5?: string | null; installerName?: string | null }[];
    /** Files or folders that must exist in the finished copy, or the install is reported as failed. */
    expectedPaths?: string[];
    /** Copy only these owned base-game folders before applying the edition archive. */
    baseCopySubdirs?: string[];
    /**
     * Browse URL opened in the player's browser when no direct download link
     * is available (e.g. ModDB interstitial pages).  After the player manually
     * downloads the archive, the launcher shows a file picker for the zip.
     */
    overlayBrowseUrl?: string | null;
    /** Numbered get-to-playing steps shown on the edition page + launcher. */
    steps?: { platform?: string; text: string; command?: string | null }[];
    /**
     * Community mod loader applied on top of an install PlayBound does not own
     * (e.g. a Steam copy). The launcher applies this after install and re-checks
     * it before every launch, because the store can restore the original
     * executable at any time and silently disable the mods.
     */
    modLoader?:
      | {
          /** GameMaker games patched through the Aurie framework. */
          kind: "aurie";
          files: EditionModLoaderFile[];
          /** Where the patcher and loader core were placed by `files` above. */
          patcherFileName: string;
          patcherDest: string;
          nativeDllFileName: string;
          nativeDllDest: string;
          /** Upstream build this combination was last verified against. */
          testedGameVersion?: string;
        }
      | {
          /**
           * Files only, no executable patching — the launcher places them and
           * stops. Covers a RetroArch core dropped into cores/, an asset pack,
           * anything where the base install is already runnable as shipped.
           */
          kind: "files";
          files: EditionModLoaderFile[];
          testedGameVersion?: string;
        };
  };
  /** Some fan projects are listed by setting but their own launcher checks a different game. */
  external_installer?: { url?: string; instructions?: string; requiredGameSlug?: string };
  manual?: {
    steps?: { platform?: string; text: string; command?: string | null }[];
  };
  browser?: { playUrl?: string };
  mobile_store?: { androidUrl?: string; iosUrl?: string };
}

/** A link out to somewhere the edition lives. */
export interface EditionLinks {
  website?: string;
  discord?: string;
  wiki?: string;
  github?: string;
  forum?: string;
}

export interface EditionBranding {
  logo?: string;
  heroImage?: string;
  screenshots?: string[];
  videos?: string[];
  /** OKLCH hue for generated artwork when no image is supplied. */
  artHue?: number;
}

export interface EditionRequirements {
  min?: string;
  recommended?: string;
  /** Free-form extras, e.g. "Requires a 3.3.5a client". */
  notes?: string;
}

export interface EditionPatchNote {
  version: string;
  date?: string;
  title?: string;
  body?: string;
  url?: string;
}

/** One person or team credited on an edition, with what they did. */
export interface EditionCredit {
  name: string;
  /** "Lead developer", "Engine", "Original game", "Artwork"… */
  role: string;
  url?: string;
}

export interface EditionFaqItem {
  q: string;
  a: string;
}

/**
 * An Edition as the rest of the app sees it.
 *
 * `id` is a string rather than an ObjectId because virtual editions (games
 * with none stored yet) have no document. Those carry `virtual: true` and an
 * id of `virtual:<gameSlug>`; nothing may attempt to persist them.
 */
export interface Edition {
  /** Read-only presentation links resolved from current catalog identity. */
  mediaLayout?: import("@/lib/artwork/selection").MediaLayout;
  linkedArt?: import("@/lib/artwork/linked").LinkedArt;
  id: string;
  ownerUserId?: string | null;
  gameId?: string;
  gameSlug: string;
  slug: string;
  name: string;
  shortLabel?: string;
  /** Only edition-specific music; omitted when it shares the base soundtrack. */
  soundtrack?: GameSoundtrack | null;
  shortDescription: string;
  description: string;

  type: EditionType;
  status: EditionStatus;
  visibility: EditionVisibility;

  /** Ascending. The default edition is pinned first regardless. */
  sortOrder: number;
  isDefault: boolean;
  /** When true, this edition runs standalone and does not require owning the base game. */
  isStandalone?: boolean;

  branding: EditionBranding;
  links: EditionLinks;

  installMethod: InstallMethod;
  installConfig: EditionInstallConfig;

  requirements?: EditionRequirements;
  /** Optional structured HW requirements (overrides/raises game floors). */
  hardwareRequirements?: HardwareRequirementsBlock | null;
  /** Native operating systems; omitted editions inherit their parent game. */
  platforms?: string[];
  features: string[];
  tags: string[];
  /** Explicit controller / gamepad support override. When undefined, derived from features/tags. */
  hasControllerSupport?: boolean;
  /** Explicit flightstick / HOTAS support override. When undefined, derived from features/tags. */
  hasFlightstickSupport?: boolean;
  /**
   * Alternate names people actually type. "Turtle", "TWoW" and "Turtle WoW"
   * should all reach the same edition, and none of those belong in the
   * display name or in tags.
   */
  aliases: string[];
  /**
   * The in-game or in-launcher server name, when an edition is a server —
   * often what a player knows it by ("Nordanaar") rather than the project
   * name. Searchable; shown on the edition page when set.
   */
  serverName?: string;
  languages: string[];

  /** Accreditation: the people behind this edition and the terms it ships under. */
  developerSlug?: string;
  developerName?: string;
  credits?: EditionCredit[];
  license?: string;
  releaseYear?: number;
  /** Long-form description, shown beneath the summary. */
  longDescription?: string;
  whyWePickedIt?: string;
  bestFor?: string[];
  notFor?: string[];

  version?: string;
  detectedVersion?: string;
  versionCheckStatus?: string;
  firstPlaySteps?: InstallStep[];
  multiplayerGamingSteps?: InstallStep[];
  patchNotes: EditionPatchNote[];
  faq: EditionFaqItem[];

  verified: boolean;
  verificationLevel: VerificationLevel;
  verifiedAt?: string;
  verifiedBy?: string;
  verificationNote?: string;

  /** Reserved for player counts / server listings. Never invented. */
  population?: number | null;

  /** True when synthesized from the parent game rather than stored. */
  virtual: boolean;

  createdAt?: string;
  updatedAt?: string;
}

/** Keep the base recipe for installs, but never advertise it as an extra edition. */
export function isAlternateEdition(e: Pick<Edition,"slug"|"type"|"virtual">): boolean {
  return !e.virtual && e.slug !== "official" && !(e.slug === "default" && e.type === "official");
}
export function hasChoosableEditions(editions: Edition[]): boolean {
  return Array.isArray(editions) && editions.some(isAlternateEdition);
}

/**
 * The identity every edition-scoped analytics event carries.
 *
 * Built in one place so each call site cannot drift, and so a virtual edition
 * still reports a stable id (`virtual:<gameSlug>`) rather than dropping out of
 * the funnel for games that predate editions.
 */
export function editionTelemetryProps(
  game: { slug: string; title: string },
  edition: Edition
): {
  gameSlug: string;
  gameTitle: string;
  editionId: string;
  editionSlug: string;
  editionName: string;
  editionType: string;
} {
  return {
    gameSlug: game.slug,
    gameTitle: game.title,
    editionId: edition.id,
    editionSlug: edition.slug,
    editionName: edition.name,
    editionType: edition.type,
  };
}

/** Reachable by direct URL — public or unlisted, but not hidden. */
export function isReachable(edition: Edition): boolean {
  return edition.visibility !== "hidden";
}

/**
 * Display order: the default edition first, then sortOrder, then name.
 * Archived and deprecated editions sink below active ones so a dead server
 * never outranks a live one.
 */
export function compareEditions(a: Edition, b: Edition): number {
  if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
  const rank = (e: Edition) =>
    e.status === "active" ? 0 : e.status === "coming_soon" ? 1 : e.status === "deprecated" ? 2 : 3;
  const byStatus = rank(a) - rank(b);
  if (byStatus !== 0) return byStatus;
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  return a.name.localeCompare(b.name);
}
