import { validPlatformDownload } from "../officialDownload";
import { launchFixesSchema } from "../launchFixes";
/**
 * Does every claimed platform have a configured acquisition/play route?
 *
 * Static check of the catalog recipe, the same fields the launcher reads when
 * it picks a download (launcher/services/downloadSelection.js and the GitHub
 * asset picker in launcher/services/main/core.js):
 *
 *   - Windows uses `url`, a GitHub repo, itch, SteamCMD or a locate recipe.
 *   - macOS needs `urlMac`, or a GitHub recipe. Without `assetPatternMac` the
 *     launcher picks the asset by name.
 *   - Linux is the same with `urlLinux` / `assetPatternLinux`.
 *   - Web needs a browser launch; Android and iOS need a store link.
 *
 * Store handoffs are legitimate routes, not missing free downloads. Detection
 * hints describe configuration, never proof of ownership or a physical play test.
 * Editions with explicit platforms only contribute to those platforms.
 */
import type { InstallPlatform, PlatformInstallEntry, IntegrationStatus } from "./types";
import { INSTALL_PLATFORM_LABELS } from "./types";
import { gogPresenceProduct } from "../gogPresence";

type Recipe = {
  enabled?: boolean;
  kind?: string | null;
  repo?: string | null;
  url?: string | null;
  urlMac?: string | null;
  urlMacX64?: string | null;
  urlLinux?: string | null;
  urlLinuxArm64?: string | null;
  uploadId?: string | null;
  assetPatternMac?: string | null;
  assetPatternLinux?: string | null;
  steamAppId?: string | null;
  exeHint?: string | null;
  knownExePaths?: string[];
  registryTitles?: string[];
  needsDosBox?: boolean;
  fileName?: string | null;
  requiresBaseDir?: boolean;
  fixes?: { compatibility?: unknown; extraExePaths?: unknown; javaClasspath?: unknown; sourceSdk2013Mod?: unknown } | null;
};

export type InstallCheckGame = {
  slug?: string;
  platforms?: string[] | null;
  launcherInstall?: Recipe | null;
  browserPlayable?: boolean | null;
  launchMethods?: string[] | null;
  website?: string | null;
  androidStoreUrl?: string | null;
  iosStoreUrl?: string | null;
};

export type InstallCheckEdition = {
  gameSlug?: string;
  visibility?: string;
  verified?: boolean;
  verificationLevel?: string;
  slug?: string;
  name: string;
  isDefault?: boolean;
  virtual?: boolean;
  status?: string;
  installMethod?: string;
  platforms?: string[];
  installConfig?: {
    playbound_installer?: Recipe | null;
    external_installer?: { url?: string; requiredGameSlug?: string } | null;
    official_download?: { url?: string; platformUrls?: Record<string, string> } | null;
    steam?: { appId?: string };
    gog?: { productUrl?: string };
    epic?: { productSlug?: string; launchUrl?: string };
    browser?: { playUrl?: string };
    mobile_store?: { androidUrl?: string; iosUrl?: string };
  } | null;
  links?: { website?: string | null } | null;
};

const FILE_KINDS = new Set(["direct-zip", "direct-7z", "direct-installer", "direct-exe", "openttd-zip"]);
const GITHUB_KINDS = new Set(["github-zip", "github-installer", "github-jar"]);
const LOCATE_KINDS = new Set(["locate-then-zip", "locate-then-nsis"]);

/** Catalog platform label → install platform key. */
export function toInstallPlatform(label: string): InstallPlatform | null {
  const l = label.trim().toLowerCase();
  if (l === "windows") return "windows";
  if (l === "macos" || l === "mac" || l === "os x") return "macos";
  if (l === "linux") return "linux";
  if (l === "web" || l === "browser") return "web";
  if (l === "android") return "android";
  if (l === "ios") return "ios";
  return null;
}

type Verdict = { status: IntegrationStatus; detail: string; locateOnly?: boolean };

// Match the launcher's mediaRecipe and targetFor checks. A console license
// on its own is never a desktop installer. Each port needs a reviewed
// publisher install and a pinned classpath for the OS the player selected.
function originalMediaRoute(edition: InstallCheckEdition, platform: InstallPlatform): Verdict | null {
  const publisher = edition.installConfig?.external_installer;
  const recipe = edition.installConfig?.playbound_installer;
  if (!edition.verified || !["install_verified", "community_verified", "playbound_verified", "official"].includes(edition.verificationLevel ?? "") ||
      !publisher?.url?.startsWith("https://") || publisher.requiredGameSlug ||
      recipe?.kind || recipe?.requiresBaseDir || !recipe?.fixes?.javaClasspath) return null;
  const parsed = launchFixesSchema.safeParse(recipe.fixes);
  const os = platform === "windows" ? "win32" : platform === "macos" ? "darwin" : platform;
  const targets = parsed.success && parsed.data.javaClasspath?.targets.filter(t => t.platform === os);
  if (!targets || !targets.length) return null;
  return { status: "live", locateOnly: true,
    detail: edition.name + " (" + targets.map(t => t.arch).join(", ") +
      "). Run the publisher’s setup with your original media, then locate the extracted folder. PlayBound checks the Java package before launch." };
}

function present(value: string | null | undefined): boolean {
  return Boolean(value && String(value).trim());
}

// A real executable hint or Steam ID cannot repair a placeholder handoff.
// Keep store protocol links valid and check the selected platform separately.
function hasDestination(value: string | null | undefined): boolean {
  if (!value?.trim()) return false;
  try {
    const url = new URL(value);
    if (!["https:", "http:", "steam:", "goggalaxy:", "com.epicgames.launcher:", "roblox:"].includes(url.protocol)) return false;
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    return Boolean(host) && !/(^|\.)example\.(com|net|org)$/.test(host);
  } catch {
    return false;
  }
}

/** Mirror catalogFixes.extraExePaths, including explicit empty overrides. */
function extraPaths(value: unknown, platform: "darwin" | "linux"): string[] {
  const paths = value as { darwin?: unknown; linux?: unknown; default?: unknown } | null;
  const selected = Array.isArray(value) ? value : paths?.[platform] ?? paths?.default;
  return Array.isArray(selected) ? selected.filter((v): v is string => typeof v === "string") : [];
}

function hasMacBundlePath(value: unknown): boolean {
  return extraPaths(value, "darwin").some(file =>
    /^(?:%HOME%)?\/(?:[^/\\*]+\/)*[^/\\*]+\.app$/i.test(file) && !file.split("/").includes(".."));
}

function hasGogLinuxLauncher(recipe: Recipe): boolean {
  const product = /^https:\/\/www\.gog\.com\/(?:[a-z]{2}\/)?game\/([a-z0-9_]+)\/?$/.exec(recipe.urlLinux || recipe.url || "");
  if (!product) return false;
  const key = product[1].replaceAll("_", "");
  return extraPaths(recipe.fixes?.extraExePaths, "linux").some(file => {
    const match = /^%HOME%\/GOG Games\/([a-zA-Z0-9][a-zA-Z0-9 -]*)\/start\.sh$/.exec(file);
    return match && match[1].toLowerCase().replace(/[ -]/g, "") === key;
  });
}

/** What one recipe offers on one desktop platform. */
export function desktopRecipeVerdict(recipe: Recipe | null | undefined, platform: "windows" | "macos" | "linux"): Verdict | null {
  if (!recipe || recipe.enabled === false || !recipe.kind) return null;
  const kind = recipe.kind;
  const platformUrl = platform === "linux" ? recipe.urlLinux : platform === "macos" ? recipe.urlMac : null;
  if (kind === "external" && recipe.fixes?.sourceSdk2013Mod) {
    // Match the installed mod, never the shared SDK's Steam library record.
    const parsed = launchFixesSchema.safeParse(recipe.fixes);
    if (!parsed.success || !parsed.data.sourceSdk2013Mod || recipe.steamAppId ||
        !hasDestination(recipe.url) || !/^https:\/\//i.test(recipe.url || "")) {
      return { status: "failed", detail: "Check the Source SDK mod folder and publisher link." };
    }
    if (platform === "macos") return { status: "todo", detail: "Source SDK mod detection supports Windows and Linux." };
    return { status: "live", detail: "Install Source SDK Base 2013 Multiplayer in Steam and select the previous2021 beta. PlayBound checks the mod in Steam’s sourcemods folder." };
  }
  if (platformUrl && /^https:\/\/store\.steampowered\.com\/app\/\d+(?:\/|$)/i.test(platformUrl)) {
    if (platform === "macos") {
      return { status: "live", detail: hasMacBundlePath(recipe.fixes?.extraExePaths)
        ? "Install the Mac release through Steam. PlayBound looks for the configured app bundle."
        : "Install the Mac release through Steam. PlayBound checks your Steam library for the game." };
    }
    return { status: "live", detail: "Platform-specific Steam install and library detection; Linux launch uses Steam's selected compatibility runtime" };
  }
  if (platform === "linux" && /^https:\/\/dl\.flathub\.org\/repo\/appstream\/[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_-]*){2,}\.flatpakref$/.test(platformUrl || recipe.urlLinuxArm64 || "")) {
    return { status: "live", detail: "Install through Flathub; requires Flatpak. Detects existing packages and preserves saved data on uninstall" };
  }
  if (kind === "external") {
    if (!hasDestination(recipe.url)) return { status: "failed", detail: "External install needs a real store or publisher URL" };
    if (platform === "linux" && hasGogLinuxLauncher(recipe)) {
      return { status: "live", detail: "Install the Linux package from GOG. PlayBound looks for this game’s start.sh in the default GOG Games folder. Use Locate for a custom folder." };
    }
    const steam = /^\d+$/.test(recipe.steamAppId ?? "") ||
      /^https?:\/\/store\.steampowered\.com\/app\/\d+(?:\/|$)/i.test(recipe.url ?? "") ||
      /^steam:\/\/(?:install|store|run|rungameid)\/\d+/i.test(recipe.url ?? "");
    if (steam && /^https:\/\/www\.gog\.com\/(?:[a-z]{2}\/)?game\/[\w-]+\/?$/i.test(recipe.url ?? "")) {
      return { status: "live", detail: "Install through GOG or locate an existing copy. Steam library detection is also available." };
    }
    if (steam) return { status: "live", detail: "Install through Steam (purchase if required); detect the installed copy from Steam's library" };
    const hints = platform === "windows"
      ? present(recipe.exeHint) || Boolean(recipe.knownExePaths?.length || recipe.registryTitles?.length)
      : platform === "macos"
        ? /\.app(?:\||$)/i.test(recipe.exeHint ?? "") || Boolean(recipe.knownExePaths?.some((p) => p.includes(".app"))) ||
          hasMacBundlePath(recipe.fixes?.extraExePaths)
        : Boolean(recipe.knownExePaths?.some((p) => (p.startsWith("/") || p.startsWith("~/")) && !p.includes(".app")));
    return hints
      ? { status: "live", detail: "Install through the store/publisher (purchase if required); installed-copy detection configured, with Locate fallback" }
      : { status: "todo", detail: "Store/publisher install handoff exists; verify installed-copy detection for this platform (Locate is available)" };
  }

  if (platform === "windows") {
    if (FILE_KINDS.has(kind)) {
      return hasDestination(recipe.url)
        ? { status: "live", detail: `${kind} download` }
        : { status: "failed", detail: `${kind} recipe has no Windows URL` };
    }
    if (GITHUB_KINDS.has(kind)) {
      return present(recipe.repo)
        ? { status: "live", detail: `GitHub release (${recipe.repo})` }
        : { status: "failed", detail: "GitHub recipe has no repo" };
    }
    if (kind === "itch-zip") {
      return hasDestination(recipe.url) || present(recipe.uploadId)
        ? { status: "live", detail: "itch.io download" }
        : { status: "failed", detail: "itch recipe has no page or upload ID" };
    }
    if (kind === "steamcmd") return { status: "live", detail: "Anonymous SteamCMD depot" };
    if (LOCATE_KINDS.has(kind)) return { status: "live", detail: "Uses the player's own copy, then installs on top" };
    return { status: "live", detail: `Recipe kind ${kind}` };
  }

  const osUrl = platform === "macos" ? recipe.urlMac || recipe.urlMacX64 : recipe.urlLinux || recipe.urlLinuxArm64;
  const osPattern = platform === "macos" ? recipe.assetPatternMac : recipe.assetPatternLinux;
  const label = INSTALL_PLATFORM_LABELS[platform];
  if (present(osUrl) && !hasDestination(osUrl)) return { status: "failed", detail: "Replace the platform download placeholder URL" };
  if (present(osUrl)) {
    if (platform === "linux" && /^https:\/\/packages\.debian\.org\/stable\/[a-z0-9][a-z0-9+.-]{1,79}$/.test(osUrl!)) {
      return { status: "live", detail: "Debian/Ubuntu package installation with system authentication; other distributions require their software manager and Locate" };
    }
    const profiles = recipe.fixes?.compatibility as Record<string, { preferredRunners?: string[] }> | undefined;
    const runtime = profiles?.[platform === "macos" ? "darwin" : "linux"];
    return runtime?.preferredRunners?.length && osUrl === recipe.url
      ? { status: "live", detail: `Windows package through ${runtime.preferredRunners.join(" / ")}; a compatible runner must be installed` }
      : { status: "live", detail: `${label} download` };
  }
  if (recipe.needsDosBox && kind === "direct-zip" && hasDestination(recipe.url)) {
    return { status: "live", detail: "Shared DOS game package; launched through managed DOSBox" };
  }
  // These file formats have concrete managed RetroArch cores on all desktops.
  // Do not infer an emulator from a generic ZIP or a fuzzy executable hint.
  const retroImage = /\.(?:adf|neo|gb|gbc|gba|nes|sfc|smc|gen)$/i;
  const imageTarget = [recipe.fileName, ...(recipe.knownExePaths ?? [])].some((p) => p && retroImage.test(p));
  if (imageTarget && ["direct-zip", "direct-7z", "itch-zip"].includes(kind) && hasDestination(recipe.url)) {
    return { status: "live", detail: "Shared game image; launched through managed RetroArch" };
  }
  if (kind === "github-jar" && present(recipe.repo)) return { status: "live", detail: "Java build runs on every OS" };
  if (GITHUB_KINDS.has(kind) && present(recipe.repo)) {
    return present(osPattern)
      ? { status: "live", detail: `GitHub release, ${label} asset pattern set` }
      : { status: "live", detail: `GitHub release; the launcher picks the ${label} file by name` };
  }
  if (kind === "steamcmd") return { status: "live", detail: `SteamCMD depot for ${label}` };
  if (LOCATE_KINDS.has(kind)) return { status: "live", detail: `Uses the player's own ${label} copy, then installs on top` };
  return { status: "failed", detail: `No ${label} build in the recipe (only Windows)` };
}

const RANK: Record<IntegrationStatus, number> = { live: 0, running: 2, todo: 3, blocked: 4, failed: 5, na: 6 };

function best(candidates: Array<Verdict & { source: string }>): (Verdict & { source: string }) | null {
  return candidates.sort((a, b) => RANK[a.status] - RANK[b.status])[0] ?? null;
}

function activeEditions(editions: InstallCheckEdition[]): InstallCheckEdition[] {
  return editions.filter((e) => e.status !== "archived" && e.status !== "deprecated");
}

// installGameInner resolves this core before looking for a platform archive.
// Keep the edition and per-platform reports on the same launcher path.
export function usesManagedCore(gameSlug: string | undefined, edition: InstallCheckEdition): boolean {
  return gameSlug === "mrboom" && edition.slug === "retroarch" && !edition.virtual && edition.status === "active" &&
    (!edition.visibility || edition.visibility === "public") &&
    edition.installConfig?.playbound_installer?.enabled !== false;
}

export function checkInstallPlatforms(game: InstallCheckGame, editions: InstallCheckEdition[] = []): PlatformInstallEntry[] {
  const claimed = [...new Set((game.platforms ?? []).map(toInstallPlatform).filter((p): p is InstallPlatform => Boolean(p)))];
  // A console original can have desktop ports. Evaluate only their own
  // installers, never the console store page as a PC download.
  const consoleOnly = !claimed.length && game.platforms?.some(p => /^(PlayStation|Xbox)$/i.test(p));
  const live = activeEditions(editions).filter(ed => !consoleOnly || (
    ed.gameSlug === game.slug && ed.status === "active" && ed.visibility === "public" &&
    !ed.virtual && ed.platforms?.length
  ));
  if (consoleOnly) {
    for (const edition of live) {
      for (const label of edition.platforms ?? []) {
        const os = toInstallPlatform(label);
        if (os && ["windows", "macos", "linux"].includes(os) && !claimed.includes(os)) claimed.push(os);
      }
    }
  }
  const editionsFor = (platform: InstallPlatform) => live.filter((e) => !e.platforms?.length || e.platforms.some((p) => toInstallPlatform(p) === platform));
  const browserOnly = Boolean(game.browserPlayable || (game.launchMethods ?? []).includes("browser")) && !(game.launchMethods ?? []).includes("install");

  return claimed.map((platform): PlatformInstallEntry => {
    if (platform === "web") {
      const browser = game.browserPlayable || (game.launchMethods ?? []).includes("browser") || live.some((e) => e.installMethod === "browser");
      return browser
        ? { platform, status: "live", detail: "Plays in the browser", source: "browserPlayable / launchMethods" }
        : { platform, status: "failed", detail: "Lists Web but has no browser launch", source: "platforms" };
    }
    if (platform === "android" || platform === "ios") {
      const url = platform === "android" ? game.androidStoreUrl : game.iosStoreUrl;
      const store = hasDestination(url) || editionsFor(platform).some((e) => e.installMethod === "mobile_store" && hasDestination(platform === "android" ? e.installConfig?.mobile_store?.androidUrl : e.installConfig?.mobile_store?.iosUrl));
      if (!store && hasDestination(game.website) && (game.launchMethods ?? []).includes("browser")) {
        return { platform, status: "live", detail: "Browser play; no mobile-store installation required", source: "launchMethods / website" };
      }
      return store
        ? { platform, status: "live", detail: "Store link", source: platform === "android" ? "androidStoreUrl" : "iosStoreUrl" }
        : { platform, status: "failed", detail: `Lists ${INSTALL_PLATFORM_LABELS[platform]} but has no store link`, source: "platforms" };
    }

    if (browserOnly) return { platform, status: "live", detail: "Browser play; no desktop installation required", source: "browserPlayable / launchMethods" };
    if (platform === "windows" && game.slug === "hindstrike-homebrew-retroarch" &&
        game.launcherInstall?.enabled !== false && !game.launcherInstall?.url && !game.launcherInstall?.steamAppId &&
        (!game.launcherInstall || game.launcherInstall.kind === "external")) {
      // arcadeContent.locateFilter accepts the player's cartridge. This
      // configures detection only and must not count as a one-click download.
      return { platform, status: "live", locateOnly: true, source: "arcadeContent.locateFilter",
        detail: "Locate your own Hind Strike.sfc or Hind Strike.smc on Windows. PlayBound prepares RetroArch and Snes9x on first launch. No cartridge download." };
    }
    const candidates: Array<Verdict & { source: string }> = [];
    // The install endpoint falls back to an external publisher/store handoff.
    // Keep explicit disabled recipes disabled, just as the endpoint does.
    const effectiveRecipe = consoleOnly ? null : game.launcherInstall ?? (hasDestination(game.website)
      ? { enabled: true, kind: "external", url: game.website } : null);
    // The launcher reads the matching GOG primary task from store inventory.
    // A generic DOSBox.exe hint could select a different game.
    if (platform === "windows" && game.slug && !game.launcherInstall?.steamAppId &&
        gogPresenceProduct(game.slug, game.launcherInstall)) {
      candidates.push({
        status: "live", source: "launcherInstall",
        detail: "Install through GOG. PlayBound checks the product ID and primary launch task, with Locate as a fallback.",
      });
    }
    const baseball = platform === "windows" && game.slug === "baseball-9" && effectiveRecipe?.enabled &&
      effectiveRecipe.kind === "external" && /^https:\/\/play\.google\.com\/(?:pc-store\/games|store\/apps)\/details\?id=us\.kr\.baseballnine$/.test(effectiveRecipe.url || "");
    const localBuild = effectiveRecipe?.enabled && effectiveRecipe.kind==="external" && !effectiveRecipe.steamAppId &&
      ((game.slug==="openage" && effectiveRecipe.url==="https://github.com/SFTtech/openage/blob/v0.6.0/doc/building.md") ||
        (game.slug==="carnage3d" && platform!=="windows" && effectiveRecipe.url==="https://github.com/codenamecpp/carnage3d/releases/tag/test_4"));
    const fromGame = localBuild
      ? {status:"live" as const, detail:"Manual build required. Locate verifies the compiled project folder. Configure your original game data first."}
      : baseball
      ? {status:"live" as const,detail:"Google Play Games on PC. Create the Baseball 9 shortcut after installing. PlayBound recognizes the package link and opens it through Google Play."}
      : platform === "linux" && game.slug === "starcraft" &&
      effectiveRecipe?.enabled && effectiveRecipe.kind === "external" && !effectiveRecipe.steamAppId &&
      effectiveRecipe.urlLinux === "https://lutris.net/games/starcraft/"
      ? { status: "live" as const, detail: "Native Lutris required. Detects Battle.net and StarCraft in the same default Wine game folder and uses Lutris to launch it." }
      : desktopRecipeVerdict(effectiveRecipe, platform);
    if (fromGame) candidates.push({ ...fromGame, source: game.launcherInstall ? "launcherInstall" : "website install fallback" });
    for (const edition of editionsFor(platform)) {
      if (edition.visibility === "hidden") continue;
      // installGameInner handles this exact edition before resolving any
      // standalone download. It needs only the runtime and the libretro core.
      if (usesManagedCore(game.slug, edition)) {
        candidates.push({
          status: "live",
          detail: "RetroArch edition with the Mr. Boom core (x86-64). No game file required.",
          source: "ManagedRetroArch",
        });
      }
      if (edition.installMethod === "steam" && /^\d+$/.test(edition.installConfig?.steam?.appId ?? "")) {
        candidates.push({ status: "live", detail: `Steam install and library detection (${edition.name} edition; purchase if required)`, source: "edition installConfig.steam" });
      }
      if (edition.installMethod === "gog" || edition.installMethod === "epic") {
        const url = edition.installMethod === "gog" ? edition.installConfig?.gog?.productUrl : edition.installConfig?.epic?.productSlug;
        if (present(url)) candidates.push({ status: "todo", detail: `${edition.name}: store purchase/install handoff available; verify edition-specific installed-copy detection`, source: "edition installConfig" });
      }
      if (edition.installMethod === "playbound_installer") {
        const v = desktopRecipeVerdict({ enabled: true, ...(edition.installConfig?.playbound_installer ?? {}) }, platform);
        if (v) candidates.push({ ...v, detail: `${v.detail} (${edition.name} edition)`, source: "edition installConfig" });
      }
      if (consoleOnly && edition.installMethod === "external_installer") {
        const url = edition.installConfig?.external_installer?.url;
        if (url && hasDestination(url) && validPlatformDownload(url, platform)) {
          const route = originalMediaRoute(edition, platform);
          candidates.push(route ? { ...route, source: "edition installConfig · fixes.javaClasspath" } :
            { status: "todo", detail: edition.name + " offers manual setup. Verify installed-copy detection and first launch.", source: "edition installConfig" });
        }
      }
      if (edition.installMethod === "official_download") {
        const od = edition.installConfig?.official_download;
        const override = od?.platformUrls?.[platform];
        if (override != null ? validPlatformDownload(override, platform) : platform === "windows" && hasDestination(od?.url)) candidates.push({ status: "live", detail: `Official download (${edition.name} edition)`, source: "edition installConfig" });
      }
    }
    const pick = best(candidates);
    if (game.slug === "unknown-horizons" && platform === "macos" &&
        effectiveRecipe?.kind === "direct-installer" && !effectiveRecipe.urlMac && !effectiveRecipe.urlMacX64 &&
        effectiveRecipe.url?.startsWith("https://github.com/unknown-horizons/unknown-horizons/releases/download/2019.1/") &&
        pick?.status === "failed") {
      return { platform, status: "blocked", source: "https://unknown-horizons.org/downloads/",
        detail: "The publisher has no Mac build of 2019.1. Its last Mac release was 2014.1." };
    }
    if (pick) return { platform, ...pick };
    return {
      platform,
      status: "failed",
      detail: `Lists ${INSTALL_PLATFORM_LABELS[platform]} but has no configured install or store handoff`,
      source: "launcherInstall",
    };
  });
}
