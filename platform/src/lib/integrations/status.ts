import { liveCheck } from "./liveChecks";
import { mediaRows } from "./media";
import { retiredEditionRedirect } from "../editionRedirects";
import { hasServerBrowser, isSingleMasterGame } from "@/lib/servers/browserGames";
import { trialFor } from "@/lib/gameHost/stagingGames";
import { campaignReview, reviewEntry, reviewedCampaignEditions } from "../events/campaignReview";
import { reviewedPartyEvidence } from "../events/campaignPartyEvidence";
import { inspectPartyClients, matchedClientReview } from "../events/campaignClientInspection";
import { serverBots } from "@/lib/communityHosting/bots";
import { editionReview, reviewExperience } from "./experience";
import { gogPresenceProduct } from "../gogPresence";
import { hasCheckins, hasInternalCheckins } from "../gameCheckins";
import { isNonDedicatedCatalogGame } from "../gameHost/nonDedicatedCatalog";
import { windowsGameplayClients } from "../gameplayClients";
import { hasHostedOccupancy } from "@/lib/communityHosting/occupancySources";
import { supportsController } from "@/lib/controller/support";
/**
 * Compute a game's integration report from what exists today.
 *
 * Pure: every code registry is passed in through `RegistryLookups`, so tests
 * can describe a game without loading the 3,000-line adapter table, and phase 3
 * can swap a registry for catalog data without touching these rules.
 */
import type { Game } from "@/lib/data/types";
import { isAlternateEdition, isReachable, verificationPending, type Edition } from "@/lib/editionTypes";
import { editorialReadiness, ensureDerivedGameFields } from "@/lib/enrich";
import { matchSaveReview, saveExclusion, saveReviewNote } from "./saveApplicability";
import { editionGuide } from "../controls/editionGuide";
import { hasControls } from "@/lib/controls/types";
import { supportsMultiplayer } from "@/lib/multiplayer/support";
import { catalogParty } from "@/lib/multiplayer/catalogParty";
import { deriveGameEnhancements } from "@/lib/launcherEnhancements";
import { checkInstallPlatforms } from "./installPlatforms";
import type { CatalogIntegrations } from "./catalogConfig";
import {
  INTEGRATION_SYSTEMS,
  isDoneStatus,
  worstStatus,
  type GameIntegrationReport,
  type IntegrationEntry,
  type IntegrationSystem,
} from "./types";

export type AdapterInfo = {
  /** False when the game has no entry and the default ("official") was returned. */
  registered: boolean;
  optionalLan?: boolean;
  partySteps?: readonly string[];
  adapterType: "playbound-native" | "managed-server" | "direct-ip" | "virtual-lan" | "official";
  notes?: string;
};

export type RegistryLookups = {
  adapter(slug: string): AdapterInfo;
  inPartyList(slug: string): boolean;
  canUseCouch(slug: string): boolean;
  /** Port/protocol when PlayBound can run a dedicated server for this game. */
  dedicatedServer(slug: string, editionSlug?: string): { title: string; port: number; protocol: string; recipeSlug?: string; protectedPorts?:boolean } | null;
  pendingDedicated(slug: string): string | null;
  savedWorlds(slug: string): boolean;
  hasPlayerCounter(slug: string): boolean;
};

export type IntegrationInput = {
  partyEditions?: Edition[];
  game: Game & { status?: string; integrations?: CatalogIntegrations | null };
  editions: Edition[];
  modCount: number;
  campaign?: IntegrationEntry;
  hasServerOption?: boolean;
  controlProfiles?: import("@/lib/launcherEnhancements").ControlProfileCoverage;
};

const COUCH_TAGS = /hot[-\s]?seat|split[-\s]?screen|local (co[-\s]?op|multiplayer)|couch/i;
const LAN_TAGS = /\blan\b/i;
const DEDICATED_TAGS = /dedicated server/i;

function e(status: IntegrationEntry["status"], detail: string, source?: string): IntegrationEntry {
  return source ? { status, detail, source } : { status, detail };
}

function words(text: string | null | undefined): number {
  return (text ?? "").trim().split(/\s+/).filter(Boolean).length;
}

function isDesktopInstallGame(game: Game): boolean {
  const desktop = (game.platforms ?? []).some((p) => /windows|macos|linux/i.test(p));
  return desktop && !(game.browserPlayable && !(game.launchMethods ?? []).includes("install"));
}

function reviewGameEditions(slug: string, editions: Edition[], basePlatforms: string[]) {
  // A default choice can itself be an alternate release. Check what players can
  // actually open, including unlisted links, without counting the base twice.
  const checks = editions
    .filter(ed => (!ed.status || ed.status === "active") && isReachable(ed) &&
      !ed.virtual && (!ed.gameSlug || ed.gameSlug === slug))
    .map(edition => ({ edition, ...editionReview([edition], basePlatforms, slug) }));
  const alternates = checks.filter(({ edition }) => isAlternateEdition(edition));
  const editionIssues = alternates
    .map(({ edition, gaps }) => ({
      id: edition.id, name: edition.name || edition.slug, pending: verificationPending(edition), gaps,
    }))
    .filter(item => item.pending || item.gaps.length);
  const pending = editionIssues.filter(item => item.pending);
  const missing = editionIssues.flatMap(item => item.gaps);
  const preview = (names: string[]) => names.slice(0, 3).join(", ") + (names.length > 3 ? "…" : "");
  const editionSummary = [
    `${editionIssues.length} of ${alternates.length} to review`,
    missing.length && "Check install for " + preview(missing),
    pending.length && `${pending.length} awaiting verification · ` + preview(pending.map(item => item.name)),
  ].filter(Boolean).join(" · ");
  const status = editionIssues.length
    ? e("todo", editionSummary, "editions")
    : alternates.length
      ? e("live", `${alternates.length} active edition${alternates.length === 1 ? "" : "s"} · ` +
        preview(alternates.map(({ edition }) => edition.name || edition.slug)), "editions")
      : e("na", "No active editions", "editions");
  return {
    status,
    editionIssues,
    hasStore: checks.some(check => check.steam || check.epic),
    gaps: checks.flatMap(check => check.gaps),
  };
}

// Old imports sometimes stored the same base launch as a hidden default.
// Never infer that two releases play together just because their titles match.
function retiredSteamMirror(game: Game, ed: Edition) {
  const base = game.launcherInstall;
  const steam = ed.installConfig?.steam;
  if (ed.visibility !== "hidden" || ed.status !== "active" || !ed.verified || ed.serverName ||
      retiredEditionRedirect(game.slug, ed.slug) !== "/games/" + game.slug ||
      ed.installMethod !== "steam" || !steam?.appId || !/^\d+$/.test(steam.appId) ||
      Object.keys(ed.installConfig).some(key => key !== "steam") ||
      Object.keys(steam).some(key => key !== "appId") ||
      ed.platforms?.some(p => !game.platforms?.includes(p))) return false;
  return base?.enabled && base.kind === "external" &&
    base.url === "https://store.steampowered.com/app/" + steam.appId + "/" &&
    (!base.steamAppId || base.steamAppId === steam.appId) && !base.launchArgs?.length &&
    !base.urlLinux && !base.urlLinuxArm64 && !base.urlMac && !base.urlMacX64 && !base.urlWinArm64;
}

function mirrorsBaseLaunch(game: Game, ed: Edition, browserOnly: boolean): boolean {
  if (ed.status !== "active" || ed.visibility !== "hidden" || !ed.isDefault || ed.type !== "official") return false;
  if (browserOnly) return !!game.browserPlayable && !!game.website &&
    ed.installMethod === "browser" && ed.installConfig?.browser?.playUrl === game.website;

  const base = game.launcherInstall;
  const download = ed.installConfig?.official_download;
  if (!base?.enabled || base.kind !== "direct-installer" || !base.url?.startsWith("https://") ||
      ed.installMethod !== "official_download" || ed.slug !== "official" || ed.serverName ||
      download?.url !== base.url || base.launchArgs?.length || base.archiveInstallerName) return false;
  if (game.platforms?.length !== 1 || game.platforms[0].toLowerCase() !== "windows" ||
      ed.platforms?.some(p => p.toLowerCase() !== "windows") ||
      base.urlMac || base.urlMacX64 || base.urlLinux || base.urlLinuxArm64 || base.urlWinArm64) return false;
  return (!download.fileName || download.fileName === base.fileName) && !download.checksum &&
    !Object.values(download.platformUrls ?? {}).some(Boolean) &&
    Object.keys(ed.installConfig).every(k => k === "official_download");
}

/**
 * Announced games with nothing to install yet. The open checks wait until the
 * release date, then come back by themselves.
 */
const UNRELEASED: Readonly<Record<string, { date: string; label: string }>> = {
  // https://store.steampowered.com/app/1846700/Witchbrook/
  witchbrook: { date: "2027-01-28", label: "January 28, 2027" },
};

function waitForRelease(slug: string, systems: Record<IntegrationSystem, IntegrationEntry>, today: string) {
  const release = Object.hasOwn(UNRELEASED, slug) ? UNRELEASED[slug] : undefined;
  if (!release || today >= release.date) return;
  for (const system of ["cloudSaves", "controls", "campaigns"] as const) {
    if (systems[system].status !== "todo") continue;
    systems[system] = { ...e("na", `Not out yet. Check again after the release on ${release.label}.`, "Release date"),
      notOffered: `The game's release on ${release.label}.` };
  }
}

export function computeGameIntegrations(input: IntegrationInput, reg: RegistryLookups, today = new Date().toISOString().slice(0, 10)): GameIntegrationReport {
  const { game, modCount } = input;
  const editions = input.editions.filter((ed) => ed.status !== "archived");
  const slug = game.slug;
  const tagText = [...(game.tags ?? []), ...(game.features ?? [])].join(" | ");
  const partyCheck = catalogParty(game, input.partyEditions ?? editions);
  const multiplayer = partyCheck.multiplayer;
  const desktop = isDesktopInstallGame(game);
  const adapter = reg.adapter(slug);
  const enhancements = deriveGameEnhancements({ game: { ...game, partyLaunchable: partyCheck.launchable }, editions, controlProfiles: input.controlProfiles });
  const enhancementKeys = new Set(enhancements.map((x) => x.key));
  const systems = {} as Record<IntegrationSystem, IntegrationEntry>;

  // Basics
  const missingBasics = [
    !game.tagline?.trim() && "tagline",
    !game.description?.trim() && "description",
    !game.developerSlug && "developer",
    !(game.platforms ?? []).length && "platforms",
    !(game.sizeMB > 0) && desktop && "size",
    !(game.genres ?? []).length && "genres",
  ].filter(Boolean) as string[];
  systems.basics = missingBasics.length
    ? e("todo", `Missing ${missingBasics.join(", ")}`, "catalog fields")
    : e("live", "Title, tagline, description, developer, platforms and size set", "catalog fields");

  // A repository handoff is useful for following the author, but it is
  // not a Windows release. Re-evaluate automatically on a recipe change.
  const gradiusSource = slug === "gradius" &&
    game.launcherInstall?.kind === "external" &&
    game.launcherInstall.url === "https://github.com/luisfae/GradiusRemake";
  // A single Media check owns the base game and its edition previews.
  const media = mediaRows(game, editions);
  const shots = media[0].count;
  systems.media = media[0].coverIssue
    ? e("todo", media[0].coverIssue, "coverImage")
    : shots < 3
      ? e("todo", `Cover set, ${shots} screenshot${shots === 1 ? "" : "s"} (want 3+)`, "screenshots")
      : e("live", `Cover, ${shots} screenshots${game.videos?.length ? `, ${game.videos.length} video${game.videos.length === 1 ? "" : "s"}` : ""}`, "coverImage / screenshots");

  if (gradiusSource && systems.media.status === "todo") {
    systems.media = { ...e("na", "Nothing to show yet. Waiting for cover and gameplay captures of the luisfae project. Original NES footage and other remakes do not match.", "coverImage / screenshots"),
      notOffered: "Cover and gameplay captures from a playable build of the luisfae project." };
  }

  // Hardware
  const hw = game.hardwareRequirements as { min?: unknown; recommended?: unknown } | null | undefined;
  systems.hardware = !desktop
    ? e("na", "Not a desktop install")
    : hw?.min
      ? e("live", hw.recommended ? "Minimum and recommended specs" : "Minimum specs (no recommended tier)", "hardwareRequirements")
      : e("todo", "No structured hardware requirements", "hardwareRequirements");

  // One-click install, per platform
  const installPlatforms = checkInstallPlatforms(game, editions);
  if (game.status !== "published" && game.website?.startsWith("https://example.com/") &&
      game.githubRepo?.startsWith("example/")) {
    for (const route of installPlatforms) {
      if (route.status === "failed") {
        route.detail = "Test entry with placeholder website and repository. Review for deletion before adding an installer.";
      }
    }
  }
  if (gradiusSource) {
    for (const route of installPlatforms) {
      if (route.platform === "windows" && route.status === "todo") {
        route.status = "na";
        route.detail = "The developer supplies Godot source only. Wait for a Windows build before configuring install and detection.";
        route.notOffered = "A Windows build from the developer.";
      }
    }
  }
  if (!installPlatforms.length) {
    systems.install = e("todo", "No platforms listed", "platforms");
  } else {
    const status = worstStatus(installPlatforms.map((p) => p.status));
    const bad = installPlatforms.filter((p) => p.status !== "live");
    const byReason = new Map<string, string[]>();
    for (const route of bad) {
      const platforms = byReason.get(route.detail) ?? [];
      platforms.push(route.platform);
      byReason.set(route.detail, platforms);
    }
    const reasons = Array.from(byReason, ([detail, platforms]) => platforms.join(", ") + " · " + detail);
    systems.install = e(
      status,
      bad.length
        ? `${installPlatforms.length - bad.length} of ${installPlatforms.length} platforms configured · ${reasons.join(" / ")}`
        : installPlatforms.length === 1 && installPlatforms[0].locateOnly
          ? installPlatforms[0].detail
          : installPlatforms.every(p => p.locateOnly)
          ? "Publisher setup and Locate configured for all " + installPlatforms.length + " desktop platforms. Original media required."
          : `Install or play route configured for all ${installPlatforms.length} listed platform${installPlatforms.length === 1 ? "" : "s"}`,
      "launcherInstall / editions"
    );
    const waiting = installPlatforms.flatMap(p => p.notOffered ?? []);
    if (status === "na" && waiting.length) systems.install.notOffered = waiting.join(" ");
  }

  // Launch fixes
  systems.launchFixes = enhancementKeys.has("launch_fixes") || enhancementKeys.has("graphics_wrapper") || enhancementKeys.has("game_options")
    ? e("live", "Launch fixes or tweaks applied by the launcher", "launcherInstall.fixes")
    : e("na", desktop ? "None recorded" : "Not a desktop install");

  // Cloud saves
  // sources21-0.json traces classic Glest's New Game and BattleEnd flows.
  // The combined catalog title also names GAE, which has its own save system.
  const installer = game.launcherInstall;
  const arcadeBackup = enhancements.find(item => item.key === "cloud_saves" && item.archiveOnly);
  const classicGlest = slug === "glest-and-glest-advanced-engine" &&
    installer?.enabled && installer.kind === "direct-installer" &&
    installer.url === "https://sourceforge.net/projects/glest/files/glest%20installer%20win32/3.2.2/glest_3.2.2.exe/download" &&
    installer.exeHint === "glest.exe" && !installer.urlLinux && !installer.urlMac &&
    !installer.urlLinuxArm64 && !installer.urlMacX64 &&
    game.platforms?.length === 1 && game.platforms[0].toLowerCase() === "windows" &&
    editions.every(ed => ed.virtual);
  // Inspected VGX3 Windows package from VFS. Checkpoints keep a scene
  // transform for respawn. Do not treat Unity preferences as save files.
  const vfsCheckpoints = slug === "hand-to-hand-wizardry" &&
    installer?.enabled && installer.kind === "itch-zip" &&
    installer.url === "https://vfs-gdpg.itch.io/hand-to-hand-wizardry" &&
    installer.uploadId === "21108051" && game.platforms?.length === 1 &&
    game.platforms[0].toLowerCase() === "windows" && editions.every(ed => ed.virtual);
  const matchReview = editions.every(ed => ed.virtual) &&
    (!installer?.enabled || !installer.steamAppId || installer.steamAppId === game.steamAppId)
    ? matchSaveReview(slug, game.steamAppId) : null;
  const exclusion = vfsCheckpoints
    ? "VFS VGX3 Windows upload 21108051 uses session checkpoints. No durable campaign save identified for backup. Recheck other builds separately."
    : classicGlest
    ? "Classic Glest 3.2.2 ends each match at the results screen. There is no resumable match to sync. Glest Advanced Engine is a separate release."
    : matchReview ?? saveExclusion(slug);
  systems.cloudSaves = !desktop
    ? e("na", "Not a desktop install")
    : arcadeBackup
      ? e("live", arcadeBackup.detail.split("\n")[0] + " Native GOG save and in-game loading unverified.", "Managed RetroArch / Locate")
    : enhancementKeys.has("cloud_saves")
      ? e("live", slug==="resident-evil-containment" ? "Windows v1.3 only. Link a savedatN.dat file and restore separately to the same episode. In-game loading unverified."
        : slug==="poco" ? "Steam Windows folder picker available for recognized saves. Verify actual file names and in-game restore."
        : slug==="1942" ? "RetroDNA v1.0.4 high scores only. Link the writable ADF and restore to a separate disk copy."
        : slug==="blue-revolver-demo" ? "Windows demo 0.51 scoreboard only. Link save.lua and recover as a separate text file. In-game restore unverified."
        : slug==="marble-blast" ? "Gold scores only. Manual text merge on recovery."
        : slug==="wings-of-dawn" ? "EX17 campaign only. Keep the pilot and rename the exported file."
        : slug==="norco-act-one" ? "Manual backup of one selected demo slot. Shares storage with the full game."
        : ["minecraft","gemrb","veloren","dont-starve-together"].includes(slug)
        ? "Link a local world or campaign folder. Recovery creates a separate copy. In-game restores remain unverified."
        : slug === "castlevania-revamped"
        ? "Windows file picker. Original Simon saves recover on the same PC only. Recovery exports a separate copy."
        : slug === "unfortunate-spacemen"
          ? "Windows file picker for a matching SteamID64 progression slot. Steam manages XP and rank. Verify the installed file format."
          : "Save location known; launcher backs saves up", "fixes.saves / launcher saveLocations")
      : exclusion
        ? e("na", exclusion, "cloud-save-rollout-inventory")
        : e("todo", saveReviewNote(slug), "fixes.saves");

  // Controls. Documented bindings alone are not a controller answer: most
  // control batches recorded only the keyboard scheme, which used to show
  // green here while the launcher had no idea whether a pad works.
  const controller = supportsController(game);
  const controllerAnswered = typeof game.hasControllerSupport === "boolean" ||
    (game.controls?.schemes ?? []).some((s) => s?.scheme === "controller" && typeof s.supported === "boolean");
  const pad = game.controls?.schemes?.find(s => s?.scheme === "controller");
  const usable = game.controls?.schemes?.some(s => s?.supported !== false &&
    s?.bindings?.some(b => b?.action?.trim() && b.input?.trim()));
  const mapped = (input.controlProfiles?.base || input.controlProfiles?.editionSlugs.includes("official")) &&
    enhancementKeys.has("controller_profile");
  const needsMapping = /playbound controls/i.test([pad?.sourceLabel, pad?.notes].join(" "));
  const autoConfig = enhancementKeys.has("controller_autoconfig") ? ", controller auto-config" : "";
  if (!usable) {
    systems.controls = e("todo", "Document gameplay bindings", "controls");
  } else if (mapped) {
    systems.controls = e("live", "PlayBound Controls mapping available on Windows via keyboard and mouse.", "ControlProfile");
  } else if (game.controls?.guideMode === "manual" && game.controls.manualLayout?.some(b => b.input && b.action)) {
    systems.controls = e("live", "Keyboard controls and manual remapping guide. No automatic gamepad mapping.", "controls / manualLayout");
  } else if (["flightstick", "wheel", "touch", "vr"].includes(game.controls?.guideMode || "") ||
    (!controller && !pad?.supported && game.controls?.schemes.some(s => s.scheme === "vr" && s.supported))) {
    const device = game.controls?.guideMode || "vr";
    const documented = game.controls?.schemes.some(s => s.scheme === device && s.supported && s.bindings?.some(b => b.action && b.input));
    systems.controls = documented
      ? e("live", "Device guide: " + device + ". Separate from gamepad support.", "controls")
      : e("todo", "Document " + device + " bindings", "controls");
  } else if (needsMapping) {
    systems.controls = e("todo", "Guide references PlayBound Controls but no live mapping is available", "ControlProfile");
  } else if (controller || pad?.supported) {
    const documented = pad?.supported && pad.bindings?.some(b => b?.action?.trim() && b.input?.trim());
    systems.controls = !documented
      ? e("todo", "Controller support claimed without gamepad bindings or a live mapping", "controls")
      : game.hasControllerSupport === false
        ? e("todo", "Controller guide conflicts with the game support flag", "controls")
        : e("live", (pad.layout || "Gamepad bindings documented") + autoConfig + (pad.notes ? ". " + pad.notes : ""), "controls");
  } else {
    systems.controls = controllerAnswered
      ? e("live", "Bindings documented, no native controller support", "controls / hasControllerSupport")
      : e("todo", "Bindings documented, controller support not recorded", "hasControllerSupport");
  }

  const needsGuide = editions.filter(ed => !ed.virtual && ed.hasControllerSupport === true &&
    ((!controller && !input.controlProfiles?.base) || (!input.controlProfiles?.base && !pad?.supported) || (slug === "resident-evil" && !["official", "base"].includes(ed.slug)) ||
      (slug === "simcity-2000" && ed.slug === "opensc2k") || (slug === "minecraft" && ["java", "minecraft-java"].includes(ed.slug))) &&
    !input.controlProfiles?.editionSlugs.includes(ed.slug));
  const missing = needsGuide.filter(ed=>!editionGuide(slug,ed,game.platforms));
  if (needsGuide.length && !missing.length && systems.controls.status === "live") {
    systems.controls = e("live", [systems.controls.detail, ...needsGuide.map(ed=>editionGuide(slug,ed,game.platforms)?.title)].join(" · "), "controls / edition guide");
  }
  if (missing.length && systems.controls.status === "live") {
    systems.controls = e("todo", "Check edition controller support for " + missing.map(ed =>
      [ed.name, ed.detectedVersion || ed.installConfig?.playbound_installer?.versionLabel || ed.version || "Build unknown",
        (ed.platforms?.length ? ed.platforms : game.platforms)?.join(", ") || "Platforms unknown"].join(" · ")).join(" / "), "editions");
  }

  const listing = game.controls?.unlistedControllerSource;
  if (systems.controls.status === "todo" && !controller && !controllerAnswered && listing?.startsWith("https://")) {
    const detail = hasControls(game.controls)
      ? "Bindings documented. Native controller support is unlisted and unverified."
      : "Native controller support is unlisted. Default gameplay bindings still need verification.";
    systems.controls = e("blocked", detail, listing);
  }

  const couch = reg.canUseCouch(slug);
  // Multiplayer type
  if (couch && !adapter.registered) {
    systems.multiplayer = e("live", "Shared screen via PlayBound Connect", "couchGames");
  } else if (!multiplayer && !adapter.registered) {
    systems.multiplayer = e("na", "Single-player", "features / tags");
  } else if (adapter.registered) {
    systems.multiplayer = e("live", `Adapter: ${adapter.adapterType}`, "MULTIPLAYER_ADAPTERS (code)");
  } else {
    systems.multiplayer = e("todo", "Multiplayer game with no adapter; treated as official online", "MULTIPLAYER_ADAPTERS (code)");
  }
  const managed = adapter.registered && adapter.adapterType !== "official";

  // Party
  systems.party = e(partyCheck.launchable ? "live"
    : partyCheck.state === "disabled" || partyCheck.state === "conflict" ? "blocked"
    : partyCheck.state === "missing" ? "todo" : "na", partyCheck.detail + " · " +
      (hasServerBrowser(slug) ? "Public server directory" :
        isSingleMasterGame(slug) ? "Single lobby or shard" : "No public server directory"),
    "Party eligibility and directory registry");

  // LAN
  if (adapter.adapterType === "virtual-lan" || adapter.optionalLan) {
    systems.lan = e("live", "Virtual LAN over Connect", "MULTIPLAYER_ADAPTERS.virtualLan (code)");
  } else if (LAN_TAGS.test(tagText) && !managed) {
    systems.lan = e("todo", "Tagged LAN, but no virtual LAN wiring", "tags");
  } else {
    systems.lan = e("na", managed ? `Covered by ${adapter.adapterType}` : "No LAN mode");
  }

  // Couch
  systems.couch = couch
    ? e("live", "Couch streaming through Connect", "hostModes couch sets (code)")
    : COUCH_TAGS.test(tagText)
      ? e("todo", "Has local multiplayer, couch streaming not enabled", "tags")
      : e("na", "No local multiplayer");

  // Dedicated server
  const dedicated = slug === "battlefield-1943" && editions.some(ed => ed.gameSlug === slug && ed.slug === "reborn")
    ? reg.dedicatedServer(slug, "reborn") : reg.dedicatedServer(slug);
  const pending = reg.pendingDedicated(slug);
  // Classic Quake II uses q2ded. Enhanced and RTX do not speak that protocol.
  const original = slug === "quake-ii-enhanced" && editions.some(ed => ed.slug === "original" && ed.gameSlug === slug)
    ? reg.dedicatedServer(slug, "original") : null;
  if ((dedicated??original)?.protectedPorts===false) {
    systems.dedicatedServer=e("blocked","Define and validate a network profile for each public game port before hosting.","room-ports.json");
  } else if (dedicated) {
    systems.dedicatedServer = e("live", `PlayBound server on ${dedicated.protocol.toUpperCase()} ${dedicated.port}${reg.savedWorlds(slug) ? ", saved worlds" : ""}`, "HOSTABLE_GAMES (code)");
  } else if (pending) {
    systems.dedicatedServer = e("blocked", pending, "PENDING_DEDICATED_GAMES (code)");
  } else if (original) {
    systems.dedicatedServer = e("live", `Original edition only on ${original.protocol.toUpperCase()} ${original.port}. Enhanced and RTX clients cannot join this server.`, "Original edition / getPartyHostableGame");
  } else if (adapter.registered && adapter.adapterType === "official" && isNonDedicatedCatalogGame(slug) &&
      ["dragons-dogma-online", "final-fantasy-xi", "star-wars-galaxies"].includes(slug)) {
    systems.dedicatedServer = e("na", adapter.notes ?? "This catalog client joins a community-operated world through its own launcher.", "Official adapter / nonDedicatedCatalog");
  } else if (adapter.registered && adapter.adapterType === "direct-ip" && slug === "starcraft" && isNonDedicatedCatalogGame(slug)) {
    systems.dedicatedServer = e("na", "StarCraft uses peer-hosted matches over LAN or Battle.net. A match does not require a PlayBound rental.", "StarCraft adapter / nonDedicatedCatalog");
  } else if (adapter.registered && adapter.adapterType === "official" &&
      ["hawken-hawkening", "planetside-2", "project-celeste", "pokemon-blaze-online", "pokemmo"].includes(slug) &&
      isNonDedicatedCatalogGame(slug)) {
    systems.dedicatedServer = e("na", "Players join the operator's service. No rentable server package for this client.", "Official adapter / nonDedicatedCatalog");
  } else if (slug === "risk-of-rain-2" && isNonDedicatedCatalogGame(slug)) {
    // dailyInstallationUpdates.js watches this depot and reports new files for review.
    systems.dedicatedServer = e("na", "The publisher's Steam server tool has no files to download. Players host their own lobby. The daily release check watches for new files.", "https://steamdb.info/app/1180760/depots/");
  } else if (adapter.registered && isNonDedicatedCatalogGame(slug) && slug==="marathon-2" && adapter.adapterType==="direct-ip") {
    systems.dedicatedServer = e("na", "A player gathers the match. An Aleph One hub relays traffic and cannot start an unattended match.", "https://alephone.lhowon.org/");
  } else if (adapter.registered && isNonDedicatedCatalogGame(slug) && slug==="beyond-all-reason" && adapter.adapterType==="official") {
    systems.dedicatedServer = e("na", "The supported lobby allocates its own battle servers. Join an empty battle together and lock it after everyone arrives.", "https://www.beyondallreason.info/faq/can-i-host-a-server-by-myself");
  } else if (slug === "zero-k" && isNonDedicatedCatalogGame(slug) && adapter.registered &&
      adapter.adapterType === "official" && !adapter.optionalLan && !input.hasServerOption) {
    systems.dedicatedServer = e("na", "Join the same battle in Zero-K’s lobby or use Host Game to create a private room. This route uses Zero-K’s own servers.", "https://zero-k.info/mediawiki/Game_Lobby");
  } else if (adapter.adapterType === "managed-server" || DEDICATED_TAGS.test(tagText)) {
    const remaining: Record<string, string> = {
      "marathon-2": "Aleph One offers a standalone network hub. A player must still gather the game. Verify hub selection, session ownership and party joins before offering this as hosting.",
      "zero-k": "The standalone engine requires a battle script. Wire the lobby, match settings, game and map revisions before starting a room.",
      "beyond-all-reason": "The current party flow uses a custom battle. Verify a compatible lobby host, engine, game and map set for managed battles.",
    };
    systems.dedicatedServer = e("todo", remaining[slug] ?? "Has a dedicated server, not hosted by PlayBound", "tags / adapter");
  } else {
    systems.dedicatedServer = e("na", multiplayer ? "No dedicated server binary known" : "Single-player");
  }

  // Review each distinct server recipe, including edition-only hosting.
  const botRecipes = new Set<string>();
  const baseRecipe = trialFor(slug)?.slug ?? dedicated?.recipeSlug ?? original?.recipeSlug;
  if (baseRecipe || systems.dedicatedServer.status !== "na") botRecipes.add(baseRecipe ?? slug);
  for (const ed of editions) {
    if (ed.gameSlug !== slug) continue;
    const recipe = trialFor(slug, ed.slug)?.slug ?? reg.dedicatedServer(slug, ed.slug)?.recipeSlug;
    if (recipe) botRecipes.add(recipe);
  }
  const reviews = [...botRecipes].map(recipe => ({ recipe, ...serverBots(recipe) }));
  systems.serverBots = reviews.length ? e(
    reviews.some(item => item.kind === "review") ? "todo" : reviews.some(item => item.kind === "fill") ? "live" : "na",
    reviews.map(item => item.recipe + " — " + item.detail).join(" "), "communityBots.json"
  ) : e("na", "No dedicated server");

  // Transport makes a game worth reviewing. Only accepted chapter results verify it.
  const routes = new Set<string>();
  if (botRecipes.size || input.hasServerOption) routes.add("Dedicated");
  if (adapter.registered && ["direct-ip", "virtual-lan"].includes(adapter.adapterType)) routes.add("Direct IP / LAN");
  if (adapter.registered && ["official", "playbound-native"].includes(adapter.adapterType)) {
    // A shared-screen adapter can carry local setup prompts. Keep the
    // result review open without suggesting it provides an online lobby.
    const shared = adapter.adapterType === "official" && couch &&
      game.integrations?.originalMultiplayer === "local" && game.integrations.couch?.mode === "local";
    routes.add(shared ? "Shared screen" : "Online");
  }
  function reviewTransport(text: string, mp: boolean, local: boolean) {
    if (/direct[- ]?ip|\blan\b/i.test(text)) routes.add("Direct IP / LAN");
    if (DEDICATED_TAGS.test(text)) routes.add("Dedicated");
    if (/\bonline\b|matchmaking|\bmmo|server browser|cross[- ]?play/i.test(text) ||
        (mp && !local && !COUCH_TAGS.test(text) && !routes.size)) routes.add("Online");
  }
  reviewTransport(tagText, multiplayer, couch);
  // Retired aliases redirecting to the base game cannot start another
  // session. Their old tags must not turn an invitation into a host route.
  // Keep hidden but playable builds and actual host inventory in scope.
  const campaignEditions = editions.filter(ed => ed.gameSlug === slug && !retiredSteamMirror(game, ed));
  for (const ed of campaignEditions) {
    reviewTransport([...(ed.features ?? []), ...(ed.tags ?? [])].join(" | "), supportsMultiplayer(ed), false);
  }
  systems.campaigns = input.campaign ?? (routes.size
    ? e("todo", [...routes].join(", ") + " · Check for repeatable objectives and teams. Verify a trusted API, log or replay reports match ID, map, players, bots, finish time and winner or draw.", "Campaign setup")
    : e("na", "No network multiplayer route for campaigns"));

  // Browser-only games launch the website, even when a superseded desktop
  // recipe remains in storage. Mirror the actual destination, not the recipe.
  const browserOnly = game.launchMethods?.includes("browser") && !game.launchMethods.includes("install");
  const otherReleases = campaignEditions.filter(ed => !ed.virtual &&
    !mirrorsBaseLaunch(game, ed, !!browserOnly));
  const campaignRelease = !reviewedCampaignEditions(slug, otherReleases, game.platforms ?? [], partyCheck.state === "together")
    ? undefined
    : browserOnly ? game.website : game.launcherInstall?.enabled ? game.launcherInstall : undefined;
  const officialSteps = adapter.registered && adapter.adapterType === "official" && !adapter.optionalLan
    ? adapter.partySteps : undefined;
  const partyEvidence = !input.campaign && !input.hasServerOption && systems.dedicatedServer.status === "na"
    ? reviewedPartyEvidence({ game, editions: otherReleases, adapter, party: partyCheck, routes }, systems.campaigns)
    : undefined;
  const clientInspection = !input.campaign && input.hasServerOption === false && !botRecipes.size &&
    systems.dedicatedServer.status === "na" && systems.campaigns.status === "todo" && !partyEvidence
    ? inspectPartyClients({ game, editions: campaignEditions.filter(ed => !ed.virtual), adapter, party: partyCheck, routes })
    : undefined;
  const evidence = partyEvidence ?? matchedClientReview(slug, clientInspection, routes, systems.campaigns);
  systems.campaigns = reviewEntry(slug, systems.campaigns, campaignRelease, officialSteps, evidence);

  // Player counter
  // A browser link or store page cannot report a running process.
  const recipe = game.launcherInstall;
  // The presence pipeline tracks actual gameplay in solo sessions too.
  // Keep the reviewed client requirement even for titles with a Steam ID.
  const verifiedClient = desktop && windowsGameplayClients(slug)?.length &&
    installPlatforms.some(p => p.platform === "windows" && p.status === "live" && (
      (recipe?.enabled && p.source === "launcherInstall") ||
      (p.source === "edition installConfig" && (slug === "valorant" || slug === "dragons-dogma-online"))
    ));
  // Hosted rooms with a public count are answered first below. Private party
  // rooms have none, so those games still rely on launcher sessions.
  const launcherCounter = desktop && multiplayer && !game.steamAppId &&
    recipe?.enabled && recipe.kind !== "external" &&
    (recipe.exeHint?.trim() || recipe.knownExePaths?.some(path => path.trim())) &&
    installPlatforms.some(p => p.status === "live" && p.source === "launcherInstall" &&
      ["windows", "macos", "linux"].includes(p.platform));
  systems.playerCounter = reg.hasPlayerCounter(slug)
    ? e("live", "Live player count", "servers/registry.ts (code)")
    : dedicated && hasHostedOccupancy(slug)
      ? e("live", "Reported occupancy on public PlayBound rooms only. No global count.", "communityHosting/playerQuery")
    : desktop && gogPresenceProduct(slug, recipe) && installPlatforms.some(p => p.platform === "windows" && p.status === "live")
      ? e("live", "Signed-in Windows launcher sessions matching the GOG product manifest and running primary game process only.", "Presence / GOG play task")
    : verifiedClient
      ? e("live", (slug === "minecraft" ? "Bedrock only. " : "") + "PlayBound launcher only. Signed-in Windows players running a recognized game executable. No server occupancy or global count.", "Presence / gameplayClients")
    : launcherCounter
      ? e("live", "PlayBound launcher only. Counts signed-in players with a recent gameplay heartbeat. No global count.", "Presence / liveActivity")
    : hasInternalCheckins(slug, game.status) && systems.install.status === "live"
      ? e("live", "Admin-only voluntary check-ins during internal play sessions. No public count, Steam total or automatic tracking.", "GameCheckin / admin status")
    : hasCheckins(slug) && ["published", "ready", "testing"].includes(game.status ?? "") && systems.install.status === "live"
      ? e("live", (game.status === "published" ? "" : "Private tester preview. ") + "Voluntary PlayBound player check-ins over the past 15 minutes. No automatic telemetry or global count.", "GameCheckin")
    : game.steamAppId
      ? e("todo", `Steam app ${game.steamAppId} has no counter yet`, "steamAppId")
      : multiplayer
        ? e("todo", "No player count source", "servers/registry.ts (code)")
        : e("na", "No public player count source");

  // Editions and mods
  const reviewedEditions = reviewGameEditions(slug, editions, game.platforms ?? []);
  systems.editions = reviewedEditions.status;
  systems.mods = modCount > 0
    ? e("live", `${modCount} mod${modCount === 1 ? "" : "s"}`, "mods")
    : e("na", "No mods", "mods");

  // Editorial
  const readiness = editorialReadiness(ensureDerivedGameFields(game));
  systems.editorial = readiness.missing.length
    ? e("todo", `Missing ${readiness.missing.join(", ")}`, "editorial fields")
    : e("live", `Complete (${words(game.longDescription)} word long description)`, "editorial fields");

  // Retain the legacy score for comparison. Only independently reviewed
  // gameplay evidence can confirm a session in the evidence view.
  systems.tested = e(
    "live",
    "Legacy checklist. No session confirmed by this field. See gameplay evidence.",
    "legacy checklist"
  );

  // Soundtrack
  systems.soundtrack = game.soundtrack?.links?.length
    ? e("live", `${game.soundtrack.links.length} soundtrack link${game.soundtrack.links.length === 1 ? "" : "s"}`, "soundtrack")
    : game.soundtrack?.composers?.some(name => name.trim()) || game.soundtrack?.summary?.trim()
      ? e("live", "Soundtrack information recorded without a listening link", "soundtrack")
      : e("na", "No soundtrack information recorded", "soundtrack");

  // Discord
  systems.discord = game.communityLinks?.officialDiscord?.inviteUrl
    ? e("live", "Official Discord linked", "communityLinks.officialDiscord")
    : e("na", "No official Discord recorded", "communityLinks.officialDiscord");

  // The add-game pipeline records what it could not finish or what broke.
  // Those outcomes are not visible in the config, so they override.
  const stored: Partial<Record<IntegrationSystem, { status: IntegrationEntry["status"]; detail: string }>> = game.integrations?.status ?? {};
  for (const system of INTEGRATION_SYSTEMS) {
    const entry = stored[system];
    const followUp = entry && liveCheck(slug, system, entry, systems,
      partyCheck.launchable && partyCheck.modes.includes("self") && !!game.integrations?.multiplayer?.virtualLan?.baseOnly);
    if (followUp) {
      systems[system] = followUp;
      continue;
    }
    // Every game without a verified result reader is open work. An older note adds detail, not a second state.
    if (system === "campaigns" && entry?.status === "blocked" && systems.campaigns.status === "todo") {
      systems.campaigns.detail += " " + entry.detail;
      continue;
    }
    // Pipeline history can explain a discrepancy but cannot grant or revoke a party launch.
    if (system === "party" && entry && ["failed", "blocked", "running"].includes(entry.status)) {
      systems.party.detail += " Pipeline " + entry.status + " · " + entry.detail;
      continue;
    }
    if (entry && (entry.status === "failed" || entry.status === "blocked" || entry.status === "running")) {
      systems[system] = e(entry.status, entry.detail, "pipeline");
    }
  }
  const cfg = game.integrations;
  if (cfg) {
    const catalogSourced: Partial<Record<IntegrationSystem, unknown>> = {
      multiplayer: cfg.multiplayer,
      lan: cfg.multiplayer?.virtualLan,
      couch: cfg.couch,
      dedicatedServer: cfg.dedicatedServer ?? cfg.dedicatedServerPending,
      playerCounter: cfg.playerCounter,
    };
    for (const [system, value] of Object.entries(catalogSourced) as Array<[IntegrationSystem, unknown]>) {
      if (value && systems[system].source !== "pipeline") systems[system] = { ...systems[system], source: "catalog integrations" };
    }
  }

  waitForRelease(slug, systems, today);
  const done = INTEGRATION_SYSTEMS.filter((s) => isDoneStatus(systems[s].status)).length;
  return {
    slug,
    title: game.title,
    catalogStatus: game.status ?? "published",
    partyCheck,
    clientInspection: systems.campaigns.status === "todo" ? clientInspection : undefined,
    systems,
    campaignReview: campaignReview(slug, systems.campaigns, campaignRelease, officialSteps, evidence),
    editionIssues: reviewedEditions.editionIssues,
    media,
    artworkReview: media.flatMap((row, index) => row.gaps.map(gap => index ? row.name + " · " + gap : gap)),
    experience: reviewExperience({
      systems, desktop, multiplayer, windows: installPlatforms.some(p=>p.platform==="windows"),
      store: Boolean(game.steamAppId || recipe?.steamAppId || reviewedEditions.hasStore), client: Boolean(verifiedClient),
      hasArt: Boolean(!media[0].coverIssue || game.linkedArt?.wide || shots),
      options: enhancementKeys.has("hardware_defaults") || enhancementKeys.has("graphics_wrapper") || enhancementKeys.has("game_options"),
      pulse: enhancements.find(item => item.key === "pulse"),
      editionGaps: reviewedEditions.gaps,
    }),
    installPlatforms,
    done,
    total: INTEGRATION_SYSTEMS.length,
  };
}
