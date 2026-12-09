/**
 * Does every platform a game claims have a one-click install?
 *
 * Static check of the catalog recipe, the same fields the launcher reads when
 * it picks a download (launcher/services/downloadSelection.js and the GitHub
 * asset picker in launcher/services/main/core.js):
 *
 *   - Windows uses `url`, a GitHub repo, itch, SteamCMD or a locate recipe.
 *   - macOS needs `urlMac`, or a GitHub recipe. Without `assetPatternMac` the
 *     launcher guesses the asset by name, so that is reported as unverified.
 *   - Linux is the same with `urlLinux` / `assetPatternLinux`.
 *   - Web needs a browser launch; Android and iOS need a store link.
 *
 * A recipe on the game wins; otherwise any active edition's PlayBound
 * installer recipe counts, because that is what the Install button runs.
 */
import type { InstallPlatform, PlatformInstallEntry, IntegrationStatus } from "./types";
import { INSTALL_PLATFORM_LABELS } from "./types";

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
};

export type InstallCheckGame = {
  platforms?: string[] | null;
  launcherInstall?: Recipe | null;
  browserPlayable?: boolean | null;
  launchMethods?: string[] | null;
  website?: string | null;
  androidStoreUrl?: string | null;
  iosStoreUrl?: string | null;
};

export type InstallCheckEdition = {
  name: string;
  isDefault?: boolean;
  virtual?: boolean;
  status?: string;
  installMethod?: string;
  installConfig?: {
    playbound_installer?: Recipe | null;
    official_download?: { url?: string; platformUrls?: Record<string, string> } | null;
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

type Verdict = { status: IntegrationStatus; detail: string };

function present(value: string | null | undefined): boolean {
  return Boolean(value && String(value).trim());
}

/** What one recipe offers on one desktop platform. */
export function desktopRecipeVerdict(recipe: Recipe | null | undefined, platform: "windows" | "macos" | "linux"): Verdict | null {
  if (!recipe || recipe.enabled === false || !recipe.kind) return null;
  const kind = recipe.kind;
  if (kind === "external") return { status: "failed", detail: "Recipe is 'external': it opens a website instead of installing" };

  if (platform === "windows") {
    if (FILE_KINDS.has(kind)) {
      return present(recipe.url)
        ? { status: "live", detail: `${kind} download` }
        : { status: "failed", detail: `${kind} recipe has no Windows URL` };
    }
    if (GITHUB_KINDS.has(kind)) {
      return present(recipe.repo)
        ? { status: "live", detail: `GitHub release (${recipe.repo})` }
        : { status: "failed", detail: "GitHub recipe has no repo" };
    }
    if (kind === "itch-zip") {
      return present(recipe.url) || present(recipe.uploadId)
        ? { status: "live", detail: "itch.io download" }
        : { status: "failed", detail: "itch recipe has no page or upload ID" };
    }
    if (kind === "steamcmd") return { status: "live", detail: "Anonymous SteamCMD depot" };
    if (LOCATE_KINDS.has(kind)) return { status: "live", detail: "Uses the player's own copy, then installs on top" };
    return { status: "unverified", detail: `Unknown recipe kind ${kind}` };
  }

  const osUrl = platform === "macos" ? recipe.urlMac || recipe.urlMacX64 : recipe.urlLinux || recipe.urlLinuxArm64;
  const osPattern = platform === "macos" ? recipe.assetPatternMac : recipe.assetPatternLinux;
  const label = INSTALL_PLATFORM_LABELS[platform];
  if (present(osUrl)) return { status: "live", detail: `${label} download` };
  if (kind === "github-jar" && present(recipe.repo)) return { status: "live", detail: "Java build runs on every OS" };
  if (GITHUB_KINDS.has(kind) && present(recipe.repo)) {
    return present(osPattern)
      ? { status: "live", detail: `GitHub release, ${label} asset pattern set` }
      : { status: "unverified", detail: `GitHub release with no ${label} asset pattern; the launcher guesses the file by name` };
  }
  if (kind === "steamcmd") return { status: "unverified", detail: `SteamCMD depot; ${label} depot not confirmed` };
  if (LOCATE_KINDS.has(kind)) return { status: "unverified", detail: `Locate recipe; ${label} copy layout not confirmed` };
  return { status: "failed", detail: `No ${label} build in the recipe (only Windows)` };
}

const RANK: Record<IntegrationStatus, number> = { live: 0, unverified: 1, running: 2, todo: 3, blocked: 4, failed: 5, na: 6 };

function best(candidates: Array<Verdict & { source: string }>): (Verdict & { source: string }) | null {
  return candidates.sort((a, b) => RANK[a.status] - RANK[b.status])[0] ?? null;
}

function activeEditions(editions: InstallCheckEdition[]): InstallCheckEdition[] {
  return editions.filter((e) => e.status !== "archived" && e.status !== "deprecated");
}

export function checkInstallPlatforms(game: InstallCheckGame, editions: InstallCheckEdition[] = []): PlatformInstallEntry[] {
  const claimed = [...new Set((game.platforms ?? []).map(toInstallPlatform).filter((p): p is InstallPlatform => Boolean(p)))];
  const live = activeEditions(editions);

  return claimed.map((platform): PlatformInstallEntry => {
    if (platform === "web") {
      const browser = game.browserPlayable || (game.launchMethods ?? []).includes("browser") || live.some((e) => e.installMethod === "browser");
      return browser
        ? { platform, status: "live", detail: "Plays in the browser", source: "browserPlayable / launchMethods" }
        : { platform, status: "failed", detail: "Lists Web but has no browser launch", source: "platforms" };
    }
    if (platform === "android" || platform === "ios") {
      const url = platform === "android" ? game.androidStoreUrl : game.iosStoreUrl;
      const store = present(url) || live.some((e) => e.installMethod === "mobile_store");
      return store
        ? { platform, status: "live", detail: "Store link", source: platform === "android" ? "androidStoreUrl" : "iosStoreUrl" }
        : { platform, status: "failed", detail: `Lists ${INSTALL_PLATFORM_LABELS[platform]} but has no store link`, source: "platforms" };
    }

    const candidates: Array<Verdict & { source: string }> = [];
    const fromGame = desktopRecipeVerdict(game.launcherInstall, platform);
    if (fromGame) candidates.push({ ...fromGame, source: "launcherInstall" });
    for (const edition of live) {
      if (edition.installMethod === "playbound_installer") {
        const v = desktopRecipeVerdict({ enabled: true, ...(edition.installConfig?.playbound_installer ?? {}) }, platform);
        if (v) candidates.push({ ...v, detail: `${v.detail} (${edition.name} edition)`, source: "edition installConfig" });
      }
      if (edition.installMethod === "official_download") {
        const od = edition.installConfig?.official_download;
        const url = od?.platformUrls?.[platform] ?? (platform === "windows" ? od?.url : undefined);
        if (present(url)) candidates.push({ status: "live", detail: `Official download (${edition.name} edition)`, source: "edition installConfig" });
      }
    }
    const pick = best(candidates);
    if (pick) return { platform, ...pick };
    return {
      platform,
      status: "failed",
      detail: `Lists ${INSTALL_PLATFORM_LABELS[platform]} but has no one-click install recipe`,
      source: "launcherInstall",
    };
  });
}
