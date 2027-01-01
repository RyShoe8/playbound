const { app, BrowserWindow, globalShortcut, ipcMain, shell, dialog, Tray, Menu, nativeImage, screen, safeStorage, session, Notification, powerMonitor, desktopCapturer } = require("electron");

// GPU Acceleration & Rendering Switches for silky-smooth scrolling on all hardware
app.commandLine.appendSwitch("enable-gpu-rasterization");
app.commandLine.appendSwitch("enable-zero-copy");
app.commandLine.appendSwitch("ignore-gpu-blocklist");
app.commandLine.appendSwitch("enable-accelerated-2d-canvas");
app.commandLine.appendSwitch("enable-features", "VaapiVideoDecoder,CanvasOopRasterization,SmoothScrolling");
// Set disk cache to 256MB so cover images and assets are cached permanently on disk
app.commandLine.appendSwitch("disk-cache-size", "268435456");
// HTTPS playbound.club → LAN host WebRTC: Chromium PNA otherwise blocks host candidates.
app.commandLine.appendSwitch(
  "disable-features",
  // WebRtcHideLocalIpsWithMdns: both ends of Remote Play / Connect are launcher
  // windows, and Chromium's random ".local" candidate names routinely fail to
  // resolve between two PCs, leaving ICE stuck on "checking" with no video.
  "PrivateNetworkAccessSendPreflights,PrivateNetworkAccessRespectPreflightResults,BlockInsecurePrivateNetworkRequests,WebRtcHideLocalIpsWithMdns"
);

const sourceBuilds = require("./services/sourceBuilds");
const { browserPlayUrl } = require("./services/webPages");
const baseballNine = require("./services/baseballNine");
const starcraftLutris = require("./services/starcraftLutris");
const { selectDownloadUrl, selectedDownloadMd5, isPortableArchive, steamStoreRoute } = require("./services/downloadSelection");
const { sourceForgeRedirect } = require("./services/sourceForgeDownload");
const flatpakInstall = require("./services/flatpakInstall");
const { exec, execFile, execFileSync } = require("child_process");
const { spawn } = require("./services/crashDiagnostics");
const crypto = require("crypto");
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const net = require("net");
const os = require("os");
const bundledCatalog = require("./catalog");
const { findInstalledExecutable, windowsDiscoveryRoots } = require("./services/postInstallerDiscovery");
const { localCoopPlayerCapacity } = require("./services/couch/localCoop");
const { createTelemetry } = require("./telemetry");
const { checkWithHandledDownload, safeUpdateError, isUpdateNetworkError } = require("./services/main/updateDownload");
const { createRemotePlayHealth, confirmRemotePlaySession } = require("./services/main/remotePlayHealth");
const { cleanDeviceName, adoptedDeviceName } = require("./services/deviceName");
const { resolveGmdxDownload, verifyGmdxInstaller } = require("./services/gmdxInstaller");
const Platform = require("./platform");
const GameLauncher = require("./services/GameLauncher");
const { classifyLaunchFailure } = require("./services/classifyLaunchFailure");
const editionLifecycle = require("./services/editionLifecycle");
const { duneLegacyHasPakData } = require("./services/duneLegacyData");
const { createManagedJava } = require("./services/ManagedJava");
const { createLocalServers } = require("./services/localServer");
const { createTransferMeter } = require("./services/transferMeter");
const { writeDownloadBody } = require("./services/downloadBody");
const { toQueueSnapshot } = require("./services/installQueueView");
const { updateInstallProgress } = require("./services/installProgress");
const { chooseExeFromListing, isUninstallerExe, isInstallerExe, normalizeExeHint } = require("./services/exeCandidates");
const { catalogTitleKeys, storeRecordMatchesEntry } = require("./services/catalogStoreMatch");
/** The catalog's exe hint as file names, even where it was saved as a pattern. */
const entryExeHint = (entry) => normalizeExeHint(entry?.exeHint);
const {
  isDarkModSlug,
  isTdmInstallerBasename,
  tdmInstallerLaunchSpec,
  tdmInstallerPollMaxMs,
} = require("./services/tdmInstall");
const { isUnknownHorizonsSlug } = require("./services/unknownHorizonsLaunch");
const { createManagedDosBox } = require("./services/ManagedDosBox");
const { createManagedDotNet, requiredDotNetMajor } = require("./services/ManagedDotNet");
const { createDirectDrawWrapper } = require("./services/directDrawWrapper");
const { createManagedRetroArch } = require("./services/ManagedRetroArch");
const { createSteamCmdInstaller } = require("./services/steamCmd");
const { markSteamCopy, steamCopyAppId, steamAppState, steamRuntimeForLaunch, steamAppIdFromLibraryPath, steamInstallPlan, steamSetupPrompt } = require("./services/steamPrerequisites");
const steamEditions = require("./services/steamEditions");
const { createSaveData } = require("./services/SaveData");
const saveLocations = require("./services/saveLocations");
const { hasManifest, hasRollbackRoom, mergeModFiles, modUpdateAction, normalizedVersion, restoreModFiles, shouldUpdateEdition, snapshotModFiles } = require("./services/autoUpdate");
const controllerProfiles = require("./services/controllerProfiles");
const launchFixes = require("./services/launchFixes");
const catalogFixes = require("./services/launchFixes/catalogFixes");
const sourceSdkMod = require("./services/launchFixes/sourceSdkMod");
const gameControllerConfig = require("./services/gameControllerConfig");
const deviceControllerStorage = require("./services/deviceControllerStorage");
const { createCloudSaves } = require("./services/CloudSaves");
const { createSettings } = require("./services/settings");
const { createSecurity } = require("./services/security");
const { resolveGameJoltBuild } = require("./services/gameJoltBuild");
const { isLostAlphaElevatedLaunch, isXrEngineLaunch } = require("./services/xrEngineLaunch");
const { createDeepLinks } = require("./services/deepLinks");
const { withOutboundUtm } = require("./utm");
const {
  OPENCIV3_SLUG,
  ensureDefaultDisplaySettings,
  readDisplaySettings,
  writeDisplaySettings,
  resolveGameDir,
} = require("./openciv3Display");
const {
  GES_SLUG,
  preflightGoldeneye,
  preferSteamLaunch,
  isGoldenEyeInstaller,
  unpackGoldenEyeSource,
} = require("./services/goldeneyeSource");
const { prepareOpenRaNetwork, isOpenRaFamily } = require("./services/openraNat");
const portMapping = require("./services/portMapping");
const { ensureOpenTtdClientName } = require("./services/openTtdPlayerName");
const {
  autoConfigureGamePlayerName,
  defaultServerName,
  getPlayerNameLaunchArgs,
  getServerNameLaunchArgs,
  readTes3mpClientName,
  sanitizePlayerName,
} = require("./services/gamePlayerName");
const playboundGameToken = require("./services/playboundGameToken");
const { mergeCatalogEntry, reconcileCatalog, startupCatalog } = require("./services/catalogMerge");
const virtualLan = require("./services/virtualLan");
const {
  firstRunnableOnPlatform,
  isLegacyDosExecutable,
  preferRunnableExecutable,
  shouldLaunchThroughDosBox,
  dosExecutableMessage,
} = require("./services/executableFormat");
const {
  detectAvailableRunners,
  resolveDefaultRunner,
  buildRunnerLaunchSpec,
  requiresCompatibilityRunner,
  getGamePrefixDirectory,
} = require("./services/CompatibilityRunner");
const {
  clientConnectArgs,
  arbiterLaunchArgs,
  hasArbiterLaunch,
  hasClientConnectArgs,
  isSymmetricPeerGame,
  joinsFromInGameMenu,
  applyConnectTemplates,
  staticLaunchArgs,
  defaultGamePort,
  defaultGameProtocol,
} = require("./services/connectArgs");
const { createHostService } = require("./services/couch/hostService");
const { ensureVigem, probeProvider, setDriverPrompt } = require("./services/couch/ensureVigem");
const { createBrandedPrompt } = require("./services/brandedPrompt");
const { componentForRuntimeName, promptComponent, firstRunComponents } = require("./services/setupComponents");
const openMwConfig = require("./services/openMwConfig");
const openMwPacks = require("./services/openMwPacks");
const daggerfallData = require("./services/daggerfallData");
const editionGate = require("./services/editionGate");
const daggerfallBaseFirst = require("./services/daggerfallBaseFirst");
const gamepadBridge = require("./services/gamepadBridge");
const { resolveControlsForGame, resolveQuitHint } = require("./services/gameControls");
const { setOpenInside, CATALOG_LIVE_STATS_TTL_MS, CATALOG_TTL_MS, DEFAULT_API_BASE, DEFAULT_EDITION_SLUG, DEFAULT_GAMES_DIR, INSTALLED_SLUG_ALIASES, PROTOCOL, UPDATER_FEED_URL, apiFetch, assertDownloadUrl, assertOpenExternalUrl, catalogEntryFromEdition, cloudSaves, collectHardwareProfile, configureYoutubeEmbedIdentity, editionInstallDir, ensureGameInstallRecord, ensureUnixExecutable, exeOnDisk, expandWinPath, extract7z, extractDmg, extractLinkHandoff, extractPkg, extractZip, fetchCatalogLiveStats, fetchControlProfile, fetchLauncherEditions, findExecutable, findInstallerInDir, findNamedPortableExe, findYSoccerOnlineJar, gamesRoot, getApiBase, getAvailableDiskSpace, getRemoteDeviceId, getRemoteDeviceName, httpStatusFromInstallError, installErrorCode, installQueue, isAllowedApiBase, launcherApiHeaders, launcherJson, listEditionEntries, listFixedDriveRoots, liveStatsDisk, loadCachedCatalog, loadCachedCatalogFile, loadSettings, loadState, normalizeFsPath, normalizeProcessImageName, parseDeepLink, pathUnderRoot, playableExePath, probeServerLatency, takeRollbackDir, setCarryPlayerFiles, promoteStagingDir, pullCompatibilityPreference, pushCompatibilityPreference, pushDiscoveryPreference, registerCatalogEntryHosts, registerDownloadHostFromUrl, rememberLocatedRoot, repairUnixExtractedBinaries, reportInstall, resolveDownload, resolveEditionForInstall, resolveEventMedia, resolveMediaUrl, resolvePlayerPictures, resolveModDownload, runLibrarySync, safeOpenExternal, saveCatalogCache, saveData, saveLiveStatsDiskCache, saveSettings, saveState, sevenZipBinary, shouldSkipScanDir, shouldSyncHardwareProfile, steamAppIdForEntry, stripRegQuotes, syncGameInstallSummary, uninstallExeCache, unpackNestedArchives, unwrapSingleRootDirectory, verifyChecksumMd5, verifyChecksumSha256, writeJarLauncher } = require("./services/main/core");
const { activityFor, createDiscordProfile } = require("./services/discordProfile");
const { ensureSteamRunning, isDiscordUrl, parseDiscordInviteCode, steamAppIdFor, steamBaseDir } = require("./services/main/steam");
const { epicStoreOpenUrl } = require("./services/epicLauncher");
const { SOLARUS_REPAIR_SLUGS, elevationRemembered, findDirContainingFile, flattenWadFiles, flightGearAddonLaunchArgs, isAuriePatched, isBaseGameReady, isExecutableLocked, isFlightGearAircraftMod, listUninstallRegistryDump, looksLikeElevationRefusal, maybeRepairWolfensteinEtInstall, maybeRepairZeldaMudoraInstall, modUsesUserDataFolder, persistEditionExe, prepareClassicDosInstall, rememberElevation, removeEditionModPatch, resolveInsideGameDir, resolveModTargetDir, runAuriePatcher } = require("./services/main/gameFixes");
const { clientTargets, confirmedStoreProcess, createStorePresence, gameImages, gameplayWindowPath, presenceGame, presenceFields } = require("./services/main/gameplayPresence");
const { hintProcessNames, isAnyImageRunning, killGameImageNames, killProcessesUnderDirs, probeImagesRunning, setLocalServerPids, saveContextFor: buildSaveContext, snapshotSavesAfterPlay } = require("./services/main/processes");
const { collectGameUninstallDirs, findUninstallerBinary, healFormerGamesDirsFromInstalls, isBaseGameInstallDir, isCatalogKnownInstallDir, isPlayBoundManagedInstallDir, isPlayBoundManagedModDir, isProtectedSaveDirectory, isUnsafeUninstallDir, listModSlugsForBaseGame, playBoundGamesRoots, rememberFormerGamesDir, removeDirWithRetries, removeFileWithRetries, resolveEditionUninstallDir, sameFsPath } = require("./services/main/uninstall");
const { MANUAL_DOWNLOAD_URL, UPDATE_FAILURE_LIMIT, clearStaleUpdaterCache, clearUpdateFailures, isCacheCorruptionError, manualDownloadMessage, recordUpdateFailure, updateBreakerTripped } = require("./services/main/updater");
const { localServers, reportSelfHostState, resolveLocalServerBinary, selfHostReconcilers, waitForLocalListener } = require("./services/main/localServers");
setLocalServerPids(() => [...localServers.running.values()].map((server) => server.child?.pid));
const { getTrayIcon, resolveAssetPath, testDeepLink } = require("./services/main/appShell");

/** Mutable catalog: bundled fallback, overlaid with cached/remote entries from the site API. */
let catalog = (() => {
  const { games: cached, trusted } = loadCachedCatalogFile();
  const games = startupCatalog({ cached, bundled: bundledCatalog, cachedIsTrusted: trusted });
  for (const entry of games) registerCatalogEntryHosts(entry);
  return games;
})();

/**
 * Slug index over the catalog.
 *
 * `catalogEntry(slug)` was written out at thirty-five call
 * sites, several of them on the install and play paths and inside IPC handlers
 * the renderer calls per card — each one a linear scan of every game in the
 * catalog to answer a question a Map answers outright.
 *
 * Built lazily and dropped whenever `catalog` is reassigned, which happens in
 * exactly two places: a remote refresh and ensureCatalogEntry merging one game
 * back in. Anything that assigns `catalog` must null this, which is what
 * setCatalog is for.
 */
let catalogIndex = null;
saveLocations.setCatalogResolver((slug, ctx) => catalogFixes.mergeFixes(catalogEntry(slug)?.fixes, ctx.editionFixes));

/** Replace the catalog and drop the stale index in one step. */
function setCatalog(next) {
  catalog = next;
  catalogIndex = null;
}

/**
 * The catalog's per-game fixes for an entry: the game's launcherInstall.fixes
 * with an edition's own fixes over them. See services/launchFixes/catalogFixes.js.
 */
function fixesForEntry(entry) {
  if (!entry?.slug) return null;
  const game = catalogEntry(entry.slug);
  return catalogFixes.mergeFixes(game?.fixes, entry !== game ? entry.fixes : null);
}

/** The catalog entry for a slug, or null. */
function catalogEntry(slug) {
  const key = String(slug || "");
  if (!key) return null;
  if (!catalogIndex) {
    catalogIndex = new Map();
    if (Array.isArray(catalog)) {
      for (const entry of catalog) {
        // Last wins, matching find()'s first-wins only when slugs are unique —
        // which they are, and catalogMerge is what keeps them that way.
        if (entry?.slug && !catalogIndex.has(entry.slug)) catalogIndex.set(entry.slug, entry);
      }
    }
  }
  return catalogIndex.get(key) || catalogIndex.get(INSTALLED_SLUG_ALIASES[key] || "") || null;
}

/** Lowercased title -> first catalog entry with that title. Dropped with catalogIndex. */
let catalogTitleIndex = null;
let catalogTitleIndexFor = null;

/** The first catalog entry whose title matches (case-insensitive), or null. */
function catalogEntryByTitle(title) {
  const key = String(title || "").toLowerCase();
  if (!key) return null;
  if (!catalogTitleIndex || catalogTitleIndexFor !== catalog) {
    catalogTitleIndex = new Map();
    catalogTitleIndexFor = catalog;
    if (Array.isArray(catalog)) {
      for (const entry of catalog) {
        const t = String(entry?.title || "").toLowerCase();
        if (t && !catalogTitleIndex.has(t)) catalogTitleIndex.set(t, entry);
      }
    }
  }
  return catalogTitleIndex.get(key) || null;
}

/**
 * Whether the Discord desktop app is installed.
 *
 * `discord://` is only worth handing to the
 * OS when something is registered to answer it, otherwise the user gets a "no
 * app associated with this link" dialog instead of their party's voice channel.
 * Cached — this cannot change while the launcher is running.
 */
let _discordInstalled = null;
function isDiscordInstalled() {
  if (_discordInstalled !== null) return _discordInstalled;
  _discordInstalled = false;
  try {
    if (process.platform === "win32") {
      const local = process.env.LOCALAPPDATA || "";
      // Discord, PTB and Canary all register the discord:// scheme.
      _discordInstalled = ["Discord", "DiscordPTB", "DiscordCanary"].some(
        (dir) => local && fs.existsSync(path.join(local, dir, "Update.exe"))
      );
    } else if (process.platform === "darwin") {
      _discordInstalled = [
        "/Applications/Discord.app",
        "/Applications/Discord PTB.app",
        "/Applications/Discord Canary.app",
      ].some((p) => fs.existsSync(p));
    } else {
      const home = process.env.HOME || "";
      _discordInstalled = [
        "/usr/bin/discord",
        "/usr/share/discord",
        "/snap/bin/discord",
        "/var/lib/flatpak/app/com.discordapp.Discord",
        path.join(home, ".local", "share", "flatpak", "app", "com.discordapp.Discord"),
      ].some((p) => p && fs.existsSync(p));
    }
  } catch {
    _discordInstalled = false;
  }
  return _discordInstalled;
}

/**
 * Every Steam library folder on this machine.
 *
 * Steam lets users put libraries on any drive, and the majority of gaming PCs
 * do exactly that. Without this, a game installed to D:\SteamLibrary sits
 * outside allowedExecutableRoots() and Play fails with "Executable path is
 * outside allowed install locations" even though the install is perfectly
 * valid — so this is read rather than assuming the default Program Files path.
 *
 * libraryfolders.vdf is Valve's own format; only the "path" entries are
 * needed, so this scrapes those rather than pulling in a VDF parser.
 * Cached — libraries do not change while the launcher is running.
 */
let _steamLibraryDirs = null;
function steamLibraryDirs(drives) {
  if (_steamLibraryDirs) return _steamLibraryDirs;
  const dirs = process.platform === "win32"
    ? require("./services/installationRoots").standardInstallationRoots({ drives: drives ?? listFixedDriveRoots() }).steamRoots.filter((dir) => fs.existsSync(path.join(dir, "steamapps")))
    : [];
  const base = steamBaseDir();
  if (base) dirs.unshift(base);
  for (const library of [...new Set(dirs)]) {
    // Current Steam writes steamapps/libraryfolders.vdf; older builds used
    // config/libraryfolders.vdf. Read whichever exists.
    for (const rel of [
      ["steamapps", "libraryfolders.vdf"],
      ["config", "libraryfolders.vdf"],
    ]) {
      const vdf = path.join(library, ...rel);
      try {
        if (!fs.existsSync(vdf)) continue;
        const text = fs.readFileSync(vdf, "utf8");
        for (const m of text.matchAll(/"(?:path|\d+)"\s*"([^"]+)"/gi)) {
          // VDF escapes backslashes.
          const p = m[1].replace(/\\\\/g, "\\");
          if (p && path.isAbsolute(p) && fs.existsSync(p)) dirs.push(p);
        }
      } catch {
        /* unreadable library index — fall back to what we have */
      }
    }
  }
  _steamLibraryDirs = [...new Set(dirs.map((d) => normalizeFsPath(d)))];
  return _steamLibraryDirs;
}

/** `<library>/steamapps/common` for every library, where games actually land. */
function steamCommonDirs() {
  return steamLibraryDirs().map((d) => path.join(d, "steamapps", "common"));
}

/** Roots where catalog knownExePaths / located installs may live. */
function allowedExecutableRoots() {
  const roots = [];
  try {
    const settings = loadSettings();
    roots.push(settings.gamesDir || DEFAULT_GAMES_DIR);
    if (Array.isArray(settings.formerGamesDirs)) roots.push(...settings.formerGamesDirs);
    if (Array.isArray(settings.locatedRoots)) roots.push(...settings.locatedRoots);
    try {
      for (const r of playBoundGamesRoots()) roots.push(r);
    } catch {
      /* ignore */
    }
    try {
      const state = loadState();
      for (const [slug, raw] of Object.entries(state || {})) {
        if (!slug || slug.startsWith("__")) continue;
        if (raw?.dir) roots.push(raw.dir);
        if (raw?.exe) roots.push(path.dirname(raw.exe));
        for (const info of listEditionEntries(raw)) {
          if (info?.dir) roots.push(info.dir);
          if (info?.exe) roots.push(path.dirname(info.exe));
        }
      }
    } catch {
      /* ignore */
    }
  } catch {
    roots.push(DEFAULT_GAMES_DIR);
  }
  /*
   * Steam libraries count as trusted roots. They are frequently on a second
   * drive, outside every env-var root below, so without this a legitimate
   * Steam install is refused — and the drive scan was quietly adopting those
   * same paths anyway by calling markInstalledFromExe without checking.
   */
  for (const steamRoot of steamLibraryRoots()) roots.push(steamRoot);
  if (process.platform === "win32") {
    for (const key of ["LOCALAPPDATA", "APPDATA", "PROGRAMFILES", "ProgramFiles(x86)", "USERPROFILE"]) {
      if (process.env[key]) roots.push(process.env[key]);
    }
  } else {
    const home = app.getPath("home");
    roots.push(home);
    roots.push(path.join(home, "Applications"));
    roots.push(path.join(home, "PlayBound"));
    roots.push("/Applications");
    if (process.platform === "darwin") {
      roots.push(path.join(home, "Library", "Application Support"));
    }
  }
  // Steam libraries are frequently on a second drive, which is under none of
  // the roots above. Without these, Play on any Steam-installed catalog game
  // fails with "outside allowed install locations" despite a valid install.
  try {
    roots.push(...steamCommonDirs());
  } catch {
    /* no Steam / unreadable library index */
  }
  try {
    roots.push(app.getPath("userData"));
  } catch {
    /* ignore */
  }
  return roots.filter(Boolean);
}

/**
 * Every Steam library root on this machine, read from libraryfolders.vdf.
 *
 * Steam lets people put libraries on any drive, and catalog knownExePaths can
 * only ever name the default one. HoloCure sat in D:\SteamLibrary, so all three
 * of its known paths missed and detection fell through to the full-drive scan —
 * 50 seconds of grace followed by a BFS across every fixed disk, for a game
 * whose location Steam records in a text file.
 *
 * Cached: libraries cannot appear while the app is running without Steam
 * restarting too.
 */
let _steamLibraryRoots = null;
function steamLibraryRoots(registeredRoot) {
  if (_steamLibraryRoots) return _steamLibraryRoots;
  const roots = [];
  const bases = registeredRoot ? [registeredRoot] : [];
  try {
    if (process.platform === "win32") {
      for (const key of ["ProgramFiles(x86)", "PROGRAMFILES"]) {
        if (process.env[key]) bases.push(path.join(process.env[key], "Steam"));
      }
    } else {
      const { unixLibraryLocations } = require("./services/unixLibraryLocations");
      bases.push(...unixLibraryLocations(app.getPath("home"), process.platform).steam);
    }
    for (const base of bases) {
      if (!base || !fs.existsSync(base)) continue;
      if (!roots.includes(base)) roots.push(base);
      try {
        const vdf = fs.readFileSync(
          path.join(base, "steamapps", "libraryfolders.vdf"),
          "utf8"
        );
        // Entries look like:  "path"    "D:\\SteamLibrary"
        for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/gi)) {
          const p = String(m[1] || "").replace(/\\\\/g, "\\").trim();
          if (p && fs.existsSync(p) && !roots.includes(p)) roots.push(p);
        }
      } catch {
        /* no libraryfolders.vdf — the base root alone is still useful */
      }
    }
  } catch {
    /* treat an unreadable Steam install as no libraries */
  }
  _steamLibraryRoots = roots;
  return roots;
}

async function ensureSteamPrerequisites(entry, signal) {
  const plan = steamInstallPlan(entry);
  if (!plan) return;
  const { prerequisites } = plan;
  const cancelled = { status: "cancelled", note: "Install cancelled." };
  if (signal?.aborted) return cancelled;
  // Use the same client location as the installer, including custom Windows
  // installations registered on another drive.
  const base = steamBaseDir();
  const missingMacApp = process.platform === "darwin" &&
    !fs.existsSync("/Applications/Steam.app") && !fs.existsSync(path.join(process.env.HOME || "", "Applications", "Steam.app"));
  if (!base || missingMacApp) {
    const { response } = await askBranded(steamSetupPrompt(entry.title, plan));
    if (signal?.aborted || (response !== 0 && response !== 1)) return cancelled;
    const url = response === 0 ? "https://store.steampowered.com/about/" : "https://store.steampowered.com/join/";
    await safeOpenExternal(url, { skipUtm: true });
    return { status: "cancelled", note: "Install Steam and sign in, then choose Install again in PlayBound." };
  }

  // A scan before Steam was installed may have cached an empty library list.
  _steamLibraryRoots = null;
  _steamLibraryDirs = null;
  if (!prerequisites.length) return;
  const roots = steamLibraryRoots(base);
  for (const prerequisite of prerequisites) {
    const appId = String(prerequisite.appId);
    const name = String(prerequisite.name).trim();
    if (steamAppState(appId, roots).installed) continue;

    sendProgress({
      phase: "prerequisite",
      slug: entry.slug,
      message: `Waiting for Steam to install ${name}…`,
    });
    if (win && !win.isDestroyed()) {
      win.webContents.send("install-scan", {
        slug: entry.slug,
        phase: "waiting",
        message: `Waiting for Steam to finish installing ${name}…`,
      });
    }
    const steamExe =
      process.platform === "win32" && fs.existsSync(path.join(base, "steam.exe"))
        ? path.join(base, "steam.exe")
        : null;
    if (steamExe) {
      try {
        spawn(steamExe, [`steam://install/${appId}`], { detached: true, stdio: "ignore" }).unref();
      } catch {
        await safeOpenExternal(`steam://install/${appId}`, { skipUtm: true });
      }
    } else {
      await safeOpenExternal(`steam://install/${appId}`, { skipUtm: true });
    }

    const started = Date.now();
    const maxMs = 45 * 60 * 1000;
    while (Date.now() - started < maxMs) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      if (signal?.aborted) return cancelled;
      const state = steamAppState(appId, roots);
      if (state.installed) break;
      const percent = state.progress == null ? null : Math.round(state.progress * 100);
      sendProgress({
        phase: "prerequisite",
        slug: entry.slug,
        percent,
        message: percent == null ? `Waiting for Steam to install ${name}…` : `Installing ${name}… ${percent}%`,
      });
    }
    if (!steamAppState(appId, roots).installed) {
      throw new Error(
        `Steam did not finish installing ${name} within 45 minutes. Finish it in Steam, then try again.`
      );
    }
  }
}

/**
 * Re-resolve a catalog's Steam knownExePaths against every library on disk.
 *
 * Takes the `steamapps/common/…` tail off each known path and tries it under
 * each real library root, so a game installed to a second drive is found
 * immediately instead of by brute force.
 */
function findInSteamLibraries(entry) {
  const libraryRoots = steamLibraryRoots();
  if (!libraryRoots.length) return null;

  // 1. Re-resolve knownExePaths in common or sourcemods under every library.
  const tails = [];
  for (const raw of entry?.knownExePaths || []) {
    const m = String(raw).match(/steamapps[/\\](common|sourcemods)[/\\](.+)$/i);
    if (m) tails.push({ section: m[1].toLowerCase(), tail: m[2] });
  }
  for (const root of libraryRoots) {
    for (const candidate of tails) {
      const full = path.join(root, "steamapps", candidate.section, candidate.tail);
      if (fs.existsSync(full)) return full;
    }
  }

  // 2. Extract Steam App ID (from entry.steamAppId or entry.url or entry.links?.steam)
  let appId = steamAppIdFor(entry);

  // 3. If Steam App ID is known, check appmanifest_<appId>.acf across all library roots
  if (appId) {
    for (const root of libraryRoots) {
      const manifestPath = path.join(root, "steamapps", `appmanifest_${appId}.acf`);
      if (fs.existsSync(manifestPath)) {
        try {
          const content = fs.readFileSync(manifestPath, "utf8");
          const m = content.match(/"installdir"\s+"([^"]+)"/i);
          if (m && m[1]) {
            const installDir = path.join(root, "steamapps", "common", m[1]);
            if (fs.existsSync(installDir)) {
              const exe = findExecutable(installDir, exeHintFor(entry));
              if (exe) return exe;
            }
          }
        } catch {
          /* ignore unreadable manifest */
        }
      }
    }
  }

  // 4. Search common folders matching entry title / slug / aliases
  const candidateFolderNames = new Set([
    entry?.slug,
    entry?.title,
    ...(entry?.aliases || []),
  ].filter(Boolean).map((s) => String(s).trim()));

  for (const root of libraryRoots) {
    const commonDir = path.join(root, "steamapps", "common");
    if (!fs.existsSync(commonDir)) continue;

    let subfolders;
    try {
      subfolders = fs.readdirSync(commonDir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const folder of subfolders) {
      if (!folder.isDirectory()) continue;
      const folderName = folder.name;
      const folderLower = folderName.toLowerCase();

      // Check if folder matches title, slug, or aliases
      const matches = [...candidateFolderNames].some((name) => {
        const nLower = name.toLowerCase();
        return folderLower === nLower || folderLower.replace(/[^a-z0-9]/g, "") === nLower.replace(/[^a-z0-9]/g, "");
      });

      if (matches) {
        const fullDir = path.join(commonDir, folderName);
        const exe = findExecutable(fullDir, exeHintFor(entry));
        if (exe) return exe;
      }
    }
  }

  return null;
}

function isAllowedExecutablePath(exePath) {
  if (!exePath) return false;
  const full = normalizeFsPath(exePath);
  if (full.includes("\0")) return false;
  return allowedExecutableRoots().some((root) => pathUnderRoot(full, root));
}

async function steamProgress({appId}) {
  if(!/^[1-9]\d{0,9}$/.test(appId)) throw Error("Missing Steam application ID.");
  const result=await launcherJson("/api/library/steam-achievements",{method:"POST",body:{appId},timeoutMs:12000});
  if(!Array.isArray(result.awards))throw Error(result.error||"No Steam data available.");
  return result;
}
let win = null;
const experience = require("./services/playExperience").createExperience({
  loadSettings, saveSettings, windowForGame:()=>win, screen:()=>screen, queue:getInstallQueueSnapshot,
  installed:loadState, entry:catalogEntry, launches:()=>activeLaunches,
  centerFactory:(pid,code)=>{
    if(process.platform!=="win32")return;
    const buttons=require("./services/main/voice/buttons");
    const helper=path.join(app.isPackaged?process.resourcesPath:path.join(__dirname,"resources"),"scripts","PlayBound.VoiceButtons.exe");
    const conflict=()=>{
      const voice=buttons.load(path.join(app.getPath("userData"),"voice-controls.json"));
      return [voice.enabled && voice.talk,voice.mute,voice.deafen].includes(code);
    };
    if(!fs.existsSync(helper)||conflict())return;
    return buttons.reader(helper,["center",pid,code-256],value=>{
      if(value===1 && !conflict() && !isAppQuitting)showOverlay("center");
    },()=>{});
  },
  hudFactory:(...args)=>require("./services/pulseHud").createHud({BrowserWindow,screen},...args),
});
ipcMain.handle("play-experience",async(event,action,data)=>{
  requireTrustedIpc(event);
  if(action==="preferences" && data?.centerButton){
    const voice=require("./services/main/voice/buttons").load(path.join(app.getPath("userData"),"voice-controls.json"));
    if([voice.enabled && voice.talk,voice.mute,voice.deafen].includes(data.centerButton))throw Error("Already assigned to voice controls. Choose a different button.");
  }
  if(action==="guide" && experience.running(data?.slug))return showOverlay("game");
  if(action==="device-tools")return require("./services/deviceTools").deviceTools(steamLibraryRoots(),shell,data?.id);
  if(action==="call-open"){
    if(!partyVoice.active())throw Error("The call has ended.");
    win.show();win.focus();partyVoice.expand();return true;
  }
  if(action==="status")return experience.command(action,data).then(result=>({...result,callActive:partyVoice.active()}));
  if(action==="library-storage")return libraryStorage();
  if(action==="library-copy")return relocateEdition(event,data);
  if(action==="clear-web-cache"){
    if(experience.playing() || activeInstallTask)throw Error("Finish playing and downloading first.");
    const cache=win.webContents.session;
    if(await cache.getCacheSize()!==data.bytes)throw Error("Cache size changed. Refresh and review again.");
    await cache.clearCache();
    return true;
  }
  if(action==="update-preview" || action==="update-reviewed")return reviewedUpdates(action,data);
  if(action==="install-space")return require("node:fs/promises").statfs(gamesRoot()).then(v=>v.bavail*v.bsize).catch(()=>null);
  if(action==="display-history"||action==="display-restore"){
    const {slug,edition}=data;
    require("./services/playExperience").key(slug,edition);
    const game=loadState()[slug];
    if(!game||game.custom||!Object.hasOwn(game.editions||{},edition))return [];
    const info=game.editions[edition];
    const fixes=catalogFixes.mergeFixes(catalogEntry(slug)?.fixes,info.editionFixes);
    const history=require("./services/displayHistory").archive(app.getPath("userData"),slug,edition,info,fixes);
    if(action==="display-restore"){
      if(saveOperationGuard.isBusy(slug)||experience.running(slug)||activeInstallTask?.slug===slug)throw Error("Close the game and wait for installation or save sync to finish.");
      history.restore(data.id,data.digest);
    }
    return history.list();
  }
  if(action==="import-details")return require("./services/importedDetails").details(data.slug,loadState()[data.slug]);
  if(action==="achievements")return steamProgress(data);
  if(action==="retro-profile")return launcherJson("/api/library/retro-profile",{method:data?.action?"POST":"GET",body:data?.action?data:undefined,timeoutMs:20000});
  if(action==="retro-progress")return launcherJson("/api/library/retro-achievements",{method:"POST",body:{user:data.user,game:data.game},timeoutMs:12000});
  if(action==="steam-downloads") return require("./services/steamTransfers").stagedDownloads(steamLibraryRoots());
  if(action==="manage-steam")return shell.openExternal("steam://open/downloads");
  if(action==="audio" && process.platform==="win32") return shell.openExternal("ms-settings:apps-volume");
  return experience.command(action,data);
});
/**
 * Install, setup and launch questions render inside the launcher window in
 * PlayBound's style (renderer/installPrompt.js). Same options as
 * dialog.showMessageBox, plus `component`, `points`, `eyebrow` and `tone`.
 */
const brandedPrompt = createBrandedPrompt({ ipcMain, dialog, getWindow: () => win });
const askBranded = (options) => { experience.send({phase:"prompt"});return brandedPrompt.ask(options); };
setDriverPrompt((question) => askBranded({ ...question, component: promptComponent("vigem") }));
/** @type {import("electron").Tray | null} */
let tray = null;
/** The single action this launch is for: { action: 'install'|'play'|'uninstall', slug } | null */
let context = null;
/** Background poll after opening a Windows installer wizard */
let installerPollTimer = null;
let installerPollSlug = null;
let installerPollOnComplete = null;
let installerPollGeneration = 0;
/** Delayed full-drive BFS — only after known-path poll grace period */
let exeScanDelayTimer = null;
/** @type {{ slug: string, abort: boolean, generation: number } | null} */
let exeScanJob = null;
let exeScanGeneration = 0;
/** @type {import('electron-updater').UpdateInfo | null} */
let pendingUpdate = null;
const { openingUpdates, macManualUpdate } = require("./services/main/openingUpdates");
let openingUpdater = null;
/** Linked site account is role=admin — uses unsigned admin.yml updater channel. */
let linkedCanUseAdminChannel = false;
/** Original NSIS signature verifier — restored when leaving the admin channel. */
let defaultVerifyUpdateCodeSignature = null;

/* ── protocol registration ─────────────────────────────────── */
/* Lets website links like playbound://install/openra hand off to this app. */

if (process.defaultApp) {
  if (process.argv.length >= 2) {
    app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [path.resolve(process.argv[1])]);
  }
} else {
  app.setAsDefaultProtocolClient(PROTOCOL);
}

/* ── single instance: a new deep link replaces the current window's context ── */

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv) => {
    void openingUpdater?.reopen();
    const url = argv.find((a) => a.startsWith(`${PROTOCOL}://`));
    if (url) handleDeepLink(parseDeepLink(url));
    showMainWindow();
  });
}

const CONNECTED_LIBRARY_MSG = "Signed in. Your installs sync automatically.";

let friendsWin = null;
let isAppQuitting = false;
let lastLibrarySyncAt = 0;
let librarySyncTimer = null;
const LIBRARY_SYNC_INTERVAL_MS = 15 * 60 * 1000;

function notifyAccount(payload = {}) {
  if (win && !win.isDestroyed()) {
    win.webContents.send("account", payload);
  }
  if (friendsWin && !friendsWin.isDestroyed()) {
    friendsWin.webContents.send("account", payload);
  }
}

function persistLauncherToken(token, { notify = true } = {}) {
  const settings = loadSettings();
  const trimmed = String(token || "").trim();
  // The saved name belongs to the previous token until the new one is checked.
  if (trimmed !== settings.launcherToken) {
    telemetry.clearActivity();
    experience.stopHud(true);
    experience.resetCenter();
    partyVoice.close();
    browserGames.close();
    delete settings.cachedUsername;
    delete settings.localLibraryUser;
  }
  if (!trimmed) {
    delete settings.launcherToken;
    void webPages.signOut();
  } else {
    settings.launcherToken = trimmed;
  }
  if (!settings.apiBase) settings.apiBase = DEFAULT_API_BASE;
  saveSettings(settings);
  if (notify) notifyAccount({ connected: Boolean(settings.launcherToken) });
  return { connected: Boolean(settings.launcherToken) };
}

/**
 * One library sync at a time.
 *
 * Party create/join/update each await this so the party comes back describing
 * a current library. Without a guard, a join that is retried — or a user
 * clicking twice — starts a second full sync while the first is still running,
 * and each new attempt adds another. That is the "constantly syncing installs"
 * that never settles: the work is not idempotent in flight, only in outcome.
 *
 * Callers share the in-flight promise instead, so N requests cost one sync.
 */
let inFlightLibrarySync = null;
let lastLibrarySyncResult = { synced: 0, skipped: [], error: null };

/**
 * Minimum gap between syncs that nobody explicitly asked for.
 *
 * Single-flight alone was not enough. It collapses calls that overlap, but
 * install detection fires this per located executable, and those arrive in
 * sequence — each one starting a fresh sync the moment the last finished. The
 * result is a launcher that syncs continuously and janks everything else,
 * because each pass walks every install and posts the whole library.
 *
 * Anything within the window reuses the previous outcome. Sign-in and the
 * account screen pass `force` because there the sync *is* the operation and a
 * stale answer would be wrong.
 */
const LIBRARY_SYNC_MIN_INTERVAL_MS = 15_000;

let librarySyncRetryTimer = null;

function scheduleQuietLibrarySyncRetry() {
  if (librarySyncRetryTimer) return;
  librarySyncRetryTimer = setTimeout(() => {
    librarySyncRetryTimer = null;
    void syncLibraryNow({ quiet: true, force: true });
  }, 30_000);
}

function syncAllInstalledGames(opts = {}) {
  if (inFlightLibrarySync) return inFlightLibrarySync;
  if (!opts.force && Date.now() - lastLibrarySyncAt < LIBRARY_SYNC_MIN_INTERVAL_MS) {
    return Promise.resolve(lastLibrarySyncResult);
  }
  inFlightLibrarySync = runLibrarySync(externalLibraryMods)
    .then((result) => {
      lastLibrarySyncAt = Date.now();
      lastLibrarySyncResult = result;
      return result;
    })
    .finally(() => {
      inFlightLibrarySync = null;
    });
  return inFlightLibrarySync;
}

/**
 * Wait for a sync, but never longer than the player will tolerate.
 *
 * Joining a party must not depend on the library sync finishing. The sync only
 * sharpens the config-sync the server returns; the server recomputes it on
 * every read and the launcher polls, so a late sync corrects itself within
 * seconds. Blocking the join on it turned a slow network into a join that
 * never happened.
 */
const PARTY_SYNC_WAIT_MS = 4000;

async function syncInstallsBeforeParty() {
  try {
    await Promise.race([
      syncAllInstalledGames(),
      new Promise((resolve) => setTimeout(resolve, PARTY_SYNC_WAIT_MS)),
    ]);
  } catch (err) {
    // Never blocks the party action — it is an optimisation, not a step.
    console.warn("library sync before party action failed:", err?.message || err);
  }
}

async function validateLauncherToken(token) {
  try {
    const res = await fetch(`${getApiBase()}/api/library/token`, {
      method: "GET",
      headers: {
        authorization: `Bearer ${token}`,
        "user-agent": "playbound-launcher",
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 401) return { valid: false, canUseAdminChannel: false };
    // Don't wipe token (or admin channel) on transient errors.
    if (!res.ok) return { valid: true, canUseAdminChannel: linkedCanUseAdminChannel, transient: true };
    const data = await res.json();
    if (data.username) {
      try {
        const s = loadSettings();
        if (s.launcherToken === token && (s.cachedUsername !== data.username || s.localLibraryUser !== data.userId)) {
          s.cachedUsername = data.username;
          s.localLibraryUser = data.userId;
          saveSettings(s);
        }
      } catch {}
    }
    return {
      valid: data.valid !== false,
      userId: data.userId || null,
      email: data.email || null,
      username: data.username || null,
      image: resolveMediaUrl(data.image),
      canUseAdminChannel: Boolean(data.canUseAdminChannel === true || data.isAdmin === true || data.isTester === true || data.role === "admin"),
    };
  } catch {
    return { valid: true, canUseAdminChannel: linkedCanUseAdminChannel, transient: true };
  }
}

async function getActivePlayerName() {
  try {
    const settings = loadSettings();
    if (settings.cachedUsername) return settings.cachedUsername;
    if (settings.launcherToken) {
      const check = await validateLauncherToken(settings.launcherToken);
      if (check?.username) {
        settings.cachedUsername = check.username;
        saveSettings(settings);
        return check.username;
      }
    }
  } catch {}
  return null;
}

function getAutoUpdater() {
  if (require("./services/preview").preview) return null;
  try {
    return require("electron-updater").autoUpdater;
  } catch {
    return null;
  }
}

/**
 * Site admins may poll unsigned admin.yml (default) or signed latest.yml via Settings.
 * Non-admins always stay on signed latest.yml.
 * Signature verify is skipped only on the admin channel so a signed install can
 * still accept unsigned test builds while linked as an admin.
 */
/**
 * Order two dotted versions. Returns >0 when `a` is newer than `b`.
 *
 * Deliberately small: launcher versions are plain numeric triples, and the
 * only question asked of this is "is the channel offering something newer",
 * which string comparison gets wrong the moment a component reaches double
 * digits ("0.1.9" > "0.1.10" as text).
 */
function compareVersions(a, b) {
  const parse = (v) =>
    String(v || "")
      .split(/[.+-]/)
      .map((n) => parseInt(n, 10))
      .filter((n) => Number.isFinite(n));
  const left = parse(a);
  const right = parse(b);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function getEffectiveUpdateChannel() {
  if (!linkedCanUseAdminChannel) return "latest";
  const pref = loadSettings().updateChannel;
  return pref === "latest" ? "latest" : "admin";
}

function applyUpdaterChannel() {
  if (!app.isPackaged) return;
  const autoUpdater = getAutoUpdater();
  if (!autoUpdater) return;
  const channel = getEffectiveUpdateChannel();
  const skipVerify = channel === "admin";
  autoUpdater.channel = channel;
  autoUpdater.allowPrerelease = skipVerify;
  try {
    if (!defaultVerifyUpdateCodeSignature && typeof autoUpdater.verifyUpdateCodeSignature === "function") {
      defaultVerifyUpdateCodeSignature = autoUpdater.verifyUpdateCodeSignature.bind(autoUpdater);
    }
    // Setter ignores falsy values — must pass a no-op verifier that returns null (OK).
    if (skipVerify) {
      autoUpdater.verifyUpdateCodeSignature = async () => null;
    } else if (defaultVerifyUpdateCodeSignature) {
      autoUpdater.verifyUpdateCodeSignature = defaultVerifyUpdateCodeSignature;
    }
  } catch (err) {
    console.warn("[updater] could not configure signature verify:", err?.message || err);
  }
  console.log(`[updater] channel=${channel} verifySignature=${skipVerify ? "off" : "on"}`);
}

function setLinkedCanUseAdminChannel(next) {
  const was = linkedCanUseAdminChannel;
  linkedCanUseAdminChannel = Boolean(next);
  applyUpdaterChannel();
  // Both transitions change which games this account may see. In particular,
  // a public refresh already in flight must not replace the tester catalog.
  if (was !== linkedCanUseAdminChannel) void refreshRemoteCatalog(true);
}

async function refreshAdminUpdateChannel() {
  const settings = loadSettings();
  if (!settings.launcherToken) {
    setLinkedCanUseAdminChannel(false);
    return false;
  }
  const check = await validateLauncherToken(settings.launcherToken);
  if (!check.valid) {
    setLinkedCanUseAdminChannel(false);
    return false;
  }
  setLinkedCanUseAdminChannel(Boolean(check.canUseAdminChannel));
  return Boolean(check.canUseAdminChannel);
}

function clearLocalToken(message) {
  experience.stopHud(true);
  experience.resetCenter();
  partyVoice.close();
  browserGames.close();
  void webPages.signOut();
  const settings = loadSettings();
  telemetry.clearActivity();
  delete settings.launcherToken;
  delete settings.cachedUsername;
  saveSettings(settings);
  setLinkedCanUseAdminChannel(false);
  notifyAccount({
    connected: false,
    message: message || "Session expired — sign in again from Settings.",
  });
}

async function exchangeHandoffCode(code) {
  const trimmed = String(code || "").trim();
  if (!trimmed) return { ok: false, error: "missing_code" };
  try {
    const res = await fetch(`${getApiBase()}/api/library/token/exchange`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        accept: "application/json",
        "user-agent": `playbound-launcher/${app.getVersion()} (${process.platform})`,
      },
      body: JSON.stringify({ code: trimmed }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      return { ok: false, error: res.status === 401 ? "unauthorized" : `http_${res.status}` };
    }
    const data = await res.json();
    if (!data?.token) return { ok: false, error: "no_token" };
    return { ok: true, token: String(data.token) };
  } catch (err) {
    console.warn("Handoff exchange failed:", err?.message || err);
    return { ok: false, error: "network" };
  }
}

async function connectWithHandoff(parsed) {
  if (parsed?.code) {
    const exchanged = await exchangeHandoffCode(parsed.code);
    if (!exchanged.ok) {
      clearLocalToken("Link expired — sign in again from Settings.");
      return { connected: false, synced: 0, skipped: [], error: exchanged.error };
    }
    return connectWithToken(exchanged.token);
  }
  return { connected: false, synced: 0, skipped: [], error: "missing_code" };
}

async function connectWithToken(token) {
  persistLauncherToken(token, { notify: false });
  const check = await validateLauncherToken(token);
  if (!check.valid) {
    clearLocalToken("Invalid session — sign in again from Settings.");
    return { connected: false, synced: 0, skipped: [], error: "unauthorized" };
  }
  const { synced, skipped, error } = await syncAllInstalledGames({ force: true });
  if (error === "unauthorized") {
    clearLocalToken("Session rejected — sign in again from Settings.");
    return { connected: false, synced: 0, skipped: [], error };
  }
  lastLibrarySyncAt = Date.now();
  let message = CONNECTED_LIBRARY_MSG;
  if (synced > 0) {
    message = `${CONNECTED_LIBRARY_MSG} Synced ${synced} game${synced === 1 ? "" : "s"}.`;
  }
  if (skipped?.length) {
    message += ` Skipped ${skipped.length}: ${skipped.slice(0, 3).join(", ")}${skipped.length > 3 ? "…" : ""}.`;
  }
  if (error) {
    message = `Signed in, but sync had issues: ${error}`;
  }
  setLinkedCanUseAdminChannel(Boolean(check.canUseAdminChannel));
  notifyAccount({
    connected: true,
    synced,
    skipped,
    message,
    email: check.email,
    username: check.username,
    canUseAdminChannel: linkedCanUseAdminChannel,
  });
  // Admins get testing titles once the bearer is present.
  void refreshRemoteCatalog();
  void pullCompatibilityPreference();
  void syncHardwareProfile({ quiet: true, account: check.email || check.username || null });
  startLauncherPresenceLoop();
  startRemotePlayLoop();
  return {
    connected: true,
    synced,
    skipped,
    error,
    email: check.email,
    username: check.username,
    canUseAdminChannel: linkedCanUseAdminChannel,
  };
}

async function syncLibraryNow({ quiet = false, force = false } = {}) {
  const settings = loadSettings();
  const token = settings.launcherToken;
  if (!token) {
    setLinkedCanUseAdminChannel(false);
    if (!quiet) {
      notifyAccount({ connected: false, message: "Sign in to sync your library.", canUseAdminChannel: false });
    }
    return { connected: false };
  }

  const now = Date.now();
  /*
   * Quiet background syncs honor the 15s library min-interval. The old 2s
   * cooldown + force:true let Friends' 3s poll re-fire a full batch forever.
   * Explicit force (login, install complete) still bypasses both.
   */
  if (!force && quiet && now - lastLibrarySyncAt < LIBRARY_SYNC_MIN_INTERVAL_MS) {
    return { connected: true, skippedDueToCooldown: true };
  }

  const check = await validateLauncherToken(token);
  if (!check.valid) {
    clearLocalToken("Saved session is no longer valid — sign in again from Settings.");
    return { connected: false, error: "unauthorized" };
  }

  setLinkedCanUseAdminChannel(Boolean(check.canUseAdminChannel));
  startLauncherPresenceLoop();
  startRemotePlayLoop();

  if (!quiet) {
    notifyAccount({
      connected: true,
      message: "Syncing installs…",
      email: check.email,
      username: check.username,
      canUseAdminChannel: linkedCanUseAdminChannel,
    });
  }

  /*
   * Batch `synced` counts upserts, not deltas — so quiet callers must not
   * force every time or Friends remounts on every notifyAccount tick.
   */
  const { synced, skipped, error } = await syncAllInstalledGames({ force: !quiet || force });
  if (error === "unauthorized") {
    clearLocalToken("Session rejected — sign in again from Settings.");
    return { connected: false, error };
  }

  let message = "Library sync complete.";
  if (synced > 0) {
    message = `Synced ${synced} installed game${synced === 1 ? "" : "s"} to your library.`;
  } else if (!error) {
    message = "Signed in — no local installs to sync yet.";
  }
  if (skipped?.length) {
    message += ` Skipped ${skipped.length}.`;
  }
  if (error) {
    message = `Library sync issue: ${error}`;
    if (quiet) {
      scheduleQuietLibrarySyncRetry();
      console.warn(message);
      return {
        connected: true,
        synced,
        skipped,
        error,
        email: check.email,
        username: check.username,
        canUseAdminChannel: linkedCanUseAdminChannel,
      };
    }
  }
  if (!quiet) {
    notifyAccount({
      connected: true,
      synced,
      skipped,
      message,
      email: check.email,
      username: check.username,
      canUseAdminChannel: linkedCanUseAdminChannel,
    });
  }
  return {
    connected: true,
    synced,
    skipped,
    error,
    email: check.email,
    username: check.username,
    canUseAdminChannel: linkedCanUseAdminChannel,
  };
}

async function startupLibrarySync() {
  telemetry.note("library_sync");
  await syncLibraryNow({ quiet: true });
  void syncHardwareProfile({ quiet: true, force: false });
}

function scheduleLibrarySync() {
  if (librarySyncTimer) return;
  const sync = () => {
    if (!isAppQuitting && !experience.deferDuringPlay(sync)) void syncLibraryNow({ quiet: true });
  };
  librarySyncTimer = setInterval(sync, LIBRARY_SYNC_INTERVAL_MS);
}

async function handleSyncDeepLink() {
  showMainWindow();
  context = null;
  pushContext();
  await syncLibraryNow({ quiet: false });
  const hw = await syncHardwareProfile({ quiet: true });
  if (hw?.success) {
    notifyAccount({
      connected: true,
      message: "Library and hardware profile synced.",
    });
    // Focus Settings so "Your Gaming PC" is obvious after a web compat CTA.
    if (win && !win.isDestroyed()) {
      win.webContents.send("navigate", { view: "settings" });
    }
  }
}

function handleDeepLink(parsed) {
  if (!parsed) return;
  openingUpdater?.interrupt();
  if(parsed.action==="campaign"){
    showMainWindow({navigate:{view:"eventDetail",eventId:parsed.eventId,force:true}});
    return;
  }
  if (parsed.action === "manage") {
    showMainWindow({navigate:{view:"gameDetail",slug:parsed.slug,manage:true,editionSlug:parsed.editionSlug,force:true}});
    return;
  }
  if (parsed.action === "hosting") { showMainWindow({navigate:{view:"myServers",force:true}}); return; }
  if (parsed.action === "import-library") { showMainWindow({navigate:{view:"library", importLibrary:true, force:true}}); return; }
  if (parsed.action === "play" && parsed.slug?.startsWith("custom-") && !loadState()[parsed.slug]?.custom) {
    showMainWindow({navigate:{view:"library", importLibrary:true, force:true}});
    return;
  }
  if (parsed.action === "friend-size") { setFriendSize(true); return; }
  if (parsed.action === "auth") {
    void signInWindow.open();
    return;
  }
  if (parsed.action === "sync") {
    void handleSyncDeepLink();
    return;
  }
  if (parsed.action === "link") {
    showMainWindow();
    if (parsed.code) {
      // Google sign-in finishes in the browser. Close the window it started from.
      void connectWithHandoff(parsed).then((result) => { if (result.connected) signInWindow.connected(); });
    }
    return;
  }
  if (parsed.action === "play-mod" && parsed.slug) {
    showMainWindow();
    void playMod(parsed.slug).catch((err) => {
      console.warn("play-mod failed:", err?.message || err);
      notifyAccount({
        connected: Boolean(loadSettings().launcherToken),
        message: err?.message || String(err),
      });
    });
    return;
  }
  if (parsed.action === "open-folder" && parsed.slug) {
    showMainWindow();
    void openGameFolder(parsed.slug).catch((err) => {
      console.warn("open-folder failed:", err?.message || err);
      notifyAccount({
        connected: Boolean(loadSettings().launcherToken),
        message: err?.message || String(err),
      });
    });
    return;
  }
  if (parsed.action === "open-folder-mod" && parsed.slug) {
    showMainWindow();
    void openModFolder(parsed.slug).catch((err) => {
      console.warn("open-folder-mod failed:", err?.message || err);
      notifyAccount({
        connected: Boolean(loadSettings().launcherToken),
        message: err?.message || String(err),
      });
    });
    return;
  }
  if (parsed.action === "uninstall" && parsed.slug) {
    showMainWindow();
    void uninstallGameFromDeepLink(parsed.slug, parsed.editionSlug || null).catch((err) => {
      console.warn("uninstall failed:", err?.message || err);
      notifyAccount({
        connected: Boolean(loadSettings().launcherToken),
        message: err?.message || String(err),
      });
    });
    return;
  }
  if (parsed.action === "uninstall-mod" && parsed.slug) {
    showMainWindow();
    void uninstallModFromDeepLink(parsed.slug).catch((err) => {
      console.warn("uninstall-mod failed:", err?.message || err);
      notifyAccount({
        connected: Boolean(loadSettings().launcherToken),
        message: err?.message || String(err),
      });
    });
    return;
  }
  if (parsed.action === "locate" && parsed.slug) {
    showMainWindow();
    void (async () => {
      try {
        await ensureCatalogEntry(parsed.slug);
        const res = await locateGameExecutable(parsed.slug);
        if (res?.status === "cancelled") {
          notifyAccount({
            connected: Boolean(loadSettings().launcherToken),
            message: "Locate cancelled.",
          });
          return;
        }
        notifyAccount({
          connected: Boolean(loadSettings().launcherToken),
          message: "Install located — added to library.",
        });
      } catch (err) {
        console.warn("locate failed:", err?.message || err);
        notifyAccount({
          connected: Boolean(loadSettings().launcherToken),
          message: err?.message || String(err),
        });
      }
    })();
    return;
  }
  void setContext(parsed);
}

async function setContext(parsed) {
  if (parsed?.action === "join" && parsed.slug === "arma-cold-war-assault-remastered" && !parsed.autoPick) {
    try {
      const selected = require('./services/armaCwr').serverSelection(parsed.gameMod || '');
      parsed = { ...parsed, editionSlug: selected.edition, modSlugs: selected.modSlugs };
    } catch (error) {
      notifyAccount({ connected: Boolean(loadSettings().launcherToken), message: error.message });
      return;
    }
  }
  context = parsed;
  if (parsed?.slug && !parsed.slug.startsWith("custom-") && ["install", "play", "join", "uninstall", "saves"].includes(parsed.action)) {
    await ensureCatalogEntry(parsed.slug);
  }
  pushContext();
  if (parsed?.action === "install-mod" && parsed.slug && !parsed.mod && !parsed.modError) {
    void loadModIntoContext(parsed.slug);
  }
}

function pushContext() {
  if (win && !win.isDestroyed() && !win.webContents.isLoading()) {
    win.webContents.send("context", buildContextPayload());
  }
}

function afterUiReady(fn) {
  if (!win || win.isDestroyed()) return;
  if (!win.webContents.isLoading()) {
    fn();
    return;
  }
  win.webContents.once("did-finish-load", () => {
    try {
      fn();
    } catch (err) {
      console.warn("afterUiReady failed:", err?.message || err);
    }
  });
}

async function fetchModInstall(slug, timeoutMs) {
  const res = await apiFetch(`${getApiBase()}/api/mods/${encodeURIComponent(slug)}`, {
    headers: launcherApiHeaders({ "user-agent": "playbound-launcher", accept: "application/json" }),
  }, timeoutMs);
  if (!res.ok) throw new Error(`Couldn't load mod (${res.status})`);
  const data = await res.json();
  if (!data?.install) throw new Error(data?.installUnavailableReason || "Invalid mod response");
  // Game catalog entries and edition install configs already authorize their
  // own download hosts this way; mods did not, so every new mod host needed a
  // hardcoded allowlist entry and therefore a fresh signed launcher release.
  // The payload comes from our own API over an allowlisted API base, which is
  // the same trust boundary the catalog and edition paths rely on.
  registerDownloadHostFromUrl(data.install.url);
  registerDownloadHostFromUrl(data.install.directUrl);
  return data.install;
}

async function loadModIntoContext(slug) {
  try {
    const install = await fetchModInstall(slug);
    if (install.baseGameSlug) {
      await ensureCatalogEntry(install.baseGameSlug);
    }
    if (context?.action === "install-mod" && context.slug === slug) {
      context = { ...context, mod: install, modError: null };
      pushContext();
    }
  } catch (err) {
    if (context?.action === "install-mod" && context.slug === slug) {
      context = { ...context, mod: null, modError: err.message || String(err) };
      pushContext();
    }
  }
}

function maybeDiscoverBaseGameInEditionDir(slug, game, state) {
  if (!Array.isArray(catalog) || !game) return;
  const catEntry = catalogEntry(slug);
  if (!catEntry || !Array.isArray(catEntry.editions) || catEntry.editions.length <= 1) return;
  const baseEdCat =
    catEntry.editions.find((ce) => ce.isDefault || ce.slug === "official" || ce.slug === "default") ||
    (catEntry.editions[0]?.type === "official" ? catEntry.editions[0] : null) ||
    catEntry.editions[0];
  if (!baseEdCat) return;

  const baseEdSlug = baseEdCat.slug || DEFAULT_EDITION_SLUG;
  if (game.editions?.[baseEdSlug]) {
    const baseEntry = game.editions[baseEdSlug];
    const claimedBySibling = listEditionEntries(game).some((e) => {
      const edSlug = e.editionSlug || DEFAULT_EDITION_SLUG;
      if (edSlug === baseEdSlug) return false;
      if (e.dir && baseEntry.dir && sameFsPath(e.dir, baseEntry.dir)) return true;
      if (e.exe && baseEntry.exe && sameFsPath(e.exe, baseEntry.exe)) return true;
      return false;
    });
    if (claimedBySibling) {
      delete game.editions[baseEdSlug];
      if (game.editionSlug === baseEdSlug) {
        delete game.exe;
        delete game.dir;
      }
      if (state) {
        state[slug] = game;
        saveState(state);
      }
    } else if (playableExePath(baseEntry)) {
      return;
    }
  }

  const installedEntries = listEditionEntries(game).filter((e) => e.dir && fs.existsSync(e.dir));
  for (const entry of installedEntries) {
    const dir = entry.dir;
    const exeHint =
      baseEdCat.installConfig?.playbound_installer?.exeHint || catEntry.exeHint || null;
    let foundExe = null;
    if (exeHint) {
      const candidates = exeHint.split("|").map((h) => h.trim().toLowerCase()).filter(Boolean);
      try {
        const files = fs.readdirSync(dir);
        for (const f of files) {
          const lower = f.toLowerCase();
          if (lower.endsWith(".exe") || lower.endsWith(".app") || lower.endsWith(".jar")) {
            if (candidates.some((c) => lower.includes(c))) {
              foundExe = path.join(dir, f);
              break;
            }
          }
        }
      } catch {}
    }
    if (foundExe && fs.existsSync(foundExe)) {
      // Another edition already owns this install tree / exe — do not synthesize
      // the default edition on top of a shared vendor path (UQM PlayBound + Classic).
      const claimedBySibling = listEditionEntries(game).some((e) => {
        const edSlug = e.editionSlug || DEFAULT_EDITION_SLUG;
        if (edSlug === baseEdSlug) return false;
        if (e.dir && sameFsPath(e.dir, dir)) return true;
        if (e.exe && sameFsPath(e.exe, foundExe)) return true;
        return false;
      });
      if (claimedBySibling) continue;

      if (!game.editions) game.editions = {};
      game.editions[baseEdSlug] = {
        version: entry.version || null,
        exe: foundExe,
        dir,
        installedAt: entry.installedAt || new Date().toISOString(),
        editionSlug: baseEdSlug,
        editionName: baseEdCat.name || "Official",
        editionType: baseEdCat.type || "official",
        connectArgs: Array.isArray(baseEdCat.installConfig?.playbound_installer?.connectArgs)
          ? baseEdCat.installConfig.playbound_installer.connectArgs
          : undefined,
      };
      if (state) {
        state[slug] = game;
        saveState(state);
      }
      break;
    }
  }
}

function installedEditionsPayload(slug, state = loadState()) {
  const game = ensureGameInstallRecord(state[slug]);
  maybeDiscoverBaseGameInEditionDir(slug, game, state);
  const catEntry = catalogEntry(slug);
  const pickList = (...cands) => {
    for (const c of cands) {
      if (Array.isArray(c) && c.length > 0) return c;
    }
    return [];
  };
  return listEditionEntries(game)
    .filter((e) => playableExePath(e) || e.pending)
    .map((e) => {
      const exe = playableExePath(e);
      const edSlug = e.editionSlug || DEFAULT_EDITION_SLUG;
      const catEd = (catEntry?.editions || []).find((ce) => ce.slug === edSlug);
      return {
        editionSlug: edSlug,
        editionName: e.editionName || catEd?.name || "Official",
        steamProgressId: (e.store==="steam" && e.storeId)||e.steamAppId||catEd?.steamAppId||null,
        editionType: e.editionType || catEd?.type || "official",
        version: e.version || null,
        dir: e.dir || null,
        exe,
        pending: Boolean(e.pending) && !exe,
        cloudSavesSupported: libraryCloudSavesSupported(slug, edSlug, state),
        isMultiplayer: catEd?.isMultiplayer ?? e.isMultiplayer ?? null,
        multiplayer: catEd?.multiplayer ?? e.multiplayer ?? null,
        partyFeatures: pickList(catEd?.features, e.features),
        connectArgs: Array.isArray(e.connectArgs) ? e.connectArgs : null,
        features: pickList(e.features, catEd?.features, catEntry?.features),
        tags: pickList(e.tags, catEd?.tags, catEntry?.tags),
        controllerSupport: e.controllerSupport || catEd?.controllerSupport || catEntry?.controllerSupport || null,
        // The live catalog answers first: the install record keeps whatever
        // the catalog said on install day, so a game whose controller support
        // was documented later kept launching without the input chooser.
        hasControllerSupport:
          catEd?.hasControllerSupport ??
          e.hasControllerSupport ??
          catEntry?.hasControllerSupport ??
          null,
      };
    });
}

function resolvePlayableRemoteEdition(slug, requestedEditionSlug = null, state = loadState()) {
  const raw = state?.[slug];
  if (!raw || typeof raw !== "object") return null;
  const game = ensureGameInstallRecord(raw);
  syncGameInstallSummary(game);
  const editionsInstalled = installedEditionsPayload(slug, state);

  if (requestedEditionSlug) {
    const ed = game.editions?.[requestedEditionSlug];
    if (ed && playableExePath(ed)) {
      return { ok: true, editionSlug: requestedEditionSlug };
    }
    const foundEd = editionsInstalled.find((e) => e.editionSlug === requestedEditionSlug && e.exe);
    if (foundEd) {
      return { ok: true, editionSlug: requestedEditionSlug };
    }
  }

  if (playableExePath(game)) {
    return { ok: true, editionSlug: game.editionSlug || requestedEditionSlug || null };
  }

  const anyReady = editionsInstalled.find((e) => e.exe);
  if (anyReady) {
    return { ok: true, editionSlug: anyReady.editionSlug };
  }

  for (const [key, ed] of Object.entries(game.editions || {})) {
    if (playableExePath(ed)) {
      return { ok: true, editionSlug: key };
    }
  }

  return null;
}

/* loadSettings / saveSettings / gamesRoot / getApiBase now live in
 * services/settings.js and are bound near the top of this file. */

/**
 * Main-process analytics. Declared after its dependencies exist because the
 * helpers are injected rather than imported — see telemetry.js.
 */
const telemetry = createTelemetry({
  measureInstall: async ({ gameSlug, editionSlug }) => {
    const game = loadState()[gameSlug];
    const dir = game?.editions?.[editionSlug]?.dir || game?.dir;
    if (!dir || !pathUnderRoot(dir, path.join(gamesRoot(), gameSlug))) return null;
    return require("./services/installedBytes").installedBytes(gamesRoot(), dir);
  },
  getApiBase,
  loadSettings,
  saveSettings,
  getAppVersion: () => app.getVersion(),
  // Events that fail while offline are kept here and resent on the next launch.
  queueFile: path.join(app.getPath("userData"), "telemetry-queue.json"),
  getAuthHeaders: (extra = {}) => {
    const settings = loadSettings();
    const headers = { ...extra };
    if (settings.launcherToken) {
      headers.authorization = `Bearer ${settings.launcherToken}`;
    }
    return headers;
  },
});

// Hand the normal transport to bootstrap once module initialization succeeds.
module.exports = { error: telemetry.error, recentActivity: telemetry.recentActivity };

/** Replay a crash that happened before telemetry was available (offline/startup). */
async function flushLastCrashReport() {
  const file = path.join(app.getPath("userData"), "last-crash.json");
  try {
    if (!fs.existsSync(file)) return;
    const original = fs.readFileSync(file, "utf8");
    const raw = JSON.parse(original);
    // Keep the local stack only until the next startup after delivery or queueing.
    if (raw.pending === false) {
      fs.unlinkSync(file);
      return;
    }
    // Older releases wrote raw local stacks. Rebuild their public fields, never
    // forward the file or its stack, and keep a failed retry available offline.
    const info = require("./services/crashDiagnostics").replayDetails(raw);
    const result = await telemetry.error({
      code: info.code, message: info.message, exeBasename: info.exeBasename,
      crashId: info.crashId, diagnostics: info.diagnostics,
      phase: raw.phase ? 'replay:' + raw.phase : "replay",
    });
    if ((result.ok || result.queued) && fs.readFileSync(file, "utf8") === original) fs.unlinkSync(file);
  } catch (err) {
    console.warn("[telemetry] flushLastCrashReport failed:", err?.message || err);
  }
}

/**
 * Identity for an edition event, derived from the catalog entry / install state.
 */
function editionInfoFor(slug, extra = {}) {
  const entry = catalogEntry(slug);
  let stateMeta = {};
  try {
    stateMeta = loadState()[slug] || {};
  } catch {
    stateMeta = {};
  }
  const selectedSlug = extra.editionSlug || stateMeta.editionSlug || entry?.editionSlug || "official";
  const selectedEdition = Array.isArray(entry?.editions)
    ? entry.editions.find((ed) => (ed.editionSlug || ed.slug) === selectedSlug)
    : null;
  return {
    gameSlug: slug,
    gameTitle: entry?.title,
    editionSlug: selectedSlug,
    editionName:
      extra.editionName || selectedEdition?.name || stateMeta.editionName || entry?.editionName || "Official",
    editionType: extra.editionType || selectedEdition?.type || stateMeta.editionType || entry?.editionType || "official",
    ...extra,
  };
}

/**
 * Headers for public catalog reads (/api/launcher/catalog, /api/launcher/games).
 *
 * Those responses differ only for admins and testers, who also see testing
 * entries. Sending Authorization otherwise makes the CDN bypass its cache:
 * measured 3–15 s for the catalog and ~1 s per game page, against ~0.3 s for
 * the identical cached response.
 */
function catalogReadHeaders() {
  return linkedCanUseAdminChannel
    ? launcherApiHeaders()
    : { "user-agent": "playbound-launcher", accept: "application/json" };
}

let lastCatalogRefreshTime = 0;
let catalogRefreshRequestId = 0;
const { catalogRequestTimeoutMs, shouldApplyCatalogResponse } = require('./services/catalogRefreshPolicy');

/** List-view catalog rows — no install URLs, exe paths, or registry keys. */
/*
 * Spread the whole catalog entry rather than hand-picking fields — same fix
 * as listRecentlyPlayed below, applied here for the same reason. This list
 * used to allowlist field names one at a time, so accessTier/fromPriceCents
 * silently never made it across the IPC boundary when pricing was added:
 * every card in every grid read them as undefined and rendered "FREE" for a
 * paid game, while the detail view (which fetches full data separately) was
 * unaffected. Any field a card learns to use in future is carried
 * automatically now instead of needing a matching update here.
 */
function mapCatalogList(entries = catalog) {
  return (Array.isArray(entries) ? entries : []).map((e) => ({
    ...e,
    addons: require("./services/installAddons").availableAddons(e),
    canCommandLineJoin: Boolean(e.hasServerBrowser && hasClientConnectArgs(e.slug) && !joinsFromInGameMenu(e.slug)),
    // A newer catalog can advertise a route before this client understands it.
    ...(Array.isArray(e.pulseEditions) ? {
      pulseEditions: e.pulseEditions.filter(ed => clientConnectArgs(e.slug, ed)?.length),
    } : {}),
    approxSize: e.approxSize || "",
    coverImage: resolveMediaUrl(e.coverImage) || null,
    genres: Array.isArray(e.genres) ? e.genres : [],
    tags: Array.isArray(e.tags) ? e.tags : [],
    features: Array.isArray(e.features) ? e.features : [],
    multiplayer: Boolean(e.multiplayer),
    isMultiplayer: e.isMultiplayer ?? Boolean(e.multiplayer),
    platforms: Array.isArray(e.platforms) ? e.platforms : [],
    browserPlayable: Boolean(e.browserPlayable),
    instantPlay: Boolean(browserPlayUrl(e)),
    steamDeck: Boolean(e.steamDeck),
    createdAt: e.createdAt || null,
    testing: Boolean(e.testing),
    status: e.status || null,
  }));
}

function broadcastCatalogUpdated() {
  if (win && !win.isDestroyed()) {
    win.webContents.send("catalog-updated", mapCatalogList());
  }
}

function listRecentlyPlayed() {
  const settings = loadSettings();
  const recent = settings.recentlyPlayed || {};
  const state = loadState();
  const games = [];
  for (const [slug, data] of Object.entries(recent)) {
    const info = state[slug];
    const entry = catalogEntry(slug);
    if (!exeOnDisk(info) && !browserPlayUrl(entry)) continue;
    /*
     * Spread the whole catalog entry rather than hand-picking fields. The old
     * list left out genres, tags, approxSize and kind, so Recently Played cards
     * on the home view rendered with no category chips, no size on the download
     * badge, and no Play badge for browser titles — visibly different from the
     * identical-in-every-other-respect cards on the Games page. Any field the
     * card learns to use in future is carried automatically now.
     */
    games.push({
      ...(entry || {}),
      slug,
      title: entry?.title || slug,
      blurb: entry?.blurb || "",
      art: Array.isArray(entry?.art) && entry.art.length >= 2 ? entry.art : ["#312e81", "#a78bfa"],
      coverImage: resolveMediaUrl(entry?.coverImage) || null,
      platforms: Array.isArray(entry?.platforms) ? entry.platforms : [],
      browserPlayable: Boolean(entry?.browserPlayable),
      steamDeck: Boolean(entry?.steamDeck),
      lastPlayed: data.lastPlayed || null,
    });
  }
  games.sort((a, b) => (b.lastPlayed || "").localeCompare(a.lastPlayed || ""));
  return games;
}

function buildSettingsPayload() {
  const settings = loadSettings();
  const updateChannel = getEffectiveUpdateChannel();
  const updateChannelPref =
    settings.updateChannel === "latest" || settings.updateChannel === "admin"
      ? settings.updateChannel
      : "admin";
  return {
    remoteDeviceName: getRemoteDeviceName(),
    remotePlayHost: settings.remotePlayHost !== false,
    canUndoLibraryImport: Boolean(settings.lastLibraryImport?.length || settings.lastLocalImport),
    ignoredLibraryCount: settings.ignoredLibraryCandidates?.length || 0,
    matchableImports: settings.matchableImports || [],
    apiBase: settings.apiBase || DEFAULT_API_BASE,
    gamesDir: settings.gamesDir || DEFAULT_GAMES_DIR,
    connected: Boolean(settings.launcherToken),
    version: app.getVersion(),
    packaged: app.isPackaged,
    compatibilityFilter:
      settings.compatibilityFilter === "all" ? "all" : "compatible",
    discoveryMode: ["PAID", "FREE"].includes(settings.discoveryMode) ? settings.discoveryMode : "ALL",
    canUseAdminChannel: linkedCanUseAdminChannel,
    updateChannel,
    updateChannelPref: linkedCanUseAdminChannel ? updateChannelPref : "latest",
    partyInviteTrayNotifications:
      settings.partyInviteTrayNotifications !== false,
    autoUpdates: settings.autoUpdates !== false,
    discordProfile: settings.discordProfile !== false,
  };
}

function buildBootstrapAccount() {
  const settings = loadSettings();
  return {
    connected: Boolean(settings.launcherToken),
    userId: settings.launcherToken ? settings.localLibraryUser : undefined,
    apiBase: getApiBase(),
    // Home greets the player by name at once instead of after the session check.
    username: (settings.launcherToken && settings.cachedUsername) || null,
    canUseAdminChannel: linkedCanUseAdminChannel,
  };
}

async function refreshRemoteCatalog(force = false) {
  if (!force && Date.now() - lastCatalogRefreshTime < 15_000) {
    return;
  }
  const requestId = ++catalogRefreshRequestId;
  const requestedTestingCatalog = linkedCanUseAdminChannel;
  const requestedToken = requestedTestingCatalog ? loadSettings().launcherToken : null;
  try {
    /*
     * A deadline, because there is a working catalog on disk already. Without
     * one this waits on undici's default, which is long enough that a captive
     * portal or a dead connection keeps the catalog stale for minutes; ten
     * seconds is enough for the cached public feed. Authenticated tester
     * requests bypass the CDN and currently take about 22 seconds in
     * production, so give those a longer deadline or testing games vanish.
     */
    /*
     * Signed only for admins and testers — the only accounts the catalog
     * answers differently (testing entries). An Authorization header makes the
     * CDN bypass its cache, which cost every signed-in player 3–15 s per
     * refresh for a response identical to the anonymous, cached one (~0.35 s).
     */
    const res = await fetch(`${getApiBase()}/api/launcher/catalog?installCapabilities=platform-routes-v2&worldPicker=9`, {
      headers: catalogReadHeaders(),
      signal: AbortSignal.timeout(catalogRequestTimeoutMs(requestedTestingCatalog)),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const remote = Array.isArray(data.games) ? data.games : [];
    if (remote.length === 0) return;
    // A later refresh or account change wins. Otherwise the fast public
    // request started at boot can overwrite a slower authorized response.
    if (!shouldApplyCatalogResponse(
      { id: requestId, includeTesting: requestedTestingCatalog, token: requestedToken },
      { id: catalogRefreshRequestId, includeTesting: linkedCanUseAdminChannel, token: loadSettings().launcherToken }
    )) return;
    /*
     * The live feed decides which games exist. Bundled and cached entries only
     * fill in fields for slugs it still lists.
     *
     * This used to union all three into one map, so a slug had to appear in
     * any of them once to survive forever — and the union was written straight
     * back to the cache, which then re-seeded the next refresh. Unpublishing a
     * game or renaming its slug left the old entry on the games page
     * permanently, and no amount of shipping a corrected catalog.js could
     * clear it, because the disk cache kept reintroducing it.
     *
     * An empty or failed response is the offline case and leaves the existing
     * catalog untouched, which is what the guard above is for.
     */
    const { games, removed } = reconcileCatalog({
      remote,
      cached: loadCachedCatalog(),
      bundled: bundledCatalog,
    });
    if (!games) return;
    for (const entry of games) registerCatalogEntryHosts(entry);
    setCatalog(games);

    lastCatalogRefreshTime = Date.now();
    saveCatalogCache(catalog);
    console.log(
      `Remote catalog: ${catalog.length} game(s)` +
        (removed.length ? ` (${removed.length} removed: ${removed.join(", ")})` : "")
    );
    broadcastCatalogUpdated();
  } catch (err) {
    console.warn("Remote catalog refresh failed:", err.message || err);
  }
}

/*
 * Installed editions and mods follow the catalog on their own. Only archive
 * installs in PlayBound's own folder qualify: an installer or a store manages
 * its own files. services/autoUpdate.js keeps the player's files across the swap.
 */
// github-jar (Mindustry) keeps its saves in AppData, outside the install, and
// records the release tag like github-zip does, so it updates the same way.
const AUTO_UPDATE_KINDS = ["direct-zip", "direct-7z", "github-zip", "github-jar"];
const AUTO_UPDATE_EVERY_MS = 6 * 60 * 60 * 1000;
/** How soon a failed start counts against the update, and when the old build is let go. */
const UPDATE_CRASH_WINDOW_MS = 15 * 1000;
const UPDATE_KEEP_AFTER_MS = 60 * 1000;
let autoUpdateRunning = false;
let backgroundInstallActive = false;

/** Background downloads wait out any running game. */
async function backgroundDownloadGate(bytes, signal, archiveSlug) {
  while (backgroundInstallActive && (activeLaunches.size > 0 || experience.playing())) {
    signal?.throwIfAborted();
    await new Promise(resolve=>setTimeout(resolve,500));
  }
  // Only an ordinary queue archive opts in. Launch fixes, runtimes and base
  // dependencies also use downloadTo, sometimes while this queue is busy.
  const eligible = Boolean(archiveSlug && signal && activeInstallTask?.pulseEligible &&
    activeInstallTask.abortController.signal === signal && activeInstallTask.slug === archiveSlug &&
    !experience.running(archiveSlug) && !experience.running(activeInstallTask.baseGameSlug));
  await experience.transfer.gate(bytes,signal,eligible);
}

function notifyUpdated(message) {
  try {
    win?.webContents?.send("account", { message });
  } catch {
    /* window closed */
  }
}

function restoreRollback(slug, editionSlug) {
  const state = loadState();
  const record = state[slug]?.editions?.[editionSlug];
  const rollback = record?.rollback;
  if (!rollback || !fs.existsSync(rollback.dir)) return;
  const broken = `${record.dir}.playbound-broken`;
  fs.rmSync(broken, { recursive: true, force: true });
  fs.renameSync(record.dir, broken);
  fs.renameSync(rollback.dir, record.dir);
  fs.rmSync(broken, { recursive: true, force: true });
  record.version = rollback.fromVersion;
  delete record.rollback;
  saveState(state);
  notifyUpdated(`The ${rollback.toVersion} update would not start, so ${entryTitleFor(slug)} is back on ${rollback.fromVersion}.`);
}

function entryTitleFor(slug) {
  return catalogEntry(slug)?.title || slug;
}

function discardRollback(slug, editionSlug) {
  const state = loadState();
  const record = state[slug]?.editions?.[editionSlug];
  if (!record?.rollback) return;
  fs.rm(record.rollback.dir, { recursive: true, force: true }, () => {});
  delete record.rollback;
  saveState(state);
}

/** The first launch after an update decides whether the old build is still needed. */
function watchFirstLaunchAfterUpdate(slug, editionSlug, child) {
  const edition = editionSlug || DEFAULT_EDITION_SLUG;
  if (!loadState()[slug]?.editions?.[edition]?.rollback) return;
  const startedAt = Date.now();
  let settled = false;
  const settle = (restore) => {
    if (settled) return;
    settled = true;
    try {
      if (restore) restoreRollback(slug, edition);
      else discardRollback(slug, edition);
    } catch (err) {
      console.warn(`[game-update] rollback step failed for ${slug}:`, err?.message || err);
    }
  };
  child?.once?.("error", () => settle(true));
  child?.once?.("exit", (code, signal) => settle(require("./services/updateLaunchOutcome").shouldRestoreAfterExit(code, signal, Date.now() - startedAt, UPDATE_CRASH_WINDOW_MS)));
  setTimeout(() => settle(false), UPDATE_KEEP_AFTER_MS);
}

/**
 * Mods get the same safety net as editions. Before an automatic mod update is
 * merged, the files it will replace or remove are copied aside; if the game
 * then fails to start on its first launch, the mod goes back to the old files.
 */
function modRollbackRoot() {
  return path.join(app.getPath("userData"), "mod-rollbacks");
}

function takeModRollback(slug, unpackedDir, targetDir, previousRecord, toVersion) {
  if (typeof slug !== "string" || !/^[a-z0-9][a-z0-9._-]{0,119}$/i.test(slug)) throw new Error("Invalid mod backup identity");
  if (previousRecord.rollback?.needsReview) throw new Error("The previous mod backup needs review before updating again.");
  if (previousRecord.rollback && !previousRecord.rollback.accepted) throw new Error("The previous mod update still has a pending backup. Launch the game before updating again.");
  // Never replace the backup named by the current state. A restart before the
  // new state is saved must still resolve the old backup and its exact contents.
  const dir = path.join(modRollbackRoot(), `${slug}.snapshot-${crypto.randomUUID()}`);
  const stagedDir = `${dir}.staging-${crypto.randomUUID()}`;
  let published = false;
  try {
    const { saved, added } = snapshotModFiles(unpackedDir, targetDir, previousRecord.fileStamps, stagedDir);
    fs.renameSync(stagedDir, dir);
    const rollback = { dir, targetDir, saved, added, fromVersion: previousRecord.version || null, toVersion: toVersion || null, fileStamps: previousRecord.fileStamps };
    const state = loadState();
    if (!state.__mods__?.[slug]) throw new Error("Installed mod record disappeared before update");
    state.__mods__[slug].rollback = { ...rollback, interrupted: true };
    saveState(state); // Must finish before mergeModFiles changes any installed file.
    published = true;
    const oldDir = previousRecord.rollback?.dir;
    if (require("./services/modRollbackControl").isModRollbackPath(modRollbackRoot(), slug, oldDir)) {
      try { fs.rm(oldDir, { recursive: true, force: true }, () => {}); }
      catch (error) { console.warn(`[mod-update] ${slug}: old backup cleanup deferred:`, error?.message || error); }
    }
    return rollback;
  } catch (err) {
    console.warn(`[mod-update] ${slug}: no rollback copy:`, err?.message || err);
    fs.rmSync(stagedDir, { recursive: true, force: true });
    // The new unique snapshot is not referenced if persistence failed. Previous
    // accepted backups are left intact throughout preparation.
    if (!published) fs.rmSync(dir, { recursive: true, force: true });
    throw new Error(`Could not back up ${slug}; the update was stopped before changing game files. ${err?.message || err}`);
  }
}

function settleModRollback(modSlug, restore, { manual = false } = {}) {
  const state = loadState();
  const record = state.__mods__?.[modSlug];
  const rollback = record?.rollback;
  if (!rollback) return;
  if (!require("./services/modRollbackControl").isModRollbackPath(modRollbackRoot(), modSlug, rollback.dir)) {
    throw new Error("Invalid mod backup location; no files were changed.");
  }
  if (!restore) {
    if (rollback.interrupted) throw new Error("Restore the interrupted mod update before launching again.");
    // Keep one previous version for a later manual rollback. The next update
    // replaces this backup; successful startup alone does not prove gameplay.
    rollback.accepted = true;
    saveState(state);
    return { status: "retained" };
  }
  let restoredMessage = null;
  if (restore) {
    if (!rollback.targetDir || !fs.existsSync(rollback.dir)) throw new Error("The mod backup is missing; no files or version records were changed.");
    const result = restoreModFiles(rollback, rollback.targetDir);
    if (result.preserved) {
      rollback.needsReview = true;
      saveState(state);
      notifyUpdated(`${record.title || modSlug}: restored unchanged files and kept ${result.preserved} file(s) you changed after the update. The backup is retained; review the mod before trying another update.`);
      return { status: "needs-review", preserved: result.preserved };
    }
    record.version = rollback.fromVersion;
    record.fileStamps = rollback.fileStamps;
    // autoUpdateTriedTo stays on the failed release, so it is not fetched again.
    record.latestSeen = rollback.toVersion || record.latestSeen;
    restoredMessage = manual
      ? `${record.title || modSlug} restored to ${rollback.fromVersion || "its previous version"}.`
      : `${record.title || modSlug} ${rollback.toVersion || "update"} stopped ${entryTitleFor(record.baseGameSlug)} from starting, so the mod is back on ${rollback.fromVersion || "its previous version"}.`;
  }
  // Detach the completed backup before asynchronous cleanup so a new update
  // cannot recreate the same path while an old deletion is still in flight.
  delete record.rollback;
  saveState(state);
  // Persist the restored identity before retiring its only recovery copy. A
  // failed state write can then retry the already-restored files safely.
  const retiredDir = `${rollback.dir}.retired-${crypto.randomUUID()}`;
  try {
    fs.renameSync(rollback.dir, retiredDir);
    fs.rm(retiredDir, { recursive: true, force: true }, () => {});
  } catch (error) {
    console.warn(`[mod-update] ${modSlug}: restored; backup cleanup deferred:`, error?.message || error);
  }
  if (restoredMessage) notifyUpdated(restoredMessage);
  return { status: "restored" };
}

/** The first launch after a mod update decides whether its old files are still needed. */
function watchFirstLaunchAfterModUpdate(slug, child) {
  const mods = loadState().__mods__;
  if (!mods || typeof mods !== "object") return;
  const pending = Object.entries(mods)
    .filter(([modSlug, record]) => record?.rollback && !record.rollback.accepted && !record.rollback.needsReview && !record.rollback.interrupted && (record.baseGameSlug === slug || modSlug === slug))
    .map(([modSlug]) => modSlug);
  if (pending.length === 0) return;
  const startedAt = Date.now();
  let settled = false;
  const settle = (restore) => {
    if (settled) return;
    settled = true;
    for (const modSlug of pending) {
      try {
        settleModRollback(modSlug, restore);
      } catch (err) {
        console.warn(`[mod-update] rollback step failed for ${modSlug}:`, err?.message || err);
      }
    }
  };
  child?.once?.("error", () => settle(true));
  child?.once?.("exit", (code, signal) => settle(require("./services/updateLaunchOutcome").shouldRestoreAfterExit(code, signal, Date.now() - startedAt, UPDATE_CRASH_WINDOW_MS)));
  setTimeout(() => settle(false), UPDATE_KEEP_AFTER_MS);
}

const libraryCare=require("./services/libraryCare");
async function libraryStorage(){
  const state=loadState(), locations=[gamesRoot()], portable=[];
  for(const [slug,g] of Object.entries(state)){
    if(slug.startsWith("__") || !g || g.custom)continue;
    for(const [edition,r] of Object.entries(g.editions||{})){
      if(!r?.dir)continue;
      locations.push(r.dir);
      if(libraryCare.portableTarget(r,slug,edition,gamesRoot()) &&
          isPlayBoundManagedInstallDir(slug,r.dir) && hasManifest(r.dir) && !Object.values(state.__mods__||{}).some(m=>m?.baseGameSlug===slug))
        portable.push({slug,edition,label:entryTitleFor(slug)+" · "+(r.editionName||edition)});
    }
  }
  return {drives:await libraryCare.drives(locations),bytes:await win.webContents.session.getCacheSize(),portable,root:gamesRoot()};
}
async function relocateEdition(event,{slug,edition}){
  require("./services/playExperience").key(slug,edition);
  if(copyingGame)throw Error("A copy is already running.");
  copyingGame=true;
  try{
    const root=gamesRoot(), state=loadState(),game=state[slug],r=game?.editions?.[edition];
    const dest=libraryCare.portableTarget(r,slug,edition,root);
    if(!dest || game.custom || !isPlayBoundManagedInstallDir(slug,r.dir) || !exeOnDisk(r))
      throw Error("Only standalone managed editions can be copied.");
    const idle=()=>{
      if(activeInstallTask || autoUpdateRunning || checkingUpdates || experience.running(slug) || activeLaunches.has(slug) || saveOperationGuard.isBusy(slug))
        throw Error("Close the game and wait for transfers and save sync.");
    };
    const fresh=()=>{
      idle();
      const next=loadState();
      if(root!==gamesRoot() || JSON.stringify(next[slug])!==JSON.stringify(game) || Object.values(next.__mods__||{}).some(m=>m?.baseGameSlug===slug))
        throw Error("Installation changed or mods are present. Review the library.");
      return next;
    };
    fresh();
    const {bytes}=await libraryCare.inspect(r.dir);
    const answer=await dialog.showMessageBox(BrowserWindow.fromWebContents(event.sender),{
      type:"question",buttons:["Cancel","Copy and switch"],cancelId:0,defaultId:0,
      message:"Copy "+entryTitleFor(slug)+" to your current library?",
      detail:bytes.toLocaleString()+" bytes\n"+r.dir+"\n→ "+dest.dir+"\nThe original stays in place for recovery."
    });
    if(answer.response!==1)return false;
    fresh();
    await libraryCare.copyVerified(r.dir,dest.dir,idle);
    const next=fresh();
    next[slug].editions[edition]=dest;
    syncGameInstallSummary(next[slug]);
    saveState(next);
    return true;
  }finally{copyingGame=false;}
}
let updateReview,checkingUpdates=false,copyingGame=false;
async function reviewedUpdates(action,data){
  if(autoUpdateRunning || checkingUpdates || copyingGame)throw Error("A library check is already running.");
  const preview=action==="update-preview";
  const batch=preview?{id:require("node:crypto").randomUUID(),rows:[],at:Date.now()}:updateReview;
  updateReview=null;
  if(!batch || (!preview && (batch.id!==data?.id || Date.now()-batch.at>300000)))throw Error("Check for updates again.");
  checkingUpdates=true;
  if(!preview)autoUpdateRunning=true;
  try{
    if(!preview && (experience.playing() || activeInstallTask || !experience.transfer.canUpdate()))
      throw Error("Close running games and check your download schedule or pause setting.");
    if(!preview && !await remoteAutoUpdatesAllowed())throw Error("Updates are temporarily unavailable.");
    await autoUpdateInstalledEditions({preview,batch});
    if(preview)updateReview=batch;
    else for(const item of batch.rows)if(item.eligible){item.eligible=false;item.reason="Skipped · check again";}
    return {id:batch.id,rows:batch.rows.map(({fingerprint,...row})=>row)};
  }finally{
    checkingUpdates=false;
    if(!preview)autoUpdateRunning=false;
  }
}
function updateFingerprint(record){
  return JSON.stringify([record.dir,record.exe,record.version,record.filesInstalledAt,record.installedAt]);
}
async function autoUpdateInstalledEditions(review) {
  const state = loadState();
  for (const [slug, raw] of Object.entries(state)) {
    if (slug.startsWith("__") || !raw || typeof raw !== "object") continue;
    const game = ensureGameInstallRecord(raw);
    for (const [editionSlug, installed] of Object.entries(game.editions || {})) {
      if (!review && experience.deferDuringPlay(runAutoUpdates)) return;
      const row=review?.preview?{slug,editionSlug,title:entryTitleFor(slug)+" · "+(installed.editionName||editionSlug),
        fingerprint:updateFingerprint(installed)}:review?.batch.rows.find(r=>r.slug===slug && r.editionSlug===editionSlug && r.eligible);
      if(review && !row)continue;
      const skip=reason=>{
        if(!row)return;
        row.eligible=false;row.reason=reason;
        if(review.preview)review.batch.rows.push(row);
      };
      if(row && (activeLaunches.has(slug)||experience.running(slug)||saveOperationGuard.isBusy(slug))){skip("In use");continue;}
      if (activeLaunches.has(slug) || !exeOnDisk(installed) || !isPlayBoundManagedInstallDir(slug, installed.dir)) {skip("External or unavailable");continue;}
      // Don't replace an untested build's only recovery copy with another update.
      if (installed.rollback?.dir && fs.existsSync(installed.rollback.dir)) {skip("Verify previous update first");continue;}
      if(row && (row.fingerprint!==updateFingerprint(installed)||installed.store||installed.steamAppId||game.custom)){
        skip("Store-managed or installation changed");continue;
      }
      let entry;
      try {
        const editionEntry = catalogEntryFromEdition(await resolveEditionForInstall(slug, editionSlug));
        entry = { ...(catalogEntry(slug) || {}), ...(editionEntry || {}) };
      } catch (err) {
        skip("Check unavailable");
        console.warn(`[game-update] couldn't check ${slug}/${editionSlug}:`, err?.message || err);
        continue;
      }
      const fromVersion = normalizedVersion(installed.version);
      const toVersion = normalizedVersion(entry.versionLabel);
      if ([flatpakInstall.WRAPPER, require("./services/systemPackageInstall").WRAPPER].includes(path.basename(installed.exe || ""))) {
        skip("Managed by your operating system");
        continue;
      }
      if(row && Object.values(state.__mods__||{}).some(m=>m?.baseGameSlug===slug)){skip("Review installed mods");continue;}
      if (!AUTO_UPDATE_KINDS.includes(entry.kind)) {skip("Managed separately");continue;}
      if (!shouldUpdateEdition({ fromVersion, toVersion, triedVersion: installed.autoUpdateTriedTo })) {
        if(row && !review.preview)skip("Version changed");
        continue;
      }
      if(row){
        if(!review.preview && row.to!==toVersion){skip("Version changed");continue;}
        row.from=fromVersion;row.to=toVersion;row.size=entry.approxSize || "Size unknown";
        try{
          const {bytes}=await libraryCare.inspect(installed.dir);
          const disk=await fs.promises.statfs(installed.dir);
          if(disk.bavail*disk.bsize<bytes*2+512*1024*1024){skip("Low disk space");continue;}
        }catch(e){skip(e.code?"Review files first":e.message);continue;}
        if(review.preview){row.eligible=true;review.batch.rows.push(row);continue;}
        skip("Skipped · check again");
      }
      if (!(await remoteAutoUpdatesAllowed())) return;
      // Without a file record, only a kept copy of the old install makes this safe.
      try {
        if (!hasManifest(installed.dir) && !hasRollbackRoom(installed.dir)) {
          console.log(`[game-update] ${slug}/${editionSlug}: waiting for disk space to keep a rollback copy`);
          continue;
        }
      } catch {
        continue;
      }

      if((review ? experience.playing() : experience.deferDuringPlay(runAutoUpdates)) || !experience.transfer.canUpdate())return;
      const fresh = loadState();
      const record = fresh[slug]?.editions?.[editionSlug];
      if(row && (!record || activeInstallTask || experience.playing() || activeLaunches.has(slug) ||
          saveOperationGuard.isBusy(slug) || row.fingerprint!==updateFingerprint(record)))continue;
      if (record) {
        record.autoUpdateTriedTo = toVersion;
        saveState(fresh);
      }
      // installedAt survives reinstalls, so an earlier update records its own time.
      const installedAt = Date.parse(installed.filesInstalledAt || installed.installedAt || "");
      setCarryPlayerFiles({ installedAtMs: Number.isFinite(installedAt) ? installedAt : NaN });
      backgroundInstallActive = true;
      try {
        console.log(`[game-update] ${slug}/${editionSlug}: ${fromVersion} -> ${toVersion}`);
        const result = await installGame(slug, installed.dir, editionSlug);
        if (result?.status === "installed") {
          const after = loadState();
          if (after[slug]?.editions?.[editionSlug]) {
            const updated = after[slug].editions[editionSlug];
            // The reinstall replaced the record; keep the one-attempt-per-release
            // marker, or a version that never matches the label loops forever.
            updated.autoUpdateTriedTo = toVersion;
            updated.filesInstalledAt = new Date().toISOString();
            const rollbackDir = takeRollbackDir();
            if (rollbackDir) updated.rollback = { dir: rollbackDir, fromVersion, toVersion };
            saveState(after);
          }
          if(row)row.reason="Updated";
          notifyUpdated(`Updated ${entryTitleFor(slug)} to ${toVersion}.`);
          void telemetry.editionUpdated(editionInfoFor(slug, { editionSlug, fromVersion, toVersion }));
        }
      } catch (err) {
        // Install failures are already surfaced by installGame.
        console.warn(`[game-update] ${slug}/${editionSlug} failed:`, err?.message || err);
      } finally {
        setCarryPlayerFiles(null);
        backgroundInstallActive = false;
      }
    }
  }
}

async function downloadNewerThan(url, installedAt) {
  const since = Date.parse(installedAt || "");
  if (!url || !Number.isFinite(since)) return false;
  try {
    const res = await fetch(assertDownloadUrl(url), {
      method: "HEAD",
      redirect: "follow",
      headers: { "user-agent": "playbound-launcher" },
      signal: AbortSignal.timeout(10000),
    });
    const modified = Date.parse(res.headers.get("last-modified") || "");
    return res.ok && Number.isFinite(modified) && modified > since;
  } catch {
    return false;
  }
}

async function autoUpdateInstalledMods() {
  const mods = loadState().__mods__;
  if (!mods || typeof mods !== "object") return;
  for (const [slug, record] of Object.entries(mods)) {
    if (experience.deferDuringPlay(runAutoUpdates)) return;
    if (record?.rollback && (!record.rollback.accepted || record.rollback.needsReview)) continue;
    if (activeLaunches.has(record?.baseGameSlug) || activeLaunches.has(slug)) continue;
    let install;
    try {
      install = await fetchModInstall(slug);
    } catch (err) {
      console.warn(`[mod-update] couldn't check ${slug}:`, err?.message || err);
      continue;
    }
    // VPForums downloads go through the player's own sign-in, so never start one unprompted.
    if (/vpforums\.org/i.test(String(install.url || ""))) continue;
    const latest = install.latestVersion;
    const action = modUpdateAction({ record, downloadKind: install.downloadKind, latestVersion: latest });
    if (action === "none") continue;
    const remember = (fields) => {
      const fresh = loadState();
      if (fresh.__mods__?.[slug]) {
        Object.assign(fresh.__mods__[slug], fields);
        saveState(fresh);
      }
    };
    if (action === "remember") {
      // A download newer than this install is an update, even on the first check.
      if (!(await downloadNewerThan(install.url, record?.installedAt))) {
        remember({ latestSeen: latest });
        continue;
      }
    }
    if (!(await remoteAutoUpdatesAllowed())) return;
    if(experience.deferDuringPlay(runAutoUpdates) || !experience.transfer.canUpdate())return;
    remember({ autoUpdateTriedTo: latest });
    backgroundInstallActive = true;
    try {
      console.log(`[mod-update] ${slug}: updating to ${latest}`);
      const result = await installMod(slug, null);
      if (result?.status === "installed") {
        remember({ latestSeen: latest, autoUpdateTriedTo: latest });
        notifyUpdated(`Updated ${install.title || slug}.`);
      }
    } catch (err) {
      console.warn(`[mod-update] ${slug} failed:`, err?.message || err);
    } finally {
      backgroundInstallActive = false;
    }
  }
}

/** Our remote off switch. No answer counts as off: updates can always wait. */
async function remoteAutoUpdatesAllowed() {
  try {
    const res = await apiFetch(`${getApiBase()}/api/launcher/auto-updates`, {
      headers: { "user-agent": "playbound-launcher", accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    });
    return res.ok && (await res.json())?.enabled === true;
  } catch {
    return false;
  }
}

async function runAutoUpdates() {
  if (isAppQuitting || copyingGame || checkingUpdates || experience.deferDuringPlay(runAutoUpdates)) return;
  if (!experience.transfer.canUpdate() || autoUpdateRunning || loadSettings().autoUpdates === false) return;
  autoUpdateRunning = true;
  telemetry.note("game_updates");
  try {
    if (!(await remoteAutoUpdatesAllowed())) return;
    await autoUpdateInstalledEditions();
    await autoUpdateInstalledMods();
  } finally {
    autoUpdateRunning = false;
  }
}

async function ensureCatalogEntry(slug, forceRemote = false) {
  const existing = catalogEntry(slug);
  if (!forceRemote && existing && existing.kind && existing.kind !== "external") {
    registerCatalogEntryHosts(existing);
    return existing;
  }
  try {
    const res = await apiFetch(`${getApiBase()}/api/games/${encodeURIComponent(slug)}/install?installCapabilities=platform-routes-v2&worldPicker=9`, {
      headers: launcherApiHeaders(),
    });
    if (!res.ok) return existing || null;
    const entry = await res.json();
    if (!entry?.slug) return existing || null;
    registerCatalogEntryHosts(entry);
    const merged = {
      ...mergeCatalogEntry(existing, entry),
      fixes: entry.fixes ?? null,
      hostLaunch: entry.hostLaunch ?? null,
    };
    setCatalog([...catalog.filter((e) => e.slug !== entry.slug), merged]);
    saveCatalogCache(catalog);
    return merged;
  } catch (err) {
    console.warn(`ensureCatalogEntry(${slug}) failed:`, err.message || err);
    return existing || null;
  }
}

/** Fire-and-forget library sync. Never throws to callers. */
async function syncLibrary(slug, action, version, opts = {}) {
  const settings = loadSettings();
  const token = settings.launcherToken;
  if (!token) return;
  try {
    const body =
      opts.kind === "mod"
        ? {
            kind: "mod",
            slug,
            baseGameSlug: opts.baseGameSlug,
            action,
            version,
            ...(opts.installationId ? { installationId: opts.installationId } : {}),
          }
        : {
            slug,
            action,
            version,
            ...(opts.editionSlug ? { editionSlug: opts.editionSlug } : {}),
          };
    const res = await apiFetch(`${getApiBase()}/api/library/sync`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
        "user-agent": "playbound-launcher",
      },
      body: JSON.stringify({ ...body, platform: process.platform }),
    });
    if (!res.ok) {
      console.warn(`Library sync ${action} failed: HTTP ${res.status}`);
    }
  } catch (err) {
    console.warn("Library sync error:", err?.message || err);
  }
}

/** Retry a completed mod receipt if telemetry was offline at install time. */
async function reportModInstallTelemetry(slug) {
  const info = loadState().__mods__?.[slug];
  if (!info?.installationId || info.telemetryReported) return;
  const result = await telemetry.track("mod_installed", {
    modSlug: slug,
    baseGameSlug: info.baseGameSlug,
    installMethod: "launcher",
    version: info.version,
    installationId: info.installationId,
  });
  if (!result?.ok) return;
  const state = loadState();
  if (state.__mods__?.[slug]?.installationId === info.installationId) {
    state.__mods__[slug].telemetryReported = true;
    saveState(state);
  }
}

async function retryModInstallTelemetry() {
  const mods = loadState().__mods__ || {};
  for (const [slug, info] of Object.entries(mods)) {
    if (info?.installationId && !info.telemetryReported) {
      await reportModInstallTelemetry(slug);
    }
  }
}

function buildContextPayload() {
  if (!context) return null;

  if (context.action === "install-mod") {
    const state = loadState();
    const baseSlug = context.mod?.baseGameSlug || null;
    const base = baseSlug ? state[baseSlug] : null;
    const basePath = base?.dir && fs.existsSync(base.dir) ? base.dir : null;
    const baseEntry = baseSlug ? catalogEntry(baseSlug) : null;
    const modInstalled = Boolean(state.__mods__?.[context.slug]);
    return {
      action: "install-mod",
      slug: context.slug,
      entry: context.mod
        ? {
            slug: context.mod.slug,
            title: context.mod.title,
            blurb: `Mod for ${context.mod.baseGameSlug}`,
            kind: context.mod.downloadKind,
            art: context.mod.art || ["#312e81", "#a78bfa"],
            approxSize: context.mod.approxSize || "",
          }
        : null,
      mod: context.mod || null,
      modError: context.modError || null,
      baseGameSlug: baseSlug,
      baseInstalled: Boolean(basePath),
      basePath,
      baseInCatalog: Boolean(baseEntry),
      installed: modInstalled,
      installedPath: modInstalled ? state.__mods__[context.slug].dir : null,
      defaultDir: baseSlug ? path.join(gamesRoot(), baseSlug) : null,
      join: null,
    };
  }

  const state = loadState();
  const local = state[context.slug];
  const entry = catalogEntry(context.slug) || (context.action === "play" && local?.custom ?
    {slug:context.slug, title:local.title, kind:"local", custom:true} : null);
  if (!entry) return { action: context.action, slug: context.slug, entry: null };
  const installed = state[entry.slug];
  let contentInstalled = Boolean(installed);
  if(context.action==="saves" && installed) {
    const chosen = context.editionSlug || DEFAULT_EDITION_SLUG;
    const local = ensureGameInstallRecord(installed);
    contentInstalled = Boolean(playableExePath(local.editions?.[chosen] || (local.editionSlug===chosen?local:null)));
  }
  let baseInstalled = false;
  if (entry.slug === 'arma-cold-war-assault-remastered') {
    const game = ensureGameInstallRecord(installed);
    const cwr = require('./services/armaCwr');
    const status = cwr.installStatus(cwr.editionInstall(game, context.editionSlug), context.editionSlug, context.modSlugs || []);
    contentInstalled = status.contentInstalled;
    baseInstalled = status.baseInstalled;
  }
  return {
    action: context.action,
    slug: entry.slug,
    entry,
    receiptPartyId: context.receiptPartyId,
    ...(context.action==="saves" ? {snapshotId:context.snapshotId} : {}),
    editionSlug: context.editionSlug || null,
    /*
     * Mods the link asked for alongside the game — the site's party
     * compatibility button sends the host's mod list this way so a member can
     * match their setup in one click. Already validated by parseDeepLink.
     */
    modSlugs: Array.isArray(context.modSlugs) ? context.modSlugs : [],
    returnView: context.returnView === "friends" ? "friends" : null,
    installed: contentInstalled,
    baseInstalled,
    installedPath: installed?.dir ?? null,
    defaultDir: path.join(gamesRoot(), entry.slug),
    join: context.action === "join"
      ? {
          host: context.host || "",
          port: context.port || 0,
          name: context.name || "",
          gameMod: context.gameMod || null,
          autoPick: context.autoPick === true,
        }
      : null,
  };
}
let activeInstallTask = null;
let activeDownloadSignal = null;

/**
 * The queue as the renderer is told about it.
 *
 * Built field by field in services/installQueueView.js rather than by
 * spreading the task: a task owns an AbortController, the promise the queue
 * chains on and the function that releases it, and a promise or a function in
 * an IPC payload makes the send fail silently. See that file for what that
 * cost us.
 */
function getInstallQueueSnapshot() {
  return toQueueSnapshot({ activeTask: activeInstallTask, tasks: installQueue });
}

async function waitBetweenInstalls(task) {
  if(task.cancelled || !experience.holding())return;
  task.message = "Waiting for gameplay to finish. Resume in Control Center.";
  broadcastInstallQueue();
  while(!task.cancelled && experience.holding()) await new Promise(resolve=>setTimeout(resolve,1500));
}

function broadcastInstallQueue() {
  if (!win || win.isDestroyed()) return;
  win.webContents.send("install-queue-updated", getInstallQueueSnapshot());
}

function sendProgress(payload) {
  let installPercent;
  if (activeInstallTask && (!payload.slug || payload.slug === activeInstallTask.slug)) {
    // Multiple editions can share a slug. Enqueueing one must not reset the other.
    if (payload.phase !== "queued" && (!payload.editionSlug || !activeInstallTask.editionSlug ||
        payload.editionSlug === activeInstallTask.editionSlug)) {
      // Nested installers also report "done". Only the owning queue job can finish.
      if (payload.phase === "done" && activeInstallTask.status !== "completed") return;
      updateInstallProgress(activeInstallTask, payload);
      installPercent = activeInstallTask.pct;
    }
  }
  const snapshot = getInstallQueueSnapshot();
  const enriched = {
    ...payload,
    installPercent,
    slug: payload.slug || activeInstallTask?.slug || null,
    editionSlug: payload.editionSlug || activeInstallTask?.editionSlug || null,
    title: payload.title || activeInstallTask?.title || null,
    queueCount: snapshot.totalCount,
    queue: snapshot,
    phaseStartedAt: activeInstallTask?.phaseStartedAt ?? null,
  };
  if (win && !win.isDestroyed()) {
    win.webContents.send("progress", enriched);
    win.webContents.send("install-queue-updated", snapshot);
  }
}

/**
 * `expectedBytes` is the size a resolver or the catalog already knows. Some
 * hosts (GitHub source archives, several mod mirrors) stream without a
 * Content-Length, and without a total the status bar could only show its
 * sliding "busy" animation for the whole download. With an estimate the bar
 * fills for real; it holds just short of full if the estimate was low, and
 * the final event reports the true size.
 */
async function downloadTo(url, dest, attempts = 3, extraHeaders = null, expectedBytes = 0, archiveSlug = null) {
  let lastErr;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      let current = assertDownloadUrl(url);
      let res = null;
      for (let hop = 0; hop < 8; hop++) {
        // A resolver may need to send a session cookie with the download. It is
        // only ever sent to the host it was issued for, never along a redirect.
        const sameOrigin = extraHeaders && new URL(current).origin === new URL(url).origin;
        res = await fetch(current, {
          headers: { "user-agent": "playbound-launcher", accept: "*/*", ...(sameOrigin ? extraHeaders : {}) },
          redirect: "manual",
          signal: activeDownloadSignal || undefined,
        });
        if (res.status >= 300 && res.status < 400) {
          const location = res.headers.get("location");
          if (!location) throw new Error("Redirect without location");
          current = assertDownloadUrl(new URL(location, current).toString());
          continue;
        }
        if (res.ok && res.body) {
          const mirror = await sourceForgeRedirect(res, current);
          if (mirror) {
            current = assertDownloadUrl(mirror);
            res = null;
            continue;
          }
        }
        break;
      }
      if (!res || !res.ok || !res.body) {
        throw new Error(`HTTP ${res ? res.status : "failed"}`);
      }
      /*
       * A mirror that has rotted usually does not 404 — it answers 200 with a
       * landing page, an interstitial or an error page. Downloading that gives
       * you a few KB of HTML named like an archive, which then fails at
       * extraction with something unreadable. Gradius did exactly this: its
       * host redirected to its own homepage and returned 13KB of HTML.
       *
       * Say so here instead, so the resilient loop can try the next source and
       * the player gets a sentence that names the problem.
       */
      const contentType = String(res.headers.get("content-type") || "").toLowerCase();
      if (contentType.includes("text/html") || contentType.includes("application/xhtml")) {
        throw new Error(
          `The download mirror returned a web page instead of a file (${current}). The link has probably moved.`
        );
      }
      const headerTotal = Number(res.headers.get("content-length")) || 0;
      const estimate = headerTotal ? 0 : Math.max(0, Math.round(Number(expectedBytes) || 0));
      const total = headerTotal || estimate;
      await fsp.mkdir(path.dirname(dest), { recursive: true });
      const file = fs.createWriteStream(dest);
      let received = 0;
      let lastSent = 0;
      // Emit initial download progress immediately so UI updates right away
      sendProgress({ phase: "downloading", received: 0, total });
      /*
       * Per attempt, not per call: a retry restarts the file at zero, and the
       * meter has to forget the previous attempt or it reports a rate computed
       * across the gap.
       */
      const meter = createTransferMeter();
      const signal=activeDownloadSignal||undefined;
      await writeDownloadBody(res.body, file, {
        signal,
        gate: bytes=>backgroundDownloadGate(bytes,signal,archiveSlug),
        onChunk(bytes) {
          received += bytes;
          const now = Date.now();
          if (now - lastSent > 250) {
            lastSent = now;
            // An estimate that turns out low must not report over 100%.
            const shown = estimate && received >= estimate ? Math.ceil(received / 0.99) : total;
            const { bytesPerSecond, etaMs } = meter.update(received, shown, now);
            sendProgress({ phase: "downloading", received, total: shown, bytesPerSecond, etaMs });
          }
        },
      });
      sendProgress({ phase: "downloading", received, total: headerTotal || received, etaMs: 0 });
      return;
    } catch (err) {
      lastErr = err;
      if (activeDownloadSignal?.aborted || String(err?.message || "").includes("Download cancelled")) {
        throw new Error("Download cancelled");
      }
      const cause = err && typeof err === "object" ? err.cause : null;
      const detail =
        (cause && (cause.code || cause.message)) ||
        (err instanceof Error ? err.message : String(err));
      console.warn(`[download] attempt ${attempt}/${attempts} failed: ${detail}`);
      try {
        await fsp.rm(dest, { force: true });
      } catch {
        /* ignore */
      }
      if (attempt < attempts) {
        // A gateway error is the host's CDN having a moment (GitHub's release
        // assets return 504 in bursts); give it longer than a dropped packet.
        const gateway = /HTTP (502|503|504)\b/.test(String(err?.message || ""));
        await new Promise((r) => setTimeout(r, (gateway ? 4000 : 1000) * attempt));
        continue;
      }
      if (["EPERM", "EACCES", "EBUSY"].includes(err?.code)) {
        const failure = new Error(
          `PlayBound couldn't write the download file "${dest}" (${err.code}). Another program or security software may be blocking it. Close any program using the file and check Windows Security's Protection history, then retry.`,
          { cause: err }
        );
        failure.code = err.code;
        throw failure;
      }
      if (/UND_ERR_CONNECT_TIMEOUT|ETIMEDOUT|ConnectTimeoutError/i.test(String(detail))) {
        throw new Error(
          "Download failed: the host timed out after three attempts. Check your connection and retry the install; no game files were changed.",
          { cause: err }
        );
      }
      throw new Error(`Download failed (${detail})`, { cause: err });
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/** PlayBound-managed Temurin JDK (portable under userData). */
const managedJava = createManagedJava({
  userDataPath: app.getPath("userData"),
  loadSettings,
  saveSettings,
  downloadTo,
  onProgress: (payload) => sendProgress(payload),
});
GameLauncher.managedJavaResolver = () => managedJava.findManagedJavaBinary();

/** Ask before PlayBound downloads a portable third-party game runtime. */
async function confirmManagedRuntime({ name, purpose, source }) {
  const answer = await askBranded({
    type: "info",
    title: `PlayBound setup: ${name}`,
    eyebrow: "Game setup",
    icon: "runtime",
    message: `${name} is needed to ${purpose}`,
    detail: `PlayBound will download ${name} from ${source} and keep a private copy in its data folder. It will not change your system PATH. PlayBound will show progress while it downloads and prepares the runtime.`,
    component: (() => { const c = componentForRuntimeName(name); return c ? promptComponent(c.id) : null; })(),
    buttons: [`Install ${name}`, "Cancel"],
    defaultId: 0,
    cancelId: 1,
  });
  return answer.response === 0;
}

/** PlayBound-managed .NET Desktop Runtime for framework-dependent Windows titles. */
const managedDotNet = createManagedDotNet({
  userDataPath: app.getPath("userData"),
  loadSettings,
  saveSettings,
  downloadTo,
  onProgress: (payload) => sendProgress(payload),
  onBeforeInstall: () => confirmManagedRuntime({
    name: "Microsoft .NET Desktop Runtime",
    purpose: "run this game",
    source: "Microsoft",
  }),
});

/** dgVoodoo + HKCU DirectDraw COM for FreeTrain and similar titles. */
const directDrawWrapper = createDirectDrawWrapper({
  userDataPath: app.getPath("userData"),
  downloadTo,
  sendProgress: (payload) => sendProgress(payload),
});

/** Shared DOSBox Staging for TES: Arena official and later DOS titles. */
const managedDosBox = createManagedDosBox({
  userDataPath: app.getPath("userData"),
  loadSettings,
  saveSettings,
  downloadTo,
  onProgress: (payload) => sendProgress(payload),
  onBeforeInstall: () => confirmManagedRuntime({
    name: "DOSBox Staging",
    purpose: "run this classic DOS game",
    source: "the official DOSBox Staging project",
  }),
});
const managedRetroArch = createManagedRetroArch({
  userDataPath: app.getPath("userData"),
  downloadTo,
  extractArchive,
  onProgress: (payload) => sendProgress(payload),
  onBeforeInstall: () => confirmManagedRuntime({
    name: "RetroArch",
    purpose: "run this classic game",
    source: "the official RetroArch project",
  }),
});
const managedSteamCmd = createSteamCmdInstaller({
  userDataPath: app.getPath("userData"),
  tempPath: app.getPath("temp"),
  downloadTo,
  extractArchive,
  onProgress: (payload) => sendProgress(payload),
  onBeforeInstall: () => confirmManagedRuntime({
    name: "SteamCMD",
    purpose: "download this game's public files",
    source: "Valve",
  }),
});
GameLauncher.managedDosBoxResolver = () => managedDosBox.findManagedDosBoxBinary();

/**
 * Prompt to install PlayBound-managed Java. Returns whether install succeeded.
 * @param {{ gameTitle?: string }} [opts]
 */
async function offerManagedJavaInstall(opts = {}) {
  const existing = managedJava.findManagedJavaBinary();
  if (existing) return { installed: true, alreadyPresent: true };

  const result = await askBranded({
    type: "info",
    title: "Java required",
    eyebrow: "Game setup",
    icon: "runtime",
    message: `${opts.gameTitle || "This game"} needs Java 17+`,
    detail:
      "PlayBound can download and install a private copy of Temurin JDK 17 for you (about 150–200 MB). It won’t change your system Java or PATH.",
    component: promptComponent("java"),
    buttons: ["Install Java", "Cancel"],
    defaultId: 0,
    cancelId: 1,
  });

  if (result.response !== 0) {
    return { installed: false, cancelled: true };
  }

  void telemetry.track("java_runtime_install_started", { version: "17" });
  sendProgress({ phase: "java", message: "Downloading Java 17…" });
  const outcome = await managedJava.ensureManagedJava();
  if (outcome.ok && outcome.javaBin) {
    void telemetry.track("java_runtime_install_succeeded", { version: "17" });
    sendProgress({ phase: "java", message: "Java 17 ready — launching…" });
    return { installed: true, javaBin: outcome.javaBin };
  }

  const error = outcome.error || "Install failed";
  void telemetry.track("java_runtime_install_failed", { message: error });
  return { installed: false, error };
}

/**
 * A GitHub recipe that also names the publisher's own download (Airtime keeps
 * one on ninetysix.io) can fall back to it when GitHub's asset CDN fails —
 * otherwise a GitHub outage blocks an install that has a working source. Only
 * a URL for this platform that is a file, not a store or project page.
 */
function publisherFallbackUrls(entry, dl) {
  if (!/^github-/.test(String(entry?.kind || ""))) return [];
  const url = process.platform === "darwin" ? entry.urlMac || null
    : process.platform === "linux" ? entry.urlLinux || null
      : entry.url || null;
  if (!url || url === dl?.url || !/^https?:\/\//i.test(url)) return [];
  if (!/\.(zip|7z|rar|tar\.gz|tgz|tar\.xz|exe|msi|jar|adf|appimage|dmg)(\?|$)/i.test(new URL(url).pathname)) return [];
  return [url];
}

async function downloadResilientArtifact({
  slug, artifactId: requestedArtifactId, version, directUrl, fallbackUrls = [], dest,
  expectedSha256, archiveSlug, resolveDirectUrl, verifyPackage, packageName,
}) {
  const base = getApiBase();
  let resolved = null;

  try {
    const identity = requestedArtifactId
      ? `artifactId=${encodeURIComponent(requestedArtifactId)}`
      : `slug=${encodeURIComponent(slug)}`;
    const res = await fetch(`${base}/api/downloads?${identity}`, {
      headers: { "user-agent": "playbound-launcher", accept: "application/json" },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      resolved = await res.json();
    }
  } catch {
    /* fallback to directUrl */
  }

  /*
   * Mirror metadata is operational state and can lag the catalog. A resolved
   * artifact used to replace the catalog URL entirely, so one stale public/VPS
   * source returning 404 made an otherwise healthy install impossible. Always
   * retain the current catalog URL as the final source, deduped by URL.
   * HoloCure exposed this after its archive moved while the artifact row still
   * pointed at the previous location.
   */
  let sources = Array.isArray(resolved?.sources) ? [...resolved.sources] : [];
  // Try the archived edition before resolving an expiring ModDB link. Old
  // public entries can contain either an expired URL or the HTML file page.
  if (resolveDirectUrl) {
    const { isModdbSource } = require("./services/moddbDownload");
    sources = sources.filter((source) => source.type !== "public" || !isModdbSource(source.url));
  }
  if (directUrl && !sources.some((source) => source?.url === directUrl)) {
    sources.push({ type: "public", url: directUrl, sourceId: "direct-catalog" });
  }
  // The publisher's own copy, for when the resolved host (usually GitHub) is down.
  for (const url of fallbackUrls) {
    if (url && !sources.some((source) => source?.url === url)) {
      sources.push({ type: "public", url, sourceId: "publisher-fallback" });
    }
  }
  const sha256 = expectedSha256 || resolved?.artifact?.sha256 || null;
  const artifactId = resolved?.artifact?.id || requestedArtifactId || slug;

  let lastErr = null;

  for (const source of sources) {
    const resolvePage = resolveDirectUrl && source.url === directUrl;
    const startTime = Date.now();
    let bytesReceived = 0;
    try {
      console.log(`[Mirror Resilience] Trying source: ${source.type} (${source.sourceId || source.url})`);
      const url = resolvePage ? await resolveDirectUrl() : source.url;
      await downloadTo(url, dest, 3, null, 0, archiveSlug);

      // Verify checksum
      if (sha256) {
        await verifyChecksumSha256(dest, sha256);
      }

      if (verifyPackage) await verifyPackage();

      const duration = Date.now() - startTime;
      const stats = await fsp.stat(dest).catch(() => ({ size: 0 }));
      bytesReceived = stats.size || 0;

      // Report telemetry asynchronously
      void fetch(`${base}/api/telemetry/downloads`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "user-agent": "playbound-launcher" },
        body: JSON.stringify({
          artifactId,
          sourceId: source.sourceId || `src-${source.type}`,
          sourceType: source.type,
          // Enough for the server to register this artifact the first time it
          // sees it, rather than dropping the count for anything it does not
          // already know about.
          gameSlug: slug || null,
          version: resolved?.artifact?.version || version || null,
          filename: packageName || path.basename(dest),
          sourceUrl: source.type === "public" ? source.url : null,
          attemptedAt: new Date(startTime).toISOString(),
          completedAt: new Date().toISOString(),
          result: "success",
          bytesDownloaded: bytesReceived,
          downloadDuration: duration,
          checksumValid: true,
        }),
        signal: AbortSignal.timeout(5000),
      }).catch(() => {});

      return; // Success!
    } catch (err) {
      lastErr = err;
      const duration = Date.now() - startTime;
      const isChecksum = /checksum/i.test(String(err?.message || ""));

      // Report failure telemetry
      void fetch(`${base}/api/telemetry/downloads`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "user-agent": "playbound-launcher" },
        body: JSON.stringify({
          artifactId,
          sourceId: source.sourceId || `src-${source.type}`,
          sourceType: source.type,
          gameSlug: slug || null,
          version: resolved?.artifact?.version || version || null,
          filename: packageName || path.basename(dest),
          sourceUrl: source.type === "public" ? source.url : null,
          attemptedAt: new Date(startTime).toISOString(),
          completedAt: new Date().toISOString(),
          result: isChecksum ? "checksum_failure" : "connection_error",
          failureType: resolvePage || source.type !== "public"
            ? (isChecksum ? "Package checksum mismatch" : "Download failed")
            : err?.message || String(err),
          bytesDownloaded: bytesReceived,
          downloadDuration: duration,
          checksumValid: isChecksum ? false : null,
        }),
        signal: AbortSignal.timeout(5000),
      }).catch(() => {});

      try {
        await fsp.rm(dest, { force: true });
      } catch {}
    }
  }

  throw lastErr || new Error("All download sources failed.");
}

async function extractOverlayReplacing(archivePath, destDir, { merge = false } = {}) {
  /*
   * Staged beside the destination rather than in the system temp dir: the swap
   * below is a rename, and a rename across volumes fails with EXDEV. A games
   * folder on a second drive is the normal case, not an edge one.
   */
  const staging = path.join(destDir, `.playbound-overlay-${crypto.randomBytes(6).toString("hex")}`);
  await fsp.mkdir(staging, { recursive: true });
  try {
    await extractArchive(archivePath, staging);
    const entries = await fsp.readdir(staging, { withFileTypes: true });
    for (const item of entries) {
      const target = path.join(destDir, item.name);
      // Guard against a crafted archive escaping the destination.
      if (!pathUnderRoot(target, destDir)) {
        throw new Error(`Overlay archive contains an unsafe path: ${item.name}`);
      }
      const from = path.join(staging, item.name);
      // A merge keeps the player's own files inside folders the overlay also ships
      // (Quake II RTX's baseq2 next to the player's pak0.pak); the default replaces wholesale.
      if (merge && item.isDirectory() && fs.existsSync(target) && fs.statSync(target).isDirectory()) {
        await fsp.cp(from, target, { recursive: true, force: true });
        continue;
      }
      await fsp.rm(target, { recursive: true, force: true });
      await fsp.rename(from, target);
    }
  } finally {
    await fsp.rm(staging, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Whether a filename is a tar archive the launcher should hand to `tar`.
 *
 * `.tar.bz2` and plain `.tar` are included because upstreams publish them and
 * `tar -xaf` reads them; the old inline check listed only the three we happened
 * to have recipes for at the time.
 */
function isTarball(name) {
  return /\.(tar\.(gz|xz|bz2)|tgz|txz|tbz2?|tar)$/i.test(String(name || ""));
}

async function extractArchive(archivePath, destDir) {
  const lower = String(archivePath || "").toLowerCase();
  await fsp.mkdir(destDir, { recursive: true });
  if (lower.endsWith(".dmg")) {
    await extractDmg(archivePath, destDir);
  } else if (lower.endsWith(".pkg")) {
    await extractPkg(archivePath, destDir);
  } else if (lower.endsWith(".deb") && process.platform === "linux") {
    // Extract into this game directory without installing system packages or running maintainer scripts.
    await new Promise((resolve, reject) => {
      execFile("dpkg-deb", ["--extract", archivePath, destDir], error => error ? reject(error) : resolve());
    });
  } else if (isTarball(lower)) {
    /*
     * Tar must be tested before 7-Zip, not after. 7zip-bin ships a 7za for
     * linux and mac as well as win, so sevenZipBinary() is never null on the
     * two platforms that actually receive tarballs — which left this branch
     * unreachable. Worse, it failed quietly: 7-Zip treats gzip and xz as
     * single-file compressors, so it unwrapped one layer and dropped a bare
     * .tar into the game directory instead of the game, with a zero exit code
     * and nothing for the catch below to catch.
     */
    if (process.platform === "win32") {
      throw new Error("tar archives are not supported on Windows installs");
    }
    await new Promise((resolve, reject) => {
      const child = spawn("tar", ["-xaf", String(archivePath), "-C", String(destDir)], {
        windowsHide: true,
      });
      let err = "";
      child.stderr?.on("data", (d) => (err += d));
      child.on("error", reject);
      child.on("close", (code) =>
        code === 0 ? resolve() : reject(new Error(`tar extract failed: ${err || code}`))
      );
    });
  } else if (lower.endsWith(".rar") && process.platform === "win32") {
    // The bundled 7za is built without the RAR decoder. Windows tar is
    // libarchive and can extract RAR without installing another program.
    await new Promise((resolve, reject) => {
      const child = spawn("tar.exe", ["-xf", String(archivePath), "-C", String(destDir)], { windowsHide: true });
      let err = "";
      child.stderr?.on("data", (d) => (err += d));
      child.on("error", reject);
      child.on("close", (code) => code === 0 ? resolve() : reject(new Error(`RAR extract failed: ${err || code}`)));
    });
  } else if (sevenZipBinary()) {
    try {
      await extract7z(archivePath, destDir, (pct) =>
        sendProgress({ phase: "extracting", pct })
      );
    } catch (err) {
      const isSevenZipOnly = /\.(7z|rar)$/i.test(String(archivePath));
      if (isSevenZipOnly) {
        throw err;
      }
      console.warn("[7z] extract failed, falling back to system unzipper:", err?.message || err);
      await extractZip(archivePath, destDir);
    }
  } else {
    await extractZip(archivePath, destDir);
  }
  repairUnixExtractedBinaries(destDir);
  await unpackNestedArchives(destDir);
  await unpackLoneInnerArchive(archivePath, destDir);
}

/**
 * The table file in an installed VPX table's folder: the shallowest .vpx,
 * and among equals the largest, so a table beats a stray test or backup file.
 */
function findFirstVpxTable(root) {
  let level = [root];
  for (let depth = 0; depth <= 4 && level.length; depth++) {
    const next = [];
    const found = [];
    for (const dir of level) {
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isFile() && /\.vpx$/i.test(e.name)) found.push(full);
        else if (e.isDirectory()) next.push(full);
      }
    }
    if (found.length) {
      const size = (p) => { try { return fs.statSync(p).size; } catch { return 0; } };
      return found.sort((a, b) => size(b) - size(a))[0];
    }
    level = next;
  }
  return null;
}

/** First file called `name` (case-insensitive) under `root`, breadth-first, at most `maxDepth` levels down. */
function findFileNamed(root, name, maxDepth) {
  const wanted = String(name).toLowerCase();
  let level = [root];
  for (let depth = 0; depth <= maxDepth && level.length; depth++) {
    const next = [];
    for (const dir of level) {
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isFile() && e.name.toLowerCase() === wanted) return full;
        if (e.isDirectory()) next.push(full);
      }
    }
    level = next;
  }
  return null;
}

/**
 * A zip whose only content is the real package for this OS.
 *
 * Visual Pinball X ships its Mac build as a zip holding one .dmg, and its Linux
 * build as a zip holding one .tar.gz, so a single extraction left nothing to
 * run. When the outer archive unpacks to exactly one disk image or tarball,
 * unpack that too and drop it. Only one level, and only for those formats, so
 * a game that legitimately ships data archives is left alone.
 */
async function unpackLoneInnerArchive(archivePath, destDir) {
  if (!/\.zip$/i.test(String(archivePath || ""))) return;
  let names;
  try {
    names = fs.readdirSync(destDir).filter((n) => !n.startsWith(".") && n !== "__MACOSX");
  } catch {
    return;
  }
  if (names.length !== 1) return;
  const inner = path.join(destDir, names[0]);
  const lower = names[0].toLowerCase();
  if (!(lower.endsWith(".dmg") || isTarball(lower))) return;
  if (lower.endsWith(".dmg") && process.platform !== "darwin") return;
  if (isTarball(lower) && process.platform === "win32") return;
  try {
    if (!fs.statSync(inner).isFile()) return;
  } catch {
    return;
  }
  await extractArchive(inner, destDir);
  await fsp.rm(inner, { force: true });
}

/* ── executable discovery ──────────────────────────────────── */

/**
 * The name hint to search an install with.
 *
 * `exeHint` is the explicit field, but most recipes only carry
 * `knownExePaths` — and findExecutable never looked at those, so a package
 * shipping more than one .exe fell through to "largest wins". Streets of Rage
 * Remake ships SorR.exe beside the bigger SorMaker.exe, its level editor, so
 * Play opened the editor and told the player to unlock it. The recipe had said
 * SorR.exe all along; nothing was reading it at install time.
 *
 * Basenames are enough: findExecutable matches the hint against file names.
 */
function exeHintFor(entry) {
  if(process.platform==="win32" && entry?.slug==="star-wars-jedi-knight-ii" && entry.editionSlug==="jk2mv")return "jk2mvmp.exe";
  // A per-platform or corrected hint from the catalog's fixes wins.
  const fixedHint = normalizeExeHint(catalogFixes.exeHint(fixesForEntry(entry), process.platform));
  if (fixedHint) return fixedHint;
  // Arma: Cold War Assault Remastered installs through its own code path (armaCwrInstall).
  if (entry?.slug === "arma-cold-war-assault-remastered") return process.platform === "win32" ? "PoseidonGame.exe" : "PoseidonGame";
  const hint = entryExeHint(entry);
  if (hint && !isUninstallerExe(hint)) return hint;
  const bases = knownExecutablePathsFor(entry)
    .map((raw) => {
      try {
        // Catalog entries can mix Windows and Unix paths on any host.
        return path.win32.basename(expandWinPath(String(raw)));
      } catch {
        return "";
      }
    })
    .filter((b) => Boolean(b) && !isUninstallerExe(b));
  return bases.length > 0 ? bases.join("|") : undefined;
}

/**
 * A catalog path can describe an installer helper rather than a game binary.
 * Unknown Horizons is launched via run_uh.bat → bundled python + run_uh.py;
 * that bat is a valid discovery target (GameLauncher resolves it at spawn).
 */
const { ambiguousName, validGameTarget, externalRemoval, storeHandoff } = require("./services/importUninstall");
function installedSourceMod(folder) {
  // Scans run often. Reuse the cached Steam library list instead of
  // spawning registry queries for every poll of the external installer.
  for (const steamRoot of steamLibraryRoots()) {
    const marker = sourceSdkMod.inspectMod(folder, { steamRoot });
    if (marker && fs.existsSync(path.join(steamRoot, process.platform === "win32" ? "steam.exe" : "steam.sh"))) return marker;
  }
  return null;
}
function acceptsKnownExecutable(entry, candidate) {
  const folder = entry?.fixes?.sourceSdk2013Mod;
  if (folder) {
    const marker = installedSourceMod(folder);
    return Boolean(candidate && marker && sameFsPath(candidate, marker));
  }
  if (sourceSdkMod.isModMarker(candidate)) return false;
  if (!validGameTarget(entry?.slug, candidate)) return false;
  return entry?.slug !== "firestorm" || require("./services/totemArts").isFirestormClient(candidate);
}

/** Recipe paths plus the catalog fixes' extra paths (vendor defaults, Steam library paths). */
function knownExecutablePathsFor(entry) {
  const paths = [...(entry?.knownExePaths || [])];
  paths.push(
    ...catalogFixes.extraExePaths(fixesForEntry(entry), {
      platform: process.platform,
      steamLibraryRoots: () => (typeof steamLibraryRoots === "function" ? steamLibraryRoots() : []),
    })
  );
  return entry?.slug === "firestorm" ? paths.filter(file => acceptsKnownExecutable(entry, file)) : paths;
}

function findExeFromUninstallRegistry(entry) {
  if (process.platform !== "win32" || !entry) return null;
  const titles = [
    String(entry.title || "").trim(),
    ...((entry.registryTitles || []).map((t) => String(t || "").trim())),
  ].filter(Boolean);
  // Deduplicate case-insensitively while preserving order.
  const seenTitles = new Set();
  const titleList = titles.filter((t) => {
    const k = t.toLowerCase();
    if (seenTitles.has(k)) return false;
    seenTitles.add(k);
    return true;
  });
  const knownBases = knownExecutablePathsFor(entry)
    .map((p) => path.basename(expandWinPath(p)).toLowerCase())
    .filter(base => base && !ambiguousName(base));
  const cacheKey = titleList.join("|") || knownBases.join("|") || entry.slug || "unknown";
  if (titleList.length === 0 && knownBases.length === 0) return null;

  const cached = uninstallExeCache.get(cacheKey);
  if (cached && Date.now() - cached.at < 5_000) return cached.exe;

  let exe = null;
  try {
    const ps = `
$ErrorActionPreference = 'SilentlyContinue'
$titles = @(${titleList.map((t) => JSON.stringify(t)).join(",")})
$bases = @(${knownBases.map((b) => JSON.stringify(b)).join(",")})
$paths = @(
  'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
)
$items = Get-ItemProperty $paths | Where-Object { $_.DisplayName -or $_.DisplayIcon -or $_.InstallLocation -or $_.UninstallString }
$hit = $null
# An installer writes whatever name it likes, and it is rarely ours to the
# character: "Metal Slug: Awakening" registers as "Metal Slug Awakening", and
# "Privateer Gemini Gold" as plain "Privateer". Comparing on letters and digits
# alone survives punctuation, and the prefix test runs both ways because the
# registered name is as often shorter than the catalog title as longer.
function Get-Norm([string]$s) { return ($s -replace '[^a-zA-Z0-9]', '').ToLower() }
foreach ($title in $titles) {
  if (-not $title) { continue }
  $nt = Get-Norm $title
  # Too short to be distinctive: a three-letter prefix would match half the
  # machine, and a wrong hit sends the player's Play button at another game.
  if ($nt.Length -lt 4) { continue }
  $hit = $items |
    Where-Object {
      if (-not $_.DisplayName) { return $false }
      $dn = Get-Norm $_.DisplayName
      if (-not $dn) { return $false }
      if ($dn -eq $nt) { return $true }
      if ($dn.Length -ge 6 -and $nt.StartsWith($dn)) { return $true }
      if ($nt.Length -ge 6 -and $dn.StartsWith($nt)) { return $true }
      $false
    } |
    Select-Object -First 1 DisplayName, InstallLocation, DisplayIcon, UninstallString
  if ($hit) { break }
}
if (-not $hit -and $bases.Count -gt 0) {
  $hit = $items | Where-Object {
    $icon = [string]$_.DisplayIcon
    $loc = [string]$_.InstallLocation
    $un = [string]$_.UninstallString
    foreach ($b in $bases) {
      if ($icon -and ($icon.ToLower().Contains($b))) { return $true }
      if ($loc -and (Test-Path (Join-Path $loc $b))) { return $true }
      if ($un -and ($un.ToLower().Contains($b))) { return $true }
    }
    $false
  } | Select-Object -First 1 DisplayName, InstallLocation, DisplayIcon, UninstallString
}
if (-not $hit) { return }
@{
  DisplayName = $hit.DisplayName
  InstallLocation = $hit.InstallLocation
  DisplayIcon = $hit.DisplayIcon
  UninstallString = [string]$hit.UninstallString
} | ConvertTo-Json -Compress
`;
    const out = execFileSync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", ps],
      { encoding: "utf8", timeout: 10_000, windowsHide: true, maxBuffer: 1024 * 1024 }
    ).trim();
    if (out) {
      const hit = JSON.parse(out);
      const icon = stripRegQuotes(hit.DisplayIcon);
      const uninstall = stripRegQuotes(hit.UninstallString);
      /*
       * Prefer searching the install folder for the recipe's known exe before
       * trusting DisplayIcon. Inno/NSIS often register a Configurator or their
       * own uninstaller as the icon; Lost Alpha's Configurator is the common
       * case. Seven Kingdoms AA leaves InstallLocation empty and only sets
       * UninstallString — dirname of that is the real install root.
       */
      let root = stripRegQuotes(hit.InstallLocation);
      if ((!root || !fs.existsSync(root)) && uninstall) {
        const unPath = uninstall.replace(/^"+|"+$/g, "").split(/\s+(?=\/|-)/)[0];
        const unDir = path.dirname(unPath);
        if (unDir && fs.existsSync(unDir)) root = unDir;
      }
      if (root && fs.existsSync(root)) {
          const candidates = [];
          if (entryExeHint(entry)) {
            const hint = entryExeHint(entry);
            candidates.push(path.join(root, hint));
            if (!/\.exe$/i.test(hint)) {
              candidates.push(
                path.join(root, `${hint}.exe`),
                path.join(root, "bin", `${hint}.exe`),
                path.join(root, "bins", `${hint}.exe`),
                path.join(root, "bin", hint),
                path.join(root, "bins", hint)
              );
            } else {
              candidates.push(path.join(root, "bin", hint), path.join(root, "bins", hint));
            }
          }
          candidates.push(
            path.join(root, "binaries", "system", "pyrogenesis.exe"),
            path.join(root, "bin", "hedgewars.exe"),
            path.join(root, "hedgewars.exe"),
            path.join(root, "bins", "XR_3DA.exe"),
            path.join(root, "bin", "XR_3DA.exe")
          );
          for (const raw of entry.knownExePaths || []) {
            const expanded = expandWinPath(raw);
            if (path.isAbsolute(expanded) && fs.existsSync(expanded)) {
              candidates.push(expanded);
            }
            const base = path.basename(expanded);
            if (base) {
              candidates.push(
                path.join(root, base),
                path.join(root, "bin", base),
                path.join(root, "bins", base),
                path.join(root, "binaries", "system", base)
              );
            }
            if (raw && !/[\\/]/.test(String(raw).slice(0, 1)) && /[\\/]/.test(String(raw))) {
              candidates.push(path.join(root, String(raw).replace(/\//g, path.sep)));
            }
          }
          for (const c of candidates) {
            if (c && fs.existsSync(c) && !isUninstallerExe(c)) {
              exe = c;
              break;
            }
          }
          if (!exe) {
            const want = new Set(
              [
                entryExeHint(entry) && path.basename(entryExeHint(entry)),
                ...(entry.knownExePaths || []).map((p) => path.basename(expandWinPath(p))),
              ]
                .filter(Boolean)
                .map((n) => n.toLowerCase())
            );
            const walk = (dir, depth) => {
              if (exe || depth > 4) return;
              let entries;
              try {
                entries = fs.readdirSync(dir, { withFileTypes: true });
              } catch {
                return;
              }
              for (const ent of entries) {
                if (exe) break;
                const full = path.join(dir, ent.name);
                if (ent.isDirectory()) walk(full, depth + 1);
                else if (ent.isFile() && want.has(ent.name.toLowerCase()) && !ambiguousName(ent.name) && !isUninstallerExe(full)) {
                  exe = full;
                }
              }
            };
            if (want.size) walk(root, 0);
          }
          if (!exe) {
            /*
             * A game whose recipe names no executable at all — a catalog row
             * added for testing, most often. Windows has just told us the
             * folder; refusing to look inside it means the player is told
             * their install was not found while it sits there complete.
             *
             * The choice is deliberately timid (see services/exeCandidates.js)
             * and returns nothing rather than guess badly, which leaves the
             * existing "choose the .exe in Library" path as the fallback.
             * Unknown Horizons: also collect .bat so run_uh.bat can win via
             * wanted basenames (there is no game .exe).
             */
            const listing = [];
            const collect = (dir, rel, depth) => {
              if (depth > 2 || listing.length > 400) return;
              let entries;
              try {
                entries = fs.readdirSync(dir, { withFileTypes: true });
              } catch {
                return;
              }
              for (const ent of entries) {
                const relPath = rel ? `${rel}/${ent.name}` : ent.name;
                if (ent.isDirectory()) collect(path.join(dir, ent.name), relPath, depth + 1);
                else if (/\.exe$/i.test(ent.name)) listing.push(relPath);
                else if (
                  isUnknownHorizonsSlug(entry?.slug) &&
                  /\.(bat|cmd)$/i.test(ent.name)
                ) {
                  listing.push(relPath);
                }
              }
            };
            collect(root, "", 0);
            const picked = chooseExeFromListing({
              files: listing,
              wanted: [
                entryExeHint(entry),
                ...knownExecutablePathsFor(entry).map((p) => expandWinPath(p)),
              ].filter(Boolean),
              title: entry.title,
              slug: entry.slug,
            });
            if (picked) exe = path.join(root, picked.split("/").join(path.sep));
          }
      }
      if (
        !exe &&
        icon &&
        /\.exe$/i.test(icon) &&
        !isUninstallerExe(icon) &&
        fs.existsSync(icon)
      ) {
        exe = icon;
      }
    }
  } catch (err) {
    console.warn("[install] uninstall registry lookup failed:", err instanceof Error ? err.message : err);
  }

  uninstallExeCache.set(cacheKey, { at: Date.now(), exe });
  return exe;
}

/**
 * Look under Settings → games directory (and gamesDir/<slug>) for expected exe names.
 * Prefer this before full-drive BFS so PlayBound-managed installs are found quickly.
 * @param {object} entry
 * @returns {string | null}
 */
function findExeUnderGamesDir(entry) {
  const settings = loadSettings();
  const gamesDir = settings.gamesDir || DEFAULT_GAMES_DIR;
  if (!gamesDir || !fs.existsSync(gamesDir)) return null;
  const want = new Set(expectedExeBasenames(entry).map((b) => b.toLowerCase()));
  if (!want.size) return null;

  const roots = [gamesDir];
  if (entry?.slug) {
    const slugDir = path.join(gamesDir, entry.slug);
    if (fs.existsSync(slugDir)) roots.unshift(slugDir);
  }

  const editionSubdirsToSkip = new Set(
    (entry?.editions || [])
      .map((e) => (e.slug || "").toLowerCase())
      .filter((s) => s && s !== DEFAULT_EDITION_SLUG && s !== "default")
  );
  editionSubdirsToSkip.add("playbound");
  editionSubdirsToSkip.add("community");

  const maxDepth = 5;
  const queue = roots.map((r) => ({ dir: r, depth: 0 }));
  const seen = new Set();

  while (queue.length) {
    const { dir, depth } = queue.shift();
    const key = dir.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isFile() && want.has(ent.name.toLowerCase()) && !ambiguousName(ent.name)) return full;
      if (ent.isDirectory() && depth < maxDepth && !shouldSkipScanDir(ent.name)) {
        if (entry?.slug && sameFsPath(dir, path.join(gamesDir, entry.slug))) {
          if (editionSubdirsToSkip.has(ent.name.toLowerCase())) continue;
        }
        queue.push({ dir: full, depth: depth + 1 });
      }
    }
  }
  return null;
}

/** existsSync on catalog knownExePaths only — no registry, no directory walk. */
/**
 * Bundle names a game might plausibly install as, e.g. "OpenRA.app".
 *
 * Exported shape is deliberately generous: a bundle is named for the product,
 * not the slug, and the two rarely match exactly ("tes-arena" → "OpenTESArena").
 */
function macAppCandidateNames(entry) {
  const names = new Set();
  const add = (value) => {
    const raw = String(value || "").trim();
    if (!raw) return;
    const base = raw.replace(/\.(exe|cmd|bat|app)$/i, "").trim();
    if (base) names.add(`${base}.app`);
  };
  add(entry?.title);
  add(entry?.slug);
  // "Aleph One" also ships as "AlephOne.app".
  if (entry?.title) add(String(entry.title).replace(/\s+/g, ""));
  // A hint with alternation ("ysoccer|ysoccer19") is a pattern, not a name.
  const hint = entryExeHint(entry);
  if (hint && !/[|\\/]/.test(hint)) add(hint);
  for (const raw of entry?.knownExePaths || []) {
    const base = path.basename(String(raw));
    if (/\.app$/i.test(base)) names.add(base);
  }
  return [...names];
}

/** The installed .app for this game under /Applications, or null. macOS only. */
function findMacApplication(entry) {
  if (process.platform !== "darwin") return null;
  const wanted = macAppCandidateNames(entry).map((n) => n.toLowerCase());
  if (wanted.length === 0) return null;

  let roots;
  try {
    roots = ["/Applications", path.join(app.getPath("home"), "Applications")];
  } catch {
    roots = ["/Applications"];
  }

  for (const root of roots) {
    let names;
    try {
      names = fs.readdirSync(root);
    } catch {
      continue;
    }
    // Case-insensitive: the filesystem usually is, but the recipe's casing and
    // the vendor's rarely agree, so never rely on an exact hit.
    for (const name of names) {
      if (!/\.app$/i.test(name)) continue;
      if (!wanted.includes(name.toLowerCase())) continue;
      const full = path.join(root, name);
      if (isAllowedExecutablePath(full)) return full;
    }
  }
  return null;
}

function findKnownPathOnly(entry) {
  if (entry?.fixes?.sourceSdk2013Mod) {
    return installedSourceMod(entry.fixes.sourceSdk2013Mod);
  }
  for (const raw of knownExecutablePathsFor(entry)) {
    const full = expandWinPath(raw);
    if (!full) continue;
    if (!acceptsKnownExecutable(entry, full)) continue;
    if (full.includes("*")) {
      const parts = full.split("*");
      const baseDir = parts[0].replace(/[\\/]+$/, "");
      const suffix = parts[1].replace(/^[\\/]+/, "");
      if (fs.existsSync(baseDir)) {
        try {
          const subdirs = fs.readdirSync(baseDir, { withFileTypes: true });
          for (const sub of subdirs) {
            const candidate = path.join(baseDir, sub.name, suffix);
            if (fs.existsSync(candidate) && isAllowedExecutablePath(candidate)) {
              return candidate;
            }
          }
        } catch {
          /* ignore */
        }
      }
      continue;
    }
    if (!fs.existsSync(full)) continue;
    /*
     * Catalog knownExePaths can name a vendor default outside PlayBound's games
     * folder (Unknown Horizons → C:\Unknown-Horizons). Same trust model as the
     * uninstall-registry hit below: remember the root so launch is allowed.
     */
    if (!isAllowedExecutablePath(full)) rememberLocatedRoot(full);
    if (isAllowedExecutablePath(full)) return full;
  }
  // Same paths, but under whichever Steam library the game actually landed in.
  const inSteam = findInSteamLibraries(entry);
  if (inSteam && isAllowedExecutablePath(inSteam)) return inSteam;
  return null;
}

/** Cheap check of Settings → gamesDir/<slug> without walking the whole tree. */
function findExeInSlugGamesDir(entry, gamesDir = loadSettings().gamesDir || DEFAULT_GAMES_DIR) {
  if (!gamesDir || !entry?.slug) return null;
  const slugDir = path.join(gamesDir, entry.slug);
  if (!fs.existsSync(slugDir)) return null;
  for (const base of expectedExeBasenames(entry)) {
    const candidates = [
      path.join(slugDir, base),
      path.join(slugDir, "binaries", "system", base),
    ];
    for (const c of candidates) {
      if (c && fs.existsSync(c) && isAllowedExecutablePath(c)) return c;
    }
  }
  return null;
}

function findSteamInstallExe(entry) {
  const appId = steamAppIdFor(entry);
  if (!appId) return null;
  let libraries = [];
  try {
    libraries = steamLibraryDirs();
  } catch {
    return null;
  }
  for (const lib of libraries) {
    try {
      const manifest = path.join(lib, "steamapps", `appmanifest_${appId}.acf`);
      if (!fs.existsSync(manifest)) continue;
      const installDir = /"installdir"\s*"([^"]+)"/i.exec(fs.readFileSync(manifest, "utf8"))?.[1];
      if (!installDir) continue;
      const dir = path.join(lib, "steamapps", "common", installDir);
      if (!fs.existsSync(dir)) continue;
      const exe = findExecutable(dir, exeHintFor(entry));
      if (exe) return exe;
    } catch {
      // One unreadable library must not stop the others being checked.
    }
  }
  return null;
}

/** Search only matching game folders in common store roots before opening a file picker. */
function findExeInStoreTitleDirs(entry, scanRoots, folderCache = new Map()) {
  if (process.platform !== "win32" || !entry?.title) return null;
  const normalize = (value) => String(value || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const titles = [entry.title, ...(entry.registryTitles || [])].map(normalize).filter(Boolean);
  titles.push(...catalogFixes.storeFolderNames(fixesForEntry(entry)).map(normalize));
  // "The Legend of X" installs as "Legend of X" as often as not.
  titles.push(...catalogTitleKeys(entry));
  const bases = expectedExeBasenames(entry);
  if (!titles.length) return null;
  /*
   * A recipe that names no executable still has a folder named for the game
   * in a store root. The only name expectedExeBasenames can offer then is the
   * slug's own .exe, which no store ships; the timid picker decides instead,
   * the same one the uninstall-registry match uses (services/exeCandidates).
   */
  const named = bases.filter((b) => b !== `${String(entry.slug || "").toLowerCase()}.exe`);
  const roots = scanRoots || require("./services/installationRoots").standardInstallationRoots({ drives: listFixedDriveRoots() }).gameRoots;
  for (const root of roots) {
    if (!folderCache.has(root)) {
      try { folderCache.set(root, fs.readdirSync(root, { withFileTypes: true })); } catch { folderCache.set(root, []); }
    }
    const folders = folderCache.get(root);
    for (const folder of folders) {
      if (!folder.isDirectory() || !titles.includes(normalize(folder.name))) continue;
      const gameDir = path.join(root, folder.name);
      if (!named.length) {
        const picked = pickExeInFolder(gameDir, entry);
        if (picked) {
          rememberLocatedRoot(picked);
          if (isAllowedExecutablePath(picked)) return picked;
        }
        continue;
      }
      const queue = [{ dir: gameDir, depth: 0 }];
      while (queue.length) {
        const next = queue.shift();
        if (!next || next.depth > 4) continue;
        let entries;
        try { entries = fs.readdirSync(next.dir, { withFileTypes: true }); } catch { continue; }
        for (const item of entries) {
          const full = path.join(next.dir, item.name);
          if (item.isFile() && bases.includes(item.name.toLowerCase()) && !isUninstallerExe(item.name)) {
            rememberLocatedRoot(full);
            if (isAllowedExecutablePath(full)) return full;
          }
          if (item.isDirectory() && next.depth < 4 && !shouldSkipScanDir(item.name)) {
            queue.push({ dir: full, depth: next.depth + 1 });
          }
        }
      }
    }
  }
  return null;
}

/** The game's .exe in a folder known to be its install, or null to let the player pick. */
function pickExeInFolder(dir, entry) {
  const listing = [];
  const collect = (d, rel, depth) => {
    if (depth > 2 || listing.length > 400) return;
    let items;
    try { items = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const item of items) {
      const relPath = rel ? `${rel}/${item.name}` : item.name;
      if (item.isDirectory()) {
        if (!shouldSkipScanDir(item.name)) collect(path.join(d, item.name), relPath, depth + 1);
      } else if (/\.exe$/i.test(item.name)) listing.push(relPath);
    }
  };
  collect(dir, "", 0);
  const picked = chooseExeFromListing({
    files: listing,
    wanted: [exeHintFor(entry), ...knownExecutablePathsFor(entry)].filter(Boolean).flatMap((h) => String(h).split("|")),
    title: entry?.title,
    slug: entry?.slug,
  });
  return picked ? path.join(dir, picked.split("/").join(path.sep)) : null;
}

function findKnownExecutable(entry) {
  const known = findKnownPathOnly(entry);
  if (entry?.fixes?.sourceSdk2013Mod) return known;
  if (known && acceptsKnownExecutable(entry, known)) return known;
  if (entry?.slug === "firestorm") {
    const exe = findExeInSlugGamesDir(entry);
    return acceptsKnownExecutable(entry, exe) ? exe : null;
  }
  // Before any guessing: Steam knows exactly where it put things.
  const steamExe = findSteamInstallExe(entry);
  if (steamExe && acceptsKnownExecutable(entry, steamExe)) return steamExe;
  const storeExe = findExeInStoreTitleDirs(entry);
  if (storeExe && acceptsKnownExecutable(entry, storeExe)) return storeExe;
  /*
   * macOS installs land in /Applications, and almost no recipe carries a mac
   * knownExePath — 28 of the 33 that define any are Windows-only. Every other
   * detection path below is Windows-shaped too: expectedExeBasenames only ever
   * emits .exe/.cmd/.bat, and the registry lookup does not exist here. So a
   * player could install a game, run it perfectly from Finder, and the launcher
   * would still show no Play button because nothing ever resolved an
   * executable. Looking in the Applications folders closes that gap without
   * needing a mac path added to every recipe.
   */
  const macApp = findMacApplication(entry);
  if (macApp) return macApp;
  const inSlugDir = findExeInSlugGamesDir(entry);
  if (inSlugDir && acceptsKnownExecutable(entry, inSlugDir)) return inSlugDir;
  /*
   * Never claim a store-installed edition from our own games directory.
   *
   * findExeUnderGamesDir matches on executable basename across the whole games
   * folder, with no notion of which edition a hit belongs to. An "external"
   * entry is by definition installed by Steam or another store, somewhere
   * outside that folder — so any match inside it is a *different edition of the
   * same game*, and accepting it marks the store edition installed against its
   * sibling's files. For a modded edition that is destructive: ensureEditionMods
   * then writes the mod loader into the vanilla install the player expected to
   * stay unmodified. HoloCure has exactly this shape (vanilla from itch.io,
   * multiplayer from Steam) and is where it was caught.
   */
  if (entry?.kind !== "external") {
    const underGames = findExeUnderGamesDir(entry);
    if (underGames && acceptsKnownExecutable(entry, underGames) && isAllowedExecutablePath(underGames)) return underGames;
  }
  const fromReg = findExeFromUninstallRegistry(entry);
  if (fromReg && acceptsKnownExecutable(entry, fromReg)) {
    /*
     * Windows' own record of where this game was installed.
     *
     * The path was being found and then thrown away: a game installed anywhere
     * but the default folder sits outside allowedExecutableRoots, so the guard
     * discarded the one answer that was actually authoritative and detection
     * reported nothing. Red Eclipse installed to a custom directory was never
     * found, even though its uninstall entry named the folder exactly.
     *
     * An uninstall key whose display name matches the catalog title is at
     * least as good as someone pointing at the file themselves, so it is
     * trusted the same way — recorded as a located root, which also means the
     * launch guard accepts it later instead of refusing to start what
     * detection just claimed to find.
     */
    rememberLocatedRoot(fromReg);
    if (isAllowedExecutablePath(fromReg)) return fromReg;
  }
  return null;
}

/** Game/content root for mods — prefer installRoot, else walk up from binaries/system. */
function resolveInstallDir(entry, exePath) {
  if (entry?.installRoot) {
    const root = expandWinPath(entry.installRoot);
    if (root && fs.existsSync(root)) return root;
  }
  const dir = path.dirname(exePath);
  if (/binaries[/\\]system$/i.test(dir)) {
    return path.resolve(dir, "..", "..");
  }
  if (path.basename(dir).toLowerCase() === "system" && fs.existsSync(path.resolve(dir, ".."))) {
    return path.resolve(dir, "..");
  }
  return dir;
}

function notifyInstallDetected(slug) {
  void telemetry.track("exe_located", { gameSlug: slug });
  if (win && !win.isDestroyed()) {
    win.webContents.send("install-detected", { slug });
  }
  /* Force so a stale pre-install prune batch cannot win the race. */
  void syncAllInstalledGames({ force: true });
  /*
   * Do not re-push an install deep-link here. markInstalled used to broadcast
   * the still-live `playbound://install/...` context, the renderer remounted
   * that panel, and auto-start fired again — so the same archive downloaded
   * in a loop until the launcher was closed.
   *
   * Library / detail views already refresh via `install-detected`. The
   * in-flight IPC call is what tells the deep-link panel it succeeded.
   */
  void maybeResumePendingMod(slug);
}

/**
 * Record a game's Steam-installed editions from Steam's own manifests.
 *
 * Steam installs on its schedule, not ours: a 2 GB download outlives the
 * ten-minute installer poll, and a `steam`-method edition (Lambda Wars) never
 * had one. The base game was then found by the drive scan, so the player saw
 * "Install detected" while the edition they installed stayed on Install.
 *
 * Only editions Steam actually installs are considered (see
 * services/steamEditions.js), and only when Steam reports the app fully
 * installed. An edition with a working record is left alone, unless that
 * record points at a dedicated-server binary.
 */
function recordSteamEditionInstalls(slug, editions) {
  if (!slug || !Array.isArray(editions)) return 0;
  let recorded = 0;
  let roots = null;
  for (const edition of editions) {
    const appId = steamEditions.editionSteamAppId(edition);
    const editionSlug = edition?.editionSlug || edition?.slug;
    if (!appId || !editionSlug) continue;
    const game = ensureGameInstallRecord(loadState()[slug]);
    if (!steamEditions.needsSteamDetection(game.editions?.[editionSlug], (p) => fs.existsSync(p))) continue;
    try {
      roots = roots || steamLibraryRoots();
      const steam = steamAppState(appId, roots);
      if (!steam.installed || !steam.contentDir || !isAllowedExecutablePath(steam.contentDir)) continue;
      const exe = findExecutable(steam.contentDir, steamEditions.editionExeHint(edition));
      if (!exe || steamEditions.isDedicatedServerExe(exe) || !isAllowedExecutablePath(exe)) continue;
      if (!pathUnderRoot(fs.realpathSync(exe), fs.realpathSync(steam.contentDir))) continue;
      const recipe = edition.installConfig?.playbound_installer || {};
      markInstalledFromExe(slug, {
        slug,
        kind: "external",
        steamAppId: appId,
        editionSlug,
        editionName: edition.editionName || edition.name,
        editionType: edition.editionType || edition.type,
        connectArgs: Array.isArray(recipe.connectArgs) ? recipe.connectArgs : undefined,
      }, exe, "steam");
      recorded++;
    } catch (err) {
      console.warn(`[steam-editions] ${slug}/${editionSlug}:`, err?.message || err);
    }
  }
  return recorded;
}

/** Watch Steam finish installing one edition after the hand-off (up to an hour). */
const steamEditionWatches = new Map();
function watchSteamEditionInstall(slug, edition) {
  const appId = steamEditions.editionSteamAppId(edition);
  const editionSlug = edition?.editionSlug || edition?.slug;
  if (!appId || !editionSlug) return;
  const key = `${slug}::${editionSlug}`;
  if (steamEditionWatches.has(key)) return;
  const started = Date.now();
  const timer = setInterval(() => {
    let done = Date.now() - started > 60 * 60 * 1000;
    try {
      if (!done && steamAppState(appId, steamLibraryRoots()).installed) {
        recordSteamEditionInstalls(slug, [edition]);
        done = true;
      }
    } catch {
      /* keep watching */
    }
    if (done) {
      clearInterval(timer);
      steamEditionWatches.delete(key);
    }
  }, 5000);
  timer.unref?.();
  steamEditionWatches.set(key, timer);
}

function markInstalledFromExe(slug, entry, exe, version) {
  if (version === "google-play-game" && baseballNine.applies(slug, entry)) {
    markInstalled(slug, {version, exe, dir:path.dirname(exe), importedExisting:true, editionSlug:DEFAULT_EDITION_SLUG});
    void syncAllInstalledGames({force:true});
    return {status:"installed",exe,version,editionSlug:DEFAULT_EDITION_SLUG};
  }
  if (version === "lutris" && starcraftLutris.applies(entry)) {
    markInstalled(slug, { version, exe, dir: path.dirname(exe), importedExisting: true,
      editionSlug: entry.editionSlug, editionName: entry.editionName, editionType: entry.editionType });
    void syncAllInstalledGames({force:true});
    return {status:"installed", exe, version, editionSlug:entry.editionSlug};
  }
  rememberLocatedRoot(exe);
  const dir = resolveInstallDir(entry, exe);
  markInstalled(slug, {
    version,
    exe,
    dir,
    editionSlug: entry?.editionSlug,
    editionName: entry?.editionName,
    editionType: entry?.editionType,
    connectArgs: Array.isArray(entry?.connectArgs) ? entry.connectArgs : undefined,
  });
  void syncAllInstalledGames({ force: true });

  /*
   * A copy we did not download still gets our setup: the game-assets overlay,
   * the classic-DOS config, edition post-install, OpenMW data. Fire-and-forget
   * for the same reason the mod setup below is — the game is registered and
   * playable already, and every one of these also runs again before launch or
   * is a no-op when the recipe does not configure it.
   */
  void applyOwnedCopySetup(slug, entry, dir, exe);

  // Modded editions finish setting themselves up here — this is the one point
  // every detection path (known path, registry, drive scan) converges on.
  // Failures are reported but not fatal: the same routine runs again before
  // launch, so a transient download error self-corrects rather than leaving
  // the install permanently broken.
  if (entry?.modLoader) {
    void ensureEditionMods(slug, entry, dir, exe)
      .catch((err) => {
        reportInstallFailed(slug, entry?.editionSlug || null, err, "mod-setup");
        if (win && !win.isDestroyed()) {
          win.webContents.send("install-scan", {
            slug,
            phase: "error",
            message: `Installed, but the mods aren't active yet: ${err?.message || err}`,
          });
        }
      })
      .finally(() => sendProgress({ phase: "done" }));
    return { status: "installed", version, exe, dir };
  }
  sendProgress({ phase: "done" });
  return { status: "installed", version, exe, dir };
}

function stopInstallerPoll() {
  installerPollGeneration++;
  installerPollSlug = null;
  installerPollOnComplete = null;
  if (installerPollTimer) {
    clearInterval(installerPollTimer);
    installerPollTimer = null;
  }
  if (exeScanDelayTimer) {
    clearTimeout(exeScanDelayTimer);
    exeScanDelayTimer = null;
  }
}

/** Complete a waiting installer poll for `slug`, resolving whoever awaits it. */
function completeInstallerPoll(slug, result) {
  if (slug && installerPollSlug && installerPollSlug !== slug) return false;
  const cb = installerPollOnComplete;
  stopInstallerPoll();
  if (cb) {
    try {
      cb(null, result);
    } catch (err) {
      console.warn("installerPoll onComplete failed:", err);
    }
    return true;
  }
  return false;
}

/** Stop a waiting installer poll for `slug`, failing whoever awaits it. */
function abortInstallerPoll(slug) {
  if (slug && installerPollSlug && installerPollSlug !== slug) return false;
  const cb = installerPollOnComplete;
  stopInstallerPoll();
  const err = new Error("Install cancelled");
  err.code = "INSTALL_CANCELLED";
  if (cb) {
    cb(err);
    return true;
  }
  return false;
}

async function discoverPostInstallerExecutable(entry, isCancelled = () => false) {
  if (process.platform !== "win32" || !entry) return null;
  const found = await discoverInProductFolders(entry, isCancelled);
  if (entry.slug === "firestorm") return acceptsKnownExecutable(entry, found) ? found : null;
  if (found || isCancelled()) return found;
  // Steam, Epic, GOG and EA keep their own install records; most store games
  // in the catalog name no executable, so this is where they are found.
  return findInStoreInventory(entry);
}

/**
 * Product folders named for the game under the usual install roots, plus
 * Start menu and desktop shortcuts.
 *
 * An "external" entry (a store or website hand-off) is searched too: the
 * player downloaded it themselves and it lands in Downloads, Program Files or
 * C:\Games like anything else. Only PlayBound's own games folder is left out
 * for it, because a match there is a different edition of the same game (see
 * findKnownExecutable).
 */
async function discoverInProductFolders(entry, isCancelled) {
  const settings = loadSettings();
  const drives = await new Promise((resolve) => {
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      "Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Select-Object -ExpandProperty DeviceID"],
      { encoding: "utf8", timeout: 8000, windowsHide: true }, (err, stdout) => {
        const found = err ? [] : String(stdout).split(/\r?\n/).map((line) => line.trim()).filter((line) => /^[A-Z]:$/i.test(line)).map((drive) => drive + "\\");
        resolve(found.length ? found : [path.parse(app.getPath("home")).root]);
      });
  });
  if (isCancelled()) return null;
  const locations = windowsDiscoveryRoots({
    drives, home: app.getPath("home"),
    gamesDir: entry?.kind === "external" ? undefined : settings.gamesDir || DEFAULT_GAMES_DIR,
  });
  const exe = await findInstalledExecutable({
    entry, ...locations, wanted: expectedExeBasenames(entry), isCancelled,
    readShortcutLink: (file) => shell.readShortcutLink(file),
  });
  if (!exe || isCancelled()) return null;
  rememberLocatedRoot(exe);
  return isAllowedExecutablePath(exe) ? exe : null;
}

function startInstallerPoll(slug, entry, version, onComplete, started = Date.now()) {
  abortInstallerPoll();
  stopExeScan(slug);
  installerPollSlug = slug;
  installerPollOnComplete = typeof onComplete === "function" ? onComplete : null;
  markPendingInstall(slug, version, {
    started,
    editionSlug: entry?.editionSlug,
    editionName: entry?.editionName,
    editionType: entry?.editionType,
  });

  const generation = installerPollGeneration;
  let discoveryInFlight = false;
  const maxMs = isDarkModSlug(entry?.slug || slug) ? tdmInstallerPollMaxMs() : 10 * 60 * 1000;
  const title = entry?.title || slug;

  /*
   * Two costs, polled at very different rates.
   *
   * findKnownExecutable falls back, on a miss, to a synchronous depth-5 walk
   * of the whole games directory plus a registry scan. Running that every
   * 1.5s for ten minutes is ~400 full walks on the main process, which blocks
   * IPC and makes the entire UI stutter while an install "finishes" — the
   * exact freeze the comment on startExeScan warns about, just scoped to the
   * games folder instead of the drive.
   *
   * The common case does not need any of it: an installer writes to a known
   * path, so the cheap existsSync list resolves it. Poll that every tick, and
   * let the expensive fallbacks run only occasionally, for the genuinely
   * unusual install that landed somewhere unlisted.
   */
  const DEEP_EVERY_N_TICKS = 8; // ~12s between deep checks at a 1.5s tick
  let tick = 0;

  let nextLutrisCheck = started + 30000;
  const tryKnownPath = ({ deep }) => {
    if (baseballNine.applies(slug, entry)) {
      if (deep && !discoveryInFlight) {
        discoveryInFlight=true;
        void baseballNine.discover(app,shell).then(file=>{
          if(file && generation===installerPollGeneration) markInstalledFromExe(slug,entry,file,"google-play-game");
        }).catch(()=>{}).finally(()=>{discoveryInFlight=false;});
      }
      return false;
    }
    if (version === "lutris" && starcraftLutris.applies(entry)) {
      if (!discoveryInFlight && Date.now() >= nextLutrisCheck) {
        nextLutrisCheck = Date.now() + 30000;
        discoveryInFlight = true;
        void starcraftLutris.discover().then(found => {
          if (!found || generation !== installerPollGeneration) return;
          markInstalledFromExe(slug, entry, found.exe, version);
        }).catch(err => console.warn("Lutris detection failed:", err.message))
          .finally(() => { discoveryInFlight = false; });
      }
      return false;
    }
    let known = findKnownPathOnly(entry);
    if (!known) {
      known = findExeInSlugGamesDir(entry);
    }
    if (!known && entry?.installDir && fs.existsSync(entry.installDir)) {
      known = findExecutable(entry.installDir, exeHintFor(entry));
    }
    if (known && !acceptsKnownExecutable(entry,known)) known = null;
    if (!known && deep) {
      invalidateUninstallCache(entry);
      known = findKnownExecutable(entry);
    }
    if (!known && deep && !discoveryInFlight) {
      discoveryInFlight = true;
      const cancelled = () => installerPollGeneration !== generation;
      void discoverPostInstallerExecutable(entry, cancelled).then((exe) => {
        if (!exe || cancelled()) return;
        const result = markInstalledFromExe(slug, entry, exe, version || "located");
        completeInstallerPoll(slug, result);
      }).catch((err) => console.warn("Post-installer discovery failed:", err?.message || err))
        .finally(() => { discoveryInFlight = false; });
    }
    if (!known) return false;
    stopExeScan(slug);
    const result = markInstalledFromExe(slug, entry, known, version || "located");
    completeInstallerPoll(slug, result);
    return true;
  };

  // Immediate check (installer may already be done / re-run); deep is fine once.
  if (tryKnownPath({ deep: true })) return;

  if (win && !win.isDestroyed()) {
    win.webContents.send("install-scan", {
      slug,
      phase: "waiting",
      message: `Waiting for the ${title} installer to finish…`,
    });
  }

  installerPollTimer = setInterval(() => {
    if (Date.now() - started > maxMs) {
      const cb = installerPollOnComplete;
      stopInstallerPoll();
      clearPendingInstaller(slug);
      // Keep the pending Library card so Play is Locate, not a vanished install.
      // Do not start a full-disk exe scan — that freezes the launcher.
      setPendingScanning(
        slug,
        false,
        `Couldn't find ${title} automatically — choose the .exe in Library.`
      );
      if (cb) {
        cb(new Error(`Couldn't find ${title} after its installer closed.`));
      }
      return;
    }
    tick += 1;
    tryKnownPath({ deep: tick % DEEP_EVERY_N_TICKS === 0 });
  }, 1500);
}

/** Resume watching pending installs after app restart. */
function resumePendingInstallerPoll() {
  const pending = getPendingInstaller();
  if (!pending || installerPollSlug) return;
  const info = loadState()[pending.slug];
  const started = Date.parse(pending.startedAt);
  const maxMs = isDarkModSlug(pending.slug) ? tdmInstallerPollMaxMs() : 10 * 60 * 1000;
  const elapsed = Date.now() - started;
  // The base catalog has no executable recipe for an interrupted edition.
  // Leave the library's Locate/Dismiss controls available for manual recovery.
  if (!info?.pending || exeOnDisk(info) || !Number.isFinite(elapsed) || elapsed < 0 || elapsed >= maxMs ||
      (info.editionSlug && info.editionSlug !== DEFAULT_EDITION_SLUG)) {
    clearPendingInstaller(pending.slug);
    if (info?.pending) setPendingScanning(pending.slug, false);
    return;
  }
  const entry = catalogEntry(pending.slug);
  if (entry) startInstallerPoll(pending.slug, entry, info.version, null, started);
}

function matchUninstallDump(entry, dump) {
  if (!Array.isArray(dump) || dump.length === 0) return null;
  const titles = [
    String(entry.title || "").trim().toLowerCase(),
    ...((entry.registryTitles || []).map((t) => String(t || "").trim().toLowerCase())),
  ].filter(Boolean);
  for (const row of dump) {
    const name = String(row.DisplayName || "").toLowerCase();
    const icon = stripRegQuotes(row.DisplayIcon);
    const loc = stripRegQuotes(row.InstallLocation);
    // A shared executable name or title prefix must not claim a sequel or tool.
    const normalize = (value) => value.replace(/[^\p{L}\p{N}]/gu, "");
    // Some installers register "Name 1.2.3". Drop that only when it is the
    // row's own version, so a numbered sequel still never matches.
    const version = String(row.DisplayVersion || "").trim().toLowerCase();
    const unversioned = version && name.trim().endsWith(` ${version}`) ? name.trim().slice(0, -version.length) : name;
    if (!titles.some((t) => normalize(name) === normalize(t) || normalize(unversioned) === normalize(t))) continue;
    if (
      icon &&
      /\.exe$/i.test(icon) &&
      !isUninstallerExe(icon) &&
      fs.existsSync(icon)
    ) {
      rememberLocatedRoot(icon);
      return icon;
    }
    if (loc && fs.existsSync(loc)) {
      for (const raw of knownExecutablePathsFor(entry)) {
        const base = path.basename(expandWinPath(raw));
        const c = path.join(loc, base);
        if (fs.existsSync(c) && !isUninstallerExe(c)) {
          rememberLocatedRoot(c);
          return c;
        }
      }
      const exe = findExecutable(loc, exeHintFor(entry));
      if (exe) {
        rememberLocatedRoot(exe);
        return exe;
      }
    }
    // Others record no install folder, only an uninstaller beside the game.
    // Accept just the program names the catalog lists there.
    const uninstaller = /^\s*(?:"([^"]+\.exe)"|(.+?\.exe)(?=\s|$))/i.exec(String(row.UninstallString || ""));
    const uninstallerPath = uninstaller?.[1] || uninstaller?.[2];
    if (!loc && uninstallerPath && path.isAbsolute(uninstallerPath)) {
      for (const raw of knownExecutablePathsFor(entry)) {
        const c = path.join(path.dirname(uninstallerPath), path.basename(expandWinPath(raw)));
        if (fs.existsSync(c) && !isUninstallerExe(c)) {
          rememberLocatedRoot(c);
          return c;
        }
      }
    }
  }
  return null;
}

let reviewedLibraryCandidates = new Map();
let latestLibraryScan = 0;

// Standalone editions (a fan server with its own launcher) already on this PC.
// The catalog lists where each one installs; `find` picks the detection method.
function findDetectableEditions(entry, record, find) {
  const found = [];
  for (const edition of Array.isArray(entry?.editions) ? entry.editions : []) {
    if (!edition?.slug || !edition.detect || exeOnDisk(record?.editions?.[edition.slug])) continue;
    const exe = find({ slug: entry.slug, title: edition.name, ...edition.detect });
    if (exe) found.push({ slug: edition.slug, name: edition.name, type: edition.type, exe });
  }
  return found;
}

async function listLibraryScanCandidates(includeFolder = false, report) {
  _steamLibraryDirs = null;
  const scanId = ++latestLibraryScan;
  _steamLibraryRoots = null;
  const installed = loadState();
  const found = [];
  const remaining = [];
  const registry = listUninstallRegistryDump();
  const stores = require("./services/discoverStoreGames");
  const [drives, registeredRoot] = process.platform === "win32" ?
    await Promise.all([stores.windowsStoreRoots(), stores.registeredSteamRoot()]) : [[], null];
  steamLibraryRoots(typeof registeredRoot === "string" ? registeredRoot : null);
  const scanRoots = process.platform === "win32" ? require("./services/installationRoots").standardInstallationRoots({ drives }) : {};
  const folderCache = new Map();
  const entries = catalog.filter(entry => entry?.slug);
  // The default argument reads settings from disk and unlocks the account
  // token. Resolve the directory once for this pass, never once per game.
  const gamesDir = loadSettings().gamesDir || DEFAULT_GAMES_DIR;
  let checked = 0, lastReport = 0;
  report?.("catalog", 0, entries.length);
  for (const entry of entries) {
    if (checked && checked % 12 === 0) {
      if (report && Date.now() - lastReport >= 100) {
        lastReport = Date.now();
        report("catalog", checked, entries.length);
      }
      await new Promise(resolve => setImmediate(resolve));
    }
    checked++;
    const existing = installed[entry.slug];
    if (exeOnDisk(existing)) continue;
    // Reuse exact Steam manifests and matching store folders before the registry.
    const known = findKnownPathOnly(entry) || findExeInSlugGamesDir(entry, gamesDir) ||
      findSteamInstallExe(entry) || findExeInStoreTitleDirs(entry, scanRoots.gameRoots, folderCache);
    if (known && acceptsKnownExecutable(entry,known)) {
      found.push({
        slug: entry.slug,
        title: entry.title || entry.slug,
        exe: known,
      });
    } else {
      remaining.push(entry);
    }
  }
  report?.("catalog", checked, entries.length);
  report?.("editions");
  const dump = await registry;
  if (remaining.length > 0) {
    await new Promise((r) => setImmediate(r));
    for (const entry of remaining) {
      const fromReg = matchUninstallDump(entry, dump);
      if (!fromReg || !acceptsKnownExecutable(entry, fromReg)) continue;
      found.push({
        slug: entry.slug,
        title: entry.title || entry.slug,
        exe: fromReg,
      });
    }
  }
  for (const entry of entries) {
    const editions = entry?.slug ? findDetectableEditions(entry, installed[entry.slug], (recipe) =>
      findKnownPathOnly(recipe) || matchUninstallDump(recipe, dump)) : [];
    if (!editions.length) continue;
    // One row per game: every edition found joins the same library card. A server
    // can keep its own client in a folder named after the game, so beside one
    // only the base game's listed path counts as the base game.
    const candidate = found.find((row) => row.slug === entry.slug);
    const base = candidate && findKnownPathOnly(entry);
    if (base && normalizeFsPath(base) === normalizeFsPath(candidate.exe)) {
      candidate.editions = editions;
      continue;
    }
    if (candidate) found.splice(found.indexOf(candidate), 1);
    found.push({ slug: entry.slug, title: `${entry.title || entry.slug} (${editions.map((edition) => edition.name).join(", ")})`,
      exe: editions[0].exe, editions, editionsOnly: true });
  }
  report?.("stores");
  if (process.platform === "win32") {
    const inventory = require("./services/storeInventory").readStoreInventory({
      steamRoots: steamLibraryDirs(), epicManifestRoots: scanRoots.epicManifestRoots, gameRoots: scanRoots.gameRoots,
      gogProducts: new Set(entries.map(entry => entry.gogPresenceId).filter(Boolean)),
      uninstallRows: dump, findExecutable,
    });
    const installedRecords = Object.values(installed).flatMap((record) => [record, ...Object.values(record?.editions || {})]);
    const knownPaths = new Set([...found, ...found.flatMap((row) => row.editions || []), ...installedRecords]
      .filter((item) => item?.exe).map((item) => normalizeFsPath(item.exe)));
    for (const item of inventory) {
      // Preserve store identity when a catalog folder found the same install.
      const inInstall = (exe) => {
        if (!exe) return false;
        const relative = path.relative(item.dir, exe);
        return relative && relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
      };
      if (installedRecords.some((record) => inInstall(record?.exe) && exeOnDisk(record))) continue;
      const catalogMatch = found.find((candidate) => !candidate.editionsOnly && inInstall(candidate.exe));
      const matchedGogTask = catalogMatch && item.store === "gog" && item.gogPrimary &&
        entries.some(entry => entry.slug === catalogMatch.slug && entry.gogPresenceId === item.storeId);
      if (catalogMatch && (matchedGogTask || ["steam", "epic", "ea"].includes(item.store))) {
        Object.assign(catalogMatch, { exe: item.store === "steam" ? catalogMatch.exe : item.exe, store: item.store, storeId: item.storeId, storeNamespace: item.storeNamespace, storeItemId: item.storeItemId, dir: item.dir });
        knownPaths.add(normalizeFsPath(item.exe));
      }
      /*
       * A store install of a catalog game the name checks above missed: the
       * recipe names no executable (most store titles), so it would otherwise
       * be listed as an unknown custom program instead of the game.
       */
      if (!catalogMatch) {
        const entry = remaining.find((candidate) =>
          !found.some((row) => row.slug === candidate.slug) &&
          !exeOnDisk(installed[candidate.slug]) &&
          storeRecordMatchesEntry(candidate, item, storeMatchContext(candidate)));
        if (entry) {
          const exe = (item.store === "steam" ? findExecutable(item.dir, exeHintFor(entry)) : null) || item.exe;
          found.push({ slug: entry.slug, title: entry.title || entry.slug, exe, dir: item.dir,
            store: item.store, storeId: item.storeId, storeNamespace: item.storeNamespace, storeItemId: item.storeItemId });
          knownPaths.add(normalizeFsPath(item.exe));
          knownPaths.add(normalizeFsPath(exe));
          continue;
        }
      }
      if (knownPaths.has(normalizeFsPath(item.exe)) || exeOnDisk(installed[item.slug])) continue;
      found.push({ ...item, custom: true });
      knownPaths.add(normalizeFsPath(item.exe));
    }
  }
  const detected = new Set(found.map(game => game.slug));
  const catalogSteam = new Map(entries.map(entry => [String(steamAppIdFor(entry) || steamAppIdForEntry(entry)), entry]));
  const home = app.getPath("home");
  const unix = require("./services/unixLibraryLocations");
  const mounted = process.platform === "win32" ? [] : await unix.mountedVolumes(home, process.platform);
  const steamRoots = new Set(steamLibraryRoots());
  if (process.platform !== "win32") steamRoots.add(path.join(home, "SteamLibrary"));
  for (const volume of mounted) {
    for (const name of ["", "Steam", "SteamLibrary", "Games/SteamLibrary"]) steamRoots.add(path.join(volume, name));
  }
  const imports = await require("./services/discoverSteamGames").discoverSteamGames(steamRoots);
  for (const game of imports) {
    const match = catalogSteam.get(game.steamId);
    if (match) {
      if (exeOnDisk(installed[match.slug]) || detected.has(match.slug)) continue;
      const known = findSteamInstallExe(match);
      if (known) {
        found.push({ slug: match.slug, title: match.title, exe: known });
        detected.add(match.slug);
        continue;
      }
    }
    if (!installed[game.slug] && !found.some(row => row.slug === game.slug ||
      (row.dir && normalizeFsPath(row.dir) === normalizeFsPath(game.dir)) ||
      normalizeFsPath(row.exe) === normalizeFsPath(game.exe))) {
      found.push({ ...game, store: "steam", storeId: game.steamId });
    }
  }
  if (process.platform === "win32") {
    const { discoverEpicGames, discoverGogGames, discoverRegisteredGames, discoverXboxGames } = require("./services/discoverStoreGames");
    const gogRoots = new Set(["C:\\GOG Games", path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "GOG Galaxy", "Games")]);
    for (const drive of drives) {
      gogRoots.add(path.join(drive, "GOG Games"));
      gogRoots.add(path.join(drive, "GOG"));
    }
    const stores = await Promise.all([
      discoverEpicGames(path.join(process.env.ProgramData || "C:\\ProgramData", "Epic/EpicGamesLauncher/Data/Manifests")),
      discoverGogGames(gogRoots),
      discoverXboxGames(drives),
      discoverRegisteredGames(await registry),
      require("./services/knownWindowsGames").discoverKnownWindowsGames(
        [...scanRoots.gameRoots, ...drives, ...[...steamRoots].map(root => path.join(root, "steamapps", "common"))],
        dump.map(row => row.InstallLocation)),
    ]);
    const usedPaths = new Set([...Object.values(installed), ...found].filter(g => g?.exe).map(g => normalizeFsPath(g.exe)));
    for (const game of stores.flat()) {
      const key = normalizeFsPath(game.exe);
      if (installed[game.slug] || detected.has(game.slug) || usedPaths.has(key)) continue;
      if (game.slug.startsWith("custom-known-")) {
        const sameTitle = row => String(row?.title || "").toLowerCase() === game.title.toLowerCase();
        if ([...found, ...Object.values(installed)].some(row => sameTitle(row) && (row?.dir && normalizeFsPath(row.dir) === normalizeFsPath(game.dir)))) continue;
        const entry = catalogEntryByTitle(game.title);
        if (entry) {
          if (detected.has(entry.slug) || exeOnDisk(installed[entry.slug])) continue;
          found.push({ slug: entry.slug, title: entry.title, dir: game.dir, exe: game.exe, review: true });
          detected.add(entry.slug);
          usedPaths.add(key);
          continue;
        }
      }
      detected.add(game.slug);
      usedPaths.add(key);
      found.push(game);
    }
  }
  if (process.platform !== "win32") {
    const { discoverMacGames, discoverLinuxGames } = require("./services/discoverNativeGames");
    const native = process.platform === "darwin"
      ? await discoverMacGames(home, mounted.map(volume => path.join(volume, "Applications")))
      : await discoverLinuxGames(home);
    native.push(...await unix.discoverUnixFolders(home, process.platform, unix.unixLibraryLocations(home, process.platform), mounted));
    const used = new Set([...Object.values(installed), ...found].filter(g => g?.exe).map(g => normalizeFsPath(g.exe)));
    for (const game of native) {
      if (installed[game.slug] || used.has(normalizeFsPath(game.exe))) continue;
      used.add(normalizeFsPath(game.exe));
      found.push(game);
    }
  }
  let truncated = false;
  const roots = new Set(loadSettings().libraryScanRoots || []);
  if (includeFolder) {
    const picked = await dialog.showOpenDialog(win, { title: "Choose a game library folder", properties: ["openDirectory"] });
    if (!picked.canceled && picked.filePaths[0]) {
      roots.add(picked.filePaths[0]);
      saveSettings({...loadSettings(), libraryScanRoots:[...roots]});
    }
  }
  const used = new Set([...Object.values(installed), ...found].map(game => game?.exe && normalizeFsPath(game.exe)));
  for (const root of roots) {
      const { games, truncated: limited } = await require("./services/scanGameFolder").scanGameFolder(root);
      truncated ||= limited;
      for (const game of games) if (!used.has(normalizeFsPath(game.exe))) {
        used.add(normalizeFsPath(game.exe));
        found.push(game);
      }
  }
  report?.("matches");
  const ignored = new Set(loadSettings().ignoredLibraryCandidates || []);
  if (scanId !== latestLibraryScan) return { games: [], truncated:false };
  const unique = require("./services/uniqueLibraryInstalls").uniqueLibraryInstalls(found, Object.values(installed).filter(record => record && exeOnDisk(record)));
  reviewedLibraryCandidates = new Map(unique.map(game => [game.slug, game]));
  const games = unique.filter(game => !ignored.has(game.slug)).map(({ slug, title, review, provider, exe, editions }) => ({
    slug, title, review, provider, reviewPath: review ? exe : undefined,
    editionSlugs: editions?.map(edition => edition.slug),
  }));
  return { rootCount: roots.size, games, truncated };
}

function importRecordDigest(record) {
  return require("node:crypto").createHash("sha256").update(JSON.stringify(record)).digest("hex");
}

async function addScannedLibraryGames(slugs, progress, detected) {
  let lastUpdate = 0;
  const reviewed = detected?.candidates || reviewedLibraryCandidates;
  const selected = [...new Set(Array.isArray(slugs) ? slugs : [])].filter(slug => reviewed.has(slug));
  const verified = [];
  // Bound filesystem concurrency even on removable drives. Don't hold a
  // state snapshot while waiting for I/O: installs can finish in the meantime.
  for (let i = 0; i < selected.length; i += 16) {
    const batch = await Promise.all(selected.slice(i, i + 16).map(async slug => {
      const candidate = reviewed.get(slug);
      const custom = Boolean(candidate.custom || candidate.provider || candidate.steamId);
      const entry = custom ? null : catalogEntry(slug);
      if (!custom && !entry) return;
      try {
        await fs.promises.access(candidate.exe);
        const dir = candidate.dir || resolveInstallDir(entry, candidate.exe);
        if (!dir) return;
        await fs.promises.access(dir);
        return { slug, candidate, custom, entry, dir };
      } catch { /* A reviewed installation can disappear before import. */ }
    }));
    if (detected ? !detected.current() : reviewed !== reviewedLibraryCandidates) return { added: [] };
    verified.push(...batch.filter(Boolean));
    const checked = i + batch.length;
    if (progress && (checked === selected.length || Date.now() - lastUpdate >= 100)) {
      lastUpdate = Date.now();
      progress(checked, selected.length);
    }
  }
  const added = [];
  const journal = [];
  const state = loadState();
  const installedAt = new Date().toISOString();
  for (const { slug, candidate, custom, entry, dir } of verified) {
    const previous = state[slug];
    if (previous?.pending || (exeOnDisk(previous) && !candidate.editions?.length)) continue;
    const game = ensureGameInstallRecord(previous);
    const editions = (candidate.editions || []).filter((edition) =>
      !exeOnDisk(game.editions[edition.slug]) && fs.existsSync(edition.exe));
    for (const { slug: editionSlug, name: editionName, type: editionType, exe } of editions) {
      game.editions = { ...game.editions, [editionSlug]: { ...game.editions[editionSlug], exe, dir: path.dirname(exe), installedAt,
        importedExisting: true, editionSlug, editionName, editionType, version: "detected", pending: false, scanning: false } };
    }
    if (candidate.editionsOnly || exeOnDisk(previous)) {
      if (!editions.length) continue;
      state[slug] = syncGameInstallSummary(game);
      journal.push({slug, before:previous || null, after:importRecordDigest(game)});
      added.push({slug,title:candidate.title});
      continue;
    }
    const key = entry?.editionSlug || (custom ? "default" : DEFAULT_EDITION_SLUG);
    const edition = {
      ...game.editions[key], exe: candidate.exe, dir, installedAt, importedExisting: true,
      editionSlug: key, editionName: entry?.editionName || candidate.provider || (candidate.steamId ? "Steam" : "Official"),
      editionType: entry?.editionType || "official", version: previous?.version || "detected",
      pending: false, scanning: false, connectArgs: entry?.connectArgs,
      store: candidate.store, storeId: candidate.storeId, storeNamespace: candidate.storeNamespace, storeItemId: candidate.storeItemId,
    };
    Object.assign(game, { provider:candidate.provider, store: candidate.store, storeId: candidate.storeId, storeNamespace: candidate.storeNamespace, storeItemId: candidate.storeItemId });
    game.editions = {...game.editions, [key]:edition};
    if (custom) Object.assign(game, {custom:true, slug, title:candidate.title, steamImportId:candidate.steamId, flatpakId:candidate.flatpakId});
    state[slug] = syncGameInstallSummary(game);
    journal.push({slug, before:previous || null, after:importRecordDigest(game)});
    added.push({slug,title:candidate.title});
  }
  if (added.length) {
    saveState(state);
    if(!detected)saveSettings({...loadSettings(), lastLibraryImport:journal, lastLocalImport:undefined});
    scheduleQuietLibrarySyncRetry();
    if (win && !win.isDestroyed()) win.webContents.send("install-detected", {slug:added[0].slug,scanned:added.length});
  }
  return {added};
}

/**
 * One-shot: pick up games already installed via knownExePaths but missing from state.
 * Known paths and gamesDir/<slug> are cheap startup checks. F.E.A.R. also
 * checks GOG folders/registry because its default folder differs from the
 * catalog title and the player explicitly needs automatic GOG pickup.
 */
let popularWindowsScan;
function periodicWindowsInstallScan() {
  if (process.platform !== "win32") return Promise.resolve({ rows: [], roots: [] });
  if (!popularWindowsScan || Date.now() - popularWindowsScan.started > 15 * 60000) {
    const result = (storeDrives = require("./services/discoverStoreGames").windowsStoreRoots()).then(async drives => {
      const roots = require("./services/installationRoots").standardInstallationRoots({ drives });
      const steam = [...roots.steamRoots, ...steamLibraryDirs(drives)];
      const rows = await require("./services/knownWindowsGames").discoverKnownWindowsGames([
        ...drives, ...roots.gameRoots, ...steam.map(dir => path.join(dir, "steamapps", "common")),
      ]).catch(() => []);
      return { rows, roots: roots.gameRoots };
    }).catch(() => ({ rows: [], roots: [] }));
    popularWindowsScan = { started: Date.now(), result };
  }
  return popularWindowsScan.result;
}
// The cached catalog and its network refresh can both request a pass.
// Serialize them and skip the second pass if the first saw the new catalog.
let activeInstallScan;
function scanKnownInstalls(defer) {
  if (!activeInstallScan) {
    telemetry.note("install_scan");
    activeInstallScan = (async () => {
      const scan = await periodicWindowsInstallScan();
      const folders = new Map();
      let dump;
      const registry = () => (dump ??= listUninstallRegistryDump());
      let snapshot;
      do {
        snapshot = catalog;
        await scanCatalogInstalls(snapshot, scan, folders, registry, defer);
      } while (snapshot !== catalog);
    })().catch(err => console.warn("[install-scan]", err.message))
      .finally(() => { activeInstallScan = null; });
  }
  return activeInstallScan;
}

async function scanCatalogInstalls(entries, scan, folders, registry, defer) {
  // The Windows discovery pass can return after a game has already started.
  if (defer?.()) return 0;
  const state = loadState();
  const settings = loadSettings();
  const gamesDir = settings.gamesDir || DEFAULT_GAMES_DIR;
  const excluded = new Set(settings.setupExcludedInstalls || []);
  let found = 0;
  let deadline = performance.now() + 7;
  const byTitle = new Map(scan.rows.map(row => [row.title.toLowerCase(), row]));
  for (const entry of entries) {
    if (performance.now() >= deadline) {
      await new Promise(resolve => setImmediate(resolve));
      if (defer?.()) break;
      deadline = performance.now() + 7;
    }
    if (catalog !== entries) break;
    const detected = byTitle.get(entry?.title?.toLowerCase());
    if (!entry?.slug || excluded.has(entry.slug) || (!entry.knownExePaths?.length && !entry.fixes?.sourceSdk2013Mod && !detected)) continue;
    const existing = state[entry.slug];
    if (exeOnDisk(existing)) continue;
    let known = findKnownPathOnly(entry);
    if (!known && entry.fixes?.sourceSdk2013Mod) continue;
    known ||= findExeInSlugGamesDir(entry, gamesDir);
    if (!known && entry.slug !== "firestorm" && catalogFixes.storeFolderNames(fixesForEntry(entry)).length) {
      // Reserve full-library recursion for explicit installation/repair.
      // Startup should only probe matching folders and registered products.
      known = findSteamInstallExe(entry) || findExeInStoreTitleDirs(entry, scan.roots, folders)
        || findMacApplication(entry);
      if (!known && process.platform === "win32") {
        const rows = await registry();
        if (catalog !== entries) break;
        const candidate = matchUninstallDump(entry, rows);
        if (candidate && isAllowedExecutablePath(candidate)) known = candidate;
      }
    }
    known ||= detected?.exe;
    if (known && acceptsKnownExecutable(entry,known)) {
      // Never replace an install that completed while detection yielded.
      if (exeOnDisk(loadState()[entry.slug])) continue;
      markInstalled(entry.slug, {
        version: existing?.version || "detected",
        exe: known,
        dir: known === detected?.exe ? detected.dir : resolveInstallDir(entry, known),
        importedExisting: true,
      });
      found += 1;
    }
  }
  // After the base games, so an edition never hides its own base from the pass above.
  for (const entry of catalog === entries && !defer?.() ? entries : []) {
    if (!entry?.slug || excluded.has(entry.slug) || !entry.editions?.some((edition) => edition?.detect)) continue;
    for (const edition of findDetectableEditions(entry, loadState()[entry.slug], findKnownPathOnly)) {
      markInstalled(entry.slug, { version: "detected", exe: edition.exe, dir: path.dirname(edition.exe), importedExisting: true,
        editionSlug: edition.slug, editionName: edition.name, editionType: edition.type });
      found += 1;
    }
  }
  if (found > 0 && win && !win.isDestroyed()) {
    win.webContents.send("install-detected", { slug: null, scanned: found });
  }
  return found;
}

// Base installation can take hours. Never write its old settings snapshot
// over a player's newer transfer preferences or another pending mod.
function clearPendingMod(modSlug) {
  const settings = loadSettings();
  if (!modSlug || settings.pendingModSlug !== modSlug) return false;
  delete settings.pendingModSlug;
  delete settings.pendingModBaseSlug;
  saveSettings(settings);
  return true;
}

async function maybeResumePendingMod(justInstalledBaseSlug) {
  const settings = loadSettings();
  const pending = settings.pendingModSlug;
  if (!pending || (settings.pendingModBaseSlug && settings.pendingModBaseSlug !== justInstalledBaseSlug)) return;
  try {
    const install = await fetchModInstall(pending);
    if (justInstalledBaseSlug && install.baseGameSlug !== justInstalledBaseSlug) return;
    if (
      !isBaseGameReady(install.baseGameSlug) &&
      !modUsesUserDataFolder(install.baseGameSlug, install.installRelativePath, fixesForEntry(catalogEntry(install.baseGameSlug)))
    ) {
      return;
    }
    if (!clearPendingMod(pending)) return;
    context = { action: "install-mod", slug: pending, mod: install };
    pushContext();
    const result = await placeModFiles(pending, install, null);
    if (win && !win.isDestroyed()) {
      win.webContents.send("mod-install-finished", { slug: pending, result });
    }
    pushContext();
  } catch (err) {
    console.warn("Pending mod resume failed:", err?.message || err);
    if (win && !win.isDestroyed()) {
      win.webContents.send("mod-install-finished", {
        slug: pending,
        error: err?.message || String(err),
      });
    }
  }
}

/**
 * Pads last reported by the renderer.
 *
 * The Gamepad API only exists in a browser context, so detection happens there
 * and the plain descriptors are sent here. Stale is fine: the worst case is
 * configuring for a pad that was just unplugged, which the player can rebind.
 */
let lastKnownGamepads = [];

/**
 * Offer to relaunch with administrator rights after Windows refused.
 *
 * Asked rather than done silently: elevation is a real privilege escalation
 * and a UAC prompt out of nowhere is not something a game launcher should
 * produce. Asked only *after* a failure, because libuv reports the same EACCES
 * for "this needs elevation" and "antivirus blocked this" — so before the
 * attempt there is nothing to distinguish a game that needs this from one
 * being held by Defender, and guessing would prompt the wrong people.
 */
async function offerElevatedRetry(slug, title, exeName) {
  const { response, checkboxChecked } = await askBranded({
    type: "warning",
    eyebrow: "Launching",
    icon: "shield",
    buttons: ["Run as administrator", "Cancel"],
    defaultId: 0,
    cancelId: 1,
    title: "Windows blocked the game",
    message: `Run ${title} as administrator?`,
    detail:
      `Windows would not start ${exeName}. Some games use a loader that has to ` +
      `run with administrator rights. Windows will ask you to confirm.\n\n` +
      `If that is not it, antivirus may be holding the file instead — cancel ` +
      `and try opening the folder and running it once yourself.`,
    checkboxLabel: "Always run this game as administrator",
    checkboxChecked: true,
  });

  const allow = response === 0;
  if (allow && checkboxChecked) rememberElevation(slug, true);
  return allow;
}

/**
 * Launch, and offer elevation if Windows refuses for that reason.
 *
 * The original error is rethrown when the player declines or the elevated
 * attempt also fails, so the classification below still sees the real failure
 * rather than a second-order one about the retry.
 */
async function spawnWithElevationFallback(slug, launchPath, args, opts) {
  const entry = catalogEntry(slug);
  /*
   * Resolved here rather than left to spawnTrackedExe, so the catch below can
   * tell whether the attempt was already elevated. Otherwise a game that is
   * flagged, launches elevated, and fails anyway would be offered elevation a
   * second time — a UAC prompt for something that just had one.
   */
  const alreadyElevated =
    opts?.elevate ??
    Boolean(
      !isXrEngineLaunch(launchPath, slug) &&
      (entry?.needsAdmin ||
        elevationRemembered(slug) ||
        (process.platform === "win32" && isLostAlphaElevatedLaunch(launchPath, slug)))
    );

  try {
    return await spawnTrackedExe(slug, launchPath, args, { ...opts, elevate: alreadyElevated });
  } catch (err) {
    if (alreadyElevated || !looksLikeElevationRefusal(err)) throw err;

    const title = entry?.title || slug;
    const exeName = path.basename(launchPath || "") || "the game";
    if (!(await offerElevatedRetry(slug, title, exeName))) throw err;

    try {
      return await spawnTrackedExe(slug, launchPath, args, { ...opts, elevate: true });
    } catch {
      // Elevation was not the problem after all; do not leave the game marked
      // as needing it, or every future launch opens a pointless UAC prompt.
      rememberElevation(slug, false);
      throw err;
    }
  }
}

async function shouldConfigureController(slug, profile, opts = {}) {
  const padConnected = opts.padConnected !== false;
  const settings = loadSettings();
  const answers = settings.controllerConfig || {};
  const key = `${slug}:${profile.family}`;
  if (Object.prototype.hasOwnProperty.call(answers, key)) return answers[key];

  const entry = catalogEntry(slug);
  const title = entry?.title || slug;
  const { response, checkboxChecked } = await askBranded({
    type: "question",
    eyebrow: "Controller setup",
    icon: "controller",
    buttons: ["Set it up", "No thanks"],
    defaultId: 0,
    cancelId: 1,
    // "Controller detected" would be a lie with nothing plugged in, and the
    // offer is worth making anyway — several of these games only see a pad if
    // their config already names one.
    title: padConnected ? "Controller detected" : "Controller support",
    message: padConnected
      ? `Set up your ${profile.label} for ${title}?`
      : `Set up controller support for ${title}?`,
    detail:
      `PlayBound can write the button layout into ${title}'s settings so you do ` +
      `not have to bind it in-game. You can still change any of it afterwards, ` +
      `and PlayBound will not touch it again once you have.` +
      (padConnected
        ? ""
        : ` Nothing is plugged in right now — doing this first means a pad works ` +
          `as soon as you connect one.`),
    checkboxLabel: "Remember for this game",
    checkboxChecked: true,
  });

  const allow = response === 0;
  if (checkboxChecked) {
    settings.controllerConfig = { ...answers, [key]: allow };
    saveSettings(settings);
  }
  return allow;
}

/**
 * A real multiplayer couch party disqualifies PlayBound Controls outright —
 * one PC has one keyboard/mouse, so it can never sensibly serve more than
 * one player. A `solo` session (minted purely to plumb one phone's
 * transport for single-player, never by the real couch-party UI — see
 * `startCouchSessionQuiet`'s one solo caller) does not, and neither does a
 * `remotePlay` session (handleRemotePlayHostRequest) — exactly one remote
 * client drives this PC, same single-input shape as solo. Before this
 * exemption, every Remote Play session was silently treated as a real
 * multiplayer party and PlayBound Controls could never activate, no matter
 * what the client picked — the one thing standing between OutRun-class
 * keyboard-only games and Remote Play, independent of the ViGEm slot-timing
 * fix (which only helps native-gamepad games; OutRun has no native gamepad
 * support at all and needs this synthesis path or nothing works).
 */
function couchDisqualifiesPlayBoundControls() {
  const state = couchHost?.getState?.();
  return Boolean(state?.active) && state?.session?.solo !== true && state?.session?.remotePlay !== true;
}

/**
 * Profiles that ship inside the launcher, used when the catalog has none.
 * HoloCure's is a menu cursor on top of its native pad support: the
 * multiplayer mod's menus answer only the mouse, so a controller player was
 * stuck on the Play / Multiplayer screen with no way forward.
 */
const BUNDLED_CONTROL_PROFILES = {
  firestorm: "./services/inputEngine/profiles/firestorm.json",
  airtime: "./services/inputEngine/profiles/airtime.json",
  "f-e-a-r-platinum": "./services/inputEngine/profiles/f-e-a-r-platinum.json",
  holocure: "./services/inputEngine/profiles/holocure.json",
  "wolfenstein-enemy-territory": "./services/inputEngine/profiles/wolfenstein-enemy-territory.json",
  "star-wars-jedi-knight-ii": "./services/inputEngine/profiles/star-wars-jedi-knight-ii.json",
  outrun: "./services/inputEngine/profiles/outrun.json",
  "shadow-warrior-classic-complete": "./services/inputEngine/profiles/shadow-warrior-classic-complete.json",
  "soldier-of-fortune-platinum-edition": "./services/inputEngine/profiles/soldier-of-fortune-platinum-edition.json",
  "visual-pinball-x": "./services/inputEngine/profiles/visual-pinball-x.json",
};

function bundledControlProfile(slug, editionSlug = null) {
  const file = BUNDLED_CONTROL_PROFILES[slug];
  // A fresh copy: the engine mutates stickMouseSettings for live overrides.
  if (file) return JSON.parse(JSON.stringify(require(file)));
  const game = loadState()[slug];
  const installed = editionSlug ? game?.editions?.[editionSlug] : game;
  return require("./services/storeControlProfiles").storeControlProfile(installed, slug, editionSlug)
    || require("./services/inputEngine/catalogPreviews").catalogPreview(slug, editionSlug, installed || (!game?.editions ? game : null));
}

async function playBoundControlsResolution(slug, editionSlug, allowPreview = false) {
  const { hasControlsHost } = require("./services/couch/windowsVigem");
  const { resolveControlsAvailability, logControlsSkip } = require("./services/controlsAvailability");
  // Signed and unsigned builds must resolve profiles identically: the live
  // catalog first, then the bundled fallback. No build-type-only overrides.
  const result = await resolveControlsAvailability({
    platform: process.platform,
    couchDisqualifies: process.platform === "win32" && couchDisqualifiesPlayBoundControls(),
    hasControlsHost: process.platform === "win32" && hasControlsHost(),
    fetchProfile: fetchControlProfile,
    bundledProfile: bundledControlProfile,
    slug,
    editionSlug,
    allowPreview,
  });
  logControlsSkip(slug, result.reason);
  return result;
}

async function availablePlayBoundControlsProfile(slug, editionSlug, allowPreview = false) {
  return (await playBoundControlsResolution(slug, editionSlug, allowPreview)).profile;
}

/** Tell the renderer whether its Gamepad API polling loop needs to run for PlayBound Controls. */
function notifyPlayBoundControlsState(active) {
  if (win && !win.isDestroyed()) {
    win.webContents.send(active ? "playbound-controls-activate" : "playbound-controls-deactivate");
  }
}

const storePresence = createStorePresence(() => void beatLauncherPresence());
let cancelStoreControlsWatch = null;
async function applyControllerConfig(slug, installDir, opts = {}) {
  // Detach control ownership, but keep monitoring the store game until it exits.
  cancelStoreControlsWatch = null;
  const inputMode = opts?.inputMode || (couchHost?.getState?.()?.active ? "phone" : null);
  let enhancedControlsActive = false;
  let enhancedControlsSupplemental = false;

  /*
   * PlayBound Controls: keyboard/mouse synthesis for games with no native
   * controller support — exactly the games `supportsControllerConfig` below
   * returns false for, since there is no per-game config file to write.
   * Always deactivate first so a previous game's profile can never leak into
   * this one; testing profiles require an explicit Preview choice and never
   * activate during an ordinary controller launch.
   */
  gamepadBridge.deactivatePlayBoundControls();
  notifyPlayBoundControlsState(false);
  // Native non-gamepad methods must not activate a gamepad mapper or rewrite
  // controller bindings selected for a previous launch.
  if (["wheel", "touch", "flightstick"].includes(inputMode)) return false;
  if (process.platform === "win32" && !couchDisqualifiesPlayBoundControls() && inputMode !== "keyboard") {
    // Testing profiles activate only after the player chooses Preview.
    const profile = await availablePlayBoundControlsProfile(slug, opts?.editionSlug || null, opts?.controlsPreview === true);
    if (profile && gamepadBridge.activatePlayBoundControls(profile)) {
      enhancedControlsActive = true;
      enhancedControlsSupplemental = profile.supplementsNativePad === true;
      const key = `${profile.gameSlug}::${profile.editionSlug || ""}`;
      gamepadBridge.updateControlsSettings(loadSettings().controlOverrides?.[key] || {});
      notifyPlayBoundControlsState(true);
      console.log(`[playbound-controls] activated "${profile.name}" for ${slug}`);
    }
  }

  // The keyboard/mouse profile owns this session's controller. Enabling the
  // game's joystick config as well can make one press fire two actions.
  if (enhancedControlsActive && !enhancedControlsSupplemental) {
    // Enemy Territory may have an in_joystick setting left by an earlier
    // native-pad launch. Do not let that consume the same pad as the mapper.
    if (slug === "wolfenstein-enemy-territory") {
      const configPath = gameControllerConfig.configPathFor(slug, installDir);
      if (configPath) {
        try {
          const current = await fsp.readFile(configPath, "utf8");
          const withoutNativePad = current.replace(/seta\s+in_joystick\s+"1"/g, 'seta in_joystick "0"');
          if (withoutNativePad !== current) await fsp.writeFile(configPath, withoutNativePad);
        } catch (err) {
          if (err?.code !== "ENOENT") console.warn("[playbound-controls] ET joystick config:", err?.message || err);
        }
      }
    }
    return true;
  }

  const openborConfig = require("./services/openborSession").configs({dir:installDir})[0];
  if (!gameControllerConfig.supportsControllerConfig(slug) && !openborConfig) return false;
  const configPath = openborConfig?.file || gameControllerConfig.configPathFor(slug, installDir);
  if (!configPath) return false;

  const entry = gameControllerConfig.GAMES[slug];
  const binary = Boolean(openborConfig || entry?.binary);
  const applyGameProfile = (data, profile) => openborConfig
    ? require("./services/openborCfg").applyOpenBorP1Keys(data,{...profile,openborPad:require("./services/openborCfg").readOpenBorPad(path.dirname(path.dirname(configPath)))})
    : gameControllerConfig.applyProfile(slug,data,profile);
  const userDataPath = app.getPath("userData");

  // 1. If player chose Mouse & Keyboard, never apply controller configurations
  if (inputMode === "keyboard") {
    if (deviceControllerStorage.hasDeviceConfig(userDataPath, slug, "keyboard")) {
      await deviceControllerStorage.restoreDeviceConfig(userDataPath, slug, "keyboard", configPath, binary);
    }
    deviceControllerStorage.recordActiveDevice(slug, "keyboard", configPath, binary);
    console.log(`[controller] user selected mouse and keyboard for ${slug}; skipping controller config`);
    return false;
  }

  let profile = null;
  let deviceId = "controller";

  if (inputMode === "phone" || Boolean(couchHost?.getState?.()?.active)) {
    profile = { family: "xbox", label: "Phone Controller", rawId: "Controller (GC101 1.03)" };
    deviceId = "phone";
  } else {
    profile = controllerProfiles.pickPrimary(lastKnownGamepads);
    if (profile) {
      deviceId = profile.family || "controller";
    } else {
      profile = controllerProfiles.defaultProfile();
      deviceId = "controller";
    }
  }

  // 2. If the user already has a saved/customized config for this game on this device, restore it directly
  if (deviceControllerStorage.hasDeviceConfig(userDataPath, slug, deviceId)) {
    console.log(`[controller] restoring saved ${deviceId} config for ${slug}`);
    await deviceControllerStorage.restoreDeviceConfig(userDataPath, slug, deviceId, configPath, binary);
    deviceControllerStorage.recordActiveDevice(slug, deviceId, configPath, binary);
    // A saved cfg may still have P1+P2 on one joy port (couch), or VPX may
    // have blank native bindings from a previous launch. Both repair writers
    // preserve bindings the player set by hand.
    if (binary || slug === "visual-pinball-x") {
      try {
        const restored = await fsp.readFile(configPath, binary ? undefined : "utf8");
        const separated = applyGameProfile(restored, profile);
        if (separated) {
          await fsp.writeFile(configPath, separated);
          await deviceControllerStorage.saveDeviceConfig(userDataPath, slug, deviceId, configPath, binary);
          console.log(`[controller] refreshed saved native bindings for ${slug}`);
        }
      } catch (err) {
        console.warn(`[controller] couch port-separate skipped:`, err?.message || err);
      }
    }
    return true;
  }

  // 3. No saved config yet for this device: initial setup
  const padConnected = Boolean(profile);
  let current;
  try {
    current = binary
      ? await fsp.readFile(configPath)
      : await fsp.readFile(configPath, "utf8");
  } catch {
    current = binary ? null : "";
  }
  if (binary && !current) return false;

  const next = applyGameProfile(current, profile);
  if (next == null) {
    if (current) {
      await deviceControllerStorage.saveDeviceConfig(userDataPath, slug, deviceId, configPath, binary);
    }
    deviceControllerStorage.recordActiveDevice(slug, deviceId, configPath, binary);
    return false;
  }

  const couchActive = Boolean(couchHost?.getState?.()?.active) || inputMode === "phone";
  if (!couchActive && inputMode !== "controller" && !(await shouldConfigureController(slug, profile, { padConnected }))) {
    console.log(`[controller] declined for ${slug}`);
    return false;
  }

  try {
    const dir = path.dirname(configPath);
    await fsp.mkdir(dir, { recursive: true });
    if (binary) await fsp.writeFile(configPath, next);
    else await fsp.writeFile(configPath, next, "utf8");
    console.log(`[controller] configured ${profile.label} for ${slug}`);

    // Snapshot initial config for this device so future loads and switches preserve it
    await deviceControllerStorage.saveDeviceConfig(userDataPath, slug, deviceId, configPath, binary);
    deviceControllerStorage.recordActiveDevice(slug, deviceId, configPath, binary);
    return true;
  } catch (err) {
    console.error(`[controller] failed to write config for ${slug}:`, err);
    return false;
  }
}

function markInstalled(
  slug,
  { version, exe, dir, importedExisting, editionSlug, editionName, editionType, editionFixes, connectArgs, launchArgs, features, tags, hasControllerSupport }
) {
  stopExeScan(slug);
  if (!validGameTarget(slug, exe)) throw new Error("This launcher belongs to another game. Use Locate to select this game’s executable.");
  completeInstallerPoll(slug, {
    status: "installed",
    version,
    exe,
    dir,
    editionSlug: editionSlug || DEFAULT_EDITION_SLUG,
  });
  const state = loadState();
  const game = ensureGameInstallRecord(state[slug]);
  const ed = editionSlug || game.editionSlug || DEFAULT_EDITION_SLUG;
  const prev = game.editions[ed] || {};
  game.editions[ed] = {
    ...(importedExisting || (prev.importedExisting && prev.exe === exe) ? { importedExisting: true } : {}),
    ...(editionFixes && { editionFixes }),
    version,
    exe,
    dir,
    installedAt: new Date().toISOString(),
    editionSlug: ed,
    editionName: editionName || prev.editionName || "Official",
    editionType: editionType || prev.editionType || "official",
    pending: false,
    scanning: false,
    connectArgs: Array.isArray(connectArgs)
      ? connectArgs
      : Array.isArray(prev.connectArgs)
        ? prev.connectArgs
        : undefined,
    launchArgs: Array.isArray(launchArgs)
      ? launchArgs
      : Array.isArray(prev.launchArgs)
        ? prev.launchArgs
        : undefined,
    features: Array.isArray(features) && features.length
      ? features
      : Array.isArray(prev.features) && prev.features.length
        ? prev.features
        : undefined,
    tags: Array.isArray(tags) && tags.length
      ? tags
      : Array.isArray(prev.tags) && prev.tags.length
        ? prev.tags
        : undefined,
    hasControllerSupport:
      typeof hasControllerSupport === "boolean"
        ? hasControllerSupport
        : typeof prev.hasControllerSupport === "boolean"
          ? prev.hasControllerSupport
          : undefined,
  };
  syncGameInstallSummary(game);
  state[slug] = game;
  saveState(state);
  clearPendingInstaller(slug);
  void syncLibrary(slug, "install", version, { editionSlug: ed })
    .catch(() => {})
    .finally(() => {
      notifyInstallDetected(slug);
    });
}

/** Show the game in Library immediately while we look for the exe. */
function markPendingInstall(slug, version, editionExtra = {}) {
  const state = loadState();
  const game = ensureGameInstallRecord(state[slug]);
  const ed = editionExtra.editionSlug || game.editionSlug || DEFAULT_EDITION_SLUG;
  const existing = game.editions[ed];
  if (exeOnDisk(existing)) return existing;
  const alreadyPending = Boolean(existing?.pending);
  game.editions[ed] = {
    ...(existing || {}),
    pending: true,
    scanning: false,
    version: version || existing?.version || null,
    installedAt: existing?.installedAt || new Date().toISOString(),
    editionSlug: ed,
    editionName: editionExtra.editionName || existing?.editionName || "Official",
    editionType: editionExtra.editionType || existing?.editionType || "official",
  };
  syncGameInstallSummary(game);
  state[slug] = game;
  saveState(state);
  setPendingInstaller(slug, version, editionExtra.started);
  if (!alreadyPending && win && !win.isDestroyed()) {
    win.webContents.send("install-scan", {
      slug,
      phase: "pending",
      message: `Waiting for ${slug} install to finish…`,
    });
  }
  return game.editions[ed];
}

function setPendingScanning(slug, scanning, message) {
  const state = loadState();
  const game = ensureGameInstallRecord(state[slug]);
  const ed = game.editionSlug || DEFAULT_EDITION_SLUG;
  const info = game.editions[ed];
  if (!info?.pending) return;
  info.scanning = Boolean(scanning);
  game.editions[ed] = info;
  syncGameInstallSummary(game);
  state[slug] = game;
  saveState(state);
  if (win && !win.isDestroyed()) {
    win.webContents.send("install-scan", {
      slug,
      phase: scanning ? "scanning" : "needs-locate",
      ...(message ? { message } : {}),
    });
  }
}

function dismissPendingInstall(slug, editionSlug = null) {
  stopExeScan(slug);
  abortInstallerPoll(slug);
  const state = loadState();
  const game = ensureGameInstallRecord(state[slug]);
  const ed = editionSlug || game.editionSlug || DEFAULT_EDITION_SLUG;
  const info = game.editions[ed];
  if (info?.pending && !exeOnDisk(info)) {
    delete game.editions[ed];
  }
  if (Object.keys(game.editions).length === 0) {
    delete state[slug];
  } else {
    syncGameInstallSummary(game);
    state[slug] = game;
  }
  saveState(state);
  clearPendingInstaller(slug);
  const settings = loadSettings();
  if (settings.pendingModBaseSlug === slug) clearPendingMod(settings.pendingModSlug);
  if (win && !win.isDestroyed()) {
    win.webContents.send("install-scan", { slug, phase: "dismissed" });
  }
  return { status: "dismissed" };
}

function expectedExeBasenames(entry) {
  const bases = new Set();
  for (const raw of knownExecutablePathsFor(entry)) {
    const base = path.basename(expandWinPath(raw)).toLowerCase();
    if (
      base &&
      /\.(exe|cmd|bat)$/i.test(base) &&
      !isUninstallerExe(base) &&
      acceptsKnownExecutable(entry, base)
    ) {
      bases.add(base);
    }
  }
  /*
   * The fixes' exeHint names the binary too, and is where new per-game data
   * goes, so the scan looks for it as well as the recipe's own hint. Before,
   * a game whose name lived only in the fixes was picked right at install
   * but never found by a scan.
   */
  const hintRaw = entry?.slug === "the-dark-mod"
    ? "TheDarkModx64|TheDarkMod|DarkMod"
    : [entryExeHint(entry), normalizeExeHint(catalogFixes.exeHint(fixesForEntry(entry), process.platform))]
      .filter((h) => typeof h === "string" && h).join("|");
  if (hintRaw) {
    const hints = String(hintRaw)
      .split("|")
      .map((p) => p.trim().toLowerCase())
      .filter((p) => Boolean(p) && !isUninstallerExe(p.endsWith(".exe") ? p : `${p}.exe`));
    for (const hint of hints) {
      if (!/[\\/]/.test(hint)) {
        if (/\.(exe|cmd|bat)$/.test(hint)) bases.add(hint);
        else bases.add(`${hint}.exe`);
      }
    }
  }
  if (entry?.slug) {
    const slugExe = `${String(entry.slug).toLowerCase()}.exe`;
    // Skip slug.exe when known/hint names already point at a different launcher
    // binary (e.g. veloren → airshipper.exe).
    if (!isUninstallerExe(slugExe) && (bases.size === 0 || bases.has(slugExe))) bases.add(slugExe);
  }
  /*
   * These names are matched against files in the games directory, and on macOS
   * the thing sitting there is a .app bundle — an .exe name can never hit one.
   * Added last so Windows keeps the exact list it had.
   */
  if (process.platform === "darwin") {
    for (const name of macAppCandidateNames(entry)) bases.add(name.toLowerCase());
  }
  return [...bases];
}

function stopExeScan(slug) {
  if (exeScanDelayTimer) {
    clearTimeout(exeScanDelayTimer);
    exeScanDelayTimer = null;
  }
  if (!exeScanJob) return;
  if (slug != null && exeScanJob.slug !== slug) return;
  exeScanJob.abort = true;
  exeScanJob = null;
}

/**
 * Breadth-first search of fixed local drives for an expected exe basename.
 * Caps at ~8 minutes; leaves pending Library entry for manual locate.
 *
 * Installer flows (github-installer / direct-installer) must not call this —
 * a full-drive walk freezes the launcher. Those poll knownExePaths only.
 */
async function startExeScan(slug, entry, version) {
  // Always cancel any in-flight scan before starting another.
  if (exeScanJob) {
    exeScanJob.abort = true;
    exeScanJob = null;
  }
  const bases = expectedExeBasenames(entry);
  if (!bases.length) {
    setPendingScanning(slug, false);
    notifyInstallDetectFailed(slug);
    return;
  }
  const want = new Set(bases);
  const generation = ++exeScanGeneration;
  const job = { slug, abort: false, generation };
  exeScanJob = job;
  setPendingScanning(slug, true);
  if (win && !win.isDestroyed()) {
    win.webContents.send("install-scan", {
      slug,
      phase: "scanning",
      message: `Searching for ${entry.title || slug}…`,
    });
  }

  const roots = listFixedDriveRoots();
  const settings = loadSettings();
  const gamesDir = settings.gamesDir || DEFAULT_GAMES_DIR;
  /*
   * Store-installed editions are never under our games directory, so a basename
   * hit there is a sibling edition's copy — the same trap findKnownExecutable
   * avoids. Cut the directory out of the walk rather than merely deprioritising
   * it, or the full-drive pass wanders back in and adopts the wrong install.
   */
  const isExternal = entry?.kind === "external";
  const skipGamesDir =
    isExternal && gamesDir ? normalizeFsPath(gamesDir).toLowerCase() : null;
  /** Prefer games directory roots so managed installs are found before full-drive BFS. */
  const preferred = [];
  if (!isExternal && gamesDir && fs.existsSync(gamesDir)) {
    if (entry?.slug) {
      const slugDir = path.join(gamesDir, entry.slug);
      if (fs.existsSync(slugDir)) preferred.push(slugDir);
    }
    preferred.push(gamesDir);
  }
  const preferredSet = new Set(preferred.map((p) => p.toLowerCase()));
  const queue = [
    ...preferred,
    ...roots.filter((r) => !preferredSet.has(String(r).toLowerCase())),
  ];
  const started = Date.now();
  const maxMs = 8 * 60 * 1000;

  const tick = async () => {
    if (job.abort || exeScanJob !== job) return;
    if (Date.now() - started > maxMs) {
      if (exeScanJob === job) exeScanJob = null;
      setPendingScanning(slug, false);
      notifyInstallDetectFailed(slug);
      return;
    }
    const batch = 40;
    for (let i = 0; i < batch && queue.length; i++) {
      if (job.abort) return;
      const dir = queue.shift();
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const ent of entries) {
        if (job.abort) return;
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          if (shouldSkipScanDir(ent.name)) continue;
          if (skipGamesDir && normalizeFsPath(full).toLowerCase() === skipGamesDir) continue;
          queue.push(full);
        } else if (ent.isFile() && want.has(ent.name.toLowerCase()) && !ambiguousName(ent.name)) {
          /*
           * The allowlist applies here too. This path adopted whatever matched
           * the executable name anywhere on any fixed drive and handed it
           * straight to markInstalledFromExe — every other detection route
           * checks first, and a basename match from an arbitrary folder is the
           * least trustworthy of them, not the most.
           */
          if (!isAllowedExecutablePath(full)) continue;
          if (exeScanJob === job) exeScanJob = null;
          markInstalledFromExe(slug, entry, full, version || "scanned");
          return;
        }
      }
    }
    // No per-batch progress IPC — rebuilds the renderer and causes flicker.
    if (!queue.length) {
      if (exeScanJob === job) exeScanJob = null;
      setPendingScanning(slug, false);
      notifyInstallDetectFailed(slug);
      return;
    }
    setImmediate(() => {
      void tick();
    });
  };

  invalidateUninstallCache(entry);
  const known = findKnownExecutable(entry);
  if (known) {
    if (exeScanJob === job) exeScanJob = null;
    markInstalledFromExe(slug, entry, known, version || "located");
    return;
  }
  setImmediate(() => {
    void tick();
  });
}

function setPendingInstaller(slug, version, started = Date.now()) {
  const settings = loadSettings();
  settings.pendingInstaller = {
    slug,
    version: version || null,
    startedAt: new Date(started).toISOString(),
  };
  saveSettings(settings);
}

function clearPendingInstaller(slug) {
  const settings = loadSettings();
  if (!settings.pendingInstaller) return;
  if (slug && settings.pendingInstaller.slug !== slug) return;
  delete settings.pendingInstaller;
  saveSettings(settings);
}

function getPendingInstaller() {
  const settings = loadSettings();
  const pending = settings.pendingInstaller;
  if (!pending?.slug) return null;
  if (pending.version === "external" && browserPlayUrl(catalogEntry(pending.slug))) return null;
  return pending;
}

function invalidateUninstallCache(entry) {
  const title = String(entry?.title || "").trim();
  if (title) uninstallExeCache.delete(title);
  const knownBases = (entry?.knownExePaths || [])
    .map((p) => path.basename(expandWinPath(p)).toLowerCase())
    .filter(Boolean);
  const cacheKey = title || knownBases.join("|") || entry?.slug || "unknown";
  uninstallExeCache.delete(cacheKey);
}

function notifyInstallDetectFailed(slug) {
  void telemetry.track("exe_locate_failed", { gameSlug: slug });
  if (win && !win.isDestroyed()) {
    win.webContents.send("install-detect-failed", { slug });
  }
}

function reportInstallFailed(slug, editionSlug, err, phase = "install") {
  try {
    const entry = catalogEntry(slug) || {};
    void telemetry.installFailed({
      ...editionInfoFor(slug, { editionSlug: editionSlug || undefined }),
      code: installErrorCode(err),
      message: String(err?.message || err || "Install failed").slice(0, 1000),
      phase,
      version: err?.version || entry.versionLabel || entry.version || undefined,
      versionLabel: err?.versionLabel || entry.versionLabel || undefined,
      repo: err?.repo || entry.repo || undefined,
      assetPattern: err?.assetPattern || entry.assetPattern || undefined,
      httpStatus: httpStatusFromInstallError(err),
      exitCode: err?.exitCode != null ? err.exitCode : undefined,
      signal: err?.signal || undefined,
      stderrTail: err?.stderrTail ? String(err.stderrTail).slice(0, 2048) : undefined,
      exeBasename: err?.exeBasename || undefined,
    });
  } catch {
    /* never block installs on telemetry */
  }
}

async function offerInstallFolderAfterDiskFull(error) {
  const { response } = await askBranded({
    type: "warning",
    eyebrow: "Install",
    icon: "disk",
    title: "Not enough disk space",
    message: "Choose where to install your games",
    detail: error.message,
    buttons: ["Change default install folder", "Close"],
    defaultId: 0,
    cancelId: 1,
  });
  if (response !== 0) return;
  const picked = await dialog.showOpenDialog(win && !win.isDestroyed() ? win : undefined, {
    title: "Choose default game install folder",
    defaultPath: loadSettings().gamesDir,
    properties: ["openDirectory", "createDirectory"],
  });
  if (picked.canceled || !picked.filePaths[0]) return;
  const settings = loadSettings();
  updateDefaultGamesDir(settings, picked.filePaths[0]);
  saveSettings(settings);
  error.message = "Default install folder changed. Click Install again to retry. Existing installed games stay in their current folders.";
}

const { invalidateInstallProfile, profileFolderChanged } = require("./services/hardwareSync");

function updateDefaultGamesDir(settings, directory) {
  const prev = String(settings.gamesDir || DEFAULT_GAMES_DIR || "").trim();
  const next = String(directory || "").trim();
  if (prev && next && !sameFsPath(prev, next)) {
    rememberFormerGamesDir(prev, { force: true });
    const list = Array.isArray(settings.formerGamesDirs)
      ? settings.formerGamesDirs.map((r) => String(r || "").trim()).filter(Boolean)
      : [];
    if (!list.some((r) => sameFsPath(r, prev))) {
      list.push(prev);
      settings.formerGamesDirs = list.slice(-12);
    }
  }
  if (!sameFsPath(prev, next || DEFAULT_GAMES_DIR)) {
    invalidateInstallProfile(settings);
    _hardwareProfile = null;
    hardwareCompatCache.clear();
    // Both callers persist the directory synchronously before this runs.
    if (settings.launcherToken) queueMicrotask(() => void syncHardwareProfile({ quiet: true }));
  }
  settings.gamesDir = next;
  healFormerGamesDirsFromInstalls();
}

/** One in-flight game install per slug+edition — overlapping calls shared the same temp file and restarted each other. */
const gameInstallJobs = new Map();
const modInstallJobs = new Map();

function installJobKey(slug, editionSlug) {
  return `${String(slug || "")}::${editionSlug || ""}`;
}

async function installSharedMrBoom(editionSlug) {
  const runtime = await managedRetroArch.ensureCore("mrboom");
  if (!runtime.ok || !runtime.binary || !runtime.corePath) {
    throw new Error(runtime.error || "Could not prepare the shared RetroArch runtime.");
  }
  const dir = managedRetroArch.root();
  markInstalled("mrboom", {
    version: "shared-retroarch",
    exe: runtime.binary,
    dir,
    editionSlug: editionSlug || "retroarch",
    editionName: "Mr. Boom (RetroArch Edition)",
    editionType: "enhanced",
    launchArgs: ["-L", runtime.corePath, "-f"],
  });
  sendProgress({ phase: "done", message: "Mr. Boom is ready" });
  return { status: "installed", version: "shared-retroarch", dir };
}

/**
 * Installs run one at a time, in the order they were asked for.
 *
 * Clicking Install on a second game while the first is still going used to
 * start both immediately: two downloads splitting the same bandwidth, two
 * extractions competing for the same disk, and a single shared progress
 * channel showing whichever wrote last. The per-key map above only ever
 * deduplicated *the same* game, not different ones.
 *
 * Each new install chains onto the tail of the previous one instead. A failed
 * install must not strand everything behind it, so the tail always swallows
 * rejection — the real error still reaches the caller through `job`.
 */
let installQueueTail = Promise.resolve();

/** Editions the player already said "install this one only" for, until the launcher restarts. */
const daggerfallBaseChoices = new Map();
const pendingDaggerfallChoiceReplies = new Map();

ipcMain.handle("daggerfall-base-choice-reply", (event, requestId, choice) => {
  const pending = pendingDaggerfallChoiceReplies.get(requestId);
  if (!pending || event.sender !== pending.sender || !["base-first", "cancel"].includes(choice)) return false;
  pending.resolve(choice);
  return true;
});

function requestDaggerfallBaseChoice(name) {
  const target = win;
  if (!target || target.isDestroyed() || target.webContents.isDestroyed()) return Promise.resolve("cancel");
  return new Promise((resolve) => {
    const requestId = crypto.randomUUID();
    let finished = false;
    const finish = (choice) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      pendingDaggerfallChoiceReplies.delete(requestId);
      target.removeListener("closed", onClose);
      resolve(choice);
    };
    const onClose = () => finish("cancel");
    const timeout = setTimeout(() => finish("cancel"), 5 * 60 * 1000);
    pendingDaggerfallChoiceReplies.set(requestId, { sender: target.webContents, resolve: finish });
    target.once("closed", onClose);
    try {
      target.show();
      target.focus();
      target.webContents.send("daggerfall-base-choice", { requestId, name });
    } catch {
      finish("cancel");
    }
  });
}

/**
 * Daggerfall Online and Daggerfall Unity run on Daggerfall's own game files and do
 * not bring them. Installing either on a PC with no copy of the game gave a program
 * that opened and asked for a folder. When no copy is found, offer the two-step
 * install: the free base game first, then the edition, both through the normal queue
 * so the second simply waits for the first.
 *
 * @returns {Promise<"proceed" | "cancel">}
 */
async function offerDaggerfallBaseFirst(slug, editionSlug) {
  if (!daggerfallBaseFirst.needsBaseFiles(slug, editionSlug)) return "proceed";
  if (hasDaggerfallData()) return "proceed";
  const name = daggerfallBaseFirst.editionTitle(editionSlug);
  let choice = daggerfallBaseChoices.get(editionSlug);
  if (!choice) {
    choice = requestDaggerfallBaseChoice(name);
    daggerfallBaseChoices.set(editionSlug, choice);
    void choice.finally(() => daggerfallBaseChoices.delete(editionSlug));
  }
  const response = await choice;
  if (response !== "base-first") return "cancel";
  // Complete and verify the base install before the engine edition starts.
  const base = await installGame(slug, null, daggerfallBaseFirst.BASE_EDITION);
  if (base?.status !== "installed") {
    throw new Error("Daggerfall's game files did not finish installing. Retry the base game before installing this edition.");
  }
  const installed = loadState().daggerfall;
  const baseDir = installed && listEditionEntries(installed).find((edition) => edition.editionSlug === daggerfallBaseFirst.BASE_EDITION)?.dir;
  if (!baseDir || !daggerfallBaseFirst.baseFilesPresent({ fs, path, roots: [baseDir], missingArena2: daggerfallData.missingArena2 })) {
    throw new Error("Daggerfall's game files are incomplete. Retry the Classic DOS install before installing this edition.");
  }
  return "proceed";
}

function hasDaggerfallData() {
  try {
    const roots = [path.join(gamesRoot(), "Daggerfall Game Files")];
    const raw = loadState().daggerfall;
    if (raw && typeof raw === "object") {
      for (const edition of listEditionEntries(raw)) {
        if (edition.editionSlug === daggerfallBaseFirst.BASE_EDITION && edition.dir) roots.push(edition.dir);
      }
    }
    // A Steam or GOG copy counts too; only Daggerfall's own folders are searched.
    for (const common of steamCommonDirs()) {
      try {
        for (const entry of fs.readdirSync(common, { withFileTypes: true })) {
          if (entry.isDirectory() && /daggerfall/i.test(entry.name) && !/unity|online/i.test(entry.name)) {
            roots.push(path.join(common, entry.name));
          }
        }
      } catch {
        /* an unreadable library is simply not searched */
      }
    }
    return daggerfallBaseFirst.baseFilesPresent({ fs, path, roots, missingArena2: daggerfallData.missingArena2 });
  } catch { return false; }
}

function assertEditionBase(edition, slug) {
  if (daggerfallBaseFirst.needsBaseFiles(slug, edition.editionSlug)) {
    if (!hasDaggerfallData()) throw new Error("Install Daggerfall Classic DOS first. Its game data is missing or incomplete.");
    return;
  }
  editionGate.assertReady(edition, installedEditionsPayload(slug));
}

async function installGame(slug, targetDir, editionSlug, selectedAddons, opts) {
  telemetry.note("install_requested", slug, editionSlug);
  // Older library actions and deep links can still ask to install a web game.
  if (!editionSlug || editionSlug === DEFAULT_EDITION_SLUG) {
    const playUrl = browserPlayUrl(catalogEntry(slug));
    if (playUrl) {
      browserGames.start(slug);
      return { status: "external" };
    }
  }
  // The standalone package is Windows-only. Use the catalog's default
  // no-ROM edition for unqualified desktop installs on Mac and Linux.
  if (slug === "mrboom" && !editionSlug && ["linux", "darwin"].includes(process.platform)) {
    const editions = catalogEntry(slug)?.editions;
    if (Array.isArray(editions) && editions.some(ed => ed.slug === "retroarch" && ed.isDefault)) editionSlug = "retroarch";
  }
  if (["crimson-skies","mechwarrior-3","mechwarrior-2-mercenaries","freelancer"].includes(slug) && (!editionSlug || ["official","base","default"].includes(editionSlug))) {
    throw new Error("Original PC disc required. Install from the disc, then choose Add to Library to locate your copy.");
  }
  const key = installJobKey(slug, editionSlug);
  const existing = gameInstallJobs.get(key);
  if (existing) return existing;

  // Party invites can reach Install before the player has the free base.
  // Queue it before the edition acquires a queue slot to avoid a deadlock.
  if (process.platform === "win32" && slug === "stalker-anomaly" && editionSlug === "xrrazom-slim") {
    const base = require("./services/xrRazom").standalone(loadState()[slug]);
    if (!base) {
      const result = await installGame(slug, null, "official");
      if (result?.status !== "installed") return result;
    }
  }

  if ((await offerDaggerfallBaseFirst(slug, editionSlug)) === "cancel") {
    // The choice happens before a queue task exists, so no normal terminal
    // progress event will clear an install status started by the renderer.
    if (getInstallQueueSnapshot().totalCount === 0) {
      sendProgress({ phase: "cancelled", slug, editionSlug, message: "Install cancelled." });
    }
    return { status: "cancelled", note: "Install cancelled — Daggerfall's game files are needed first." };
  }
  // Another click may have reached this point while the user was choosing.
  // Check explicit requests before adding a job, including party and URL handoffs.
  let requestedEdition;
  if (editionSlug && !["official","base","default","__base__"].includes(editionSlug) &&
      !(slug === "mrboom" && editionSlug === "retroarch")) {
    requestedEdition = await resolveEditionForInstall(slug, editionSlug);
    if (!requestedEdition) throw new Error("Cannot verify this edition. Refresh its game page and try again.");
    if (editionGate.needsBase(requestedEdition)) assertEditionBase(requestedEdition, slug);
  }
  const afterChoice = gameInstallJobs.get(key);
  if (afterChoice) return afterChoice;

  const entry =
    catalogEntry(slug) ||
    bundledCatalog.find((e) => e.slug === slug);
  const title = entry?.title || slug;
  const coverImage = entry?.coverImage || null;

  const abortController = new AbortController();
  /*
   * Anything already in the queue is ahead of this one, running or not.
   *
   * Reading activeInstallTask alone was too narrow: a task that has been
   * created but has not yet cleared the queue chain leaves that null, so the
   * install behind it called itself active and announced "Installing…" while
   * it was in fact waiting.
   */
  const blocker = activeInstallTask || installQueue[0] || null;
  const task = {
    id: key,
    slug,
    pulseEligible: opts?.pulseEligible === true,
    editionSlug: editionSlug || null,
    title,
    coverImage,
    status: blocker ? "queued" : "active",
    phase: blocker ? "queued" : "resolving",
    received: 0,
    total: 0,
    pct: 0,
    addon: null,
    message: blocker
      ? `Queued — waiting for ${blocker.title || "current install"} to finish…`
      : `Installing ${title}…`,
    startedAt: Date.now(),
    cancelled: false,
    abortController,
  };

  /*
   * What the next install waits on.
   *
   * The queue used to chain on the job promise itself, which assumed a job
   * always settles. Cancelling does not make that true: abort only reaches an
   * in-flight download, so a task stuck waiting on an installer poll or an
   * external hand-off stayed pending after being cancelled — and every item
   * behind it waited on a promise that would never resolve. Cancelling a failed
   * install stopped the queue dead.
   *
   * This resolves when the task leaves the queue for any reason at all:
   * finished, failed, or cancelled.
   */
  let releaseQueue;
  task.finished = new Promise((resolve) => {
    releaseQueue = resolve;
  });
  task.releaseQueue = () => releaseQueue();

  installQueue.push(task);
  broadcastInstallQueue();

  const waitFor = installQueueTail;

  const job = (async () => {
    if (blocker) {
      /*
       * Say so rather than looking hung. A queued install shows no download
       * progress for as long as the one ahead of it takes, which is otherwise
       * indistinguishable from a stall.
       */
      sendProgress({
        phase: "queued",
        slug,
        title,
        message: `${title} is queued — waiting for ${blocker.title || "current install"} to finish…`,
      });
      if (win && !win.isDestroyed()) {
        win.webContents.send("install-scan", {
          slug,
          phase: "queued",
          message: "Queued — waiting for the current install to finish.",
        });
      }
    }
    /*
     * Either the queue reaches us, or we are taken out of it.
     *
     * Waiting only on the task ahead meant cancelling a queued install did
     * nothing until the thing blocking it finished — and if that never
     * finished, the cancelled install sat there for the rest of the session.
     * Cancelling resolves this task's own `finished`, so racing the two lets
     * it leave immediately.
     */
    await Promise.race([waitFor, task.finished]);
    if(blocker) await waitBetweenInstalls(task);
    while (activeInstallTask && activeInstallTask !== task) {
      await Promise.race([activeInstallTask.finished, task.finished]);
      if (task.cancelled) break;
    }
    if (task.cancelled) {
      // Outside the try/finally below, so release the chain here too rather
      // than leaning on the cancel path having already done it.
      task.releaseQueue();
      const err = new Error("Install cancelled");
      err.code = "INSTALL_CANCELLED";
      throw err;
    }
    task.status = "active";
    task.phase = "resolving";
    task.message = `Installing ${title}…`;
    activeInstallTask = task;
    activeDownloadSignal = abortController.signal;
    broadcastInstallQueue();
    // Keep the party host from looking offline while a long install runs.
    void beatLauncherPresence();
    sendProgress({
      phase: "resolving",
      slug,
      title,
      message: `Installing ${title}…`,
    });

    try {
      const result = await installGameInner(slug, targetDir, editionSlug, selectedAddons, requestedEdition, abortController.signal);
      if (result?.status === "cancelled") {
        if (!task.cancelled) {
          task.status = "cancelled";
          sendProgress({ phase: "cancelled", slug, title, message: result.note });
        }
        return result;
      }
      if (requestedEdition?.multiPassExclusive || catalogEntry(slug)?.multiPassExclusive) {
        const installed = loadState();
        if (installed[slug]) {
          installed[slug].multiPassExclusive = true;
          saveState(installed);
        }
      }
      task.status = "completed";
      task.phase = "done";
      task.message = `${title} complete!`;
      if (result?.status === "installed" && activeInstallTask === task && !task.cancelled) {
        sendProgress({ phase: "done", slug, title });
      }
      /*
       * Warm the .NET runtime while the player is still looking at "Installed".
       * First Play then skips the download; failure here is fine — Play will
       * retry and surface the error if it still can't get a runtime.
       */
      const entry = catalogEntry(slug);
      const major = requiredDotNetMajor({ ...entry, slug });
      if (major && process.platform === "win32") {
        void managedDotNet.ensureManagedDotNet({ major }).catch((err) => {
          console.warn("[dotnet] warm install failed:", err?.message || err);
        });
      }
      return result;
    } catch (err) {
      task.status = "error";
      task.phase = "error";
      if (require("./services/installDiskSpace").isDiskSpaceError(err)) {
        err.code = "DISK_FULL";
        err.message = require("./services/installDiskSpace").diskSpaceMessage(err);
      }
      task.message = err?.message || String(err);
      sendProgress({
        phase: "error",
        slug,
        title,
        message: err?.message || String(err),
      });
      throw err;
    } finally {
      if (activeInstallTask === task) {
        activeInstallTask = null;
        activeDownloadSignal = null;
      }
      const idx = installQueue.indexOf(task);
      if (idx >= 0) installQueue.splice(idx, 1);
      task.releaseQueue();
      broadcastInstallQueue();
      void beatLauncherPresence();
    }
  })()
    .catch(async (err) => {
      if (err?.code !== "INSTALL_CANCELLED" && !String(err?.message || "").includes("Download cancelled")) {
        reportInstallFailed(slug, editionSlug || null, err, "install");
      }
      if (installErrorCode(err) === "DISK_FULL") {
        try { await offerInstallFolderAfterDiskFull(err); }
        catch (recoveryError) { console.warn("[install] Could not change install folder:", recoveryError.message); }
      }
      throw err;
    })
    .finally(() => {
      if (gameInstallJobs.get(key) === job) gameInstallJobs.delete(key);
      /*
       * The queue survives a job that fails in a way the inner handler never
       * sees — anything thrown before the install itself begins skips that
       * finally, and every install started afterwards then waits forever on a
       * promise nothing will resolve. Releasing twice is a no-op; not
       * releasing once ends the queue for the session.
       */
      if (activeInstallTask === task) {
        activeInstallTask = null;
        activeDownloadSignal = null;
      }
      const idx = installQueue.indexOf(task);
      if (idx >= 0) installQueue.splice(idx, 1);
      task.releaseQueue();
      broadcastInstallQueue();
    });

  gameInstallJobs.set(key, job);
  installQueueTail = task.finished;
  return job;
}

function cancelInstallQueueItem(slug, editionSlug) {
  const normEdition = editionSlug || null;
  const key = installJobKey(slug, normEdition);
  let task = installQueue.find(
    (t) => t.id === key || (t.slug === slug && (t.editionSlug || null) === normEdition)
  );
  if (!task) {
    task = installQueue.find((t) => t.slug === slug);
  }
  if (!task) {
    /*
     * The row the player is looking at can outlive the task behind it: the install
     * already finished, failed or was cancelled, or an update to the queue never
     * reached the window. Refusing with an error left the row stuck and the player
     * with nothing to click. Treat it as cancelled: stop anything still watching
     * for this game, clear a pending record, and resend the real queue so the
     * window drops the stale row.
     */
    try {
      stopExeScan(slug);
      abortInstallerPoll(slug);
      const state = loadState();
      const record = state[slug];
      if (record && typeof record === "object" && record.pending) {
        dismissPendingInstall(slug, normEdition);
      }
    } catch (err) {
      console.warn("cancel cleanup for a missing queue item failed:", err?.message || err);
    }
    broadcastInstallQueue();
    sendProgress({ phase: "cancelled", slug, message: "Install cancelled." });
    return { ok: true, alreadyGone: true };
  }

  task.cancelled = true;
  task.status = "cancelled";
  task.message = "Cancelled";

  try {
    task.abortController?.abort();
  } catch (err) {
    console.warn("abort failed:", err);
  }
  abortInstallerPoll(task.slug);
  if (loadState()[task.slug]?.pending) dismissPendingInstall(task.slug, task.editionSlug);

  if (activeInstallTask === task) {
    activeInstallTask = null;
    activeDownloadSignal = null;
  }

  const idx = installQueue.indexOf(task);
  if (idx >= 0) installQueue.splice(idx, 1);
  gameInstallJobs.delete(task.id);
  gameInstallJobs.delete(key);

  /*
   * Let the queue move on even if the cancelled job never settles.
   *
   * abort() reaches an in-flight download, but not an installer poll or an
   * external hand-off waiting on the player. Those kept running after being
   * cancelled, and everything behind them waited forever on a promise that had
   * already been struck off the queue. Releasing here is what actually starts
   * the next item.
   */
  task.releaseQueue?.();

  broadcastInstallQueue();
  sendProgress({ phase: "cancelled", slug, message: "Install cancelled." });
  if (win && !win.isDestroyed()) {
    win.webContents.send("install-scan", { slug, phase: "cancelled", message: "Install cancelled." });
  }
  return { ok: true };
}

async function maybeHandleInstallerPackage(slug, entry, gameDir, editionExtra, dl) {
  const installerExe = findInstallerInDir(gameDir, entry);
  if (!installerExe) return null;
  sendProgress({
    phase: "installer-ready",
    addon: isDarkModSlug(slug)
      ? "Installing The Dark Mod (large download — this can take a while)…"
      : `Waiting for the ${entry.title || slug} installer to finish…`,
  });
  await openInstallerPath(installerExe, slug, { installDir: gameDir, fixes: fixesForEntry(entry) });
  const known =
    findExecutable(gameDir, exeHintFor(entry)) ||
    findKnownExecutable(entry);
  if (known) {
    const result = markInstalledFromExe(slug, { ...entry, ...editionExtra }, known, dl.version);
    void reportInstall(slug);
    void telemetry.editionInstalled(editionInfoFor(slug, { version: dl?.version, ...editionExtra }));
    return result;
  }
  const result = await new Promise((resolve, reject) => {
    startInstallerPoll(slug, { ...entry, ...editionExtra, installDir: gameDir }, dl.version, (err, installed) => {
      if (err) reject(err);
      else resolve(installed);
    });
  });
  void reportInstall(slug);
  void telemetry.editionInstalled(editionInfoFor(slug, { version: dl?.version, ...editionExtra }));
  return result;
}

/**
 * On Windows, open the installer with the shell. On Mac/Linux, Windows .exe/.msi
 * installers must go through Wine/Proton/CrossOver — shell.openPath cannot run them.
 *
 * The Dark Mod's tdm_installer supports --unattended (install into its own folder).
 * Unknown Horizons' Inno setup accepts /VERYSILENT so the wizard never appears.
 */
async function openInstallerPath(installerPath, gameSlug, opts = {}) {
  const installDir = opts.installDir || path.dirname(installerPath);
  const base = path.basename(installerPath);

  if (isDarkModSlug(gameSlug) || isTdmInstallerBasename(base)) {
    const spec = tdmInstallerLaunchSpec(installerPath, { gameSlug, fixes: opts.fixes });
    await new Promise((resolve, reject) => {
      const child = spawn(spec.command, spec.args, {
        cwd: installDir,
        env: { ...process.env, ...spec.env },
        windowsHide: true,
        stdio: "ignore",
      });
      child.on("error", reject);
      child.on("exit", (code, signal) => {
        if (code === 0 || code == null) resolve();
        else reject(new Error(`The Dark Mod installer exited with code ${code}${signal ? ` (${signal})` : ""}`));
      });
    });
    return;
  }

  // Only automate the reviewed per-user Inno setup. The project launcher
  // still owns store verification. Future releases keep their wizard until reviewed.
  const rebellion = process.platform === "win32" && gameSlug === "star-wars-empire-at-war-gold-pack" &&
    opts.editionSlug === "rebellion-2" && opts.url === "https://github.com/adasgames/rebellion2-installers/releases/download/v0.4.5/Rebellion2-Windows-Setup.exe";
  if (rebellion) {
    await verifyChecksumSha256(installerPath, "83c5ea95b5cf681032491a3c6a61da78d1fb176a584503a08072bfd547d6b251");
  }
  if (rebellion || (isUnknownHorizonsSlug(gameSlug) && (process.platform === "win32" ||
      (process.platform === "darwin" && /\.exe$/i.test(installerPath))))) {
    const flags = ["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/SP-"];
    if (rebellion) flags.push("/CURRENTUSER", "/NOCLOSEAPPLICATIONS", "/NORESTARTAPPLICATIONS", "/NOICONS");
    const runner = process.platform === "darwin"
      ? buildRunnerLaunchSpec(installerPath, flags, {gameSlug, fixes: opts.fixes})
      : null;
    await new Promise((resolve, reject) => {
      const child = spawn(
        runner?.command || installerPath,
        runner?.args || flags,
        {
          ...(runner ? {env: runner.env, cwd: runner.cwd} : {}),
          windowsHide: true,
          stdio: "ignore",
        }
      );
      child.on("error", reject);
      child.on("exit", (code, signal) => {
        if (code === 0) resolve();
        else reject(new Error(`${rebellion ? "Rebellion 2" : "Unknown Horizons"} setup stopped (${signal || code}).`));
      });
    });
    return;
  }

  if (isGoldenEyeInstaller(installerPath, gameSlug)) {
    const steamBase = steamBaseDir();
    if (!steamBase || !fs.existsSync(steamBase)) {
      throw new Error(
        "Steam desktop client is required to install GoldenEye: Source. Please install Steam, then try again."
      );
    }
    const sourcemodsDir = path.join(steamBase, "steamapps", "sourcemods");
    await unpackGoldenEyeSource(installerPath, sourcemodsDir, {
      sevenZipBin: sevenZipBinary(),
      onProgress: (progress) => {
        if (typeof progress === "string") {
          sendProgress({
            phase: "extracting",
            slug: gameSlug,
            addon: progress,
          });
        } else if (progress && typeof progress === "object") {
          sendProgress({
            phase: "extracting",
            slug: gameSlug,
            ...progress,
          });
        }
      },
    });
    return;
  }

  if (process.platform === "win32" || !requiresCompatibilityRunner(installerPath)) {
    await shell.openPath(installerPath);
    return;
  }
  const spec = buildRunnerLaunchSpec(installerPath, [], { gameSlug, fixes: opts.fixes });
  await new Promise((resolve, reject) => {
    const child = spawn(spec.command, spec.args, {
      cwd: spec.cwd,
      env: { ...process.env, ...spec.env },
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.on("error", reject);
    child.unref();
    // Detached installer UI — do not wait for exit; poll finds the game exe.
    setTimeout(resolve, 500);
  });
}

/**
 * Hand an install off to a storefront or browser.
 *
 * Edition hand-offs used to call safeOpenExternal directly while the
 * game-level branch normalized the URL and woke Steam first. That split meant
 * a Steam edition (Alien Swarm: Reactive Drop) got a raw deep link fired at a
 * Steam that might not be running yet, which Windows silently drops -- the
 * button appeared to do nothing. Both paths go through here now.
 */
async function openExternalInstallHandoff(rawUrl, slug) {
  // An Epic store page opens in the Epic Games Launcher when it is installed.
  const store = steamStoreRoute(rawUrl);
  const openUrl = store ? `steam://install/${store.appId}` : (await epicStoreOpenUrl(rawUrl).catch(() => null)) || rawUrl;
  if (/^steam:\/\//i.test(openUrl)) {
    await ensureSteamRunning();
  }
  await safeOpenExternal(openUrl, {
    campaign: "launcher_install_external",
    content: slug,
  });
  return openUrl;
}

async function installGameInner(slug, targetDir, editionSlug, selectedAddons, requestedEdition, signal) {
  editionSlug = require("./services/editionAliases").currentEditionSlug(slug, editionSlug);
  if (slug === "mrboom" && editionSlug === "retroarch") {
    return installSharedMrBoom(editionSlug);
  }
  let entry = catalogEntry(slug) || bundledCatalog.find((e) => e.slug === slug);
  let editionMeta = null;
  try {
    editionMeta = requestedEdition || await resolveEditionForInstall(slug, editionSlug || null);
  } catch (err) {
    console.warn("resolveEditionForInstall failed:", err?.message || err);
  }

  const exclusive = entry?.multiPassExclusive || editionMeta?.multiPassExclusive;
  if (exclusive && editionMeta && !editionMeta.virtual && editionMeta.installMethod !== "playbound_installer")
    throw Error("This exclusive needs a private PlayBound package.");
  if (exclusive && !loadSettings().launcherToken) throw Error("Sign in to access this PlayBound Exclusive.");
  // Do not silently replace a base-game request with a dependent default.
  if (editionGate.needsBase(editionMeta)) {
    if (!editionSlug) editionMeta = null;
    else assertEditionBase(editionMeta, slug);
  }

  // An implicit default can resolve to the managed core after the initial
  // edition check. Never apply the edition's legacy Windows overlay here.
  if (slug === "mrboom" && editionMeta?.editionSlug === "retroarch") {
    return installSharedMrBoom("retroarch");
  }

  // An edition can go directly to a store without a PlayBound download.
  // Check that destination before opening the client or starting any watches.
  async function handoffEdition(url) {
    const title = editionMeta.gameTitle || entry?.title || slug;
    const stopped = await ensureSteamPrerequisites({ kind: "external", title, url }, signal);
    if (stopped) return stopped;
    await openExternalInstallHandoff(url, slug);
    watchSteamEditionInstall(slug, editionMeta);
    return { status: "external", editionSlug: editionMeta.editionSlug };
  }

  // A store or fan-server edition is its own destination, even when the parent
  // game has an installer: choosing it must never install the parent instead.
  const javaPackage = require("./services/launchFixes/javaClasspath");
  const media = javaPackage.mediaRecipe(editionMeta);
  if (editionSlug && editionMeta?.editionSlug === editionSlug && media && !editionMeta.virtual) {
    const config = editionMeta.installConfig;
    const publisher = config.external_installer;
    javaPackage.targetFor(media, process.platform, process.arch);
    const { response } = await askBranded({
      type: "info", title: editionMeta.editionName, eyebrow: "Original game required", icon: "runtime",
      message: "Have you finished the publisher’s setup?",
      detail: [publisher.instructions, "Use your own game data. After the first launch, close the game and choose its extracted folder. PlayBound will use the Java runtime in that folder. Only select a trusted copy."].filter(Boolean).join("\n\n"),
      buttons: ["Choose game folder", "Get the port", "Cancel"], defaultId: 0, cancelId: 2,
    });
    if (signal?.aborted) return { status: "cancelled" };
    if (response === 1) return handoffEdition(publisher.url);
    if (response !== 0) return { status: "cancelled" };
    const selected = await dialog.showOpenDialog(win, {
      title: "Select the extracted " + editionMeta.editionName + " folder", properties: ["openDirectory"],
    });
    if (selected.canceled || !selected.filePaths.length || signal?.aborted) return { status: "cancelled" };
    const dir = await fs.promises.realpath(selected.filePaths[0]);
    const exe = path.join(dir, media.jar);
    await javaPackage.prepare(exe, media);
    if (signal?.aborted) return { status: "cancelled" };
    rememberLocatedRoot(exe);
    const version = editionMeta.version || "located";
    markInstalled(slug, { dir, exe, version, importedExisting: true, editionSlug,
      editionName: editionMeta.editionName, editionType: editionMeta.editionType,
      editionFixes: config.playbound_installer.fixes });
    return { status: "installed", exe, editionSlug, version };
  }
  if ((editionSlug || !entry?.kind) && ["steam", "gog", "epic", "browser", "manual"].includes(editionMeta?.installMethod)) {
    // The launcher only opens Epic store pages, never Epic's launch commands.
    const epicSlug = editionMeta.installMethod === "epic" && editionMeta.installConfig?.epic?.productSlug;
    const steamId = editionMeta.installMethod === "steam" && steamEditions.editionSteamAppId(editionMeta);
    const url = epicSlug
      ? `https://store.epicgames.com/p/${encodeURIComponent(epicSlug)}`
      : editionMeta.installAction?.href || (steamId ? `steam://install/${steamId}` : editionMeta.links?.website);
    if (url) return handoffEdition(url);
  }

  if (editionMeta) {
    const fromEdition = catalogEntryFromEdition(editionMeta, entry);
    if (fromEdition) {
      const baseLutris = starcraftLutris.applies(entry) && editionMeta.editionSlug === DEFAULT_EDITION_SLUG;
      entry = { ...(entry || {}), ...fromEdition };
      if (baseLutris && entry.kind === "external" && !entry.urlLinux) entry.urlLinux = "https://lutris.net/games/starcraft/";
    } else if (!entry?.kind || (entry.kind === "external" && !editionMeta.virtual &&
        (!entry.knownExePaths?.length || (editionSlug && ["official_download", "external_installer"].includes(editionMeta.installMethod))))) {
      // Explicit publisher builds take precedence over a detectable parent
      // storefront, while managed edition and game packages still win.
      if (editionMeta.installMethod === "official_download") {
        return handoffEdition(require("./services/downloadSelection").officialEditionUrl(editionMeta, process.platform));
      } else if (editionMeta.installMethod === "external_installer") {
        const url = editionMeta.installConfig?.external_installer?.url || editionMeta.installAction?.href;
        if (url) return handoffEdition(url);
      } else if (["link", "browser"].includes(editionMeta.installAction?.kind) && editionMeta.installAction.href) {
        return handoffEdition(editionMeta.installAction.href);
      } else {
        const bundled = bundledCatalog.find((e) => e.slug === slug);
        if (bundled && bundled.kind && bundled.kind !== "external") {
          entry = { ...(entry || {}), ...bundled };
        }
      }
    }
  }

  // An edition's installer payload is authoritative and complete. Avoid a
  // second game-recipe request before starting it; paid parent games commonly
  // have an external recipe, and that request left edition installs sitting at
  // "Finding the download" even though the edition archive was already known.
  if (!editionMeta) {
    entry = (await ensureCatalogEntry(slug, true)) || entry;
  }

  if (!entry) {
    const fallback = bundledCatalog.find((e) => e.slug === slug);
    if (fallback) entry = fallback;
  }

  /*
   * Nothing to install, said in a sentence.
   *
   * A game only reaches the launcher catalog with an enabled install recipe,
   * so a slug that resolves to nothing here is a title the website offered —
   * from a party panel, most often — that this launcher cannot install: a
   * testing entry whose recipe is not enabled yet, or one unpublished since
   * the link was made. The next line dereferenced entry regardless, so the
   * player got "Cannot read properties of null (reading 'url')".
   */
  if (!entry) {
    throw new Error(
      `PlayBound doesn't have an install for ${slug} yet. It may still be in testing — ask the party host how they installed it.`
    );
  }

  if (slug === "stalker-anomaly" && editionSlug === "xrrazom-slim" && !editionMeta?.installConfig?.playbound_installer) {
    throw new Error("Refresh the catalog before installing xrRazom Slim.");
  }
  if (slug === "stalker-anomaly" && process.platform === "win32" &&
      (editionSlug || editionMeta?.editionSlug || "official") === "official" && entry.kind === "external") {
    entry = { ...entry, kind: "direct-7z", unwrapSingleRoot: true,
      url: "https://www.moddb.com/mods/stalker-anomaly/downloads/stalker-anomaly-153",
      checksumMd5: "d6bce51a4e6d98f9610ef0aa967ba964", versionLabel: "1.5.3",
      exeHint: "AnomalyLauncher", approxSize: "9.07 GB" };
  }

  if (entry.url && String(entry.url).includes("sahaquiel.us")) {
    entry.kind = "external";
    entry.url = "https://www.projectquarm.com/";
  }

  const stopped = await ensureSteamPrerequisites({ ...entry, fixes: fixesForEntry(entry) }, signal);
  if (stopped) return stopped;

  require("./services/installAddons").assertRequiredArchitecture(entry);

  if(exclusive || entry?.multiPassExclusive){
    const request = new URLSearchParams({game:slug,edition:editionMeta?.virtual?"base":editionSlug||"base",platform:process.platform});
    const access=await launcherJson("/api/multi-pass/download?"+request);
    if(!access?.url || !access.url.startsWith("https://"))throw Error(access?.error||"Game access required.");
    registerDownloadHostFromUrl(access.url);
    entry={...entry,kind:"direct-zip",url:access.url,urlMac:null,urlLinux:null,urlMacX64:null,urlLinuxArm64:null,urlWinArm64:null,steamAppId:null};
  }
  entry = require("./services/downloadSelection").nativePackageRoute(entry);
  const platformSteam = require("./services/downloadSelection").platformSteamRoute(entry);
  if (platformSteam) entry = { ...entry, kind: "external", url: platformSteam.url, steamAppId: platformSteam.appId };
  if (sourceBuilds.applies(slug,{...entry,editionSlug:editionSlug || entry.editionSlug})) {
    sendProgress({phase:"external-handoff",slug,title:entry.title,
      message:"Build the project and configure your original game assets. Use Locate to select the compiled project folder."});
    await openExternalInstallHandoff(sourceBuilds.instructions[slug],slug);
    return {status:"installer-opened",editionSlug:DEFAULT_EDITION_SLUG};
  }
  if (baseballNine.applies(slug,{...entry,editionSlug:editionSlug || entry.editionSlug})) {
    const file=await baseballNine.discover(app,shell);
    if(file) return markInstalledFromExe(slug,entry,file,"google-play-game");
    sendProgress({phase:"external-handoff",slug,title:entry.title,
      message:"Install Baseball 9 in Google Play Games and create its desktop shortcut. PlayBound will look for that game shortcut."});
    await openExternalInstallHandoff(baseballNine.store,slug);
    startInstallerPoll(slug,entry,"google-play-game");
    return {status:"installer-opened",editionSlug:DEFAULT_EDITION_SLUG};
  }
  if (slug === "starcraft" && starcraftLutris.applies({...entry, editionSlug: editionSlug || entry.editionSlug})) {
    const route = {...entry, editionSlug: editionSlug || entry.editionSlug || DEFAULT_EDITION_SLUG};
    const found = await starcraftLutris.discover();
    if (found) return markInstalledFromExe(slug, route, found.exe, "lutris");
    sendProgress({phase:"external-handoff", slug, title:entry.title,
      message:"Use the Battle.net installer in Lutris, then install StarCraft inside Battle.net. PlayBound will check for the game."});
    await openExternalInstallHandoff(route.urlLinux, slug);
    startInstallerPoll(slug, route, "lutris");
    return {status:"installer-opened", editionSlug:route.editionSlug};
  }
  if (entry.kind === "external") {
    const cartridge = (!editionMeta || editionMeta.virtual) &&
      require("./services/arcadeContent").cartridgeInstallFilter(entry);
    if (cartridge) return pickArcadeFile(slug, entry, cartridge, true);
    sendProgress({ phase: "external-handoff", slug, title: entry.title || slug,
      message: `Opening the store for ${entry.title || slug}… PlayBound will watch for the completed install.` });
    await openExternalInstallHandoff(selectDownloadUrl(entry), slug);
    if (editionSlug && editionMeta) watchSteamEditionInstall(slug, editionMeta);
    /*
     * Watch for the game to appear, whatever the store does next.
     *
     * This used to watch only when the entry carried a mod loader, on the
     * reasoning that a plain external entry "is a hand-off and we are done".
     * That is true of PlayBound's work and false of the player's: they clicked
     * Install in PlayBound, Steam finished, and the game never joined their
     * library — which is what Strikers Club and Ye Old Guild Clerk both did.
     *
     * Watching costs nothing when nobody installs: the poll gives up after ten
     * minutes and leaves a pending card offering Locate, which is a better
     * ending than silence either way.
     */
    {
      const externalEntry = {
        ...entry,
        editionSlug: entry.editionSlug || editionMeta?.editionSlug || DEFAULT_EDITION_SLUG,
        editionName: entry.editionName || editionMeta?.editionName || "Official",
        editionType: entry.editionType || editionMeta?.editionType || "official",
      };
      const known = findKnownExecutable(externalEntry);
      if (known) {
        // Already installed — apply the mods now rather than waiting.
        return markInstalledFromExe(slug, externalEntry, known, "external");
      }
      startInstallerPoll(slug, externalEntry, "external");
      return { status: "installer-opened", editionSlug: externalEntry.editionSlug };
    }
    return { status: "external", editionSlug: entry.editionSlug || editionMeta?.editionSlug };
  }

  const editionExtra = {
    editionSlug: entry.editionSlug || editionMeta?.editionSlug || DEFAULT_EDITION_SLUG,
    editionName: entry.editionName || editionMeta?.editionName || "Official",
    editionType: entry.editionType || editionMeta?.editionType || "official",
    connectArgs: Array.isArray(entry.connectArgs) ? entry.connectArgs : undefined,
    launchArgs: Array.isArray(entry.launchArgs) ? entry.launchArgs : undefined,
    // An edition's own catalog fixes, kept with the install so launches use them.
    editionFixes: entry.editionSlug && catalogFixes.hasFixes(entry.fixes) ? entry.fixes : undefined,
    features:
      (Array.isArray(entry.features) && entry.features.length && entry.features) ||
      (Array.isArray(editionMeta?.features) && editionMeta.features.length && editionMeta.features) ||
      undefined,
    tags:
      (Array.isArray(entry.tags) && entry.tags.length && entry.tags) ||
      (Array.isArray(editionMeta?.tags) && editionMeta.tags.length && editionMeta.tags) ||
      undefined,
    hasControllerSupport:
      entry.hasControllerSupport ?? editionMeta?.hasControllerSupport ?? undefined,
  };

  if (process.platform === "win32" && slug === "firestorm" && entry.kind === "direct-installer") {
    const client = findKnownExecutable(entry);
    if (client) return markInstalledFromExe(slug, { ...entry, ...editionExtra }, client, "detected");
    const centre = require("./services/totemArts").gameCentre();
    if (centre && isAllowedExecutablePath(centre)) {
      const error = await shell.openPath(centre);
      if (error) throw new Error("Could not open Totem Arts Game Centre: " + error);
      startInstallerPoll(slug, { ...entry, ...editionExtra }, "vendor");
      return { status: "installer-opened", editionSlug: editionExtra.editionSlug };
    }
  }

  if (slug === "stalker-anomaly" && editionExtra.editionSlug === "xrrazom-slim") {
    const slim = require("./services/xrRazom");
    if (process.platform !== "win32" || entry.overlayUrl !== slim.page)
      throw new Error("This edition requires Windows and the xrRazom Slim install recipe.");
    const base = slim.standalone(loadState()[slug]);
    const dir = editionInstallDir(slug, editionExtra.editionSlug);
    const info = await slim.install(base?.dir || (base?.exe && path.dirname(base.exe)), dir, {
      progress: phase => sendProgress({ phase, slug, addon: "xrRazom Slim" }),
      download: (url, dest) => {
        registerDownloadHostFromUrl(url);
        return downloadTo(url, dest, 3, null, 175414077);
      },
      verify: verifyChecksumSha256, extract: extractArchive, promote: promoteStagingDir,
    });
    markInstalled(slug, { ...info, ...editionExtra });
    sendProgress({ phase: "done", slug });
    void reportInstall(slug);
    void telemetry.editionInstalled(editionInfoFor(slug, { version: info.version, ...editionExtra }));
    return { status: "installed", ...info, editionSlug: editionExtra.editionSlug };
  }
  const story = slug==="star-wars-jedi-knight-ii" && jk2.campaign(editionExtra.editionSlug);
  if (story) {
    if (process.platform!=="win32" || entry.overlayUrl!==story.url) throw Error("Check your Outcast edition and update PlayBound.");
    const game=loadState()[slug];
    const source=jk2.locate(game?.editions?.official || game?.editions?.base || (!game?.editionSlug && game));
    const dir=editionInstallDir(slug,editionExtra.editionSlug);
    const installed=await withOutcastZip(story,zip=>jk2.installCampaign(story,source,dir,zip,sevenZipBinary()));
    markInstalled(slug,{...installed,...editionExtra});
    sendProgress({phase:"done",slug});
    return {status:"installed",...installed,editionSlug:editionExtra.editionSlug};
  }
  if (entry.kind === "locate-then-zip") {
    return installLocateThenZip(slug, entry, editionExtra, selectedAddons);
  }
  if (entry.kind === "locate-then-nsis") {
    return installLocateThenZip(slug, entry, editionExtra, selectedAddons);
  }

  let gameDir =
    targetDir ||
    (editionExtra.editionSlug && editionExtra.editionSlug !== DEFAULT_EDITION_SLUG
      ? editionInstallDir(entry.slug, editionExtra.editionSlug)
      : path.join(gamesRoot(), entry.slug));

  // Estimate download & extraction requirements
  const systemPackage = require("./services/systemPackageInstall");
  if (systemPackage.packageForUrl(selectDownloadUrl(entry))) {
    const result = await systemPackage.install(selectDownloadUrl(entry), gameDir, { ask: askBranded, signal: activeDownloadSignal || undefined });
    markInstalled(slug, { ...result, ...editionExtra });
    sendProgress({ phase: "done", slug });
    return { status: "installed", ...result, editionSlug: editionExtra.editionSlug };
  }
  if (flatpakInstall.flatpakAppId(selectDownloadUrl(entry))) {
    const signal = activeDownloadSignal || undefined;
    await require("./services/flatpakSetup").ensureFlatpak({
      title: entry.title || entry.name || slug, signal,
      check: () => flatpakInstall.available({ signal }),
      ask: askBranded, openExternal: safeOpenExternal,
    });
    sendProgress({ phase: "installing", slug, message: "Installing through Flatpak. Game files and shared runtimes use your Linux user storage." });
    const result = await flatpakInstall.install(selectDownloadUrl(entry), gameDir, { signal: activeDownloadSignal || undefined });
    markInstalled(slug, { ...result, ...editionExtra });
    sendProgress({ phase: "done", slug });
    return { status: "installed", ...result, editionSlug: editionExtra.editionSlug };
  }

  let { estimatedDownloadBytes, estimatedExtractBytes } =
    require("./services/installDiskSpace").estimateInstallSpace(entry);

  // If no explicit targetDir was passed and the default gameDir lacks free space, check candidate alternate roots
  if (!targetDir) {
    const currentTargetFree = getAvailableDiskSpace(path.dirname(gameDir));
    if (currentTargetFree !== null && currentTargetFree < estimatedExtractBytes) {
      const candidateRoots = [];
      try {
        const s = typeof loadSettings === "function" ? loadSettings() : null;
        if (s?.gamesDir) candidateRoots.push(s.gamesDir);
        if (Array.isArray(s?.formerGamesDirs)) {
          for (const d of s.formerGamesDirs) {
            if (d && !candidateRoots.includes(d)) candidateRoots.push(d);
          }
        }
        if (process.platform === "win32") {
          for (const driveLetter of ["D", "E", "F", "G"]) {
            const candidate = `${driveLetter}:\\Games`;
            if (fs.existsSync(candidate) && !candidateRoots.includes(candidate)) {
              candidateRoots.push(candidate);
            }
          }
        }
      } catch {}
      const fallbackRoot = candidateRoots.find((r) => {
        const free = getAvailableDiskSpace(r);
        return free !== null && free >= estimatedExtractBytes + 5 * 1024 * 1024 * 1024;
      });
      if (fallbackRoot) {
        console.log(`[install] Target directory switched to ${fallbackRoot} due to space on default root.`);
        gameDir =
          editionExtra.editionSlug && editionExtra.editionSlug !== DEFAULT_EDITION_SLUG
            ? path.join(fallbackRoot, `${entry.slug}--${editionExtra.editionSlug}`)
            : path.join(fallbackRoot, entry.slug);
      }
    }
  }

  if (entry.kind === "steamcmd") {
    const appId = String(entry.steamAppId || "").trim();
    const result = await managedSteamCmd.install({
      appId,
      installDir: gameDir,
      title: entry.title || slug,
    });
    const exe = findExecutable(gameDir, exeHintFor(entry));
    if (!exe) {
      throw new Error("SteamCMD finished, but the game executable was not found.");
    }
    await processAddons(entry, gameDir, selectedAddons);
    markInstalled(slug, {
      version: result.version,
      exe,
      dir: gameDir,
      ...editionExtra,
    });
    sendProgress({ phase: "done" });
    void reportInstall(slug);
    void telemetry.editionInstalled(
      editionInfoFor(slug, { version: result.version, ...editionExtra })
    );
    return {
      status: "installed",
      version: result.version,
      dir: gameDir,
      editionSlug: editionExtra.editionSlug,
    };
  }

  const packageCount = 1 + Number(Boolean(entry.overlayUrl)) +
    require("./services/installAddons").selectedAddons(entry, selectedAddons).length;
  sendProgress({ phase: "resolving", packageCount });
  const dl = await resolveDownload(entry);
  if (slug === "stalker-anomaly" && entry.url === "https://www.moddb.com/mods/stalker-anomaly/downloads/stalker-anomaly-153") {
    if (dl.name !== "Anomaly-1.5.3-Full.2.7z") throw new Error("Anomaly download changed. Refresh PlayBound before installing.");
    registerDownloadHostFromUrl(dl.url);
  }

  const defaultTempDir = path.join(app.getPath("temp"), "playbound-launcher");
  ({ estimatedDownloadBytes, estimatedExtractBytes } =
    require("./services/installDiskSpace").estimateInstallSpace(entry, dl.size));
  const tempFree = getAvailableDiskSpace(defaultTempDir);
  const targetDirFree = getAvailableDiskSpace(path.dirname(gameDir));
  const tempDriveRoot = path.parse(path.resolve(defaultTempDir)).root.toLowerCase();
  const targetDriveRoot = path.parse(path.resolve(gameDir)).root.toLowerCase();
  const sameDrive = tempDriveRoot === targetDriveRoot;

  let downloadDir = defaultTempDir;
  if (sameDrive) {
    if (tempFree !== null && tempFree < estimatedDownloadBytes + estimatedExtractBytes) {
      const totalGB = ((estimatedDownloadBytes + estimatedExtractBytes) / (1024 * 1024 * 1024)).toFixed(1);
      const freeGB = (tempFree / (1024 * 1024 * 1024)).toFixed(1);
      const clearGB = Math.ceil((estimatedDownloadBytes + estimatedExtractBytes - tempFree) / (1024 * 1024 * 1024) * 10) / 10;
      const drive = path.parse(path.resolve(gameDir)).root;
      throw new Error(
        `Not enough free disk space on drive ${drive}. ` +
          `${entry.title || slug} requires ~${totalGB} GB during installation (download + extraction), but only ${freeGB} GB is available. ` +
          `Free at least ${clearGB.toFixed(1)} GB on ${drive}, or choose a drive with more space in Settings.`
      );
    }
  } else {
    if (targetDirFree !== null && targetDirFree < estimatedExtractBytes) {
      const neededGB = (estimatedExtractBytes / (1024 * 1024 * 1024)).toFixed(1);
      const freeGB = (targetDirFree / (1024 * 1024 * 1024)).toFixed(1);
      const clearGB = Math.ceil((estimatedExtractBytes - targetDirFree) / (1024 * 1024 * 1024) * 10) / 10;
      const drive = path.parse(path.resolve(gameDir)).root;
      throw new Error(
        `Not enough free disk space on target drive ${drive}. ` +
          `${entry.title || slug} requires at least ${neededGB} GB, but only ${freeGB} GB is available. ` +
          `Free at least ${clearGB.toFixed(1)} GB on ${drive}, or choose a drive with more space in Settings.`
      );
    }
    // If temp drive (often C:) has less than 2x the download size, stage download on target drive (e.g. D:)
    if (
      tempFree !== null &&
      tempFree < estimatedDownloadBytes * 2 &&
      targetDirFree !== null &&
      targetDirFree >= estimatedDownloadBytes + estimatedExtractBytes
    ) {
      downloadDir = path.join(path.dirname(gameDir), ".playbound-download");
    }
  }

  await fsp.mkdir(downloadDir, { recursive: true });
  const downloadPath = path.join(downloadDir, dl.name);
  // Mirror records must identify the exact edition archive, not merely its
  // parent game. A game can have several differently-sized packages; a
  // game-slug lookup must never replace the selected edition with a sibling.
  const artifactId = entry.editionId
    ? `${entry.slug}--${entry.editionSlug || DEFAULT_EDITION_SLUG}--${dl.version || "unknown"}--${dl.name}`
    : null;
  try {
    await downloadResilientArtifact({
      slug: entry.slug,
      archiveSlug: slug,
      artifactId,
      version: dl.version,
      directUrl: dl.url,
      fallbackUrls: publisherFallbackUrls(entry, dl),
      dest: downloadPath,
    });
  } catch (err) {
    /*
     * A resolver timeout is this machine, not the mirror.
     *
     * downloadTo retries each URL and downloadResilientArtifact walks every
     * source, so EAI_AGAIN surviving to here means nothing resolved at all —
     * a laptop woken on dead wifi, a VPN mid-handshake. Sending that player
     * to the game's website is advice they cannot follow either, and it reads
     * as though we know a mirror is down when we know the opposite.
     */
    const message = String(err?.message || err || "");
    if (/\b(EAI_AGAIN|ENETUNREACH|ENETDOWN)\b/i.test(message)) {
      throw new Error(
        `${message}. PlayBound couldn't reach the network — check your connection or VPN, then try again.`
      );
    }
    const site = entry.editionLinks?.website || entry.url;
    const hint =
      site && String(site).startsWith("http")
        ? ` Open ${site} if the mirror is down.`
        : "";
    throw new Error(`${message || err}.${hint}`);
  }
  const expectedMd5 = selectedDownloadMd5(entry, dl);
  if (expectedMd5) await verifyChecksumMd5(downloadPath, expectedMd5);
  const macAssets = require("./services/macUnrealAssets");
  const macSpec = macAssets.setupFor(entry);
  if (macSpec) {
    await fsp.mkdir(path.dirname(gameDir), { recursive: true });
    const staging = await fsp.mkdtemp(path.join(path.dirname(gameDir), ".playbound-mac-"));
    try {
      registerDownloadHostFromUrl(macSpec.dataUrl);
      const relative = await macAssets.install(macSpec, downloadPath, staging, {
        download: downloadTo, extractApp: extractDmg, ask: askBranded, openExternal: safeOpenExternal,
        signal: activeDownloadSignal || undefined, existingDir: gameDir,
        progress: message => sendProgress({ phase: "installing", slug, message }),
      });
      await promoteStagingDir(staging, gameDir);
      const result = { exe: path.join(gameDir, relative), dir: gameDir, version: dl.version, ...editionExtra };
      markInstalled(slug, result);
      sendProgress({ phase: "done", slug });
      void reportInstall(slug);
      void telemetry.editionInstalled(editionInfoFor(slug, { version: dl.version, ...editionExtra }));
      return { status: "installed", ...result };
    } finally {
      await fsp.rm(staging, { recursive: true, force: true }).catch(() => {});
      await removeFileWithRetries(downloadPath).catch(() => {});
    }
  }
  const nativeSetup = require("./services/nativeSetup");
  const nativeSpec = nativeSetup.setupFor(entry);
  if (nativeSpec) {
    await fsp.mkdir(path.dirname(gameDir), { recursive: true });
    const nativeStaging = await fsp.mkdtemp(path.join(path.dirname(gameDir), ".playbound-native-"));
    try {
      sendProgress({ phase: "installing", slug, message: "Installing the game with its publisher's Linux installer…" });
      const relative = await nativeSetup.install(nativeSpec, downloadPath, nativeStaging, { signal: activeDownloadSignal || undefined, ask: askBranded, openExternal: safeOpenExternal });
      await promoteStagingDir(nativeStaging, gameDir);
      const result = { exe: path.join(gameDir, relative), dir: gameDir, version: dl.version, ...editionExtra };
      markInstalled(slug, result);
      sendProgress({ phase: "done", slug });
      void reportInstall(slug);
      void telemetry.editionInstalled(editionInfoFor(slug, { version: dl.version, ...editionExtra }));
      return { status: "installed", ...result };
    } finally {
      await fsp.rm(nativeStaging, { recursive: true, force: true }).catch(() => {});
      await removeFileWithRetries(downloadPath).catch(() => {});
    }
  }

  if (entry.archiveInstallerName) {
    if (process.platform !== "win32" || !["direct-zip", "direct-7z"].includes(entry.kind) ||
        !/^[a-z0-9._-]+\.exe$/i.test(entry.archiveInstallerName) ||
        !/\.(zip|7z)$/i.test(dl.name)) {
      throw new Error("This archived setup requires a Windows ZIP/7z and a safe installer filename.");
    }
    const stagingDir = await fsp.mkdtemp(path.join(downloadDir, `${slug}-setup-`));
    try {
      sendProgress({ phase: "extracting", addon: "Preparing the game installer…" });
      if (/\.7z$/i.test(dl.name)) await extract7z(downloadPath, stagingDir);
      else await extractZip(downloadPath, stagingDir);
      const installer = findNamedPortableExe(stagingDir, entry.archiveInstallerName);
      if (!installer) throw new Error(`Archive does not contain ${entry.archiveInstallerName}.`);
      sendProgress({ phase: "installer-ready", addon: "Finish the game installer…" });
      // data.bin must stay beside setup.exe until the elevated wizard exits.
      await runWindowsElevatedInstaller(installer, path.dirname(installer));
      const known = findKnownExecutable(entry);
      const installed = known
        ? markInstalledFromExe(slug, { ...entry, ...editionExtra }, known, dl.version)
        : await new Promise((resolve, reject) => {
          startInstallerPoll(slug, { ...entry, ...editionExtra }, dl.version, (err, result) =>
            err ? reject(err) : resolve(result));
        });
      void reportInstall(slug);
      void telemetry.editionInstalled(editionInfoFor(slug, { version: dl.version, ...editionExtra }));
      return installed;
    } finally {
      await fsp.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
      await removeFileWithRetries(downloadPath).catch(() => {});
    }
  }

  /*
   * An AppImage is the game, not an installer.
   *
   * A recipe's kind describes its Windows shape, and Linux often answers the
   * same game with a single self-contained AppImage — Freeciv is the case: a
   * setup .exe on Windows, Freeciv-gtk4-*.AppImage on Linux. Handing that to
   * the installer branch would openPath it at the desktop, where without the
   * executable bit nothing happens at all.
   *
   * So it takes the direct-exe treatment instead: keep it, mark it executable,
   * and record it as the thing Play launches. Checked before the installer
   * branch because the recipe still says direct-installer.
   */
  if (process.platform !== "win32" && /\.appimage$/i.test(String(dl.name || ""))) {
    sendProgress({ phase: "extracting" });
    await fsp.mkdir(gameDir, { recursive: true });
    const exe = path.join(gameDir, dl.name);
    await fsp.copyFile(downloadPath, exe);
    await removeFileWithRetries(downloadPath);
    // Downloads arrive without it, and an AppImage that is not executable is
    // an inert file rather than a game.
    ensureUnixExecutable(exe);
    await processAddons(entry, gameDir, selectedAddons);
    markInstalled(slug, { version: dl.version, exe, dir: gameDir, ...editionExtra });
    sendProgress({ phase: "done" });
    void reportInstall(slug);
    void telemetry.editionInstalled(editionInfoFor(slug, { version: dl?.version, ...editionExtra }));
    return { status: "installed", version: dl.version, dir: gameDir };
  }

  /*
   * A per-platform URL can hand an installer recipe something that is not an
   * installer: 7KAA ships a setup .exe on Windows and a .tar.gz on Linux off
   * the same recipe. openPath on a tarball opens the desktop archive manager
   * and waits forever for an install that is not happening, and the direct-exe
   * branch below would copy it to 7kaa.exe. Neither produces a game.
   *
   * Falling through to the extract-and-find tail is what the file actually
   * needs, and that tail already handles unwrapping, overlays and exe
   * discovery. Same reasoning as the AppImage branch above — the recipe names
   * the Windows shape, so the download has to be believed over the recipe.
   */
  const downloadIsArchive = isPortableArchive(dl.name);

  /*
   * A download that is itself the game image — an Amiga .adf from itch, a
   * homebrew .gb — has nothing to extract. Keep it under its own name and
   * record it as what Play launches; Play hands it to RetroArch with the core
   * its extension (or slug) calls for.
   */
  if (require("./services/ManagedRetroArch").isRetroImage(dl.name)) {
    sendProgress({ phase: "extracting" });
    await fsp.mkdir(gameDir, { recursive: true });
    const image = path.join(gameDir, path.basename(dl.name));
    await fsp.copyFile(downloadPath, image);
    await removeFileWithRetries(downloadPath);
    await processAddons(entry, gameDir, selectedAddons);
    markInstalled(slug, { version: dl.version, exe: image, dir: gameDir, ...editionExtra });
    sendProgress({ phase: "done" });
    void reportInstall(slug);
    void telemetry.editionInstalled(editionInfoFor(slug, { version: dl?.version, ...editionExtra }));
    return { status: "installed", version: dl.version, dir: gameDir, editionSlug: editionExtra.editionSlug };
  }

  if (!downloadIsArchive && (entry.kind === "github-installer" || entry.kind === "direct-installer")) {
    sendProgress({
      phase: "installer-ready",
      addon: `Waiting for the ${entry.title || slug} installer to finish…`,
    });
    await openInstallerPath(downloadPath, slug, { installDir: gameDir, fixes: fixesForEntry(entry), editionSlug: editionExtra.editionSlug, url: entry.url });
    const known = findKnownExecutable(entry);
    if (!known && slug === "firestorm") {
      startInstallerPoll(slug, { ...entry, ...editionExtra }, dl.version);
      return { status: "installer-opened", editionSlug: editionExtra.editionSlug };
    }
    if (known) {
      const result = markInstalledFromExe(slug, { ...entry, ...editionExtra }, known, dl.version);
      if (entry.overlayUrl && result?.dir) {
        await applyOwnedCopySetup(slug, entry, result.dir, result.exe);
      }
      void reportInstall(slug);
      void telemetry.editionInstalled(editionInfoFor(slug, { version: dl?.version, ...editionExtra }));
      return result;
    }
    const result = await new Promise((resolve, reject) => {
      startInstallerPoll(slug, { ...entry, ...editionExtra }, dl.version, (err, installed) => {
        if (err) reject(err);
        else resolve(installed);
      });
    });
    if (entry.overlayUrl && result?.dir) {
      await applyOwnedCopySetup(slug, entry, result.dir, result.exe);
    }
    void reportInstall(slug);
    void telemetry.editionInstalled(editionInfoFor(slug, { version: dl?.version, ...editionExtra }));
    return result;
  }

  if (!downloadIsArchive && entry.kind === "direct-exe") {
    sendProgress({ phase: "extracting" });
    await fsp.mkdir(gameDir, { recursive: true });
    const destName = dl.name.toLowerCase().endsWith(".exe") ? dl.name : `${entry.slug}.exe`;
    const exe = path.join(gameDir, destName);
    await fsp.copyFile(downloadPath, exe);
    await removeFileWithRetries(downloadPath);
    await processAddons(entry, gameDir, selectedAddons);
    markInstalled(slug, { version: dl.version, exe, dir: gameDir, ...editionExtra });
    sendProgress({ phase: "done" });
    void reportInstall(slug);
    void telemetry.editionInstalled(editionInfoFor(slug, { version: dl?.version, ...editionExtra }));
    return { status: "installed", version: dl.version, dir: gameDir };
  }

  if (entry.kind === "github-jar") {
    sendProgress({ phase: "extracting" });
    await fsp.mkdir(gameDir, { recursive: true });
    const jarPath = path.join(gameDir, dl.name);
    await fsp.copyFile(downloadPath, jarPath);
    await removeFileWithRetries(downloadPath);
    // Keep play.cmd for Explorer / shortcuts; Play Now launches the jar via javaw.
    await writeJarLauncher(gameDir, dl.name);
    await processAddons(entry, gameDir, selectedAddons);
    markInstalled(slug, { version: dl.version, exe: jarPath, dir: gameDir, ...editionExtra });
    sendProgress({ phase: "done" });
    void reportInstall(slug);
    void telemetry.editionInstalled(editionInfoFor(slug, { version: dl?.version, ...editionExtra }));
    return { status: "installed", version: dl.version, dir: gameDir, editionSlug: editionExtra.editionSlug };
  }

  sendProgress({ phase: "extracting" });
  const isParentGameRoot = sameFsPath(gameDir, path.join(gamesRoot(), entry.slug));
  const siblingEditionNames = new Set(
    (entry?.editions || []).map((e) => String(e.slug || "").toLowerCase()).filter(Boolean)
  );
  siblingEditionNames.add("playbound");
  siblingEditionNames.add("community");
  const stagingDir = `${gameDir}.playbound-staging`;
  await fsp.rm(stagingDir, { recursive: true, force: true });
  await fsp.mkdir(path.dirname(gameDir), { recursive: true });
  try {
    await extractArchive(downloadPath, stagingDir);
    await removeFileWithRetries(downloadPath);
    if (downloadDir !== defaultTempDir) {
      await fsp.rm(downloadDir, { recursive: true, force: true }).catch(() => {});
    }
    const mv=process.platform==="win32" && slug==="star-wars-jedi-knight-ii" && editionExtra.editionSlug==="jk2mv";
    if (entry.unwrapSingleRoot || mv) {
      await unwrapSingleRootDirectory(stagingDir);
    }
    if(mv) await jk2.prepareMV(stagingDir,loadState()[slug]);

    if (entry.overlayUrl) {
      sendProgress({ phase: "downloading", addon: "Game Assets", nextPackage: true });
      const overlayName = entry.overlayFileName || "overlay.zip";
      const overlayPath = path.join(app.getPath("temp"), "playbound-launcher", overlayName);
      await downloadTo(entry.overlayUrl, overlayPath);
      sendProgress({ phase: "extracting" });
      const overlayDir = resolveInsideGameDir(stagingDir, entry.overlayDest || "");
      if (!overlayDir) throw new Error("Game-assets archive has an unsafe destination path");
      await fsp.mkdir(overlayDir, { recursive: true });
      await extractOverlayReplacing(overlayPath, overlayDir, { merge: Boolean(entry.overlayMerge) });
      await removeFileWithRetries(overlayPath);
      await flattenWadFiles(stagingDir);
    }

    await prepareClassicDosInstall(entry, stagingDir);

    // Required platform runtimes/content must succeed before replacing a
    // working installation or selecting its executable.
    await processAddons(entry, stagingDir, selectedAddons);
    // Check the final layout before an editor or utility can win discovery
    // and before replacing a working installation.
    require("./services/overlayPackages").assertExpectedPaths(stagingDir, entry.expectedPaths, { requireContent: true });

    const stagedExe =
      entry.slug === "ysoccer"
        ? findYSoccerOnlineJar(stagingDir) ||
          findExecutable(stagingDir, exeHintFor(entry)) ||
          findNamedPortableExe(stagingDir, "ysoccer.exe")
        : findExecutable(stagingDir, exeHintFor(entry));
    if (!stagedExe) {
      const handled = await maybeHandleInstallerPackage(slug, entry, stagingDir, editionExtra, dl);
      if (handled) {
        await promoteStagingDir(
          stagingDir,
          gameDir,
          isParentGameRoot ? siblingEditionNames : null
        );
        return handled;
      }
      throw new Error("Extracted, but no executable found");
    }

    sendProgress({ phase: "finalizing", slug, message: "Finishing installation…" });
    await promoteStagingDir(stagingDir, gameDir, isParentGameRoot ? siblingEditionNames : null);
  } catch (err) {
    await fsp.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
    await removeFileWithRetries(downloadPath).catch(() => {});
    if (downloadDir !== defaultTempDir) {
      await fsp.rm(downloadDir, { recursive: true, force: true }).catch(() => {});
    }
    throw err;
  }

  const exe =
    entry.slug === "ysoccer"
      ? findYSoccerOnlineJar(gameDir) ||
        findExecutable(gameDir, exeHintFor(entry)) ||
        findNamedPortableExe(gameDir, "ysoccer.exe")
      : findExecutable(gameDir, exeHintFor(entry));
  if (!exe) {
    throw new Error("Extracted, but no executable found");
  }

  await maybeApplyEditionPostInstall(entry, gameDir);
  await maybeConfigureOpenMw(gameDir);
  if (entry?.modLoader) {
    await ensureEditionMods(slug, entry, gameDir, exe);
  }
  if (slug === OPENCIV3_SLUG) {
    try {
      // Fresh wipe — write default windowed 1080p beside the exe.
      await ensureDefaultDisplaySettings(exe || gameDir);
    } catch (err) {
      console.warn("[openciv3] display override skipped:", err?.message || err);
    }
  }
  if (directDrawWrapper.needsDirectDrawWrapper(entry, slug)) {
    try {
      const dd = await directDrawWrapper.ensureForGame(gameDir, {
        slug,
        entry,
        exePath: exe || null,
      });
      if (!dd.ok && !dd.skipped) {
        console.warn("[directdraw] install-time wrapper failed:", dd.error);
      }
    } catch (err) {
      console.warn("[directdraw] install-time wrapper skipped:", err?.message || err);
    }
  }
  markInstalled(slug, { version: dl.version, exe, dir: gameDir, ...editionExtra });
  sendProgress({ phase: "done" });
  void reportInstall(slug);
  void telemetry.editionInstalled(editionInfoFor(slug, { version: dl?.version, ...editionExtra }));

  const postNote = await maybeOpenEditionPostInstallHandoff(entry, gameDir);
  return {
    status: "installed",
    version: dl.version,
    dir: gameDir,
    editionSlug: editionExtra.editionSlug,
    note: postNote || null,
  };
}

/**
 * Bethesda's DFInstall.zip is the complete freeware CD tree, not a portable
 * installed copy. The game itself is already present under DFCD/DAGGER; it
 * only needs the full-install Z.CFG that the original DOS installer would
 * have written. DOSBox mounts the FALL.EXE directory as C:, so both paths are
 * deliberately relative to that mount.
 */
/**
 * Bring an install we did not download up to the state we would have left it in.
 *
 * Every detection path — Locate, a known path, the registry, the drive scan —
 * converges on markInstalledFromExe, which recorded the game and set up mods
 * and nothing else. The download path also lays down the game-assets overlay,
 * writes the classic-DOS config, applies edition post-install and points
 * OpenMW-family engines at their data. So a player who brought their own copy
 * got a bare registration and none of the work that makes the game run well.
 *
 * The case that surfaced it: someone with Tyrian from GOG. That folder holds
 * the original DOS build and nothing else, so the launcher had only DOS
 * binaries to choose from, correctly wrapped one in DOSBox, and dropped them
 * at a DOS prompt — while our own package would have given them the native
 * engine over the same data.
 *
 * Only the steps that make sense for a folder we do not own. No extraction, no
 * unwrapping, no exe discovery — the exe is the one the player pointed at.
 * Each step is already a no-op for a game that does not configure it, so this
 * costs a few property reads for everything else.
 *
 * Never fatal. The copy is already registered and playable by this point;
 * failing here would take a working registration away over an optional extra.
 */
async function applyOwnedCopySetup(slug, entry, gameDir, exe) {
  if (!entry || !gameDir) return;
  try {
    if (entry.overlayUrl) {
      /*
       * Writes into a directory the player owns, which is the point for a
       * brought-your-own copy — it is how the locate-then-zip editions have
       * always worked. It adds and replaces our files; it never removes theirs.
       */
      sendProgress({ phase: "downloading", addon: "Game Assets", nextPackage: true });
      const overlayName = entry.overlayFileName || "overlay.zip";
      const overlayPath = path.join(app.getPath("temp"), "playbound-launcher", overlayName);
      await downloadTo(entry.overlayUrl, overlayPath);
      sendProgress({ phase: "extracting" });
      const overlayDir = resolveInsideGameDir(gameDir, entry.overlayDest || "");
      if (!overlayDir) throw new Error("Game-assets archive has an unsafe destination path");
      await fsp.mkdir(overlayDir, { recursive: true });
      await extractOverlayReplacing(overlayPath, overlayDir, { merge: Boolean(entry.overlayMerge) });
      await removeFileWithRetries(overlayPath);
      await flattenWadFiles(gameDir);
    }

    await prepareClassicDosInstall(entry, gameDir);
    await maybeApplyEditionPostInstall(entry, gameDir);
    await maybeConfigureOpenMw(gameDir);

    if (slug === OPENCIV3_SLUG) {
      await ensureDefaultDisplaySettings(exe || gameDir);
    }
  } catch (err) {
    console.warn(`[owned-copy] setup skipped for ${slug}:`, err?.message || err);
  }
}

async function processAddons(entry, gameDir, selectedAddons) {
  const addonReuse = require("./services/addonReuse");
  for (const addon of require("./services/installAddons").selectedAddons(entry, selectedAddons)) {
    sendProgress({ phase: "downloading", addon: addon.name, nextPackage: true });
    // `dest` places a file in a subfolder (mod loaders expect exact layouts);
    // omitted keeps the historical behaviour of dropping it in the game root.
    const targetDir = resolveInsideGameDir(gameDir, addon.dest || "");
    if (!targetDir) {
      throw new Error(`Addon "${addon.name || addon.id}" has an unsafe destination path`);
    }
    await fsp.mkdir(targetDir, { recursive: true });
    if (await addonReuse.reuseAddon(addon, gameDir, targetDir, installedGameDirs())) continue;
    const dest = path.join(targetDir, addon.fileName);
    await downloadTo(addon.url, dest);
    if (addon.sha256) await verifyChecksumSha256(dest, addon.sha256);
    if (addon.extract || addonReuse.canReuse(addon)) sendProgress({ phase: "extracting", addon: addon.name });
    if (addonReuse.canReuse(addon)) {
      await addonReuse.extractReusable(addon, dest, gameDir, targetDir, extractArchive);
      await fsp.rm(dest, { force: true });
    } else if (addon.extract) {
      await extractArchive(dest, targetDir);
      await fsp.rm(dest, { force: true });
    }
  }
}

/** Every folder a game or edition is installed in, for add-ons shared between them. */
function installedGameDirs() {
  const dirs = new Set();
  for (const record of Object.values(loadState())) {
    if (!record || typeof record !== "object") continue;
    for (const dir of [record.dir, ...listEditionEntries(record).map((edition) => edition.dir)]) {
      if (typeof dir === "string" && dir) dirs.add(dir);
    }
  }
  return [...dirs];
}

/**
 * Bring a modded edition's files and exe patch up to date, idempotently.
 *
 * Called both after install and again before every launch. The second call is
 * not redundant: these editions mod a Steam game in place, and Steam restores
 * the original executable on any update or file verification. Re-checking at
 * launch means the mods quietly repair themselves instead of the player
 * finding the multiplayer menu gone with no explanation.
 *
 * Every step is skipped when already satisfied, so the common case costs a few
 * fs.existsSync calls and one section-table read.
 *
 * @returns {Promise<{ changed: boolean, steps: string[] }>}
 */
async function ensureEditionMods(slug, entry, gameDir, exePath) {
  const spec = entry?.modLoader;
  /*
   * The file-placement loop below is kind-agnostic — download a file, drop it
   * at a destination inside the game folder, optionally unpack it. Only the
   * executable patching after it is Aurie's. Gating the whole function on
   * "aurie" meant no other install shape could reuse the placement half, which
   * is exactly what a RetroArch core needs: fetch the core, drop it in cores/.
   */
  if (!spec) return { changed: false, steps: [] };
  if (!gameDir || !exePath || !fs.existsSync(exePath)) {
    throw new Error("Game folder not found — reinstall the game.");
  }

  const steps = [];
  const files = Array.isArray(spec.files) ? spec.files : [];

  /*
   * A recipe can move a file between dests — YYToolkit went mods/Native ->
   * mods/Aurie once we learned native modules are mapped raw at process attach
   * and never run the Aurie module lifecycle, so the interface it registers
   * from mods/Aurie never appeared. Placement below is copy-only, so without
   * this an already-installed player keeps the old copy and loads the DLL
   * twice. Bounded to filenames and folders this same recipe declares, and
   * skips any pair the recipe actually wants, so it can only clean up after
   * itself.
   */
  const wanted = new Set(files.map((f) => `${f.dest || ""}|${f.fileName}`));
  const dests = [...new Set(files.map((f) => f.dest || ""))];
  for (const file of files) {
    if (file.extract) continue;
    for (const dest of dests) {
      if (dest === (file.dest || "") || wanted.has(`${dest}|${file.fileName}`)) continue;
      const staleDir = resolveInsideGameDir(gameDir, dest);
      if (!staleDir) continue;
      const stale = path.join(staleDir, file.fileName);
      if (!fs.existsSync(stale)) continue;
      await fsp.rm(stale, { force: true });
      steps.push(`removed stale ${file.fileName} from ${dest}`);
    }
  }

  for (const file of files) {
    const targetDir = resolveInsideGameDir(gameDir, file.dest || "");
    if (!targetDir) {
      throw new Error(`Mod file "${file.fileName}" has an unsafe destination path`);
    }
    // For archives the marker is what the archive unpacks to, so a completed
    // extraction is not repeated on every launch.
    const marker = path.join(targetDir, file.extract ? file.extractedMarker || file.fileName : file.fileName);
    const versionMarker = path.join(targetDir, `.${file.fileName}.pbversion`);
    let needsFetch = !fs.existsSync(marker) || Boolean(file.replace);
    if (!needsFetch && file.version) {
      let onDiskVersion = "";
      try {
        onDiskVersion = fs.existsSync(versionMarker)
          ? String(fs.readFileSync(versionMarker, "utf8")).trim()
          : "";
      } catch {
        onDiskVersion = "";
      }
      if (onDiskVersion !== String(file.version).trim()) needsFetch = true;
    }
    if (!needsFetch) continue;

    sendProgress({ phase: "downloading", addon: file.fileName });
    await fsp.mkdir(targetDir, { recursive: true });
    if (fs.existsSync(marker) && !file.extract) {
      await fsp.rm(marker, { force: true });
    }
    const dl = path.join(targetDir, file.fileName);
    await downloadTo(file.url, dl);
    if (file.extract && file.innerArchive) {
      sendProgress({ phase: "extracting", addon: file.fileName });
      await extractInnerArchive(dl, file.innerArchive, targetDir);
      await fsp.rm(dl, { force: true });
    } else if (file.extract) {
      sendProgress({ phase: "extracting", addon: file.fileName });
      await extractArchive(dl, targetDir);
      await fsp.rm(dl, { force: true });
    }
    if (file.version) {
      await fsp.writeFile(versionMarker, `${String(file.version).trim()}\n`, "utf8");
    }
    steps.push(`placed ${file.fileName}${file.version ? ` (${file.version})` : ""}`);
  }

  // Everything past here patches the game executable, which only Aurie does.
  // A RetroArch-style recipe is finished once its files are in place.
  if (spec.kind !== "aurie") return { changed: steps.length > 0, steps };

  if (!isAuriePatched(exePath)) {
    const patcherDir = resolveInsideGameDir(gameDir, spec.patcherDest || "");
    const nativeDir = resolveInsideGameDir(gameDir, spec.nativeDllDest || "");
    if (!patcherDir || !nativeDir) {
      throw new Error("Mod loader has an unsafe destination path");
    }
    const patcher = path.join(patcherDir, spec.patcherFileName);
    const nativeDll = path.join(nativeDir, spec.nativeDllFileName);
    if (!fs.existsSync(patcher) || !fs.existsSync(nativeDll)) {
      throw new Error("Mod loader files are missing — reinstall the edition.");
    }
    await waitForWritableExecutable(exePath, entry?.title || entry?.gameTitle);
    sendProgress({ phase: "installer-ready", addon: "Enabling mods" });
    await runAuriePatcher(patcher, exePath, nativeDll, "install");
    // Trust the executable, not the patcher's exit code.
    if (!isAuriePatched(exePath)) {
      throw new Error("Mod loader ran but the game executable is not patched.");
    }
    steps.push("patched executable");
  }

  return { changed: steps.length > 0, steps };
}

/**
 * Unpack one archive that sits inside a downloaded archive, and nothing else.
 *
 * Some upstreams only publish an installer bundle whose real payload is a
 * nested archive (SMAPI's internal/windows/install.dat is a zip of the files
 * its installer copies into the game folder). The outer archive goes to a
 * scratch folder beside the target, only the named inner archive is unpacked
 * into the target, and the scratch folder is always removed.
 */
async function extractInnerArchive(outerPath, innerArchive, targetDir) {
  const scratch = path.join(targetDir, `.pb-inner-${path.basename(outerPath)}`);
  await fsp.rm(scratch, { recursive: true, force: true });
  try {
    await extractArchive(outerPath, scratch);
    const inner = resolveInsideGameDir(scratch, innerArchive);
    if (!inner || !fs.existsSync(inner) || !fs.statSync(inner).isFile()) {
      throw new Error(`"${innerArchive}" is not in ${path.basename(outerPath)}`);
    }
    await extractArchive(inner, targetDir);
  } finally {
    await fsp.rm(scratch, { recursive: true, force: true });
  }
}

/**
 * Block until the game executable can be written, or give up with an
 * instruction the player can act on.
 *
 * AuriePatcher rewrites the executable in place and exits 5
 * (ERROR_ACCESS_DENIED) when it cannot, saying nothing about why. That is the
 * common case rather than an edge one: Steam's button for an unclaimed
 * free-to-play title reads "Play Game", so the click that installs the game
 * also launches it, and our installer poll notices the new executable while it
 * is still running. Writing *new* files into the game folder keeps working
 * throughout, which is why the mod payload lands and only the patch step
 * fails — a shape that reads as a permissions problem but is not one.
 *
 * Waiting rather than failing means the ordinary path (player alt-tabs out and
 * quits) needs nothing explained to them at all.
 */
async function waitForWritableExecutable(exePath, title, timeoutMs = 90_000) {
  if (!isExecutableLocked(exePath)) return;
  const name = title || path.basename(exePath);
  sendProgress({ phase: "installer-ready", addon: `Waiting for ${name} to close` });
  if (win && !win.isDestroyed()) {
    win.webContents.send("install-scan", {
      slug: null,
      phase: "waiting",
      message: `${name} is running — close it to finish enabling mods.`,
    });
  }
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 2000));
    if (!isExecutableLocked(exePath)) return;
  }
  throw new Error(
    `${name} is still running, so the mod loader can't modify it. Close the game, then press Install again.`
  );
}

/**
 * Quarm: drop latest eqw.dll into the client folder when a GitHub recipe
 * (or default CoastalRedwood repo) is available.
 */
/**
 * Give an OpenMW-family install the game data it has no way to find.
 *
 * TES3MP and OpenMW ship an engine and no game. Installed as-is they abort
 * with "No content file given" before opening a window, which reached the
 * player as PlayBound reporting the game "exited immediately after launch" —
 * a config problem dressed up as a driver problem.
 *
 * PlayBound does not ship Morrowind. This only writes the path to a copy the
 * player already owns, and does nothing when it cannot find one: a guessed
 * path produces the same silent abort with a new cause.
 */
/**
 * @returns {Promise<{ morrowindDataFound: boolean, openmwCfgWritten: boolean } | null>}
 *   null when this directory is not an OpenMW-family install.
 */
/**
 * Tell an OpenMW install about a Morrowind mod that was just extracted.
 *
 * OpenMW does not look in a folder for mods; it loads what openmw.cfg names. So
 * extracting a plugin is not installing it: without a `data=` line the engine
 * never sees the files and without `content=` it never loads them. This writes
 * both, in a block marked with the mod's slug so uninstall (and a reinstall)
 * can take exactly that block out again.
 *
 * Returns null when there is nothing to register — the base game is not an
 * OpenMW install, or the archive held no plugin — so the caller can leave the
 * mod installed but say so rather than pretend it will load.
 */
function registerOpenMwMod(baseGameSlug, modSlug, modDir) {
  return openMwPacks.register(ensureGameInstallRecord(loadState()[baseGameSlug]), modSlug, modDir);
}

/** Remove a mod's block from openmw.cfg. Best effort, like the rest of uninstall. */
async function unregisterOpenMwMod(cfgPath, modSlug) {
  try {
    const cfg = await fsp.readFile(cfgPath, "utf8");
    const next = openMwConfig.withoutModContent(cfg, modSlug);
    if (next !== cfg) await fsp.writeFile(cfgPath, next);
  } catch (err) {
    console.warn("OpenMW mod unregistration skipped:", err?.message || err);
  }
}

async function maybeConfigureOpenMw(gameDir) {
  try {
    if (!openMwConfig.isOpenMwInstall(gameDir, fs.existsSync)) return null;
    const cfgPath = path.join(gameDir, "openmw.cfg");
    const cfg = await fsp.readFile(cfgPath, "utf8");

    /*
     * Already pointed at Morrowind, but possibly by a build of this code that
     * wrote data= and content= and no fallback-archive= lines. That install
     * starts, loads the world, and renders every texture — menus included — as
     * a pink placeholder, because the textures live in the BSAs and OpenMW
     * only reads a BSA the config names. Repair it in place; the alternative
     * is telling the player to reinstall or to go and run the TES3MP wizard.
     */
    if (!openMwConfig.needsMorrowindData(cfg)) {
      for (const dir of openMwConfig.dataDirsIn(cfg)) {
        const missing = openMwConfig.missingArchives(cfg, dir, fs.existsSync);
        if (!missing.length) continue;
        await fsp.writeFile(cfgPath, openMwConfig.withMorrowindArchives(cfg, missing));
        console.log(`Registered Morrowind archives for ${path.basename(gameDir)}: ${missing.join(", ")}`);
        return { morrowindDataFound: true, openmwCfgWritten: true };
      }
      return { morrowindDataFound: true, openmwCfgWritten: false };
    }

    /*
     * Steam's own record first, then the usual GOG and retail shapes. Reusing
     * steamLibraryDirs means a copy on a second drive is found the same way a
     * Steam game's executable is, rather than by guessing that drive letter.
     */
    let steamRoots = [];
    try {
      steamRoots = steamLibraryDirs().map((lib) =>
        path.join(lib, "steamapps", "common", "Morrowind")
      );
    } catch {
      /* no Steam, or an unreadable library index — the other candidates stand */
    }
    const drives = ["C:\\", "D:\\", "E:\\"];
    const programFiles = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean);
    const found = openMwConfig.resolveMorrowindData(
      openMwConfig.morrowindDataCandidates({ extra: steamRoots, programFiles, drives }),
      fs.existsSync
    );
    if (!found) {
      console.warn("OpenMW install found no Morrowind data to point at:", gameDir);
      return { morrowindDataFound: false, openmwCfgWritten: false };
    }

    await fsp.writeFile(
      cfgPath,
      openMwConfig.withMorrowindData(cfg, found.dataDir, found.masters, found.archives)
    );
    console.log(
      `Pointed ${path.basename(gameDir)} at Morrowind data: ${found.dataDir}` +
        ` (${found.masters.length} master(s), ${found.archives.length} archive(s))`
    );
    return { morrowindDataFound: true, openmwCfgWritten: true };
  } catch (err) {
    // Never fail the install over this — the engine is installed either way,
    // and a player with the data elsewhere can still point it at their copy.
    console.warn("OpenMW data configuration skipped:", err?.message || err);
    return { morrowindDataFound: false, openmwCfgWritten: false };
  }
}

/**
 * Teach an OpenMW-family engine about pads newer than its bundled SDL.
 *
 * TES3MP carries SDL 2.0.12 (March 2020), which has never heard of a
 * DualSense (November 2020). Its client log says "Detected unusable
 * controller: DualSense Wireless Controller" while naming a pad it does know
 * as a game controller on the same machine — so the prompt to play with a
 * controller is answered yes, `enable controller` is set, and nothing moves.
 *
 * OpenMW reads gamecontrollerdb.txt from its user config directory on top of
 * the copy it ships, so the pad can be added without touching the install or
 * the engine's own database.
 */
async function maybeAddOpenMwControllerMappings() {
  try {
    const dir = path.join(app.getPath("documents"), "My Games", "OpenMW");
    if (!fs.existsSync(dir)) return;
    const dbPath = path.join(dir, "gamecontrollerdb.txt");
    const existing = fs.existsSync(dbPath) ? await fsp.readFile(dbPath, "utf8") : "";
    const missing = openMwConfig.missingControllerMappings(existing);
    if (!missing.length) return;
    await fsp.writeFile(dbPath, openMwConfig.withControllerMappings(existing, missing));
    console.log(`[openmw] added ${missing.length} controller mapping(s) to ${dbPath}`);
  } catch (err) {
    // A pad that stays unmapped is worse than the game not starting, so this
    // never throws — the engine still runs, just without that controller.
    console.warn("[openmw] controller mappings skipped:", err?.message || err);
  }
}

async function maybeApplyEditionPostInstall(entry, gameDir) {
  if (entry?.slug === "daggerfall") {
    if (entry.editionSlug === "daggerfall-online") await maybePrepareDaggerfallOnline();
    else await maybeRepairDaggerfallUnityInstall(entry.slug, { dir: gameDir }, entry.editionSlug);
    return;
  }
  if (!entry?.postInstallEqw && entry?.editionSlug !== "project-quarm") return;
  try {
    const repo = "CoastalRedwood/eqw_takp";
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { accept: "application/vnd.github+json", "user-agent": "playbound-launcher" },
    });
    if (!res.ok) return;
    const data = await res.json();
    const asset = (data.assets || []).find((a) => /\.dll$/i.test(a.name) || /eqw/i.test(a.name));
    const url = asset?.browser_download_url;
    if (!url) return;
    const destName = asset.name.toLowerCase().endsWith(".dll") ? asset.name : "eqw.dll";
    const dest = path.join(gameDir, destName === "eqw.dll" ? "eqw.dll" : destName);
    sendProgress({ phase: "downloading", addon: "eqw.dll" });
    await downloadTo(url, dest);
    if (destName.toLowerCase() !== "eqw.dll") {
      await fsp.copyFile(dest, path.join(gameDir, "eqw.dll")).catch(() => {});
    }
  } catch (err) {
    console.warn("eqw.dll post-install skipped:", err?.message || err);
  }

  if (
    entry?.slug === "wolfenstein-enemy-territory" ||
    entry?.slug === "wolfenstein" ||
    entry?.editionSlug === "et-legacy"
  ) {
    await maybeRepairWolfensteinEtInstall(entry.slug || "wolfenstein-enemy-territory", { dir: gameDir }, entry.editionSlug);
  }

  if (SOLARUS_REPAIR_SLUGS.has(entry?.slug)) {
    await maybeRepairZeldaMudoraInstall(entry.slug, { dir: gameDir });
  }

  await ensureD3dx9Runtime(entry?.slug, gameDir);
}

/** Place Microsoft's d3dx9_43.dll beside a game that needs it. Never blocks the game. */
async function ensureD3dx9Runtime(slug, gameDir) {
  const d3dx9 = require("./services/d3dx9Runtime");
  if (!d3dx9.needsD3dx9(slug, gameDir)) return;
  const workDir = path.join(app.getPath("temp"), "playbound-launcher", `d3dx9-${crypto.randomUUID()}`);
  try {
    const bin = sevenZipBinary();
    if (!bin) throw new Error("7-Zip is unavailable");
    registerDownloadHostFromUrl(d3dx9.REDIST_URL);
    sendProgress({ phase: "downloading", addon: "Microsoft DirectX 9 files" });
    await d3dx9.installD3dx9(gameDir, {
      workDir,
      download: (url, dest) => downloadTo(url, dest),
      extract: (archive, name, dir) =>
        new Promise((resolve, reject) => {
          const cp = spawn(bin, ["e", archive, name, `-o${dir}`, "-y"], { windowsHide: true });
          cp.on("error", reject);
          cp.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`7-Zip exited with ${code}`))));
        }),
    });
    console.log(`[d3dx9] installed ${d3dx9.DLL} for ${slug}`);
  } catch (err) {
    console.warn(`[d3dx9] skipped for ${slug}:`, err?.message || err);
  } finally {
    await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * DFO Online needs a complete Daggerfall ARENA2 folder and asks the player to
 * find one on first run. Build it from Bethesda's freeware release into a
 * PlayBound-managed folder, then record the path in the app's own config so it
 * opens ready to play. An existing choice the player made is never overwritten.
 */
async function maybePrepareDaggerfallOnline() {
  try {
    const dataRoot = path.join(gamesRoot(), "Daggerfall Game Files");
    let arena2 = path.join(dataRoot, "ARENA2");
    // The base game, when the player installed it first, already has complete data:
    // use that copy instead of downloading Bethesda's release a second time.
    let installedBase = null;
    try {
      const raw = loadState().daggerfall;
      for (const edition of raw && typeof raw === "object" ? listEditionEntries(raw) : []) {
        if (edition.editionSlug !== daggerfallBaseFirst.BASE_EDITION || !edition.dir) continue;
        installedBase = daggerfallBaseFirst.findCompleteArena2(fs, path, edition.dir, daggerfallData.missingArena2);
        if (installedBase) break;
      }
    } catch {
      installedBase = null;
    }
    if (installedBase) arena2 = installedBase;
    else await ensureDaggerfallFreewareData(arena2);

    const configDir = path.join(app.getPath("appData"), "Daggerfall JavaScript");
    const configFile = path.join(configDir, "config.json");
    let config = {};
    try {
      config = JSON.parse(await fsp.readFile(configFile, "utf8")) || {};
    } catch {
      config = {};
    }
    const saved = typeof config.arena2Path === "string" ? config.arena2Path : "";
    if (saved && daggerfallData.missingArena2(fs, saved)?.length === 0) return;
    await fsp.mkdir(configDir, { recursive: true });
    await fsp.writeFile(configFile, JSON.stringify({ ...config, arena2Path: arena2 }, null, 2), "utf8");
  } catch (err) {
    throw new Error(`Daggerfall Online game-data setup failed: ${err?.message || err}`);
  }
}

/**
 * Make `destDir` a complete Daggerfall ARENA2 folder from Bethesda's freeware
 * release, fetched from Bethesda's own server. See services/daggerfallData.js.
 */
async function ensureDaggerfallFreewareData(destDir) {
  if (daggerfallData.missingArena2(fs, destDir)?.length === 0) return destDir;
  registerDownloadHostFromUrl(daggerfallData.BETHESDA_FREEWARE_URL);
  await daggerfallData.installFreewareArena2(destDir, {
    fs,
    path,
    tmpdir: app.getPath("temp"),
    download: (url, to) => downloadTo(url, to),
    extractArchive: (zip, to) => extract7z(zip, to),
    // Bethesda's 1.07.213 update is a DOS program, so it runs in the managed DOSBox.
    patch: async (dest, patchExe, fallExe) => {
      let dosBoxBin = managedDosBox.findManagedDosBoxBinary();
      if (!dosBoxBin) {
        if (typeof sendProgress === "function") sendProgress({ phase: "dosbox", message: "Downloading DOSBox…" });
        const outcome = await managedDosBox.ensureManagedDosBox();
        dosBoxBin = outcome?.ok ? outcome.dosBoxBin : null;
      }
      if (!dosBoxBin) throw new Error("DOSBox is not available");
      await daggerfallData.applyDaggerfallPatch(dest, patchExe, fallExe, {
        fs,
        path,
        tmpdir: app.getPath("temp"),
        dosBoxBinary: dosBoxBin,
        spawn,
      });
    },
    progress: (p) => {
      if (typeof sendProgress === "function") sendProgress(p);
    },
  });
  return destDir;
}

/**
 * Daggerfall Unity base game files & settings configuration:
 * Ensures ARENA2 game data (ARCH3D.BSA, BLOCKS.BSA, etc.) is present in arena2/ and GameFiles/ARENA2,
 * auto-downloads official curated DaggerfallGameFiles.zip if missing, and ensures
 * PortableAppdata/settings.ini points MyDaggerfallPath to the game directory.
 */
async function maybeRepairDaggerfallUnityInstall(slug, info, edSlug) {
  // Only the Daggerfall Unity builds need this; DFO Online and the DOS edition manage their own data.
  if (slug !== "daggerfall" || edSlug === "classic-dos" || edSlug === "daggerfall-online") return;
  const gameDir = info?.dir || (info?.exe ? path.dirname(info.exe) : null);
  if (!gameDir || !fs.existsSync(gameDir)) return;

  try {
    const arena2Dir = path.join(gameDir, "arena2");
    const windowsStreamingArena2 = path.join(
      gameDir,
      "DaggerfallUnity_Data",
      "StreamingAssets",
      "GameFiles",
      "ARENA2"
    );
    // The macOS build keeps the same folder inside the app bundle.
    const macStreamingArena2 = (() => {
      try {
        for (const name of fs.readdirSync(gameDir)) {
          if (!/\.app$/i.test(name)) continue;
          const candidate = path.join(gameDir, name, "Contents", "Resources", "Data", "StreamingAssets", "GameFiles", "ARENA2");
          if (fs.existsSync(path.dirname(candidate))) return candidate;
        }
      } catch {
        /* no bundle */
      }
      return null;
    })();
    const streamingArena2 =
      !fs.existsSync(path.join(gameDir, "DaggerfallUnity_Data")) && macStreamingArena2
        ? macStreamingArena2
        : windowsStreamingArena2;

    const hasCompleteArena2 = (dir) =>
      fs.existsSync(dir) &&
      fs.existsSync(path.join(dir, "ARCH3D.BSA")) &&
      fs.existsSync(path.join(dir, "BLOCKS.BSA"));

    if (!hasCompleteArena2(arena2Dir) && !hasCompleteArena2(streamingArena2)) {
      // First choice: the Daggerfall Unity project's own patched game-files zip.
      const url = "https://www.dropbox.com/s/rlkfnjknu32afe4/DaggerfallGameFiles.zip?dl=1";
      const tempZip = path.join(app.getPath("temp"), "df_files_" + Date.now() + ".zip");
      try {
        if (typeof sendProgress === "function") {
          sendProgress({ phase: "downloading", addon: "Daggerfall Base Game Data" });
        }
        await downloadTo(url, tempZip);
        if (typeof sendProgress === "function") {
          sendProgress({ phase: "extracting", addon: "Daggerfall Base Game Data" });
        }
        await fsp.mkdir(arena2Dir, { recursive: true });
        const bin = sevenZipBinary();
        if (bin) {
          await extract7z(tempZip, gameDir, (pct) => {
            if (typeof sendProgress === "function") {
              sendProgress({ phase: "extracting", addon: "Daggerfall Base Game Data", pct });
            }
          });
        }
      } catch (err) {
        console.warn("[dfu-repair] community game-files zip unavailable:", err?.message || err);
      } finally {
        await fsp.rm(tempZip, { force: true }).catch(() => {});
      }
    }

    // Fallback: build the data from Bethesda's own freeware download.
    if (!hasCompleteArena2(arena2Dir) && !hasCompleteArena2(streamingArena2)) {
      const target = fs.existsSync(path.dirname(streamingArena2)) ? streamingArena2 : arena2Dir;
      await ensureDaggerfallFreewareData(target);
    }

    if (hasCompleteArena2(arena2Dir) && fs.existsSync(streamingArena2)) {
      for (const bsa of ["ARCH3D.BSA", "FALL.SND", "WOODS.WLD"]) {
        const src = path.join(arena2Dir, bsa);
        const dst = path.join(streamingArena2, bsa);
        if (fs.existsSync(src) && !fs.existsSync(dst)) {
          await fsp.copyFile(src, dst).catch(() => {});
        }
      }
    }

    const iniPath = path.join(gameDir, "PortableAppdata", "settings.ini");
    if (fs.existsSync(iniPath)) {
      const iniContent = await fsp.readFile(iniPath, "utf8").catch(() => "");
      if (/MyDaggerfallPath\s*=\s*(?:\r?\n|$)/.test(iniContent)) {
        const updated = iniContent.replace(
          /MyDaggerfallPath\s*=\s*(?:\r?\n|$)/,
          `MyDaggerfallPath = ${gameDir}\r\n`
        );
        await fsp.writeFile(iniPath, updated, "utf8").catch(() => {});
      }
    }
  } catch (err) {
    console.warn("[dfu-repair] Skipped:", err?.message || err);
  }
}

/**
 * Post-install hand-off for editions that still need a manual patch step.
 *
 * This used to throw the player out to Discord in the middle of installing,
 * including for any edition whose slug happened to be project-quarm even when
 * the recipe asked for no such thing. Being bounced into a chat app by an
 * install reads as the install going wrong, so the folder is opened and the
 * remaining step is stated in the launcher instead. The Discord link is still
 * on the edition page for whoever wants it.
 */
async function maybeOpenEditionPostInstallHandoff(entry, gameDir) {
  if (!entry?.postInstallDiscord) return null;
  if (gameDir && fs.existsSync(gameDir)) {
    try {
      await shell.openPath(gameDir);
    } catch {
      /* ignore */
    }
  }
  return "Base client installed. Add the latest patch from the edition's Discord #server-files to the opened folder before logging in.";
}

/**
 * P99-style: user picks an existing Titanium client folder, we copy it into
 * the edition dir, then merge an overlay zip (P99Files) without wiping assets.
 */
async function installLocatedNsis(slug, entry, editionExtra, sourceDir) {
  if (process.platform !== "win32" || slug !== "deus-ex-goty-edition" || editionExtra.editionSlug !== "gmdx") {
    throw new Error("This installer is only available for the Windows GMDX edition.");
  }
  const url = await resolveGmdxDownload();
  const downloadPath = path.join(app.getPath("temp"), "playbound-launcher", "GMDX-AE-1.2_Lite.exe");
  sendProgress({ phase: "resolving" });
  await downloadResilientArtifact({
    slug,
    artifactId: "deus-ex-goty-edition--gmdx--1.2--GMDX-AE-1.2_Lite.exe",
    version: "GMDX AE 1.2 Lite",
    directUrl: url,
    dest: downloadPath,
  });
  await verifyGmdxInstaller(downloadPath);

  const gameDir = editionInstallDir(slug, editionExtra.editionSlug);
  // The NSIS /D switch must be last and unquoted, even when the path has spaces.
  sendProgress({ phase: "extracting" });
  await fsp.rm(gameDir, { recursive: true, force: true });
  await fsp.mkdir(path.dirname(gameDir), { recursive: true });
  await fsp.cp(sourceDir, gameDir, { recursive: true });
  try {
    await new Promise((resolve, reject) => {
      const child = spawn(downloadPath, ["/S", `/D=${gameDir}`], { windowsHide: true, stdio: "ignore" });
      child.once("error", reject);
      child.once("exit", (code) => code === 0 ? resolve() : reject(new Error(`GMDX installer exited with code ${code}`)));
    });
    const exe = path.join(gameDir, "System", "GMDX_AE.exe");
    if (!fs.existsSync(exe)) throw new Error("GMDX installer finished, but System/GMDX_AE.exe was not created.");
    const version = entry.versionLabel || "GMDX AE 1.2 Lite";
    markInstalled(slug, { version, exe, dir: gameDir, ...editionExtra });
    sendProgress({ phase: "done" });
    void reportInstall(slug);
    void telemetry.editionInstalled(editionInfoFor(slug, { version, ...editionExtra }));
    return { status: "installed", version, dir: gameDir, editionSlug: editionExtra.editionSlug };
  } finally {
    await removeFileWithRetries(downloadPath).catch(() => {});
  }
}

/** Fetch one overlay package of an edition and check it against its published or pinned MD5. */
async function downloadOverlayStep(slug, entry, editionExtra, step, index) {
  let overlay;
  let resolveDirectUrl;
  if (step.url) {
    overlay = { url: step.url, name: step.fileName || "overlay.zip", version: entry.versionLabel || "located+overlay" };
    const moddb = require("./services/moddbDownload");
    if (moddb.isModdbFilePage(step.url)) {
      // A pinned package has an independent identity even when the publisher
      // is unavailable. Legacy recipes still need the page for their hash.
      if (step.fileName && /^[a-f0-9]{32}$/i.test(step.checksumMd5 || "")) {
        resolveDirectUrl = async () => {
          const resolved = await moddb.resolveModdbDownload(step.url);
          if (resolved.md5 && resolved.md5.toLowerCase() !== step.checksumMd5.toLowerCase()) {
            throw new Error("The ModDB package checksum changed. Check for an updated edition before retrying.");
          }
          return resolved.url;
        };
      } else {
        const resolved = await moddb.resolveModdbDownload(step.url);
        overlay.name = resolved.filename || overlay.name;
        overlay.md5 = resolved.md5;
        resolveDirectUrl = async () => resolved.url;
      }
    }
  } else {
    overlay = await resolveDownload(entry);
  }

  sendProgress({ phase: "resolving" });
  const baseName = path.basename(step.fileName || overlay.name || "overlay.zip");
  const fileName = index ? `${index}-${baseName}` : baseName;
  const downloadPath = path.join(app.getPath("temp"), "playbound-launcher", fileName);
  // Extra packages get their own id: the plain slug would resolve to the main one's mirrors.
  const edition = editionExtra.editionSlug || DEFAULT_EDITION_SLUG;
  const mainId = entry.editionId ? `${slug}--${edition}--${overlay.version || "unknown"}--${fileName}` : null;
  await downloadResilientArtifact({
    slug,
    artifactId: index ? `${slug}--${edition}--extra-${index}--${fileName}` : mainId,
    version: overlay.version,
    directUrl: overlay.url,
    resolveDirectUrl,
    packageName: baseName,
    dest: downloadPath,
    verifyPackage: step.checksumMd5 || overlay.md5
      ? () => verifyChecksumMd5(downloadPath, step.checksumMd5 || overlay.md5)
      : undefined,
  });
  return { step, overlay, downloadPath };
}

async function installLocateThenZip(slug, entry, editionExtra, selectedAddons) {
  const gameDir =
    editionExtra.editionSlug && editionExtra.editionSlug !== DEFAULT_EDITION_SLUG
      ? editionInstallDir(slug, editionExtra.editionSlug)
      : path.join(gamesRoot(), slug);
  const baseExeHint =
    (slug === "arma-cold-war-assault-remastered" ? exeHintFor(entry) : entry.baseExeHint) ||
    (/eqgame/i.test(entry.exeHint) ? "eqgame" : entry.exeHint) ||
    "eqgame";
  const overlayPackages = require("./services/overlayPackages");
  // A recipe that names its base root also needs an untouched one: another
  // edition's copy can hold that mod's replacement DLLs.
  const needsBaseRoot = entry.baseRootDirs || entry.baseRootFiles;
  const baseRoot = (dir) => overlayPackages.findBaseRoot(dir, entry.baseRootDirs, entry.baseRootFiles);
  const isEditionCopy = (dir) => needsBaseRoot && pathUnderRoot(dir, path.join(gamesRoot(), slug)) &&
    !pathUnderRoot(dir, editionInstallDir(slug, DEFAULT_EDITION_SLUG));
  const hasRequiredBaseDirs = (dir) =>
    !Array.isArray(entry.baseCopySubdirs) || entry.baseCopySubdirs.every((name) => {
      const required = resolveInsideGameDir(dir, name);
      return required && fs.existsSync(required) && fs.statSync(required).isDirectory();
    });
  const hasBaseRoot = (dir) => baseRoot(dir) === dir;

  let sourceDir = null;
  const state = loadState();
  const gameRecord = state[slug];
  if (gameRecord) {
    const candidates = [
      gameRecord.editions?.[DEFAULT_EDITION_SLUG]?.dir,
      gameRecord.dir,
      gameRecord.exe ? path.dirname(gameRecord.exe) : null,
      ...(listEditionEntries(gameRecord)
        .filter((e) => e.editionSlug !== editionExtra?.editionSlug)
        .map((e) => e.dir)),
    ].filter(Boolean);

    for (const located of candidates) {
      if (isEditionCopy(located)) continue;
      const cand = baseRoot(located) || located;
      if (path.resolve(cand) === path.resolve(gameDir)) continue;
      if (fs.existsSync(cand)) {
        if (hasBaseRoot(cand) && hasRequiredBaseDirs(cand) && findExecutable(cand, baseExeHint)) {
          sourceDir = cand;
          break;
        }
        try {
          const nested = fs
            .readdirSync(cand, { withFileTypes: true })
            .filter((d) => d.isDirectory())
            .map((d) => path.join(cand, d.name))
            .find((dir) => hasBaseRoot(dir) && hasRequiredBaseDirs(dir) && Boolean(findExecutable(dir, baseExeHint)));
          if (nested) {
            sourceDir = nested;
            break;
          }
        } catch {
          /* ignore */
        }
      }
    }
  }

  if (!sourceDir) {
    // If the base game is already installed at a known location on disk (GOG Galaxy, GOG Games, Steam, etc.),
    // automatically use it for one-click install without prompting the player for a folder.
    const baseEntry = catalogEntry(slug) || entry;
    const knownExe =
      findKnownExecutable(baseEntry) ||
      (baseEntry !== entry ? findKnownExecutable(entry) : null);
    if (knownExe && fs.existsSync(knownExe) && !isEditionCopy(knownExe)) {
      const parentDir = path.dirname(knownExe);
      const grandParent = path.dirname(parentDir);
      if (needsBaseRoot) {
        sourceDir = baseRoot(parentDir);
      } else if (
        path.basename(parentDir).toLowerCase() === "system" &&
        fs.existsSync(grandParent) &&
        hasRequiredBaseDirs(grandParent) && findExecutable(grandParent, baseExeHint)
      ) {
        sourceDir = grandParent;
      } else if (hasRequiredBaseDirs(parentDir) && findExecutable(parentDir, baseExeHint)) {
        sourceDir = parentDir;
      } else if (hasRequiredBaseDirs(grandParent) && findExecutable(grandParent, baseExeHint)) {
        sourceDir = grandParent;
      }
    }
  }

  if (!sourceDir) {
    const result = await dialog.showOpenDialog(win || undefined, {
      title: `Select the existing ${entry.title || slug} folder (${baseExeHint})`,
      properties: ["openDirectory"],
    });
    if (result.canceled || !result.filePaths?.[0]) {
      if (slug === "arma-cold-war-assault-remastered") return { status: "cancelled", note: "Select your installed GOG or Steam Remastered folder when you are ready." };
      const wiki = [entry?.editionLinks?.wiki, entry?.note].find(
        (link) => typeof link === "string" && link.startsWith("http")
      ) || (/eqgame/i.test(baseExeHint) ? "https://wiki.project1999.com/" : null);
      if (wiki) await safeOpenExternal(wiki).catch(() => {});
      return {
        status: "cancelled",
        note: `Select the legal base-game folder containing ${baseExeHint}, then try Install again.`,
      };
    }
    sourceDir = result.filePaths[0];
    if (needsBaseRoot) {
      sourceDir = baseRoot(sourceDir);
      if (!sourceDir) {
        throw new Error(`That folder is not a complete ${entry.title || slug} install. Pick the folder that contains ${[...(entry.baseRootDirs || []), ...(entry.baseRootFiles || [])].join(" and ")}.`);
      }
    }
  }

  if (!findExecutable(sourceDir, baseExeHint)) {
    // Allow picking a parent; search one level down.
    const nested = fs
      .readdirSync(sourceDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => path.join(sourceDir, d.name))
      .find((dir) => hasRequiredBaseDirs(dir) && Boolean(findExecutable(dir, baseExeHint)));
    if (nested) sourceDir = nested;
    else {
      throw new Error(`That folder does not contain ${baseExeHint}. Pick the installed base-game folder.`);
    }
  }

  if (needsBaseRoot && (!hasBaseRoot(sourceDir) || isEditionCopy(sourceDir) ||
      pathUnderRoot(sourceDir, gameDir) || pathUnderRoot(gameDir, sourceDir))) {
    throw new Error("Choose a complete original installation in a separate folder from the edition.");
  }

  if (!hasRequiredBaseDirs(sourceDir)) {
    throw new Error(`The owned base-game folder is missing ${entry.baseCopySubdirs.join(", ")}. Locate a complete installation and retry.`);
  }

  if (entry.kind === "locate-then-nsis" && slug === "deus-ex-goty-edition") {
    return installLocatedNsis(slug, entry, editionExtra, sourceDir);
  }

  if (slug === "arma-cold-war-assault-remastered") {
    sourceDir = require("./services/armaCwr").remasteredRoot({ dir: sourceDir });
  }

  // Some editions pin a direct overlay URL (for example P99), while others
  // track an upstream GitHub release (for example OpenMOHAA). Download every
  // payload before copying the base game so a bad release configuration does
  // not leave behind a large, incomplete install.
  const overlaySteps = overlayPackages.overlaySteps(entry);
  if (!overlaySteps[0].url && !entry.repo) {
    throw new Error("No overlay download source configured for this edition.");
  }
  const downloads = [];
  try {
    for (const [index, step] of overlaySteps.entries()) {
      downloads.push(await downloadOverlayStep(slug, entry, editionExtra, step, index));
    }
  } catch (err) {
    for (const { downloadPath: file } of downloads) await removeFileWithRetries(file).catch(() => {});
    throw err;
  }
  const { overlay, downloadPath } = downloads[0];
  if (slug === "arma-cold-war-assault-remastered") {
    sendProgress({ phase: "extracting" });
    const info = await require("./services/armaCwrInstall").installCwrEdition({
      sourceDir, gameDir, edition: editionExtra.editionSlug,
      extractOverlay: (destination) => extractArchive(downloadPath, destination),
    });
    await removeFileWithRetries(downloadPath);
    const version = entry.versionLabel || overlay.version;
    markInstalled(slug, { ...info, ...editionExtra, version, connectArgs: entry.connectArgs });
    sendProgress({ phase: "done" });
    void reportInstall(slug);
    void telemetry.editionInstalled(editionInfoFor(slug, { version, ...editionExtra }));
    return { status: "installed", version, dir: gameDir, editionSlug: editionExtra.editionSlug };
  }
  // Add-ons can be many large downloads. Finish them all in their own folder,
  // so a dropped connection leaves an existing install as it was.
  const addonsDir = `${gameDir}.playbound-addons`;
  const hasAddons = require("./services/installAddons").selectedAddons(entry, selectedAddons).length > 0;
  if (hasAddons) {
    await fsp.rm(addonsDir, { recursive: true, force: true });
    try {
      await fsp.mkdir(addonsDir, { recursive: true });
      await processAddons(entry, addonsDir, selectedAddons);
    } catch (err) {
      await fsp.rm(addonsDir, { recursive: true, force: true }).catch(() => {});
      for (const { downloadPath: file } of downloads) await removeFileWithRetries(file).catch(() => {});
      throw err;
    }
  }
  sendProgress({ phase: "extracting" });
  // Portable overlays can be built beside the old edition. Installers such as
  // NSIS may record absolute paths and must run in their final location.
  const validatedEdition = entry.expectedPaths?.length &&
    editionExtra.editionSlug && editionExtra.editionSlug !== DEFAULT_EDITION_SLUG;
  const stageCopy = validatedEdition && entry.kind === "locate-then-zip";
  async function prepareCopy(gameDir) {
    if (!stageCopy) await fsp.rm(gameDir, { recursive: true, force: true });
    await fsp.mkdir(path.dirname(gameDir), { recursive: true });
    if (Array.isArray(entry.baseCopySubdirs) && entry.baseCopySubdirs.length) {
      await fsp.mkdir(gameDir, { recursive: true });
      for (const subdir of entry.baseCopySubdirs) {
        const source = resolveInsideGameDir(sourceDir, subdir);
        const target = resolveInsideGameDir(gameDir, subdir);
        if (!source || !target || !fs.existsSync(source) || !fs.statSync(source).isDirectory()) {
          throw new Error(`The owned base-game folder is missing ${subdir}. Locate a complete installation and retry.`);
        }
        await fsp.cp(source, target, { recursive: true });
      }
    } else {
      // The source can be another edition's copy. Its add-ons are not the base game.
      const isBaseFile = require("./services/addonReuse").baseFileFilter(sourceDir);
      await fsp.cp(sourceDir, gameDir, { recursive: true, filter: isBaseFile });
    }
    // Merge overlays into the copied base game tree (do not delete gameDir).
    // Some overlays are game mods rather than root-level engine files. RimWorld
    // Together's release archive contains About/ and a version directory; it
    // belongs under Mods/<mod name>, not beside the RimWorld executable.
    try {
      for (const { step, downloadPath: file } of downloads) {
        const overlayDest = resolveInsideGameDir(gameDir, step.dest);
        if (!overlayDest) throw new Error("Edition overlay has an unsafe destination path");
        await overlayPackages.applyOverlayPackage({
          file,
          destDir: overlayDest,
          installerName: step.installerName,
          runInstaller: overlayPackages.installerRunner(entry, step),
          extractArchive,
          sevenZip: sevenZipBinary(),
          onPercent: (pct) => sendProgress({ phase: "extracting", pct }),
        });
      }
      if (hasAddons) await require("./services/addonReuse").mergeInto(addonsDir, gameDir);
      overlayPackages.assertExpectedPaths(gameDir, entry.expectedPaths, { requireContent: Boolean(entry.baseRootFiles) });
    } catch (err) {
      // Our own half-made copy. Left behind, a later scan would take it for an installed game.
      await fsp.rm(gameDir, { recursive: true, force: true }).catch(() => {});
      throw err;
    }

    // If the base game was copied flat into gameDir, but the overlay archive had
    // a GAME/ subfolder (e.g. Expanding Fronts), merge gameDir/GAME into gameDir.
    const targetExeHint = entry.exeHint || baseExeHint;
    const nestedGame = [path.join(gameDir, "GAME"), path.join(gameDir, "Game")].find(
      (p) => fs.existsSync(p) && fs.statSync(p).isDirectory()
    );
    if (nestedGame) {
      const items = await fsp.readdir(nestedGame);
      for (const item of items) {
        const src = path.join(nestedGame, item);
        const dst = path.join(gameDir, item);
        await fsp.cp(src, dst, { recursive: true, force: true });
      }
      await fsp.rm(nestedGame, { recursive: true, force: true }).catch(() => {});
    }

    if (
      slug === "star-wars-galactic-battlegrounds-saga" &&
      !fs.existsSync(path.join(gameDir, "Data", "interfac.drs"))
    ) {
      throw new Error(
        "Expanding Fronts is missing the base game's Data\\interfac.drs. Re-locate a complete Galactic Battlegrounds Saga Game folder, then reinstall this edition."
      );
    }

    let exe =
      findExecutable(gameDir, exeHintFor(entry)) ||
      findExecutable(gameDir, targetExeHint) ||
      findExecutable(gameDir, baseExeHint);
    if (!exe) throw new Error(`Install copied, but neither ${targetExeHint} nor ${baseExeHint} was found.`);
    if (slug === "soldier-of-fortune-platinum-edition" && editionExtra.editionSlug === "openmerc") {
      const openMercExe = path.join(gameDir, "openMerc.exe");
      if (!fs.existsSync(openMercExe) || !fs.existsSync(path.join(gameDir, "base", "pak0.pak"))) {
        throw new Error("OpenMerc needs both openMerc.exe and the original SoF base/pak0.pak. Reinstall the edition from your complete GOG game folder.");
      }
      exe = openMercExe;
    }
    if (slug === "f-e-a-r-platinum" && editionExtra.editionSlug === "fear-evo-combat-evolved") {
      for (const required of ["FEAR-EVO.exe", "FEARMP.exe", "rtxmod18.archcfg"]) {
        if (!fs.existsSync(path.join(gameDir, required))) {
          throw new Error(`FEAR EVO overlay is incomplete: ${required} is missing.`);
        }
      }
      if (!fs.existsSync(path.join(gameDir, "rtxmod18_User"))) {
        throw new Error("FEAR EVO overlay is incomplete: rtxmod18_User is missing.");
      }
      exe = path.join(gameDir, "FEAR-EVO.exe");
    }

    return exe;
  }

  let stagingDir;
  let exe;
  try {
    if (stageCopy) {
      await fsp.mkdir(path.dirname(gameDir), { recursive: true });
      stagingDir = await fsp.mkdtemp(gameDir + ".playbound-staging-");
    }
    exe = validatedEdition && entry.kind === "locate-then-nsis" && needsBaseRoot
      ? await overlayPackages.replaceInPlace(gameDir, prepareCopy)
      : await prepareCopy(stagingDir || gameDir);
    if (stagingDir) {
      const relativeExe = path.relative(stagingDir, exe);
      await promoteStagingDir(stagingDir, gameDir, null, { preserveEditionData: true });
      exe = path.join(gameDir, relativeExe);
    }
  } finally {
    if (stagingDir) await fsp.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
    if (hasAddons) await fsp.rm(addonsDir, { recursive: true, force: true }).catch(() => {});
    for (const { downloadPath: file } of downloads) await removeFileWithRetries(file).catch(() => {});
  }

  markSteamCopy(entry.fixes, findExecutable(sourceDir, baseExeHint), findExecutable(gameDir, baseExeHint));

  const version = entry.versionLabel || overlay.version || "located+overlay";
  markInstalled(slug, {
    version,
    exe,
    dir: gameDir,
    ...editionExtra,
    connectArgs:
      editionExtra.connectArgs ||
      entry.connectArgs ||
      (/eqgame/i.test(baseExeHint) ? ["patchme"] : undefined),
  });
  sendProgress({ phase: "done" });
  void reportInstall(slug);
  void telemetry.editionInstalled(editionInfoFor(slug, { version, ...editionExtra }));
  return {
    status: "installed",
    version,
    dir: gameDir,
    editionSlug: editionExtra.editionSlug,
  };
}

/** What a store record needs to be matched to this catalog entry. */
function storeMatchContext(entry) {
  return {
    steamAppId: steamAppIdFor(entry) || steamAppIdForEntry(entry) || null,
    storeFolderNames: catalogFixes.storeFolderNames(fixesForEntry(entry)),
  };
}

/**
 * The game as Steam, Epic, GOG or EA recorded installing it.
 *
 * The last step of the Add to Library scan, for the games whose recipe names
 * no executable: most store titles we list (GOG classics, free-to-play
 * clients). Their stores already wrote down the folder, and Epic and GOG the
 * exact file, so nothing needs guessing. See services/catalogStoreMatch.js
 * for how strict the title match is.
 */
async function findInStoreInventory(entry, { uninstallRows } = {}) {
  if (process.platform !== "win32" || !entry) return null;
  try {
    const rows = uninstallRows || await listUninstallRegistryDump();
    const drives = await require("./services/discoverStoreGames").windowsStoreRoots();
    const roots = require("./services/installationRoots").standardInstallationRoots({ drives });
    const ctx = storeMatchContext(entry);
    const records = require("./services/storeInventory").readStoreInventory({
      steamRoots: steamLibraryDirs(),
      epicManifestRoots: roots.epicManifestRoots,
      gameRoots: roots.gameRoots,
      uninstallRows: rows,
      gogProducts: new Set([entry.gogPresenceId]),
      findExecutable: (dir) => findExecutable(dir, exeHintFor(entry)),
      accept: (record) => storeRecordMatchesEntry(entry, record, ctx),
    });
    for (const record of records) {
      if (!record?.exe || isUninstallerExe(record.exe)) continue;
      rememberLocatedRoot(record.exe);
      if (isAllowedExecutablePath(record.exe)) return record.exe;
    }
  } catch (err) {
    console.warn(`[store-inventory] ${entry.slug}:`, err?.message || err);
  }
  return null;
}

async function pickArcadeFile(slug, entry, filter, cartridgeOnly) {
  if (cartridgeOnly) stopExeScan(slug);
  const result = await dialog.showOpenDialog(win, {
    title: `Locate ${entry.title} - ${filter.name}`,
    filters: cartridgeOnly ? [filter] : [{ name: "Game files", extensions: [...filter.extensions, "exe"] }, filter],
    properties: ["openFile"],
  });
  const file = result.filePaths[0];
  if (result.canceled || !file) return { status: "cancelled" };
  if (!cartridgeOnly && /\.exe$/i.test(file)) return markInstalledFromExe(slug, entry, file, "located");
  require("./services/arcadeContent").validateSelection(slug, file);
  rememberLocatedRoot(file);
  markInstalled(slug, { version: "located", exe: file, dir: path.dirname(file), importedExisting: true,
    editionSlug: DEFAULT_EDITION_SLUG });
  void syncAllInstalledGames({ force: true });
  return { status: "installed", exe: file, version: "located", editionSlug: DEFAULT_EDITION_SLUG };
}

/**
 * Add to Library on this PC: scan for the game, then ask for its folder.
 *
 * `scanOnly` stops after the scan and answers `{ status: "not-found" }`, so
 * the page can offer its own choices (select the folder, or keep it in the
 * account library without an install). `skipScan` goes straight to the
 * folder picker for a player who already chose that.
 *
 * The folder comes first because players know where a game lives, not which
 * of its executables is the game. findExecutable picks the binary inside it
 * the same way a fresh install does; only when nothing in that folder looks
 * like the game does the file picker open, starting in that folder.
 */
async function locateGameExecutable(slug, opts = {}) {
  stopExeScan(slug);
  const entry = (await ensureCatalogEntry(slug)) || catalogEntry(slug);
  if (!entry) throw new Error(`Unknown game: ${slug}`);

  if (sourceBuilds.applies(slug,entry)) {
    if (opts.scanOnly) return {status:"not-found"};
    const selected=await dialog.showOpenDialog(win,{title:"Locate your compiled "+entry.title+" project folder",
      properties:["openDirectory"],buttonLabel:"Use this build"});
    if(selected.canceled || !selected.filePaths.length) return {status:"cancelled"};
    const located=await sourceBuilds.locate(slug,selected.filePaths[0]);
    rememberLocatedRoot(located.exe);
    markInstalled(slug,{...located,version:"source-build",importedExisting:true,editionSlug:DEFAULT_EDITION_SLUG});
    void syncAllInstalledGames({force:true});
    return {status:"installed",exe:located.exe,version:"source-build",editionSlug:DEFAULT_EDITION_SLUG};
  }
  if (baseballNine.applies(slug,entry)) {
    const file=await baseballNine.discover(app,shell);
    if(file) return markInstalledFromExe(slug,entry,file,"google-play-game");
    if(opts.scanOnly) return {status:"not-found"};
    if(!app.getApplicationNameForProtocol(baseballNine.uri)) throw new Error("Install Google Play Games on PC first.");
    const result=await dialog.showOpenDialog(win,{title:"Select the Baseball 9 shortcut created by Google Play Games",
      properties:["openFile"],filters:[{name:"Game shortcut",extensions:["url","lnk"]}]});
    if(result.canceled || !result.filePaths.length) return {status:"cancelled"};
    if(!await baseballNine.valid(result.filePaths[0],shell)) throw new Error("Choose the Baseball 9 game shortcut created by Google Play Games.");
    return markInstalledFromExe(slug,entry,result.filePaths[0],"google-play-game");
  }
  if (slug === "starcraft" && starcraftLutris.applies(entry)) {
    const found = await starcraftLutris.discover();
    if (found) return markInstalledFromExe(slug, {...entry, editionSlug: DEFAULT_EDITION_SLUG}, found.exe, "lutris");
    if (opts?.scanOnly) return {status:"not-found"};
    throw new Error("Open the native Linux version of Lutris. Install StarCraft in its Battle.net prefix using the default game folder, then try Locate again.");
  }
  if (!opts?.skipScan) {
    const known = findKnownExecutable(entry) || await discoverPostInstallerExecutable(entry);
    if (known) {
      return markInstalledFromExe(slug, entry, known, "located");
    }
    if (opts?.scanOnly) return { status: "not-found" };
  }

  // Let the owner select the archive directly. A generic folder scan could
  // otherwise choose an unrelated utility in the same directory.
  const arcade = require("./services/arcadeContent");
  const filter = process.platform === "win32" && arcade.locateFilter(slug);
  if (filter) return pickArcadeFile(slug, entry, filter, false);

  const folder = await dialog.showOpenDialog(win, {
    title: `Select the ${entry.title} game folder`,
    buttonLabel: "Select Folder",
    properties: ["openDirectory"],
  });
  if (folder.canceled || folder.filePaths.length === 0) return { status: "cancelled" };
  const gameDir = folder.filePaths[0];
  let inFolder = null;
  if (process.platform === "darwin" && gameDir.endsWith(".app")) inFolder = gameDir;
  else {
    try { inFolder = findExecutable(gameDir, exeHintFor(entry)); } catch { inFolder = null; }
  }
  if (inFolder) {
    rememberLocatedRoot(inFolder);
    return markInstalledFromExe(slug, entry, inFolder, "located");
  }

  const result = await dialog.showOpenDialog(win, {
    defaultPath: gameDir,
    title:
      process.platform === "darwin"
        ? `Locate ${entry.title}`
        : `Locate ${entry.title} executable`,
    filters:
      process.platform === "darwin"
        ? [
            { name: "Applications", extensions: ["app"] },
            { name: "Java / binaries", extensions: ["jar", "*"] },
            { name: "All Files", extensions: ["*"] },
          ]
        : [
            {
              name: "Executables",
              extensions: ["exe", "cmd", "bat", "jar"],
            },
          ],
    properties:
      process.platform === "darwin"
        ? ["openFile", "treatPackageAsDirectory"]
        : ["openFile"],
  });
  if (result.canceled || result.filePaths.length === 0) return { status: "cancelled" };

  let exe = result.filePaths[0];
  // If the user opened an .app package as a directory and picked Contents/..., climb to .app.
  if (process.platform === "darwin" && !exe.endsWith(".app")) {
    const parts = exe.split(path.sep);
    const appIdx = parts.findIndex((p) => p.endsWith(".app"));
    if (appIdx >= 0) {
      exe = parts.slice(0, appIdx + 1).join(path.sep);
    }
  }
  rememberLocatedRoot(exe);
  return markInstalledFromExe(slug, entry, exe, "located");
}

async function addCustomGameExecutable(customTitle = null) {
  const result = await dialog.showOpenDialog(win, {
    title:
      process.platform === "darwin"
        ? "Select Game Application"
        : "Select Game Executable",
    filters:
      process.platform === "darwin"
        ? [
            { name: "Applications", extensions: ["app"] },
            { name: "Java / binaries", extensions: ["jar", "*"] },
            { name: "All Files", extensions: ["*"] },
          ]
        : process.platform === "linux" ? [{ name: "Game or AppImage", extensions: ["*"] }] : [{ name: "Executables", extensions: ["exe", "cmd", "bat", "jar"] }],
    properties:
      process.platform === "darwin"
        ? ["openFile", "treatPackageAsDirectory"]
        : ["openFile"],
  });
  if (result.canceled || result.filePaths.length === 0) return { status: "cancelled" };

  let exe = result.filePaths[0];
  if (process.platform === "darwin" && !exe.endsWith(".app")) {
    const parts = exe.split(path.sep);
    const appIdx = parts.findIndex((p) => p.endsWith(".app"));
    if (appIdx >= 0) {
      exe = parts.slice(0, appIdx + 1).join(path.sep);
    }
  }

  // Same reason as Locate: a custom game is a folder someone chose, and it is
  // almost never inside the default install directory.
  rememberLocatedRoot(exe);

  const baseName = path.basename(exe, path.extname(exe));
  const rawTitle =
    customTitle ||
    baseName
      .replace(/[-_]+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .trim() ||
    "Custom Game";
  const state = loadState();
  const equivalent = Object.values(state).find(game => game?.custom && game.exe && normalizeFsPath(game.exe) === normalizeFsPath(exe));
  if (equivalent) return { status: "installed", slug: equivalent.slug, title: equivalent.title, exe, dir: equivalent.dir };
  const slug = "custom-local-" + require("node:crypto").randomUUID();
  const dir = path.dirname(exe);

  const game = {
    slug,
    title: rawTitle,
    exe,
    dir,
    custom: true,
    version: "local",
    installedAt: new Date().toISOString(),
    editionSlug: "default",
    editionName: "Custom",
    editions: {
      default: {
        exe,
        dir,
        editionSlug: "default",
        editionName: "Custom",
        installedAt: new Date().toISOString(),
      },
    },
  };
  state[slug] = game;
  saveState(state);
  notifyInstallDetected(slug);
  scheduleQuietLibrarySyncRetry();
  return { status: "installed", slug, title: rawTitle, exe, dir };
}

async function runWindowsElevatedInstaller(installerPath, gameDir) {
  if (process.platform !== "win32") throw new Error("This patch installer runs on Windows only.");
  const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;
  const script = `$ErrorActionPreference = 'Stop'; $p = Start-Process -FilePath ${quote(installerPath)} -WorkingDirectory ${quote(gameDir)} -Verb RunAs -Wait -PassThru; if ($p.ExitCode -ne 0) { exit $p.ExitCode }`;
  const encoded = Buffer.from(script, "utf16le").toString("base64");
  await new Promise((resolve, reject) => {
    const child = spawn("powershell.exe", ["-NoProfile", "-EncodedCommand", encoded], {
      windowsHide: true,
      stdio: "ignore",
    });
    child.on("error", reject);
    child.on("exit", (code) => code === 0
      ? resolve()
      : reject(new Error(`Patch installer was cancelled or exited with code ${code}.`)));
  });
}

/*
 * VPForums sign-in, once per player. Install on a VPForums table opens this
 * window by itself when the player is not signed in; it closes on its own the
 * moment VPForums sets a member cookie, and the install carries on. The
 * session lives in its own partition and is never shared with PlayBound's
 * pages. PlayBound never sees the password: the player types it into
 * VPForums' own page.
 */
let vpforumsSignInPromise = null;
function openVpforumsSignIn() {
  if (vpforumsSignInPromise) return vpforumsSignInPromise;
  const vpf = require("./services/vpforumsDownload");
  const ses = session.fromPartition(vpf.PARTITION);
  vpforumsSignInPromise = new Promise((resolve, reject) => {
    const signInWin = new BrowserWindow({
      width: 560,
      height: 760,
      parent: win && !win.isDestroyed() ? win : undefined,
      // Without "Remember me" the forum's login ends when the launcher closes.
      title: "Sign in to VPForums to download tables — free account; tick “Remember me” to stay signed in",
      autoHideMenuBar: true,
      backgroundColor: "#0c0a12",
      webPreferences: { partition: vpf.PARTITION, contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearInterval(poll);
      vpforumsSignInPromise = null;
      if (!signInWin.isDestroyed()) signInWin.close();
      ok ? resolve() : reject(new Error("VPForums sign-in was closed before it finished."));
    };
    /*
     * Signed in = the page VPForums shows has a sign-out link. Not the
     * member_id cookie alone: the forum sets that only when "Remember me" is
     * ticked, so a player who left it unticked would sign in and the window
     * would never close.
     */
    const poll = setInterval(async () => {
      try {
        if (vpf.isSignedIn(await ses.cookies.get({ url: `https://${vpf.HOST}` }))) return finish(true);
        if (signInWin.isDestroyed() || signInWin.webContents.isLoading()) return;
        const out = await signInWin.webContents.executeJavaScript(
          `Boolean(document.querySelector('a[href*="do=logout"]'))`,
          true
        );
        if (out) finish(true);
      } catch { /* keep polling */ }
    }, 1000);
    // Links that leave VPForums (its footer, ads) open in the real browser.
    signInWin.webContents.setWindowOpenHandler(({ url }) => {
      void safeOpenExternal(url).catch(() => {});
      return { action: "deny" };
    });
    signInWin.on("closed", () => finish(false));
    void signInWin.loadURL(`https://${vpf.HOST}/index.php?app=core&module=global&section=login`);
  });
  return vpforumsSignInPromise;
}

async function resolveModDownloadSigningIn(install) {
  try {
    return await resolveModDownload(install);
  } catch (err) {
    if (err?.code !== "VPFORUMS_SIGNIN_REQUIRED") throw err;
    sendProgress({ phase: "signin", addon: "Sign in to VPForums to download this table…" });
    await openVpforumsSignIn();
    return resolveModDownload(install);
  }
}

const jk2 = require("./services/jk2");

async function installOutcast(pack, install, override) {
  if (process.platform !== "win32") throw Error("This Jedi Outcast installer requires Windows.");
  const baseGame=loadState()[jk2.base];
  const game=jk2.locate(baseGame?.editions?.official || baseGame?.editions?.base || baseGame,override);
  return withOutcastZip(pack,async zip=>{
    const files=await jk2.place(pack,game,zip,sevenZipBinary());
    return recordOutcastMod(pack,install,files);
  });
}

async function withOutcastZip(pack,apply) {
  const temp=await fsp.mkdtemp(path.join(app.getPath("temp"),"pb-jkhub-"));
  const zip=path.join(temp,pack.filename);
  try {
    const cached=await jk2.localArchive(pack,app.getPath("downloads"));
    if (!cached) {
      sendProgress({phase:"downloading",received:0,total:pack.bytes});
      await require("./services/jkHubDownload")(pack,zip,sendProgress);
    }
    sendProgress({phase:"extracting"});
    return await apply(cached || zip);
  } finally {
    await fsp.rm(temp,{recursive:true,force:true}).catch(()=>{});
  }
}

async function recordOutcastMod(pack,install,files) {
    const {slug}=pack;
    const version=pack.sha256.slice(0,12), installationId=crypto.randomUUID();
    try {
      const state=loadState();
      state.__mods__ ??= {};
      state.__mods__[slug]={...files,baseGameSlug:jk2.base,version,title:install.title,
        installedAt:new Date().toISOString(),installationId};
      saveState(state);
    } catch(err) {
      await jk2.remove(pack,files);
      throw err;
    }
    void reportModInstallTelemetry(slug);
    await syncLibrary(slug,"install",version,{kind:"mod",baseGameSlug:jk2.base,installationId}).catch(()=>{});
    sendProgress({phase:"done"});
    return {status:"installed",version,dir:files.dir,baseGameSlug:jk2.base,exe:null,portable:false};
}

const modQueueJobs = new Map();

/**
 * Place a mod as a task in the install queue, the way games install.
 *
 * Mod downloads used to run beside the queue with no task of their own, so
 * their progress events carried no title, the queue popover had nothing to
 * show or cancel, and a download running alongside a game install wrote its
 * bytes into the game's progress. As a queued task a mod gets the same status
 * bar, popover card, Cancel button and download meter as a game.
 *
 * Only the file placement is queued. A base game install that a mod needs
 * goes through installGame first, outside this task, so the two never wait
 * on each other.
 */
function placeModFiles(slug, install, baseDirOverride) {
  const key = String(slug || "");
  const existing = modQueueJobs.get(key);
  if (existing) return existing;
  const title = install?.title || slug;
  const abortController = new AbortController();
  const blocker = activeInstallTask || installQueue[installQueue.length - 1] || null;
  const task = {
    id: `mod:${key}`,
    slug: key,
    pulseEligible: true,
    baseGameSlug: install.baseGameSlug,
    editionSlug: null,
    title,
    coverImage: install?.coverImage || null,
    status: blocker ? "queued" : "active",
    phase: blocker ? "queued" : "resolving",
    received: 0,
    total: 0,
    pct: 0,
    addon: null,
    message: blocker ? `Queued — waiting for ${blocker.title || "current install"} to finish…` : `Installing ${title}…`,
    startedAt: Date.now(),
    cancelled: false,
    abortController,
  };
  let releaseQueue;
  task.finished = new Promise((resolve) => { releaseQueue = resolve; });
  task.releaseQueue = () => releaseQueue();
  installQueue.push(task);
  broadcastInstallQueue();
  const waitFor = installQueueTail;
  installQueueTail = task.finished;

  const leave = () => {
    if (activeInstallTask === task) {
      activeInstallTask = null;
      activeDownloadSignal = null;
    }
    const idx = installQueue.indexOf(task);
    if (idx >= 0) installQueue.splice(idx, 1);
    task.releaseQueue();
    broadcastInstallQueue();
  };

  const job = (async () => {
    if (blocker) {
      sendProgress({
        phase: "queued", slug: key, title,
        message: `${title} is queued — waiting for ${blocker.title || "current install"} to finish…`,
      });
    }
    await Promise.race([waitFor, task.finished]);
    if(blocker) await waitBetweenInstalls(task);
    while (activeInstallTask && activeInstallTask !== task && !task.cancelled) {
      await Promise.race([activeInstallTask.finished, task.finished]);
    }
    if (task.cancelled) {
      leave();
      const err = new Error("Install cancelled");
      err.code = "INSTALL_CANCELLED";
      throw err;
    }
    task.status = "active";
    task.phase = "resolving";
    task.message = `Installing ${title}…`;
    activeInstallTask = task;
    activeDownloadSignal = abortController.signal;
    broadcastInstallQueue();
    sendProgress({ phase: "resolving", slug: key, title, message: `Installing ${title}…` });
    try {
      const result = await placeModFilesInner(slug, install, baseDirOverride);
      task.status = "completed";
      task.phase = "done";
      if (result?.status === "installed" && activeInstallTask === task && !task.cancelled) {
        sendProgress({ phase: "done", slug: key, title });
      }
      return result;
    } catch (err) {
      const cancelled = task.cancelled || String(err?.message || "").includes("Download cancelled");
      if (cancelled) err.code = err.code || "INSTALL_CANCELLED";
      task.status = cancelled ? "cancelled" : "error";
      task.phase = cancelled ? "cancelled" : "error";
      task.message = err?.message || String(err);
      if (!cancelled) sendProgress({ phase: "error", slug: key, title, message: err?.message || String(err) });
      throw err;
    } finally {
      leave();
    }
  })().finally(() => {
    if (modQueueJobs.get(key) === job) modQueueJobs.delete(key);
    leave();
  });
  modQueueJobs.set(key, job);
  return job;
}

async function placeModFilesInner(slug, install, baseDirOverride) {
  const pack = slug.startsWith("jk2-") && jk2.recipe(slug,install);
  if(pack) return installOutcast(pack,install,baseDirOverride);
  if(install.baseGameSlug==="star-wars-jedi-knight-ii" && /^https:\/\/jkhub\.org\//i.test(install.url||""))
    throw Error("Update PlayBound for this JKHub package.");
  const modLaunchConfig = require("./services/modLaunchConfig").validateLaunchConfig(install.launchConfig);
  const dl = await resolveModDownloadSigningIn(install);
  let targetDir = resolveModTargetDir(
    install.baseGameSlug,
    install.installRelativePath,
    baseDirOverride,
    slug,
    fixesForEntry(catalogEntry(install.baseGameSlug))
  );
  // Full portable clients (OpenRA-style) install beside other PlayBound games.
  const portable = !modLaunchConfig && /winportable/i.test(dl.name || "");
  if (portable) {
    targetDir = path.join(gamesRoot(), slug);
  }
  if (!targetDir) {
    throw new Error("Base game folder not found — install the game first or choose its folder.");
  }
  const previousInstall = loadState().__mods__?.[slug];
  if (previousInstall?.rollback && (!previousInstall.rollback.accepted || previousInstall.rollback.needsReview)) {
    throw new Error(previousInstall.rollback.needsReview
      ? "Review the previous mod update backup before updating again."
      : "Launch the game to verify the previous mod update before updating again.");
  }
  await fsp.mkdir(targetDir, { recursive: true });
  const downloadPath = path.join(app.getPath("temp"), "playbound-launcher", "mods", dl.name);
  // A MediaFire source page resolves to a short-lived, checksum-pinned CDN
  // URL. Register only that validated archive host before downloading.
  registerDownloadHostFromUrl(dl.url);
  await downloadTo(dl.url, downloadPath, 3, dl.headers || null, dl.size || install.approxBytes || 0, slug);
  // ModDB publishes an MD5 for every file; refuse a download that doesn't match.
  if (dl.md5) await verifyChecksumMd5(downloadPath, dl.md5);
  if (install.archiveSha256 && !install.installerFile) {
    if (!/^[a-f0-9]{64}$/i.test(install.archiveSha256)) throw new Error("Mod archive checksum is invalid.");
    await verifyChecksumSha256(downloadPath, install.archiveSha256);
  }

  if (install.installerFile) {
    if (!/^[a-z0-9._-]+\.exe$/i.test(install.installerFile) ||
        !/^[a-f0-9]{64}$/i.test(install.archiveSha256 || "")) {
      throw new Error("Patch installer is missing a safe filename or checksum.");
    }
    const stagingRoot = path.join(app.getPath("temp"), "playbound-launcher", "mod-installers");
    await fsp.mkdir(stagingRoot, { recursive: true });
    const stagingDir = await fsp.mkdtemp(path.join(stagingRoot, `${slug}-`));
    try {
      await verifyChecksumSha256(downloadPath, install.archiveSha256);
      sendProgress({ phase: "extracting" });
      if (/\.7z$/i.test(dl.name)) await extract7z(downloadPath, stagingDir);
      else if (/\.zip$/i.test(dl.name)) await extractZip(downloadPath, stagingDir);
      else throw new Error("Patch installer archive must be a .7z or .zip file.");
      const installer = findNamedPortableExe(stagingDir, install.installerFile);
      if (!installer) throw new Error(`Patch archive does not contain ${install.installerFile}.`);
      sendProgress({ phase: "installer-ready", addon: "Finish the widescreen patch installer…" });
      await runWindowsElevatedInstaller(installer, targetDir);
      const state = loadState();
      if (!state.__mods__ || typeof state.__mods__ !== "object") state.__mods__ = {};
      state.__mods__[slug] = {
        title: install.title || slug, version: dl.version, dir: targetDir,
        baseGameSlug: install.baseGameSlug, installedAt: new Date().toISOString(),
        installationId: crypto.randomUUID(),
        installerManagedExternally: true,
        launchConfig: modLaunchConfig,
      };
      saveState(state);
      void reportModInstallTelemetry(slug);
      await syncLibrary(slug, "install", dl.version, {
        kind: "mod", baseGameSlug: install.baseGameSlug,
        installationId: state.__mods__[slug].installationId,
      }).catch(() => {});
      sendProgress({ phase: "done" });
      return { status: "installed", version: dl.version, dir: targetDir, baseGameSlug: install.baseGameSlug };
    } finally {
      await fsp.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
      await removeFileWithRetries(downloadPath).catch(() => {});
    }
  }

  /**
   * Files this mod replaced, and where the originals were parked.
   *
   * Some mods are not additive — a controller config, for example, overwrites
   * a file the game shipped. Without a copy of the original, uninstalling
   * would leave the game permanently modded. Recorded in state so uninstall
   * can put things back.
   *
   * Only the single-file path backs up today. Doing the same for archives
   * means enumerating the zip before extracting to learn which paths it will
   * clobber, which is a bigger change than any current mod needs — zip mods
   * behave exactly as they did before.
   */
  const backups = [];
  const written = [];
  let modFileStamps = null;
  let modRollback = null;

  /**
   * Decided by the file itself, not by downloadKind.
   *
   * downloadKind only offers github-zip / direct-zip / external, so a mod that
   * ships a single loose file — a controller config, say — had to be marked as
   * a zip kind and was then handed to Expand-Archive, which cannot extract a
   * non-archive and failed. Existing mods still route to extraction because
   * their assets really are .zip files; anything else is now copied into place.
   */
  const isArchive = /\.(zip|7z|dmg|pkg|tar\.gz|tgz|tar\.xz)$/i.test(dl.name);
  if (isArchive && !/\.jar$/i.test(dl.name)) {
    sendProgress({ phase: "extracting" });
    if (/\.(zip|7z)$/i.test(dl.name)) {
      // Unpacked aside first, so an update can leave a player's edited files alone.
      const unpacked = await fsp.mkdtemp(path.join(app.getPath("temp"), "playbound-mod-"));
      try {
        await extractArchive(downloadPath, unpacked);
        if (dl.sourceArchiveRoot) {
          require("./services/githubModSource").normalizeGithubModSource(unpacked, dl.sourceArchiveRoot);
        }
        const installedMod = loadState().__mods__?.[slug];
        const previousTarget = installedMod?.fileStampRoot || installedMod?.openmw?.dir || installedMod?.dir;
        // Older FlightGear records point to the add-on nested below the extraction root.
        const sameTarget = previousTarget && (path.relative(targetDir, previousTarget) === "" ||
          (!installedMod.fileStampRoot && install.baseGameSlug === "flightgear" && pathUnderRoot(previousTarget, targetDir)));
        const previousRecord = sameTarget ? installedMod : null;
        const previous = previousRecord?.fileStamps;
        // Party, manual and automatic updates use the same ownership and recovery checks.
        if (previous) modRollback = takeModRollback(slug, unpacked, targetDir, previousRecord, dl.version);
        try {
          modFileStamps = mergeModFiles(unpacked, targetDir, previous || null);
        } catch (err) {
          if (modRollback) {
            // A partial merge can race with a player's own edits. Keep both the
            // backup and its state record if restoration cannot finish safely.
            let restored = false;
            try {
              restored = restoreModFiles(modRollback, targetDir).preserved === 0;
            } catch (restoreError) {
              console.warn(`[mod-update] ${slug}: backup retained:`, restoreError?.message || restoreError);
            }
            if (restored) {
              const recoveryState = loadState();
              if (recoveryState.__mods__?.[slug]) {
                delete recoveryState.__mods__[slug].rollback;
                saveState(recoveryState);
              }
              fs.rmSync(modRollback.dir, { recursive: true, force: true });
            }
            else {
              const recoveryState = loadState();
              if (recoveryState.__mods__?.[slug]) {
                recoveryState.__mods__[slug].rollback = { ...modRollback, interrupted: true, needsReview: true };
                saveState(recoveryState);
              }
            }
          }
          throw err;
        }
      } finally {
        await fsp.rm(unpacked, { recursive: true, force: true }).catch(() => {});
      }
    } else {
      await extractArchive(downloadPath, targetDir);
    }
  } else {
    sendProgress({ phase: "extracting" });
    const dest = path.join(targetDir, path.basename(dl.name));
    if (fs.existsSync(dest)) {
      const backupPath = `${dest}.playbound-backup`;
      // Never overwrite an existing backup: reinstalling the mod would
      // otherwise replace the pristine original with the modded copy.
      if (!fs.existsSync(backupPath)) {
        await fsp.copyFile(dest, backupPath);
      }
      backups.push({ path: dest, backup: backupPath });
    } else {
      // Nothing was there, so the mod added this file and uninstall should
      // take it away again.
      written.push(dest);
    }
    await fsp.copyFile(downloadPath, dest);
  }
  await removeFileWithRetries(downloadPath);

  const exe = modLaunchConfig ? null : findExecutable(targetDir, null);
  // Validate the installed data before recording a successful install.
  require("./services/modLaunchConfig").resolveModLaunch({
    launchConfig: modLaunchConfig, dir: targetDir, baseGameSlug: install.baseGameSlug,
  });

  let installedDir = targetDir;
  if (install.baseGameSlug === "flightgear" && !isFlightGearAircraftMod(install.installRelativePath)) {
    const addonDir = findDirContainingFile(targetDir, "addon-main.nas");
    if (addonDir) installedDir = addonDir;
  }

  // Morrowind runs on OpenMW, which only loads what openmw.cfg names.
  const openmw = registerOpenMwMod(install.baseGameSlug, slug, targetDir);

  const state = loadState();
  if (!state.__mods__ || typeof state.__mods__ !== "object") state.__mods__ = {};
  const staleRollback = state.__mods__[slug]?.rollback?.dir;
  if (staleRollback && staleRollback !== modRollback?.dir) fs.rm(staleRollback, { recursive: true, force: true }, () => {});
  state.__mods__[slug] = {
    launchConfig: modLaunchConfig,
    title: install.title || slug,
    version: dl.version,
    dir: installedDir,
    ...(openmw ? { openmw: { cfg: openmw.cfgPath, dir: targetDir, plugins: openmw.plugins } } : {}),
    baseGameSlug: install.baseGameSlug,
    installedAt: new Date().toISOString(),
    installationId: crypto.randomUUID(),
    ...(exe ? { exe } : {}),
    ...(portable ? { portable: true } : {}),
    ...(backups.length > 0 ? { backups } : {}),
    ...(written.length > 0 ? { written } : {}),
    ...(modFileStamps ? { fileStamps: modFileStamps, fileStampRoot: targetDir } : {}),
    ...(modRollback ? { rollback: modRollback } : {}),
  };
  saveState(state);
  void reportModInstallTelemetry(slug);
  await syncLibrary(slug, "install", dl.version, {
    kind: "mod",
    baseGameSlug: install.baseGameSlug,
    installationId: state.__mods__[slug].installationId,
  }).catch(() => {});
  sendProgress({ phase: "done" });
  return {
    status: "installed",
    version: dl.version,
    dir: installedDir,
    baseGameSlug: install.baseGameSlug,
    exe: exe || null,
    portable,
  };
}

async function installMod(slug, baseDirOverride, edition) {
  const key = String(slug || "");
  const existing = modInstallJobs.get(key);
  if (existing) return existing;

  const job = installModInner(slug, baseDirOverride, edition)
    .catch((err) => {
      if (err?.code !== "INSTALL_CANCELLED") reportInstallFailed(slug, null, err, "install-mod");
      throw err;
    })
    .finally(() => {
      if (modInstallJobs.get(key) === job) modInstallJobs.delete(key);
    });
  modInstallJobs.set(key, job);
  return job;
}

async function installModInner(slug, baseDirOverride, edition) {
  sendProgress({ phase: "resolving" });
  const install = await fetchModInstall(slug);

  if (install.downloadKind === "external") {
    await safeOpenExternal(install.url || `${getApiBase()}/mods/${slug}`, {
      campaign: "launcher_mod_website",
      content: slug,
    });
    return { status: "external", url: install.url || null };
  }

  // A managed pack stays on its installed engine. Resolve the directory
  // from trusted local state, never from a path supplied by a web link.
  const localState = loadState();
  const record = ensureGameInstallRecord(localState[install.baseGameSlug]);
  const engines = Object.values(record.editions).filter(e => e?.dir && !e.pending &&
    openMwConfig.isOpenMwInstall(e.dir, fs.existsSync));
  if (engines.length && install.installRelativePath === "mods/" + slug) {
    const prior = localState.__mods__?.[slug]?.openmw;
    const chosen = edition || (prior ? openMwPacks.engineFor(record, prior.dir, slug)?.editionSlug
      : baseDirOverride ? engines.find(e=>sameFsPath(e.dir,baseDirOverride))?.editionSlug : record.editionSlug);
    const target = engines.find(e=>e.editionSlug === chosen);
    if (!target || (prior && !sameFsPath(prior.cfg,path.join(target.dir,"openmw.cfg"))))
      throw Error("Choose the matching installed engine in Manage before installing this mod.");
    if (activeLaunches.has(install.baseGameSlug) || isAnyImageRunning(process.platform === "win32" ? ["openmw.exe","openmw-launcher.exe"] : ["openmw","openmw-launcher"]))
      throw Error("Close OpenMW and its setup window before installing mods.");
    baseDirOverride = target.dir;
  }

  // OpenRA-style portable clients ship their own engine — no base game required.
  const portableAsset = !install.launchConfig && /winportable/i.test(String(install.assetPattern || ""));
  if (portableAsset && !baseDirOverride) {
    return placeModFiles(slug, install, null);
  }

  const userDataMod = modUsesUserDataFolder(install.baseGameSlug, install.installRelativePath, fixesForEntry(catalogEntry(install.baseGameSlug)));
  let targetDir = resolveModTargetDir(
    install.baseGameSlug,
    install.installRelativePath,
    baseDirOverride,
    slug,
    fixesForEntry(catalogEntry(install.baseGameSlug))
  );
  const baseReady = isBaseGameReady(install.baseGameSlug) || Boolean(baseDirOverride && fs.existsSync(baseDirOverride));

  if (!targetDir || (!baseReady && !userDataMod && !baseDirOverride)) {
    const settings = loadSettings();
    settings.pendingModSlug = slug;
    settings.pendingModBaseSlug = install.baseGameSlug;
    saveSettings(settings);
    let baseResult;
    try {
      await ensureCatalogEntry(install.baseGameSlug);
      sendProgress({ phase: "installing-base" });
      baseResult = await installGame(install.baseGameSlug);
    } catch (error) {
      clearPendingMod(slug);
      throw error;
    }
    if (baseResult.status === "installed") {
      if (!clearPendingMod(slug)) return { status: "waiting-base", baseGameSlug: install.baseGameSlug };
      return placeModFiles(slug, install, null);
    }
    if (baseResult.status === "installer-opened") {
      return { status: "waiting-base", baseGameSlug: install.baseGameSlug };
    }
    /*
     * A base game PlayBound cannot install itself (StarCraft from Battle.net,
     * a Steam or GOG title) comes back "external": its store or installer page
     * is open. That is the base install under way, not a failure. The mod is
     * left pending and maybeResumePendingMod places it once the base game is
     * detected. This used to throw, reporting BASE_GAME_INSTALL_FAILED for a
     * hand-off that had worked.
     */
    if (baseResult.status === "external") {
      return { status: "waiting-base", baseGameSlug: install.baseGameSlug, external: true };
    }
    clearPendingMod(slug);
    if (baseResult.status === "cancelled") return baseResult;
    throw new Error("Couldn't install the base game first.");
  }

  return placeModFiles(slug, install, baseDirOverride);
}

/**
 * Outer safety net so every launch failure is reported, not just the ones
 * playGameInner already knows how to classify. Anything thrown before
 * reaching (or outside) its try/catch — a corrupted settings read, a future
 * code path that forgets to call telemetry itself — still gets a
 * launch_failed event instead of silently rejecting the IPC call.
 * playGameInner tags errors it already reported so this doesn't double them.
 */
async function playGame(slug, join = null, editionSlug = null, opts = null) {
  telemetry.note("play_requested", slug, editionSlug);
  editionSlug = require("./services/editionAliases").currentEditionSlug(slug, editionSlug);
  // Refuse before the failure cleanup: an existing session must not be altered.
  const finishStarting = saveOperationGuard.beginLaunch(slug);
  try {
    const local = loadState()[slug];
    const meta = catalogEntry(slug);
    if(meta?.multiPassExclusive || local?.multiPassExclusive) {
      const access=await launcherJson("/api/multi-pass/access?game="+encodeURIComponent(slug));
      if (!access?.allowed) throw Error(access?.error||"Connect to verify game access.");
    }
    experience.prepare?.(slug,editionSlug||local?.editionSlug,local,meta);
    if(experience.prefs().curtain){
      const edKey=editionSlug||local?.editionSlug;
      const {launchArtwork,editionForDisplay,artworkUrl}=require("./services/launchArtwork");
      const ed=editionForDisplay(meta,edKey);
      const partyId=join?.partyId||opts?.partyId;
      const artChoices=launchArtwork(meta,local,edKey,resolveMediaUrl);
      const art=ed?.linkedArt||(!edKey||["official","default","__base__"].includes(edKey)?meta?.linkedArt:null);
      experience.send({slug,phase:"preparing",title:meta?.title||local?.title||slug,
        art:artChoices[0]||null,artChoices,logo:artworkUrl(art?.logo,resolveMediaUrl),
        scene:art?.scene ? artworkUrl(art.wide,resolveMediaUrl) : null,edition:ed?.name||ed?.editionName||local?.editions?.[edKey]?.editionName||edKey,
        party:Boolean(partyId),partyId});
    }
    const result = await playGameInner(slug, join, editionSlug, opts);
    if(result?.status!=="launched") experience.send({slug,phase:"dismiss"});
    else if(!activeLaunches.has(slug)) experience.send({slug,phase:"handoff"});
    if (result?.status === "launched") {
      try {
        const game = loadState()[slug];
        const edition = result.editionSlug || editionSlug || game?.editionSlug || DEFAULT_EDITION_SLUG;
        const settings = loadSettings();
        require("./services/launchRecovery").recordSuccess(settings, {
          slug, editionSlug: edition, version: game?.editions?.[edition]?.version || game?.version,
        });
        saveSettings(settings);
      } catch { /* Recovery bookkeeping must never fail a successful launch. */ }
    }
    return result;
  } catch (err) {
    experience.send({slug,phase:"dismiss"});
    require("./services/openborSession").restore(slug);
    undoPlayConfigs(slug, editionSlug);
    gamepadBridge.deactivatePlayBoundControls();
    notifyPlayBoundControlsState(false);
    if (!err || !err.__launchFailedReported) {
      try {
        void telemetry.launchFailed({
          ...editionInfoFor(slug, { editionSlug: editionSlug || DEFAULT_EDITION_SLUG }),
          code: err?.code || "UNKNOWN",
          message: String(err?.message || err || "Launch failed").slice(0, 1000),
          phase: "play",
          exitCode: err?.exitCode != null ? err.exitCode : undefined,
          signal: err?.signal || undefined,
          stderrTail: err?.stderrTail ? String(err.stderrTail).slice(0, 2048) : undefined,
          exeBasename: err?.exeBasename || undefined,
          morrowindDataFound:
            typeof err?.morrowindDataFound === "boolean" ? err.morrowindDataFound : undefined,
          openmwCfgWritten:
            typeof err?.openmwCfgWritten === "boolean" ? err.openmwCfgWritten : undefined,
        });
      } catch {
        /* never block launch failure surfacing on telemetry */
      }
    }
    try {
      const recovery = require("./services/launchRecovery");
      const game = loadState()[slug];
      const edition = err?.recoveryEditionSlug || editionSlug || game?.editionSlug || DEFAULT_EDITION_SLUG;
      const installed = game?.editions?.[edition];
      const settings = loadSettings();
      const offer = recovery.recordFailure(settings, {
        slug, editionSlug: edition, version: err?.recoveryVersion || installed?.version || game?.version,
      }, err?.code);
      saveSettings(settings);
      if (offer) {
        const enabled = require("./services/graphicsEnhancements").isEnabled(settings, slug, edition);
        const folder = installed?.dir;
        const prompt = recovery.recoveryPrompt({
          title: catalogEntry(slug)?.title || slug,
          message: err?.message,
          hasProfile: Boolean(settings.workingExperience?.[slug+":"+edition]),
          graphicsEnabled: enabled,
          hasFolder: Boolean(folder && fs.existsSync(folder)),
        });
        const answer = await askBranded(prompt.spec);
        const action = prompt.actions[answer.response]?.id;
        if (action === "restore-profile") {
          await experience.command("restore",{slug,edition});
          err.message = "Previous PlayBound settings restored. Press Play to try again.";
        } else if (action === "disable-graphics") {
          // Reload after the prompt so concurrent preference changes are preserved.
          const current = loadSettings();
          current.graphicsEnhancements = { ...current.graphicsEnhancements, [`${slug}:${edition}`]: false };
          saveSettings(current);
          err.message = "Graphics enhancement turned off for this edition. Press Play to try again.";
        } else if (action === "open-folder") {
          await Platform.openFolder(folder);
        }
      }
    } catch (recoveryError) {
      console.warn("[launch-recovery] Could not show launch help:", recoveryError?.message || recoveryError);
    }
    throw err;
  } finally {
    finishStarting();
  }
}

/**
 * Files the player has to bring (catalog fixes.requiredFiles), checked before
 * launch. Installs one from Downloads or a picked file; otherwise opens the
 * catalog's download page and stops the launch with a note, not a failure.
 */
async function ensureRequiredLaunchFiles(fixes, { slug, info, editionSlug, title }) {
  const result = await require("./services/launchFixes/requiredFiles").ensure(fixes, {
    platform: process.platform,
    editionSlug,
    exeDir: info?.exe ? path.dirname(info.exe) : undefined,
    installDir: info?.dir,
    downloadsDir: app.getPath("downloads"),
    title,
    ask: askBranded,
    openUrl: (url) => safeOpenExternal(url, { skipUtm: true }),
    pickFile: async (rule) => {
      const picked = await dialog.showOpenDialog(win, {
        title: `Choose the ${rule.label || "required file"}`,
        defaultPath: app.getPath("downloads"),
        properties: ["openFile"],
      });
      return picked.canceled ? null : picked.filePaths[0] || null;
    },
    extractZip,
  });
  if (result.ok) return;
  // Not a failed launch: the player has a step to take first.
  const err = new Error(result.note);
  err.code = "REQUIRED_FILE_MISSING";
  err.__launchFailedReported = true;
  throw err;
}

async function playGameInner(slug, join = null, editionSlug = null, opts = null) {
  const state = loadState();
  const interruptedMod = Object.entries(state.__mods__ || {}).find(([modSlug, record]) =>
    record?.rollback?.interrupted && (record.baseGameSlug === slug || modSlug === slug));
  if (interruptedMod) throw new Error(`${interruptedMod[1].title || interruptedMod[0]} has an interrupted update. Open the mod's backup controls and restore the previous version before playing.`);
  const game = ensureGameInstallRecord(state[slug]);
  function recordImportedLaunch() {
    if (process.platform==="win32" && game.exe) {
      const image = normalizeProcessImageName(game.exe);
      require("./services/storeLaunchWatch").watchStoreLaunch({
        isRunning:()=>confirmedStoreProcess(probeImagesRunning([image])),
        onStart:()=>experience.start(slug,editionSlug,true,game.exe),
        onEnd:seen=>seen && experience.end(slug),
      });
    }
    const settings = loadSettings();
    settings.recentlyPlayed ||= {};
    const count = Number(settings.recentlyPlayed[slug]?.launchCount || 0) + 1;
    settings.recentlyPlayed[slug] = {lastPlayed:new Date().toISOString(),launchCount:count};
    saveSettings(settings);
    return {status:"launched",slug,title:game.title,editionSlug:"default", launchCount:count, manualConnect:Boolean(join?.host)};
  }
  if (game.custom && game.flatpakId && process.platform === "linux" &&
      /^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+){2,}$/.test(game.flatpakId) &&
      slug === "custom-flatpak-" + game.flatpakId.toLowerCase().replaceAll(".", "_")) {
    await new Promise((resolve, reject) => {
      const child = spawn("flatpak", ["run", game.flatpakId], { detached: true, stdio: "ignore" });
      child.once("error", reject);
      child.once("spawn", () => { child.unref(); resolve(); });
    });
    return recordImportedLaunch();
  }
  if (game.custom && /^[1-9]\d*$/.test(game.steamImportId || "") && slug === "custom-steam-" + game.steamImportId) {
    if (!fs.existsSync(game.exe) || !fs.existsSync(game.dir)) throw new Error("This Steam installation is unavailable on this device.");
    await ensureSteamRunning(experience.quiet(slug, editionSlug || game.editionSlug));
    await safeOpenExternal("steam://rungameid/" + game.steamImportId, { skipUtm: true });
    return recordImportedLaunch();
  }
  const cwrServer = slug === "arma-cold-war-assault-remastered" && join?.host && opts?.cwrModSlugs === undefined
    ? require("./services/armaCwr").serverSelection(join.mod || "") : null;
  const cwrModSlugs = cwrServer?.modSlugs || opts?.cwrModSlugs || [];
  const edSlug = cwrServer?.edition || editionSlug || game.editionSlug || DEFAULT_EDITION_SLUG;
  const launchInfo = () =>
    editionInfoFor(slug, {
      version: game.version,
      editionSlug: edSlug,
    });

  void telemetry.launchAttempted({ ...launchInfo(), phase: join?.host ? "join" : "play" });

  let info = game.editions?.[edSlug] || null;
  if (slug === "stalker-anomaly" && opts?.partyId) {
    if (edSlug !== "xrrazom-slim" || !info?.dir || !fs.existsSync(path.join(info.dir, "xrRazom-release.txt")))
      throw new Error("Install xrRazom Slim before joining this PlayBound Connect party.");
    if (probeImagesRunning(["steam.exe"]).running)
      throw new Error("Exit Steam completely, then launch again. xrRazom uses LAN for PlayBound Connect.");
    join = null; // xrRazom accepts the Connect IP in its menu, not as a launch flag.
  }
  if (slug === jk2.base && ["official", "base"].includes(edSlug)) {
    if (process.platform === "win32" && !opts?.modLaunch && info) {
      const multiplayer = Boolean(join?.host || opts?.partyId || opts?.jk2Multiplayer);
      const exe = jk2.officialExecutable(info, multiplayer);
      info = { ...info, exe, dir: path.dirname(exe) };
    }
    const textures = state.__mods__?.[jk2.textureSlug];
    if (jk2.packState(jk2.textureSlug, textures).packEnabled)
      await jk2.textureMenu(textures, true).catch(err => console.warn("JK2 Mods menu:", err.message));
  }
  const story=slug==="star-wars-jedi-knight-ii" && jk2.campaign(edSlug);
  if(story) {
    if(join?.host || !info?.dir) throw Error("Install this single-player campaign and launch it without a server.");
    opts={...opts,modLaunch:jk2.launch(story,path.join(info.dir,story.folder))};
  }
  if(slug==="star-wars-jedi-knight-ii" && edSlug==="jk2mv" && process.platform==="win32" && info?.exe){
    const exe=await jk2.prepareMV(path.dirname(info.exe),game);
    info={...info,exe};
    opts={...opts,modLaunch:{args:[],executable:exe}};
  }
  if (slug==="star-wars-jedi-knight-ii" && join?.host) {
    if(!["official","base","jk2mv"].includes(edSlug)) throw Error("Select Jedi Outcast or JK2MV to join a server.");
    if(edSlug==="jk2mv"){
      if(!info?.exe || !fs.existsSync(info.exe))throw Error("Install JK2MV before joining with this edition.");
    }else if (process.platform !== "win32" || !info) {
      const mp=path.join(jk2.locate(info || game),"jk2mp.exe");
      if(!fs.existsSync(mp))throw Error("Locate the Jedi Outcast multiplayer executable before joining.");
      opts={...opts,modLaunch:{args:[],executable:mp}};
    }
  }
  if (info?.version==="source-build" && Object.hasOwn(sourceBuilds.instructions,slug)) {
    const located=await sourceBuilds.locate(slug,path.dirname(info.exe));
    if (located.exe!==info.exe) throw Error("Locate your compiled project again.");
    info={...info,...located};
  }
  if (slug==="baseball-9" && info?.version==="google-play-game") {
    if(process.platform!=="win32" || opts?.modLaunch || !app.getApplicationNameForProtocol(baseballNine.uri) ||
        !await baseballNine.valid(info.exe,shell)) throw new Error("Locate your Baseball 9 shortcut again in Google Play Games.");
    await shell.openExternal(baseballNine.uri);
    return {status:"launched",slug,editionSlug:edSlug,manualConnect:false,connect:null};
  }
  if (slug === "arma-cold-war-assault-remastered") {
    const cwr = require("./services/armaCwr");
    info = cwr.launchInfo(cwr.editionInstall(game, edSlug), edSlug, cwrModSlugs);
  }
  if (info && !exeOnDisk(info)) {
    const playable = playableExePath(info);
    if (playable) info = { ...info, exe: playable };
  }
  if (info) {
    if (process.platform === "linux" && path.basename(info.exe || "") === flatpakInstall.WRAPPER) {
      await flatpakInstall.preflight(path.dirname(info.exe));
    }
    await maybeRepairWolfensteinEtInstall(slug, info, edSlug);
    await maybeRepairZeldaMudoraInstall(slug, info);
    await maybeRepairDaggerfallUnityInstall(slug, info, edSlug);
  }
  if (!editionSlug && !exeOnDisk(info) && playableExePath(game)) {
    info = {
      exe: playableExePath(game),
      dir: game.dir,
      version: game.version,
      editionSlug: game.editionSlug,
      connectArgs: game.connectArgs,
    };
    await maybeRepairWolfensteinEtInstall(slug, info, edSlug);
    await maybeRepairZeldaMudoraInstall(slug, info);
    await maybeRepairDaggerfallUnityInstall(slug, info, edSlug);
  }
  if (!editionSlug && !exeOnDisk(info) && game.editions) {
    for (const [key, ed] of Object.entries(game.editions)) {
      const playable = playableExePath(ed);
      if (playable) {
        info = { ...ed, exe: playable, editionSlug: key };
        await maybeRepairWolfensteinEtInstall(slug, info, key);
        await maybeRepairZeldaMudoraInstall(slug, info);
        await maybeRepairDaggerfallUnityInstall(slug, info, key);
        break;
      }
    }
  }
  /*
   * Unknown Horizons is installed via Inno to C:\Unknown-Horizons and launched
   * through run_uh.bat → bundled python + run_uh.py. GameLauncher resolves the
   * bat at spawn time; do not force Locate looking for a nonexistent .exe.
   */
  if (exeOnDisk(info)) await ensureD3dx9Runtime(slug, info.dir || path.dirname(exeOnDisk(info)));
  if (!exeOnDisk(info)) {
    const message = editionSlug ? "That edition is not installed" : "Not installed";
    // Mindustry reported this mid-session, with the game installed and being
    // played; record what the launcher actually had so the next report says
    // whether the record, the edition key or the file on disk was missing.
    const recordedExe = info?.exe || game.exe || null;
    const editionKeys = Object.keys(game.editions || {}).join(",") || "none";
    void telemetry.launchFailed({
      ...launchInfo(),
      code: "NOT_INSTALLED",
      message: `${message} (record: ${state[slug] ? "yes" : "no"}; editions: ${editionKeys}; requested: ${editionSlug || "default"}; exe: ${recordedExe ? "missing on disk" : "none recorded"})`,
      phase: "resolve-install",
      exeBasename: recordedExe ? path.basename(String(recordedExe)) : undefined,
    });
    const notInstalledErr = new Error(message);
    notInstalledErr.__launchFailedReported = true;
    throw notInstalledErr;
  }

  // Platinum keeps the campaign and multiplayer in separate executables. The
  // ordinary Play button must keep FEAR.exe; a party must open FEARMP.exe from
  // the same install instead of dropping everyone into the campaign menu.
  if (slug === "f-e-a-r-platinum" && join) {
    const root = info.dir || path.dirname(info.exe);
    const multiplayerExe = findFileNamed(root, "FEARMP.exe", 3);
    if (!multiplayerExe) {
      throw new Error("F.E.A.R. multiplayer needs FEARMP.exe alongside FEAR.exe. Check that the full GOG Platinum collection is installed, then reinstall it if FEARMP.exe is missing.");
    }
    info = { ...info, exe: multiplayerExe, dir: path.dirname(multiplayerExe) };
    if (edSlug === "fear-evo-combat-evolved") {
      const modConfig = path.join(info.dir, "rtxmod18.archcfg");
      const modUserDir = path.join(info.dir, "rtxmod18_User");
      if (!fs.existsSync(modConfig) || !fs.existsSync(modUserDir)) {
        throw new Error("FEAR EVO is missing its multiplayer mod files. Reinstall this edition to restore rtxmod18.archcfg and rtxmod18_User.");
      }
      info = {
        ...info,
        launchArgs: ["-archcfg", "rtxmod18.archcfg", "-userdirectory", "rtxmod18_User", ...(info.launchArgs || [])],
      };
    }
  }

  // Early OpenMerc installs copied the GOG data correctly but recorded SoF.exe
  // as the edition target. Repair only that exact stale target, and only when
  // the OpenMerc engine and the required original PAK are both present.
  if (slug === "soldier-of-fortune-platinum-edition" && edSlug === "openmerc" &&
      path.basename(String(info.exe || "")).toLowerCase() === "sof.exe") {
    const openMercExe = path.join(info.dir || path.dirname(info.exe), "openMerc.exe");
    const gamePak = path.join(info.dir || path.dirname(info.exe), "base", "pak0.pak");
    if (fs.existsSync(openMercExe) && fs.existsSync(gamePak)) {
      persistEditionExe(slug, edSlug, info.exe, openMercExe);
      info = { ...info, exe: openMercExe };
    } else {
      throw new Error("OpenMerc needs both openMerc.exe and the original SoF base/pak0.pak. Reinstall the edition from your complete GOG game folder.");
    }
  }

  // GOG starts Clone Campaigns through player.exe. Launching battlegrounds_x1
  // directly fails with "Cannot load interfac.drs" despite valid game data.
  if (
    slug === "star-wars-galactic-battlegrounds-saga" &&
    edSlug === DEFAULT_EDITION_SLUG &&
    /battlegrounds(?:_x1)?\.exe$/i.test(String(info.exe || ""))
  ) {
    const playerExe = path.join(path.dirname(info.exe), "player.exe");
    if (fs.existsSync(playerExe)) {
      info = {
        ...info,
        exe: playerExe,
        dir: path.dirname(playerExe),
        launchArgs: ["xlogo1.avi", "xintro.avi", "battlegrounds_x1.exe"],
      };
    }
  }

  /*
   * Bind the player's controller before the game reads its config.
   *
   * Only for games in the registry, only when they have no controller
   * configured yet, and only when a pad is actually connected — every one of
   * those returns null and writes nothing. Failures are logged and never block
   * a launch: a game that starts with an unconfigured pad is a nuisance, a
   * game that refuses to start is a bug.
   */
  try {
    await applyControllerConfig(slug, info.dir || path.dirname(info.exe || ""), { ...opts, editionSlug: edSlug });
  } catch (err) {
    console.warn("[controller] auto-config skipped:", err?.message || err);
  }

  // Couch / phone-controller: make sure the first remote ViGEm slot exists before
  // the game process enumerates devices (Hurrican's DX8 setup screen). When the
  // host pad owns P1, remotes start at slot 1.
  if (couchHost?.getState?.()?.active) {
    try {
      gamepadBridge.stopBridge();
    } catch {
      /* ignore */
    }
    try {
      const couchState = couchHost.getState();
      const warmSlot = couchState?.session?.localPlayerCount ?? (couchState?.session?.reserveHostSlot ? 1 : 0);
      await couchHost.warmControllerSlot(warmSlot);
    } catch (err) {
      console.warn("[controller] couch slot prewarm skipped:", err?.message || err);
    }
  }

  if (isOpenRaFamily(slug, catalogEntry(slug))) {
    try {
      await prepareOpenRaNetwork({ exePath: info.exe });
    } catch (err) {
      console.warn("[openra-nat] prepare skipped:", err?.message || err);
    }
  }

  /*
   * Auto-set player name / username / profile and server name across all supported games to
   * the player's PlayBound username by default.
   */
  let activePlayerName = join?.name || null;
  if (!activePlayerName) {
    activePlayerName = await getActivePlayerName();
  }
  const activeServerName = join?.serverName || defaultServerName(activePlayerName);
  if (activePlayerName) {
    if (join && !join.name) {
      join.name = activePlayerName;
    }
    try {
      await autoConfigureGamePlayerName({
        slug,
        gameDir: info.dir || path.dirname(info.exe || ""),
        exePath: info.exe,
        playerName: activePlayerName,
        serverName: activeServerName,
        userDataPath: app.getPath("userData"),
      });
    } catch (err) {
      console.warn(`[player-name] auto-config skipped for ${slug}:`, err?.message || err);
    }
  }

  /*
   * Dedicated TES3MP: staffRank keys on the client login name, which is often
   * not the PlayBound username. After preserving/filling the cfg, tell the VPS
   * allowlist who the party leader actually is before they authenticate.
   */
  if (
    slug === "morrowind" &&
    join?.partyId &&
    join?.host &&
    String(join.host) !== "127.0.0.1"
  ) {
    const gameDir = info.dir || path.dirname(info.exe || "");
    const tes3mpLogin =
      readTes3mpClientName(gameDir) ||
      (activePlayerName ? sanitizePlayerName(activePlayerName) : "");
    if (tes3mpLogin) {
      try {
        await launcherJson(`/api/parties/${encodeURIComponent(String(join.partyId))}/tes3mp-admin`, {
          method: "POST",
          body: { adminName: tes3mpLogin },
        });
      } catch (err) {
        console.warn(`[tes3mp-admin] register skipped: ${err?.message || err}`);
      }
    }
  }

  /*
   * OpenMW and TES3MP re-check their config on the way in, not just at
   * install. Two reasons: a copy installed before this code knew about BSAs is
   * sitting there with a pink main menu and would otherwise need a reinstall
   * to fix, and a player who moved or reinstalled Morrowind gets picked up on
   * the next launch instead of being sent to the wizard. It no-ops in a few
   * filesystem checks when the config is already complete.
   */
  let openMwLaunchStatus = null;
  for (const dir of [info.dir, info.exe ? path.dirname(info.exe) : null]) {
    if (!dir) continue;
    if (!openMwConfig.isOpenMwInstall(dir, fs.existsSync)) continue;
    openMwLaunchStatus = await maybeConfigureOpenMw(dir);
    await maybeAddOpenMwControllerMappings();
    break;
  }

  /*
   * Dune Legacy needs Dune II PAK assets beside the exe (or under
   * %APPDATA%\dunelegacy\data). When missing, fetch the curated PAK overlay
   * from mirror.playbound.club before failing.
   */
  if (slug === "dune-legacy" && !duneLegacyHasPakData(info.exe, info.dir)) {
    const pakOverlayUrl =
      entry?.overlayUrl ||
      "https://mirror.playbound.club/games/dune-legacy/data/dune2-shareware-pak-data.zip";
    if (pakOverlayUrl) {
      try {
        const destDir = info.dir
          ? path.join(info.dir, "data")
          : process.env.APPDATA
          ? path.join(process.env.APPDATA, "dunelegacy", "data")
          : null;
        if (destDir) {
          await fsp.mkdir(destDir, { recursive: true });
          const overlayName = entry?.overlayFileName || "dune2-shareware-pak-data.zip";
          const overlayPath = path.join(app.getPath("temp"), "playbound-launcher", overlayName);
          await downloadTo(pakOverlayUrl, overlayPath);
          await extractOverlayReplacing(overlayPath, destDir);
          await removeFileWithRetries(overlayPath);
        }
      } catch (overlayErr) {
        console.warn("[dune-legacy] auto-provisioning PAK overlay failed:", overlayErr?.message || overlayErr);
      }
    }
    if (!duneLegacyHasPakData(info.exe, info.dir)) {
      const message =
        "This Dune Legacy install is missing Dune II data files (PAKs). Place DUNE.PAK or ATRE.PAK in the game data folder or %APPDATA%\\dunelegacy\\data to play.";
      void telemetry.launchFailed({
        ...launchInfo(),
        code: "DUNE_LEGACY_MISSING_PAK",
        message,
        phase: "resolve-install",
      });
      const pakErr = new Error(message);
      pakErr.__launchFailedReported = true;
      throw pakErr;
    }
  }

  // Prefer connectArgs stored on the edition install; fall back to catalog entry.
  let connectArgs = Array.isArray(info.connectArgs) ? info.connectArgs : null;
  if(slug==="star-wars-jedi-knight-ii" && join?.host) connectArgs=["+connect","{host}:{port}"];
  const entry = game.custom ? null : await ensureCatalogEntry(slug, true);
  if (!connectArgs && Array.isArray(entry?.connectArgs)) connectArgs = entry.connectArgs;
  // Steam must own its Proton selection and prefix. Do not start the Windows
  // executable in a fresh PlayBound Wine prefix after a Linux store install.
  const steamRoute = require("./services/downloadSelection").platformSteamRoute(entry);
  const importedSteamId = info.custom && info.store === "steam" && /^\d+$/.test(String(info.storeId || "")) ? String(info.storeId) : null;
  // A detected Steam edition may use a different app from its parent.
  // Use the installed copy's manifest so Steam selects its Mac or Linux runtime.
  const detectedEditionId = process.platform !== "win32" && info.version === "steam" &&
    !join?.host && !info.launchArgs?.length && steamAppIdFromLibraryPath(info.exe);
  const steamLaunchId = importedSteamId || detectedEditionId || (process.platform === "linux" && steamRoute && steamAppIdFromLibraryPath(info.exe) === steamRoute.appId ? steamRoute.appId : null);
  let epicLaunchUrl = info.store === "epic" ? require("./services/epicLauncher").installedEpicLaunchUrl(info) : null;
  const eaLaunchUrl = info.store === "ea" ? require("./services/eaInventory").installedEaLaunchUrl(info) : null;
  const viaLutris = process.platform === "linux" && slug === "starcraft" && info.version === "lutris";
  if (epicLaunchUrl && !experience.quiet(slug,edSlug)) epicLaunchUrl=epicLaunchUrl.replace("&silent=true","");
  const sourceModInstall = !game.custom && (entry?.fixes?.sourceSdk2013Mod ||
    info.editionFixes?.sourceSdk2013Mod || sourceSdkMod.isModMarker(info.exe));
  if (!sourceModInstall && (viaLutris || ((steamLaunchId || epicLaunchUrl || eaLaunchUrl) && !opts?.modLaunch))) {
    let sentJoin = false;
    experience.send({phase:"stage",slug,message:"Waiting for "+(viaLutris?"Lutris":epicLaunchUrl?"Epic Games":eaLaunchUrl?"EA":"Steam")+"…"});
    if (viaLutris) {
      if (opts?.modLaunch) throw new Error("This Lutris installation only launches the base game.");
      await starcraftLutris.launch(info.exe);
    } else if (epicLaunchUrl || eaLaunchUrl) {
      // Constructed only from the validated installed record; general external links
      // still cannot invoke storefront launch commands.
      await shell.openExternal(epicLaunchUrl || eaLaunchUrl);
    } else {
      await ensureSteamRunning(experience.quiet(slug, editionSlug || game.editionSlug));
      const steam = require("./services/main/steam");
      const command = process.platform === "linux" && join?.host &&
        steam.linuxSteamJoin(steamLaunchId, slug, info.editionSlug || edSlug, join, steamBaseDir());
      if (command) {
        try {
          await steam.launchSteamJoin(command);
          sentJoin = true;
        } catch { /* No CLI on PATH. Keep the normal store launch and manual address. */ }
      }
      if (!sentJoin) await safeOpenExternal(`steam://rungameid/${steamLaunchId}`, { skipUtm: true });
    }
    // Opening a store protocol only confirms a handoff. Wait until its
    // executable is seen before awarding a launch or opening a play interval.
    const storeInfo = editionInfoFor(slug, {
      partyId: join?.partyId || opts?.partyId || opts?.receiptPartyId, version: info.version,
      editionSlug: info.editionSlug || edSlug,
    });
    const targets = process.platform === "win32" && !info.custom ? clientTargets(slug, entry?.gameplayClients) : undefined;
    const storeImage = targets && gameImages(slug, targets, entry?.probeGameplayClient)[0];
    const storeExe = storeImage || info.exe;
    const tracked = targets ? storePresence.watch(slug, targets, storeExe) : null;
    const stop = require("./services/storeLaunchWatch").watchStoreLaunch({
      isRunning: () => !!storeExe && confirmedStoreProcess(probeImagesRunning([normalizeProcessImageName(storeExe)])),
      onStart: () => {
        tracked?.start();
        experience.start(slug,info.editionSlug||edSlug,true,gameplayWindowPath(info.exe, storeImage));
        void telemetry.editionLaunched(storeInfo);
      },
      onEnd: (seen) => {
        tracked?.end();
        if (seen) { experience.end(slug); void telemetry.editionExited(storeInfo); }
        if (cancelStoreControlsWatch === stop) {
          gamepadBridge.deactivatePlayBoundControls();
          notifyPlayBoundControlsState(false);
          cancelStoreControlsWatch = null;
        }
      },
    });
    if (gamepadBridge.isPlayBoundControlsActive()) cancelStoreControlsWatch = stop;
    const settings = loadSettings();
    settings.recentlyPlayed ||= {};
    const previous = settings.recentlyPlayed[slug] || {};
    const launchCount = Number(previous.launchCount || 0) + 1;
    settings.recentlyPlayed[slug] = { ...previous, lastPlayed: new Date().toISOString(), launchCount };
    saveSettings(settings);
    return { status: "launched", slug, inputMode: opts?.inputMode, title: entry?.title || slug,
      controls: resolveControlsForGame(slug, entry, info.editionSlug || edSlug), howToQuit: resolveQuitHint(slug),
      launchCount, connect: sentJoin ? join : null, manualConnect: Boolean(join?.host && !sentJoin), editionSlug: info.editionSlug || edSlug };
  }
  const refreshedFixes = await require("./services/launchFixes/refresh").refreshEditionFixes({
    gameFixes: entry?.fixes,
    cachedEditionFixes: info.editionFixes,
    editionSlug: info.editionSlug || edSlug,
    loadEdition: (key) => resolveEditionForInstall(slug, key),
  });
  const launchCatalogFixes = refreshedFixes.fixes;
  // The mod folder belongs to this install. The shared SDK and Steam
  // executable are launch-only, never stored in the library as this game.
  let sdkLaunch = null;
  if (!game.custom && (launchCatalogFixes?.sourceSdk2013Mod || sourceSdkMod.isModMarker(info.exe))) {
    if (opts?.modLaunch) throw Error("Open this Source mod directly from your library.");
    const steamRoot = steamBaseDir();
    sdkLaunch = sourceSdkMod.launchPlan(launchCatalogFixes, info.exe, {
      steamRoot, libraryRoots: steamLibraryRoots(steamRoot),
    });
  }
  if(!game.custom)try{
    require("./services/displayHistory").archive(app.getPath("userData"),slug,info.editionSlug||edSlug,info,launchCatalogFixes).capture();
  }catch{console.warn("[display] Snapshot unavailable for",slug);}
  if (refreshedFixes.refreshed) {
    const latestState = loadState();
    const installed = latestState[slug]?.editions?.[info.editionSlug || edSlug];
    if (installed && JSON.stringify(installed.editionFixes) !== JSON.stringify(refreshedFixes.editionFixes)) {
      installed.editionFixes = refreshedFixes.editionFixes;
      saveState(latestState);
    }
    info = { ...info, editionFixes: refreshedFixes.editionFixes };
  }

  // Data the player brings (fixes.requiredFiles), e.g. Gallean's asset pack.
  await ensureRequiredLaunchFiles(launchCatalogFixes, { slug, info, editionSlug: info.editionSlug || edSlug, title: entry?.title || slug });

  /*
   * Games we host dedicated servers for take their connect syntax from
   * services/connectArgs.js instead. The install record captures connectArgs at
   * install time, so a catalog fix would never reach an existing install, and a
   * wrong template here means "Join Game" on a party lands the player on the
   * main menu with no indication why.
   */
  const joinEdition = info.editionSlug || edSlug;
  if (hasClientConnectArgs(slug, joinEdition)) {
    // An explicit null means manual join, even if an older install has flags.
    connectArgs = clientConnectArgs(slug, joinEdition);
  } else if (!connectArgs && editionSlug) {
    // Refresh missing catalog recipes only when the launcher has no join method.
    try {
      const ed = await resolveEditionForInstall(slug, editionSlug);
      const fromEd = catalogEntryFromEdition(ed);
      if (Array.isArray(fromEd?.connectArgs)) connectArgs = fromEd.connectArgs;
    } catch {
      /* offline */
    }
  }

  if (slug === "mrboom" && (edSlug === "retroarch" || info.editionSlug === "retroarch")) {
    const runtime = await managedRetroArch.ensureCore("mrboom");
    if (!runtime.ok || !runtime.binary || !runtime.corePath) {
      throw new Error(runtime.error || "Could not prepare the shared RetroArch runtime.");
    }
    // Migrate old per-game RetroArch installs without deleting their files.
    if (info.exe !== runtime.binary) persistEditionExe(slug, edSlug, info.exe, runtime.binary);
    info = {
      ...info,
      exe: runtime.binary,
      dir: managedRetroArch.root(),
      launchArgs: ["-L", runtime.corePath, "-f"],
    };
  }

  let args = Array.isArray(info.launchArgs)
    ? [...info.launchArgs]
    : Array.isArray(entry?.launchArgs)
      ? [...entry.launchArgs]
      : [];
  // Strip any unresolved template tokens from static launchArgs
  args = args.filter((a) => !/\{host\}|\{port\}/i.test(String(a)));
  if (opts?.resumeFile != null) {
    if(join || opts.partyId || opts.modLaunch) throw Error("Open local saves outside a multiplayer session.");
    args.push(...await saveOperations.resumeArgs(slug, edSlug, info.exe, opts.resumeFile));
  }
  if (slug === "arma-cold-war-assault-remastered") {
    args = require("./services/armaCwr").launchArgs(args, info.dir, edSlug, cwrModSlugs);
  }

  /*
   * Visual Pinball X opens its table editor when started bare. Play should
   * mean a table, so start the bundled example table in play mode. It sits
   * in assets/ on Windows and Linux and inside the .app bundle on a Mac, so
   * find it rather than hard-coding a path.
   */
  if (slug === "visual-pinball-x" && !args.includes("-play")) {
    // A table chosen from the library (playMod) wins over the bundled example.
    const chosen = opts?.vpxTable && fs.existsSync(opts.vpxTable) ? opts.vpxTable : null;
    const root = info.dir || (info.exe ? path.dirname(info.exe) : null);
    const table = chosen || (root ? findFileNamed(root, "exampleTable.vpx", 6) : null);
    if (table) args.push("-play", table);
  }

  const resolvedPort = Number(join?.port) || defaultGamePort(slug) || Number(entry?.port) || 0;
  let resolvedJoin = join?.host ? { ...join, port: resolvedPort } : null;

  /*
   * Play on the TES3MP edition means host a private server on this PC, then
   * join it. The public browser belongs to Join Multiplayer, not Play.
   */
  if (slug === "morrowind" && edSlug === "tes3mp" && !resolvedJoin) {
    const local = localDedicatedServerFor(slug, edSlug);
    if (!local.ok) throw new Error(local.reason);
    const port = Number(local.hostLaunch.port) || 25565;
    const tes3mpLogin = readTes3mpClientName(local.cwd) || activePlayerName;
    const started = localServers.start(`standalone:${slug}:${edSlug}`, {
      exe: local.exe,
      cwd: local.cwd,
      hostLaunch: local.hostLaunch,
      port,
      settings: {},
      revision: Date.now(),
      serverName: activeServerName,
      adminNames: tes3mpLogin ? [tes3mpLogin] : [],
    });
    if (!started.ok) throw new Error(started.error || "Could not start the TES3MP server.");
    resolvedJoin = { host: "127.0.0.1", port };
    await new Promise((resolve) => setTimeout(resolve, 750));
  }

  /*
   * The arbiter of a peer game launches its own game as the host.
   *
   * ECWolf has no dedicated server: the player hosting runs the ordinary game
   * with `--host <nodes>` and everyone else runs `--join <that machine>`. So
   * the host's argv is a different template from the joiner's, and it needs no
   * address — which is why it is answered before the host check below.
   */
  const arbiterArgs = join?.arbiter ? arbiterLaunchArgs(slug) : null;
  if (opts?.campaignSeat) {
    args = await require("./services/campaignAssets").campaignArgs(slug,edSlug,resolvedJoin,opts.campaignSeat,info.exe,app.getPath("userData"),undefined,downloadTo);
  } else if (slug === "warzone-2100" && opts?.missionSeat) {
    args.push(...require("./services/warzoneSeat").seatLaunch({
      join: resolvedJoin,
      ticket: opts.missionSeat,
      name: activePlayerName,
      folder: path.join(app.getPath("userData"), "campaigns", "warzone-2100"),
      home: app.getPath("home"),
      appData: app.getPath("appData"),
    }));
  } else if (arbiterArgs) {
    args = args.filter((a) => !/^--connect(?:=|$)/i.test(String(a)));
    args.push(...applyConnectTemplates(arbiterArgs, join, edSlug));
  } else if (resolvedJoin?.host && Array.isArray(connectArgs) && connectArgs.length > 0) {
    args = args.filter((a) => !/^--connect(?:=|$)/i.test(String(a)));
    args.push(...require("./services/campaignJoin").seatArgs(slug,opts?.missionSeat));
    args.push(...applyConnectTemplates(connectArgs, resolvedJoin, edSlug));
  } else {
    args.push(...staticLaunchArgs(connectArgs));
  }

  if (activePlayerName) {
    const nameArgs = getPlayerNameLaunchArgs(slug, activePlayerName, args);
    if (nameArgs.length) {
      args.push(...nameArgs);
    }
    const serverArgs = getServerNameLaunchArgs(slug, activeServerName, args);
    if (serverArgs.length) {
      args.push(...serverArgs);
    }
  }

  if (resolvedJoin?.host) {
    void telemetry.track("join_attempted", {
      ...launchInfo(),
      host: resolvedJoin.host,
      port: resolvedJoin.port,
      connectArgsApplied: args.length > 0,
      manualConnect: Boolean(!connectArgs?.length),
    });
  }

  if (slug === "flightgear") {
    args.push(...flightGearAddonLaunchArgs(state));
  }

  // Legacy github-jar installs pointed at play.cmd — prefer the sidecar .jar.
  let launchPath = GameLauncher.preferJarBesideLauncher(info.exe);
  launchPath = editionLifecycle.editionLaunchExecutable(
    info,
    {
      gameSlug: slug,
      editionSlug: edSlug,
      joining: Boolean(resolvedJoin?.host),
    },
    fs.existsSync
  );
  if (launchPath !== info.exe && /\.jar$/i.test(launchPath)) {
    try {
      const st = loadState();
      const g = ensureGameInstallRecord(st[slug]);
      if (g.editions?.[edSlug]) {
        g.editions[edSlug].exe = launchPath;
        syncGameInstallSummary(g);
        st[slug] = g;
        saveState(st);
      }
    } catch {
      /* ignore heal persist */
    }
  }

  // Engine-binary and argument fixes live in services/launchFixes/exeResolution.js.
  ({ launchPath, args, info } = launchFixes.resolveLaunch(
    slug,
    { launchPath, args, info, edSlug, join },
    {
      fixes: launchCatalogFixes,
      findNamedPortableExe,
      findExecutable,
      persistEditionExe,
      firstRunnableOnPlatform,
      ensureUnixExecutable,
      findYSoccerOnlineJar,
      loadState,
      saveState,
      ensureGameInstallRecord,
      syncGameInstallSummary,
      reportLaunchFailed: (code, message, phase) =>
        void telemetry.launchFailed({ ...launchInfo(), code, message, phase }),
    }
  ));

  /*
   * Volleyball Legends is a Roblox experience. Launching via the `roblox://`
   * protocol starts the desktop Roblox Player directly into the game without
   * opening a browser tab.
   */
  if (slug === "volleyball-legends") {
    try {
      await safeOpenExternal("roblox://placeId=73956553001240", { skipUtm: true });
    } catch {
      await safeOpenExternal("https://www.roblox.com/games/start?placeId=73956553001240", { skipUtm: true });
    }
    const settings = loadSettings();
    if (!settings.recentlyPlayed) settings.recentlyPlayed = {};
    settings.recentlyPlayed[slug] = { lastPlayed: new Date().toISOString() };
    saveSettings(settings);
    return {
      status: "launched",
      connect: null,
      manualConnect: false,
      editionSlug: info.editionSlug || edSlug,
    };
  }

  /*
   * Repair installs that recorded an executable the recipe does not name.
   *
   * findExecutable used to ignore knownExePaths, so a package shipping more
   * than one .exe fell through to "largest wins". Streets of Rage Remake ships
   * SorR.exe beside the larger SorMaker.exe — its level editor — and Play
   * opened the editor, which then asked the player to unlock it. The recipe had
   * named SorR.exe the whole time.
   *
   * Fixing the picker only helps the next install. This re-resolves inside the
   * folder already on disk, so copies installed under the old behaviour correct
   * themselves on the next Play instead of needing a reinstall.
   */
  // An explicitly located arcade image can share a folder with a store
  // wrapper. Never replace that selection with a nearby Windows program.
  const selectedArcadeImage = info.importedExisting && /\.(zip|sfc|smc)$/i.test(launchPath) &&
    require("./services/arcadeContent").locateFilter(slug);
  if (!selectedArcadeImage && info.version!=="source-build") {
    const knownBases = (entry?.knownExePaths || [])
      .map((raw) => {
        try {
          return path.basename(expandWinPath(String(raw))).toLowerCase();
        } catch {
          return "";
        }
      })
      .filter(Boolean);
    const current = path.basename(launchPath || "").toLowerCase();
    if (knownBases.length > 0 && current && !knownBases.includes(current)) {
      const named = info.dir ? findExecutable(info.dir, exeHintFor(entry)) : null;
      if (named && named !== launchPath && knownBases.includes(path.basename(named).toLowerCase())) {
        void telemetry.track("launch_exe_repaired", {
          ...launchInfo(),
          from: path.basename(launchPath),
          to: path.basename(named),
          reason: "not_in_known_exe_paths",
        });
        persistEditionExe(slug, edSlug, launchPath, named);
        launchPath = named;
      }
    }
  }

  /*
   * The same repair for EasyAntiCheat, which the check above cannot reach.
   *
   * It only fires for a recipe that names knownExePaths, and a Steam edition
   * names an appId and nothing else — Strikers Club records whatever
   * findExecutable picked, which before the bootstrap rank was the 162MB
   * UFG-Win64-Shipping.exe. Launching that gets EAC's refusal, surfacing as
   * the game telling the player to run it through Steam.
   *
   * Keyed on the file existing rather than on any per-game list: wherever
   * start_protected_game.exe sits beside the recorded executable, it is the
   * entry point and the recorded one is wrong.
   */
  if (!selectedArcadeImage && process.platform === "win32" && info.dir && launchPath) {
    const current = path.basename(launchPath).toLowerCase();
    if (current !== "start_protected_game.exe") {
      /*
       * The bootstrap sits in the install root, while the binary it protects is
       * usually buried — Strikers Club records
       * StrikersClub\UFG\Binaries\Win64\UFG-Win64-Shipping.exe, four levels
       * down. Looking only beside the recorded executable would never find it.
       */
      const bootstrap = [info.dir, path.dirname(launchPath)]
        .filter(Boolean)
        .map((d) => path.join(d, "start_protected_game.exe"))
        .find((candidate) => fs.existsSync(candidate));
      if (bootstrap) {
        void telemetry.track("launch_exe_repaired", {
          ...launchInfo(),
          from: path.basename(launchPath),
          to: "start_protected_game.exe",
          reason: "eac_bootstrap",
        });
        persistEditionExe(slug, edSlug, launchPath, bootstrap);
        launchPath = bootstrap;
      }
    }
  }

  /*
   * Repair installs that recorded a DOS-era exe as the launch target.
   *
   * TES: Arena copies installed before findExecutable learned to read PE
   * headers point at Bethesda's 16-bit Arena106.exe, so every Play failed with
   * `spawn ... EACCES`. Re-resolving inside the same folder finds the modern
   * build the package also ships, without making anyone reinstall.
   */
  if (
    process.platform === "win32" &&
    /\.(exe|com)$/i.test(launchPath) &&
    isLegacyDosExecutable(launchPath)
  ) {
    const runnable = info.dir ? findExecutable(info.dir, exeHintFor(entry)) : null;
    if (runnable && runnable !== launchPath && !isLegacyDosExecutable(runnable)) {
      void telemetry.track("launch_exe_repaired", {
        ...launchInfo(),
        from: path.basename(launchPath),
        to: path.basename(runnable),
        reason: "dos_executable",
      });
      persistEditionExe(slug, edSlug, launchPath, runnable);
      launchPath = runnable;
    }
  }

  // A GOG install can be recorded against its Windows wrapper from an older
  // Locate/scan. Party netplay needs the bundled ROM, so prefer that file when
  // it is present without requiring the player to reinstall or locate again.
  const netplayConfig = require("./services/retroArchNetplay").getNetplayConfig(slug);
  if (netplayConfig?.romFile && path.basename(launchPath).toLowerCase() !== netplayConfig.romFile.toLowerCase()) {
    const siblingRom = path.join(path.dirname(launchPath), netplayConfig.romFile);
    const romPaths = (entry?.knownExePaths || []).filter(
      (raw) => path.basename(String(raw).replace(/\\/g, "/")).toLowerCase() === netplayConfig.romFile.toLowerCase()
    );
    const knownRom = romPaths.length ? findKnownPathOnly({ ...entry, knownExePaths: romPaths }) : null;
    const rom = fs.existsSync(siblingRom) ? siblingRom : knownRom;
    if (rom && isAllowedExecutablePath(rom)) {
      persistEditionExe(slug, edSlug, launchPath, rom);
      launchPath = rom;
    }
  }

  let retroArchSaveLaunch = null;
  let managedRom = null;
  const isRom =
    require("./services/ManagedRetroArch").isRetroImage(launchPath) || /\.zip$/i.test(launchPath);
  if (isRom) {
    const ext = path.extname(launchPath);
    const { coreForExtension, coreForSlug } = require("./services/ManagedRetroArch");
    const { isNetplayRomGame } = require("./services/retroArchNetplay");
    /*
     * Slug-based core first: Neo Geo ROMs ship as .zip, which is ambiguous by
     * extension alone. When the slug is registered in SLUG_CORE_OVERRIDES the
     * launcher knows the exact core regardless of the file extension.
     */
    const arcade = require("./services/arcadeContent");
    if (arcade.locateFilter(slug)) arcade.validateSelection(slug, launchPath);
    const core = arcade.archiveDriver(slug, launchPath) ? "fbneo" : coreForSlug(slug) || coreForExtension(ext) || "gambatte";
    sendProgress({ phase: "retroarch", message: `Preparing RetroArch (${core})…` });
    const runtime = await managedRetroArch.ensureCore(core);
    if (!runtime.ok || !runtime.binary || !runtime.corePath) {
      throw new Error(runtime.error || `Could not prepare RetroArch core for ${ext}.`);
    }
    const kickstartDir = path.join(app.getPath("userData"), "amiga-kickstart");
    if (core === "puae" && launchCatalogFixes?.amigaKickstart === "1.3") {
      const ready = await require("./services/amigaKickstart").ensureKickstart13({
        title: entry?.title || slug,
        storeDir: kickstartDir,
        systemDir: path.join(path.dirname(runtime.binary), "system"),
        ask: askBranded,
        pick: async () => {
          const options = {
            title: "Choose Kickstart 1.3 for Amiga 500",
            properties: ["openFile"],
            filters: [{ name: "Kickstart ROM", extensions: ["rom", "a500", "bin"] }, { name: "All files", extensions: ["*"] }],
          };
          const picked = await (win && !win.isDestroyed() ? dialog.showOpenDialog(win, options) : dialog.showOpenDialog(options));
          return picked.canceled ? null : picked.filePaths[0];
        },
      });
      if (!ready) {
        const err = new Error("Launch cancelled. Choose Play to add Kickstart 1.3 when you’re ready.");
        err.code = "REQUIRED_FILE_MISSING";
        err.__launchFailedReported = true;
        throw err;
      }
    }
    const romFile = launchPath;
    managedRom = { core, file: path.basename(romFile).toLowerCase() };
    launchPath = runtime.binary;
    const skyLanceOwn = slug === "skylance"
      ? await require("./services/sklyanceRetroArch").prepareSklyanceRetroArch(managedRetroArch.root(), path.dirname(romFile))
      : [];
    // Every managed launch states its own folders and core options and never
    // saves them back, so one game's settings cannot leak into the next
    // (Skylance's folders had become 1942's, which then lost its Kickstart).
    const appendConfig = await require("./services/retroArchLaunchConfig").prepareRetroArchLaunch({
      root: managedRetroArch.root(),
      binary: runtime.binary,
      core,
      kickstartDir,
      extra: skyLanceOwn[0] === "--appendconfig" ? skyLanceOwn[1] : null,
    });
    const skyLanceArgs = ["--appendconfig", appendConfig];
    /*
     * RetroArch netplay flags for multiplayer.
     *
     * When joining a party (resolvedJoin has a host), add -C <host> to connect
     * to the host's netplay session. When the player *is* the host and this is
     * a registered netplay ROM game, add -H so RetroArch listens for joiners.
     * This is the same mechanism Mr. Boom already uses, generalised to any ROM.
     */
    if (resolvedJoin?.host && isNetplayRomGame(slug)) {
      // connectArgs has already contributed -C <host> above. Use one copy.
      const hasClientFlag = args.includes("-C");
      args = [...skyLanceArgs, "-L", runtime.corePath, romFile, "-f", ...(hasClientFlag ? [] : ["-C", resolvedJoin.host]), ...args];
    } else if (isNetplayRomGame(slug) && join === null) {
      // Solo play or hosting — add -H so a joiner can connect later.
      // The -H flag is harmless when nobody joins: RetroArch plays normally.
      args = [...skyLanceArgs, "-L", runtime.corePath, romFile, "-f", "-H", ...args];
    } else {
      args = [...skyLanceArgs, "-L", runtime.corePath, romFile, "-f", ...args];
    }
    if (saveLocations.effectiveRetroArchRuleFor(slug, { platform: process.platform, fixes: launchCatalogFixes, executable: romFile })) {
      const prepared = require("./services/managedRetroArchSaveLaunch").prepareManagedRetroArchSaveLaunch({
        slug, romPath: romFile, core, managedRoot: managedRetroArch.root(), runtimeBinary: runtime.binary, corePath: runtime.corePath, args,
      });
      args = prepared.args;
      retroArchSaveLaunch = prepared.descriptor;
    }
  }

  // Flight devices: any game with a flight adapter gets a known stick's
  // bindings written before it reads them, so a HOTAS works on first launch.
  await require("./services/flightAdapters").autoApplyFlightDevices(slug, info.dir, { appData: app.getPath("appData") });

  if (launchCatalogFixes?.gogDosBox === true) {
    const config = await require("./services/main/gogPresence").gogDosBoxArgs(entry?.gogPresenceId, launchPath, {
      fixes: launchCatalogFixes, edition: info.editionSlug || edSlug, custom: game.custom || info.custom,
      store: info.store, mod: opts?.modLaunch, join, args,
    });
    if (config) args = config;
  }

  const swos = slug === "sensible-world-of-soccer" && process.platform === "win32" &&
    !opts?.modLaunch && (!edSlug || edSlug === "official")
    ? require("./services/gogSwos").resolveSwos(launchPath) : null;
  if (swos) {
    launchPath = swos.binary;
    args = swos.args;
  }

  if (slug === "shadow-warrior-classic-complete" && process.platform === "win32") {
    const gogLaunch = require("./services/gogShadowWarrior").resolveGogShadowWarriorLaunch(launchPath);
    if (gogLaunch?.error) throw new Error(gogLaunch.error);
    if (gogLaunch?.binary) {
      launchPath = gogLaunch.binary;
      args = gogLaunch.args;
    }
  }

  const wrapDos = shouldLaunchThroughDosBox(launchPath, { needsDosBox: Boolean(entry?.needsDosBox) });
  if (wrapDos) {
    const existing = managedDosBox.findManagedDosBoxBinary();
    if (!existing) {
      sendProgress({ phase: "dosbox", message: "Downloading DOSBox…" });
      const outcome = await managedDosBox.ensureManagedDosBox();
      if (!outcome.ok || !outcome.dosBoxBin) {
        const message = outcome.error
          ? `Couldn't install DOSBox: ${outcome.error}`
          : dosExecutableMessage(path.basename(launchPath));
        void telemetry.launchFailed({
          ...launchInfo(),
          code: "DOSBOX_MISSING",
          message,
          phase: "dosbox",
        });
        const out = new Error(message);
        out.code = "DOSBOX_MISSING";
        out.__launchFailedReported = true;
        throw out;
      }
      sendProgress({ phase: "dosbox", message: "DOSBox ready — launching…" });
    }
  }

  /*
   * Windows SS14.Launcher (and anything else that declares needsDotNetMajor) is
   * framework-dependent: without a matching Desktop Runtime the apphost opens
   * Microsoft's download page. Install a private copy under userData when the
   * machine does not already have one, then pass DOTNET_ROOT on spawn.
   */
  let launchEnv = undefined;
  const dotNetMajor = requiredDotNetMajor({ ...entry, slug });
  if (dotNetMajor && process.platform === "win32") {
    sendProgress({
      phase: "dotnet",
      message: `Checking .NET ${dotNetMajor}…`,
    });
    const outcome = await managedDotNet.ensureManagedDotNet({ major: dotNetMajor });
    if (!outcome.ok || (outcome.root == null && !outcome.skipped)) {
      const message = outcome.error
        ? `Couldn't install .NET ${dotNetMajor}: ${outcome.error}`
        : `.NET ${dotNetMajor} Desktop Runtime is required to run this game.`;
      void telemetry.launchFailed({
        ...launchInfo(),
        code: "DOTNET_MISSING",
        message,
        phase: "dotnet",
      });
      const out = new Error(message);
      out.code = "DOTNET_MISSING";
      out.__launchFailedReported = true;
      throw out;
    }
    if (outcome.root) {
      launchEnv = managedDotNet.launchEnv(outcome.root);
      if (outcome.source === "managed" && !outcome.alreadyPresent) {
        sendProgress({
          phase: "dotnet",
          message: `.NET ${outcome.version || dotNetMajor} ready — launching…`,
        });
      }
    }
  }

  /*
   * FreeTrain (and any needsDirectDrawWrapper title) CoCreateInstances
   * CLSID_DirectDraw. Drop dgVoodoo MS/x86 DLLs beside the exe and register
   * that CLSID under HKCU so Play works without an admin DirectX redist.
   *
   * Prefer info.dir; fall back to the exe folder so a missing dir field does
   * not skip the wrapper and surface the raw .NET DirectDraw crash.
   */
  const directDrawDir =
    (info?.dir && fs.existsSync(info.dir) && info.dir) ||
    (info?.exe ? path.dirname(info.exe) : null);
  if (directDrawWrapper.needsDirectDrawWrapper(entry, slug) && directDrawDir) {
    sendProgress({
      phase: "compatibility",
      message: "Checking DirectDraw compatibility…",
    });
    const dd = await directDrawWrapper.ensureForGame(directDrawDir, {
      slug,
      entry,
      exePath: info?.exe || null,
    });
    if (!dd.ok && !dd.skipped) {
      const message =
        dd.error ||
        "Couldn't prepare the DirectDraw compatibility layer for this game.";
      void telemetry.launchFailed({
        ...launchInfo(),
        code: "DIRECTDRAW_WRAPPER_FAILED",
        message,
        phase: "compatibility",
      });
      const out = new Error(message);
      out.code = "DIRECTDRAW_WRAPPER_FAILED";
      out.__launchFailedReported = true;
      throw out;
    }
  }

  /*
   * Hand SDL a mapping for pads its own build is too old to know.
   *
   * OpenClonk 8.1 ships the 2018 SDL2, which predates the DualSense: it logs
   * "No Gamepad found" and never reaches the question of bindings, so there is
   * no in-game setting or config file that helps. SDL reads
   * SDL_GAMECONTROLLERCONFIG before the engine asks for a controller, which is
   * the one place a mapping can still land.
   *
   * Merged rather than assigned — the .NET block above may already have put
   * DOTNET_ROOT here, and a game can need both.
   */
  const sdlEnv = gameControllerConfig.sdlControllerEnv(slug);
  if (sdlEnv) {
    launchEnv = { ...(launchEnv || process.env), ...sdlEnv };
  }

  // Per-game fixes that live in services/launchFixes/ — one module per game.
  experience.send({phase:"stage",slug,message:"Applying compatibility and graphics settings…"});
  const graphicsEnv = await require("./services/graphicsEnhancements").prepare({
    fixes: launchCatalogFixes,
    enabled: require("./services/graphicsEnhancements").isEnabled(loadSettings(), slug, edSlug),
    exe: launchPath,
    resourceRoots: [process.resourcesPath, path.join(__dirname, "resources")].filter(Boolean),
    cacheDir: path.join(app.getPath("userData"), "runtimes"),
  });
  // Tweaks the player switched on from the game page (widescreen, higher FPS cap).
  try {
    const nextSettings = await require("./services/launchOptions").applyOptions({
      fixes: launchCatalogFixes,
      slug,
      editionSlug: edSlug,
      settings: loadSettings(),
      ctx: { info, platform: process.platform },
    });
    if (nextSettings) saveSettings({ ...loadSettings(), launchOptionsApplied: nextSettings.launchOptionsApplied });
  } catch (err) {
    console.warn(`[launch-options] ${slug} skipped:`, err?.message || err);
  }
  const fixEnv = await launchFixes.prepareLaunch(slug, {
    fixes: launchCatalogFixes,
    editionSlug: edSlug,
    info,
    platform: process.platform,
    loadSettings,
    saveSettings,
    resourceRoots: [process.resourcesPath || "", path.join(__dirname, "resources")].filter(Boolean),
    workArea: screen.getPrimaryDisplay().workAreaSize,
    hardware: launchCatalogFixes?.configs?.some(rule => rule.writer === "hardware-defaults")
      ? await cachedHardwareProfile() : null,
  });
  if (fixEnv) {
    launchEnv = { ...(launchEnv || process.env), ...fixEnv };
  }
  if (slug === "supertuxkart" && opts?.missionSeat) {
    launchEnv = { ...(launchEnv || process.env), ...require("./services/kartSeat").seatEnv({
      ticket: opts.missionSeat,
      folder: path.join(app.getPath("userData"), "campaigns", "supertuxkart"),
      home: app.getPath("home"),
      appData: app.getPath("appData"),
    }) };
  }
  if (graphicsEnv.WINEDLLOVERRIDES) {
    // Keep unrelated catalog overrides; the selected wrapper wins for its DLLs.
    launchEnv = { ...(launchEnv || process.env), WINEDLLOVERRIDES:
      [launchEnv?.WINEDLLOVERRIDES || process.env.WINEDLLOVERRIDES, graphicsEnv.WINEDLLOVERRIDES].filter(Boolean).join(";") };
  }

  let openborBorderless = false;
  if (process.platform === "win32") {
    const openborEnv = require("./services/openborSession").prepare(slug, info, {
      streaming: Boolean(couchHost?.getState?.()?.active),
      localPlayerCount: couchHost?.getState?.()?.session?.localPlayerCount ?? (couchHost?.getState?.()?.session?.reserveHostSlot ? 1 : 0),
      profile: opts?.inputMode === "keyboard" ? null : couchHost?.getState?.()?.active || opts?.inputMode === "phone"
        ? {family:"xbox"} : controllerProfiles.pickPrimary(lastKnownGamepads),
    });
    if (openborEnv) {
      launchEnv = {...(launchEnv || process.env), ...openborEnv};
      openborBorderless = Boolean(couchHost?.getState?.()?.active);
    }
  }

  // Repair modded editions before launching. Steam restores the original
  // executable on update or file verification, which silently strips the mod
  // loader; without this the player would just find the modded menus gone.
  if (entry?.modLoader) {
    try {
      const result = await ensureEditionMods(slug, entry, info.dir, info.exe);
      if (result.changed) {
        void telemetry.track("edition_mods_repaired", {
          gameSlug: slug,
          editionSlug: info.editionSlug || edSlug,
          steps: result.steps.join(", "),
        });
      }
    } catch (err) {
      const message = `Couldn't enable this edition's mods: ${err?.message || err}`;
      void telemetry.launchFailed({
        ...editionInfoFor(slug, { version: info.version, editionSlug: info.editionSlug || edSlug }),
        code: "MOD_LOADER_FAILED",
        message,
        phase: "mod-repair",
      });
      const out = new Error(message);
      out.code = "MOD_LOADER_FAILED";
      out.__launchFailedReported = true;
      throw out;
    }
  }

  /*
   * PlayBound-native games (HyperDisc Arena) sign in with the launcher's
   * account: a game-scoped token goes in PLAYBOUND_TOKEN, so friends and
   * invites work with no prompt. Signed out or offline, the game just starts
   * signed out.
   */
  if (playboundGameToken.isPlayboundNativeGame(slug)) {
    const gameToken = await playboundGameToken.fetchGameToken({
      slug,
      launcherToken: loadSettings().launcherToken,
      apiBase: getApiBase(),
    });
    launchEnv = playboundGameToken.withGameToken(launchEnv, gameToken);
  }

  if (opts?.modLaunch) {
    args.push(...opts.modLaunch.args);
    // The verified shared runtime is a launch-only override. Never persist it
    // over the base game's executable or modify its installed app bundle.
    if (opts.modLaunch.executable) launchPath = opts.modLaunch.executable;
  }
  let spawnOpts = { inputMode: opts?.inputMode, env: launchEnv, editionSlug: info.editionSlug || edSlug, retroArchSaveLaunch, managedRom, custom: info.custom };
  if (swos) spawnOpts.cwd = swos.cwd;
  if (opts?.modLaunch?.executable) spawnOpts.cwd = path.dirname(opts.modLaunch.executable);

  const steamRuntime = steamRuntimeForLaunch(
    entry?.kind,
    launchPath,
    // A Steam copy of a game the catalog installs from elsewhere (HoloCure)
    // has its id only in Steam's manifest; without it the game restarts
    // itself through Steam instead of running.
    steamAppIdFor(info) || steamAppIdFor(entry) || steamAppIdFromLibraryPath(launchPath),
    steamCopyAppId(launchCatalogFixes, info.dir)
  );
  const targetSteamAppId = steamRuntime.appId;

  if (sdkLaunch) {
    await ensureSteamRunning(experience.quiet(slug, editionSlug || game.editionSlug));
    launchPath = sdkLaunch.steam;
    args = sdkLaunch.args;
    spawnOpts = { ...spawnOpts, extraWatchImages: [sdkLaunch.image],
      successImages: [sdkLaunch.image], bootstrapGraceMs: 25000 };
  } else if (steamRuntime.needsSteam) {
    // SteamAPI games such as Alien Swarm exit immediately when Steam is not
    // running. Start the client before spawning the game executable so its
    // SteamAPI initialization has a live client to attach to.
    await ensureSteamRunning(experience.quiet(slug, editionSlug || game.editionSlug));
    if (targetSteamAppId) {
      launchEnv = {
        ...(launchEnv || process.env),
        SteamAppId: String(targetSteamAppId),
        SteamGameId: String(targetSteamAppId),
      };
      spawnOpts.env = launchEnv;
      try {
        const exeDir = path.dirname(launchPath);
        const appIdFile = path.join(exeDir, "steam_appid.txt");
        if (!fs.existsSync(appIdFile)) {
          fs.writeFileSync(appIdFile, String(targetSteamAppId).trim(), "utf8");
        }
      } catch {
        /* ignore read-only / permission issues */
      }
    }
    // Steam games that hand off to Steam or run via SteamAPI_RestartAppIfNecessary
    // need sufficient grace period so Steam can sync and start the target binary.
    if (!spawnOpts.bootstrapGraceMs || spawnOpts.bootstrapGraceMs < 25000) {
      spawnOpts.bootstrapGraceMs = 25000;
    }
  }

  /*
   * GoldenEye: Source — sourcemod on Source SDK Base 2007.
   * gesource_run.exe exits 0 after handing off to Steam/hl2; prefer
   * steam -applaunch and require hl2.exe before calling the launch a success.
   */
  if (slug === GES_SLUG) {
    const base = steamBaseDir();
    const steamExe =
      base && process.platform === "win32" && fs.existsSync(path.join(base, "steam.exe"))
        ? path.join(base, "steam.exe")
        : null;
    const check = preflightGoldeneye({
      steamExePath: steamExe,
      libraryRoots: steamLibraryRoots(),
      steamAppState,
    });
    if (!check.ok) {
      if (check.code === "GES_SDK_MISSING" && steamExe) {
        try {
          spawn(steamExe, ["steam://install/218"], { detached: true, stdio: "ignore" }).unref();
        } catch {
          /* ignore */
        }
      }
      const preErr = new Error(check.message);
      preErr.code = check.code;
      void telemetry.launchFailed({
        ...launchInfo(),
        code: check.code,
        message: check.message,
        phase: "preflight",
      });
      preErr.__launchFailedReported = true;
      throw preErr;
    }
    const steamLaunch = preferSteamLaunch({
      steamExePath: steamExe,
      gesourceDir: check.gesourceDir,
      connectArgs: args,
    });
    if (steamLaunch) {
      launchPath = steamLaunch.exePath;
      args = steamLaunch.args;
      spawnOpts = {
        ...spawnOpts,
        extraWatchImages: steamLaunch.watchImages,
        successImages: ["hl2.exe"],
        bootstrapGraceMs: 20000,
      };
    } else {
      spawnOpts = {
        ...spawnOpts,
        extraWatchImages: ["hl2.exe", "gesource_run.exe"],
        bootstrapGraceMs: 15000,
      };
    }
  }

  try {
    experience.send({phase:"stage",slug,message:"Starting the game…"});
    await spawnWithElevationFallback(slug, launchPath, args, spawnOpts);
    if (openborBorderless) {
      const gamePid = activeLaunches.get(slug)?.child?.pid;
      const script = [path.join(process.resourcesPath || "", "scripts", "borderless-game.ps1"),
        path.join(__dirname,"resources","scripts","borderless-game.ps1")].find(file => fs.existsSync(file));
      if (gamePid && script) {
        const helper = spawn("powershell.exe", ["-NoProfile","-ExecutionPolicy","Bypass","-File",script,
          "-GameProcessId",String(gamePid),"-ExecutablePath",launchPath], {windowsHide:true,stdio:"ignore"});
        helper.on("error", error => console.warn("[openbor] fullscreen helper:",error.message));
        helper.on("exit", code => {if (code) console.warn("[openbor] fullscreen helper did not complete");});
        helper.unref();
      }
    }
  } catch (err) {
    const rawMessage = err?.message || String(err);
    const exeName = path.basename(launchPath || "") || "game";
    /*
     * Both branches below already read this, and neither declared it — the
     * name is defined in two other functions, so nothing failed to parse and
     * the reference only threw when a launch error was being *reported*. That
     * turned any failure here into "ReferenceError: isJar is not defined",
     * hiding the real reason, and surfaced on GoldenEye Source even though the
     * game itself had started.
     *
     * Read from launchPath at this point rather than where it is first set,
     * because the YSoccer online path reassigns it after that.
     */
    const isJar = /\.jar$/i.test(launchPath || "");
    let code = "UNKNOWN";
    let message = rawMessage;
    const classified = classifyLaunchFailure(err, launchPath, {
      morrowindDataFound: openMwLaunchStatus?.morrowindDataFound,
      editionSlug: info.editionSlug || edSlug,
      gameSlug: slug,
      steamAppId: targetSteamAppId || undefined,
      isSteam: steamRuntime.needsSteam,
    });
    if (classified.code !== "UNKNOWN") {
      code = classified.code;
      message = classified.message;
    } else if (err?.code === "SHELL_LAUNCH_BLOCKED" || /bat\/\.cmd launcher/i.test(rawMessage)) {
      code = "SHELL_LAUNCH_BLOCKED";
    } else if (/outside allowed install locations/i.test(rawMessage)) {
      code = "SPAWN_PATH_DENIED";
      /*
       * Reached by installs located before the launcher started remembering
       * the folders people pick. The original wording described a rule and
       * offered no way out of it, which reads as the game being broken. Using
       * Locate again is a single click and now records the folder for good.
       */
      message =
        "PlayBound does not recognise this install folder. Click Locate and pick the game's " +
        "executable again — that tells PlayBound the folder is yours and it will be remembered.";
    } else if (err?.code === "DOSBOX_MISSING" || err?.code === "DOS_EXECUTABLE" || /DOS-era \(16-bit\)/i.test(rawMessage)) {
      code = err?.code === "DOSBOX_MISSING" ? "DOSBOX_MISSING" : "DOS_EXECUTABLE";
      message = rawMessage.includes("Couldn't install DOSBox")
        ? rawMessage
        : dosExecutableMessage(exeName);
    } else if (err?.code === "EACCES" || /\bEACCES\b/.test(rawMessage)) {
      /*
       * Windows has no single meaning for EACCES here: libuv reports it for
       * ERROR_ACCESS_DENIED and for ERROR_ELEVATION_REQUIRED alike, so an
       * installer stub demanding UAC and an antivirus block look identical.
       * Name both rather than echoing the raw `spawn <path> EACCES`.
       */
      code = "SPAWN_EACCES";
      message =
        process.platform === "linux"
          ? `Couldn't run ${exeName} — it may be missing execute permission. Try Open Folder, or reinstall so PlayBound can fix permissions.`
          : `Windows blocked ${exeName} from starting. It may need administrator rights, or antivirus may be holding it — try Open Folder and running it once yourself, or use Locate to pick the game executable.`;
    } else if (
      err?.code === "UNKNOWN" ||
      /^spawn\s+UNKNOWN/i.test(rawMessage) ||
      /spawn\s+unknown/i.test(rawMessage)
    ) {
      code = "SPAWN_UNKNOWN";
      message = `Windows could not start ${exeName}. Open Folder and try the game directly to see Windows' specific error. If Windows blocks it, check Windows Security; if the file is damaged, reinstall this edition.`;
    } else if (err?.code === "ENOENT" || /ENOENT|not runnable|file missing/i.test(rawMessage)) {
      code = "SPAWN_ENOENT";
    }

    const failureExtras = {
      exitCode: classified.exitCode != null ? classified.exitCode : err?.exitCode,
      signal: classified.signal || err?.signal || undefined,
      stderrTail: classified.stderrTail || (err?.stderrTail ? String(err.stderrTail).slice(0, 2048) : undefined),
      exeBasename: classified.exeBasename || path.basename(launchPath || "") || undefined,
      morrowindDataFound:
        typeof openMwLaunchStatus?.morrowindDataFound === "boolean"
          ? openMwLaunchStatus.morrowindDataFound
          : undefined,
      openmwCfgWritten:
        typeof openMwLaunchStatus?.openmwCfgWritten === "boolean"
          ? openMwLaunchStatus.openmwCfgWritten
          : undefined,
    };

    // Offer one-click managed Java install, then retry once.
    if (code === "JAVA_MISSING") {
      const offered = await offerManagedJavaInstall({ gameTitle: entry?.title || slug });
      if (offered.installed) {
        try {
          await spawnTrackedExe(slug, launchPath, args, { inputMode: opts?.inputMode, env: launchEnv, editionSlug: info.editionSlug || edSlug });
          // Fall through to success path below via jumping past failure
          void telemetry.editionLaunched(
            editionInfoFor(slug, {
              partyId: join?.partyId || opts?.partyId || opts?.receiptPartyId,
              version: info.version,
              editionSlug: info.editionSlug || edSlug,
            })
          );
          const settingsOk = loadSettings();
          if (!settingsOk.recentlyPlayed) settingsOk.recentlyPlayed = {};
          settingsOk.recentlyPlayed[slug] = { lastPlayed: new Date().toISOString() };
          saveSettings(settingsOk);
          try {
            const st = loadState();
            const g = ensureGameInstallRecord(st[slug]);
            if (g.editions?.[edSlug]) {
              g.editions[edSlug].installedAt = new Date().toISOString();
              syncGameInstallSummary(g);
              st[slug] = g;
              saveState(st);
            }
          } catch {
            /* ignore */
          }
          return {
            status: "launched",
            connect: args.length > 0 && join?.host ? `${join.host}:${join.port}` : null,
            manualConnect: Boolean(join?.host && join?.port && !connectArgs?.length),
            editionSlug: info.editionSlug || edSlug,
            javaInstalled: true,
          };
        } catch (retryErr) {
          const retryClassified = classifyLaunchFailure(retryErr, launchPath, {
            morrowindDataFound: openMwLaunchStatus?.morrowindDataFound,
            editionSlug: info.editionSlug || edSlug,
            gameSlug: slug,
          });
          const retryCode =
            retryClassified.code !== "UNKNOWN"
              ? retryClassified.code
              : retryErr?.code || (isJar ? "JAVA_EARLY_EXIT" : "SPAWN_FAILED");
          const retryMessage =
            retryClassified.code !== "UNKNOWN"
              ? retryClassified.message
              : retryErr?.message || String(retryErr);
          void telemetry.launchFailed({
            ...editionInfoFor(slug, {
              version: info.version,
              editionSlug: info.editionSlug || edSlug,
            }),
            code: retryCode,
            message: retryMessage,
            phase: "spawn-after-java-install",
            morrowindDataFound: failureExtras.morrowindDataFound,
            openmwCfgWritten: failureExtras.openmwCfgWritten,
            exitCode: retryClassified.exitCode != null ? retryClassified.exitCode : retryErr?.exitCode,
            signal: retryClassified.signal || retryErr?.signal || undefined,
            stderrTail:
              retryClassified.stderrTail ||
              (retryErr?.stderrTail ? String(retryErr.stderrTail).slice(0, 2048) : undefined),
            exeBasename: retryClassified.exeBasename || path.basename(launchPath || "") || undefined,
          });
          const reportedRetryErr = retryErr instanceof Error ? retryErr : new Error(retryMessage);
          reportedRetryErr.__launchFailedReported = true;
          throw reportedRetryErr;
        }
      }
      if (offered.cancelled) {
        void telemetry.launchFailed({
          ...editionInfoFor(slug, {
            version: info.version,
            editionSlug: info.editionSlug || edSlug,
          }),
          code: "JAVA_MISSING",
          message: "User declined managed Java install",
          phase: "spawn",
          ...failureExtras,
        });
        const declinedErr = new Error(
          "Java 17+ is required. Install it from Settings → This PC, then try again."
        );
        declinedErr.__launchFailedReported = true;
        throw declinedErr;
      }
      if (offered.error) {
        void telemetry.launchFailed({
          ...editionInfoFor(slug, {
            version: info.version,
            editionSlug: info.editionSlug || edSlug,
          }),
          code: "JAVA_MISSING",
          message: offered.error,
          phase: "java-install",
          ...failureExtras,
        });
        const javaInstallErr = new Error(
          `Couldn’t install Java automatically (${offered.error}). Install JDK 17+ from https://adoptium.net/ or retry from Settings.`
        );
        javaInstallErr.__launchFailedReported = true;
        throw javaInstallErr;
      }
    }

    void telemetry.launchFailed({
      ...editionInfoFor(slug, {
        version: info.version,
        editionSlug: info.editionSlug || edSlug,
      }),
      code,
      message,
      phase: "spawn",
      ...failureExtras,
    });
    const out = new Error(message);
    out.code = code;
    out.exitCode = failureExtras.exitCode;
    out.signal = failureExtras.signal;
    out.stderrTail = failureExtras.stderrTail;
    out.exeBasename = failureExtras.exeBasename;
    out.morrowindDataFound = failureExtras.morrowindDataFound;
    out.openmwCfgWritten = failureExtras.openmwCfgWritten;
    out.recoveryEditionSlug = info.editionSlug || edSlug;
    out.recoveryVersion = info.version || entry?.versionLabel;
    out.__launchFailedReported = true;
    throw out;
  }

  void telemetry.editionLaunched(
    editionInfoFor(slug, {
      partyId: join?.partyId || opts?.partyId || opts?.receiptPartyId,
      version: info.version,
      editionSlug: info.editionSlug || edSlug,
    })
  );

  const settings = loadSettings();
  if (!settings.recentlyPlayed) settings.recentlyPlayed = {};
  const currentRecent = settings.recentlyPlayed[slug] || {};
  const newLaunchCount = Number(currentRecent.launchCount || 0) + 1;
  settings.recentlyPlayed[slug] = {
    ...currentRecent,
    lastPlayed: new Date().toISOString(),
    launchCount: newLaunchCount,
  };
  saveSettings(settings);

  // Touch summary so "primary" edition matches last played.
  try {
    const st = loadState();
    const g = ensureGameInstallRecord(st[slug]);
    if (g.editions?.[edSlug]) {
      g.editions[edSlug].installedAt = new Date().toISOString();
      g.editions[edSlug].launchCount = newLaunchCount;
      syncGameInstallSummary(g);
      st[slug] = g;
      saveState(st);
    }
  } catch {
    /* ignore */
  }

  // Resolve controls and quit guidance for all games
  const controls = resolveControlsForGame(slug, entry, info.editionSlug || edSlug);
  const howToQuit = resolveQuitHint(slug);

  // Resolve First Play Steps and Multiplayer Gaming Steps
  const editionObj = require("./services/launchArtwork").editionForDisplay(entry, info.editionSlug || edSlug);
  const rawFirstPlay =
    (Array.isArray(editionObj?.firstPlaySteps) && editionObj.firstPlaySteps.length > 0)
      ? editionObj.firstPlaySteps
      : (Array.isArray(entry?.firstPlaySteps) && entry.firstPlaySteps.length > 0)
      ? entry.firstPlaySteps
      : null;

  const rawMultiplayer =
    (Array.isArray(editionObj?.multiplayerGamingSteps) && editionObj.multiplayerGamingSteps.length > 0)
      ? editionObj.multiplayerGamingSteps
      : (Array.isArray(entry?.multiplayerGamingSteps) && entry.multiplayerGamingSteps.length > 0)
      ? entry.multiplayerGamingSteps
      : null;

  const formatStepList = (stepsList) => {
    if (!Array.isArray(stepsList)) return null;
    const fullAddress = join?.host && join?.port ? `${join.host}:${join.port}` : (join?.host || "");
    return stepsList.map((s) => {
      if (typeof s === "string") {
        return s
          .replace(/\{address\}/g, fullAddress)
          .replace(/\{host\}/g, join?.host || "")
          .replace(/\{port\}/g, String(join?.port || ""));
      }
      if (s && typeof s === "object" && s.text) {
        return {
          ...s,
          text: s.text
            .replace(/\{address\}/g, fullAddress)
            .replace(/\{host\}/g, join?.host || "")
            .replace(/\{port\}/g, String(join?.port || "")),
        };
      }
      return s;
    });
  };

  let firstPlaySteps = formatStepList(rawFirstPlay);
  if (Array.isArray(firstPlaySteps)) {
    // Filter out redundant escape hints if present, because howToQuit displays it prominently
    firstPlaySteps = firstPlaySteps.filter((s) => {
      const txt = String(s?.text || s).toLowerCase();
      return !txt.includes("escape on the host keyboard") && !txt.includes("leave the match") && !txt.includes("leave the game");
    });
    if (!firstPlaySteps.length) firstPlaySteps = null;
  }
  const multiplayerGamingSteps = formatStepList(rawMultiplayer);

  return {
    status: "launched",
    slug,
    title: entry?.title || slug,
    controls,
    howToQuit,
    connect: args.length > 0 && join?.host ? `${join.host}:${join.port}` : null,
    manualConnect: Boolean(join?.host && join?.port && !connectArgs?.length),
    editionSlug: info.editionSlug || edSlug,
    launchCount: newLaunchCount,
    inputMode: opts?.inputMode,
    firstPlaySteps,
    multiplayerGamingSteps,
  };
}

/** @type {Map<string, { child: import("child_process").ChildProcess, imageNames: string[], pollTimer: ReturnType<typeof setInterval> | null, settleTimer: ReturnType<typeof setTimeout> | null }>} */
const activeLaunches = new Map();
const saveOperationGuard = require("./services/saveOperationGuard").createSaveOperationGuard({
  isRunning: (slug) => activeLaunches.has(slug),
});
const GAME_EXIT_DEBOUNCE_MS = 3000;
const GAME_RUNNING_POLL_MS = 10000;

/** Take back the catalog settings that only apply while a game is open. */
function undoPlayConfigs(slug, editionSlug) {
  const game = loadState()[slug];
  const edition = editionSlug || game?.editionSlug || DEFAULT_EDITION_SLUG;
  const info = game?.editions?.[edition];
  void catalogFixes.undoAfterPlay(catalogFixes.mergeFixes(catalogEntry(slug)?.fixes, info?.editionFixes), {
    slug, editionSlug: edition, info, platform: process.platform,
  });
}

function sendGameExited(slug, editionSlug, child) {
  experience.end(slug);
  require("./services/openborSession").restore(slug);
  undoPlayConfigs(slug, editionSlug);
  // Stale crop data from this game must not leak into the next one's stream.
  lastCropRect = null;
  cropMeasuredForSlug = null;
  cropMeasurePromise = null;
  lastGameMonitor = null;
  stopCropTracking();
  // Reported from here rather than the renderer so a session still closes when
  // the window is hidden to the tray or the game outlived the launcher UI.
  void telemetry.editionExited(editionInfoFor(slug, { editionSlug, exitCode: child?.exitCode, signal: child?.signalCode }));
  void snapshotSavesAfterPlay(slug, editionSlug, saveOperations, reportSaveOperation);
  try {
    void deviceControllerStorage.onGameExited(app.getPath("userData"), slug);
  } catch (err) {
    console.warn("[device-controller] onGameExited error:", err?.message || err);
  }
  // Crash-safety: this runs on both a clean exit and a killed/crashed
  // process (see both onSpawnedProcessGone branches that call this), so it
  // must release every synthetic key/button PlayBound Controls could be
  // holding regardless of how the game actually stopped.
  gamepadBridge.deactivatePlayBoundControls();
  notifyPlayBoundControlsState(false);
  // Remote Play's client PC needs to learn the stream ended so it can close
  // its game-view window — but this must NOT change behavior for a real
  // couch party or the solo phone-controller session, both of which stay
  // open after exit exactly as they do today. Gated on the remotePlay
  // marker set only by handleRemotePlayRequest below.
  if (couchHost?.getState?.()?.session?.remotePlay) {
    void endRemotePlaySession("player_exit").catch((err) => {
      console.warn("[remote-play] session end on exit failed:", err?.message || err);
    });
  }
  if (win && !win.isDestroyed()) {
    win.webContents.send("game-exited", { slug });
    const steamId=catalogEntry(slug)?.steamAppId || /^custom-steam-(\d+)$/.exec(slug)?.[1];
    if(steamId && loadSettings().launcherToken){
      void launcherJson("/api/library/steam-achievements",{method:"POST",body:{appId:String(steamId),afterPlay:true},timeoutMs:12000}).catch(()=>{});
    }
  }
}

function playingGameSlug() {
  return activeLaunches.keys().next().value || null;
}

function sendGameStarted(slug) {
  if (win && !win.isDestroyed()) {
    win.webContents.send("game-started", { slug });
  }
}

/*
 * Tell the renderer when the machine has been left alone.
 *
 * A launcher sitting open on an unattended desk polls exactly as hard as one
 * somebody is using — the renderer cannot tell the difference, because it sees
 * no input in either case once another window has focus. Only the main process
 * can ask the OS, so it does, and pushes the answer in for pollGate to use.
 *
 * Ten minutes is chosen to be obviously past "thinking about it" and well
 * short of a lunch break. Checked once a minute, which is cheap and means the
 * worst case for coming back is one stale minute — and any real activity
 * (a live party, a running game) ignores this signal entirely anyway.
 */
const SYSTEM_IDLE_THRESHOLD_S = 10 * 60;
const SYSTEM_IDLE_CHECK_MS = 60_000;
let systemIdleTimer = null;
let systemIdleState = false;

function broadcastSystemIdle(idle) {
  for (const target of [win, friendsWin, overlayWin]) {
    if (target && !target.isDestroyed()) {
      try {
        target.webContents.send("system-idle", { idle });
      } catch {
        /* a window closing mid-broadcast is not an error */
      }
    }
  }
}

function startSystemIdleWatch() {
  if (systemIdleTimer) return;
  systemIdleTimer = setInterval(() => {
    let idle = false;
    try {
      idle = powerMonitor.getSystemIdleTime() >= SYSTEM_IDLE_THRESHOLD_S;
    } catch {
      // No idle information available on this platform: never suspend on it.
      idle = false;
    }
    if (idle === systemIdleState) return;
    systemIdleState = idle;
    broadcastSystemIdle(idle);
  }, SYSTEM_IDLE_CHECK_MS);
  // Waking the machine is the one moment we know the answer without asking.
  for (const [pause, resume] of [["suspend", "resume"], ["lock-screen", "unlock-screen"]]) {
    powerMonitor.on(pause, () => telemetry.pausePlay(pause, true));
    powerMonitor.on(resume, () => telemetry.pausePlay(pause, false));
  }
  powerMonitor.on("unlock-screen", () => {
    systemIdleState = false;
    broadcastSystemIdle(false);
  });
  powerMonitor.on("resume", () => {
    systemIdleState = false;
    broadcastSystemIdle(false);
  });
}

function clearLaunchTracking(slug, { beat = false } = {}) {
  const launch = activeLaunches.get(slug);
  if (!launch) return;
  if (launch.settleTimer) clearTimeout(launch.settleTimer);
  if (launch.pollTimer) clearInterval(launch.pollTimer);
  activeLaunches.delete(slug);
  if (overlayGuide?.slug === slug) overlayGuide = null;
  if (beat) void beatLauncherPresence();
}

/**
 * Last computed crop rectangle (fractions 0-1 of the captured frame) for the
 * game actually filling — or not filling — the streamed monitor. Screen
 * capture always grabs the whole monitor (see setDisplayMediaRequestHandler);
 * this is how a viewer still only sees the game rather than the desktop
 * around it, without needing the buggy per-window Chromium capture path.
 * Single slot: only one game is ever being couch-streamed at a time.
 */
let lastCropRect = null;

/**
 * Slug measureGameWindowForCrop() has already measured for the CURRENT
 * launch. setDisplayMediaRequestHandler calls measureGameWindowForCrop on
 * every single getDisplayMedia() request, and couch.js's onCouchCropRect
 * handler deliberately forces one fresh getDisplayMedia() call in response
 * to each crop-rect push it receives (to discard a possibly-stale
 * pre-display-mode-switch capture — see markStreamStale's docstring).
 * Without this guard those two behaviors feed each other forever: measure
 * -> push rect -> forced recapture -> measure again -> push again..., an
 * infinite loop that pegs the process spawning PowerShell nonstop, restarts
 * the capture/canvas pipeline every few milliseconds so it never settles,
 * and starves the couch-signal IPC channel (seen live on Open Tyrian as
 * "couch-signal-post ... TimeoutError" spam and a phone controller that
 * never finished connecting). One measurement per launch is enough — it
 * still runs after the same settle delay, and the one guaranteed follow-up
 * capture the crop-rect handler forces is exactly the "discard the
 * possibly-stale capture" retry it was meant to trigger, not the start of
 * another round.
 */
let cropMeasuredForSlug = null;
/** The in-flight or finished measurement for cropMeasuredForSlug, so the capture handler can wait for it. */
let cropMeasurePromise = null;
/**
 * The monitor the game window is on, in physical pixels ({ x, y, width, height }),
 * from the same measurement. The capture handler streams that screen — not
 * whichever monitor looks busiest, which picked a browser playing video over
 * TMNT on another monitor, then cropped the browser to the game's rect.
 */
let lastGameMonitor = null;

function parseMonitorRect(text) {
  const m = /MONITOR=(-?\d+),(-?\d+),(-?\d+),(-?\d+)/.exec(String(text || ""));
  if (!m) return null;
  const [l, t, r, b] = m.slice(1).map(Number);
  return r > l && b > t ? { x: l, y: t, width: r - l, height: b - t } : null;
}

function parseRectPair(text) {
  // e.g. "RECT=100,200,1620,1400 MONITOR=0,0,3840,2160" — coordinates can be
  // negative for a monitor positioned left of / above the primary.
  const rectMatch = /RECT=(-?\d+),(-?\d+),(-?\d+),(-?\d+)/.exec(text);
  const monMatch = /MONITOR=(-?\d+),(-?\d+),(-?\d+),(-?\d+)/.exec(text);
  if (!rectMatch || !monMatch) return null;
  const [, wl, wt, wr, wb] = rectMatch.map(Number);
  const [, ml, mt, mr, mb] = monMatch.map(Number);
  const monW = mr - ml;
  const monH = mb - mt;
  if (!(monW > 0) || !(monH > 0)) return null;
  const clamp01 = (n) => Math.max(0, Math.min(1, n));
  const left = clamp01((wl - ml) / monW);
  const top = clamp01((wt - mt) / monH);
  const width = clamp01((wr - wl) / monW);
  const height = clamp01((wb - wt) / monH);
  if (width <= 0 || height <= 0) return null;
  // Window already fills (or overfills, e.g. borderless-fullscreen slightly
  // beyond the visible monitor rect) the monitor — no crop needed.
  if (left <= 0.01 && top <= 0.01 && width >= 0.98 && height >= 0.98) return null;
  if (looksLikeScaledFullscreen(text, { left, top, width, height }, monW, monH)) return null;
  return { left, top, width, height };
}

const WS_POPUP = 0x80000000;
const WS_CAPTION = 0x00c00000;
const WS_THICKFRAME = 0x00040000;

/**
 * A fullscreen game whose swapchain is smaller than the monitor, scaled up by
 * the GPU/Windows (fullscreen optimizations). Its window still reports the
 * swapchain size: Castlevania ReVamped fullscreen on a 4K screen measures as
 * a 1920x1080 window in the middle, while the screen capture shows the game
 * filling the whole monitor — so cropping to the window zoomed the stream to
 * its centre quarter. Windowed, the same game is the same 1920x1080 rect but
 * with WS_POPUP set (style 94000000 vs 14000000), and that crop is right.
 *
 * Treated as fullscreen: no caption, no sizing frame, no WS_POPUP, centred,
 * and the monitor's aspect ratio. Anything else keeps its crop.
 */
function looksLikeScaledFullscreen(text, rect, monW, monH) {
  const styleMatch = /STYLE=([0-9A-F]{8})/i.exec(String(text || ""));
  if (!styleMatch) return false;
  const style = parseInt(styleMatch[1], 16) >>> 0;
  if (style & (WS_POPUP | WS_CAPTION | WS_THICKFRAME)) return false;
  const centred =
    Math.abs(rect.left + rect.width / 2 - 0.5) < 0.01 && Math.abs(rect.top + rect.height / 2 - 0.5) < 0.01;
  const sameAspect = Math.abs((rect.width * monW) / (rect.height * monH) - monW / monH) < 0.02;
  return centred && sameAspect;
}

/**
 * Measure a running game's on-screen window rect, generically, for any game
 * being couch-streamed (Remote Play or a real couch/online-multiplayer
 * party) — never resizes or otherwise touches the game's own window.
 *
 * This used to also SW_MAXIMIZE the window and send it Alt+Enter (to try to
 * fill the monitor, or break a game out of exclusive fullscreen). Outrun
 * showed why that's a real regression risk, not just a "doesn't help"
 * no-op: it rendered visibly broken — cropped to its original small size
 * in the corner of the now-larger window — ON THE HOST'S OWN SCREEN,
 * nothing to do with streaming at all. Some games/engines just don't
 * re-render their framebuffer when their window is resized out from under
 * them. Capture only ever grabs the whole screen (see
 * setDisplayMediaRequestHandler — per-window capture was removed to fix a
 * separate real Chromium/DXGI cropping bug), so a windowed game still needs
 * ITS RECT measured and cropped to — this function does exactly that and
 * nothing else now. Mirrors the existing Pokemon-Online-specific maximize
 * block above (which is untouched — that one game is a known-good case),
 * generalized to any OTHER game via its own tracked process names, but
 * strictly measure-only. A game that genuinely needs exclusive-fullscreen
 * broken out of (bstars2-style — see maximize-window.ps1's own Alt+Enter
 * path) is a known, accepted limitation for now rather than something
 * applied blindly to every game.
 */
function measureGameWindowForCrop(slug) {
  if (process.platform !== "win32" || !slug) return Promise.resolve(null);
  if (cropMeasuredForSlug === slug && cropMeasurePromise) return cropMeasurePromise;
  cropMeasuredForSlug = slug;
  cropMeasurePromise = new Promise((resolve) => measureGameWindowNow(slug, resolve));
  return cropMeasurePromise;
}

function measureGameWindowNow(slug, done) {
  try {
    const imageNames = activeLaunches.get(slug)?.imageNames || [];
    const targets = imageNames.map((n) => String(n).replace(/\.exe$/i, "")).filter(Boolean);
    if (!targets.length) {
      // imageNames may not be populated yet this early — allow a retry on
      // the next getDisplayMedia() call rather than giving up for the launch.
      cropMeasuredForSlug = null;
      cropMeasurePromise = null;
      done(null);
      return;
    }
    const candidates = [
      path.join(process.resourcesPath || "", "scripts", "maximize-window.ps1"),
      path.join(__dirname, "resources", "scripts", "maximize-window.ps1"),
    ];
    const script = candidates.find((p) => p && fs.existsSync(p));
    if (!script) {
      done(null);
      return;
    }
    const debugLog = (msg) => {
      if (win && !win.isDestroyed()) win.webContents.send("couch-status", { message: msg });
    };
    debugLog(`[measure] checking window rect for: ${targets.join(", ")}`);
    const bg = spawn(
      "powershell.exe",
      ["-ExecutionPolicy", "Bypass", "-File", script, "--measure-only", ...targets],
      {
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      }
    );
    let out = "";
    bg.stdout?.on("data", (d) => {
      out += d.toString();
    });
    bg.on("close", (code) => {
      debugLog(`[measure] exit=${code} ${out.trim()}`);
      const monitor = code === 0 ? parseMonitorRect(out) : null;
      if (!monitor) {
        // Remote Play may request capture while a newly launched game is
        // still creating its window. A miss is not a completed measurement:
        // let the next capture attempt look for the actual game window.
        cropMeasuredForSlug = null;
        cropMeasurePromise = null;
        done(null);
        return;
      }
      lastCropRect = parseRectPair(out);
      lastGameMonitor = monitor;
      if (win && !win.isDestroyed()) win.webContents.send("couch-crop-rect", lastCropRect);
      debugLog(`[measure] crop rect: ${lastCropRect ? JSON.stringify(lastCropRect) : "none (fills monitor)"}`);
      startCropTracking(slug, script, targets);
      done(lastGameMonitor);
    });
    bg.on("error", () => {
      cropMeasuredForSlug = null;
      cropMeasurePromise = null;
      done(null);
    });
    bg.unref();
  } catch (err) {
    if (win && !win.isDestroyed()) {
      win.webContents.send("couch-status", { message: `[measure] error: ${err?.message || err}` });
    }
    done(null);
  }
}

/*
 * Keep the crop in step with the game window for as long as it streams.
 *
 * The first measurement runs when capture starts, which for many games is
 * before they switch to fullscreen: Castlevania ReVamped measured as a
 * 1920x1080 window in the middle of a 4K screen, then went fullscreen, and the
 * stream kept cropping that middle quarter — the client saw a zoomed-in
 * picture. Re-measuring every few seconds also follows windowed <-> fullscreen
 * toggles and a player moving or resizing the window.
 */
const CROP_TRACK_MS = 3000;
let cropTrackTimer = null;
let cropTrackSlug = null;

function stopCropTracking() {
  if (cropTrackTimer) clearInterval(cropTrackTimer);
  cropTrackTimer = null;
  cropTrackSlug = null;
}

function startCropTracking(slug, script, targets) {
  if (cropTrackSlug === slug && cropTrackTimer) return;
  stopCropTracking();
  cropTrackSlug = slug;
  let inFlight = false;
  cropTrackTimer = setInterval(() => {
    if (!activeLaunches.has(slug) || !couchHost?.getState?.()?.active) {
      stopCropTracking();
      return;
    }
    if (inFlight) return;
    inFlight = true;
    let out = "";
    const bg = spawn("powershell.exe", ["-ExecutionPolicy", "Bypass", "-File", script, "--measure-only", ...targets], {
      windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"],
    });
    bg.stdout?.on("data", (d) => {
      out += d.toString();
    });
    bg.on("error", () => {
      inFlight = false;
    });
    bg.on("close", (code) => {
      inFlight = false;
      if (cropTrackSlug !== slug || code !== 0) return;
      // A minimized window reports -32000 coordinates; that is not a new
      // layout, so keep cropping the last real one until it is restored.
      if (/RECT=-3200\d/.test(out)) return;
      const monitor = parseMonitorRect(out);
      if (!monitor) return;
      const next = parseRectPair(out);
      if (JSON.stringify(next) === JSON.stringify(lastCropRect)) return;
      // A different monitor size means the game switched the display mode
      // (exclusive fullscreen): the running capture is stale and must be
      // restarted, which is what the full couch-crop-rect push does. A window
      // that only moved or resized needs nothing but the new crop.
      const modeChanged =
        !lastGameMonitor || lastGameMonitor.width !== monitor.width || lastGameMonitor.height !== monitor.height;
      lastCropRect = next;
      lastGameMonitor = monitor;
      if (win && !win.isDestroyed()) {
        win.webContents.send(modeChanged ? "couch-crop-rect" : "couch-crop-update", lastCropRect);
        win.webContents.send("couch-status", {
          message: `[measure] window changed, crop rect: ${lastCropRect ? JSON.stringify(lastCropRect) : "none (fills monitor)"}`,
        });
      }
    });
    bg.unref();
  }, CROP_TRACK_MS);
  cropTrackTimer.unref?.();
}

function onSpawnedProcessGone(slug) {
  const launch = activeLaunches.get(slug);
  if (!launch) return;
  if (launch.settleTimer) clearTimeout(launch.settleTimer);
  launch.settleTimer = setTimeout(() => {
    const current = activeLaunches.get(slug);
    if (!current) return;
    if (isAnyImageRunning(current.imageNames)) {
      if (current.pollTimer) clearInterval(current.pollTimer);
      /*
       * Two consecutive confirmed misses, not one. Beyond the probe-failure
       * fix in probeImagesRunning, a game can be legitimately absent from the
       * process list for an instant while handing off between executables —
       * the bootstrap pattern this poll exists to support in the first place
       * (OpenRA -> RedAlert). One sample is not evidence a session ended.
       * Costs at most one extra poll interval before a real exit registers.
       */
      let confirmedGone = 0;
      current.pollTimer = setInterval(() => {
        const { running, certain } = probeImagesRunning(current.imageNames);
        if (running || !certain) {
          confirmedGone = 0;
          return;
        }
        confirmedGone += 1;
        if (confirmedGone < 2) return;
        clearLaunchTracking(slug, { beat: true });
        sendGameExited(slug, current.editionSlug);
      }, GAME_RUNNING_POLL_MS);
    } else {
      clearLaunchTracking(slug, { beat: true });
      sendGameExited(slug, current.editionSlug, current.child);
    }
  }, GAME_EXIT_DEBOUNCE_MS);
}

/**
 * Spawn a game exe (detached so it can outlive the launcher) and watch for exit.
 * Handles short bootstrap processes (e.g. OpenRA.exe → RedAlert.exe) by polling
 * catalog exeHint image names after the child exits.
 * Rejects on immediate spawn failure (ENOENT / missing Java) so Play Now is not a false success.
 * All launches wait briefly so a process that dies instantly is not reported as success.
 *
 * @param {object} [opts]
 * @param {string[]} [opts.extraWatchImages] Additional process images (e.g. hl2.exe)
 * @param {string[]} [opts.successImages] If set, success requires one of these running
 *   (Steam -applaunch stays alive forever — do not treat steam.exe alone as success).
 * @param {number} [opts.bootstrapGraceMs] After exit 0 / while waiting for successImages
 */
async function spawnTrackedExe(slug, exePath, args = [], opts = {}) {
  clearLaunchTracking(slug);
  const imported = loadState()[slug];
  const exactImport = (imported?.custom && imported.exe && sameFsPath(imported.exe,exePath)) ||
    Object.values(imported?.editions || {}).some(edition => edition.importedExisting && edition.exe && sameFsPath(edition.exe,exePath));
  if (!exactImport && !isAllowedExecutablePath(exePath)) {
    throw new Error("Executable path is outside allowed install locations");
  }
  exePath = ensureUnixExecutable(exePath);
  const isJar = /\.jar$/i.test(exePath);
  const gogId = (opts.editionSlug || DEFAULT_EDITION_SLUG) === DEFAULT_EDITION_SLUG
    ? catalogEntry(slug)?.gogPresenceId : undefined;
  const steamId = gogId && steamAppIdFor(catalogEntry(slug));
  const steamNative = steamId && !/^(dosbox.*|scummvm|retroarch)\.exe$/i.test(path.basename(exePath)) &&
    steamAppIdFromLibraryPath(exePath) === String(steamId);
  const verifiedGog = gogId && !steamNative ? process.platform === "win32" && !opts.custom &&
    await require("./services/main/gogPresence").verifiedGogLaunch(gogId, exePath, args) : undefined;
  const EARLY_WATCH_MS = 2000;
  const BOOTSTRAP_GRACE_MS = Math.max(0, Number(opts.bootstrapGraceMs) || 0);
  const successImages = Array.isArray(opts.successImages)
    ? opts.successImages.map(normalizeProcessImageName).filter(Boolean)
    : [];

  // Pin the actual resolved target/argv before every tracked process creation,
  // including elevation/Java retries and direct launch callers.
  opts = { ...opts, editionSlug: opts.editionSlug || loadState()[slug]?.editionSlug || DEFAULT_EDITION_SLUG };
  const fixes = catalogFixes.mergeFixes(catalogEntry(slug)?.fixes,
    loadState()[slug]?.editions?.[opts.editionSlug]?.editionFixes);
  const javaLaunch = fixes?.javaClasspath && exactImport && /\.jar$/i.test(exePath)
    ? await require("./services/launchFixes/javaClasspath").prepare(exePath, fixes.javaClasspath)
    : null;
  await saveOperations.captureLaunch(slug, opts.editionSlug, saveContextFor(slug, opts.editionSlug, {
    executable: exePath, args, cwd: opts.cwd || GameLauncher.resolveWorkingDirectory(exePath, slug),
    retroArchLaunch: opts.retroArchSaveLaunch ? { ...opts.retroArchSaveLaunch, args } : null,
  }));
  let child;
  try {
    child = GameLauncher.spawnGame(exePath, args, {
      gameSlug: slug,
      fixes, javaLaunch,
      needsDosBox: Boolean(catalogEntry(slug)?.needsDosBox),
      /*
       * Never inferred from a failure — Windows reports "needs elevation" and
       * "antivirus blocked this" as the same EACCES, so guessing would throw a
       * UAC prompt at people whose real problem was Defender.
       *
       * Two sources, because one is not enough: the catalog flag covers curated
       * titles, and the remembered answer covers everything else — including
       * games added by hand, which have no catalog row to carry a flag.
       * An explicit opts.elevate is the retry below saying it already asked.
       */
      elevate:
        opts.elevate ??
        Boolean(
          !isXrEngineLaunch(exePath, slug) &&
          (catalogEntry(slug)?.needsAdmin ||
            elevationRemembered(slug) ||
            (process.platform === "win32" && isLostAlphaElevatedLaunch(exePath, slug)))
        ),
      env: opts.env,
      cwd: opts.cwd,
    });
  } catch (err) {
    const msg =
      err?.code === "JAVA_MISSING" || /Java 17\+/i.test(String(err?.message || ""))
        ? err.message || GameLauncher.JAVA_MISSING_MSG
        : err?.message || String(err);
    // Retain the original spawn site and executable for unhandled failures.
    if (err instanceof Error && err.message === msg) throw err;
    const out = new Error(msg);
    // Keep the classification GameLauncher already made — playGame turns codes
    // like DOSBOX_MISSING into an explanation, and re-wrapping erased them.
    if (err?.code) out.code = err.code;
    throw out;
  }

  const entry = catalogEntry(slug);
  const wrapDos = shouldLaunchThroughDosBox(exePath, { needsDosBox: Boolean(entry?.needsDosBox) });
  const extraWatch = Array.isArray(opts.extraWatchImages)
    ? opts.extraWatchImages.map(normalizeProcessImageName).filter(Boolean)
    : [];
  const gameplayClients = process.platform === "win32" && !opts.custom
    ? clientTargets(slug, entry?.gameplayClients) : undefined;
  const imageNames = [
    ...new Set(
      [
        normalizeProcessImageName(exePath),
        ...(isJar ? ["javaw.exe", "java.exe"] : []),
        ...(wrapDos ? ["dosbox-staging.exe", "dosbox.exe"] : []),
        ...hintProcessNames(entryExeHint(entry)),
        ...extraWatch,
        ...gameImages(slug, gameplayClients, entry?.probeGameplayClient),
        ...successImages,
      ].filter(Boolean)
    ),
  ];

  activeLaunches.set(slug, {
    child,
    custom: Boolean(opts.custom),
    managedRom: opts.managedRom,
    verifiedGog,
    gameplayClients,
    probeGameplayClient: entry?.probeGameplayClient,
    executable: exePath,
    inputMode: opts.inputMode,
    editionSlug: opts.editionSlug,
    imageNames,
    pollTimer: null,
    settleTimer: null,
  });
  watchFirstLaunchAfterUpdate(slug, opts.editionSlug, child);
  watchFirstLaunchAfterModUpdate(slug, child);

  /*
   * Window fixes from the catalog: maximize a window that opens small, or
   * resize one to a set size. `entry.windowSize` / `entry.autoMaximize` are
   * the older recipe fields, still honoured.
   */
  const installedFixes = loadState()[slug]?.editions?.[opts.editionSlug]?.editionFixes;
  const windowFix = catalogFixes.windowFixes(catalogFixes.mergeFixes(entry?.fixes, installedFixes));
  const maximizeTitles =
    windowFix?.maximize?.titles?.length ? windowFix.maximize.titles : entry?.autoMaximize ? ["Pokemon Online", "PDoDLauncher"] : null;
  if (process.platform === "win32" && maximizeTitles) {
    try {
      const candidates = [
        path.join(process.resourcesPath || "", "scripts", "maximize-window.ps1"),
        path.join(__dirname, "resources", "scripts", "maximize-window.ps1"),
      ];
      const script = candidates.find((p) => p && fs.existsSync(p));
      if (script) {
        const bg = spawn("powershell.exe", ["-ExecutionPolicy", "Bypass", "-File", script, ...maximizeTitles], {
          windowsHide: true,
          stdio: "ignore",
        });
        bg.unref();
      }
    } catch {
      /* ignore */
    }
  }

  const resizeFix =
    windowFix?.resize ||
    (entry?.windowSize?.processName
      ? { processName: entry.windowSize.processName, width: entry.windowSize.width || 1280, height: entry.windowSize.height || 720 }
      : null);
  if (process.platform === "win32" && resizeFix) {
    try {
      const candidates = [
        path.join(process.resourcesPath || "", "scripts", "resize-window.ps1"),
        path.join(__dirname, "resources", "scripts", "resize-window.ps1"),
      ];
      const script = candidates.find((p) => p && fs.existsSync(p));
      if (script) {
        const bg = spawn(
          "powershell.exe",
          [
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            script,
            resizeFix.processName,
            String(resizeFix.width),
            String(resizeFix.height),
          ],
          {
            windowsHide: true,
            stdio: "ignore",
          }
        );
        bg.unref();
      }
    } catch {
      /* ignore */
    }
  }

  let earlyStderr = "";
  if (child.stderr) {
    child.stderr.on("data", (chunk) => {
      if (earlyStderr.length < 2048) {
        earlyStderr += chunk.toString("utf8");
      }
    });
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanupChildStreams = () => {
      if (child.stderr) {
        try {
          child.stderr.destroy();
        } catch {
          /* ignore */
        }
      }
    };
    const succeed = () => {
      if (settled) return;
      settled = true;
      cleanupChildStreams();
      try {
        child.unref();
      } catch {
        /* ignore */
      }
      void beatLauncherPresence();
      experience.start(slug,opts.editionSlug);
      sendGameStarted(slug);
      resolve(child);
    };
    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanupChildStreams();
      clearLaunchTracking(slug);
      const code = err?.code;
      if (code === "ENOENT") {
        reject(
          new Error(
            isJar
              ? GameLauncher.JAVA_MISSING_MSG
              : `Couldn't start ${path.basename(exePath)} (file missing or not runnable).`
          )
        );
        return;
      }
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    const firstLineErr = earlyStderr.trim().split(/\r?\n/)[0]?.trim();
    const earlyExitMsg = isJar
      ? (firstLineErr
          ? `The game exited immediately after launch: ${firstLineErr.slice(0, 200)}`
          : GameLauncher.JAVA_EARLY_EXIT_MSG)
      : `The game exited immediately after launch (${path.basename(exePath)}). Open Folder and try running it manually, check GPU drivers, or reinstall.`;

    const failEarly = () => {
      const err = new Error(earlyExitMsg);
      err.code = isJar ? "JAVA_EARLY_EXIT" : "EARLY_EXIT";
      err.exitCode = child.exitCode;
      err.signal = child.signalCode || undefined;
      err.stderrTail = earlyStderr.slice(0, 2048);
      err.exeBasename = path.basename(exePath);
      fail(err);
    };

    const successReady = () => {
      if (successImages.length > 0) return isAnyImageRunning(successImages);
      return isAnyImageRunning(imageNames) || (child.exitCode == null && child.signalCode == null && child.pid);
    };

    const processStillAlive = () => {
      if (successImages.length > 0) return isAnyImageRunning(successImages);
      if (child.exitCode == null && child.signalCode == null && child.pid) return true;
      return isAnyImageRunning(imageNames);
    };

    const pollUntilSuccessOrFail = (graceMs, onGone) => {
      const deadline = Date.now() + graceMs;
      const tick = () => {
        if (settled) return;
        if (successReady()) {
          if (onGone) onGone();
          succeed();
          return;
        }
        if (Date.now() >= deadline) {
          failEarly();
          return;
        }
        setTimeout(tick, 400);
      };
      tick();
    };

    child.once("error", fail);

    const onEarlyExit = () => {
      if (settled) {
        onSpawnedProcessGone(slug);
        return;
      }
      // Bootstrap exes (OpenRA → RedAlert, gesource_run → hl2) exit quickly
      // while the real game keeps running.
      if (isAnyImageRunning(imageNames) || (successImages.length && isAnyImageRunning(successImages))) {
        onSpawnedProcessGone(slug);
        succeed();
        return;
      }
      const exitOk = child.exitCode === 0 || child.exitCode == null;
      const grace = exitOk ? Math.max(BOOTSTRAP_GRACE_MS, 8000) : 0;
      if (grace > 0) {
        pollUntilSuccessOrFail(grace, () => onSpawnedProcessGone(slug));
        return;
      }
      failEarly();
    };
    child.once("exit", onEarlyExit);

    const settleMs = successImages.length > 0 ? Math.max(EARLY_WATCH_MS, BOOTSTRAP_GRACE_MS || 15000) : EARLY_WATCH_MS;
    setTimeout(() => {
      if (settled) return;
      if (successImages.length > 0) {
        if (successReady()) {
          child.removeListener("exit", onEarlyExit);
          child.on("exit", () => onSpawnedProcessGone(slug));
          succeed();
          return;
        }
        pollUntilSuccessOrFail(Math.max(0, settleMs - EARLY_WATCH_MS), () => {
          child.removeListener("exit", onEarlyExit);
          child.on("exit", () => onSpawnedProcessGone(slug));
        });
        return;
      }
      if (!processStillAlive()) {
        failEarly();
        return;
      }
      child.removeListener("exit", onEarlyExit);
      child.on("exit", () => onSpawnedProcessGone(slug));
      succeed();
    }, EARLY_WATCH_MS);
  });
}

/** Launch a catalog mod: portable clients use their own exe; content mods open the base game. */
async function playMod(slug, launchOpts = null) {
  // Input choices from the "How do you want to play?" sheet, as for the base game's Play.
  const inputOpts = launchOpts && typeof launchOpts === "object" ? launchOpts : {};
  const state = loadState();
  const mods = state.__mods__ && typeof state.__mods__ === "object" ? state.__mods__ : {};
  let info = mods[slug];
  if (!info || typeof info !== "object") throw new Error("Mod is not installed");
  if (info.rollback?.interrupted) throw new Error("This mod update was interrupted. Restore the previous version from its backup controls before playing.");
  let liveInstall;
  try { liveInstall = await fetchModInstall(slug, 2000); } catch { /* Offline: use installed metadata. */ }
  const outcast = info?.jk2Files && jk2.get(slug);
  if(outcast && info.jk2Files && info.baseGameSlug===jk2.base) {
    const modLaunch=jk2.launch(outcast,info.dir);
    const result=await playGame(jk2.base,null,"official",{...inputOpts,modLaunch});
    return {...result,portable:false,baseGameSlug:jk2.base,slug,title:info.title||slug};
  }
  const modLaunch = require("./services/modLaunchConfig");
  if (liveInstall) {
    info = modLaunch.refreshLaunchConfig(info, liveInstall);
    // Reload so refreshing recipe metadata never overwrites concurrent settings/state.
    const fresh = loadState();
    if (fresh.__mods__?.[slug]) {
      fresh.__mods__[slug].launchConfig = info.launchConfig;
      fresh.__mods__[slug].baseGameSlug = info.baseGameSlug;
      saveState(fresh);
    }
  }
  const configured = modLaunch.resolveModLaunch(info);
  if (configured) {
    if (configured.runtime) {
      configured.executable = await require("./services/managedModRuntime").ensureModRuntime(configured.runtime, {
        root: path.join(app.getPath("userData"), "runtimes", "mod-engines"),
        registerDownloadHostFromUrl, downloadTo, verifyChecksumSha256, extractDmg, extractZip, findExecutable,
      });
    }
    const result = await playGame(info.baseGameSlug, null, null, { ...inputOpts, modLaunch: configured });
    return { ...result, portable: false, baseGameSlug: info.baseGameSlug, slug, title: info.title || slug };
  }
  if (info.baseGameSlug === "arma-cold-war-assault-remastered") {
    // Content packs may ship helper EXEs; always launch the actual game.
    const result = await playGame(info.baseGameSlug, null, "official", { ...inputOpts, cwrModSlugs: [slug] });
    return { ...result, portable: false, baseGameSlug: info.baseGameSlug, slug, title: info.title || slug };
  }

  /*
   * A Visual Pinball X table is data for the base game, never a program of
   * its own, even when its archive ships helper EXEs (Blood Machines carries
   * Scorbit and QR tools). Play the table itself: start VPX on its .vpx.
   */
  if (info.baseGameSlug === "visual-pinball-x") {
    const table = info.dir ? findFirstVpxTable(info.dir) : null;
    if (!table) throw new Error("This table's .vpx file is missing. Reinstall the table.");
    const result = await playGame("visual-pinball-x", null, null, { ...inputOpts, vpxTable: table });
    return { ...result, portable: false, baseGameSlug: "visual-pinball-x", slug, title: info.title || result?.title || slug };
  }

  let exe = exeOnDisk(info);
  if (!exe && info.dir && fs.existsSync(info.dir)) {
    exe = findExecutable(info.dir, null);
    if (exe) {
      info.exe = exe;
      if (info.portable == null && /PlayBound[/\\]Games[/\\]/i.test(String(info.dir))) {
        info.portable = true;
      }
      mods[slug] = info;
      state.__mods__ = mods;
      saveState(state);
    }
  }

  if (exe) {
    await spawnTrackedExe(slug, exe, []);
    const settings = loadSettings();
    if (!settings.recentlyPlayed) settings.recentlyPlayed = {};
    settings.recentlyPlayed[info.baseGameSlug || slug] = { lastPlayed: new Date().toISOString() };
    saveSettings(settings);
    const baseSlug = info.baseGameSlug || slug;
    const baseEntry = catalogEntry(baseSlug);
    return {
      status: "launched",
      portable: true,
      exe,
      slug,
      title: info.title || slug,
      controls: resolveControlsForGame(baseSlug, baseEntry),
      howToQuit: resolveQuitHint(baseSlug),
      baseGameSlug: baseSlug,
    };
  }

  const base = info.baseGameSlug;
  if (!base) throw new Error("Mod has no base game to launch");
  const result = launchOpts ? await playGame(base, null, null, inputOpts) : await playGame(base);
  return { ...result, portable: false, baseGameSlug: base, slug, title: info.title || result?.title || slug };
}

async function openGameFolder(slug) {
  const state = loadState();
  const info = state[slug];
  if (!info?.dir || !fs.existsSync(info.dir)) {
    throw new Error("Game is not installed or folder is missing");
  }
  await Platform.openFolder(info.dir);
  return { status: "opened", dir: info.dir };
}

async function openModFolder(slug) {
  const state = loadState();
  const mods = state.__mods__ && typeof state.__mods__ === "object" ? state.__mods__ : {};
  const info = mods[slug] || (String(slug).startsWith("external-") && (await externalLibraryMods()).find(mod => mod.slug === slug));
  if (!info?.dir || !fs.existsSync(info.dir)) {
    throw new Error("Mod folder is missing");
  }
  await Platform.openFolder(info.dir);
  return { status: "opened", dir: info.dir };
}

/** Start a program through the Windows shell so its own UAC prompt can appear. */
function startWithShell(file, args = []) {
  const quote = (value) => `'${String(value).replace(/'/g, "''")}'`;
  const argList = args.length ? ` -ArgumentList @(${args.map(quote).join(",")})` : "";
  const script = `Start-Process -FilePath ${quote(file)}${argList}`;
  return new Promise((resolve, reject) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")],
      { windowsHide: true, timeout: 60_000 },
      (err) => (err ? reject(err) : resolve())
    );
  });
}

const importUninstallWatches = new Map();

/** Drop the library entry once the store or uninstaller has removed the files. */
function watchImportRemoval(slug, record, editionSlug) {
  const key = JSON.stringify([slug, editionSlug]);
  clearInterval(importUninstallWatches.get(key));
  const target = record.exe || record.dir;
  if (!target) return;
  const started = Date.now();
  const timer = setInterval(() => {
    let gone = false;
    try { fs.statSync(target); } catch (err) {
      gone = err.code === "ENOENT" && fs.existsSync(path.parse(target).root);
    }
    if (!gone && Date.now() - started < 30 * 60_000) return;
    clearInterval(timer);
    importUninstallWatches.delete(key);
    if (!gone) return;
    const state = loadState();
    const game = state[slug];
    const current = editionSlug ? game?.editions?.[editionSlug] : game;
    if (!current || (current.exe || current.dir) !== target || current.installedAt !== record.installedAt) return;
    if (editionSlug) delete game.editions[editionSlug];
    if (editionSlug && Object.keys(game.editions).length) syncGameInstallSummary(game);
    else delete state[slug];
    saveState(state);
    scheduleQuietLibrarySyncRetry();
    notifyUninstalled(slug);
  }, 3000);
  timer.unref();
  importUninstallWatches.set(key, timer);
}

async function confirmAndUninstallImport(slug, editionSlug) {
  const state = loadState();
  const keys = Object.keys(state[slug]?.editions || {});
  if (!editionSlug && keys.length > 1) throw new Error("Select the edition to uninstall first.");
  const key = editionSlug || keys[0];
  const record = externalRemoval(state, slug, key);
  if (!record.exe || !fs.existsSync(record.exe)) throw new Error("Game files not found. Check the install drive or use Locate.");
  const title = record.title || catalogEntry(slug)?.title || slug;
  if (sourceSdkMod.isModMarker(record.exe)) {
    throw Error("Remove this mod with its own installer. Keep Steam and Source SDK Base installed for your other games.");
  }
  const manifest = record.exe && steamAppIdFromLibraryPath(record.exe);
  if (manifest) {
    if (record.store === "steam" && record.storeId && String(record.storeId) !== String(manifest))
      throw new Error("Steam reports a different game at this location. Locate the game again.");
    Object.assign(record, {store:"steam", storeId:manifest});
  }
  if (record.store === "steam" && !manifest && !record.custom)
    throw new Error("Cannot confirm this game's Steam installation. Use Locate to check the folder.");
  const { planImportUninstall } = require("./services/importUninstall");
  const plan = process.platform === "win32"
    ? planImportUninstall(record, await listUninstallRegistryDump()) || storeHandoff(record)
    : require("./services/importUninstall").unixPlan(record, process.platform);
  if (!plan) throw new Error("Use the original store to remove this game.");
  const manual = Boolean(plan.name);
  const { response } = await askBranded({
    type:"warning", tone:"danger", eyebrow:"Uninstall", icon:"trash",
    buttons:[manual ? "Open " + plan.name : "Uninstall", "Cancel"],
    buttonStyles:["danger", "ghost"], defaultId:1, cancelId:1,
    title:"Uninstall game", message:`Uninstall ${title}?`,
    detail:(manual ? `Find ${title} in ${plan.name} and choose Uninstall. ` :
      plan.kind === "flatpak" ? "Flatpak will remove this app and keep its user data. " : plan.kind === "steam" ? "Steam will ask you to confirm. " : "The game's uninstaller will open. ") +
      "PlayBound keeps the library entry until the files are gone.",
  });
  if (response !== 0) return { status:"cancelled" };
  const current = externalRemoval(loadState(), slug, key);
  if (current.exe !== record.exe || current.dir !== record.dir || current.installedAt !== record.installedAt)
    throw new Error("Installation changed. Try again.");
  if (plan.kind === "steam") {
    await safeOpenExternal(plan.url, { skipUtm:true });
  } else if (plan.kind === "flatpak") {
    await new Promise((resolve,reject) => execFile("flatpak", plan.args, {timeout:120000}, err => err ? reject(err) : resolve()));
  } else if (manual) {
    try { await shell.openExternal(plan.url); }
    catch (err) {
      if (plan.kind === "settings") throw err;
      await shell.openExternal("ms-settings:appsfeatures");
      plan.name = "Windows Installed apps";
    }
  } else await startWithShell(plan.file, plan.args);
  watchImportRemoval(slug, record, key);
  return { status:"handed-off", handler:plan.kind, destination:plan.name };
}

function usesStoreUninstaller(slug, info, editionSlug) {
  if (process.platform !== "win32") return !!require("./services/importUninstall").unixPlan({...info, slug},process.platform);
  const copy = editionSlug ? info.editions?.[editionSlug] : info;
  return Boolean(info.custom || copy?.importedExisting || slug === "genshin-impact" ||
    (!editionSlug && Object.values(info.editions || {}).some(item => item.importedExisting)) ||
    (copy?.exe && !isPlayBoundManagedInstallDir(slug, path.dirname(copy.exe)) &&
      (copy.store || info.store || info.provider || copy.version === "detected" || steamAppIdFromLibraryPath(copy.exe))));
}

async function confirmAndUninstallGame(slug, editionSlug = null) {
  const state = loadState();
  const info = state[slug];
  if (!info) throw new Error("Game is not installed");
  if (usesStoreUninstaller(slug, info, editionSlug)) return confirmAndUninstallImport(slug, editionSlug);
  const entry = catalogEntry(slug);
  const title = entry?.title || slug;
  const target = editionSlug ? info.editions?.[editionSlug] || info : info;
  const steamRoute = require("./services/downloadSelection").platformSteamRoute(entry);
  const steamManaged = (steamRoute && steamAppIdFromLibraryPath(target.exe) === steamRoute.appId) ||
    (entry?.kind === "external" && steamAppIdForEntry(entry));
  const systemManaged = path.basename(target.exe || "") === require("./services/systemPackageInstall").WRAPPER;
  const { response } = await askBranded({
    type: "warning",
    tone: "danger",
    eyebrow: "Uninstall",
    icon: "trash",
    buttons: ["Uninstall", "Cancel"],
    buttonStyles: ["danger", "ghost"],
    defaultId: 1,
    cancelId: 1,
    title: "Uninstall game",
    message: editionSlug ? `Uninstall ${title} — ${editionSlug}?` : `Uninstall ${title}?`,
    detail: target.version === "lutris" && slug === "starcraft"
      ? "Removes the library entry only. Use Battle.net inside Lutris to uninstall StarCraft."
      : steamManaged
      ? "Steam will open its uninstall confirmation. PlayBound will also remove the game from this library."
      : systemManaged
      ? "Removes the PlayBound library entry. The Linux system package and your saves remain installed; use your software manager to remove the package."
      : editionSlug
      ? "Removes this edition folder and every PlayBound mod for this game. Other editions stay installed."
      : "This removes all PlayBound edition folders for this game from this PC, including its mods.",
  });
  if (response !== 0) return { status: "cancelled" };
  return uninstallGame(slug, editionSlug || null);
}

/**
 * Ask before a deep link destroys anything.
 *
 * Deep links are reachable by any web page: a link in a chat message is enough
 * to invoke one. That is fine for install or play, which are additive and
 * visible, but uninstall deletes a directory — and for plenty of games the save
 * files live inside it. Nothing outside the app gets to make that call silently.
 */
async function confirmDestructiveDeepLink(title, detail) {
  showMainWindow();
  const { response } = await askBranded({
    type: "warning",
    tone: "danger",
    eyebrow: "Request from a link",
    icon: "trash",
    buttons: ["Cancel", "Remove"],
    buttonStyles: ["ghost", "danger"],
    defaultId: 0,
    cancelId: 0,
    title: "PlayBound",
    message: title,
    detail,
  });
  return response === 1;
}

async function uninstallGameFromDeepLink(slug, editionSlug = null) {
  await ensureCatalogEntry(slug);
  const entry = catalogEntry(slug);
  const title = entry?.title || slug;
  const state = loadState();
  if (!state[slug]) {
    context = null;
    afterUiReady(() => {
      pushContext();
      notifyAccount({
        connected: Boolean(loadSettings().launcherToken),
        message: `${title} is not installed in the launcher.`,
      });
    });
    return { status: "not-installed" };
  }
  if (usesStoreUninstaller(slug, state[slug], editionSlug)) {
    context = null;
    return confirmAndUninstallImport(slug, editionSlug);
  }
  const confirmed = await confirmDestructiveDeepLink(
    `Uninstall ${title}?`,
    "A link outside PlayBound asked to remove this game. Its install folder and any PlayBound mods for it will be deleted, which may include saved games."
  );
  if (!confirmed) return { status: "cancelled" };
  const result = await uninstallGame(slug, editionSlug || null);
  context = null;
  afterUiReady(() => {
    pushContext();
    notifyAccount({
      connected: Boolean(loadSettings().launcherToken),
      message: `Uninstalled ${title}.`,
    });
    if (win && !win.isDestroyed()) {
      win.webContents.send("install-detected", { slug, uninstalled: true });
    }
  });
  return result;
}

/** Web handoff already confirmed intent — uninstall without a second dialog. */
async function uninstallModFromDeepLink(slug) {
  const state = loadState();
  const mods = state.__mods__ && typeof state.__mods__ === "object" ? state.__mods__ : {};
  const info = mods[slug];
  const title = info?.title || slug;
  if (!info) {
    context = null;
    afterUiReady(() => {
      pushContext();
      notifyAccount({
        connected: Boolean(loadSettings().launcherToken),
        message: `${title} is not tracked as an installed mod.`,
      });
    });
    return { status: "not-installed" };
  }
  const confirmed = await confirmDestructiveDeepLink(
    `Uninstall ${title}?`,
    "A link outside PlayBound asked to remove this mod from this PC, including its PlayBound install folder."
  );
  if (!confirmed) return { status: "cancelled" };
  const result = await uninstallMod(slug);
  context = null;
  afterUiReady(() => {
    pushContext();
    notifyAccount({
      connected: Boolean(loadSettings().launcherToken),
      message: `Removed ${title}.`,
    });
    if (win && !win.isDestroyed()) {
      win.webContents.send("install-detected", { slug, uninstalled: true });
    }
  });
  return result;
}

function collectUninstallImageNames(slug, infos) {
  const entry = catalogEntry(slug);
  const names = [...hintProcessNames(entryExeHint(entry))];
  for (const info of infos) {
    if (info?.exe) names.push(normalizeProcessImageName(info.exe));
  }
  return [...new Set(names.filter(Boolean))];
}

function prepareDirRemoval(slug, infos) {
  const list = (infos || []).filter(Boolean);
  killGameImageNames(collectUninstallImageNames(slug, list));
  killProcessesUnderDirs(list.map((i) => i.dir).filter(Boolean));
}

function notifyUninstalled(slug) {
  if (win && !win.isDestroyed()) {
    win.webContents.send("install-detected", { slug, uninstalled: true });
  }
}

async function uninstallModsForGame(baseGameSlug) {
  for (const modSlug of listModSlugsForBaseGame(baseGameSlug)) {
    try {
      await uninstallMod(modSlug);
    } catch (err) {
      console.warn(`[uninstall] failed to remove mod ${modSlug}:`, err?.message || err);
    }
  }
}

function findUninstallStringFromRegistry(entry, dir = null) {
  if (process.platform !== "win32" || (!entry && !dir)) return null;
  const titles = [
    String(entry?.title || "").trim(),
    ...((entry?.registryTitles || []).map((t) => String(t || "").trim())),
    entry?.slug,
  ].filter(Boolean);

  const seenTitles = new Set();
  const titleList = titles.filter((t) => {
    const k = t.toLowerCase();
    if (seenTitles.has(k)) return false;
    seenTitles.add(k);
    return true;
  });

  const literal = value => "'" + String(value).replace(/'/g, "''") + "'";
  const targetDir = dir ? path.resolve(dir) : null;
  if (titleList.length === 0 && !targetDir) return null;

  try {
    const ps = `
$ErrorActionPreference = 'SilentlyContinue'
$titles = @(${titleList.map(literal).join(",")})
$targetDir = ${literal(targetDir || "")}
$paths = @(
  'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
)
$items = Get-ItemProperty $paths | Where-Object { $_.DisplayName -or $_.DisplayIcon -or $_.InstallLocation -or $_.UninstallString }
$hit = $null
if ($targetDir) {
  $hit = $items | Where-Object {
    $loc = [string]$_.InstallLocation
    $un = [string]$_.UninstallString
    if ($loc -and (Test-Path $loc) -and ((Resolve-Path $loc).Path.TrimEnd('\\').ToLower() -eq $targetDir.TrimEnd('\\').ToLower())) { return $true }
    if (-not $loc -and $un -and $un.TrimStart('"').StartsWith($targetDir.TrimEnd('\\') + '\\', [StringComparison]::OrdinalIgnoreCase)) { return $true }
    $false
  } | Select-Object -First 1 DisplayName, InstallLocation, DisplayIcon, UninstallString, QuietUninstallString
}
if (-not $hit) {
  foreach ($title in $titles) {
    if (-not $title) { continue }
    $hit = $items |
      Where-Object { $_.DisplayName -eq $title -and (-not $targetDir -or -not $_.InstallLocation) } |
      Select-Object -First 1 DisplayName, InstallLocation, DisplayIcon, UninstallString, QuietUninstallString
    if ($hit) { break }
  }
}
if (-not $hit) { return }
@{
  UninstallString = [string]$hit.UninstallString
  QuietUninstallString = [string]$hit.QuietUninstallString
} | ConvertTo-Json -Compress
`;
    const out = execFileSync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", ps],
      { encoding: "utf8", timeout: 10_000, windowsHide: true, maxBuffer: 1024 * 1024 }
    ).trim();
    if (out) {
      const hit = JSON.parse(out);
      return hit.QuietUninstallString || hit.UninstallString || null;
    }
  } catch (err) {
    console.warn(`[uninstall] registry lookup failed for ${entry?.slug || dir}:`, err?.message);
  }
  return null;
}

async function runGameUninstaller(slug, entry, dir) {
  if (process.platform === "win32") {
    // 1. Look for uninstaller binary in the game's directory
    const uninstallerPath = findUninstallerBinary(dir);
    if (uninstallerPath) {
      console.log(`[uninstall] executing uninstaller binary: ${uninstallerPath}`);
      const uninsDir = path.dirname(uninstallerPath);
      const uninsBase = path.basename(uninstallerPath).toLowerCase();
      const isInno = /^unins.*\.exe$/i.test(uninsBase);
      // Inno Setup uses /SILENT; NSIS and others use /S
      const silentArgs = isInno ? ["/SILENT"] : ["/S"];

      const runViaPowerShell = (args = []) => {
        return new Promise((resolve) => {
          const argString = args.length > 0
            ? `-ArgumentList ${args.map((a) => JSON.stringify(a)).join(",")}`
            : "";
          const psCommand = `Start-Process -FilePath ${JSON.stringify(uninstallerPath)} ${argString} -WorkingDirectory ${JSON.stringify(uninsDir)} -Verb RunAs -Wait`;
          console.log(`[uninstall] launching uninstaller via PowerShell Start-Process with elevation`);
          execFile(
            "powershell.exe",
            ["-NoProfile", "-NonInteractive", "-Command", psCommand],
            { timeout: 300_000, windowsHide: false },
            (err) => {
              if (err) console.warn(`[uninstall] powershell uninstaller error:`, err?.message);
              resolve(!err);
            }
          );
        });
      };

      // Try direct spawn first with silent args
      const directSuccess = await new Promise((resolve) => {
        let child;
        try {
          child = spawn(uninstallerPath, silentArgs, {
            cwd: uninsDir,
            detached: true,
            stdio: "ignore",
            windowsHide: false,
          });
        } catch (err) {
          console.warn(`[uninstall] direct spawn failed:`, err?.message);
          return resolve(false);
        }

        child.on("error", (e) => {
          console.warn(`[uninstall] uninstaller spawn error (${e?.code}):`, e?.message);
          resolve(false);
        });

        child.on("exit", (code) => {
          console.log(`[uninstall] uninstaller exited with code:`, code);
          resolve(code === 0);
        });

        // A successful spawn is not a successful uninstall. Wait for exit;
        // otherwise a slow vendor installer is reported as removed mid-run.
      });

      if (directSuccess) return true;

      // Fallback: elevated PowerShell execution
      console.log(`[uninstall] falling back to elevated execution for ${uninstallerPath}`);
      const psSuccess = await runViaPowerShell(silentArgs);
      if (psSuccess) return true;

      // Final fallback: interactive elevation
      return await runViaPowerShell([]);
    }

    // 2. Look for UninstallString in Windows Registry
    const uninstallCmd = findUninstallStringFromRegistry(entry || { slug }, dir);
    if (uninstallCmd) {
      console.log(`[uninstall] executing registry uninstall command: ${uninstallCmd}`);
      return await new Promise((resolve) => {
        exec(uninstallCmd, { timeout: 60_000, windowsHide: false, cwd: dir || undefined }, (err) => {
          if (err) {
            console.warn(`[uninstall] registry uninstall error:`, err?.message);
            // Fall back to elevated PowerShell Start-Process cmd /c
            const psCommand = `Start-Process cmd -ArgumentList '/c',${JSON.stringify(uninstallCmd)} -Verb RunAs -Wait`;
            execFile(
              "powershell.exe",
              ["-NoProfile", "-NonInteractive", "-Command", psCommand],
              { timeout: 180_000, windowsHide: false },
              (elevatedErr) => resolve(!elevatedErr)
            );
            return;
          }
          resolve(true);
        });
      });
    }
  }
  return false;
}

function isDedicatedSourcemodDir(dir) {
  if (!dir) return false;
  const norm = path.resolve(dir).replace(/\\/g, "/").toLowerCase();
  const m = norm.match(/\/steamapps\/sourcemods\/([^/]+)$/);
  return Boolean(m && m[1] && m[1] !== "sourcemods");
}

/**
 * Delete or uninstall a game directory.
 * Runs official uninstaller for installer games, and cleanly deletes PlayBound managed folders.
 */
async function tryRemovePlayBoundInstallDir(
  slug,
  dir,
  entry = null,
  { editionSlug = null, lastOwnerOfInstallPath = false, skipUninstaller = false } = {}
) {
  if (!dir) return null;

  const hasUninstaller = Boolean(findUninstallerBinary(dir));
  const mayRunUninstaller =
    Boolean(entry) &&
    editionLifecycle.mayRunNativeUninstaller(editionSlug, entry, {
      lastOwnerOfInstallPath,
      hasUninstaller,
      isStandalone: Boolean(entry?.isStandalone),
    });

  if (!skipUninstaller && (mayRunUninstaller || hasUninstaller)) {
    try {
      await runGameUninstaller(slug, entry, dir);
    } catch (err) {
      console.warn(`[uninstall] runGameUninstaller error:`, err?.message);
    }
  }

  // Small delay to let uninstaller finish releasing locks / deleting files
  const waitMs = catalogFixes.uninstallSettleMs(fixesForEntry(entry), 1500);
  await new Promise((r) => setTimeout(r, waitMs));

  if (!fs.existsSync(dir)) {
    await maybeRemoveCompatPrefix(slug);
    const leftover = leftoverVendorInstallWarning(entry);
    return leftover;
  }

  const isManaged = isPlayBoundManagedInstallDir(slug, dir);
  const isDedicatedProgramDir = Boolean(
    process.platform === "win32" &&
    process.env.LOCALAPPDATA &&
    pathUnderRoot(path.resolve(dir), path.join(process.env.LOCALAPPDATA, "Programs")) &&
    !sameFsPath(path.resolve(dir), path.join(process.env.LOCALAPPDATA, "Programs"))
  );
  const isSourcemodDir = isDedicatedSourcemodDir(dir);
  const isKnownVendorDir = isCatalogKnownInstallDir(entry, dir);
  const mayDelete =
    (isManaged || isDedicatedProgramDir || isSourcemodDir || isKnownVendorDir) &&
    !isUnsafeUninstallDir(dir) &&
    !isProtectedSaveDirectory(dir);

  if (mayDelete) {
    try {
      if (process.platform === "linux" && fs.existsSync(path.join(dir, flatpakInstall.WRAPPER))) {
        const retainedDirs = Object.values(loadState()).flatMap(raw =>
          listEditionEntries(ensureGameInstallRecord(raw)).map(item => item.dir).filter(Boolean)
        ).filter(other => !sameFsPath(other, dir));
        await flatpakInstall.uninstall(dir, { retainedDirs });
      }
      prepareDirRemoval(slug, [{ dir }]);
      await removeDirWithRetries(dir);
      await maybeRemoveCompatPrefix(slug);
      return leftoverVendorInstallWarning(entry);
    } catch (err) {
      const message = err?.message || String(err);
      console.warn(`[uninstall] could not delete ${dir}:`, message);
      return message;
    }
  } else {
    console.warn(`[uninstall] skipping folder PlayBound does not own: ${dir}`);
    await maybeRemoveCompatPrefix(slug);
    const leftover = leftoverVendorInstallWarning(entry);
    if (leftover) return leftover;
    if (isPlayBoundManagedInstallDir(slug, dir) && isProtectedSaveDirectory(dir)) {
      return "Removed from PlayBound. Save data in a protected folder was left on disk.";
    }
    const isSteamGame = Boolean(
      entry?.steamAppId ||
      (entry?.url && /^steam:\/\/install\/(\d+)/i.test(entry.url)) ||
      (dir && /steamapps[/\\]common/i.test(dir))
    );
    if (isSteamGame) {
      return "Removed from PlayBound. To delete game files from disk, uninstall the game in Steam.";
    }
    return "Game files outside the PlayBound games folder remain. Use the game's uninstaller or Windows Apps & features to remove them.";
  }
}

/** Drop the Wine/Proton prefix PlayBound created for this slug when nothing usable remains. */
async function maybeRemoveCompatPrefix(slug) {
  if (!slug || process.platform === "win32") return;
  try {
    const prefixRoot = getGamePrefixDirectory(slug);
    if (!prefixRoot || !fs.existsSync(prefixRoot)) return;
    if (isUnsafeUninstallDir(prefixRoot)) return;
    prepareDirRemoval(slug, [{ dir: prefixRoot }]);
    await removeDirWithRetries(prefixRoot);
  } catch (err) {
    console.warn(`[uninstall] could not delete Wine prefix for ${slug}:`, err?.message || err);
  }
}

/** True when a known vendor install path (e.g. Program Files\\7kaa) still exists. */
function leftoverVendorInstallWarning(entry) {
  if (!entry) return null;
  const stillThere = knownExecutablePathsFor(entry).some((raw) => {
    try {
      const full = expandWinPath(String(raw));
      return full && path.isAbsolute(full) && fs.existsSync(full);
    } catch {
      return false;
    }
  });
  if (!stillThere) return null;
  const label = entry.title || entry.slug || "this game";
  if (process.platform === "win32") {
    return `Removed from PlayBound, but ${label} files are still on disk. Finish uninstall via Windows Apps & features or the game's own uninstaller.`;
  }
  return `Removed from PlayBound, but ${label} files are still on disk (including any Wine/Proton prefix install). Delete them manually if needed.`;
}

async function finishGameUninstall(slug, state, extra = {}) {
  saveState(state);
  clearPendingInstaller(slug);
  if (!state[slug]) {
    await syncLibrary(slug, "uninstall");
  } else {
    const game = ensureGameInstallRecord(state[slug]);
    await syncLibrary(slug, "install", game.version || undefined);
  }
  void telemetry.editionUninstalled(editionInfoFor(slug, extra));
  notifyUninstalled(slug);
}

async function uninstallGame(slug, editionSlug = null) {
  stopExeScan(slug);
  abortInstallerPoll(slug);
  clearLaunchTracking(slug);
  const current = loadState();
  if (!current[slug]) return { status: "not-installed" };
  const selected = editionSlug ? [current[slug].editions?.[editionSlug]] : [current[slug], ...Object.values(current[slug].editions || {})];
  if (process.platform === "win32" && !current[slug].custom) {
    if (selected.some(item => item?.exe && Object.entries(current).some(([id, game]) =>
        id !== slug && !game?.custom && [game,...Object.values(game?.editions || {})].some(row => row?.exe && sameFsPath(row.exe,item.exe)))))
      throw new Error("Another game uses this executable. Check both locations before uninstalling.");
  }
  if (selected.some(copy => !validGameTarget(slug, copy?.exe))) throw new Error("Wrong game detected. Locate the correct game first.");
  const copies = current[slug].editions || {};
  const keys = editionSlug ? [editionSlug] : Object.keys(copies);
  if (current[slug].custom || (keys.length && keys.every(key => copies[key]?.importedExisting))) {
    for (const key of keys) delete copies[key];
    if (current[slug].custom || !Object.keys(copies).length) delete current[slug];
    else syncGameInstallSummary(current[slug]);
    saveState(current);
    scheduleQuietLibrarySyncRetry();
    notifyUninstalled(slug);
    return {status:"uninstalled",dir:null};
  }
  if (!editionSlug && Object.values(copies).some(edition => edition.importedExisting)) {
    throw new Error("Remove each edition separately so imported game files stay on disk.");
  }
  await uninstallModsForGame(slug);
  const state = loadState();
  const game = ensureGameInstallRecord(state[slug]);
  if (!state[slug]) return { status: "not-installed" };

  const entry = (await ensureCatalogEntry(slug)) || catalogEntry(slug) || { slug };

  // A modded edition patches an executable PlayBound does not own — the game
  // belongs to Steam. Restore it before dropping our records, so uninstalling
  // the edition never leaves a modified binary behind.
  try {
    const modEntry = catalogEntry(slug);
    if (modEntry?.modLoader) {
      const info = editionSlug ? game.editions?.[editionSlug] : game;
      if (info?.exe) await removeEditionModPatch(modEntry, info.dir, info.exe);
    }
  } catch (err) {
    console.warn("edition unpatch skipped:", err?.message || err);
  }

  const warnings = [];

  // Steam owns external game files, so deleting the PlayBound record alone
  // leaves the full game installed. Hand the app id to Steam before clearing
  // our state; Steam shows its own confirmation and removes the correct depot.
  const steamRoute = require("./services/downloadSelection").platformSteamRoute(entry);
  const steamAppId = steamRoute && steamAppIdFromLibraryPath(game.exe) === steamRoute.appId
    ? steamRoute.appId : entry?.kind === "external" ? steamAppIdForEntry(entry) : null;
  if (steamAppId && !editionSlug) {
    await ensureSteamRunning();
    await safeOpenExternal(`steam://uninstall/${steamAppId}`, { skipUtm: true });
  }

  if (editionSlug) {
    if (!game.editions?.[editionSlug]) {
      return { status: "not-installed", editionSlug };
    }
    const info = game.editions[editionSlug];
    if (info.pending && !exeOnDisk(info)) {
      delete game.editions[editionSlug];
    } else {
      const siblingsSharePath =
        Boolean(info.dir || info.exe) &&
        listEditionEntries(game).some((e) => {
          const otherSlug = e.editionSlug || DEFAULT_EDITION_SLUG;
          if (otherSlug === editionSlug) return false;
          const otherHasFiles =
            Boolean(exeOnDisk(e)) || Boolean(e.dir && fs.existsSync(e.dir));
          if (!otherHasFiles) return false;
          if (info.dir && e.dir && sameFsPath(e.dir, info.dir)) return true;
          if (info.exe && e.exe && sameFsPath(e.exe, info.exe)) return true;
          if (info.dir && e.exe && sameFsPath(path.dirname(e.exe), info.dir)) return true;
          if (info.exe && e.dir && sameFsPath(e.dir, path.dirname(info.exe))) return true;
          return false;
        });
      /*
       * Zip editions (Re-Volt RVGL, etc.) live under the PlayBound games folder.
       * Resolve the real folder from dir / exe / canonical edition path so a
       * stale Locate path cannot leave the download behind after uninstall.
       */
      const uninstallDir = resolveEditionUninstallDir(slug, editionSlug, info);
      if (uninstallDir && !siblingsSharePath) {
        const hasUninstaller = Boolean(findUninstallerBinary(uninstallDir));
        const warning = await tryRemovePlayBoundInstallDir(slug, uninstallDir, entry, {
          editionSlug,
          lastOwnerOfInstallPath: true,
          hasUninstaller,
          isStandalone: Boolean(entry?.isStandalone),
        });
        if (warning) warnings.push(warning);
        const trackedExeStillExists = Boolean(
          info.exe && path.isAbsolute(info.exe) && fs.existsSync(info.exe)
        );
        if (trackedExeStillExists) {
          return {
            status: "incomplete",
            dir: info.dir || null,
            editionSlug,
            warning: `The game is still installed at ${info.exe}. Complete its uninstaller; PlayBound kept the edition in your library.`,
          };
        }
      } else if (uninstallDir && siblingsSharePath) {
        console.warn(
          `[uninstall] keeping shared install path for ${slug}/${editionSlug}: ${uninstallDir}`
        );
      }
      delete game.editions[editionSlug];
    }
    if (Object.keys(game.editions).length === 0) {
      // Last edition gone — sweep the game slug folder under every known library root.
      for (const root of playBoundGamesRoots()) {
        const slugRoot = path.join(root, slug);
        if (fs.existsSync(slugRoot) && isPlayBoundManagedInstallDir(slug, slugRoot)) {
          const warning = await tryRemovePlayBoundInstallDir(slug, slugRoot, entry, {
            editionSlug,
            lastOwnerOfInstallPath: true,
          });
          if (warning) warnings.push(warning);
        }
      }
      delete state[slug];
    } else {
      syncGameInstallSummary(game);
      state[slug] = game;
    }
    await finishGameUninstall(slug, state, { editionSlug });
    return {
      status: "uninstalled",
      dir: info?.dir || null,
      editionSlug,
      warning: warnings[0] || null,
    };
  }

  const editions = listEditionEntries(game);
  const dirs = collectGameUninstallDirs(slug, game, entry);
  for (const dir of dirs) {
    fs.rm(`${dir}.playbound-rollback`, { recursive: true, force: true }, () => {});
  }
  const primaryDir = dirs[0];
  const hasUninstaller = Boolean(primaryDir && findUninstallerBinary(primaryDir));
  let attemptedVendorUninstall = false;
  // Prefer running the vendor uninstaller once against the primary dir before
  // sweeping every candidate folder (installer games in Program Files).
  if (
    dirs.length > 0 &&
    (hasUninstaller ||
      editionLifecycle.mayRunNativeUninstaller(null, entry, {
        lastOwnerOfInstallPath: true,
        hasUninstaller,
      }))
  ) {
    attemptedVendorUninstall = true;
    try {
      await runGameUninstaller(slug, entry, dirs[0]);
      await new Promise((r) => setTimeout(r, 2000));
    } catch (err) {
      console.warn(`[uninstall] pre-sweep uninstaller error:`, err?.message || err);
    }
  }
  const seen = new Set();
  for (const dir of dirs) {
    const key = process.platform === "win32" ? path.resolve(dir).toLowerCase() : path.resolve(dir);
    if (seen.has(key)) continue;
    seen.add(key);
    if (!fs.existsSync(dir)) continue;
    const warning = await tryRemovePlayBoundInstallDir(slug, dir, entry, {
      lastOwnerOfInstallPath: true,
      skipUninstaller: attemptedVendorUninstall,
    });
    if (warning) warnings.push(warning);
  }

  if (slug === "goldeneye-source") {
    // Check all Steam library roots for sourcemods/gesource and remove it
    for (const root of steamLibraryRoots()) {
      const modDir = path.join(root, "steamapps", "sourcemods", "gesource");
      if (fs.existsSync(modDir)) {
        try {
          await removeDirWithRetries(modDir);
        } catch (err) {
          console.warn("[uninstall] could not delete gesource:", err?.message || err);
        }
      }
    }
    // Also clean up any lingering 7zip installer temp files in AppData/Local/Temp
    try {
      if (process.platform === "win32" && process.env.LOCALAPPDATA) {
        const tempRoot = path.join(process.env.LOCALAPPDATA, "Temp");
        if (fs.existsSync(tempRoot)) {
          const items = fs.readdirSync(tempRoot);
          for (const item of items) {
            if (/^7ZipSfx/i.test(item)) {
              const sfxDir = path.join(tempRoot, item);
              if (fs.existsSync(path.join(sfxDir, "gesource.7z"))) {
                try {
                  fs.rmSync(sfxDir, { recursive: true, force: true });
                } catch {
                  /* ignore */
                }
              }
            }
          }
        }
      }
    } catch {
      /* ignore */
    }
  }

  // Storefront hand-offs and native uninstallers can be declined or finish
  // later. Never erase the PlayBound record while a tracked game executable
  // is still on disk: that hides the remaining installation from the player.
  const remainingExe = [game.exe, ...editions.map((edition) => edition.exe)]
    .filter((exe) => exe && path.isAbsolute(exe))
    .find((exe) => fs.existsSync(exe));
  const remainingVendorExe = knownExecutablePathsFor(entry)
    .map((raw) => expandWinPath(String(raw)))
    .find((exe) => exe && path.isAbsolute(exe) && fs.existsSync(exe));
  if (remainingExe || remainingVendorExe) {
    const remaining = remainingExe || remainingVendorExe;
    return {
      status: "incomplete",
      dir: game.dir || null,
      warning: `The game is still installed at ${remaining}. Complete the storefront or game uninstaller; PlayBound kept its install record until the files are gone.`,
    };
  }

  delete state[slug];
  await finishGameUninstall(slug, state);
  return { status: "uninstalled", dir: game.dir || null, warning: warnings[0] || null };
}

function libraryCloudSavesSupported(slug, editionSlug, state) {
  try {
    return saveLocations.supportsCloudSaves(slug, resolveSaveContext(slug, editionSlug, undefined, state));
  } catch {
    return false;
  }
}

function listInstalledGames() {
  const recent = loadSettings().recentlyPlayed || {};
  const state = loadState();
  const games = [];
  for (const [slug, raw] of Object.entries(state)) {
    if (slug === "__mods__") continue;
    if (!raw || typeof raw !== "object") continue;
    const game = ensureGameInstallRecord(raw);
    syncGameInstallSummary(game);
    const editions = installedEditionsPayload(slug, state);
    const ready = Boolean(playableExePath(game));
    const pending = Boolean(game.pending) && !ready;
    if (!ready && !pending && editions.length === 0) continue;
    const entry = catalogEntry(slug);
    if (pending && !editions.length && game.version === "external" && browserPlayUrl(entry) &&
        (!game.editionSlug || game.editionSlug === DEFAULT_EDITION_SLUG)) continue;
    const isCustom = Boolean(raw.custom || slug.startsWith("custom-"));
    const displayTitle =
      raw.title ||
      entry?.title ||
      slug.replace(/^custom-/, "").replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    games.push({
      slug,
      title: displayTitle,
      lastPlayed: recent[slug]?.lastPlayed || null,
      libraryAliases: /^(steam|gog|epic)$/i.test(raw.store) && /^[\w.-]{1,128}$/.test(raw.storeId || "") ?
        ["custom-"+raw.store.toLowerCase()+"-"+raw.storeId] : [],
      steamProgressId: raw.steamImportId || (raw.store === "steam" && raw.storeId) || entry?.steamAppId || (entry && (steamAppIdFor(entry)||steamAppIdForEntry(entry))) || null,
      store: isCustom ? raw.store || raw.provider || (raw.steamImportId ? "Steam" : null) : null,
      blurb: raw.blurb || entry?.blurb || (isCustom ? "Custom Game" : ""),
      art: Array.isArray(entry?.art) && entry.art.length >= 2 ? entry.art : ["#1e1b4b", "#6366f1"],
      coverImage: resolveMediaUrl(raw.coverImage || entry?.coverImage) || null,
      approxSize: entry?.approxSize || "",
      genres: entry?.genres || (isCustom ? ["Custom"] : []),
      tags: entry?.tags || [],
      features: entry?.features || [],
      controllerSupport: entry?.controllerSupport || raw.controllerSupport || require("./services/storeControllerSupport").storeControllerSupport(raw)?.controllerSupport || null,
      hasControllerSupport: entry?.hasControllerSupport ?? raw.hasControllerSupport ?? require("./services/storeControllerSupport").storeControllerSupport(raw)?.hasControllerSupport ?? null,
      hasServerBrowser: Boolean(entry?.hasServerBrowser),
      // isMultiplayer describes party support; multiplayer is also used by
      // older catalog payloads for server-browser support. Keep them distinct.
      isMultiplayer: entry?.isMultiplayer ?? raw.isMultiplayer ?? null,
      multiplayer: entry?.multiplayer ?? raw.multiplayer ?? null,
      cloudSavesSupported: editions.find(ed => ed.editionSlug === game.editionSlug)?.cloudSavesSupported
        ?? libraryCloudSavesSupported(slug, game.editionSlug, state),
      platforms: Array.isArray(entry?.platforms) ? entry.platforms : [isCustom ? ({win32:"Windows", darwin:"macOS", linux:"Linux"}[process.platform] || process.platform) : "Windows"],
      browserPlayable: Boolean(entry?.browserPlayable),
      steamDeck: Boolean(entry?.steamDeck),
      version: game.version || null,
      dir: game.dir || null,
      exe: ready ? game.exe : null,
      pending,
      scanning: Boolean(pending && game.scanning),
      editionSlug: game.editionSlug || null,
      editionName: game.editionName || null,
      installedEditions: editions,
      custom: isCustom,
      // Imported games can only be uninstalled by the store or the game's own
      // uninstaller; offer the button where one of those exists.
      canUninstall: isCustom
        ? (process.platform === "win32" ? importUninstallAvailable({ ...raw, slug })
          : Boolean(require("./services/importUninstall").unixPlan({...raw,slug},process.platform)))
        : true,
    });
  }
  games.sort((a, b) => String(a.title).localeCompare(String(b.title)));
  return require("./services/uniqueLibraryInstalls").uniqueLibraryInstalls(games, [], (alias, owner) => {
    (owner.libraryAliases ||= []).push(alias.slug);
  });
}

const importUninstallCache = new Map();
function importUninstallAvailable(record) {
  const key = `${record.slug}|${record.dir || ""}`;
  const hit = importUninstallCache.get(key);
  if (hit && Date.now() - hit.time < 5 * 60_000) return hit.value;
  const value = require("./services/importUninstall").canUninstallImport(record);
  importUninstallCache.set(key, { time: Date.now(), value });
  return value;
}

let externalModCache;
function externalLibraryMods() {
  if (!externalModCache || Date.now() - externalModCache.time > 60000) {
    const state = loadState();
    const games = Object.entries(state).filter(([slug, game]) => slug !== "__mods__" && game?.dir).map(([slug, game]) => {
      const entry = catalogEntry(slug);
      return { slug, title: game.title || entry?.title, dir: game.dir,
        steamId: game.steamImportId || (game.store === "steam" && game.storeId) || entry?.steamAppId || steamAppIdForEntry(entry) };
    });
    externalModCache = { time: Date.now(), result: require("./services/discoverInstalledMods")
      .discoverInstalledMods(games, steamLibraryRoots(), listInstalledMods()).then(detected => {
        const existing = new Set([...detected, ...listInstalledMods()].filter(mod => mod.dir).map(mod => normalizeFsPath(mod.dir)));
        const manual = (loadSettings().linkedModFolders || []).filter(mod => state[mod.baseGameSlug] &&
          fs.existsSync(mod.dir) && !existing.has(normalizeFsPath(mod.dir)));
        return [...detected, ...manual];
      }) };
  }
  return externalModCache.result;
}

function listInstalledMods() {
  const state = loadState();
  const mods = state.__mods__ && typeof state.__mods__ === "object" ? state.__mods__ : {};
  const out = [];
  for (const [slug, info] of Object.entries(mods)) {
    if (!info || typeof info !== "object") continue;
    out.push({
      slug,
      title: info.title || slug,
      baseGameSlug: info.baseGameSlug || null,
      version: info.version || null,
      dir: info.dir || null,
      exe: info.exe || null,
      portable: Boolean(info.portable),
      loadsWithBaseGame: jk2.loadsWithGame(slug),
      ...jk2.packState(slug, info),
      ...(info?.openmw ? openMwPacks.describe(ensureGameInstallRecord(state[info.baseGameSlug]), info, slug) : {}),
      installedAt: info.installedAt || null,
    });
  }
  out.sort((a, b) => String(a.title).localeCompare(String(b.title)));
  return out;
}

/** Prefer exe folder for Godot override.cfg; fall back to install dir. */
function resolveOpenCiv3InstallDir() {
  const state = loadState();
  const game = ensureGameInstallRecord(state[OPENCIV3_SLUG]);
  if (!game) return null;
  const edSlug = game.editionSlug || DEFAULT_EDITION_SLUG;
  const info = game.editions?.[edSlug] || null;
  const exe = exeOnDisk(info) || exeOnDisk(game) || null;
  if (exe) return resolveGameDir(exe);
  const dir = info?.dir || game.dir;
  if (dir && fs.existsSync(dir)) return resolveGameDir(dir);
  return null;
}

async function uninstallMod(slug) {
  const state = loadState();
  if (!state.__mods__ || !state.__mods__[slug]) return { status: "not-installed" };
  const info = state.__mods__[slug];
  const outcast = info?.jk2Files && jk2.get(slug);
  if(outcast && info.jk2Files && info.baseGameSlug===jk2.base) await jk2.remove(outcast,info);
  const externalInstallerWarning = info.installerManagedExternally
    ? "Removed from PlayBound. This patch's installer does not provide a verified automatic rollback; reinstall the original game files to undo it."
    : null;
  const baseGameSlug = info.baseGameSlug || null;

  /**
   * Put back anything this mod overwrote, and remove what it added.
   *
   * Best effort: a missing backup or a locked file must not stop the mod being
   * removed from the library, or it becomes impossible to uninstall.
   */
  let restored = 0;
  for (const entry of Array.isArray(info.backups) ? info.backups : []) {
    try {
      if (entry?.backup && fs.existsSync(entry.backup)) {
        await fsp.copyFile(entry.backup, entry.path);
        await fsp.rm(entry.backup, { force: true });
        restored++;
      }
    } catch (err) {
      console.warn(`[mod] restore failed for ${entry?.path}:`, err?.message || err);
    }
  }
  for (const file of Array.isArray(info.written) ? info.written : []) {
    try {
      await fsp.rm(file, { force: true });
    } catch (err) {
      console.warn(`[mod] cleanup failed for ${file}:`, err?.message || err);
    }
  }

  if (info.openmw?.cfg) {
    await unregisterOpenMwMod(info.openmw.cfg, slug);
    // The mod lives in its own folder under the engine's mods/ directory.
    const ownDir = info.openmw.dir;
    if (ownDir && /[\\/]mods[\\/][^\\/]+$/i.test(ownDir)) {
      await fsp.rm(ownDir, { recursive: true, force: true }).catch((err) =>
        console.warn("[mod] could not remove", ownDir, err?.message || err)
      );
    }
  }

  const portableDir =
    !info.jk2Files && info.dir &&
    (info.portable || isPlayBoundManagedModDir(slug, info.dir)) &&
    !isBaseGameInstallDir(baseGameSlug, info.dir)
      ? info.dir
      : null;
  let warning = null;
  if (portableDir) {
    warning = await tryRemovePlayBoundInstallDir(slug, portableDir);
  }

  if (state.__mods__[slug]?.rollback?.dir) fs.rm(state.__mods__[slug].rollback.dir, { recursive: true, force: true }, () => {});
  delete state.__mods__[slug];
  saveState(state);
  if (baseGameSlug) {
    await syncLibrary(slug, "uninstall", undefined, { kind: "mod", baseGameSlug });
  }
  notifyUninstalled(slug);
  return { status: "uninstalled", dir: info.dir || null, baseGameSlug, restored, warning: warning || externalInstallerWarning };
}

function sanitizeShortcutName(name) {
  return String(name || "Game")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80) || "Game";
}

async function createGameShortcut(slug) {
  const state = loadState();
  const info = state[slug];
  if (!exeOnDisk(info)) {
    throw new Error("Not installed — no executable found");
  }
  const entry = catalogEntry(slug);
  const title = sanitizeShortcutName(entry?.title || slug);
  // .lnk to a .jar is unreliable; prefer play.cmd when present (github-jar installs).
  let targetPath = info.exe;
  if (/\.jar$/i.test(targetPath)) {
    const cmdBeside = path.join(path.dirname(targetPath), "play.cmd");
    if (fs.existsSync(cmdBeside)) targetPath = cmdBeside;
  }
  await Platform.createShortcut({
    title,
    targetPath,
    args: "",
    description: `Play ${title}`,
    icon: info.exe,
  });
  return { title };
}

function clearContext() {
  context = null;
  pushContext();
  return true;
}

/* ── IPC ───────────────────────────────────────────────────── */

ipcMain.handle("get-context", () => buildContextPayload());

function isTrustedIpcSender(event) {
  const url = event?.senderFrame?.url || event?.sender?.getURL?.() || "";
  return typeof url === "string" && url.startsWith("file:");
}

function requireTrustedIpc(event) {
  if (!isTrustedIpcSender(event)) {
    throw new Error("Rejected IPC from an untrusted frame");
  }
}

ipcMain.handle("choose-directory", async (_event, defaultPath) => {
  const result = await dialog.showOpenDialog(win, {
    title: "Choose install location",
    defaultPath,
    properties: ["openDirectory", "createDirectory"],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

  ipcMain.handle("install", (event, slug, targetDir, editionSlug, addons) => {
    requireTrustedIpc(event);
    return installGame(slug, targetDir, editionSlug || null, addons, { pulseEligible: true });
  });
ipcMain.handle("get-install-queue", () => getInstallQueueSnapshot());
ipcMain.handle("cancel-install-queue-item", (_event, slug, editionSlug) =>
  cancelInstallQueueItem(slug, editionSlug || null)
);
ipcMain.handle("install-mod", (_event, slug, baseDir, edition) => installMod(slug, baseDir || null, edition));
ipcMain.handle("locate-exe", (_event, slug, opts) =>
  locateGameExecutable(slug, {
    scanOnly: Boolean(opts?.scanOnly),
    skipScan: Boolean(opts?.skipScan),
  })
);
const localLibrary = require("./services/localLibrary").createLocalLibrary({
  app, scope: () => {
    const settings = loadSettings();
    if (!settings.launcherToken) return null;
    return settings.localLibraryUser ? "account:" + settings.localLibraryUser : "session:" + settings.launcherToken;
  },
  model: () => connectedStores.storeModel(),
  ignoredIds: () => loadSettings().ignoredLibraryCandidates || [],
  checkInstalls: urls => storeHandoffs.find(urls, true),
});
ipcMain.handle("local-library", event => {
  requireTrustedIpc(event);
  const {games} = localLibrary.list();
  return {games:games.map(({store,id,title,cached,playniteId,epicArtifact}) => ({store,id,title,cached,playniteId,epicArtifact}))};
});
function importProducts(row) {
  const products = [];
  const id = row.steamId || row.steamImportId;
  if (id) products.push("custom-steam-" + id);
  if (row.store && row.storeId) products.push("custom-" + row.store.toLowerCase() + "-" + row.storeId);
  if (row.storeItemId) products.push("custom-epic-" + row.storeItemId);
  return products;
}
ipcMain.handle("scan-library-candidates", (event, folder, requestId) => {
  requireTrustedIpc(event);
  const report = Number.isSafeInteger(requestId) ? (stage, checked, total) => {
    if (!event.sender.isDestroyed()) event.sender.send("library-scan-progress", requestId, {stage,checked,total});
  } : undefined;
  const installs = listLibraryScanCandidates(folder === true, report).then(result => {
    for (const row of result.games) {
      row.products = importProducts(reviewedLibraryCandidates.get(row.slug) || {});
      if (!row.slug.startsWith("custom-")) {
        const entry = catalogEntry(row.slug);
        const steam = entry && (steamAppIdFor(entry) || steamAppIdForEntry(entry));
        if (steam) row.products.push("custom-steam-" + steam);
      }
    }
    return result;
  });
  return localLibrary.scan(installs, folder === true, new Set(loadSettings().ignoredLibraryCandidates || []), !!report);
});
ipcMain.handle("manage-library-import", (event, action, slugs) => {
  requireTrustedIpc(event);
  if (action === "stop-sync") return localLibrary.stopSync();
  const settings = loadSettings();
  if (action === "remove" && Array.isArray(slugs) && slugs.length === 1) {
    const slug = slugs[0];
    const state = loadState();
    if (typeof slug !== "string" || !slug.startsWith("custom-") || !state[slug]?.custom) return;
    delete state[slug];
    saveState(state);
    settings.matchableImports = (settings.matchableImports || []).filter(item => item !== slug);
    saveSettings(settings);
    scheduleQuietLibrarySyncRetry();
    notifyUninstalled(slug);
    return;
  }
  if (action === "ignore" && Array.isArray(slugs)) {
    const reviewed = slugs.filter(slug => reviewedLibraryCandidates.has(slug) || localLibrary.offered(slug));
    settings.ignoredLibraryCandidates = [...new Set([...(settings.ignoredLibraryCandidates || []), ...reviewed])];
  } else if (action === "forget") settings.libraryScanRoots = [];
  else if (action === "reset") settings.ignoredLibraryCandidates = [];
  else if (action === "undo") {
    const state = loadState();
    let restored = localLibrary.undo(settings.lastLocalImport);
    delete settings.lastLocalImport;
    for (const record of settings.lastLibraryImport || []) {
      if (!state[record.slug] || importRecordDigest(state[record.slug]) !== record.after) continue;
      if (record.before) state[record.slug] = record.before;
      else delete state[record.slug];
      restored++;
    }
    saveState(state);
    delete settings.lastLibraryImport;
    saveSettings(settings);
    scheduleQuietLibrarySyncRetry();
    return restored;
  }
  saveSettings(settings);
});
let steamArtRoots;
const steamArtReads = new Map();
ipcMain.handle("steam-library-art", (event, id) => {
  requireTrustedIpc(event);
  if (typeof id !== "string" || !/^[1-9]\d{0,9}$/.test(id)) return null;
  const { cacheRoots, findArtwork } = require("./services/steamLibraryArt");
  steamArtRoots ??= cacheRoots(app.getPath("home"));
  if (!steamArtReads.has(id)) {
    steamArtReads.set(id, steamArtRoots.then(roots => findArtwork(roots, id))
      .finally(() => steamArtReads.delete(id)));
  }
  return steamArtReads.get(id);
});
ipcMain.handle("add-scanned-games", async (event, slugs, requestId, scan, auto) => {
  requireTrustedIpc(event);
  if (!Array.isArray(slugs) || !localLibrary.current(scan)) throw Error("Your library changed. Scan again.");
  const result = await addScannedLibraryGames(slugs, (checked, total) => {
    if (!event.sender.isDestroyed()) event.sender.send("library-import-progress", requestId, checked, total);
  });
  const installed = new Set(result.added.map(row => row.slug));
  try {
    const local = localLibrary.save(scan, slugs, installed, auto === true);
    if (local.batch) {
      const settings = loadSettings();
      if (!installed.size) delete settings.lastLibraryImport;
      settings.lastLocalImport = local.batch;
      saveSettings(settings);
    }
    result.added.push(...local.added);
    result.localCount = local.added.length;
    result.syncing = localLibrary.list().syncing;
  } catch (error) {
    if (!installed.size) throw error;
    result.warning = "Installed games were added. Couldn’t save the other games. Please scan again.";
  }
  return result;
});
ipcMain.handle("add-custom-game", (_event, customTitle) =>
  addCustomGameExecutable(customTitle || null)
);
ipcMain.handle("dismiss-pending-install", (_event, slug) => dismissPendingInstall(slug));
ipcMain.handle("play", (_event, slug, join, editionSlug, opts) =>
  playGame(slug, join || null, editionSlug || null, opts || null)
);
function closedInstall(slug) {
  const state = loadState();
  if (typeof slug !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(slug) || !Object.hasOwn(state,slug))
    throw Error("Choose an installed game.");
  const game = ensureGameInstallRecord(state[slug]);
  if (activeLaunches.has(slug)) throw Error("Close the game before changing enhancements.");
  return {state,game};
}

ipcMain.handle("prefer-edition", (_event, slug, edition) => {
  const {state,game} = closedInstall(slug);
  const preferred = require("./services/editionPreference").choose(game,edition,playableExePath);
  state[slug] = syncGameInstallSummary(preferred);
  if (state[slug].editionSlug !== edition) throw Error("Refresh the installed editions and try again.");
  saveState(state);
  return edition;
});

ipcMain.handle("set-openmw-pack", (_event, slug, edition, mod, on) => {
  const {state,game} = closedInstall(slug);
  const info = state.__mods__?.[mod];
  if (!info || info.baseGameSlug !== slug || typeof mod !== "string" || modInstallJobs.has(mod))
    throw Error("Wait for installation to finish before changing this mod.");
  if (isAnyImageRunning(process.platform === "win32" ? ["openmw.exe","openmw-launcher.exe"] : ["openmw","openmw-launcher"]))
    throw Error("Close OpenMW and its setup window before changing mods.");
  return openMwPacks.toggle(game,info,mod,edition,on);
});
ipcMain.handle("set-pack-enabled", async (_event, slug, enabled) => {
  if (typeof slug !== "string" || !jk2.loadsWithGame(slug)) throw Error("Unknown texture or asset pack.");
  if (isAnyImageRunning(["jk2sp.exe", "jk2mp.exe", "jk2mvmp.exe"]))
    throw Error("Close Jedi Outcast before switching packs.");
  return jk2.setEnabled(slug, loadState().__mods__?.[slug], enabled);
});
ipcMain.handle("play-mod", (_event, slug, opts) => playMod(slug, opts || null));
ipcMain.handle("get-game-controls", (_event, slug) =>
  resolveControlsForGame(slug, catalogEntry(slug))
);

/**
 * Whether "Join Multiplayer" can do what it says for this game.
 *
 * The connect syntax lives in services/connectArgs.js, which is the launcher's
 * own knowledge and not something the website can see — so this is answered
 * here rather than by the API. An entry that is explicitly null means the
 * client joins from an in-game menu, which is not a one-click join.
 */
/*
 * Read and set the per-game elevation preference directly.
 *
 * The retry offer only appears after a launch has already failed, and a game
 * added by hand has no catalog row for `needsAdmin` — so without this there is
 * no way to configure a game that is known to need administrator rights until
 * it has gone wrong once.
 */
ipcMain.handle("get-library-elevation", () => {
  const loadElevation = loadSettings().elevatedGames || {};
  const fixed = catalog.filter(game => game.needsAdmin).map(game => game.slug);
  return { fixed, enabled: Object.keys(loadElevation).filter(slug => loadElevation[slug]) };
});
ipcMain.handle("get-run-as-admin", (_event, slug) => {
  const clean = String(slug || "");
  const entry = catalogEntry(clean);
  return {
    enabled: elevationRemembered(clean) || Boolean(entry?.needsAdmin),
    // The catalog's answer is not the player's to turn off here; saying which
    // source it came from lets the menu show it as fixed rather than a toggle
    // that appears not to work.
    fromCatalog: Boolean(entry?.needsAdmin),
  };
});

ipcMain.handle("set-run-as-admin", (_event, slug, on) => {
  const clean = String(slug || "");
  if (!clean) return { ok: false };
  rememberElevation(clean, Boolean(on));
  return { ok: true, enabled: Boolean(on) };
});

/**
 * The server Join Multiplayer would drop the player into.
 *
 * Asked of the site rather than computed here: the ranking, the population
 * window and the latency cut are shared with the website so both offer the
 * same server, and the site is already talking to every master server. A
 * failure returns a reason rather than throwing, because the button turns each
 * one into different words.
 */
ipcMain.handle("search-site", async (_event, query) => {
  const q = String(query || "").trim().slice(0, 100);
  if (!q) return null;
  try {
    const res = await apiFetch(`${getApiBase()}/api/launcher/search?q=${encodeURIComponent(q)}`, {
      headers: launcherApiHeaders({ accept: "application/json" }),
      signal: AbortSignal.timeout(12000),
    });
    return res.ok ? await res.json() : null;
  } catch (err) {
    console.warn("[search] lookup failed:", err?.message || err);
    return null;
  }
});
const { createPulse, icmpPingMs } = require("./services/pulse");
const pulseService = createPulse({ enabled: () => experience.pulseEnabled() });
ipcMain.handle("pulse-pings", (_event, candidates, budget) => pulseService.partyPings(candidates, budget));
ipcMain.handle("find-best-server", async (_event, slug, editionSlug, options) => {
  const clean = String(slug || "").trim();
  if (!/^[a-z0-9][a-z0-9-]*$/.test(clean)) return { server: null, reason: "unsupported" };
  const edition = String(editionSlug || "").trim();
  const query = new URLSearchParams();
  if (/^[a-z0-9][a-z0-9-]*$/.test(edition)) query.set("edition", edition);
  try {
    const enabled = experience.pulseEnabled();
    // A web auto-pick already carries the browser's fallback. An explicit
    // invitation never enters this handler.
    if (options?.webFallback && !enabled) return null;
    if (enabled) query.set("pulse", "1");
    const installed = listEditionEntries(loadState()[clean]).find(entry =>
      (entry.editionSlug || DEFAULT_EDITION_SLUG) === (edition || DEFAULT_EDITION_SLUG));
    if (/^release-\d{8}$/.test(installed?.version)) query.set("version", installed.version);
    const res = await apiFetch(
      `${getApiBase()}/api/games/${encodeURIComponent(clean)}/best-server?${query}`,
      {
        headers: launcherApiHeaders({ accept: "application/json" }),
        cache: "no-store",
        signal: AbortSignal.timeout(options?.webFallback ? 1500 : 12000),
      }
    );
    if (!res.ok) return options?.webFallback ? null : { server: null, reason: "unsupported" };
    const result = await res.json();
    return enabled ? await pulseService.select(result) : result;
  } catch (err) {
    console.warn("[join] best-server lookup failed:", err?.message || err);
    return options?.webFallback ? null : { server: null, reason: "none-suitable" };
  }
});
ipcMain.handle("post-telemetry", async (_event, payload) => {
  try {
    const body =
      payload && typeof payload === "object"
        ? {
            event: String(payload.event || ""),
            properties:
              payload.properties && typeof payload.properties === "object"
                ? payload.properties
                : {},
            timestamp: String(payload.timestamp || new Date().toISOString()),
            sessionId: String(payload.sessionId || ""),
            anonymousId: String(payload.anonymousId || ""),
          }
        : null;
    if (!body?.event || body.sessionId.length < 8 || body.anonymousId.length < 8) {
      return { ok: false };
    }
    const res = await fetch(`${getApiBase()}/api/telemetry`, {
      method: "POST",
      headers: launcherApiHeaders({
        "Content-Type": "application/json",
        accept: "application/json",
        "user-agent": `playbound-launcher/${app.getVersion()} (${process.platform})`,
      }),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
});
ipcMain.handle("uninstall", (event, slug, editionSlug) => {
  requireTrustedIpc(event);
  return confirmAndUninstallGame(slug, editionSlug || null);
});
ipcMain.handle("get-installed", () => listInstalledGames());
ipcMain.handle("link-installed-mod", async (_event, baseGameSlug) => {
  const game = loadState()[baseGameSlug];
  if (!game?.dir || baseGameSlug === "__mods__") throw new Error("Select an installed game.");
  const picked = await dialog.showOpenDialog(win, { title: "Select the installed mod folder", defaultPath: game.dir, properties: ["openDirectory"] });
  if (picked.canceled || !picked.filePaths.length) return false;
  const dir = await fsp.realpath(picked.filePaths[0]);
  if (sameFsPath(dir, game.dir) || dir === path.parse(dir).root) throw new Error("Select the individual mod folder.");
  const settings = loadSettings();
  const title = path.basename(dir).slice(0, 256);
  const slug = "external-local-" + require("node:crypto").createHash("sha256").update(baseGameSlug + "/" + normalizeFsPath(dir)).digest("hex").slice(0, 32);
  const mods = settings.linkedModFolders || [];
  if (!mods.some(mod => mod.slug === slug)) saveSettings({ ...settings, linkedModFolders: [...mods, { dir, baseGameSlug, title, slug, external: true, manual: true }] });
  externalModCache = null;
  scheduleQuietLibrarySyncRetry();
  return true;
});
ipcMain.handle("unlink-installed-mod", (_event, slug) => {
  const settings = loadSettings();
  saveSettings({ ...settings, linkedModFolders: (settings.linkedModFolders || []).filter(mod => mod.slug !== slug) });
  externalModCache = null;
  scheduleQuietLibrarySyncRetry();
});
ipcMain.handle("get-installed-mods", async () => [...listInstalledMods(), ...await externalLibraryMods()]);
const modRollbackControl = require("./services/modRollbackControl").createModRollbackControl({
  loadState, rollbackRoot: modRollbackRoot,
  isBusy: (slug, baseGameSlug) => Boolean(backgroundInstallActive || activeInstallTask || installQueue.length ||
    saveOperationGuard.isBusy(slug) || (baseGameSlug && saveOperationGuard.isBusy(baseGameSlug))),
  settle: settleModRollback,
  openPath: (folder) => shell.openPath(folder),
});
ipcMain.handle("get-mod-rollback-status", (event, slug) => {
  requireTrustedIpc(event);
  return modRollbackControl.status(slug);
});
ipcMain.handle("rollback-mod", (event, slug) => {
  requireTrustedIpc(event);
  return modRollbackControl.rollback(slug);
});
ipcMain.handle("open-mod-rollback-backup", (event, slug) => {
  requireTrustedIpc(event);
  return modRollbackControl.openBackup(slug);
});
const connectedStores=require("./services/connectedStores");
let storeDrives;
const storeHandoffs=require("./services/storeHandoffs").createHandoffs({
  loadSettings,saveSettings,open:safeOpenExternal,
  async scan(store,ids){
    if(store==="steam")return require("./services/discoverSteamGames").discoverSteamGames(steamLibraryRoots(), new Set(ids));
    if(process.platform!=="win32")return [];
    const stores=require("./services/discoverStoreGames");
    if(store==="epic")return stores.discoverEpicGames(path.join(process.env.ProgramData || "C:\\ProgramData","Epic/EpicGamesLauncher/Data/Manifests"));
    if(store!=="gog")return [];
    storeDrives ||= stores.windowsStoreRoots().catch(()=>[]);
    const roots=new Set(["C:\\GOG Games",path.join(process.env["ProgramFiles(x86)"]||"C:\\Program Files (x86)","GOG Galaxy","Games")]);
    for(const drive of await storeDrives){
      roots.add(path.join(drive,"GOG"));
      roots.add(path.join(drive,"GOG Games"));
    }
    return stores.discoverGogGames(roots,new Set(ids));
  },
  async accept(candidate,watch,current){
    const slug="custom-"+watch.store+"-"+watch.id;
    const state=loadState();
    for(const [key,game] of Object.entries(state)){
      if(!game||key==="__mods__")continue;
      if(key===slug && game.pending)return false;
      if(!exeOnDisk(game))continue;
      if(key===slug||game.exe===candidate.exe||game.dir&&normalizeFsPath(game.dir)===normalizeFsPath(candidate.dir)){
        // Never import a second copy of a game that the catalog already detected.
        if(!game.storeId&&current()){
          game.store=watch.store;game.storeId=watch.id;
          game.storeNamespace=watch.namespace;game.storeItemId=watch.item;
          saveState(state);
          if(win&&!win.isDestroyed())win.webContents.send("install-detected",{slug:key,scanned:1});
        }
        return true;
      }
    }
    const candidates=new Map([[slug,{...candidate,slug,custom:true,store:watch.store,storeId:watch.id}]]);
    const result=await addScannedLibraryGames([slug],null,{candidates,current});
    return !!result.added.length;
  }
});
ipcMain.handle("open-store-copy",async(event,url)=>{
  requireTrustedIpc(event);
  if(typeof url!=="string"||url.length>512)throw Error("Choose a store game.");
  if (!loadSettings().launcherToken) {
    const { ownedStoreActions } = await connectedStores.storeModel();
    if (!localLibrary.list().games.some(g => ownedStoreActions(g).some(([, link]) => link === url))) return false;
    return safeOpenExternal(url, {skipUtm:true});
  }
  return storeHandoffs.start(url);
});
ipcMain.handle("add-store-copy",async(event,url)=>{
  requireTrustedIpc(event);
  if(typeof url!=="string"||url.length>512)return false;
  return (await storeHandoffs.find([url],true)).length===1;
});
const storeController=connectedStores.controller({
  app,loadSettings,saveSettings,name:getRemoteDeviceName,request:launcherJson,open:storeHandoffs.start,
  inventory:()=>{
    const ids=new Set();
    for(const [slug,game] of Object.entries(loadState())){
      if(slug==="__mods__"||!game||typeof game!=="object")continue;
      // Match Play readiness. A stale directory, queued install or empty edition
      // record must never acknowledge a remote install as complete.
      if (!playableExePath(game) && !listEditionEntries(game).some(e => !e.pending && playableExePath(e))) continue;
      if(/^[\w.-]{1,200}$/.test(slug))ids.add(slug);
      const steam=game.steamImportId;
      if(steam&&/^\d+$/.test(steam))ids.add("custom-steam-"+steam);
      if(/^(steam|gog|epic)$/i.test(game.store)&&/^[\w.-]{1,128}$/.test(game.storeId||""))ids.add("custom-"+game.store.toLowerCase()+"-"+game.storeId);
    }
    return [...ids].slice(0,10000);
  },
  onChanged:()=>{if(win&&!win.isDestroyed())win.webContents.send("store-library-changed");},
});
function storeHandler(channel,read){
  ipcMain.handle(channel,async event=>{
    requireTrustedIpc(event);
    const token=loadSettings().launcherToken;
    if(!token)throw Error("Sign in to manage your connected accounts.");
    const data=await read();
    if(loadSettings().launcherToken!==token)throw Error("Your account changed. Reopen Store accounts.");
    return data;
  });
}
storeHandler("local-store-libraries",()=>connectedStores.readLocal(app));
storeHandler("legendary-library",()=>connectedStores.legendary(dialog));
storeHandler("galaxy-progress",async()=>{
  const file=await connectedStores.galaxy(app,true);
  if(!file?.text)throw Error(file?.issue||"Open Galaxy and refresh your games first.");
  const {accountRef,progress}=JSON.parse(file.text);
  if(!progress?.length)throw Error("Galaxy didn’t return achievement progress. Uncheck achievements to import only your games.");
  return {accountRef,progress};
});
storeHandler("gog-awards",()=>connectedStores.gogAwards(app));
storeHandler("store-devices",()=>storeController.list());
storeHandler("store-disable",async()=>{
  const list=await storeController.list();
  if(list.local)await launcherJson("/api/library/store-devices",{method:"POST",body:{action:"disable",device:list.local}});
  return storeController.list();
});
storeHandler("store-enable",async()=>{
  const token = loadSettings().launcherToken;
  const {response}=await dialog.showMessageBox({type:"question",buttons:["Cancel","Allow requests"],defaultId:0,cancelId:0,
    message:"Allow remote store requests on this computer?",
    detail:"PlayBound will share installed game IDs with your account. You can open store installers here from your other devices. Store sign-in and confirmation may still be required."});
  if (loadSettings().launcherToken !== token) throw new Error("Your account changed. Reopen Store accounts.");
  return response===1?storeController.enable():storeController.list();
});
ipcMain.handle("library-shelf",async(event,body)=>{
  requireTrustedIpc(event);
  if(!loadSettings().launcherToken)throw Error("Sign in to sync your library");
  return launcherJson("/api/library/shelf",body?{method:"POST",body,timeoutMs:12000}:{timeoutMs:12000});
});
ipcMain.handle("owned-store-library", async (event, body) => {
  requireTrustedIpc(event);
  const token = loadSettings().launcherToken;
  if (!token) throw new Error("Sign in to PlayBound to import your store library.");
  const encoded = body == null ? undefined : JSON.stringify(body);
  if (encoded && Buffer.byteLength(encoded) > 4000000) throw new Error("Library exceeds 4 MB.");
  const response = await fetch(getApiBase() + "/api/library/owned", {
    method: encoded ? "POST" : "GET",
    headers: launcherApiHeaders({ "Content-Type": "application/json" }),
    body: encoded, signal: AbortSignal.timeout(20000),
  });
  const result = await response.json();
  if (loadSettings().launcherToken !== token) throw new Error("Your account changed. Reopen Store accounts.");
  if (!response.ok) throw new Error(result.error || "Could not load the store library.");
  if (!body && result.libraries?.length) {
    result.installedProducts=await connectedStores.matchInstalls(result.libraries,storeHandoffs);
    if (loadSettings().launcherToken !== token) throw new Error("Your account changed. Reopen Store accounts.");
  }
  return result;
});
const storeSignIn = require("./services/storeSignIn").createStoreSignIn({BrowserWindow,session,getWindow:()=>win});
ipcMain.handle("import-owned-store",async(event,store,signInRequested)=>{
  requireTrustedIpc(event);
  const token=loadSettings().launcherToken;
  if(!token)throw Error("Sign in to PlayBound to import your games.");
  const checkAccount=()=>{
    if(loadSettings().launcherToken!==token)throw Error("Your account changed. Import your games again.");
  };
  const {createOwnedImport,activeSteamId64}=require("./services/ownedImport");
  const importOwnedStore=createOwnedImport({
    request:(...args)=>{checkAccount();return launcherJson(...args);},
    signIn:storeSignIn,
    steamId:activeSteamId64,
    galaxy:achievements=>connectedStores.galaxy(app,achievements),
    amazon:()=>connectedStores.amazon(app),
    epicCatalog:connectedStores.epicCatalog,
    parseLibrary:connectedStores.parseLibrary,
  });
  const result=await importOwnedStore(store,signInRequested===true);
  checkAccount();
  return result;
});
ipcMain.handle("get-cloud-library", async (_event, scope) => {
  const settings = loadSettings();
  const token = settings.launcherToken;
  if (!token) return { entries: [], connected: false };
  try {
    const path = scope === "editions" ? "/api/library?scope=editions" : "/api/library?scope=account";
    const res = await fetch(getApiBase() + path, {
      headers: launcherApiHeaders({"x-playbound-device":getRemoteDeviceId()}),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { entries: [], connected: true, unavailable: true };
    const data = await res.json();
    return {
      entries: Array.isArray(data.entries) ? data.entries : [],
      savedEditionsByGame:
        data.savedEditionsByGame && typeof data.savedEditionsByGame === "object" ? data.savedEditionsByGame : {},
      connected: true,
    };
  } catch {
    return { entries: [], connected: true, unavailable: true };
  }
});
/**
 * Add a game or one edition to the account library without installing it,
 * or take it back out — the launcher's version of the site's "Add to Library".
 */
const LIBRARY_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,79}$/i;
ipcMain.handle("library-set-saved", async (event, payload) => {
  requireTrustedIpc(event);
  const slug = String(payload?.slug || "");
  const editionSlug = payload?.editionSlug ? String(payload.editionSlug) : null;
  const saved = Boolean(payload?.saved);
  if (!LIBRARY_SLUG_RE.test(slug) || (editionSlug && !LIBRARY_SLUG_RE.test(editionSlug))) {
    return { ok: false, error: "Unknown game." };
  }
  if (!loadSettings().launcherToken) return { ok: false, needsSignIn: true, error: "Sign in to add games to your library." };
  try {
    const base = `${getApiBase()}/api/library`;
    const res = saved
      ? await fetch(base, {
          method: "POST",
          headers: launcherApiHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ slug, intent: "save", ...(editionSlug ? { editionSlug } : {}) }),
          signal: AbortSignal.timeout(10_000),
        })
      : await fetch(
          `${base}?slug=${encodeURIComponent(slug)}${editionSlug ? `&editionSlug=${encodeURIComponent(editionSlug)}` : ""}`,
          { method: "DELETE", headers: launcherApiHeaders(), signal: AbortSignal.timeout(10_000) }
        );
    if (res.status === 401) return { ok: false, needsSignIn: true, error: "Sign in again to change your library." };
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return { ok: false, error: data?.error || `Library update failed (${res.status}).` };
    }
    return { ok: true, saved };
  } catch (err) {
    return { ok: false, error: err?.name === "TimeoutError" ? "PlayBound didn't answer. Try again." : err?.message || String(err) };
  }
});

/* ── saves ─────────────────────────────────────────────────── */

function saveContextFor(slug, editionSlug, launchInputs) {
  return resolveSaveContext(slug, editionSlug, launchInputs);
}

// Library enumeration already has a consistent snapshot. Live save operations
// still read current state, without caching it across launches or installs.
function resolveSaveContext(slug, editionSlug, launchInputs, state) {
  const entry = catalogEntry(slug);
  const context = buildSaveContext(slug, editionSlug, { entry, launchInputs, state });
  if (context.platform === "linux" && /\/playbound-flatpak\.sh$/.test(context.executable || "")) {
    context.fixes = flatpakInstall.saveFixes(
      catalogFixes.mergeFixes(entry?.fixes, context.editionFixes),
      flatpakInstall.record(path.dirname(context.executable)), app.getPath("home")
    );
  }
  const nativeSaveRule = saveLocations.nativeSaveRuleFor(slug, context);
  if (nativeSaveRule) {
    const executable = context.executable;
    let args = context.launchArgs;
    if (!launchInputs && nativeSaveRule.requires === "solarus-root" && Array.isArray(args)) {
      try {
        // Reuse the same read-only quest argument resolver as Play. Never
        // invent a quest path from a catalog title or a previous running session.
        const resolved = launchFixes.resolveLaunch(slug, {
          launchPath: executable, args, info: { dir: context.installDir }, edSlug: editionSlug,
        }, { fixes: null });
        args = resolved.launchPath === executable ? resolved.args : null;
      } catch { args = null; }
    }
    context.nativeSaveLaunch = executable && Array.isArray(context.launchArgs) ? {
      executable, args, installDir: context.installDir,
      cwd: launchInputs?.cwd || GameLauncher.resolveWorkingDirectory(executable, slug),
      platform: process.platform, home: app.getPath("home"), appData: app.getPath("appData"),
      xdgDataHome: process.env.XDG_DATA_HOME,
    } : null;
  }
  if (!launchInputs && saveLocations.effectiveRetroArchRuleFor(slug, context)) {
    const game = ensureGameInstallRecord((state ?? loadState())[slug]);
    const info = game.editions?.[editionSlug || game.editionSlug || DEFAULT_EDITION_SLUG];
    context.retroArchLaunch = require("./services/managedRetroArchSaveLaunch").currentManagedRetroArchSaveLaunch({
      slug, executable: context.executable, info, entry, editionSlug, runtime: managedRetroArch,
    });
  }
  return context;
}
function assertLuantiWorldsClosed(slug) {
  const probe = require("./services/probeWindowsImages").probeWindowsImages(["luanti.exe", "minetest.exe", "luantiserver.exe", "minetestserver.exe"]);
  if (activeLaunches.has(slug) || !probe.certain || probe.running) {
    throw Object.assign(new Error("Close Luanti clients and servers before accessing world saves"), { code: "SAVE_GAME_RUNNING" });
  }
}
function assertNativeSaveClosed(slug, runtime) {
    if (!runtime?.executable || activeLaunches.has(slug)) throw new Error("Close the game before accessing its saves");
}
function pocoSaveRoot() {
  return process.platform === "win32" ? path.join(app.getPath("home"),"AppData","LocalLow","Micah Boursier","Poco") : undefined;
}
const saveOperations = require("./services/saveOperations").createSaveOperations({
  saveData, cloudSaves, contextFor: saveContextFor, loadSettings, saveSettings,
  worldPicker: {
    tempDir: () => app.getPath("temp"),
    async pickFolder(slug) {
      const title = { poco: "Link Poco saves in LocalLow / Micah Boursier / Poco", minecraft: "Choose one Java or Bedrock world with level.dat", veloren: "Choose one Veloren singleplayer_worlds folder with meta.ron",
        gemrb: "Choose one campaign slot containing the GAM and SAV files", "dont-starve-together": "Choose your Cluster folder containing Master and any Caves shard" }[slug];
      const result = await dialog.showOpenDialog(win,{ title, ...(slug==="poco" ? {defaultPath:pocoSaveRoot()} : {}), properties:["openDirectory"], buttonLabel:"Link save folder" });
      return result.canceled ? null : result.filePaths[0];
    },
    async assertClosed(slug) {
      const names = {poco:["Poco"],"norco-act-one":["norco"],minecraft:["java","javaw","Minecraft.Windows"], gemrb:["gemrb"],
        veloren:["veloren-voxygen","veloren-server-cli"],
        "dont-starve-together":["dontstarve_steam","dontstarve_steam_x64","dontstarve_dedicated_server_nullrenderer","dontstarve_dedicated_server_nullrenderer_x64"]}[slug];
      const {assertNativeProcessClosed} = require("./services/nativeSaveProcessProbe");
      await Promise.all(names.map(name => assertNativeProcessClosed({
        platform:process.platform, executable:process.platform==="win32" ? name+".exe" :
          process.platform==="linux" ? name.slice(0,15) : name,
      })));
    },
    profiles: () => path.join(app.getPath("documents"), "Rockstar Games", "GTA V", "Profiles"),
    shockDir: () => process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA,"shocktro"),
    steamOwner: () => {
      try { return require("./services/steamAccountSaves").captureSteamAccount()?.accountId || null; }
      catch { return null; }
    },
    saveDir: slug => slug==="poco" ? pocoSaveRoot() : slug==="norco-act-one" ? path.join(app.getPath("home"), process.platform==="darwin"
      ? "Library/Application Support/com.GeographyOfRobots.norco" : "AppData/LocalLow/GeographyOfRobots/norco") : process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA,
      slug === "castlevania-revamped" ? "Castlevania_ReVamped" : "UnfortunateSpacemen/Saved/SaveGames"),
    async pick(extensions, defaultPath, slug) {
      const campaign = require("./services/campaignSlots");
      const table = campaign.tables.get(slug);
      if (table?.disk) {
        const result = await dialog.showOpenDialog(win, {
          properties: ["openFile"], title: "Choose a writable disk for " + table.title + " with the game closed",
          defaultPath, filters: [{name:"Amiga disk", extensions:["adf"]}],
        });
        return result.canceled ? null : result.filePaths[0];
      }
      if (table) {
        const result = await dialog.showOpenDialog(win, {
          properties: ["openFile"], title: "Choose save.lua for " + table.title,
          defaultPath: path.join(app.getPath("appData"), table.identity, "save.lua"),
          filters: [{name:"Score table", extensions:["lua"]}],
        });
        return result.canceled ? null : result.filePaths[0];
      }
      if (slug===campaign.norco) {
        const slots=[];
        for (const dir of [defaultPath,path.join(defaultPath,"SaveData")]) {
          for (const name of campaign.names) {
            const file=path.join(dir,name);
            if (await require("node:fs/promises").lstat(file).catch(()=>null)) slots.push(file);
          }
        }
        if (!slots.length) throw new Error("Save in Act One first, then close the game and try again.");
        const choice=await dialog.showMessageBox(win,{type:"question",title:"PlayBound | NORCO Act One",
          message:"Which slot belongs to Act One?",detail:"The full game uses this location too. Choose only your demo save. Backups are manual.",
          buttons:["Cancel",...slots.map(file=>path.relative(defaultPath,file))],defaultId:0,cancelId:0});
        return slots[choice.response-1] || null;
      }
      if (slug===campaign.containment) {
        const result=await dialog.showOpenDialog(win,{properties:["openFile"],defaultPath,
          title:"Choose your savedatN.dat in Data/savedata for the current episode",filters:[{name:"Containment slot",extensions:["dat"]}]});
        return result.canceled ? null : result.filePaths[0];
      }
      if (slug===campaign.marble || slug===campaign.wings) {
        const gold=slug===campaign.marble;
        const result=await dialog.showOpenDialog(win,{properties:["openFile"],
          title:gold ? "Choose Marble Blast Gold's marble/client/prefs.cs" : "Choose your Wings of Dawn campaign in data/players",
          filters:[{name:gold?"Gold preferences":"Campaign save",extensions:[gold?"cs":"csg"]}]});
        return result.canceled ? null : result.filePaths[0];
      }
      if (extensions.includes("sav")) {
        const title = slug === "castlevania-revamped" ? "Choose an original Simon save from this PC" : "Choose your Unfortunate Spacemen save";
        const result = await dialog.showOpenDialog(win, { title, properties: ["openFile"], defaultPath,
          filters: [{ name: "Game saves", extensions }] });
        return result.canceled ? null : result.filePaths[0];
      }
      const result = await dialog.showOpenDialog(win, {
        title: extensions.includes("xml") ? "Choose your Shock Troopers UserDefault.xml" : defaultPath ? "Choose a GTA V Legacy Story Mode save (SGTA50000 to SGTA50015)" : "Choose the saved world to back up",
        properties: ["openFile"], defaultPath,
        filters: extensions.includes("xml") ? [{name:"Shock Troopers profile",extensions}] : defaultPath ? [] : [{name:"Saved world", extensions}],
      });
      return result.canceled ? null : result.filePaths[0];
    },
    async destination() {
      const result = await dialog.showOpenDialog(win, {
        title: "Choose a folder for the recovered copy", properties: ["openDirectory","createDirectory"],
      });
      return result.canceled ? null : result.filePaths[0];
    },
  },
  openPath: dir => shell.openPath(dir),
  assertNativeSaveClosed,
  beforeNativeSaveCheck: async (slug, runtime) => {
    assertNativeSaveClosed(slug, runtime);
    await require("./services/nativeSaveProcessProbe").assertNativeProcessClosed(runtime);
    assertNativeSaveClosed(slug, runtime);
  },
  nativeSaveDependencies: {
    readSyndwarsRegistry: () => {
      if (process.platform !== "win32") throw new Error("Windows registry is unavailable");
      return require("./services/syndwarsSaveRoot").createAsyncSyndwarsRegistryReader({
        powershellExecutable: path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
      })();
    },
  },
  luanti: {
    scratchRoot: app.getPath("temp"), assertClosed: assertLuantiWorldsClosed,
    // The outer saveOperationGuard holds slug-level exclusion throughout each
    // mutation (base Luanti plus all five editions), including cloud transport.
    // These process probes reject observed/uncertain activity; they are not an
    // OS ownership lock against an external process starting between probes.
    withClosedWorlds: async (slug, work) => {
      assertLuantiWorldsClosed(slug);
      const result = await work();
      assertLuantiWorldsClosed(slug);
      return result;
    },
    validateDependencies: require("./services/luantiInstalledDependencies").validateInstalledLuantiDependencies,
  },
});
const refreshSaveCatalog = require("./services/saveCatalogRefresh").createSaveCatalogRefresh({
  ensureCatalogEntry, resolveEditionForInstall, loadState, saveState, ensureGameInstallRecord,
});

const saveReporter = require("./services/saveReporting").createSaveReporter({
  report: (event, data) => telemetry.track(event, data),
  context: (slug, editionSlug) => {
    const ctx = saveContextFor(slug, editionSlug);
    return { fixes: catalogFixes.mergeFixes(catalogEntry(slug)?.fixes, ctx.editionFixes) };
  },
  log: (data) => console.log("[saves]", JSON.stringify(data)),
});
function reportSaveOperation(name, handler) {
  return saveReporter(name, saveOperationGuard.wrap(name, handler));
}
function handleSaveOperation(name, handler) {
  const guarded = reportSaveOperation(name, handler);
  ipcMain.handle(`saves-${name}`, (event, ...args) => {
    requireTrustedIpc(event);
    return guarded(event, ...args);
  });
}

// One prepared context per operation, including owner-scoped open-folder.
for (const [channel, method] of Object.entries({
  list: "list", snapshot: "snapshot", restore: "restore", "sync-status": "syncStatus",
  upload: "upload", download: "download", "open-folder": "openFolder",
})) {
  handleSaveOperation(channel, async (_event, slug, editionSlug, snapshotId) => {
    const edition = editionSlug || DEFAULT_EDITION_SLUG;
    if (method === "restore" && !snapshotId) throw new Error("No snapshot chosen.");
    if (["snapshot", "restore", "upload", "download"].includes(method)) await refreshSaveCatalog(slug, edition);
    return method === "restore" || method === "download"
      ? saveOperations[method](slug, edition, snapshotId || null)
      : saveOperations[method](slug, edition);
  });
}
handleSaveOperation("set-enabled", (_event, slug, edition, enabled) =>
  saveOperations.setEnabled(slug, edition || DEFAULT_EDITION_SLUG, enabled));
handleSaveOperation("choose-world", async (_event, slug, edition, action) => {
  return saveOperations.choose(slug, edition || DEFAULT_EDITION_SLUG, action);
});
ipcMain.handle("uninstall-mod", (_event, slug) => uninstallMod(slug));
ipcMain.handle("create-shortcut", (_event, slug) => createGameShortcut(slug));
ipcMain.handle("get-openciv3-display", async () => {
  const target = resolveOpenCiv3InstallDir();
  if (!target) throw new Error("OpenCiv3 is not installed");
  return readDisplaySettings(target);
});
ipcMain.handle("set-openciv3-display", async (_event, payload = {}) => {
  const target = resolveOpenCiv3InstallDir();
  if (!target) throw new Error("OpenCiv3 is not installed");
  return writeDisplaySettings(target, {
    width: payload?.width,
    height: payload?.height,
  });
});
ipcMain.handle("open-folder", async (_event, dir) => {
  const target = String(dir || "");
  if (!target || !fs.existsSync(target)) throw new Error("Folder not found");
  /*
   * shell.openPath hands a *file* to its default handler, which for .exe, .bat
   * or .lnk means running it. This handler takes a raw path from the renderer,
   * so without this check any script execution in the renderer would escalate
   * to running an arbitrary program on the host. Every caller passes an install
   * directory, so requiring a directory costs nothing.
   *
   * Deliberately not constrained to allowedExecutableRoots(): players can point
   * an install anywhere via Locate, and refusing to open a folder they chose
   * would break a working feature to no benefit — the execution primitive is
   * what mattered here, and it is gone.
   */
  let stat;
  try {
    stat = fs.statSync(target);
  } catch {
    throw new Error("Folder not found");
  }
  if (!stat.isDirectory()) throw new Error("Not a folder");
  await shell.openPath(target);
  return true;
});
ipcMain.handle("clear-context", () => clearContext());
/**
 * Open a Discord invite in the desktop app when it is installed, falling back
 * to the browser only if that handoff itself fails.
 *
 * Handing the raw https invite to the browser — which is what this used to do —
 * always landed people in web Discord even with the app open, so party voice
 * never actually joined the channel they were already signed into. An earlier
 * version of this then opened the browser invite unconditionally alongside
 * the app every time, as a safety net for discord:// silently landing on a
 * blank home screen instead of the channel — but that meant two windows
 * opening on every single click, which is worse than the rare silent miss it
 * was guarding against.
 *
 * The discord:// URL is rebuilt here from a validated invite code rather than
 * forwarded, so the security allowlist stays https-only and no caller can push
 * an arbitrary protocol URL through this path.
 */
ipcMain.handle("open-discord-invite", async (_event, inviteUrl) => {
  const httpsUrl = String(inviteUrl || "").trim();
  if (!httpsUrl) {
    return { ok: false, error: "Missing invite URL" };
  }
  const code = parseDiscordInviteCode(httpsUrl);
  let openedApp = false;

  if (isDiscordInstalled() && code) {
    for (const deepLink of [`discord://-/invite/${code}`, `discord://invite/${code}`]) {
      try {
        await shell.openExternal(deepLink);
        openedApp = true;
        break;
      } catch (err) {
        console.warn("discord app handoff failed, trying next format:", err?.message || err);
      }
    }
  } else if (isDiscordInstalled() && isDiscordUrl(httpsUrl) && !code) {
    try {
      await shell.openExternal("discord://");
      openedApp = true;
    } catch (err) {
      console.warn("discord app open failed:", err?.message || err);
    }
  }

  if (openedApp) {
    return { ok: true, openedApp: true };
  }

  // Discord isn't installed, or every deep-link attempt above threw — the
  // web invite is the only way left to join.
  try {
    await safeOpenExternal(httpsUrl, {
      campaign: "launcher_party_voice",
      skipUtm: isDiscordUrl(httpsUrl),
    });
    return { ok: true, openedApp: false };
  } catch (err) {
    console.warn("open-discord-invite blocked:", err?.message || err);
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle("open-external", async (_event, url, opts) => {
  try {
    const options =
      opts && typeof opts === "object"
        ? {
            campaign: opts.campaign ? String(opts.campaign) : undefined,
            content: opts.content ? String(opts.content) : undefined,
            skipUtm: Boolean(opts.skipUtm),
            browser: opts.browser === true,
          }
        : undefined;
    return await safeOpenExternal(url, options);
  } catch (err) {
    console.warn("open-external blocked:", err?.message || err);
    return false;
  }
});

/** Dedicated in-app window for Couch game view (HTTPS). */
let couchGameViewWin = null;
/**
 * Set only by the "remote-play-request" handler, right before it opens this
 * device's OWN stream window — never by a local player joining a couch
 * party's stream (open-couch-game-view), so closing a party's game-view
 * window keeps its current behavior exactly. Read by the "closed" handler
 * below to tell the HOST to end the game when the player closes this
 * window — the client has no other way to reach the host's game process.
 */
let activeRemotePlayClientRequestId = null;

async function endRemotePlayClientRequest(requestId) {
  const settings = loadSettings();
  if (!settings.launcherToken) return;
  try {
    await apiFetch(`${getApiBase()}/api/remote-play/requests/${encodeURIComponent(requestId)}`, {
      method: "PATCH",
      headers: launcherApiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ status: "ended", terminationReason: "player_exit" }),
    });
  } catch (err) {
    console.warn("[remote-play] could not mark request ended (client close):", err?.message || err);
  }
}

/**
 * Shared by the "open-couch-game-view" IPC handler (a local player joining
 * their own couch party's stream) and PlayBound Remote Play's client-side
 * orchestration (this device auto-opening its own remote-play stream) —
 * same window, same trust level, same reason mixed content/autoplay are
 * relaxed only here.
 */
async function openCouchGameViewWindow(rawUrl) {
  try {
    let url = assertOpenExternalUrl(String(rawUrl || ""));
    if (!/^https:\/\//i.test(url)) {
      return { ok: false, error: "Game view must be https." };
    }
    // Mark launcher origin so the page can use LAN ws:// fallback (mixed content
    // is otherwise blocked on https://playbound.club).
    try {
      const u = new URL(url);
      u.searchParams.set("pbLauncher", "1");
      url = u.toString();
    } catch {
      /* keep url */
    }
    const { width, height } = screen.getPrimaryDisplay().workAreaSize;
    const w = Math.max(1024, Math.floor(width * 0.92));
    const h = Math.max(640, Math.floor(height * 0.92));
    if (couchGameViewWin && !couchGameViewWin.isDestroyed()) {
      await couchGameViewWin.loadURL(url);
      if (couchGameViewWin.isMinimized()) couchGameViewWin.restore();
      couchGameViewWin.focus();
      return { ok: true };
    }
    couchGameViewWin = new BrowserWindow({
      width: w,
      height: h,
      x: Math.max(0, Math.floor((width - w) / 2)),
      y: Math.max(0, Math.floor((height - h) / 2)),
      show: true,
      backgroundColor: "#0c0a12",
      title: "PlayBound — Game view",
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        // Sandbox + site isolation has blocked LAN ws:// / host ICE for some guests.
        sandbox: false,
        backgroundThrottling: false,
        // Same-LAN Couch: allow ws:// to the host and private ICE without Chrome PNA.
        // Only this window — not the main launcher UI.
        webSecurity: false,
        allowRunningInsecureContent: true,
        // The stream's audio track must play unmuted without the player
        // having to click into the page first — this is PlayBound's own
        // trusted content in a dedicated window, not arbitrary web content,
        // so relaxing Chromium's autoplay gesture requirement here is safe.
        autoplayPolicy: "no-user-gesture-required",
      },
    });
    couchGameViewWin.on("closed", () => {
      couchGameViewWin = null;
      if (activeRemotePlayClientRequestId) {
        const reqId = activeRemotePlayClientRequestId;
        activeRemotePlayClientRequestId = null;
        void endRemotePlayClientRequest(reqId);
      }
    });
    couchGameViewWin.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    // This window runs with webSecurity off (LAN ws:// and private ICE), so it
    // must never leave PlayBound's own origin — a navigation to any other site
    // would inherit those relaxed rules.
    const gameViewOrigin = new URL(url).origin;
    couchGameViewWin.webContents.on("will-navigate", (event, target) => {
      try {
        if (new URL(target).origin === gameViewOrigin) return;
      } catch {
        /* unparseable — block */
      }
      event.preventDefault();
    });
    couchGameViewWin.webContents.on("will-redirect", (event, target) => {
      try {
        if (new URL(target).origin === gameViewOrigin) return;
      } catch {
        /* unparseable — block */
      }
      event.preventDefault();
    });
    // The window has no menu, so Chromium's DevTools shortcuts never fire —
    // which left the viewer side of a stuck stream with no console to read.
    couchGameViewWin.webContents.on("before-input-event", (event, input) => {
      if (input.type !== "keyDown") return;
      const key = String(input.key || "").toLowerCase();
      if (key === "f12" || (input.control && input.shift && key === "i")) {
        event.preventDefault();
        couchGameViewWin?.webContents.toggleDevTools();
      }
    });
    couchGameViewWin.webContents.on("render-process-gone", (_e, details) => {
      console.warn("couchGameViewWin render-process-gone:", details?.reason, details?.exitCode);
      reportCouchOps("failed", { phase: "stream_window", code: "RENDERER_CRASHED", message: String(details?.reason || "Renderer exited"), role: "client" }, activeRemotePlayClientRequestId ? "remote_play" : "couch");
      void telemetry.track("couch_stream_crashed", {
        reason: details?.reason,
        exitCode: details?.exitCode,
      });
    });
    couchGameViewWin.webContents.on("unresponsive", () => {
      console.warn("couchGameViewWin became unresponsive");
      reportCouchOps("failed", { phase: "stream_window", code: "RENDERER_UNRESPONSIVE", message: "Stream window stopped responding", role: "client" }, activeRemotePlayClientRequestId ? "remote_play" : "couch");
      void telemetry.track("couch_stream_unresponsive", {});
    });
    await couchGameViewWin.loadURL(url);
    return { ok: true };
  } catch (err) {
    console.warn("open-couch-game-view failed:", err?.message || err);
    return { ok: false, error: err?.message || String(err) };
  }
}
ipcMain.handle("open-couch-game-view", async (_event, rawUrl) => {
  // A local player joining their own party's stream — not Remote Play. If
  // this reuses a window last opened FOR a remote-play session (rare: both
  // features used back to back), the stale id must not leak into whatever
  // closes this window next.
  activeRemotePlayClientRequestId = null;
  return openCouchGameViewWindow(rawUrl);
});

/* ── PlayBound Remote Play (stream a game to another PC on this account) ──
 *
 * Built entirely on top of the Connect/couch WebRTC pipeline above — a
 * Remote Play session IS a CouchSession (via couchHost.createSession,
 * marked opts.remotePlay: true so sendGameExited's cleanup above only ever
 * touches sessions this feature created), and the client PC's stream window
 * IS openCouchGameViewWindow, the exact function a local player already
 * uses to join their own couch party's stream over the internet. The only
 * genuinely new piece is the handoff: how a client device asks a host
 * device (same PlayBound account only) to launch a game and hand back a
 * join URL. See platform's /api/remote-play/requests.
 */

let remotePlayPollTimer = null;
let remotePlayRegisterTimer = null;
const remotePlayInFlight = new Set();
const remotePlayHealth = createRemotePlayHealth({ report: (phase, message) => {
  reportCouchOps("failed", { phase, code: phase === "registration" ? "DEVICE_REGISTRATION_FAILED" : "HOST_POLL_FAILED", message }, "remote_play");
} });
let remotePlayRegisterInFlight = false;

async function handleRemotePlayUnauthorized(token) {
  return confirmRemotePlaySession({ token, currentToken: () => loadSettings().launcherToken, validate: validateLauncherToken, expired: () => {
    stopRemotePlayLoop();
    clearLocalToken("PlayBound session expired — sign in again from Settings to use Remote Play.");
  } });
}

async function registerRemotePlayDevice() {
  const settings = loadSettings();
  if (!settings.launcherToken || remotePlayRegisterInFlight || !remotePlayHealth.ready("registration")) return;
  remotePlayRegisterInFlight = true;
  const reportedName = getRemoteDeviceName();
  try {
    const res = await apiFetch(`${getApiBase()}/api/devices`, {
      method: "POST",
      headers: launcherApiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({
        deviceId: getRemoteDeviceId(),
        name: reportedName,
        platform: process.platform === "darwin" ? "macos" : process.platform === "linux" ? "linux" : "windows",
        capabilities: { remotePlayHost: settings.remotePlayHost !== false, remotePlayClient: true },
      }),
    });
    if (res.status === 401) {
      const session = await handleRemotePlayUnauthorized(settings.launcherToken);
      if (session !== "valid") {
        if (session === "unknown") remotePlayHealth.failed("registration", "Could not verify the linked session while reconnecting");
        return;
      }
    }
    if (!res.ok) remotePlayHealth.failed("registration", `HTTP ${res.status}`);
    else {
      remotePlayHealth.recovered("registration");
      // Renamed from another computer or the website: use that name here too,
      // unless this PC was renamed or signed out while the request was in flight.
      const name = adoptedDeviceName((await res.json().catch(() => null))?.name, reportedName, getRemoteDeviceName());
      const latest = loadSettings();
      if (name && latest.launcherToken === settings.launcherToken) saveSettings({ ...latest, remoteDeviceName: name });
    }
  } catch (err) {
    console.warn("[remote-play] device registration failed:", err?.message || err);
    remotePlayHealth.failed("registration", err?.message || "Device registration connection failed");
  } finally { remotePlayRegisterInFlight = false; }
}

/** Ends this device's own active Remote-Play-marked couch session, if any. Never touches a party or solo-phone session — see sendGameExited's gate. */
async function endRemotePlaySession(terminationReason) {
  const requestId = activeRemotePlayHostRequestId;
  activeRemotePlayHostRequestId = null;
  activeRemotePlayHostGameSlug = null;
  try {
    await couchHost.stopSession();
  } catch (err) {
    console.warn("[remote-play] stopSession failed:", err?.message || err);
  }
  if (!requestId) return;
  const settings = loadSettings();
  if (!settings.launcherToken) return;
  try {
    await apiFetch(`${getApiBase()}/api/remote-play/requests/${encodeURIComponent(requestId)}`, {
      method: "PATCH",
      headers: launcherApiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ status: "ended", terminationReason }),
    });
  } catch (err) {
    console.warn("[remote-play] could not mark request ended:", err?.message || err);
  }
}

let activeRemotePlayHostRequestId = null;
let activeRemotePlayHostGameSlug = null;

async function handleRemotePlayHostRequest(reqRow) {
  if (remotePlayInFlight.has(reqRow.id)) return;
  remotePlayInFlight.add(reqRow.id);
  const settings = loadSettings();
  const patch = async (body) => {
    try {
      const res = await apiFetch(`${getApiBase()}/api/remote-play/requests/${encodeURIComponent(reqRow.id)}`, {
        method: "PATCH",
        headers: launcherApiHeaders({ "content-type": "application/json" }),
        body: JSON.stringify(body),
      });
      if (!res.ok) reportCouchOps("failed", { phase: "handoff", code: "STATUS_UPDATE_FAILED", message: `HTTP ${res.status}`, gameSlug: reqRow.gameSlug }, "remote_play");
    } catch (err) {
      console.warn("[remote-play] PATCH failed:", err?.message || err);
      reportCouchOps("failed", { phase: "handoff", code: "STATUS_UPDATE_FAILED", message: err?.message, gameSlug: reqRow.gameSlug }, "remote_play");
    }
  };
  try {
    // A settings change can race an in-flight poll or registration.
    if (settings.remotePlayHost === false) {
      await patch({ status: "declined" });
      return;
    }
    // One remote-play stream at a time from this PC — decline rather than
    // interrupt whatever this device is already doing (its own couch party
    // included; never end someone else's session to make room).
    if (couchHost.getState().active || playingGameSlug()) {
      reportCouchOps("failed", { phase: "host", code: "HOST_BUSY", message: "Host is already playing or streaming", gameSlug: reqRow.gameSlug }, "remote_play");
      await patch({ status: "declined" });
      return;
    }
    /*
     * Session BEFORE launch, not after — deliberately the opposite order
     * from how this read before. playGameInner only prewarms the ViGEm
     * controller slot pre-launch when couchHost.getState().active is
     * already true (main.js's applyControllerConfig gate, "make sure the
     * first remote ViGEm slot exists before the game process enumerates
     * devices"). A real couch party already satisfies this — the player
     * starts Couch Mode before picking a game. Remote Play used to launch
     * the game first, so that gate was never satisfied and OpenBOR-based
     * games (which enumerate controllers once at their own startup and
     * never rescan) never saw the virtual pad at all — connected, but no
     * button ever did anything. Creating the session first makes Remote
     * Play match the couch-party ordering that already works.
     */
    const couchPlayers = localCoopPlayerCapacity(catalogEntry(reqRow.gameSlug));
    const state = await couchHost.createSession({
      hostLabel: "Remote Play",
      autoApprove: true,
      remotePlay: true,
      maxPlayers: couchPlayers || 4,
    });
    // Games such as OpenBOR enumerate pads only at startup. Present the local
    // co-op slots before the process starts; neutral pads join only on input.
    if (couchPlayers) {
      for (let slot = 1; slot < couchPlayers; slot++) {
        try {
          const warmed = await couchHost.warmControllerSlot(slot);
          if (!warmed?.ok) console.warn(`[remote-play] could not prewarm P${slot + 1}:`, warmed?.reason);
        } catch (err) {
          console.warn(`[remote-play] could not prewarm P${slot + 1}:`, err?.message || err);
        }
      }
    }
    const joinUrl = state?.session?.joinUrl;
    if (!joinUrl) {
      reportCouchOps("failed", { phase: "session", code: "JOIN_URL_MISSING", message: "Couch session has no join URL", gameSlug: reqRow.gameSlug }, "remote_play");
      await patch({ status: "declined" });
      return;
    }
    try {
      // controlsPreview: true — Remote Play has no competing "just use the
      // host's own keyboard" concern the way a local launch does (the local
      // Input Setup modal only sets this when the player explicitly picks
      // PlayBound Controls Preview); the client already made its own input
      // choice on its end, so let a testing-status profile activate rather
      // than silently doing nothing for keyboard_mouse-only games.
      await playGameInner(reqRow.gameSlug, null, reqRow.editionSlug || null, { controlsPreview: true });
    } catch (err) {
      console.warn("[remote-play] launch failed:", err?.message || err);
      reportCouchOps("failed", { phase: "game_launch", code: "HOST_GAME_LAUNCH_FAILED", message: err?.message, gameSlug: reqRow.gameSlug, editionSlug: reqRow.editionSlug }, "remote_play");
      // Don't leave an orphaned session behind a request that never got to play.
      try {
        await couchHost.stopSession();
      } catch (stopErr) {
        console.warn("[remote-play] session cleanup after failed launch failed:", stopErr?.message || stopErr);
      }
      await patch({ status: "declined" });
      return;
    }
    activeRemotePlayHostRequestId = reqRow.id;
    activeRemotePlayHostGameSlug = reqRow.gameSlug;
    reportCouchOps("started", { phase: "host_ready", code: "HOST_READY", gameSlug: reqRow.gameSlug, editionSlug: reqRow.editionSlug }, "remote_play");
    await patch({ status: "ready", joinUrl });
    if (settings.launcherToken) {
      void telemetry.track("remote_play_host_started", { gameSlug: reqRow.gameSlug });
    }
  } catch (err) {
    reportCouchOps("failed", { phase: "host_session", code: "HOST_SESSION_FAILED", message: err?.message, gameSlug: reqRow.gameSlug, editionSlug: reqRow.editionSlug }, "remote_play");
    await patch({ status: "declined" });
  } finally {
    remotePlayInFlight.delete(reqRow.id);
  }
}

let remotePlayPollInFlight = false;
async function pollRemotePlayRequests() {
  // The timer runs every four seconds, but a slow API call can take eight.
  // Never stack requests from this PC against an already struggling API.
  if (remotePlayPollInFlight) return;
  remotePlayPollInFlight = true;
  try {
    await pollRemotePlayRequestsOnce();
  } finally {
    remotePlayPollInFlight = false;
  }
}

async function pollRemotePlayRequestsOnce() {
  const settings = loadSettings();
  if (!settings.launcherToken || settings.remotePlayHost === false || !remotePlayHealth.ready("host_poll")) return;
  try {
    const res = await apiFetch(
      `${getApiBase()}/api/remote-play/requests?forDevice=${encodeURIComponent(getRemoteDeviceId())}`,
      { headers: launcherApiHeaders() }
    );
    if (!res.ok) {
      if (res.status === 401) {
        const session = await handleRemotePlayUnauthorized(settings.launcherToken);
        if (session === "valid") remotePlayHealth.failed("host_poll", "HTTP 401 with a valid linked session");
        else if (session === "unknown") remotePlayHealth.failed("host_poll", "Could not verify the linked session while reconnecting");
        return;
      }
      remotePlayHealth.failed("host_poll", `HTTP ${res.status}`);
      return;
    }
    const data = await res.json();
    if (!Array.isArray(data?.requests)) throw new Error("Invalid Remote Play request response");
    remotePlayHealth.recovered("host_poll");
    for (const reqRow of data?.requests || []) {
      void handleRemotePlayHostRequest(reqRow);
    }
  } catch (err) {
    console.warn("[remote-play] poll failed:", err?.message || err);
    remotePlayHealth.failed("host_poll", err?.message || "Host polling connection failed");
  }

  /*
   * Separate from the loop above — that one only ever sees brand-new
   * "requested" rows. This checks whether the CLIENT ended the ONE session
   * we're actively hosting (they closed the stream window) — see
   * openCouchGameViewWindow's "closed" handler, which PATCHes the request
   * to "ended" client-side. The client closing their view has no way to
   * reach this PC's game process directly; this is what actually closes
   * the game here in response.
   */
  if (activeRemotePlayHostRequestId) {
    try {
      const res = await apiFetch(
        `${getApiBase()}/api/remote-play/requests/${encodeURIComponent(activeRemotePlayHostRequestId)}`,
        { headers: launcherApiHeaders() }
      );
      if (res.ok) {
        const row = await res.json().catch(() => null);
        if (row?.status === "ended") {
          const slug = activeRemotePlayHostGameSlug;
          activeRemotePlayHostRequestId = null;
          activeRemotePlayHostGameSlug = null;
          if (slug) {
            console.log(`[remote-play] client closed the stream — closing ${slug} on this PC`);
            killGameImageNames(activeLaunches.get(slug)?.imageNames || []);
          }
        }
      }
    } catch (err) {
      console.warn("[remote-play] active-session status check failed:", err?.message || err);
    }
  }
}

function startRemotePlayLoop() {
  if (!remotePlayPollTimer) {
    remotePlayPollTimer = setInterval(() => void pollRemotePlayRequests(), 4000);
  }
  if (!remotePlayRegisterTimer) {
    remotePlayRegisterTimer = setInterval(() => void registerRemotePlayDevice(), 60_000);
  }
  void registerRemotePlayDevice();
}

function stopRemotePlayLoop() {
  if (remotePlayPollTimer) {
    clearInterval(remotePlayPollTimer);
    remotePlayPollTimer = null;
  }
  if (remotePlayRegisterTimer) {
    clearInterval(remotePlayRegisterTimer);
    remotePlayRegisterTimer = null;
  }
}

/** Client side: ask hostDeviceId (same account) to stream gameSlug, then open the stream window once ready. */
ipcMain.handle("remote-play-request", async (event, { hostDeviceId, gameSlug, editionSlug }) => {
  requireTrustedIpc(event);
  const settings = loadSettings();
  if (!settings.launcherToken) {
    return { ok: false, error: "Sign in to use Remote Play." };
  }
  try {
    const createRes = await apiFetch(`${getApiBase()}/api/remote-play/requests`, {
      method: "POST",
      headers: launcherApiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({
        hostDeviceId,
        clientDeviceId: getRemoteDeviceId(),
        gameSlug,
        editionSlug: editionSlug || null,
      }),
    });
    const created = await createRes.json().catch(() => null);
    if (!createRes.ok || !created?.id) {
      reportCouchOps("failed", { phase: "request", code: "REQUEST_FAILED", message: created?.error || `HTTP ${createRes.status}`, gameSlug, editionSlug, role: "client" }, "remote_play");
      return { ok: false, error: created?.error || "Could not reach that PC." };
    }
    const deadline = Date.now() + 45_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1500));
      const pollRes = await apiFetch(
        `${getApiBase()}/api/remote-play/requests/${encodeURIComponent(created.id)}`,
        { headers: launcherApiHeaders() }
      );
      const row = await pollRes.json().catch(() => null);
      if (!pollRes.ok || !row) continue;
      if (row.status === "declined") {
        reportCouchOps("failed", { phase: "host", code: "HOST_DECLINED", message: "Host declined or could not start game", gameSlug, editionSlug, role: "client" }, "remote_play");
        return { ok: false, error: "That PC could not start the game (not installed, or already busy)." };
      }
      if (row.status === "ready" && row.joinUrl) {
        // Read by openCouchGameViewWindow's "closed" handler below — the
        // one link from "the player closed this window" back to "tell the
        // host to close the game," since the client has no other way to
        // reach the host's game process directly.
        activeRemotePlayClientRequestId = created.id;
        const sep = row.joinUrl.includes("?") ? "&" : "?";
        const couchPlayers = localCoopPlayerCapacity(catalogEntry(gameSlug));
        const opened = await openCouchGameViewWindow(`${row.joinUrl}${sep}view=game&remotePlay=1&gameSlug=${encodeURIComponent(gameSlug)}&editionSlug=${encodeURIComponent(editionSlug || "official")}${couchPlayers ? `&couchPlayers=${couchPlayers}` : ""}`);
        if (!opened?.ok) {
          reportCouchOps("failed", { phase: "stream_window", code: "WINDOW_OPEN_FAILED", message: opened?.error, gameSlug, editionSlug, role: "client" }, "remote_play");
          activeRemotePlayClientRequestId = null;
          return { ok: false, error: opened?.error || "Could not open the stream window." };
        }
        return { ok: true };
      }
    }
    reportCouchOps("failed", { phase: "request", code: "HOST_TIMEOUT", message: "Host did not answer within 45 seconds", gameSlug, editionSlug, role: "client" }, "remote_play");
    return { ok: false, error: "No response from that PC. Make sure PlayBound is running there." };
  } catch (err) {
    reportCouchOps("failed", { phase: "request", code: "REQUEST_EXCEPTION", message: err?.message, gameSlug, editionSlug, role: "client" }, "remote_play");
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle("linked-accessories", async (_event, change) => {
  if (!loadSettings().launcherToken) return null;
  const response = await apiFetch(`${getApiBase()}/api/devices/accessories`,{
    method:change?"POST":"GET",headers:launcherApiHeaders({"content-type":"application/json"}),
    body:change ? JSON.stringify(change) : undefined,signal:AbortSignal.timeout(9000)
  });
  if (!response.ok) return null;
  return (await response.json()).devices;
});

ipcMain.handle("remote-play-rename-device", async (_event, deviceId, rawName) => {
  if (!loadSettings().launcherToken) return { ok: false, error: "Not signed in" };
  const name = cleanDeviceName(rawName);
  if (!name) return { ok: false, error: "Enter a computer name up to 120 characters." };
  try {
    const res = await apiFetch(`${getApiBase()}/api/devices`, {
      method: "PATCH",
      headers: launcherApiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ deviceId: String(deviceId || ""), name }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, error: data?.error || "Could not save the name" };
    return { ok: true, name: data?.name || name };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle("remote-play-list-devices", async () => {
  const settings = loadSettings();
  if (!settings.launcherToken) return { ok: false, error: "Not signed in", devices: [] };
  try {
    const res = await apiFetch(`${getApiBase()}/api/devices`, { headers: launcherApiHeaders() });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, error: data?.error || "Could not load devices", devices: [] };
    const selfId = getRemoteDeviceId();
    const devices = data?.devices || [];
    return {
      ok: true,
      streamingAllowed: devices.find((d) => d.deviceId === selfId)?.streamingAllowed,
      devices: devices.filter((d) => d.deviceId !== selfId),
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err), devices: [] };
  }
});

ipcMain.handle("open-deep-link", (_event, url) => {
  const raw = String(url || "");
  if (!raw.toLowerCase().startsWith(PROTOCOL + "://")) {
    console.warn("open-deep-link rejected non-playbound URL");
    return false;
  }
  const parsed = parseDeepLink(raw);
  if (!parsed) return false;
  handleDeepLink(parsed);
  return true;
});
ipcMain.handle("close-window", () => {
  if (friendsPopoutOpen() && win && !win.isDestroyed()) {
    win.hide();
    win.setSkipTaskbar(true);
    ensureTray();
    return true;
  }
  win?.close();
  return true;
});
const FRIEND_VIEW_WIDTH = 500;
let lastFullBounds = null;
function setFriendSize(compact) {
  if (!compact) { hideOverlay(); showMainWindow(); return; }
  if (win && !win.isDestroyed()) {
    const bounds = win.getBounds();
    if (bounds.width <= FRIEND_VIEW_WIDTH) {
      const area = screen.getDisplayMatching(bounds).workArea;
      win.setBounds(lastFullBounds || { ...bounds, width: Math.min(1100, area.width), height: Math.min(800, area.height) });
    }
    win.hide();
  }
  return showOverlay("friends");
}
/*
 * Dragging the launcher narrow switches to Friend View, but only once the drag
 * has ended. Windows owns the window until the mouse is released and overrides
 * any size or minimize asked for during the drag, which left the big launcher
 * on screen with Friend View on top of it.
 */
function watchForFriendViewDrag(target) {
  let dragging = false;
  const isNarrow = () => target.isVisible() && !target.isMinimized() && target.getBounds().width <= FRIEND_VIEW_WIDTH;
  let settleTimer;
  function checkWidth() {
    if (!target.isDestroyed() && isNarrow()) setFriendSize(true);
  }
  target.on("will-resize", () => {
    if (!dragging && target.getBounds().width > FRIEND_VIEW_WIDTH) lastFullBounds = target.getNormalBounds();
    dragging = true;
  });
  target.on("resized", () => {
    dragging = false;
    clearTimeout(settleTimer);
    setImmediate(checkWidth);
  });
  target.on("resize", () => {
    clearTimeout(settleTimer);
    // Read the settled native bounds. macOS can also omit the final
    // resized event for a programmatic resize or snap.
    if (!dragging || process.platform === "darwin") {
      settleTimer = setTimeout(() => {
        dragging = false;
        checkWidth();
      }, 450);
    }
  });
  target.once("closed", () => clearTimeout(settleTimer));
}
ipcMain.handle("friend-size", (_event, compact) => setFriendSize(compact === true));
ipcMain.handle("open-friends-popout", () => openFriendsPopout());
ipcMain.handle("close-friends-popout", () => closeFriendsPopout());
ipcMain.handle("show-main-window", (_event, opts) => {
  showMainWindow(opts || {});
  return true;
});
ipcMain.handle("clipboard-write", (_event, text) => {
  const { clipboard } = require("electron");
  clipboard.writeText(String(text || ""));
  return true;
});
ipcMain.handle("get-multi-pass", async () => {
  if (!loadSettings().launcherToken) return null;
  return launcherJson("/api/me/entitlements",{timeoutMs:8000});
});
ipcMain.handle("get-account", async () => {
  const settings = loadSettings();
  if (!settings.launcherToken) {
    setLinkedCanUseAdminChannel(false);
    return { connected: false, apiBase: getApiBase(), canUseAdminChannel: false };
  }
  const check = await validateLauncherToken(settings.launcherToken);
  if (!check.valid) {
    clearLocalToken("Saved session is no longer valid — sign in again from Settings.");
    return { connected: false, apiBase: getApiBase(), canUseAdminChannel: false };
  }
  setLinkedCanUseAdminChannel(Boolean(check.canUseAdminChannel));
  startLauncherPresenceLoop();
  startRemotePlayLoop();
  return {
    connected: true,
    apiBase: getApiBase(),
    userId: check.userId || null,
    email: check.email || null,
    // A timed-out check has no name. Keep the known one on screen.
    username: check.username || loadSettings().cachedUsername || null,
    image: check.image || null,
    canUseAdminChannel: linkedCanUseAdminChannel,
  };
});
ipcMain.handle("set-launcher-token", (_event, token) => connectWithToken(token));
ipcMain.handle("clear-launcher-token", async () => {
  partyVoice.close();
  const settings = loadSettings();
  const token = settings.launcherToken;
  if (token) {
    try {
      await apiFetch(`${getApiBase()}/api/library/token`, {
        method: "DELETE",
        headers: {
          authorization: `Bearer ${token}`,
          "user-agent": "playbound-launcher",
        },
      });
    } catch {
      /* offline / ignore */
    }
  }
  telemetry.clearActivity();
  experience.stopHud(true);
  experience.resetCenter();
  delete settings.launcherToken;
  delete settings.cachedUsername;
  saveSettings(settings);
  stopLauncherPresenceLoop();
  stopRemotePlayLoop();
  setLinkedCanUseAdminChannel(false);
  notifyAccount({ connected: false, canUseAdminChannel: false });
  return { connected: false, canUseAdminChannel: false };
});
/*
 * The renderer names what it wants and signInWindow.js picks the address, so a
 * compromised renderer cannot aim that window at an arbitrary origin.
 */
ipcMain.handle("sign-in", (_event, intent) => {
  void signInWindow.open(intent === "sign-up" ? "sign-up" : "sign-in");
  return true;
});
ipcMain.handle("sync-library-now", async (_event, opts) =>
  syncLibraryNow({ quiet: Boolean(opts?.quiet), force: Boolean(opts?.force) })
);
ipcMain.handle("report-bug", async (_event, payload = {}) => {
  const title = String(payload.title || "").trim();
  const description = String(payload.description || "").trim();
  const contactEmail = String(payload.contactEmail || "").trim();
  if (title.length < 3) return { ok: false, error: "Title is too short." };
  if (description.length < 10) return { ok: false, error: "Please add a little more detail." };

  const settings = loadSettings();
  const headers = {
    "content-type": "application/json",
    accept: "application/json",
    "user-agent": "playbound-launcher",
  };
  if (settings.launcherToken) {
    headers.authorization = `Bearer ${settings.launcherToken}`;
  }

  try {
    const res = await fetch(`${getApiBase()}/api/bug-reports`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        title: title.slice(0, 160),
        description: description.slice(0, 8000),
        kind: payload.kind === "suggestion" ? "suggestion" : "bug",
        source: "launcher",
        contactEmail: contactEmail.slice(0, 200),
        launcherVersion: app.getVersion(),
        platform: Platform.getOS(),
        osVersion: Platform.getOSVersion(),
        architecture: Platform.getArchitecture(),
        userAgent: `playbound-launcher/${app.getVersion()} (${Platform.getOS()}; ${Platform.getArchitecture()})`,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return { ok: false, error: data?.error || `Server returned ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || "Couldn't reach playbound.club" };
  }
});
ipcMain.handle("get-catalog", async (_event, opts = {}) => {
  const forceRefresh = Boolean(opts && opts.refresh);
  if (forceRefresh) {
    await refreshRemoteCatalog(true);
  } else if (Date.now() - lastCatalogRefreshTime > CATALOG_TTL_MS) {
    void refreshRemoteCatalog(false);
  }
  return mapCatalogList();
});
ipcMain.handle("get-bootstrap-state", () => ({
  localMachinePilot: !app.isPackaged && process.argv.includes('--playbound-local-host') && !process.env.PLAYBOUND_SMOKE_ROOT,
  catalog: mapCatalogList(),
  recent: listRecentlyPlayed(),
  account: buildBootstrapAccount(),
  settings: buildSettingsPayload(),
  context: buildContextPayload(),
  version: app.getVersion(),
}));

ipcMain.handle("ping-servers", async (_event, servers) => {
  if (!Array.isArray(servers) || !servers.length) return {};
  const results = {};
  const queue = servers.slice(0, 30);
  await Promise.all(
    queue.map(async (srv) => {
      const id = srv.id || `${srv.host}:${srv.port}`;
      const ping = await probeServerLatency(srv.host, srv.port);
      if (ping != null) results[id] = ping;
    })
  );
  return results;
});

ipcMain.handle("get-servers", async (_event, slug, partyEdition) => {
  try {
    const isCommunity = !slug || slug === "community";
    const url = isCommunity
      ? `${getApiBase()}/api/community-servers`
      : `${getApiBase()}/api/games/${encodeURIComponent(slug)}/servers` +
        (typeof partyEdition === "string" && partyEdition ? "?partyEdition=" + encodeURIComponent(partyEdition) : "");
    const res = await apiFetch(url, {
      headers: launcherApiHeaders({ accept: "application/json" }),
    });
    if (!res.ok) return { supported: false, servers: [] };
    return await res.json();
  } catch {
    return { supported: false, servers: [] };
  }
});
ipcMain.handle("get-community-servers", async () => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/community-servers`, {
      headers: launcherApiHeaders({ accept: "application/json" }),
    });
    if (!res.ok) return { supported: false, servers: [] };
    return await res.json();
  } catch {
    return { supported: false, servers: [] };
  }
});
/*
 * Stale-while-revalidate for the site's read-only list endpoints.
 *
 * Mods, gear, the server index, deals and the multiplayer snapshot are big or
 * slow to build, and every one used to be fetched with an 8 second deadline on
 * every visit. A slow build meant an empty page (the handlers swallow the
 * timeout and return an empty list), and a good one still made the player wait
 * for the network on every page open. Each answer is now kept on disk: a stored
 * answer comes back at once and a fresh one is fetched behind it with a patient
 * timeout, so pages paint immediately on every visit after the first and a slow
 * server only delays the refresh, never the page.
 */
const swrMemory = new Map();
const swrInflight = new Map();
function swrFile(key) {
  return path.join(app.getPath("userData"), `swr-${key}.json`);
}
async function swrRefresh(key, apiPath, { timeoutMs = 45000, valid } = {}) {
  if (swrInflight.has(key)) return swrInflight.get(key);
  const job = (async () => {
    try {
      const data = await launcherJson(apiPath, { timeoutMs });
      if (data && !data.error && (!valid || valid(data))) {
        const entry = { at: Date.now(), data };
        swrMemory.set(key, entry);
        fsp.writeFile(swrFile(key), JSON.stringify(entry)).catch(() => {});
        return data;
      }
    } catch {
      /* keep whatever is stored */
    }
    return null;
  })().finally(() => swrInflight.delete(key));
  swrInflight.set(key, job);
  return job;
}
async function swrJson(key, apiPath, { ttlMs = 5 * 60000, timeoutMs, valid, empty } = {}) {
  let entry = swrMemory.get(key);
  if (!entry) {
    try {
      entry = JSON.parse(await fsp.readFile(swrFile(key), "utf8"));
      if (entry?.data) swrMemory.set(key, entry);
    } catch {
      entry = null;
    }
  }
  if (entry?.data) {
    if (Date.now() - entry.at > ttlMs) void swrRefresh(key, apiPath, { timeoutMs, valid });
    return entry.data;
  }
  return (await swrRefresh(key, apiPath, { timeoutMs, valid })) || empty;
}
ipcMain.handle("get-server-index", () =>
  swrJson("server-index", "/api/launcher/servers", { ttlMs: 2 * 60000, empty: { games: [], providers: [] } })
);
// The hosting promo the website's /hosting page draws, for My servers without an active plan.
ipcMain.handle("get-hosting-promo", () =>
  swrJson("hosting-promo", "/api/launcher/hosting-promo", { ttlMs: 30 * 60000, valid: (d) => Array.isArray(d.packages), empty: null })
);
ipcMain.handle("get-mods-catalog", () =>
  swrJson("mods", "/api/launcher/mods", { ttlMs: 10 * 60000, valid: (d) => Array.isArray(d.mods), empty: { mods: [] } })
);
ipcMain.handle("get-gear-catalog", () =>
  swrJson("gear", "/api/launcher/gear", { ttlMs: 10 * 60000, empty: { items: [], categories: [], grouped: {} } })
);
ipcMain.handle("get-gear-detail", async (_event, slug) => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/launcher/gear/${encodeURIComponent(slug)}`, {
      headers: launcherApiHeaders(),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
});
ipcMain.handle("get-events", async (_event, opts) => {
  try {
    const past = Boolean(opts?.past);
    const qs = opts?.scheduled ? "/scheduled?after=" + encodeURIComponent(opts.after || "") : past ? "?past=1" : "";
    const res = await apiFetch(`${getApiBase()}/api/events${qs}`, {
      headers: launcherApiHeaders({ accept: "application/json" }),
    });
    if (!res.ok) return { events: [], error: "Events unavailable" };
    return resolveEventMedia(await res.json());
  } catch {
    return { events: [], error: "Events unavailable" };
  }
});
ipcMain.handle("get-friends-upcoming-events", async () => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/events/friends-upcoming`, {
      headers: launcherApiHeaders({ accept: "application/json" }),
    });
    if (!res.ok) return { events: [] };
    return resolveEventMedia(await res.json());
  } catch {
    return { events: [] };
  }
});
ipcMain.handle("get-notifications", async () => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/notifications`, {
      headers: launcherApiHeaders({ accept: "application/json" }),
      cache: "no-store",
    });
    if (!res.ok) return { items: [], unreadCount: 0, error: `HTTP ${res.status}` };
    return await res.json();
  } catch (err) {
    return { items: [], unreadCount: 0, error: err?.message || "Network error" };
  }
});
ipcMain.handle("mark-notifications-read", async (_event, opts = {}) => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/notifications/read`, {
      method: "POST",
      headers: launcherApiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify(opts?.all ? { all: true } : { id: opts?.id }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return { ok: false, error: data?.error || `HTTP ${res.status}`, unreadCount: null };
    }
    return { ok: true, unreadCount: Number(data?.unreadCount) || 0 };
  } catch (err) {
    return { ok: false, error: err?.message || "Network error", unreadCount: null };
  }
});
ipcMain.handle("list-play-invites", () => launcherJson("/api/play-invites"));
ipcMain.handle("play-invite-action", async (_event, inviteId, action) => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/play-invites/${encodeURIComponent(inviteId)}`, {
      method: "POST",
      headers: launcherApiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ action }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return { ok: false, error: data?.error || `HTTP ${res.status}` };
    }
    return { ok: true, ...data };
  } catch (err) {
    return { ok: false, error: err?.message || "Network error" };
  }
});
ipcMain.handle("request-friend-party", async (_event, recipientId, gameSlug) => {
  try {
    return await launcherJson("/api/play-invites", {
      method: "POST",
      body: { recipientId, gameSlug, partyRequest: true },
    });
  } catch (err) {
    return { error: err?.message || "Could not request a party" };
  }
});
ipcMain.handle("campaign-mission",async (_event,input)=>{
  if(!input)return launcherJson("/api/campaigns");
  if(input.action==="profile-recaps" && ["list","watch","share","hide"].includes(input.change?.action)){
    const {action,clip}=input.change;
    return launcherJson("/api/campaigns/profile-recaps",{method:"POST",body:{action,clip}});
  }
  if(input.action==="highlights" && /^[a-f0-9]{24}$/.test(input.id) && Number.isInteger(input.index)
    && input.index>=0 && input.index<5 && ["status","watch","remove"].includes(input.operation))
    return launcherJson("/api/campaigns/highlights",{method:"POST",body:{id:input.id,index:input.index,action:input.operation}});
  if (input.action === "playtest") {
    if(!/^series-[a-z0-9-]{1,90}$/.test(input.key) ||
      !["status","party","begin","result","again"].includes(input.operation))throw Error("Unknown playtest");
    const {action,key,operation,partyId,revision,winner}=input;
    return launcherJson("/api/campaigns",{method:"POST",body:{action,key,operation,partyId,revision,winner}});
  }
  if (input.action === "preview") {
    const {previewCards} = await import("./renderer/library-owned/campaignSamples.mjs")
      .catch(() => import("../platform/public/library-owned/campaignSamples.mjs"));
    if (!previewCards.some(card => card.key === input.key)) throw Error("Invalid mission");
    return launcherJson("/api/campaigns?preview="+encodeURIComponent(input.key));
  }
  if(!["create","ready","join","progress","invite","next","plan","room","go"].includes(input.action) ||
    (input.action!=="create"&&!/^[0-9a-f]{24}$/.test(input.id)))throw Error("Invalid mission");
  const data=await launcherJson("/api/campaigns",{method:"POST",body:input});
  if(data?.error)throw Error(data.error);
  if(input.action!=="join")return data;
  const installs=ensureGameInstallRecord(loadState()[data?.connect?.gameSlug]);
  const plan=require("./services/campaignJoin").campaignJoin(data?.connect,installs.editions,playableExePath);
  await playGame(plan.gameSlug,plan.join,plan.edition,plan.options);
  return {ok:true};
});
ipcMain.handle("save-campaign-story", async (_event, id, edit) => {
  if (!/^[a-f0-9]{24}$/.test(id) || !["briefing","recap"].includes(edit?.field)
    || typeof edit.text!=="string" || edit.text.length>2000 || !Number.isSafeInteger(edit.index)
    || !Number.isSafeInteger(edit.revision)) throw Error("Invalid campaign edit");
  const {field,text,index,revision}=edit;
  return launcherJson("/api/events/"+id+"/story", {method:"PATCH", body:{field,text,index,revision}});
});
ipcMain.handle("get-event-detail", async (_event, eventId) => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/events/${encodeURIComponent(eventId)}`, {
      headers: launcherApiHeaders({ accept: "application/json" }),
    });
    if (!res.ok) return null;
    return resolveEventMedia(await res.json());
  } catch {
    return null;
  }
});
/* Play availability: the same /api/friends/availability the website's Friends page uses. */
ipcMain.handle("find-group-games", async (event,friends) => {
  requireTrustedIpc(event);
  return launcherJson("/api/friends/group-games",{method:"POST",body:{friends}});
});
ipcMain.handle("get-play-availability", async () => {
  try {
    return await launcherJson("/api/friends/availability");
  } catch (err) {
    return { error: err?.message || "Could not load availability" };
  }
});
ipcMain.handle("save-play-availability", async (_event, availability) => {
  try {
    return await launcherJson("/api/friends/availability", { method: "PUT", body: availability });
  } catch (err) {
    return { error: err?.message || "Could not save availability" };
  }
});
ipcMain.handle("patch-play-availability", async (_event, patch) => {
  try {
    return await launcherJson("/api/friends/availability", { method: "PATCH", body: patch });
  } catch (err) {
    return { error: err?.message || "Could not save" };
  }
});
ipcMain.handle("send-friend-message", async (_event, payload) => {
  try {
    return await launcherJson("/api/friends/message", { method: "POST", body: payload });
  } catch (err) {
    return { error: err?.message || "Could not send the message" };
  }
});
ipcMain.handle("create-event", async (_event, payload) => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/events`, {
      method: "POST",
      headers: launcherApiHeaders({
        "content-type": "application/json",
      }),
      body: JSON.stringify(payload || {}),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return { ok: false, error: data?.error || `Failed to create event (HTTP ${res.status})` };
    }
    return { ok: true, event: data?.event };
  } catch (err) {
    return { ok: false, error: err?.message || "Network error while creating event" };
  }
});
ipcMain.handle("upload-event-cover", async (_event, fileBuffer, fileName, mimeType) => {
  try {
    const boundary = "----WebKitFormBoundary" + Math.random().toString(36).substring(2);
    const buf = Buffer.from(fileBuffer);
    const head = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName || "cover.png"}"\r\nContent-Type: ${mimeType || "image/png"}\r\n\r\n`
    );
    const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
    const body = Buffer.concat([head, buf, tail]);

    const res = await apiFetch(`${getApiBase()}/api/events/upload`, {
      method: "POST",
      headers: launcherApiHeaders({
        "content-type": `multipart/form-data; boundary=${boundary}`,
      }),
      body,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return { ok: false, error: data?.error || `Upload failed (${res.status})` };
    }
    return { ok: true, url: data.url };
  } catch (err) {
    return { ok: false, error: err?.message || "Upload failed" };
  }
});
ipcMain.handle("rsvp-event", async (_event, eventId, status) => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/events/${encodeURIComponent(eventId)}/rsvp`, {
      method: "POST",
      headers: launcherApiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ status }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return { ok: false, error: data?.error || `Failed to RSVP (HTTP ${res.status})` };
    }
    return { ok: true, ...data };
  } catch (err) {
    return { ok: false, error: err?.message || "Network error while setting RSVP" };
  }
});
ipcMain.handle("cancel-event", async (_event, eventId) => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/events/${encodeURIComponent(eventId)}`, {
      method: "PATCH",
      headers: launcherApiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ cancel: true }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return { ok: false, error: data?.error || `Failed to cancel event (HTTP ${res.status})` };
    }
    return { ok: true, ...data };
  } catch (err) {
    return { ok: false, error: err?.message || "Network error while cancelling event" };
  }
});
ipcMain.handle("delete-event", async (_event, eventId) => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/events/${encodeURIComponent(eventId)}`, {
      method: "DELETE",
      headers: launcherApiHeaders({ accept: "application/json" }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return { ok: false, error: data?.error || `Failed to delete event (HTTP ${res.status})` };
    }
    return { ok: true, ...data };
  } catch (err) {
    return { ok: false, error: err?.message || "Network error while deleting event" };
  }
});
ipcMain.handle("tournament-action", async (_event, eventId, action, payload) => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/events/${encodeURIComponent(eventId)}/tournament`, {
      method: "POST",
      headers: launcherApiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ action, ...(payload || {}) }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return { ok: false, error: data?.error || `Tournament action failed (HTTP ${res.status})` };
    }
    return { ok: true, ...data };
  } catch (err) {
    return { ok: false, error: err?.message || "Network error while performing tournament action" };
  }
});
require("./services/workspaceApi").registerWorkspaceApi({ ipcMain, apiFetch, getApiBase, launcherApiHeaders });

// The last good homepage feed is kept on disk, so a slow network on launch shows
// yesterday's page at once instead of an empty one.
const homeFeedCacheFile = () => path.join(app.getPath("userData"), "home-feed-cache.json");
const loadHomeFeed = require("./services/homeFeed").createHomeFeedClient({
  apiFetch,
  getApiBase,
  store: {
    read: () => JSON.parse(fs.readFileSync(homeFeedCacheFile(), "utf8")),
    write: (value) => {
      const file = homeFeedCacheFile();
      const temporary = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(temporary, JSON.stringify(value));
      fs.renameSync(temporary, file);
    },
  },
});
ipcMain.handle("get-home-feed", () => loadHomeFeed());

ipcMain.handle("get-free-offers", () =>
  swrJson("free-offers", "/api/free-offers", { ttlMs: 10 * 60000, empty: { offers: [], count: 0 } })
);
/*
 * Both halves of the Game Deals view in one call.
 *
 * Deliberately not built out of get-free-offers plus a second request: the view
 * decides its whole layout from whether each half is empty, and two round trips
 * would make it render the free section and then reflow as discounts arrive.
 *
 * Empty arrays on failure rather than a thrown error, matching get-free-offers
 * above — an unreachable API should leave the view showing its empty state, not
 * an exception. The view distinguishes "nothing on sale" from "could not load"
 * via `ok`.
 */
ipcMain.handle("get-deals", async () => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/launcher/deals`, {
      headers: launcherApiHeaders({ accept: "application/json" }),
    });
    if (!res.ok) return { ok: false, freeOffers: [], discounted: [], count: 0 };
    const data = await res.json();
    return {
      ok: true,
      freeOffers: Array.isArray(data.freeOffers) ? data.freeOffers : [],
      discounted: Array.isArray(data.discounted) ? data.discounted : [],
      count: Number(data.count) || 0,
      at: data.at || null,
    };
  } catch {
    return { ok: false, freeOffers: [], discounted: [], count: 0 };
  }
});
ipcMain.handle("get-all-servers", async () => {
  let providers = [];
  try {
    const idxRes = await apiFetch(`${getApiBase()}/api/launcher/servers`, {
      headers: launcherApiHeaders(),
    });
    if (idxRes.ok) {
      const idx = await idxRes.json();
      providers = Array.isArray(idx.providers) ? idx.providers : [];
      if (!providers.length && Array.isArray(idx.games)) {
        providers = idx.games.filter((g) => g.supported).map((g) => g.slug);
      }
    }
  } catch {
    /* fall through */
  }
  if (!providers.length) {
    providers = [
      "openra",
      "luanti",
      "openttd",
      "veloren",
      "beyond-all-reason",
      "supertuxkart",
      "xonotic",
      "unvanquished",
      "mindustry",
      "hedgewars",
      "battle-for-wesnoth",
      "warzone-2100",
      "zero-k",
      "0ad",
    ];
  }

  const results = [];
  const concurrency = 3;
  let cursor = 0;
  async function worker() {
    while (cursor < providers.length) {
      const i = cursor++;
      const slug = providers[i];
      try {
        const res = await apiFetch(`${getApiBase()}/api/games/${encodeURIComponent(slug)}/servers`, {
          headers: launcherApiHeaders({ accept: "application/json" }),
        });
        if (!res.ok) continue;
        const data = await res.json();
        if (!data.supported) continue;
        const entry = catalogEntry(slug);
        results.push({
          slug,
          title: entry?.title || slug,
          servers: Array.isArray(data.servers) ? data.servers : [],
          error: data.error || null,
        });
      } catch {
        /* skip */
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, providers.length) }, () => worker()));
  results.sort((a, b) => String(a.title).localeCompare(String(b.title)));
  return results;
});
ipcMain.handle("ping-hosts", async (_event, hosts) => {
  const list = Array.isArray(hosts) ? hosts : [];
  const TIMEOUT_MS = 1500;

  function isSafeHost(host) {
    if (!host || host.length > 253) return false;
    if (/[\s"'`;&|<>$(){}[\]\\]/.test(host)) return false;
    return true;
  }

  function tcpConnectMs(host, port, timeoutMs) {
    return new Promise((resolve) => {
      const start = Date.now();
      const socket = new net.Socket();
      let settled = false;
      const finish = (ms) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          socket.destroy();
        } catch {
          /* ignore */
        }
        resolve(ms);
      };
      const timer = setTimeout(() => finish(null), timeoutMs);
      socket.once("connect", () => finish(Date.now() - start));
      socket.once("error", () => finish(null));
      try {
        socket.connect(port, host);
      } catch {
        finish(null);
      }
    });
  }

  async function pingHost(host) {
    const icmp = await icmpPingMs(host);
    if (icmp != null) return icmp;
    for (const port of [443, 80]) {
      const ms = await tcpConnectMs(host, port, TIMEOUT_MS);
      if (ms != null) return ms;
    }
    return null;
  }

  const byHost = new Map();
  for (const item of list) {
    const host = String(item?.host || "").trim();
    const port = Number(item?.port) || 0;
    const id = String(item?.id || (host && port ? `${host}:${port}` : "") || "");
    if (!id || !host || !isSafeHost(host)) continue;
    if (!byHost.has(host)) byHost.set(host, []);
    byHost.get(host).push(id);
  }

  const hostEntries = [...byHost.keys()];
  const hostMs = new Map();
  const concurrency = 8;
  let cursor = 0;
  async function worker() {
    while (cursor < hostEntries.length) {
      const i = cursor++;
      const host = hostEntries[i];
      hostMs.set(host, await pingHost(host));
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, Math.max(hostEntries.length, 1)) }, () => worker())
  );

  return list.map((item) => {
    const host = String(item?.host || "").trim();
    const port = Number(item?.port) || 0;
    const id = String(item?.id || (host && port ? `${host}:${port}` : "") || "");
    return { id, ms: hostMs.has(host) ? hostMs.get(host) : null };
  });
});
ipcMain.handle("get-settings", () => buildSettingsPayload());
ipcMain.handle("ensure-managed-java", async (_event, opts) => {
  try {
    const force = Boolean(opts?.force);
    if (!force && managedJava.findManagedJavaBinary()) {
      return { ok: true, ...managedJava.status(), alreadyPresent: true };
    }
    void telemetry.track("java_runtime_install_started", { version: "17", surface: "settings" });
    const outcome = await managedJava.ensureManagedJava({ force });
    if (outcome.ok) {
      void telemetry.track("java_runtime_install_succeeded", { version: "17", surface: "settings" });
      return { ok: true, ...managedJava.status() };
    }
    void telemetry.track("java_runtime_install_failed", {
      message: outcome.error,
      surface: "settings",
    });
    return { ok: false, error: outcome.error };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle("get-java-status", async () => {
  try {
    const managed = managedJava.status();
    const resolved = GameLauncher.resolveJavaBinary();
    return {
      managed,
      systemAvailable: Boolean(resolved) && !(managed.javaBin && resolved === managed.javaBin),
      resolvedJavaBin: resolved || null,
      usable: Boolean(resolved || managed.installed),
    };
  } catch (err) {
    return { error: err.message, managed: { installed: false }, systemAvailable: false, usable: false };
  }
});
// First run is about the library on every OS. Probe optional drivers only
// when requested, so a slow provider cannot hold up the welcome screen.
ipcMain.handle("get-first-run-setup", (_event, opts) => {
  const os = process.platform === "win32" ? "windows" : process.platform === "darwin" ? "macos" : "linux";
  const settings = loadSettings();
  const force = Boolean(opts && opts.force);
  if (!force && settings.firstRunSetupDone) return { show: false };
  return { show: true, os, components:firstRunComponents(os), gamesDir:settings.gamesDir || DEFAULT_GAMES_DIR };
});
ipcMain.handle("complete-first-run-setup", (event, outcome, exclusions) => {
  requireTrustedIpc(event);
  const settings=loadSettings();
  // Do not silently add an unchecked install on the next startup. Explicit
  // scans still offer it, including when the player reruns quick setup.
  if (outcome !== "skipped" && Array.isArray(exclusions)) {
    const excluded=new Set(settings.setupExcludedInstalls || []);
    const declined=new Set(exclusions);
    for (const slug of reviewedLibraryCandidates.keys()) {
      if (!catalogEntry(slug)) continue;
      if (declined.has(slug)) excluded.add(slug);
      else excluded.delete(slug);
    }
    settings.setupExcludedInstalls=[...excluded];
  }
  saveSettings({ ...settings, firstRunSetupDone: true });
  void telemetry.track("first_run_setup_completed", { outcome: String(outcome || "").slice(0, 20) });
  return true;
});
ipcMain.handle("get-netbird-status", async () => {
  try {
    const cli = virtualLan.findCli();
    return { installed: Boolean(cli), cli: cli || null };
  } catch (err) {
    return { installed: false, cli: null, error: err.message };
  }
});
ipcMain.handle("install-netbird", async () => {
  try {
    void telemetry.track("netbird_install_started", {});
    const outcome = await virtualLan.autoInstallNetBird((msg) => {
      if (win && !win.isDestroyed()) win.webContents.send("progress", { phase: "netbird", message: msg });
    });
    if (outcome && outcome.ok) {
      void telemetry.track("netbird_install_succeeded", {});
      if (win && !win.isDestroyed()) win.webContents.send("progress", { phase: "prerequisite-done", message: "NetBird Virtual LAN is ready." });
      return { ok: true };
    }
    const error = outcome?.error || "NetBird installation failed";
    void telemetry.track("netbird_install_failed", { message: error });
    if (win && !win.isDestroyed()) win.webContents.send("progress", { phase: "prerequisite-error", message: error });
    return { ok: false, error };
  } catch (err) {
    void telemetry.track("netbird_install_failed", { message: err.message });
    if (win && !win.isDestroyed()) win.webContents.send("progress", { phase: "prerequisite-error", message: err.message });
    return { ok: false, error: err.message };
  }
});
ipcMain.handle("get-vigem-status", async () => {
  try {
    if (process.platform !== "win32") {
      return { supported: false, installed: false };
    }
    const probe = await probeProvider();
    return { supported: true, installed: Boolean(probe && probe.ok), reason: probe?.reason || null };
  } catch (err) {
    return { supported: true, installed: false, error: err.message };
  }
});
ipcMain.handle("install-vigem", async (_event, opts) => {
  try {
    if (process.platform !== "win32") {
      return { ok: false, error: "ViGEm is Windows only." };
    }
    void telemetry.track("vigem_install_started", {});
    // First-run setup already showed the full explanation and the player chose
    // it there; do not ask the same question again.
    const confirmed = Boolean(opts && opts.confirmed);
    const outcome = await ensureVigem((msg) => {
      if (win && !win.isDestroyed()) win.webContents.send("progress", { phase: "vigem", message: msg });
    }, { confirmed });
    if (outcome && outcome.ok) {
      void telemetry.track("vigem_install_succeeded", {});
      if (win && !win.isDestroyed()) win.webContents.send("progress", { phase: "prerequisite-done", message: "ViGEmBus controller support is ready." });
      return { ok: true };
    }
    const error = outcome?.reason || "ViGEm setup failed";
    void telemetry.track("vigem_install_failed", { message: error });
    if (win && !win.isDestroyed()) win.webContents.send("progress", { phase: "prerequisite-error", message: error });
    return { ok: false, error };
  } catch (err) {
    void telemetry.track("vigem_install_failed", { message: err.message });
    if (win && !win.isDestroyed()) win.webContents.send("progress", { phase: "prerequisite-error", message: err.message });
    return { ok: false, error: err.message };
  }
});
/** The software section of Settings › This PC (renderer/bundledSoftware.js). */
const bundledSoftware = require("./services/bundledSoftware").createBundledSoftware({
  java: managedJava,
  resolveSystemJava: () => GameLauncher.resolveJavaBinary(),
  dotnet: managedDotNet,
  dosbox: managedDosBox,
  retroarch: managedRetroArch,
  steamcmd: managedSteamCmd,
  virtualLan,
  probeVigem: probeProvider,
  ensureVigem,
  releaseControllers: () => gamepadBridge.stopBridge(),
  listUninstallEntries: listUninstallRegistryDump,
  sevenZipBinary,
  resourcesDir: app.isPackaged ? process.resourcesPath : path.join(__dirname, "resources"),
  runtimesDir: path.join(app.getPath("userData"), "runtimes"),
  graphics: require("./services/graphicsEnhancements"),
  hasFlatpak: () => flatpakInstall.available(),
  openWindowsApps: () => shell.openExternal("ms-settings:appsfeatures"),
  busyReason: () => {
    if (activeLaunches.size) return "Close the game you're playing first, then try again.";
    if (activeInstallTask) return "Wait for the current game install to finish, then try again.";
    if (couchHost.getState()?.active) return "End Couch Mode first, then try again.";
    return null;
  },
  onProgress: (payload) => sendProgress(payload),
});

/** Extra warnings for programs other apps on the PC may rely on. */
const SOFTWARE_REMOVAL_NOTES = {
  vigem: "Other controller apps, such as DS4Windows, use this same driver and will stop working too. Windows asks for administrator approval.",
  netbird: "If you use NetBird for anything besides PlayBound, that stops working too. Leave any party that is using it first. Windows asks for administrator approval.",
  retroarch: "Your saves, save states, system files and settings are kept.",
};

ipcMain.handle("bundled-software-list", (event) => {
  requireTrustedIpc(event);
  return bundledSoftware.list();
});
ipcMain.handle("bundled-software-action", async (event, id, action) => {
  requireTrustedIpc(event);
  const component = promptComponent(String(id || ""));
  if (action === "uninstall" && component) {
    const { response } = await askBranded({
      type: "warning", tone: "danger", eyebrow: "Uninstall", icon: "trash",
      title: `Uninstall ${component.name}`,
      message: `Uninstall ${component.name}?`,
      detail: [
        "Games that need it won't work until it is installed again.",
        SOFTWARE_REMOVAL_NOTES[component.id],
      ].filter(Boolean).join(" "),
      buttons: ["Uninstall", "Cancel"], buttonStyles: ["danger", "ghost"], defaultId: 1, cancelId: 1,
    });
    if (response !== 0) return { ok: false, cancelled: true };
  }
  const result = await bundledSoftware.perform(String(id || ""), String(action || ""));
  if (action !== "check") {
    const event = { java: "java_runtime", vigem: "vigem", netbird: "netbird" }[component?.id];
    if (event && action !== "uninstall" && !result.cancelled) {
      void telemetry.track(`${event}_install_${result.ok ? "succeeded" : "failed"}`, { message: result.error || undefined, surface: "settings" });
    }
    // Clears the progress line the install steps left in the status bar.
    sendProgress(result.ok
      ? { phase: "prerequisite-done", message: result.message || (action === "uninstall" ? `${component.name} was uninstalled.` : `${component.name} is ready.`) }
      : { phase: "prerequisite-error", message: result.error });
  }
  return result;
});
ipcMain.handle("get-app-version", () => ({
  version: app.getVersion(),
  packaged: app.isPackaged,
  updateAvailable: pendingUpdate
    ? { version: pendingUpdate.version, releaseDate: pendingUpdate.releaseDate || null }
    : null,
}));
ipcMain.handle("get-compatibility-runners", async () => {
  try {
    const runners = detectAvailableRunners({ appUserData: app.getPath("userData") });
    const defaultRunner = resolveDefaultRunner(runners);
    return {
      supported: process.platform !== "win32",
      runners,
      defaultRunnerId: defaultRunner ? defaultRunner.id : null,
    };
  } catch (err) {
    return { supported: process.platform !== "win32", runners: [], defaultRunnerId: null, error: err.message };
  }
});

/* ── Couch Mode (phone → virtual controller) ───────────────────────── */
const couchHost = createHostService({
  getApiBase: () => getApiBase(),
  onFailure: (fields) => reportCouchOps("failed", fields, fields.remotePlay ? "remote_play" : "couch"),
  broadcast: (channel, payload) => {
    if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
  },
  /*
   * PlayBound Controls needs frames from a phone/relayed controller the same
   * way it already gets them from a local pad. Slot 0 only: PlayBound
   * Controls drives one PC's keyboard/mouse, so it can never sensibly serve
   * more than one couch player — a real multiplayer party never sets
   * `solo` on its session (see applyControllerConfig's gate below), so this
   * firing for slot 0 is harmless there too; nothing is listening for it.
   */
  onSlotFrame: (slot, state) => {
    if (slot === 0) gamepadBridge.applyInputFrame(state);
  },
});
gamepadBridge.setCouchActiveChecker(() => Boolean(couchHost?.getState?.()?.active));

/** One diagnostic vocabulary for Remote Play and couch co-op; never send tokens, URLs or SDP. */
const periodicCouchOpsLast = new Map();
function reportCouchOps(status, fields = {}, kind = null) {
  const mode = kind || (couchHost.getState()?.session?.remotePlay ? "remote_play" : "couch");
  if (status === "failed" && ["registration", "host_poll"].includes(fields.phase)) {
    const key = `${mode}:${fields.phase}:${fields.code}`;
    const now = Date.now();
    if (now - (periodicCouchOpsLast.get(key) || 0) < 10 * 60_000) return;
    periodicCouchOpsLast.set(key, now);
  }
  const sessionId = couchHost.getState()?.session?.sessionId;
  const isDevicePhase = fields.phase === "registration" || fields.phase === "host_poll";
  const activeStreamGameSlug = mode === "remote_play"
    ? activeRemotePlayHostGameSlug
    : (couchHost.getState()?.active ? playingGameSlug() : null);
  const fallbackGameSlug = isDevicePhase ? undefined : (activeStreamGameSlug || undefined);
  const props = {
    phase: String(fields.phase || "unknown").slice(0, 64),
    code: String(fields.code || "UNKNOWN").slice(0, 80),
    message: String(fields.message || "").replace(/(?:https?:\/\/|wss?:\/\/|token=)\S+/gi, "[redacted]").slice(0, 500),
    couchSessionId: sessionId || undefined,
    gameSlug: fields.gameSlug || (fields.role === "client" ? undefined : fallbackGameSlug) || undefined,
    editionSlug: fields.editionSlug || undefined,
    transport: fields.transport || undefined,
    connectionState: fields.connectionState || undefined,
    iceState: fields.iceState || undefined,
    role: fields.role || "host",
  };
  void telemetry.track(`${mode}_${status}`, props);
}

ipcMain.handle("couch-report-ops", (event, status, fields) => {
  requireTrustedIpc(event);
  if (!["connected", "first_frame", "failed"].includes(status)) return { ok: false };
  const safe = fields && typeof fields === "object" ? fields : {};
  reportCouchOps(status, {
    phase: String(safe.phase || "renderer").slice(0, 64),
    code: String(safe.code || "UNKNOWN").slice(0, 80),
    message: String(safe.message || "").replace(/(?:https?:\/\/|wss?:\/\/|token=)\S+/gi, "[redacted]").slice(0, 500),
    transport: safe.transport === "webrtc" ? "webrtc" : undefined,
    connectionState: ["connected", "failed", "disconnected"].includes(safe.connectionState) ? safe.connectionState : undefined,
    iceState: ["connected", "completed", "failed", "disconnected"].includes(safe.iceState) ? safe.iceState : undefined,
  });
  return { ok: true };
});

ipcMain.handle("couch-start", async (event, opts) => {
  requireTrustedIpc(event);
  try {
    // Host DualSense bridge on ViGEm slot 0 + remote on slot 1 ⇒ OpenBOR P1+P2
    // both move from the host stick. Kill the bridge before minting the session.
    try {
      gamepadBridge.stopBridge();
    } catch {
      /* ignore */
    }
    const state = await couchHost.createSession(opts || {});
    reportCouchOps("started", { phase: "session", code: "SESSION_CREATED" }, "couch");
    return { ok: true, state };
  } catch (err) {
    reportCouchOps("failed", { phase: "session", code: "SESSION_CREATE_FAILED", message: err?.message }, "couch");
    return { ok: false, error: err?.message || String(err) };
  }
});
ipcMain.handle("couch-stop", async () => {
  try {
    await couchHost.stopSession();
    return { ok: true, state: couchHost.getState() };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});
ipcMain.handle("couch-state", () => couchHost.getState());
ipcMain.handle("couch-crop-rect", () => lastCropRect);
ipcMain.handle("couch-refresh", async () => {
  await couchHost.refreshSnapshot();
  return couchHost.getState();
});
ipcMain.handle("couch-controller-action", async (_event, action, controllerId, playerSlot) => {
  try {
    return {
      ok: true,
      state: await couchHost.controllerAction(action, controllerId, playerSlot),
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});
ipcMain.handle("couch-probe-driver", async () => couchHost.probeDriver());
ipcMain.handle("gamepad-bridge-start", async (_event, profile) => {
  const result = await gamepadBridge.startBridge(profile, (message) => {
    if (win && !win.isDestroyed()) win.webContents.send("progress", { phase: "vigem", message });
  });
  if (win && !win.isDestroyed()) {
    win.webContents.send("progress", result.ok
      ? { phase: "prerequisite-done", message: "Controller support is ready." }
      : { phase: "prerequisite-error", message: result.error || "Controller setup failed." });
  }
  return result;
});
ipcMain.handle("gamepad-bridge-stop", async () => gamepadBridge.stopBridge());
ipcMain.on("gamepad-bridge-frame", (_event, frame) => gamepadBridge.applyInputFrame(frame));
ipcMain.handle("get-controller-support", (_event, slug, editionSlug = null) => {
  try {
    const { controllerSupportFor } = require("./services/gameControllerConfig");
    const known = controllerSupportFor(slug, editionSlug);
    const game = loadState()[slug];
    const installed = editionSlug ? game?.editions?.[editionSlug] : game;
    if (known.kind !== "unknown") return known;
    if (process.platform === "win32" && slug === "tung" && require("./services/couch/windowsVigem").hasControlsHost()) {
      const profile = bundledControlProfile(slug, editionSlug);
      if (require("./services/inputEngine/catalogPreviews").isShippedMapping(profile)) {
        return {kind:"mapped", note:profile.notes};
      }
    }
    return require("./services/storeControllerSupport").storeControllerSupport(installed) || known;
  } catch (err) {
    return { kind: "unknown", note: err?.message };
  }
});
ipcMain.on("couch-renderer-input", (_event, payload) => {
  couchHost.applyInputFast(payload || {});
});
ipcMain.handle("couch-renderer-message", async (_event, payload) =>
  couchHost.onRendererMessage(payload || {})
);
ipcMain.handle("couch-signal-post", async (_event, body) => {
  const state = couchHost.getState();
  const session = state.session;
  if (!session) return { ok: false, error: "No session" };
  const res = await apiFetch(`${getApiBase()}/api/couch/sessions/${session.sessionId}/signal`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...body,
      hostToken: session.hostToken,
      senderRole: "host",
    }),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, ...data };
});
ipcMain.handle("couch-signal-poll", async (_event, since) => {
  const state = couchHost.getState();
  const session = state.session;
  if (!session) return { messages: [] };
  const qs = new URLSearchParams({
    forRole: "host",
    since: String(since || 0),
    hostToken: session.hostToken,
  });
  const res = await apiFetch(
    `${getApiBase()}/api/couch/sessions/${session.sessionId}/signal?${qs}`
  );
  if (!res.ok) throw new Error(`Couch signaling returned HTTP ${res.status}`);
  return res.json();
});

ipcMain.handle("check-for-updates", async () => {
  openingUpdater?.interrupt();
  if (!app.isPackaged) {
    return { ok: false, reason: "dev", message: "Updates only run in packaged builds." };
  }
  try {
    await refreshAdminUpdateChannel();
    applyUpdaterChannel();
    const autoUpdater = getAutoUpdater();
    if (!autoUpdater) {
      return { ok: false, reason: "error", message: "electron-updater unavailable" };
    }
    const channel = getEffectiveUpdateChannel();
    const result = await checkWithHandledDownload(autoUpdater);
    const info = result?.updateInfo || null;
    const current = app.getVersion();
    const offered = info?.version || null;
    const delta = offered ? compareVersions(offered, current) : 0;

    /*
     * A newer build, by version order rather than mere inequality.
     *
     * This used to be `info.version !== app.getVersion()`, which treats an
     * older channel version as an update and offers a downgrade.
     */
    if (offered && delta > 0) {
      pendingUpdate = info;
      /*
       * Report the breaker here too, so pressing Check for updates gives the
       * same actionable answer the background check already surfaced instead
       * of offering an update that is known to fail verification on this
       * machine.
       */
      const mac = macManualUpdate(process.platform,info);
      if (mac) return {ok:true,updateAvailable:false,manualDownloadRequired:true,version:offered,channel,...mac};
      if (updateBreakerTripped(offered)) {
        return {
          ok: true,
          updateAvailable: false,
          manualDownloadRequired: true,
          version: offered,
          channel,
          downloadUrl: MANUAL_DOWNLOAD_URL,
          message: manualDownloadMessage(offered),
        };
      }
      return { ok: true, updateAvailable: true, version: offered, channel };
    }

    /*
     * Running ahead of the channel is not "up to date" — it means this build
     * came from somewhere the channel does not know about, and no update will
     * ever arrive here. That strands testers: an unsigned admin build is
     * newer than the signed latest channel, so anyone whose admin access stops
     * resolving silently falls back to a channel that is behind them and is
     * told everything is fine, forever.
     */
    if (offered && delta < 0) {
      return {
        ok: true,
        updateAvailable: false,
        behindChannel: true,
        version: current,
        channelVersion: offered,
        channel,
        message:
          channel === "latest"
            ? `You're on ${current}, which is newer than the public ${offered} release. ` +
              `Link an admin or tester account to receive test builds, or reinstall from the site to return to the public channel.`
            : `You're on ${current}, which is newer than ${offered} on the ${channel} channel.`,
      };
    }

    return { ok: true, updateAvailable: false, version: current, channel };
  } catch (err) {
    return { ok: false, reason: "error", message: safeUpdateError(err) };
  }
});
ipcMain.handle("install-update", (event, startupVersion) => {
  const automatic = typeof startupVersion === "string";
  if (automatic && (!win || win.isDestroyed() || event.sender !== win.webContents))
    return { ok:false, message:"Use the main window to update." };
  if (!app.isPackaged) return { ok: false, message: "Not packaged" };
  try {
    const autoUpdater = getAutoUpdater();
    if (!autoUpdater) return { ok: false, message: "electron-updater unavailable" };
    if (!openingUpdater?.apply(automatic ? startupVersion : pendingUpdate?.version,getEffectiveUpdateChannel(),automatic))
      return {ok:false,message:"Automatic restart deferred. You can update when you quit."};
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err?.message || String(err) };
  }
});
async function graphicsEnhancementState(slug, editionSlug) {
  if (typeof slug !== "string" || !/^[a-z0-9-]{1,120}$/.test(slug) ||
      (editionSlug != null && (typeof editionSlug !== "string" || !/^[a-z0-9-]{1,120}$/.test(editionSlug)))) throw new Error("Invalid game or edition");
  const entry = await ensureCatalogEntry(slug, true);
  const cached = loadState()[slug]?.editions?.[editionSlug]?.editionFixes;
  const { fixes } = await require("./services/launchFixes/refresh").refreshEditionFixes({
    gameFixes: entry?.fixes, cachedEditionFixes: cached, editionSlug,
    loadEdition: (key) => resolveEditionForInstall(slug, key),
  });
  const graphics = require("./services/graphicsEnhancements");
  return { recipe: graphics.recipe(fixes), enabled: graphics.isEnabled(loadSettings(), slug, editionSlug), fixes };
}
ipcMain.handle("get-hardware-defaults", async (_event, slug, editionSlug) => {
  const { fixes } = await graphicsEnhancementState(slug, editionSlug);
  const rules = fixes?.configs?.filter(rule => rule.writer === "hardware-defaults" && catalogFixes.applies(rule, { platform: process.platform, editionSlug })) || [];
  if (!rules.length) return null;
  const hardware = await cachedHardwareProfile();
  return { profiles: rules.map(rule => require("./services/hardwareDefaults").selectProfile(rule.params?.profiles, hardware)?.label).filter(Boolean) };
});
ipcMain.handle("get-graphics-enhancement", (_event, slug, editionSlug) => graphicsEnhancementState(slug, editionSlug));
ipcMain.handle("get-launch-options", async (_event, slug, editionSlug) => {
  const { fixes } = await graphicsEnhancementState(slug, editionSlug);
  return require("./services/launchOptions").describe(fixes, loadSettings(), slug, editionSlug || null);
});
ipcMain.handle("set-launch-option", async (_event, slug, editionSlug, id, on) => {
  const { fixes } = await graphicsEnhancementState(slug, editionSlug);
  const launchOptions = require("./services/launchOptions");
  if (typeof on !== "boolean" || !launchOptions.optionsFor(fixes, { editionSlug: editionSlug || null }).some((option) => option.id === id)) {
    throw new Error("This game has no such option");
  }
  const settings = launchOptions.choose(loadSettings(), slug, editionSlug || null, id, on);
  saveSettings(settings);
  return launchOptions.describe(fixes, settings, slug, editionSlug || null);
});
ipcMain.handle("set-graphics-enhancement", async (_event, slug, editionSlug, enabled) => {
  const current = await graphicsEnhancementState(slug, editionSlug);
  if (typeof enabled !== "boolean" || (enabled && !current.recipe)) throw new Error("No supported graphics preset for this game");
  const settings = loadSettings();
  settings.graphicsEnhancements = { ...settings.graphicsEnhancements, [`${slug}:${editionSlug || "*"}`]: enabled };
  saveSettings(settings);
  return { ...current, enabled };
});
ipcMain.handle("save-settings", (_event, patch) => {
  const settings = loadSettings();
  if (Array.isArray(patch.matchableImports)) {
    const state = loadState();
    settings.matchableImports = [...new Set(patch.matchableImports)].filter(slug =>
      typeof slug === "string" && /^custom-(steam|epic|gog|flatpak|xbox)-/.test(slug) && state[slug]?.custom);
  }
  const deviceChange = typeof patch.remoteDeviceName === "string" || typeof patch.remotePlayHost === "boolean";
  if (typeof patch.remoteDeviceName === "string") {
    const name=cleanDeviceName(patch.remoteDeviceName);
    if (!name) throw Error("Enter a computer name up to 120 characters.");
    settings.remoteDeviceName=name;
  }
  if (typeof patch.remotePlayHost === "boolean") settings.remotePlayHost=patch.remotePlayHost;
  if (typeof patch.autoUpdates === "boolean") settings.autoUpdates = patch.autoUpdates;
  if (typeof patch.discordProfile === "boolean") settings.discordProfile = patch.discordProfile;
  if (patch.apiBase != null) {
    if (isAllowedApiBase(patch.apiBase)) {
      settings.apiBase = String(patch.apiBase).replace(/\/$/, "");
    } else {
      console.warn("save-settings rejected apiBase:", patch.apiBase);
    }
  }
  if (patch.gamesDir != null) {
    updateDefaultGamesDir(settings, patch.gamesDir);
  }
  if (patch.compatibilityFilter === "compatible" || patch.compatibilityFilter === "all") {
    settings.compatibilityFilter = patch.compatibilityFilter;
    void pushCompatibilityPreference(patch.compatibilityFilter);
  }
  if (patch.discoveryMode === "PAID" || patch.discoveryMode === "FREE" || patch.discoveryMode === "ALL") {
    settings.discoveryMode = patch.discoveryMode;
    void pushDiscoveryPreference(patch.discoveryMode);
  }
  if (linkedCanUseAdminChannel && (patch.updateChannel === "admin" || patch.updateChannel === "latest")) {
    settings.updateChannel = patch.updateChannel;
  }
  saveSettings(settings);
  if (deviceChange) void registerRemotePlayDevice();
  if (typeof patch.discordProfile === "boolean") void updateDiscordProfile(discordGame.slug);
  if (Array.isArray(patch.matchableImports)) scheduleQuietLibrarySyncRetry();
  applyUpdaterChannel();
  return {
    ok: true,
    updateChannel: getEffectiveUpdateChannel(),
    canUseAdminChannel: linkedCanUseAdminChannel,
  };
});
let catalogLiveStatsCache = { at: liveStatsDisk.at, data: liveStatsDisk.data, inflight: null };

function rememberCatalogLiveStats(data) {
  if (!data || typeof data.gameCount !== "number") return catalogLiveStatsCache.data;
  catalogLiveStatsCache = { at: Date.now(), data, inflight: null };
  saveLiveStatsDiskCache(data);
  if (win && !win.isDestroyed()) {
    win.webContents.send("live-stats-updated", data);
  }
  return data;
}

/** Stale-while-revalidate: return last-good immediately, refresh in the background. */
function getOrRefreshCatalogLiveStats() {
  const now = Date.now();
  if (
    catalogLiveStatsCache.data &&
    now - catalogLiveStatsCache.at < CATALOG_LIVE_STATS_TTL_MS
  ) {
    return Promise.resolve(catalogLiveStatsCache.data);
  }
  if (!catalogLiveStatsCache.inflight) {
    catalogLiveStatsCache.inflight = (async () => {
      try {
        const data = await fetchCatalogLiveStats();
        return rememberCatalogLiveStats(data) || catalogLiveStatsCache.data;
      } catch (err) {
        console.warn("[live-stats] catalog snapshot failed:", err instanceof Error ? err.message : err);
        return catalogLiveStatsCache.data;
      } finally {
        catalogLiveStatsCache.inflight = null;
      }
    })();
  }
  if (catalogLiveStatsCache.data) return Promise.resolve(catalogLiveStatsCache.data);
  return catalogLiveStatsCache.inflight;
}

function prefetchCatalogLiveStats() {
  void getOrRefreshCatalogLiveStats();
}

ipcMain.handle("gaming-profile", async (event, change) => {
  requireTrustedIpc(event);
  const token = loadSettings().launcherToken;
  if (!token) throw new Error("Sign in to view your gaming profile.");
  if (change != null && (!["steam", "connection", "refreshSteam", "disconnectSteam", "sharing", "importAchievements", "platformGame", "clearAchievements"].includes(change.action)
      || Buffer.byteLength(JSON.stringify(change)) > (change.action === "importAchievements" ? 4000000 : 1024))) throw new Error("Invalid profile action.");
  const path = "/api/me/gaming-profile?offset=" + (-new Date().getTimezoneOffset());
  const profile = await launcherJson(path, change == null ? { timeoutMs:15000 } : { method:"POST", body:change, timeoutMs:18000 })
    .catch(() => ({ error: change?.action === "steam" ? "Check your public Steam profile link and Game details visibility." : "Couldn’t update your profile. Try again." }));
  if (loadSettings().launcherToken !== token) throw new Error("Your account changed. Reopen your profile.");
  if (Array.isArray(profile?.stats?.library)) {
    for (const game of profile.stats.library) game.cover = resolveMediaUrl(game.cover);
  }
  return profile;
});

ipcMain.handle("profile-picture", async (event, change) => {
  requireTrustedIpc(event);
  if (!loadSettings().launcherToken) return { error: "Sign in to choose a picture." };
  return require("./services/profilePicture").saveProfilePicture(change, {
    url: getApiBase() + "/api/auth/profile", headers: launcherApiHeaders(), send: apiFetch, resolve: resolveMediaUrl,
  });
});

ipcMain.handle("get-game-activity", async (event, slug) => {
  requireTrustedIpc(event);
  const query = new URLSearchParams({
    game: String(slug),
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    offset: String(-new Date().getTimezoneOffset()),
  });
  return launcherJson(`/api/game-activity?${query}`, { timeoutMs: 12000 });
});

ipcMain.handle("get-live-stats", async (_event, opts = {}) => {
  const params = new URLSearchParams();
  if (opts?.game) params.set("game", opts.game);
  if (opts?.mod) params.set("mod", opts.mod);
  if (opts?.edition) params.set("edition", opts.edition);
  const scoped = Boolean(opts?.game || opts?.mod || opts?.edition);
  const qs = params.toString();
  const url = `${getApiBase()}/api/launcher/live-stats${qs ? `?${qs}` : ""}`;

  async function attempt(headers) {
    const res = await fetch(url, {
      headers,
      // The scoped call used to allow 30s. Nothing a player is waiting on
      // should be allowed to stall that long, and the game page no longer
      // blocks its paint on this anyway.
      signal: AbortSignal.timeout(scoped ? 10_000 : 20_000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status}${body ? `: ${body.slice(0, 200)}` : ""}`);
    }
    return await res.json();
  }

  if (!scoped) {
    return getOrRefreshCatalogLiveStats();
  }

  try {
    return await attempt(launcherApiHeaders());
  } catch (err) {
    const first = err instanceof Error ? err.message : String(err);
    console.warn("[live-stats] first attempt failed:", first);
    try {
      return await attempt(launcherApiHeaders());
    } catch (err2) {
      const second = err2 instanceof Error ? err2.message : String(err2);
      console.warn("[live-stats] retry failed:", second);
      return null;
    }
  }
});

ipcMain.handle("get-editions", async (_event, gameSlug) => {
  try {
    const editions = await fetchLauncherEditions(gameSlug || null);
    // A game page lists its editions: pick up any Steam already finished.
    if (gameSlug) {
      const local = installedEditionsPayload(gameSlug);
      const hasClassicData = gameSlug === "daggerfall" && hasDaggerfallData();
      for (const ed of editions) {
        ed.requiresBaseGame = editionGate.needsBase(ed);
        ed.baseInstalled = daggerfallBaseFirst.needsBaseFiles(gameSlug, ed.editionSlug)
          ? hasClassicData : editionGate.basePresent(ed, local);
      }
      setImmediate(() => recordSteamEditionInstalls(gameSlug, editions));
    }
    return { editions };
  } catch {
    return { editions: [] };
  }
});

ipcMain.handle("get-game-guides", async (_event, slug, edition) => {
  try {
    const res = await apiFetch(
      `${getApiBase()}/api/launcher/games/${encodeURIComponent(slug)}/guides${edition ? "?edition="+encodeURIComponent(edition) : ""}`,
      { headers: launcherApiHeaders() }
    );
    if (!res.ok) return { guides: [] };
    return await res.json();
  } catch {
    return { guides: [] };
  }
});

ipcMain.handle("get-mod-guides", async (_event, slug) => {
  try {
    const res = await apiFetch(
      `${getApiBase()}/api/launcher/mods/${encodeURIComponent(slug)}/guides`,
      { headers: launcherApiHeaders() }
    );
    if (!res.ok) return { guides: [] };
    return await res.json();
  } catch {
    return { guides: [] };
  }
});

// Fixed game detail routes only. Keep account credentials in the main process.
ipcMain.handle("game-circle", async (_event, slug, edition, action, value) => {
  const key = /^[a-z0-9_-]{1,150}$/i;
  if (typeof slug !== "string" || !key.test(slug) || (edition && (typeof edition !== "string" || !key.test(edition)))) return null;
  const query = new URLSearchParams({ game: slug, ...(edition ? {edition} : {}) });
  const path = "/api/games/" + slug + "/circle?" + query;
  try {
    if (action === "parties") return await launcherJson("/api/parties/open?limit=6&" + query);
    if (action === "hosting") return await launcherJson(path + "&hosting=1");
    if (action === "prefs") return await launcherJson(path,{method:"PATCH",body:value});
    if (action === "invite" && /^[a-f0-9]{24}$/i.test(value)) return await launcherJson("/api/play-invites",{method:"POST",body:{recipientId:value, gameSlug:slug, editionSlug:edition, partyRequest:true}});
    return await launcherJson(path + "&client=launcher");
  } catch (error) { return {error:error.message}; }
});

ipcMain.handle("get-game-releases", async (_event, slug, edition) => {
  try {
    const res = await apiFetch(
      `${getApiBase()}/api/launcher/games/${encodeURIComponent(slug)}/releases${edition ? "?edition="+encodeURIComponent(edition) : ""}`,
      { headers: launcherApiHeaders() }
    );
    if (!res.ok) return { releases: [], githubRepo: null };
    return await res.json();
  } catch {
    return { releases: [], githubRepo: null };
  }
});

ipcMain.handle("get-game-reviews", async (_event, slug, edition) => {
  try {
    const res = await apiFetch(
      `${getApiBase()}/api/launcher/games/${encodeURIComponent(slug)}/reviews${edition ? "?edition="+encodeURIComponent(edition) : ""}`,
      { headers: launcherApiHeaders() }
    );
    if (!res.ok) return { reviews: [] };
    return await res.json();
  } catch {
    return { reviews: [] };
  }
});

// Editorial and Community Rating, aggregated by the site so both surfaces agree.
ipcMain.handle("get-game-ratings", async (_event, slug, editionSlug) => {
  try {
    const query = editionSlug ? `?edition=${encodeURIComponent(editionSlug)}` : "";
    const res = await apiFetch(
      `${getApiBase()}/api/games/${encodeURIComponent(slug)}/ratings${query}`,
      { headers: launcherApiHeaders() }
    );
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
});

ipcMain.handle("get-game-discussions", async (_event, slug, edition) => {
  try {
    const res = await apiFetch(
      `${getApiBase()}/api/launcher/games/${encodeURIComponent(slug)}/discussions${edition ? "?edition="+encodeURIComponent(edition) : ""}`,
      { headers: launcherApiHeaders() }
    );
    if (!res.ok) return { topics: [], boardUrl: null };
    return await res.json();
  } catch {
    return { topics: [], boardUrl: null };
  }
});

// --- Friends API Bridging ---
ipcMain.handle("get-fso-hotas-devices", async () => {
  const fso = require("./services/fsoHotas");
  const installDir = loadState()["star-wars-fate-of-the-galaxy"]?.dir;
  const binary = installDir && fso.findFsoExecutable(installDir);
  if (!binary) return { devices: [], error: "FreeSpace Open is not installed yet. Install and open the game once, then retry." };
  try {
    const flightDevices = require("./services/flightDevices");
    const devices = (await fso.queryFsoJoysticks(binary)).map((device) => {
      const vidPid = flightDevices.vidPidFromSdlGuid(device.guid);
      const profile = flightDevices.profileForVidPid(vidPid);
      return { ...device, vidPid, profileSource: flightDevices.profileSourceFor(vidPid), profileLabel: profile?.label || null };
    });
    return { devices };
  }
  catch (error) { return { devices: [], error: `Could not read flight devices from FreeSpace Open: ${error.message}` }; }
});

/*
 * A player's calibration of a flight device: kept for this PC, offered to the
 * site for review so the next owner of the same device skips it.
 */
ipcMain.handle("save-flight-calibration", async (_event, raw) =>
  require("./services/flightProfileStore").saveCalibration({
    userDataPath: app.getPath("userData"),
    raw,
    apiBase: getApiBase(),
    headers: launcherApiHeaders(),
  })
);

ipcMain.handle("save-fso-hotas-devices", async (_event, requested) => {
  const fso = require("./services/fsoHotas");
  const installDir = loadState()["star-wars-fate-of-the-galaxy"]?.dir;
  const binary = installDir && fso.findFsoExecutable(installDir);
  if (!binary) throw new Error("FreeSpace Open is not installed");
  const available = await fso.queryFsoJoysticks(binary);
  const selectedIds = Array.isArray(requested) ? requested.slice(0, 4).map(Number) : [];
  const selected = selectedIds.map((id) => available.find((device) => device.id === id));
  if (!selected.length || selected.some((device) => !device) || new Set(selectedIds).size !== selectedIds.length) {
    throw new Error("Select one to four detected flight devices");
  }
  await fso.saveFsoJoysticks(fso.fsoSettingsPath(installDir, app.getPath("appData")), selected);
  const mapping = await require("./services/flightAdapters")
    .flightAdapterFor("star-wars-fate-of-the-galaxy")
    .configure(installDir, { appData: app.getPath("appData") }, selected);
  return { devices: selected, ...mapping };
});

ipcMain.handle("get-friends", async () => {
  try {
    // Same deal — one of the seven calls the home page blocks on.
    const res = await apiFetch(`${getApiBase()}/api/friends`, { headers: launcherApiHeaders() });
    if (!res.ok) throw new Error("Failed to fetch friends");
    return resolvePlayerPictures(await res.json());
  } catch (err) {
    return { error: err.message };
  }
});

/**
 * The renderer reporting which pads are plugged in.
 *
 * Detection has to happen there — the Gamepad API is a browser API and does
 * not exist in the main process. Only the fields the profile builder reads are
 * kept, since a live Gamepad cannot cross IPC anyway.
 */
ipcMain.handle("report-gamepads", (_event, pads) => {
  lastKnownGamepads = Array.isArray(pads)
    ? pads
        .filter((p) => p && p.id)
        .map((p) => ({
          id: String(p.id).slice(0, 200),
          mapping: String(p.mapping || ""),
          connected: p.connected !== false,
        }))
    : [];
  return { count: lastKnownGamepads.length };
});

/*
 * `includeDiscoverable: false` drops friends' joinable parties from the
 * response. A live party polls this every few seconds and that half costs a
 * friend lookup plus a second party query plus their rosters — for a list
 * nobody minds seeing a few seconds late. The renderer asks for it on its own
 * slower cadence and keeps the last one in between.
 */
ipcMain.handle("get-parties", async (_event, opts = {}) => {
  const path =
    opts && opts.includeDiscoverable === false ? "/api/parties?discoverable=0" : "/api/parties";
  try {
    return await launcherJson(path);
  } catch (err) {
    return { error: err.message };
  }
});

/*
 * The full multiplayer snapshot is rebuilt by the site every few minutes and a
 * rebuild can take 30-40 seconds, far past the default 8 second deadline. It
 * goes through the same stored-answer path as the other list endpoints.
 */
ipcMain.handle("room-watch", async (_event, slug, method = "GET") => {
  if (typeof slug !== "string" || !/^[a-z0-9-]{1,120}$/.test(slug) || !["GET","PUT","DELETE"].includes(method)) return null;
  try {
    return await launcherJson("/api/v1/me/watches/" + slug, { method });
  } catch {
    return null;
  }
});

ipcMain.handle("get-room-directory", async (_event, cursor = "") => {
  if (typeof cursor !== "string" || cursor.length > 64) return null;
  try {
    return await launcherJson("/api/v1/discovery/rooms?client=launcher&cursor=" + encodeURIComponent(cursor));
  } catch {
    return null;
  }
});

ipcMain.handle("get-multiplayer-activity", async (_event, opts = {}) => {
  if (opts?.slug) {
    try {
      return await launcherJson(`/api/multiplayer/activity?slug=${encodeURIComponent(opts.slug)}`);
    } catch (err) {
      return { error: err.message };
    }
  }
  return swrJson("multiplayer-activity", "/api/multiplayer/activity", {
    ttlMs: 60000,
    timeoutMs: 60000,
    valid: (d) => d.summary && Array.isArray(d.games),
    empty: {
      error: "Multiplayer activity is taking longer than usual to load.",
      summary: { totalServerPlayers: 0, totalServersOnline: 0, totalOpenParties: 0, totalUsersLooking: 0 },
      games: [],
    },
  });
});

/*
 * Friends + friend requests + parties in one request.
 *
 * The friends view needs all three every pass and polls every 3s while a
 * party is live. Asked for separately that is three round trips and three
 * serverless invocations, each re-authenticating and re-opening the same
 * database connection, for data that is always used together.
 *
 * /api/party-sync returns the same shapes composed from the same functions,
 * so the caller can destructure it exactly as before. Sections fail
 * independently server-side; a whole-request failure still falls back to the
 * three separate calls so a deploy skew cannot leave the panel blank.
 */
/*
 * Connect facts for a slug, read from services/connectArgs.js.
 *
 * The renderer needs both when building a peer connection and cannot require
 * that module: it is ESM, and preload runs sandboxed so it cannot require
 * local files either. Sending them over IPC keeps connectArgs.js the single
 * definition rather than growing a second copy of the port table in the
 * renderer.
 */
ipcMain.handle("get-connect-meta", (_event, slug) => ({
  symmetric: isSymmetricPeerGame(slug),
  defaultPort: defaultGamePort(slug) || 0,
  /*
   * Whether hosting this game means launching the host's own game with
   * different flags rather than starting a server. The party panel needs the
   * answer before it launches the leader — see arbiterLaunchArgs.
   */
  arbiterHosted: hasArbiterLaunch(slug),
  /*
   * UDP / ENet hosts never accept a TCP probe. Friends uses this to auto-mark
   * selfHostReady after launch (Re-Volt, SuperTuxKart, …).
   */
  protocol: defaultGameProtocol(slug),
}));

ipcMain.handle("get-party-sync", async (_event, opts = {}) => {
  const path =
    opts && opts.includeDiscoverable === false
      ? "/api/party-sync?discoverable=0"
      : "/api/party-sync";
  try {
    return await launcherJson(path);
  } catch (err) {
    return { error: err.message };
  }
});

/*
 * Awaited, not fired off.
 *
 * The party response carries `configSync`, which the server computes from the
 * library at request time. Starting the sync and posting in the same tick
 * raced it — the party came back describing a library that had not been
 * updated yet, so members were told they lacked a game already on disk. It
 * soft-fails internally, so waiting cannot block party creation.
 */
ipcMain.handle("create-party", async (_event, opts = {}) => {
  await syncInstallsBeforeParty();
  try {
    return await launcherJson("/api/parties", { method: "POST", body: opts });
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("show-desktop-notification", async (_event, opts) => {
  try {
    if (!experience.shouldNotify(opts) || partyVoice.active()) return {ok:true, muted:true};
    if (win?.isFocused() && !win.isMinimized()) return {ok:true, inApp:true};
    const isPartyInvite =
      opts?.type === "party_invite" ||
      opts?.type === "play_invite" ||
      Boolean(opts?.meta?.partyId) ||
      Boolean(opts?.meta?.inviteId);

    const isMinimized = isMainWindowMinimized();
    const settings = loadSettings();
    const allowStatusNotifs = settings.partyInviteTrayNotifications !== false;

    // When the launcher is minimized, pop up a small notification from the status area for party invites
    if (isPartyInvite && isMinimized && allowStatusNotifs) {
      showStatusAreaPartyNotification(opts);
      return { ok: true, statusArea: true };
    }

    if (Notification && Notification.isSupported()) {
      const notif = new Notification({
        title: opts?.title || "PlayBound",
        body: opts?.body || "",
        urgency: isPartyInvite ? "critical" : "normal",
      });
      notif.on("click", () => {
        // `win` is the main window; `mainWindow` was never declared, so this
        // handler threw and clicking a notification did nothing — including
        // the party invites that only arrive this way.
        if (win) {
          if (win.isMinimized()) win.restore();
          win.show();
          win.focus();
          win.webContents.send("open-notification", {
            id: opts?.id, type: opts?.type, href: opts?.href, expiresAt:opts?.expiresAt, meta: opts?.meta || {},
          });
        }
      });
      notif.show();
      return { ok: true };
    }
  } catch (err) {
    console.warn("show-desktop-notification failed:", err?.message || err);
  }
  return { ok: false };
});

ipcMain.handle("join-party", async (_event, partyId, password) => {
  await syncInstallsBeforeParty();
  try {
    return await launcherJson(`/api/parties/${encodeURIComponent(partyId)}/join`, {
      method: "POST",
      body: password ? { password } : {},
    });
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("leave-party", async (_event, partyId) => {
  try {
    const result = await launcherJson(`/api/parties/${encodeURIComponent(partyId)}/leave`, { method: "POST" });
    if (!result?.error) await releaseVirtualLanParty(partyId);
    return result;
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("invite-to-party", async (_event, partyId, friendIds = [], selection) => {
  try {
    return await launcherJson(`/api/parties/${encodeURIComponent(partyId)}/invite`, {
      method: "POST",
      body: { friendIds, selection },
    });
  } catch (err) {
    return { error: err.message };
  }
});

/*
 * The rest of the party surface, one handler per call the website's partyStore
 * makes. Without these the launcher could only create/join/leave, which is why
 * its party panel could not show the same controls as the site.
 */
ipcMain.handle("get-saved-worlds", async (_event, gameSlug) => {
  if (typeof gameSlug !== "string" || !/^[a-z0-9-]{1,80}$/.test(gameSlug)) return { worlds: [] };
  try {
    return await launcherJson(`/api/saved-worlds?gameSlug=${encodeURIComponent(gameSlug)}`);
  } catch (err) {
    return { worlds: [], error: err.message };
  }
});

ipcMain.handle("get-party-content", (_event, slug) => launcherJson(`/api/games/${encodeURIComponent(String(slug))}/party-content`));
ipcMain.handle("update-party", async (_event, partyId, patch = {}) => {
  /*
   * Game picks should feel instant — blocking on a full library sync here made
   * the selector snap back when friends polling repainted before PATCH returned.
   * Sync still runs, but in the background after the PATCH response lands.
   */
  const gamePick = typeof patch.gameSlug === "string" && patch.gameSlug.length > 0;
  if (!gamePick && patch.voiceEnabled !== true) await syncInstallsBeforeParty();
  try {
    const result = await launcherJson(`/api/parties/${encodeURIComponent(partyId)}`, {
      method: "PATCH",
      body: patch,
    });
    if (!result?.error && patch.hostMode && patch.hostMode !== "self") {
      await releaseVirtualLanParty(partyId);
    }
    if (gamePick) void syncInstallsBeforeParty();
    return result;
  } catch (err) {
    return { error: err.message };
  }
});

/**
 * Open an inbound port so people outside the party can reach a self-hosted room.
 *
 * Only meaningful for a public self-hosted lobby — party members reach the host
 * over the overlay, which needs no mapping. Soft-fails on purpose: a router with
 * UPnP and NAT-PMP both disabled is common (the machine this was written on is
 * one), and that must not stop the host from launching. The party still works
 * for its own members either way; only outside joins depend on this.
 */
ipcMain.handle("prepare-self-host", async (_event, input = {}) => {
  const port = Number(input?.port);
  if (!Number.isInteger(port) || port <= 0) return { ok: false, error: "No port to map" };
  try {
    const state = loadState();
    const game = state[String(input.slug || "")];
    const result = await portMapping.openPort({
      port,
      protocol: input.protocol === "tcp" || input.protocol === "both" ? input.protocol : "udp",
      exePath: game?.exe || null,
      description: String(input.slug || "PlayBound").slice(0, 60),
    });
    if (result.ok) {
      console.log(`[self-host] mapped ${port} via ${result.method}${result.externalIp ? "" : " (external IP unknown)"}`);
    } else {
      console.warn(`[self-host] could not map ${port}: ${result.error || "no gateway support"}`);
    }
    return result;
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle("release-self-host", async (_event, input = {}) => {
  const port = Number(input?.port);
  if (!Number.isInteger(port) || port <= 0) return { ok: false };
  try {
    const released = await portMapping.closePort({
      port,
      protocol: input.protocol === "tcp" || input.protocol === "both" ? input.protocol : "udp",
    });
    return { ok: released };
  } catch {
    return { ok: false };
  }
});

ipcMain.handle("end-party", async (_event, partyId) => {
  try {
    const result = await launcherJson(`/api/parties/${encodeURIComponent(partyId)}`, { method: "DELETE" });
    if (!result?.error) await releaseVirtualLanParty(partyId);
    return result;
  } catch (err) {
    return { error: err.message };
  }
});

/** The party's change stamp: `{ v }`, a number, or null when unavailable. */
ipcMain.handle("get-party-version", async (_event, partyId) => {
  try {
    if (!/^[a-f0-9]{24}$/i.test(partyId)) return { error: "Invalid party" };
    return pulseService.rememberRound(await launcherJson(`/api/parties/${encodeURIComponent(partyId)}/version`));
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("party-pulse", async (_event, partyId, body) => {
  try {
    if (!/^[a-f0-9]{24}$/i.test(partyId)) return { error: "Invalid party" };
    return pulseService.rememberRound(await launcherJson(`/api/parties/${encodeURIComponent(partyId)}/pulse`, {
      method: "POST", body,
    }));
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("set-party-ready", async (_event, partyId, ready, selection) => {
  try {
    return await launcherJson(`/api/parties/${encodeURIComponent(partyId)}/ready`, {
      method: "POST",
      body: { ready: Boolean(ready), selection },
    });
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("party-join-game", async (_event, partyId, selection) => {
  try {
    return await launcherJson(`/api/parties/${encodeURIComponent(partyId)}/join-game`, {
      method: "POST",
      ...(selection!==undefined ? {body:{selection}} : {}),
    });
  } catch (err) {
    return { error: err.message };
  }
});

let hedgewarsLocalServer = null;

function stopHedgewarsLocalServer() {
  if (!hedgewarsLocalServer) return;
  try {
    hedgewarsLocalServer.kill();
  } catch {
    /* It may already have exited. */
  }
  hedgewarsLocalServer = null;
}

ipcMain.handle("stop-hedgewars-local-server", () => {
  stopHedgewarsLocalServer();
  return { ok: true };
});

ipcMain.handle("start-hedgewars-local-server", async (_event, input = {}) => {
  const port = Number(input.port) || 46631;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return { ok: false, error: "Invalid Hedgewars server port." };
  }
  if (hedgewarsLocalServer && !hedgewarsLocalServer.killed) {
    const listening = await probeServerLatency("127.0.0.1", port, 750);
    if (listening != null) return { ok: true };
    stopHedgewarsLocalServer();
  }

  const gameDir = resolveGameDirForSlug("hedgewars", input.editionSlug || null);
  if (!gameDir) return { ok: false, error: "Hedgewars installation folder was not found." };
  const names = process.platform === "win32"
    ? ["hedgewars-server.exe", "hedgewars-server"]
    : ["hedgewars-server"];
  const roots = [gameDir, path.join(gameDir, "bin"), path.dirname(gameDir)];
  const serverExe = roots.flatMap((root) => names.map((name) => path.join(root, name))).find((p) => fs.existsSync(p));
  if (!serverExe) {
    return { ok: false, error: "This Hedgewars install does not include hedgewars-server." };
  }

  try {
    const child = spawn(serverExe, [`--port=${port}`, "--dedicated=False"], {
      cwd: path.dirname(serverExe),
      windowsHide: true,
      stdio: "ignore",
    });
    hedgewarsLocalServer = child;
    child.once("exit", () => {
      if (hedgewarsLocalServer === child) hedgewarsLocalServer = null;
    });
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const listening = await probeServerLatency("127.0.0.1", port, 500);
      if (listening != null) return { ok: true };
      if (child.exitCode != null) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    stopHedgewarsLocalServer();
    return { ok: false, error: "Hedgewars local server did not start." };
  } catch (err) {
    stopHedgewarsLocalServer();
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle("mark-self-host-ready", async (_event, partyId, attempt) => {
  try {
    return await launcherJson(`/api/parties/${encodeURIComponent(partyId)}/self-host-ready`, {
      method: "POST",
      ...(typeof attempt==="string" ? {body:{attempt}} : {}),
    });
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("probe-local-server", async (_event, rawPort) => {
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { listening: false };
  const ms = await probeServerLatency("127.0.0.1", port, 750);
  return { listening: Number.isFinite(ms) };
});

ipcMain.handle("exit-party-game", async (_event, partyId) => {
  try {
    return await launcherJson(`/api/parties/${encodeURIComponent(partyId)}/exit-game`, {
      method: "POST",
    });
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("remove-party-member", async (_event, partyId, userId) => {
  try {
    return await launcherJson(
      `/api/parties/${encodeURIComponent(partyId)}/members/${encodeURIComponent(userId)}`,
      { method: "DELETE" }
    );
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("transfer-party-leadership", async (_event, partyId, userId) => {
  try {
    return await launcherJson(
      `/api/parties/${encodeURIComponent(partyId)}/members/${encodeURIComponent(userId)}`,
      { method: "POST", body: { role: "leader" } }
    );
  } catch (err) {
    return { error: err.message };
  }
});

// Keep voice in its own sandbox and session, away from Couch Mode auto-capture.
const partyVoice = require("./services/main/voice/partyVoice").createPartyVoice(require("electron"),launcherJson);
ipcMain.handle("open-party-media", async (event, partyId) => {
  requireTrustedIpc(event);
  try {
    if (typeof partyId !== "string" || !/^[a-f0-9]{24}$/.test(partyId)) throw Error();
    await partyVoice.open(partyId,win);
    return { ok:true };
  } catch {
    return { error:"Party voice is unavailable. Try again soon." };
  }
});
ipcMain.on("party-media-membership", (event,party) => {
  requireTrustedIpc(event);
  partyVoice.reconcile(party);
});

ipcMain.handle("provision-party-discord", async (_event, partyId) => {
  try {
    return await launcherJson(`/api/parties/${encodeURIComponent(partyId)}/discord`, {
      method: "POST",
    });
  } catch (err) {
    return { error: err.message };
  }
});

/**
 * Install folder for a slug, preferring the edition record the way playGame
 * does — a modded edition and the vanilla install are different folders and
 * only one of them has the mod that reads the adapter file.
 */
function resolveGameDirForSlug(slug, editionSlug = null) {
  const game = loadState()[slug];
  if (!game) return null;
  const edSlug = editionSlug || game.editionSlug || DEFAULT_EDITION_SLUG;
  const info = game.editions?.[edSlug] || game;
  const exe = info?.exe || game.exe;
  if (info?.dir) return info.dir;
  return exe ? path.dirname(exe) : null;
}

/*
 * Put this machine on a party's overlay segment and point the game at it.
 *
 * The whole sequence lives in one handler because every step is useless
 * without the next: enrolling without the party's setup key lands the machine
 * on no segment, and an adapter nobody wrote into the game's saved-adapter
 * file leaves the player picking from a dropdown anyway. Each failure returns
 * a reason the party window can show verbatim rather than a bare false.
 */
let activeVirtualLanPartyId = null;

async function releaseVirtualLanParty(partyId) {
  if (!partyId || activeVirtualLanPartyId !== String(partyId)) return;
  activeVirtualLanPartyId = null;
  virtualLan.stopDiscoveryBridge();
  await virtualLan.leaveNetwork();
}

ipcMain.handle("release-virtual-lan", async (_event, partyId) => {
  await releaseVirtualLanParty(partyId);
  return { ok: true };
});

ipcMain.handle("prepare-virtual-lan", async (event, opts) => {
  const { partyId, slug, adapterFile, editionSlug, isLeader } = opts || {};
  const reportProgress = (msg) => {
    try {
      event?.sender?.send("virtual-lan-progress", msg);
    } catch {
      /* ignore */
    }
  };

  try {
    reportProgress("Checking network client…");
    const status = await virtualLan.overlayStatus(reportProgress);
    if (!status.installed) {
      // overlayStatus already tried auto-install; if we're still here the
      // bundled MSI was missing or the user declined UAC.
      return {
        error: status.error || "PlayBound Connect could not install the network client automatically. Please restart PlayBound as administrator.",
        needsInstall: true,
      };
    }
    if (status.error) {
      return {
        error: status.error,
        needsElevation: Boolean(status.needsElevation),
      };
    }

    /*
     * The setup key is fetched rather than carried in the party payload — it
     * enrols a machine, so it only ever travels to a confirmed member.
     */
    reportProgress("Enrolling in party network…");
    const enrollment = await launcherJson(
      `/api/parties/${encodeURIComponent(partyId)}/lan`,
      { method: "POST" }
    );
    if (enrollment?.error) return { error: enrollment.error };

    const joined = await virtualLan.joinNetwork(enrollment, reportProgress);
    if (joined.error) {
      return {
        error: joined.error,
        needsInstall: Boolean(joined.needsInstall),
        downloadUrl: joined.needsInstall ? virtualLan.DOWNLOAD_URL : undefined,
      };
    }
    activeVirtualLanPartyId = String(partyId);

    const adapterName = await virtualLan.waitForAdapter(45_000, reportProgress);
    if (!adapterName) {
      return { error: "The network adapter did not come up. Try Join Game again." };
    }

    const adapterAddress = await virtualLan.waitForAdapterAddress(45_000, reportProgress);
    if (!adapterAddress) {
      return { error: "The party network came up without an address. Try Join Game again." };
    }

    reportProgress("Registering network presence…");
    const reported = await launcherJson(
      `/api/parties/${encodeURIComponent(partyId)}/lan`,
      { method: "POST", body: { address: adapterAddress } }
    );
    if (reported?.error) return { error: reported.error };

    if (slug === "holocure" && isLeader) {
      await virtualLan.startDiscoveryBridge({
        localAddress: adapterAddress,
        getPeerAddresses: async () => {
          const peers = await launcherJson(
            `/api/parties/${encodeURIComponent(partyId)}/lan`,
            { method: "POST", body: { address: adapterAddress } }
          );
          return peers?.peerAddresses || [];
        },
      });
    }

    let pointed = false;
    if (adapterFile) {
      reportProgress("Pointing game at network adapter…");
      const gameDir = resolveGameDirForSlug(slug, editionSlug || null);
      pointed = await virtualLan.writeAdapterFile(gameDir, adapterFile, adapterName);
      if (!pointed) {
        return {
          error:
            "Could not point the game at the party network adapter. Launching would open a LAN menu nobody else is on.",
        };
      }
    }
    reportProgress("Party network connected.");

    /*
     * Record how the overlay actually connected.
     *
     * `netbird status` answered "is the daemon up", which is not the question a
     * laggy session asks. Whether each peer is reached directly or through a
     * relay is, and it is invisible without asking for detail — a relayed pair
     * sends every packet out to a relay and back, which for a lockstep game
     * lands on every frame rather than averaging out.
     *
     * Sampled on a delay because ICE has not finished when the adapter first
     * gets an address: asked immediately it reports "unknown" for everyone,
     * which is worse than not asking. Never awaited and never allowed to
     * throw — a diagnostic that can fail a launch is not worth having.
     */
    setTimeout(() => {
      void virtualLan
        .overlayPeerDiagnostics()
        .then((summary) => {
          console.log(`[overlay] ${virtualLan.describeOverlayDetail(summary)}`);
        })
        .catch((err) => {
          console.warn("[overlay] diagnostics skipped:", err?.message || err);
        });
    }, 10_000).unref?.();
    /*
     * peerAddresses/isLeader come back from the enrolment POST above and used
     * to be dropped here. Peer-to-peer games need them: each side dials the
     * other's overlay address, and the seat number depends on who is leader.
     * lanAddress is deliberately absent from the party payload (it is
     * credential-adjacent), so this response is the only way the renderer can
     * learn where its peers are.
     */
    return {
      ok: true,
      adapterName,
      adapterAddress,
      pointed,
      isLeader: Boolean(reported?.isLeader),
      peerAddresses: Array.isArray(reported?.peerAddresses) ? reported.peerAddresses : [],
      hostAddress: typeof reported?.hostAddress === "string" ? reported.hostAddress : null,
    };
  } catch (err) {
    const message = err?.message || String(err);
    if (/spawn .*ENOENT|ENOENT/i.test(message)) {
      return {
        error: "PlayBound Connect could not start the network client. Please restart PlayBound as administrator.",
        needsInstall: true,
      };
    }
    return { error: message };
  }
});

ipcMain.handle("get-party-chat", async (_event, partyId, after) => {
  try {
    const qs = after ? `?after=${encodeURIComponent(after)}` : "";
    return await launcherJson(`/api/parties/${encodeURIComponent(partyId)}/chat${qs}`);
  } catch (err) {
    return { error: err.message, messages: [] };
  }
});

ipcMain.handle("send-party-chat", async (_event, partyId, content) => {
  try {
    return await launcherJson(`/api/parties/${encodeURIComponent(partyId)}/chat`, {
      method: "POST",
      body: { content },
    });
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("get-discord-status", async () => {
  try {
    return await launcherJson("/api/account/discord");
  } catch (err) {
    return { error: err.message, linked: false };
  }
});

ipcMain.handle("set-discord-pings", async (_event, on) => {
  try {
    return await launcherJson("/api/account/discord", { method: "PATCH", body: { pings: on === true } });
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("link-discord", () => {
  void signInWindow.open("discord");
  return { ok: true };
});

ipcMain.handle("get-friend-requests", async () => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/friends/requests`, { headers: launcherApiHeaders() });
    if (!res.ok) throw new Error("Failed to fetch friend requests");
    return resolvePlayerPictures(await res.json());
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("accept-friend-request", async (_event, requestId) => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/friends/accept`, {
      method: "POST",
      headers: launcherApiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ requestId })
    });
    if (!res.ok) throw new Error("Failed to accept request");
    return await res.json();
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("decline-friend-request", async (_event, requestId) => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/friends/decline`, {
      method: "POST",
      headers: launcherApiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ requestId })
    });
    if (!res.ok) throw new Error("Failed to decline request");
    return await res.json();
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("cancel-friend-request", async (_event, requestId) => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/friends/cancel`, {
      method: "POST",
      headers: launcherApiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ requestId }),
    });
    if (!res.ok) throw new Error("Failed to cancel request");
    return await res.json();
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("block-user", async (_event, targetUserId) => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/friends/block`, {
      method: "POST",
      headers: launcherApiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ targetUserId }),
    });
    if (!res.ok) throw new Error("Failed to block user");
    return await res.json();
  } catch (err) {
    return { error: err.message };
  }
});

// Serialize uploads so an earlier scan cannot overwrite a newer drive on the account.
let hardwareSyncPending = Promise.resolve();
function syncHardwareProfile(options) {
  hardwareSyncPending = hardwareSyncPending.then(() => runHardwareSync(options)).catch(err => ({ error: err.message }));
  return hardwareSyncPending;
}

async function runHardwareSync({ quiet = false, force = false, account = null } = {}) {
  const settings = loadSettings();
  if (!settings.launcherToken) {
    return { error: "Not signed in" };
  }
  if (!shouldSyncHardwareProfile(settings, force, account)) {
    return { success: true, skipped: true, profile: settings.hardwareProfile || null };
  }
  try {
    // Forces a fresh read and refreshes the shared hourly cache, so the panel
    // cannot keep showing a profile older than the one just synced.
    const profile = await cachedHardwareProfile({ force: true });
    const latest = loadSettings();
    if (latest.launcherToken !== settings.launcherToken || latest.gamesDir !== settings.gamesDir) {
      return { success: false, skipped: true };
    }
    const next = { ...latest, hardwareProfile: profile, hardwareProfileCollectedAt: profile.collectedAt,
      hardwareProfileGamesDir: latest.gamesDir || "", hardwareProfileSyncedAt: null };
    saveSettings(next);
    const res = await apiFetch(`${getApiBase()}/api/hardware/profile`, {
      method: "PUT",
      headers: launcherApiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({
        ...profile,
        deviceId: getRemoteDeviceId(),
        deviceName: getRemoteDeviceName(),
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(data?.error || `HTTP ${res.status}`);
    }
    const current = loadSettings();
    if (current.launcherToken !== settings.launcherToken || current.gamesDir !== settings.gamesDir) {
      return { success: false, skipped: true };
    }
    saveSettings({
      ...current,
      hardwareProfileSyncedAt: new Date().toISOString(),
      ...(account ? { hardwareProfileSyncedFor: account } : {}),
    });
    // Every cached "will this run" answer was for the previous profile.
    hardwareCompatCache.clear();
    if (!quiet) {
      notifyAccount({
        connected: true,
        message: "Hardware profile synced.",
      });
    }
    return { success: true, profile: data?.profile || profile };
  } catch (err) {
    return { error: err.message };
  }
}

/**
 * Hardware detection, memoised for an hour.
 *
 * collectHardwareProfile enumerates CPU, GPU and memory through
 * systeminformation, which takes long enough to be visible. Every render of a
 * view that shows the profile was re-running it from scratch, so the panel
 * flipped between "loading" and a result as the user moved around — detecting,
 * repeatedly and at cost, facts that do not change while the app is open.
 *
 * An hour is arbitrary but far longer than any session's worth of re-renders
 * and far shorter than a hardware change matters over. "Sync now" forces a
 * fresh read, which is the one moment the user is actually asking to re-detect.
 *
 * In memory rather than on disk on purpose: a restart is a free way to pick up
 * a genuinely new GPU, and the settings file already stores the last profile
 * that was synced to the account.
 */
const HARDWARE_PROFILE_TTL_MS = 60 * 60 * 1000;
let _hardwareProfile = null;
let _hardwareProfileAt = 0;
let _hardwareProfileRoot;

async function cachedHardwareProfile({ force = false } = {}) {
  const now = Date.now();
  const root = gamesRoot();
  if (!force && _hardwareProfileRoot === root && _hardwareProfile && now - _hardwareProfileAt < HARDWARE_PROFILE_TTL_MS) {
    return _hardwareProfile;
  }
  const profile = await collectHardwareProfile();
  if (root !== gamesRoot()) return cachedHardwareProfile();
  _hardwareProfileRoot = root;
  _hardwareProfile = profile;
  _hardwareProfileAt = Date.now();
  return profile;
}

ipcMain.handle("get-hardware-profile", async (_event, opts = {}) => {
  try {
    await hardwareSyncPending;
    const settings = loadSettings();
    // The stored profile is the answer; scanning is for Resync or a PC that
    // has never been scanned.
    const profile =
      !opts?.force && settings.hardwareProfile && !profileFolderChanged(settings)
        ? settings.hardwareProfile
        : await cachedHardwareProfile({ force: Boolean(opts?.force) });
    return {
      profile,
      cached: profileFolderChanged(settings) ? null : settings.hardwareProfile || null,
      syncedAt: profileFolderChanged(settings) ? null : settings.hardwareProfileSyncedAt || null,
    };
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("sync-hardware-profile", async () => syncHardwareProfile({ quiet: false, force: true }));

/**
 * "Will this run" answers, per game/edition/mods, for the current profile.
 * The answer only changes when the profile or the game's requirements do, so
 * a page revisit should not cost a server round trip. Cleared on resync;
 * entries also expire so requirement edits in the CMS show up within a session.
 */
const HARDWARE_COMPAT_TTL_MS = 30 * 60 * 1000;
const hardwareCompatCache = new Map();

ipcMain.handle("get-catalog-ratings", async (_event, mode) => {
  if (mode !== "games" && mode !== "editions") return null;
  await hardwareSyncPending;
  if (!loadSettings().launcherToken) return { hasProfile: false };
  const params = new URLSearchParams({ mode, deviceId: getRemoteDeviceId() });
  const response = await apiFetch(`${getApiBase()}/api/hardware/catalog?${params}`, {
    headers: launcherApiHeaders(),
  });
  return response.ok ? response.json() : null;
});

ipcMain.handle("get-hardware-compatibility", async (_event, gameSlug, opts = {}) => {
  try {
    await hardwareSyncPending;
    const settings = loadSettings();
    if (!settings.launcherToken) {
      return { hasProfile: false, result: null, signedIn: false };
    }
    const cacheKey = JSON.stringify([
      String(gameSlug || ""),
      opts?.editionSlug || "",
      Array.isArray(opts?.modSlugs) ? opts.modSlugs : [],
      settings.hardwareProfileSyncedAt || "",
    ]);
    const hit = hardwareCompatCache.get(cacheKey);
    if (hit && Date.now() - hit.at < HARDWARE_COMPAT_TTL_MS) return hit.value;
    const params = new URLSearchParams({ gameSlug: String(gameSlug || "") });
    // This PC's own profile — the server falls back to the account's most
    // recent one if this device has never synced.
    params.set("deviceId", getRemoteDeviceId());
    if (opts?.editionSlug) params.set("editionSlug", String(opts.editionSlug));
    if (Array.isArray(opts?.modSlugs) && opts.modSlugs.length) {
      params.set("modSlugs", opts.modSlugs.join(","));
    }
    const res = await apiFetch(`${getApiBase()}/api/hardware/compatibility?${params}`, {
      headers: launcherApiHeaders(),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return { error: data?.error || `HTTP ${res.status}`, hasProfile: false, result: null };
    }
    const value = {
      hasProfile: Boolean(data?.hasProfile),
      result: data?.result ?? null,
      signedIn: true,
    };
    // Only a real answer is worth keeping; "no profile yet" should re-ask.
    if (value.hasProfile) hardwareCompatCache.set(cacheKey, { at: Date.now(), value });
    return value;
  } catch (err) {
    return { error: err.message, hasProfile: false, result: null };
  }
});

ipcMain.handle("get-appear-offline", async () => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/presence/visibility`, {
      headers: launcherApiHeaders(),
    });
    if (!res.ok) throw new Error("Failed to load visibility");
    return await res.json();
  } catch (err) {
    return { error: err.message, appearOffline: false };
  }
});

ipcMain.handle("set-appear-offline", async (_event, appearOffline) => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/presence/visibility`, {
      method: "PATCH",
      headers: launcherApiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ appearOffline: Boolean(appearOffline) }),
    });
    if (!res.ok) throw new Error("Failed to update visibility");
    void updateDiscordProfile(discordGame.slug);
    return await res.json();
  } catch (err) {
    return { error: err.message };
  }
});

/*
 * The other three activity-privacy switches the site's Friends page exposes.
 * `get-appear-offline` already returns all four values, so only the write side
 * was missing. Keys are allow-listed because the route 400s on an empty patch.
 */
const VISIBILITY_KEYS = [
  "appearOffline",
  "hideActivityFromFriends",
  "allowPlayInvites",
  "notifyFriendActivity",
  "findableByGames",
  "showNameOnDiscord",
];

ipcMain.handle("set-presence-visibility", async (_event, patch = {}) => {
  try {
    const body = {};
    for (const key of VISIBILITY_KEYS) {
      if (patch[key] !== undefined) body[key] = Boolean(patch[key]);
    }
    if (Object.keys(body).length === 0) return { error: "No fields to update" };
    const saved = await launcherJson("/api/presence/visibility", { method: "PATCH", body });
    void updateDiscordProfile(discordGame.slug);
    return saved;
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("get-lfg", async () => {
  try {
    return await launcherJson("/api/play-together");
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("get-looking-to-party-count", async () => {
  try {
    return await launcherJson("/api/presence/lfg/count");
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("set-lfg", async (_event, enabled, gameSlugOrSlugs) => {
  try {
    const isArray = Array.isArray(gameSlugOrSlugs);
    const gameSlugs = isArray
      ? gameSlugOrSlugs
      : gameSlugOrSlugs
      ? [gameSlugOrSlugs]
      : [];
    const gameSlug = gameSlugs[0] || null;
    return await launcherJson("/api/presence/lfg", {
      method: "POST",
      body: {
        enabled: Boolean(enabled),
        gameSlug: enabled ? gameSlug : null,
        gameSlugs: enabled ? gameSlugs : [],
      },
    });
  } catch (err) {
    return { error: err.message };
  }
});

let presenceSessionId = null;
let presenceTimer = null;
let presenceRetryTimer = null;

// A handoff can only open an existing page after confirmation in this window.
// Never allow a web request to supply a command, URL, file or executable.
const receiverEnabled = require("./services/preview").redesign;
function receiverHeaders() {
  return receiverEnabled ? { "x-playbound-receiver": "1",
    "user-agent": "playbound-launcher/" + app.getVersion() + " (" +
      (process.platform === "win32" ? "windows" : process.platform === "darwin" ? "macos" : "linux") + ")" } : {};
}
function receiverBody(body) {
  return receiverEnabled ? { ...body, receiverName: String(getRemoteDeviceName()).trim().slice(0,64) || "My PC" } : body;
}
function pushTransfer(id) {
  afterUiReady(() => {
    if (win && !win.isDestroyed()) win.webContents.send("pc-transfer",id);
  });
}
function handlePresenceReply(data, sentSession) {
  if (sentSession !== presenceSessionId) return;
  if (data.sessionId) presenceSessionId = data.sessionId;
  if (!receiverEnabled) return;
  if (data.renewSession) {
    presenceSessionId = null;
    schedulePresenceRetry();
  }
  pushTransfer(data.transferId || null);
}
ipcMain.handle("install-on-device", async (event, action, data) => {
  if (!receiverEnabled || !win || win.isDestroyed() || event.sender !== win.webContents ||
      !presenceSessionId || !["devices","send","cancel"].includes(action)) return {error:"Sign in to PlayBound first."};
  const senderSession = presenceSessionId;
  const body = {action};
  if (action !== "devices") body.device = data?.device;
  if (action === "cancel") body.id = data?.id;
  if (action === "send") body.target = {intent:"install",gameSlug:data?.gameSlug,editionSlug:data?.editionSlug};
  try {
    const result = await launcherJson("/api/launcher/transfer", {method:"POST",body,senderSession,timeoutMs:8000});
    return senderSession === presenceSessionId ? result : {error:"Account changed."};
  } catch (error) { return {error:error.message || "Could not reach PlayBound."}; }
});
ipcMain.handle("pc-transfer-response", async (event, id, action) => {
  if (!receiverEnabled || !win || win.isDestroyed() || event.sender !== win.webContents ||
      !presenceSessionId || !/^[a-f0-9-]{36}$/.test(id) ||
      !["receive","accept","opened","fail","dismiss"].includes(action)) return {error:"Request unavailable."};
  const sessionId = presenceSessionId;
  try {
    const result = await launcherJson("/api/launcher/transfer", { method:"POST", body:{ id, action, sessionId } });
    return sessionId === presenceSessionId ? result : {error:"Account changed."};
  } catch { return { error: "Could not reach PlayBound." }; }
});

// The main timer and the renderer both run during startup. Serialize them
// so the renderer refreshes the same launcher session, including on sign-in.
let presenceChain = Promise.resolve();
let presenceGeneration = 0;
function postLauncherPresence(fields) {
  const generation = presenceGeneration;
  const send = async () => {
    if (generation !== presenceGeneration) return;
    const sessionId = presenceSessionId;
    const path = sessionId ? "/api/presence/heartbeat" : "/api/presence/start";
    const res = await apiFetch(getApiBase()+path, {
      method: "POST",
      headers: launcherApiHeaders({ "content-type": "application/json", ...receiverHeaders() }),
      body: JSON.stringify(receiverBody({ ...fields, sessionId })),
    });
    if (!res.ok) throw new Error("Presence unavailable (" + res.status + ")");
    const data = await res.json();
    if (generation === presenceGeneration) handlePresenceReply(data, sessionId);
  };
  const next = presenceChain.then(send);
  presenceChain = next.catch(() => {});
  return next;
}

function schedulePresenceRetry() {
  if (presenceRetryTimer) return;
  presenceRetryTimer = setTimeout(() => {
    presenceRetryTimer = null;
    void beatLauncherPresence();
  }, 15_000);
}

/*
 * The game on the player's Discord profile. It follows the same switches as
 * their PlayBound activity, and shows nothing until those are known.
 */
const discordProfile = createDiscordProfile();
const discordGame = { slug: null, startedAt: 0 };
let discordClientId = null;
let discordUpdate = 0;
async function updateDiscordProfile(slug) {
  const update = ++discordUpdate;
  if (slug !== discordGame.slug) Object.assign(discordGame, { slug: slug || null, startedAt: Date.now() });
  const settings = loadSettings();
  const entry = slug ? catalogEntry(slug) : null;
  const base = { siteUrl: getApiBase(), startedAt: discordGame.startedAt, party: null };
  if (!settings.launcherToken || settings.discordProfile === false || !activityFor(entry, base) || !isDiscordInstalled()) {
    return discordProfile.show(null);
  }
  try {
    const [visibility, account, mine] = await Promise.all([
      launcherJson("/api/presence/visibility"),
      discordClientId ? null : launcherJson("/api/account/discord"),
      launcherJson("/api/parties?discoverable=0").catch(() => null),
    ]);
    if (update !== discordUpdate) return false;
    discordClientId = discordClientId || account?.clientId || null;
    if (visibility.appearOffline || visibility.hideActivityFromFriends) return discordProfile.show(null);
    const party = mine?.myParties?.find((row) => row.gameSlug === slug);
    return discordProfile.show(activityFor(entry, {
      ...base, party: party ? { id: party.id, size: party.members.length, max: party.maxSize } : null,
    }), discordClientId);
  } catch {
    return update === discordUpdate && discordProfile.show(null);
  }
}

async function beatLauncherPresence() {
  const settings = loadSettings();
  if (!settings.launcherToken) return;
  const playingSlug = (await presenceGame(activeLaunches)) || storePresence.current() || browserGames.playing();
  void updateDiscordProfile(playingSlug);
  const installingSlug = activeInstallTask?.slug || null;
  const body = {
    status: playingSlug ? "playing" : installingSlug ? "installing" : "online",
    page: "/launcher",
    gameId: playingSlug || installingSlug,
  };
  try {
    await postLauncherPresence(body);
  } catch (err) {
    console.warn("[presence] beat error:", err instanceof Error ? err.message : err);
    schedulePresenceRetry();
  }
}

function startLauncherPresenceLoop(immediate = true) {
  if (!presenceTimer) {
    presenceTimer = setInterval(() => void beatLauncherPresence(), 60_000);
  }
  if (immediate) void beatLauncherPresence();
}

function stopLauncherPresenceLoop() {
  discordUpdate++;
  discordProfile.clear();
  presenceGeneration++;
  presenceChain = Promise.resolve();
  if (presenceTimer) {
    clearInterval(presenceTimer);
    presenceTimer = null;
  }
  if (presenceRetryTimer) {
    clearTimeout(presenceRetryTimer);
    presenceRetryTimer = null;
  }
  const settings = loadSettings();
  if (settings.launcherToken && presenceSessionId) {
    void apiFetch(`${getApiBase()}/api/presence/end`, {
      method: "POST",
      headers: launcherApiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ sessionId: presenceSessionId }),
    }).catch(() => {});
  }
  presenceSessionId = null;
  if (receiverEnabled) pushTransfer(null);
}

ipcMain.handle("get-playing-game", () => playingGameSlug());

ipcMain.handle("presence-heartbeat", async (_event, payload = {}) => {
  try {
    const playingSlug = (await presenceGame(activeLaunches)) || storePresence.current() || browserGames.playing();
    void updateDiscordProfile(playingSlug);
    const reported = payload.gameId && (catalogEntry(payload.gameId)?.gogPresenceId || clientTargets(payload.gameId, catalogEntry(payload.gameId)?.gameplayClients)) && payload.status === "playing"
      ? { ...payload, gameId: playingSlug, status: playingSlug ? "playing" : "online" } : payload;
    const body = {
      ...presenceFields(reported, playingSlug),
      ...(browserGames.playing() && !payload.gameId ? {status:"playing", gameId:playingSlug} : {}),
      page: payload.page || "/launcher",
    };
    await postLauncherPresence(body);
    startLauncherPresenceLoop(false);
    return { ok: true, sessionId: presenceSessionId };
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("remove-friend", async (_event, friendId) => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/friends/remove`, {
      method: "POST",
      headers: launcherApiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ friendId })
    });
    if (!res.ok) throw new Error("Failed to remove friend");
    return await res.json();
  } catch (err) {
    return { error: err.message };
  }
});
ipcMain.handle("search-users", async (_event, query) => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/friends/search?q=${encodeURIComponent(query)}`, { headers: launcherApiHeaders() });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new Error(data?.error || "Failed to search users");
    }
    return resolvePlayerPictures(await res.json());
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("discover-players", async (_event, params) => {
  try {
    const query = new URLSearchParams(params).toString();
    const res = await apiFetch(`${getApiBase()}/api/friends/discover?${query}`, { headers: launcherApiHeaders() });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new Error(data?.error || "Failed to discover players");
    }
    return resolvePlayerPictures(await res.json());
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("send-friend-request", async (_event, targetUserId, shareStats) => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/friends/request`, {
      method: "POST",
      headers: launcherApiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ targetUserId, shareStats: shareStats === true })
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new Error(data?.error || "Failed to send request");
    }
    return await res.json();
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("invite-friend-by-email", async (_event, email) => {
  try {
    const res = await apiFetch(`${getApiBase()}/api/friends/invite`, {
      method: "POST",
      headers: launcherApiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ email })
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(data?.error || "Failed to send invite");
    }
    return data;
  } catch (err) {
    return { error: err.message };
  }
});
// ----------------------------
ipcMain.handle("get-recently-played", () => listRecentlyPlayed());
ipcMain.handle("get-game-detail", async (_event, slug) => {
  // The live catalog already supplies external entries as well as installers.
  // Only resolve a missing recipe, in parallel with the editorial request.
  const entryPromise = catalogEntry(slug)
    ? Promise.resolve(catalogEntry(slug))
    : ensureCatalogEntry(slug);

  let rich = null;
  try {
    const res = await apiFetch(`${getApiBase()}/api/launcher/games/${encodeURIComponent(slug)}`, {
      headers: catalogReadHeaders(),
    });
    if (res.ok) rich = await res.json();
    else console.warn(`[detail] ${slug}: game details returned HTTP ${res.status}`);
  } catch (err) {
    console.warn(`[detail] ${slug}: game details failed:`, err?.message || err);
  }
  /*
   * Without these details the page silently loses its Mods/Tables tab, so an
   * admin's signed-in request that fails gets one retry as a public request.
   */
  if (!rich && linkedCanUseAdminChannel) {
    try {
      const res = await apiFetch(`${getApiBase()}/api/launcher/games/${encodeURIComponent(slug)}`, {
        headers: { "user-agent": "playbound-launcher", accept: "application/json" },
      });
      if (res.ok) rich = await res.json();
    } catch {
      /* offline */
    }
  }
  let entry = (await entryPromise) || catalogEntry(slug);

  /*
   * Paid Master Copies often have no PlayBound installer, so they never land
   * in the bundled catalog. The live catalog lists them as external; if that
   * refresh has not run yet, still open the page from the detail payload.
   */
  if (!entry && rich?.slug) {
    entry = {
      slug: rich.slug,
      title: rich.title || slug,
      blurb: rich.blurb || "",
      kind: "external",
      url: rich.website || null,
      art: Array.isArray(rich.art) ? rich.art : ["#312e81", "#a78bfa"],
      coverImage: rich.coverImage || null,
      genres: Array.isArray(rich.genres) ? rich.genres : [],
      tags: Array.isArray(rich.tags) ? rich.tags : [],
      platforms: Array.isArray(rich.platforms) ? rich.platforms : [],
    };
  }
  if (!entry) return null;
  const state = loadState();
  const info = syncGameInstallSummary(ensureGameInstallRecord(state[slug]));
  const editionsInstalled = installedEditionsPayload(slug);

  const modsBag = state.__mods__ && typeof state.__mods__ === "object" ? state.__mods__ : {};
  const mods = Array.isArray(rich?.mods)
    ? rich.mods.map((m) => ({
        ...m,
        installed: Boolean(modsBag[m.slug]),
        installedPath: modsBag[m.slug]?.dir || null,
        loadsWithBaseGame: jk2.loadsWithGame(m.slug),
        ...jk2.packState(m.slug, modsBag[m.slug]),
        ...openMwPacks.describe(info, modsBag[m.slug], m.slug),
      }))
    : [];

  return {
    ...entry,
    ...(rich || {}),
    slug: entry.slug,
    addons: require("./services/installAddons").availableAddons(entry),
    title: rich?.title || entry.title,
    blurb: rich?.blurb || entry.blurb,
    description: rich?.description || entry.blurb || "",
    longDescription: rich?.longDescription || null,
    controls: resolveControlsForGame(slug, { ...entry, ...rich }),
    features: Array.isArray(rich?.features) ? rich.features : [],
    genres: Array.isArray(rich?.genres) ? rich.genres : entry.genres || [],
    tags: Array.isArray(rich?.tags) ? rich.tags : entry.tags || [],
    screenshots: (Array.isArray(rich?.screenshots) ? rich.screenshots : [])
      .map((src) => resolveMediaUrl(src))
      .filter(Boolean),
    systemRequirements: rich?.systemRequirements || null,
    faq: Array.isArray(rich?.faq) ? rich.faq : [],
    videos: Array.isArray(rich?.videos) ? rich.videos : [],
    website: rich?.website || entry.url || null,
    githubRepo: rich?.githubRepo || null,
    platforms: Array.isArray(rich?.platforms)
      ? rich.platforms
      : Array.isArray(entry.platforms)
        ? entry.platforms
        : [],
    browserPlayable: Boolean(rich?.browserPlayable ?? entry.browserPlayable),
    browserPlayUrl: browserPlayUrl(entry),
    steamDeck: Boolean(rich?.steamDeck ?? entry.steamDeck),
    coverImage: resolveMediaUrl(rich?.coverImage || entry.coverImage) || null,
    approxSize: rich?.approxSize || entry.approxSize || "",
    multiplayer: Boolean(rich?.multiplayer ?? entry.multiplayer),
    mods,
    masterCopy: Boolean(rich?.masterCopy),
    commerce: rich?.commerce || null,
    unlocks: rich?.unlocks || { games: [], editions: [], mods: [] },
    multiPassExclusive: Boolean(entry.multiPassExclusive || rich?.multiPassExclusive),
    accessTier: rich?.accessTier || entry.accessTier,
    partyRequirements: rich?.partyRequirements ?? entry.partyRequirements,
    priceSource: rich?.priceSource || entry.priceSource,
    fromPriceCents: rich?.fromPriceCents ?? entry.fromPriceCents ?? null,
    installed:
      editionsInstalled.some((e) => e.exe) || Boolean(playableExePath(info)),
    installedPath: info?.dir || null,
    version: info?.version || null,
    installedEditionSlug: info?.editionSlug || null,
    installedEditionName: info?.editionName || null,
    installedEditions: editionsInstalled,
    isInstallerKind:
      entry.kind === "github-installer" || entry.kind === "direct-installer",
    pendingInstaller: Boolean(info?.pending && !(info.version === "external" && browserPlayUrl(entry) &&
      (!info.editionSlug || info.editionSlug === DEFAULT_EDITION_SLUG))) || getPendingInstaller()?.slug === slug,
    scanning: Boolean(info?.pending && info?.scanning),
  };
});

ipcMain.handle("get-mod-detail", async (_event, slug) => {
  let rich = null;
  try {
    const res = await apiFetch(`${getApiBase()}/api/launcher/mods/${encodeURIComponent(slug)}`, {
      headers: launcherApiHeaders(),
    });
    if (res.ok) rich = await res.json();
  } catch {
    /* offline */
  }
  if (!rich) return null;

  const state = loadState();
  const modsBag = state.__mods__ && typeof state.__mods__ === "object" ? state.__mods__ : {};
  const info = modsBag[slug];

  return {
    ...rich,
    coverImage: resolveMediaUrl(rich.coverImage) || null,
    screenshots: (Array.isArray(rich.screenshots) ? rich.screenshots : [])
      .map((src) => resolveMediaUrl(src))
      .filter(Boolean),
    baseGame: rich.baseGame
      ? {
          ...rich.baseGame,
          coverImage: resolveMediaUrl(rich.baseGame.coverImage) || null,
        }
      : null,
    installed: Boolean(info),
    installedPath: info?.dir || null,
    version: info?.version || null,
    loadsWithBaseGame: jk2.loadsWithGame(slug),
      ...jk2.packState(slug, info),
      ...(info?.openmw ? openMwPacks.describe(ensureGameInstallRecord(state[info.baseGameSlug]), info, slug) : {}),
  };
});

function setupAutoUpdater() {
  if (!app.isPackaged) return;
  const autoUpdater = getAutoUpdater();
  if (!autoUpdater) {
    console.warn("electron-updater unavailable");
    return;
  }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  if (process.platform === "win32") {
    // The NSIS uninstaller closes the running launcher before removing files.
    // Don't let a downloaded update reinstall it as a side effect of quitting.
    app.once("before-quit", () => {
      if (fs.existsSync(path.join(path.dirname(process.execPath), ".pb-removing"))) {
        autoUpdater.autoInstallOnAppQuit = false;
      }
    });
  }
  // Blob hosts + stale local blockmaps make NSIS delta updates flaky; always pull full Setup.
  autoUpdater.disableDifferentialDownload = true;
  autoUpdater.disableWebInstaller = true;
  autoUpdater.setFeedURL({ provider: "generic", url: UPDATER_FEED_URL });
  applyUpdaterChannel();

  const emit = (payload) => {
    if (win && !win.isDestroyed()) win.webContents.send("update-status", payload);
  };
  openingUpdater = openingUpdates({
    async check() {
      telemetry.note("launcher_check");
      await refreshAdminUpdateChannel();
      applyUpdaterChannel();
      await checkWithHandledDownload(autoUpdater);
      telemetry.note("launcher_check_complete");
    },
    busy: () => Boolean(isAppQuitting || !win || win.isDestroyed() || !win.isVisible() ||
      activeInstallTask || installQueue.length || modQueueJobs.size || activeLaunches.size ||
      storePresence.current() || experience.playing() || friendsPopoutOpen() || signInWindow.isOpen() || autoUpdateRunning),
    mayInstall: version => loadSettings().automaticRestartAttempt !== version,
    install(version, automatic) {
      if (automatic) saveSettings({...loadSettings(),automaticRestartAttempt:version});
      telemetry.note("launcher_restart");
      autoUpdater.quitAndInstall(automatic,true);
    },
    onError: err => console.warn("update check failed:",safeUpdateError(err)),
  });
  let reportedUpdateError = null;

  autoUpdater.on("checking-for-update", () => emit({ phase: "checking" }));
  autoUpdater.on("update-available", (info) => {
    openingUpdater.reset();
    pendingUpdate = info;
    // A stale feed must never offer an older unsigned installer as an update.
    if (compareVersions(info.version, app.getVersion()) <= 0) {
      autoUpdater.autoDownload = false;
      pendingUpdate = null;
      emit({ phase: "none", version: app.getVersion(), channel: getEffectiveUpdateChannel() });
      return;
    }
    /*
     * Downloading is decided per offered version, not once at startup: a
     * version that has already failed verification too many times must not be
     * fetched again, while a newer one still gets its normal automatic path.
     */
    const mac = macManualUpdate(process.platform,info);
    if (mac) {
      autoUpdater.autoDownload = false;
      emit({ phase:"manual", version:info.version, channel:getEffectiveUpdateChannel(), ...mac });
      return;
    }
    if (updateBreakerTripped(info.version)) {
      autoUpdater.autoDownload = false;
      emit({
        phase: "manual",
        version: info.version,
        channel: getEffectiveUpdateChannel(),
        downloadUrl: MANUAL_DOWNLOAD_URL,
        message: manualDownloadMessage(info.version),
      });
      return;
    }
    autoUpdater.autoDownload = true;
    openingUpdater.offered(info.version,getEffectiveUpdateChannel());
    emit({
      phase: "available",
      version: info.version,
      channel: getEffectiveUpdateChannel(),
    });
  });
  autoUpdater.on("update-not-available", () =>
    emit({
      phase: "none",
      version: app.getVersion(),
      channel: getEffectiveUpdateChannel(),
    })
  );
  autoUpdater.on("download-progress", (p) =>
    emit({ phase: "downloading", percent: Math.round(p.percent || 0) })
  );
  autoUpdater.on("update-downloaded", (info) => {
    telemetry.note("launcher_update_downloaded");
    pendingUpdate = info;
    reportedUpdateError = null;
    // A download that verified is the definition of recovery — forget the past.
    clearUpdateFailures();
    emit({
      phase: "ready",
      automatic: openingUpdater.verified(info.version,getEffectiveUpdateChannel()),
      version: info.version,
      channel: getEffectiveUpdateChannel(),
    });
  });
  autoUpdater.on("error", (err) => {
    openingUpdater.reset();
    const message = safeUpdateError(err);
    const errorKey = `${pendingUpdate?.version || "check"}:${message}`;
    // The player's network, proxy or VPN refusing the connection is not a
    // launcher fault; report it under its own code so it stays out of the
    // failure queue, and tell the player what actually happened.
    const offline = isUpdateNetworkError(message);
    if (reportedUpdateError !== errorKey) {
      reportedUpdateError = errorKey;
      void telemetry.error({ code: offline ? "LAUNCHER_UPDATE_OFFLINE" : "LAUNCHER_UPDATE_FAILED", phase: "launcher_update", message });
    }
    if (offline) {
      emit({ phase: "error", message: "Couldn't reach the PlayBound update server. Your connection, proxy or VPN blocked it; PlayBound will try again next time it starts." });
      return;
    }
    if (!isCacheCorruptionError(message)) {
      emit({ phase: "error", message });
      return;
    }

    const version = pendingUpdate?.version || null;
    const failures = recordUpdateFailure(version);
    void clearStaleUpdaterCache(message);

    if (version && failures >= UPDATE_FAILURE_LIMIT) {
      autoUpdater.autoDownload = false;
      console.warn(
        `[updater] ${version} failed verification ${failures}x — stopping automatic retries.`
      );
      emit({
        phase: "manual",
        version,
        channel: getEffectiveUpdateChannel(),
        downloadUrl: MANUAL_DOWNLOAD_URL,
        message: manualDownloadMessage(version),
      });
      return;
    }
    emit({ phase: "error", message });
  });

  openingUpdater.start();
}

/* ── window ────────────────────────────────────────────────── */

function friendsPopoutOpen() {
  return Boolean(friendsWin && !friendsWin.isDestroyed());
}

/** Everything needed to host this game locally, or why we cannot. */
function localDedicatedServerFor(slug, editionSlug = null) {
  const remote = catalogEntry(slug) || null;
  const bundled = bundledCatalog.find((e) => e.slug === slug) || null;
  const entry = remote || bundled || null;
  const hostLaunch =
    (remote?.hostLaunch?.argsTemplate?.length || remote?.hostLaunch?.configFile)
      ? remote.hostLaunch
      : (bundled?.hostLaunch || remote?.hostLaunch || null);
  if (!hostLaunch?.argsTemplate?.length && !hostLaunch?.configFile) {
    return { ok: false, reason: `PlayBound has no server template for ${entry?.title || slug}.` };
  }
  const game = ensureGameInstallRecord(loadState()[slug]);
  // HX ships its dedicated binary inside the isolated co-op edition, not the
  // original Deus Ex install. Party reconciliation does not carry an edition.
  const installedEdition = editionSlug
    ? game?.editions?.[editionSlug]
    : slug === "deus-ex-goty-edition"
      ? game?.editions?.["hx-coop"] || game?.editions?.["playbound-hx-coop"]
      : null;
  let gameDir = installedEdition?.dir || game?.dir;
  if (slug === "arma-cold-war-assault-remastered") {
    try {
      const cwr = require('./services/armaCwr');
      gameDir = cwr.remasteredRoot(cwr.editionInstall(game, editionSlug));
    }
    catch (error) { return { ok: false, reason: error.message }; }
  }
  const exe = resolveLocalServerBinary(gameDir, hostLaunch);
  if (!exe) {
    return {
      ok: false,
      reason: `${entry?.title || slug} does not ship ${hostLaunch.binaryHint} in this install.`,
    };
  }
  return { ok: true, exe, cwd: slug === "deus-ex-goty-edition" ? path.dirname(exe) : gameDir || path.dirname(exe), hostLaunch, entry };
}

/**
 * Bring this machine's server in line with what the party asked for.
 *
 * Reconciliation rather than commands: the platform writes desired state and a
 * revision, and this decides how to reach it. There is no way to tell a
 * dedicated server that took its configuration on the command line to use a
 * different one, so the process is the unit of change — a revision behind
 * means respawn.
 */
async function reconcileSelfHostServer(partyId) {
  let desired;
  try {
    desired = await launcherJson(`/api/parties/${encodeURIComponent(partyId)}/self-host-server`);
  } catch (err) {
    console.warn(`[self-host] could not read desired state: ${err.message}`);
    return;
  }
  if (!desired || desired.error) return;

  if (!desired.shouldRun) {
    // The party ended or moved off self-hosting. Stopping is part of the loop,
    // not a special case — a server left running keeps a port and a room alive
    // that nothing points at any more.
    if (localServers.stop(partyId)) {
      void reportSelfHostState(partyId, { ready: false });
    }
    stopSelfHostReconciler(partyId);
    return;
  }

  const current = localServers.get(partyId);
  if (current && current.revision >= Number(desired.desiredRevision || 0)) return;

  const slug = String(desired.gameSlug || "");
  const resolved = localDedicatedServerFor(slug, desired.editionSlug);
  if (!resolved.ok) {
    void reportSelfHostState(partyId, {
      appliedRevision: Number(desired.desiredRevision || 0),
      ready: false,
      error: resolved.reason,
    });
    stopSelfHostReconciler(partyId);
    return;
  }
  const { exe, cwd, hostLaunch } = resolved;
  const port = Number(hostLaunch?.port) || defaultGamePort(slug) || 0;

  const activePlayerName = await getActivePlayerName();
  const serverName = desired.serverName || (activePlayerName ? `${activePlayerName}'s Server` : "PlayBound Server");
  const tes3mpLogin =
    slug === "morrowind" ? readTes3mpClientName(cwd) || activePlayerName : activePlayerName;

  const result = localServers.start(partyId, {
    exe,
    cwd,
    hostLaunch,
    port,
    settings: desired.settings || {},
    edition: desired.editionSlug,
    modSlugs: desired.modSlugs || [],
    revision: Number(desired.desiredRevision || 0),
    serverName,
    adminNames: tes3mpLogin ? [tes3mpLogin] : [],
  });

  if (result.error) {
    void reportSelfHostState(partyId, {
      appliedRevision: Number(desired.desiredRevision || 0),
      ready: false,
      error: result.error,
    });
    return;
  }

  /*
   * Reported ready only once the port answers. A spawned process is not a
   * server — the same reason the old menu-driven path probed rather than
   * trusting the click.
   */
  const listening = slug === "arma-cold-war-assault-remastered"
    ? await require('./services/armaCwrServer').waitForLocalCwr(port, () => {
      const current = localServers.get(partyId);
      return Boolean(current && current.child.exitCode == null && current.child.signalCode == null);
    })
    : hostLaunch?.protocol === "udp"
    ? await new Promise((resolve) =>
        setTimeout(() => resolve(localServers.get(partyId)?.child?.exitCode == null), 1500)
      )
    : await waitForLocalListener(port, 20_000);
  void reportSelfHostState(partyId, {
    appliedRevision: Number(desired.desiredRevision || 0),
    ready: listening,
    port,
    error: listening ? null : "The server did not start listening.",
  });
}

/** Poll while this launcher is the host. Cheap, and only on the leader's machine. */
function startSelfHostReconciler(partyId) {
  if (selfHostReconcilers.has(String(partyId))) return;
  const timer = setInterval(() => void reconcileSelfHostServer(partyId), 5000);
  selfHostReconcilers.set(String(partyId), timer);
  void reconcileSelfHostServer(partyId);
}

function stopSelfHostReconciler(partyId) {
  const timer = selfHostReconcilers.get(String(partyId));
  if (!timer) return;
  clearInterval(timer);
  selfHostReconcilers.delete(String(partyId));
}

ipcMain.handle("start-self-host-server", async (_event, partyId, slug, opts) => {
  if (!partyId) return { ok: false, reason: "No party" };
  /*
   * Answered before anything starts, so the renderer can fall back to the
   * menu-hosted path immediately instead of watching a reconciler fail.
   */
  const resolved = localDedicatedServerFor(String(slug || ""), opts?.editionSlug ? String(opts.editionSlug) : null);
  if (!resolved.ok) return { ok: false, reason: resolved.reason };
  startSelfHostReconciler(partyId);
  const port = Number(resolved.hostLaunch?.port) || defaultGamePort(slug) || 0;
  // A leader who joins their own server must not dial it before it listens.
  if (opts?.waitForListener && !(await waitForLocalListener(port, 30_000))) {
    return { ok: false, reason: "The server on this PC did not start. Try Join Game again." };
  }
  return { ok: true, port };
});
ipcMain.handle("stop-self-host-server", (_event, partyId) => {
  localServers.stop(partyId);
  stopSelfHostReconciler(partyId);
  return { ok: true };
});

/* ── in-game overlay ───────────────────────────────────────── */

let overlayWin = null;

/**
 * Deliberately not Shift+Tab.
 *
 * Steam owns that chord in most players' hands, and a launcher that steals it
 * either does nothing (Steam grabbed it first) or does the wrong thing to
 * someone reaching for the Steam overlay. Ctrl+P is easy to associate with
 * PlayBound and does not collide with another launcher action.
 */
const DEFAULT_OVERLAY_SHORTCUT = "CommandOrControl+P";
const LEGACY_OVERLAY_SHORTCUT = "CommandOrControl+`";

function overlayShortcut() {
  const configured = String(loadSettings().overlayShortcut || "").trim();
  // An old default may have been persisted by the settings screen. Treat it
  // as a default during the upgrade; any other custom accelerator is kept.
  return !configured || configured === LEGACY_OVERLAY_SHORTCUT
    ? DEFAULT_OVERLAY_SHORTCUT
    : configured;
}

/**
 * An independent always-on-top window, not an injected one.
 *
 * A Steam-style injected overlay draws inside the game by hooking its graphics
 * API, which buys exclusive fullscreen at the cost of per-game breakage,
 * crashes and anti-cheat exposure. This covers borderless and windowed games —
 * most of the catalog — with no code in the game's process at all. See
 * docs/server-control.md.
 */
function createOverlayWindow() {
  if (overlayWin && !overlayWin.isDestroyed()) return overlayWin;

  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  overlayWin = new BrowserWindow({
    width: 420,
    height: Math.min(620, height - 80),
    x: Math.max(0, width - 460),
    y: 60,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    // Off the taskbar and the alt-tab list: this is a heads-up display, not a
    // window someone should have to manage.
    skipTaskbar: true,
    alwaysOnTop: true,
    fullscreenable: false,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      additionalArguments: require("./services/preview").rendererArguments,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // Above fullscreen windows on macOS too, where "always on top" alone is not.
  overlayWin.setAlwaysOnTop(true, "screen-saver");
  overlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWin.loadFile(path.join(__dirname, "renderer", "overlay.html"));
  overlayWin.on("hide", () => overlayWin?.webContents.send("overlay-hidden"));
  overlayWin.on("closed", () => {
    overlayWin = null;
  });
  return overlayWin;
}

function hideOverlay() {
  if (overlayWin && !overlayWin.isDestroyed() && overlayWin.isVisible()) {
    overlayWin.hide();
  }
  return { ok: true };
}

function toggleOverlay() {
  const win = createOverlayWindow();
  if (win.isVisible()) {
    win.hide();
    return { ok: true, visible: false };
  }
  return showOverlay();
}

function showOverlay(tab) {
  const win = createOverlayWindow();
  const notify = () => win.webContents.send("overlay-opened", tab);
  if (win.webContents.isLoading()) win.webContents.once("did-finish-load", notify);
  else notify();
  // In Friend View this window replaces the launcher. Restore it as the
  // active window even if Windows minimized it during a size transition.
  if (tab === "friends") {
    if (win.isMinimized()) win.restore();
    win.show();
  } else {
    win.showInactive();
    win.focus();
  }
  return { ok: true, visible: true };
}

/**
 * Bind the toggle, and say so when the OS refuses.
 *
 * globalShortcut.register returns false when another application already owns
 * the chord — it does not throw — so an unchecked call leaves a player pressing
 * a key that was never bound and no way to find out why.
 */
function registerOverlayShortcut() {
  if (require("./services/preview").preview) return { ok:false, accelerator:overlayShortcut(), error:"Use the Friend View button in this preview. Your regular launcher keeps the shortcut." };
  globalShortcut.unregisterAll();
  const accelerator = overlayShortcut();
  try {
    const bound = globalShortcut.register(accelerator, () => toggleOverlay());
    if (!bound) {
      console.warn(`[overlay] ${accelerator} is already taken by another application`);
      return { ok: false, accelerator, error: "That shortcut is already in use." };
    }
    return { ok: true, accelerator };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[overlay] could not bind ${accelerator}: ${message}`);
    return { ok: false, accelerator, error: message };
  }
}

/**
 * What the overlay is looking at.
 *
 * Prefers the party for a game that is actually running — an overlay opened
 * mid-game is about that game — and falls back to the only live party when
 * there is exactly one. Guessing between several while nothing is running
 * would put the wrong server's controls under a Restart button.
 */
/**
 * PlayBound Controls half of the overlay context — independent of party
 * state, since most V1 games are single-player and the Server tab's
 * "no party open" case must not also hide Controls tuning.
 */
function overlayControlsContext() {
  const info = gamepadBridge.getActiveControlsInfo();
  if (!info) return null;
  const title = catalogEntry(info.gameSlug)?.title || info.gameSlug;
  return { profileName: info.name, gameSlug: info.gameSlug, gameTitle: title, settings: info.settings, bindings: info.bindings, contexts: info.contexts, notes: info.notes };
}

/*
 * The launched game's guide — key bindings, how to leave, first-play tips and
 * the party address. This used to be a modal over the launcher at launch;
 * it now lives in the overlay's Game tab so Ctrl+P is the one in-game helper.
 * Set by the renderer on launch, cleared when that game exits.
 */
let overlayGuide = null;

function sanitizeOverlayGuide(raw) {
  if (!raw || typeof raw !== "object") return null;
  try {
    const json = JSON.stringify(raw);
    if (json.length > 200_000) return null;
    const guide = JSON.parse(json);
    if (typeof guide.slug !== "string" || !guide.slug) return null;
    return guide;
  } catch {
    return null;
  }
}

// Local guide lookup must never wait for party sync or hosting requests.
function localOverlayContext(external = null) {
  const controls = overlayControlsContext();
  const slug = controls?.gameSlug || [...activeLaunches.keys()].at(-1) || external?.slug || overlayGuide?.slug;
  if (!slug) return { controls, guide: null };
  const launch = activeLaunches.get(slug) || external;
  const saved = overlayGuide?.slug === slug && (!launch?.editionSlug || launch.editionSlug === overlayGuide.editionSlug)
    ? overlayGuide : null;
  const entry = catalogEntry(slug);
  const editionSlug = launch?.editionSlug || saved?.editionSlug;
  const guide = {
    ...saved,
    slug, editionSlug,
    title: saved?.title || entry?.title || slug,
    inputMode: controls ? "controller" : launch?.inputMode || saved?.inputMode || (lastKnownGamepads.length ? "controller" : "keyboard"),
    controls: saved?.controls || resolveControlsForGame(slug, entry, editionSlug),
    howToQuit: saved?.howToQuit || resolveQuitHint(slug, entry),
  };
  return { controls, guide };
}

ipcMain.handle("overlay-local-context", async () => {
  const local = localOverlayContext();
  if (local.guide || process.platform !== "win32") return local;
  const external = await require("./services/runningInstall").runningInstall(loadState());
  return localOverlayContext(external);
});

const machineOverlay = require("./services/selfHosted/overlay").registerMachineOverlay({ipcMain,launcherJson,getApiBase,allow:event=>isTrustedIpcSender(event)&&event.sender===win?.webContents&&event.senderFrame===event.sender.mainFrame});
const localHost = require("./services/selfHosted/control").registerLocalHost({app,ipcMain,launcherJson,getApiBase});
async function overlayContext() {
  const { controls, guide } = localOverlayContext();
  const sync = await launcherJson("/api/party-sync?discoverable=0").catch(() => ({}));
  const parties = Array.isArray(sync?.myParties) ? sync.myParties : [];
  const live = parties.filter((p) => p && p.status !== "ended");
  if (!live.length) {
    const hosted = await overlayHostedServer();
    return { party: hosted, controls, guide };
  }

  const running = [...activeLaunches.keys()];
  const forRunning = live.find((p) => running.includes(String(p.gameSlug)));
  const party = forRunning || (live.length === 1 ? live[0] : null);
  if(localHost.enabled && forRunning?.gameSlug==="openarena" && forRunning.hostMode==="public"){
    const selected=forRunning.publicServer || forRunning.hosted;
    if(selected?.host && selected.host===process.env.PLAYBOUND_PILOT_GAME_IP && Number(selected.port)===27960){
      const hosted=await overlayHostedServer();
      if(hosted?.id===localHost.target)return {party:hosted,controls,guide};
    }
  }
  if (!party) return { party: null, reason: "several parties are open", controls, guide };
  return {
    party: {
      id: String(party.id),
      gameSlug: party.gameSlug || null,
      gameTitle: party.gameTitle || null,
      memberCount: Array.isArray(party.members) ? party.members.length : null,
      rvglLobby: party.gameSlug === "re-volt-rvgl" && party.hostMode === "dedicated" && party.hosted?.status === "ready",
    },
    controls,
    guide,
  };
}

/**
 * With no party open, the Server tab can still control a PlayBound Dedicated
 * server the player runs (or has a role on) for the game that is running.
 * Returned in the party's shape with a "hosted:" id; get/apply-server-settings
 * route that id to the hosting API, so the overlay renders it with the same
 * code as a party's server.
 */
async function overlayHostedServer() {
  const running = [...activeLaunches.keys()];
  if (!running.length) return null;
  const chosenMachine=machineOverlay.context(running, activeLaunches);
  if(chosenMachine)return chosenMachine;
  if(localHost.enabled && running.includes("openarena")){
    const {server}=await localHost.request({op:"overview"});
    if(server?.online)return {id:localHost.target,gameSlug:server.gameSlug,gameTitle:server.name,memberCount:server.players,hosted:true};
  }
  const me = await launcherJson("/api/hosting/me").catch(() => null);
  const servers = [...(Array.isArray(me?.servers) ? me.servers : []), ...(Array.isArray(me?.shared) ? me.shared : [])];
  const match = servers.find((s) => s && s.online && running.includes(String(s.gameSlug)));
  if (!match) return null;
  return {
    id: `hosted:${match.id}`,
    gameSlug: match.gameSlug,
    gameTitle: `${match.name} · ${match.gameTitle || match.gameSlug}`,
    memberCount: typeof match.players === "number" ? match.players : null,
    hosted: true,
    rvglLobby: match.gameSlug === "re-volt-rvgl",
  };
}

/** Where a Server-tab id lives: a party's server, or a hosted (Dedicated) server. */
function serverSettingsPath(target) {
  const id = String(target || "");
  return id.startsWith("hosted:")
    ? `/api/hosting/servers/${encodeURIComponent(id.slice(7))}/overlay`
    : `/api/parties/${encodeURIComponent(id)}/server-settings`;
}

function serverMapsPath(target) {
  const id = String(target || "");
  return id.startsWith("hosted:")
    ? `/api/hosting/servers/${encodeURIComponent(id.slice(7))}/maps`
    : `/api/parties/${encodeURIComponent(id)}/server-maps`;
}

function hostedControlPath(target, suffix) {
  const id = String(target || "");
  if (/^[a-f0-9]{24}$/i.test(id) && ["players", "console"].includes(suffix)) return `/api/parties/${id}/server-runtime`;
  if (!/^hosted:[a-f0-9]{24}$/i.test(id)) return null;
  return `/api/hosting/servers/${encodeURIComponent(id.slice(7))}/${suffix}`;
}

ipcMain.handle("set-overlay-guide", (_event, raw) => {
  overlayGuide = sanitizeOverlayGuide(raw);
  return Boolean(overlayGuide);
});
ipcMain.handle("toggle-overlay", () => toggleOverlay());
ipcMain.handle("hide-overlay", () => hideOverlay());
ipcMain.handle("overlay-context", async () => {
  try {
    return await overlayContext();
  } catch (err) {
    return { party: null, error: err.message, controls: overlayControlsContext(), guide: overlayGuide };
  }
});
ipcMain.handle("update-playbound-controls-settings", (_event, partial) => {
  const info = gamepadBridge.getActiveControlsInfo();
  if (!info) return null;
  const updated = gamepadBridge.updateControlsSettings(partial || {});
  const key = `${info.gameSlug}::${info.editionSlug || ""}`;
  const settings = loadSettings();
  settings.controlOverrides = { ...(settings.controlOverrides || {}), [key]: {
    sensitivity: updated.sensitivity,
    invertY: updated.invertY,
  } };
  saveSettings(settings);
  return updated;
});
ipcMain.handle("get-playbound-controls-availability", async (_event, slug, editionSlug) => {
  if (typeof slug !== "string" || !slug || slug.length > 120) return { available: false };
  // The game page asks with no edition; resolve it the way Play does, so an
  // edition-scoped profile (Diablo's original release, not DevilutionX) is
  // offered from the main Play button too. Lookup still falls back to the
  // game-wide profile, so unscoped profiles are unaffected.
  const resolvedEdition = editionSlug || ensureGameInstallRecord(loadState()[slug])?.editionSlug || DEFAULT_EDITION_SLUG;
  const { profile, reason } = await playBoundControlsResolution(slug, resolvedEdition, true);
  // A supplement rides on native pad support (HoloCure's menu cursor): the
  // launch dialog keeps its ordinary Controller choice and this activates
  // underneath it, so it is not offered as an alternative control scheme.
  if (profile?.supplementsNativePad && slug !== "visual-pinball-x") return { available: false };
  return { available: Boolean(profile), preview: Boolean(profile?.status === "testing"), previewHelp: profile?.status === "testing" && typeof profile.notes === "string" ? profile.notes.slice(0,300) : null, supplementsNativePad: Boolean(profile?.supplementsNativePad), name: profile?.name || null, assurance: profile?.assurance || null, reason: reason || null };
});
ipcMain.handle("get-overlay-shortcut", () => ({
  accelerator: overlayShortcut(),
  isDefault: overlayShortcut() === DEFAULT_OVERLAY_SHORTCUT,
}));
ipcMain.handle("set-overlay-shortcut", (_event, accelerator) => {
  const settings = loadSettings();
  const previous=settings.overlayShortcut;
  const next = String(accelerator || "").trim();
  if (next) settings.overlayShortcut = next;
  else delete settings.overlayShortcut;
  saveSettings(settings);
  const result=registerOverlayShortcut();
  if(!result.ok){
    if(previous) settings.overlayShortcut=previous; else delete settings.overlayShortcut;
    saveSettings(settings);
    registerOverlayShortcut();
  }
  return result;
});

ipcMain.handle("get-server-settings", async (_event, partyId) => {
  if (!partyId) return { error: "No party" };
  try {
    if(String(partyId).startsWith("hosted:machine-"))return machineOverlay.request(partyId,"overlay");
    if(partyId===localHost.target) return localHost.request({op:"overlay"});
    return await launcherJson(serverSettingsPath(partyId));
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("get-server-control-info", async (_event, slug) => {
  if (typeof slug !== "string" || !/^[a-z0-9-]{1,120}$/.test(slug)) return { error: "Unknown game" };
  try { return await launcherJson(`/api/games/${slug}/server-controls`); }
  catch (err) { return { error: err.message }; }
});

ipcMain.handle("get-server-maps", async (_event, target) => {
  if (!target) return { error: "No server selected" };
  if(String(target).startsWith("hosted:machine-"))return machineOverlay.request(target,"maps");
  if(target===localHost.target) return localHost.request({op:"maps"});
  try { return await launcherJson(serverMapsPath(target)); }
  catch (err) { return { error: err.message }; }
});

ipcMain.handle("server-map-action", async (_event, target, action) => {
  if (!target) return { error: "No server selected" };
  if (!["change", "next", "rotation"].includes(action?.action)) return { error: "Invalid map action" };
  if (action.action === "rotation" && !String(target).startsWith("hosted:")) return { error: "Party map rotations are unavailable" };
  if(String(target).startsWith("hosted:machine-"))return action.action==="change"?machineOverlay.request(target,"change",action.map):{error:"Choose a map"};
  if(target===localHost.target) return action.action==="change" ? localHost.request({op:"change",map:action.map}) : {error:"Choose a map"};
  try { return await launcherJson(serverMapsPath(target), { method: "POST", body: action }); }
  catch (err) { return { error: err.message }; }
});

ipcMain.handle("hosted-server-players", async (_event, target) => {
  const path = hostedControlPath(target, "players");
  if (!path) return { error: "No hosted server selected" };
  try { return await launcherJson(path); }
  catch (err) { return { error: err.message }; }
});

ipcMain.handle("hosted-server-action", async (_event, target, action, player) => {
  if(String(target).startsWith("hosted:machine-")&&action==="kick")return machineOverlay.request(target,"kick",player);
  if(String(target).startsWith("hosted:machine-") && ["start","stop","restart","backup","restore"].includes(action))return machineOverlay.request(target,action);
  if(target===localHost.target && ["start","restart","stop"].includes(action)) return localHost.request({op:action});
  const path = hostedControlPath(target, "action");
  if (!path || !["start", "stop", "restart"].includes(action)) return { error: "Invalid server action" };
  try { return await launcherJson(path, { method: "POST", body: { action } }); }
  catch (err) { return { error: err.message }; }
});

ipcMain.handle("hosted-server-console", async (_event, target, command) => {
  const path = hostedControlPath(target, "console");
  const preset = command && typeof command === "object" && /^[a-z0-9-]{1,40}$/.test(command.presetId || "") && typeof command.argument === "string" && command.argument.length <= 200;
  if (!path || (!preset && (typeof command !== "string" || !command.trim() || command.length > 200))) return { error: "Invalid console command" };
  try { return await launcherJson(path, { method: "POST", body: preset ? command : { command } }); }
  catch (err) { return { error: err.message }; }
});

ipcMain.handle("get-rvgl-lobby", async (_event, partyId) => {
  const id = String(partyId || "");
  const path = /^hosted:[a-f0-9]{24}$/i.test(id)
    ? `/api/hosting/servers/${id.slice(7)}/rvgl-lobby`
    : /^[a-f0-9]{24}$/i.test(id) ? `/api/parties/${id}/rvgl-lobby` : null;
  if (!path) return { error: "Invalid lobby target" };
  try { return await launcherJson(path); }
  catch (err) { return { error: err.message }; }
});

ipcMain.handle("send-rvgl-lobby-input", async (_event, partyId, input) => {
  const id = String(partyId || "");
  const path = /^hosted:[a-f0-9]{24}$/i.test(id)
    ? `/api/hosting/servers/${id.slice(7)}/rvgl-lobby`
    : /^[a-f0-9]{24}$/i.test(id) ? `/api/parties/${id}/rvgl-lobby` : null;
  if (!path) return { error: "Invalid lobby target" };
  try { return await launcherJson(path, { method: "POST", body: input }); }
  catch (err) { return { error: err.message }; }
});

ipcMain.handle("apply-server-settings", async (_event, partyId, settings) => {
  if(String(partyId).startsWith("hosted:machine-"))return machineOverlay.request(partyId,"configure",settings?.limit);
  if (!partyId) return { error: "No party" };
  try {
    return await launcherJson(serverSettingsPath(partyId), {
      method: "PATCH",
      body: { settings: settings || {} },
    });
  } catch (err) {
    return { error: err.message };
  }
});

function localTes3mpServerDir() {
  const resolved = localDedicatedServerFor("morrowind", "tes3mp");
  if (!resolved.ok) {
    const fallback = localDedicatedServerFor("morrowind");
    if (!fallback.ok) return null;
    return path.join(fallback.cwd, "server");
  }
  return path.join(resolved.cwd, "server");
}

ipcMain.handle("get-tes3mp-claim-admin", async (_event, partyId) => {
  if (!partyId) return { error: "No party" };
  try {
    const remote = await launcherJson(
      `/api/parties/${encodeURIComponent(partyId)}/tes3mp-claim-admin`
    );
    if (remote?.hostMode === "self" || /self-hosted/i.test(String(remote?.error || ""))) {
      const { listTes3mpAccounts } = require("./services/tes3mp/injectPlayboundAdmin.cjs");
      const serverDir = localTes3mpServerDir();
      if (!serverDir || !fs.existsSync(serverDir)) {
        return {
          ok: true,
          hostMode: "self",
          accounts: [],
          adminAccount: null,
          canClaim: true,
          note: "Start the TES3MP server and log in first.",
        };
      }
      const listed = listTes3mpAccounts(serverDir);
      return { ok: true, hostMode: "self", canClaim: true, ...listed };
    }
    return remote;
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("claim-tes3mp-admin", async (_event, partyId, accountName) => {
  if (!partyId) return { error: "No party" };

  function claimLocal() {
    const { claimTes3mpAdmin } = require("./services/tes3mp/injectPlayboundAdmin.cjs");
    const serverDir = localTes3mpServerDir();
    if (!serverDir || !fs.existsSync(serverDir)) {
      return { error: "Log into TES3MP on this PC first, then claim admin." };
    }
    const claimed = claimTes3mpAdmin(serverDir, accountName || null);
    if (!claimed.ok) {
      return {
        error:
          claimed.reason === "ambiguous"
            ? "Several accounts are on this server — pick which one is yours."
            : claimed.reason === "no-accounts"
              ? "Log into TES3MP first, then claim admin."
              : claimed.reason || "Could not claim admin",
        accounts: claimed.accounts || [],
        adminAccount: claimed.adminAccount || null,
      };
    }
    return {
      ok: true,
      accountName: claimed.accountName,
      accounts: claimed.accounts,
      adminAccount: claimed.adminAccount,
    };
  }

  try {
    const remote = await launcherJson(`/api/parties/${encodeURIComponent(partyId)}/tes3mp-claim-admin`, {
      method: "POST",
      body: { accountName: accountName || null },
    });
    if (remote?.ok) return remote;
    if (/self-hosted|host launcher/i.test(String(remote?.error || ""))) {
      return claimLocal();
    }
    return remote;
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("set-tes3mp-hour", async (_event, partyId, hour) => {
  if (!partyId) return { error: "No party" };

  function setLocal() {
    const { requestTes3mpSetHour } = require("./services/tes3mp/injectPlayboundAdmin.cjs");
    const serverDir = localTes3mpServerDir();
    if (!serverDir || !fs.existsSync(serverDir)) {
      return { error: "TES3MP server folder not found on this PC." };
    }
    const set = requestTes3mpSetHour(serverDir, hour);
    if (!set.ok) {
      return {
        error:
          set.reason === "invalid-hour"
            ? "Hour must be a whole number from 0 to 23 (same as /sethour)."
            : set.reason || "Could not set hour",
      };
    }
    return { ok: true, hour: set.hour };
  }

  try {
    const remote = await launcherJson(`/api/parties/${encodeURIComponent(partyId)}/tes3mp-set-hour`, {
      method: "POST",
      body: { hour },
    });
    if (remote?.ok) return remote;
    if (/self-hosted|host launcher/i.test(String(remote?.error || ""))) {
      return setLocal();
    }
    return remote;
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle("run-tes3mp-command", async (_event, partyId, command, targetPid) => {
  if (!partyId) return { error: "No party" };
  if (command !== "invite" && command !== "runstartup") return { error: "Unknown command" };

  function runLocal() {
    const { requestTes3mpCommand } = require("./services/tes3mp/injectPlayboundAdmin.cjs");
    const serverDir = localTes3mpServerDir();
    if (!serverDir || !fs.existsSync(serverDir)) {
      return { error: "TES3MP server folder not found on this PC." };
    }
    const queued = requestTes3mpCommand(serverDir, { command, targetPid });
    if (!queued.ok) {
      const messages = {
        "admin-offline": "Your admin account must be logged into TES3MP.",
        "target-offline": "That player is no longer on the server.",
        self: "You can't make yourself an ally.",
      };
      return { error: messages[queued.reason] || queued.reason || "Could not run command" };
    }
    return { ok: true, command };
  }

  try {
    const remote = await launcherJson(`/api/parties/${encodeURIComponent(partyId)}/tes3mp-command`, {
      method: "POST",
      body: { command, targetPid: targetPid ?? null },
    });
    if (remote?.ok) return remote;
    if (/self-hosted|host launcher/i.test(String(remote?.error || ""))) return runLocal();
    return remote;
  } catch (err) {
    return { error: err.message };
  }
});

function openFriendsPopout() {
  if (friendsPopoutOpen()) {
    if (friendsWin.isMinimized()) friendsWin.restore();
    friendsWin.show();
    friendsWin.focus();
    return { ok: true, focused: true };
  }

  const { height: workHeight } = screen.getPrimaryDisplay().workAreaSize;
  const appIconPath = resolveAssetPath(process.platform === "win32" ? "icon.ico" : "icon.png");
  let appIcon = nativeImage.createFromPath(appIconPath);
  if (appIcon.isEmpty()) {
    const pngPath = resolveAssetPath("icon.png");
    try {
      if (fs.existsSync(pngPath)) {
        appIcon = nativeImage.createFromBuffer(fs.readFileSync(pngPath));
      }
    } catch {
      /* ignore */
    }
  }

  friendsWin = new BrowserWindow({
    width: 350,
    height: Math.min(750, workHeight),
    minWidth: 300,
    minHeight: 500,
    resizable: true,
    backgroundColor: "#0c0a12",
    title: "Friends",
    icon: !appIcon.isEmpty() ? appIcon : appIconPath,
    autoHideMenuBar: true,
    titleBarStyle: "hidden",
    titleBarOverlay: {
      color: "#0a0a0a",
      symbolColor: "#ffffff",
      height: 36,
    },
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      additionalArguments: require("./services/preview").rendererArguments,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (!appIcon.isEmpty()) friendsWin.setIcon(appIcon);

  friendsWin.loadFile(path.join(__dirname, "renderer", "friends-popout.html"));
  friendsWin.on("closed", () => {
    friendsWin = null;
    /*
     * If the main launcher was already closed, closing the pop-out is the last
     * window — quit (except macOS, which keeps the app until dock Quit).
     */
    if ((!win || win.isDestroyed()) && process.platform !== "darwin" && !isAppQuitting) {
      app.quit();
    }
  });
  ensureTray();
  return { ok: true };
}

function closeFriendsPopout() {
  if (friendsPopoutOpen()) {
    friendsWin.close();
  }
  return { ok: true };
}

/* ── status-area party invite popup ────────────────────────── */

let partyNotifWin = null;
let partyNotifCloseTimer = null;
let partyNotifRemainingMs = 15000;
let partyNotifTimerStartedAt = 0;
let currentPartyInviteData = null;

function isMainWindowMinimized() {
  if (!win || win.isDestroyed()) return true;
  return !win.isVisible() || win.isMinimized();
}

function getStatusAreaPosition(winWidth, winHeight) {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { workArea } = primaryDisplay;

  // If system tray icon bounds can be queried on Windows/macOS:
  if (tray && !tray.isDestroyed()) {
    try {
      const tb = tray.getBounds();
      if (tb && tb.width > 0 && tb.height > 0) {
        let x = Math.round(tb.x + tb.width / 2 - winWidth / 2);
        let y = tb.y - winHeight - 8;

        // If taskbar is at the top:
        if (tb.y < workArea.y + 20) {
          y = tb.y + tb.height + 8;
        }

        // Clamp to workArea bounds
        x = Math.max(workArea.x + 8, Math.min(x, workArea.x + workArea.width - winWidth - 8));
        y = Math.max(workArea.y + 8, Math.min(y, workArea.y + workArea.height - winHeight - 8));
        return { x, y };
      }
    } catch {
      /* ignore */
    }
  }

  // Standard status area position: bottom-right corner of primary workArea
  const margin = 12;
  const x = Math.round(workArea.x + workArea.width - winWidth - margin);
  const y = Math.round(workArea.y + workArea.height - winHeight - margin);
  return { x, y };
}

function createPartyNotifWindow() {
  if (partyNotifWin && !partyNotifWin.isDestroyed()) return partyNotifWin;

  const width = 360;
  const height = 142;
  const { x, y } = getStatusAreaPosition(width, height);

  partyNotifWin = new BrowserWindow({
    width,
    height,
    x,
    y,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    fullscreenable: false,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      additionalArguments: require("./services/preview").rendererArguments,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  partyNotifWin.setAlwaysOnTop(true, "screen-saver");
  partyNotifWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  partyNotifWin.loadFile(path.join(__dirname, "renderer", "party-notification.html"));

  partyNotifWin.on("closed", () => {
    partyNotifWin = null;
    if (partyNotifCloseTimer) {
      clearTimeout(partyNotifCloseTimer);
      partyNotifCloseTimer = null;
    }
  });

  return partyNotifWin;
}

function showStatusAreaPartyNotification(inviteData) {
  const notifWindow = createPartyNotifWindow();
  currentPartyInviteData = inviteData;

  const width = 360;
  const height = 142;
  const { x, y } = getStatusAreaPosition(width, height);
  notifWindow.setPosition(x, y);

  const sendDataAndShow = () => {
    if (!notifWindow || notifWindow.isDestroyed()) return;
    notifWindow.webContents.send("party-invite", inviteData);
    // showInactive so it pops up without stealing focus from active game or app
    notifWindow.showInactive();
  };

  if (notifWindow.webContents.isLoading()) {
    notifWindow.webContents.once("did-finish-load", sendDataAndShow);
  } else {
    sendDataAndShow();
  }

  partyNotifRemainingMs = 15000;
  partyNotifTimerStartedAt = Date.now();
  if (partyNotifCloseTimer) clearTimeout(partyNotifCloseTimer);
  partyNotifCloseTimer = setTimeout(() => {
    hidePartyNotifWindow();
  }, partyNotifRemainingMs);
}

function hidePartyNotifWindow() {
  if (partyNotifCloseTimer) {
    clearTimeout(partyNotifCloseTimer);
    partyNotifCloseTimer = null;
  }
  if (partyNotifWin && !partyNotifWin.isDestroyed() && partyNotifWin.isVisible()) {
    partyNotifWin.hide();
  }
}

function pausePartyNotifTimer() {
  if (partyNotifCloseTimer) {
    clearTimeout(partyNotifCloseTimer);
    partyNotifCloseTimer = null;
    const elapsed = Date.now() - partyNotifTimerStartedAt;
    partyNotifRemainingMs = Math.max(1000, partyNotifRemainingMs - elapsed);
  }
}

function resumePartyNotifTimer() {
  if (partyNotifCloseTimer) clearTimeout(partyNotifCloseTimer);
  partyNotifTimerStartedAt = Date.now();
  partyNotifCloseTimer = setTimeout(() => {
    hidePartyNotifWindow();
  }, partyNotifRemainingMs);
}

ipcMain.handle("hide-party-notification", () => {
  hidePartyNotifWindow();
  return true;
});

ipcMain.handle("pause-party-notification-timer", () => {
  pausePartyNotifTimer();
  return true;
});

ipcMain.handle("resume-party-notification-timer", () => {
  resumePartyNotifTimer();
  return true;
});

ipcMain.handle("test-party-notification", (_event, opts) => {
  const sample = {
    id: opts?.id || "test-party-invite-1",
    type: "party_invite",
    title: opts?.title || "Alex invited you to a party",
    body: opts?.body || "Mindustry · 3 players in lobby",
    meta: {
      partyId: opts?.meta?.partyId || "test-party-id",
      fromUsername: opts?.meta?.fromUsername || "Alex",
      gameTitle: opts?.meta?.gameTitle || "Mindustry",
      gameSlug: opts?.meta?.gameSlug || "mindustry",
      memberCount: opts?.meta?.memberCount || 3,
    },
  };
  showStatusAreaPartyNotification(sample);
  return { ok: true };
});

function showMainWindow(opts = {}) {
  const navigate = opts?.navigate || null;
  const sendNavigate = (target) => {
    if (!navigate || !target || target.isDestroyed()) return;
    const payload = typeof navigate === "string" ? { view: navigate } : navigate;
    target.webContents.send("navigate", payload);
  };

  if (!win || win.isDestroyed()) {
    createWindow();
    if (navigate && win && !win.isDestroyed()) {
      win.webContents.once("did-finish-load", () => sendNavigate(win));
    }
    return;
  }
  win.setSkipTaskbar(false);
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  void syncLibraryNow({ quiet: true });
  sendNavigate(win);
}

function ensureTray() {
  if (tray) return;
  const icon = getTrayIcon();
  tray = new Tray(icon);
  tray.setToolTip("PlayBound");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Open PlayBound", click: () => showMainWindow() },
      { type: "separator" },
      { label: "Quit", click: () => app.quit() },
    ])
  );
  tray.on("click", () => showMainWindow());
}

// Native selection and clipboard handling for all local launcher windows.
app.on("web-contents-created", (_event, contents) => {
  contents.on("context-menu", (_menuEvent, params) => {
    if (!contents.getURL().startsWith("file:") || !params.selectionText || !params.editFlags.canCopy) return;
    const owner = BrowserWindow.fromWebContents(contents);
    if (owner) Menu.buildFromTemplate([{ role: "copy" }]).popup({ window: owner });
  });
});

const webPages = require("./services/webPages").createWebPages({
  session, dialog, getSite: getApiBase, getToken: () => loadSettings().launcherToken, getWindow: () => win,
  openBrowser: (url) => safeOpenExternal(url, { skipUtm: true, browser: true }),
  signIn: (after) => void signInWindow.open("sign-in", after),
  deepLink: (url) => handleDeepLink(parseDeepLink(url)),
});
setOpenInside(webPages.open);
const browserGames = require("./services/browserGames").createBrowserGames({
  WebContentsView:require("electron").WebContentsView, session,
  getWindow:() => win, entry:catalogEntry, settings:loadSettings, external:safeOpenExternal,
  quitting:() => isAppQuitting,
  presence:() => void beatLauncherPresence(),
  started(slug) {
    experience.start(slug, DEFAULT_EDITION_SLUG, false, null, true);
    void telemetry.editionLaunched(editionInfoFor(slug, { editionSlug:DEFAULT_EDITION_SLUG }));
  },
  ended(slug, elapsed) {
    experience.end(slug, elapsed);
    void telemetry.editionExited(editionInfoFor(slug, { editionSlug:DEFAULT_EDITION_SLUG }));
  },
});
ipcMain.handle("browser-game", (event, action, value) => {
  requireTrustedIpc(event);
  if (event.sender !== win?.webContents || event.senderFrame !== win.webContents.mainFrame) {
    throw Error("Only the launcher can control a browser game.");
  }
  if (action === "start" && typeof value === "string") return browserGames.start(value);
  return browserGames.action(value, action);
});
const signInWindow = require("./services/signInWindow").createSignInWindow({
  BrowserWindow, webPages, getSite: getApiBase, getWindow: () => win,
  openBrowser: (url) => safeOpenExternal(url, { skipUtm: true, browser: true }),
  // A preview never registers the stable app's links, but its own window may still use one.
  handoff: (url) => extractLinkHandoff(url) || (require("./services/preview").preview &&
    createDeepLinks("playbound").extractLinkHandoff(url)),
  connect: connectWithHandoff,
  notify: (message) => notifyAccount({ connected: Boolean(loadSettings().launcherToken), message }),
});

function createWindow() {
  const { width: workWidth, height: workHeight } = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.min(1200, workWidth);
  const height = Math.min(800, workHeight);
  const minWidth = Math.min(350, workWidth);
  const minHeight = Math.min(600, workHeight);

  const appIconPath = resolveAssetPath(process.platform === "win32" ? "icon.ico" : "icon.png");
  let appIcon = nativeImage.createFromPath(appIconPath);
  if (appIcon.isEmpty()) {
    const pngPath = resolveAssetPath("icon.png");
    try {
      if (fs.existsSync(pngPath)) {
        appIcon = nativeImage.createFromBuffer(fs.readFileSync(pngPath));
      }
    } catch {
      /* ignore */
    }
    if (appIcon.isEmpty()) appIcon = nativeImage.createFromPath(pngPath);
  }

  win = new BrowserWindow({
    width,
    height,
    minWidth,
    minHeight,
    resizable: true,
    backgroundColor: "#0c0a12",
    title: "PlayBound",
    icon: !appIcon.isEmpty() ? appIcon : appIconPath,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      additionalArguments: require("./services/preview").rendererArguments,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      // Only services/webPages.js pages may attach; see attach() below.
      webviewTag: true,
    },
  });
  webPages.attach(win);
  if (!appIcon.isEmpty()) win.setIcon(appIcon);
  else if (fs.existsSync(appIconPath)) win.setIcon(appIconPath);

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.includes("popout=true")) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          width: 350,
          height: 750,
          minWidth: 300,
          minHeight: 500,
          autoHideMenuBar: true,
          titleBarStyle: "hidden",
          titleBarOverlay: {
            color: "#0a0a0a",
            symbolColor: "#ffffff",
            height: 36,
          },
        }
      };
    }
    return { action: "deny" };
  });

  win.loadFile(path.join(__dirname, "renderer", "index.html"));
  watchForFriendViewDrag(win);
  let hiddenOnce = false;
  // backgroundThrottling stays off for streaming and input. Chromium can
  // still report a visible document after this window goes to the tray.
  win.on("hide", () => {
    hiddenOnce = true;
    experience.send({ type: "launcher-visibility", hidden: true });
  });
  win.on("show", () => {
    experience.send({ type: "launcher-visibility", hidden: false });
    if (hiddenOnce) void openingUpdater?.reopen();
  });
  win.on("minimize", (e) => {
    e.preventDefault();
    win.hide();
    win.setSkipTaskbar(true);
    ensureTray();
  });
  win.on("close", (e) => {
    if (browserGames.interceptClose()) {
      e.preventDefault();
      return;
    }
    /*
     * Closing the main window must not tear down a friends pop-out. Hide to
     * tray instead of destroying when the pop-out is open so presence + the
     * list keep running until the user closes the pop-out or Quits.
     */
    if (!isAppQuitting && friendsPopoutOpen()) {
      e.preventDefault();
      win.hide();
      win.setSkipTaskbar(true);
      ensureTray();
    }
  });
  win.on("closed", () => {
    win = null;
  });
  win.on("focus", () => {
    void syncLibraryNow({ quiet: true });
  });
  win.webContents.once("did-finish-load", () => {
    resumePendingInstallerPoll();
    win.webContents.send("context", buildContextPayload());
  });
}

/* ── headless self-test: verify every GitHub/direct entry resolves ── */

async function testResolve() {
  let failures = 0;
  for (const entry of catalog) {
    if (entry.kind === "steamcmd") {
      if (!/^\d+$/.test(String(entry.steamAppId || ""))) {
        failures++;
        console.log(`FAIL  ${entry.slug}: steamcmd kind missing numeric steamAppId`);
      } else {
        console.log(`OK    ${entry.slug} anonymous SteamCMD app=${entry.steamAppId}`);
      }
      continue;
    }
    if (entry.kind === "github-installer" || entry.kind === "direct-installer") {
      if (!Array.isArray(entry.knownExePaths) || entry.knownExePaths.length === 0) {
        failures++;
        console.log(`FAIL  ${entry.slug}: installer kind missing knownExePaths`);
      } else {
        console.log(`OK    ${entry.slug} knownExePaths=${entry.knownExePaths.length}`);
      }
    }
    if (entry.kind === "external") {
      console.log(`SKIP  ${entry.slug} (external: ${entry.url})`);
      continue;
    }
    try {
      const dl = await resolveDownload(entry);
      console.log(`OK    ${entry.slug} -> ${dl.name} (${dl.version})`);
    } catch (err) {
      failures++;
      console.log(`FAIL  ${entry.slug}: ${err.message}`);
    }
  }
  console.log(failures === 0 ? "All resolvable entries OK" : `${failures} failure(s)`);
  app.exit(failures === 0 ? 0 : 1);
}

/* ── headless self-test: full install pipeline for one game ── */

async function testInstall(slug) {
  const entry = catalogEntry(slug);
  if (!entry || entry.kind !== "github-zip") {
    console.log(`test-install needs a github-zip entry; got: ${slug}`);
    app.exit(1);
    return;
  }
  try {
    const result = await installGame(slug);
    console.log(`Install result: ${JSON.stringify(result)}`);
    if (result.status !== "installed") throw new Error("unexpected status");
    app.exit(0);
  } catch (err) {
    console.log(`FAIL: ${err.message}`);
    app.exit(1);
  }
}

/* ── headless self-test: uninstall pipeline ──────────────────────────── */

async function testUninstall(slug) {
  try {
    const before = loadState();
    console.log(`Before: ${JSON.stringify(before[slug] ?? null)}`);
    const result = await uninstallGame(slug);
    console.log(`Uninstall result: ${JSON.stringify(result)}`);
    const after = loadState();
    if (after[slug]) throw new Error("state still present after uninstall");
    if (result.dir && fs.existsSync(result.dir)) throw new Error("directory still exists after uninstall");
    console.log("Uninstall pipeline OK");
    app.exit(0);
  } catch (err) {
    console.log(`FAIL: ${err.message}`);
    app.exit(1);
  }
}

/*
 * Windows identifies a running app by its Application User Model ID, and
 * groups the taskbar button — and picks its icon — from that identity. With no
 * AUMID set, Electron apps resolve to the framework rather than to us, so the
 * taskbar shows Electron's logo and name no matter what icon the window or the
 * executable carries. Must match electron-builder's appId and be set before
 * any window opens.
 */
if (process.platform === "win32") {
  app.setAppUserModelId(require("./services/preview").applicationId);
}

if (gotLock) {
  app.whenReady().then(async () => {
    telemetry.note("launcher_ready");
    if (process.argv.includes("--test-resolve")) return testResolve();
    if (process.platform === "win32" && app.isPackaged) {
      require("./services/taskbarIcon").repairLegacyPin(shell, app.getPath("appData"), process.execPath);
    }
    const installIdx = process.argv.indexOf("--test-install");
    if (installIdx !== -1) return testInstall(process.argv[installIdx + 1]);
    if (process.argv.includes("--test-deep-link")) return testDeepLink();
    const uninstallIdx = process.argv.indexOf("--test-uninstall");
    if (uninstallIdx !== -1) return testUninstall(process.argv[uninstallIdx + 1]);

    // Single-instance startup, before any queued installs or updates can stage
    // new snapshots. Recovery references are read before deleting old orphans.
    const modCleanup = require("./services/modRollbackCleanup").cleanupModRollbackOrphans({
      root: modRollbackRoot(), state: loadState(),
    });
    if (modCleanup.removed) console.log(`[mod-update] retired ${modCleanup.removed} abandoned backup folder(s)`);

    configureYoutubeEmbedIdentity();

    /**
     * Screen sources for Connect when window capture isn't available.
     * On multi-monitor hosts, primary is often the wrong display — pick the
     * screen whose thumbnail has the most pixel variance (active game content).
     */
    function thumbnailVariance(img) {
      try {
        if (!img || img.isEmpty?.()) return 0;
        const { width, height } = img.getSize();
        if (!width || !height) return 0;
        const buf = img.toBitmap();
        if (!buf || buf.length < 16) return 0;
        let sum = 0;
        let sumSq = 0;
        let n = 0;
        // BGRA stride; sample every 4th pixel for speed
        for (let i = 0; i + 2 < buf.length; i += 16) {
          const y = (buf[i] + buf[i + 1] + buf[i + 2]) / 3;
          sum += y;
          sumSq += y * y;
          n += 1;
        }
        if (n < 8) return 0;
        const mean = sum / n;
        return sumSq / n - mean * mean;
      } catch {
        return 0;
      }
    }

    /**
     * The screen source for the monitor the game window is on. The measurement
     * is in physical pixels; Electron's displays are in DIPs, so convert before
     * matching (mixed-DPI setups put every monitor at a different scale).
     */
    function screenForGameMonitor(sources, monitor) {
      if (!monitor) return null;
      try {
        const dip = typeof screen.screenToDipRect === "function" ? screen.screenToDipRect(null, monitor) : monitor;
        const display = screen.getDisplayMatching(dip);
        const match = (sources || []).find((src) => src.id?.startsWith("screen:") && String(src.display_id) === String(display.id));
        if (match) console.log("[couch] display capture → game's monitor", match.name || match.id, "display_id=", match.display_id);
        return match || null;
      } catch (err) {
        console.warn("[couch] could not map the game window to a display:", err?.message || err);
        return null;
      }
    }

    function findBestScreenSource(sources, hasActiveGame = false) {
      const screens = (sources || []).filter((s) => s.id && s.id.startsWith("screen:"));
      if (!screens.length) return null;
      const primaryId = String(screen.getPrimaryDisplay()?.id || "");
      const primaryScreen = screens.find((s) => String(s.display_id) === primaryId) || screens[0];

      /*
       * PC games default to the primary display, so trust it first — but
       * verify rather than assume. On a multi-monitor desktop the OS
       * "primary" display is not necessarily where THIS game actually
       * opened (per-game monitor memory, launched while a different
       * monitor had focus, etc.); blindly trusting it captured a static
       * desktop instead of the game at least once. A screen showing an
       * actively rendering game has real thumbnail variance; a screen
       * showing the idle desktop does not. Only fall through to scanning
       * every monitor (below) when the primary genuinely doesn't look like
       * it has anything running on it.
       */
      if (hasActiveGame && primaryScreen) {
        const primaryVar = thumbnailVariance(primaryScreen.thumbnail);
        if (primaryVar > 20) return primaryScreen;
      }

      let best = null;
      let bestVar = -1;
      for (const s of screens) {
        const v = thumbnailVariance(s.thumbnail);
        if (v > bestVar) {
          bestVar = v;
          best = s;
        }
      }
      if (best && bestVar > 20) return best;
      return primaryScreen || null;
    }

    /*
     * Connect streaming: confident game-window match only. Otherwise capture the
     * most active screen — never "first random window" (wrong yellow border).
     */
    try {
      session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
        try {
          const remotePlayCapture = Boolean(couchHost?.getState?.()?.session?.remotePlay);
          const slug = remotePlayCapture
            ? activeRemotePlayHostGameSlug || playingGameSlug()
            : playingGameSlug();
          // The game can still be opening when Remote Play asks for its first
          // frame. Wait longer for its process-owned window; a busy browser
          // on another monitor is not a safe substitute for that game.
          const gameMonitor = slug
            ? await Promise.race([measureGameWindowForCrop(slug), new Promise((r) => setTimeout(() => r(null), remotePlayCapture ? 8000 : 3000))])
            : null;
          if (remotePlayCapture && !gameMonitor) {
            console.warn("[remote-play] waiting for game window before display capture:", slug || "game not launched yet");
            callback({});
            return;
          }
          const sources = await desktopCapturer.getSources({
            types: ["screen"],
            thumbnailSize: { width: 160, height: 90 },
          });
          const matchedScreen = screenForGameMonitor(sources, gameMonitor);
          if (remotePlayCapture && !matchedScreen) {
            console.warn("[remote-play] game monitor has no matching capture source:", slug);
            callback({});
            return;
          }
          const screenSource = matchedScreen || findBestScreenSource(sources, Boolean(slug));
          if (screenSource) {
            console.log(
              "[couch] display capture → screen",
              screenSource.name || screenSource.id,
              "display_id=",
              screenSource.display_id
            );
            callback({ video: screenSource, audio: "loopback" });
            return;
          }
          callback({});
        } catch (err) {
          console.warn("[couch] display media handler failed:", err?.message || err);
          callback({});
        }
      });
    } catch (err) {
      console.warn("[couch] setDisplayMediaRequestHandler unavailable:", err?.message || err);
    }

    // Cheap, and it is what lets an unattended launcher stop polling.
    startSystemIdleWatch();

    // Keep uninstall working after Settings → games folder moves (C:\Games → D:\Games).
    healFormerGamesDirsFromInstalls();

    void flushLastCrashReport();

    const launchUrl = process.argv.find((a) => a.startsWith(`${PROTOCOL}://`));
    const parsedLaunch = launchUrl ? parseDeepLink(launchUrl) : null;

    if (Platform.getOS() === "macos") {
      const template = [
        {
          label: app.name,
          submenu: [
            { role: "about" },
            { type: "separator" },
            { role: "services" },
            { type: "separator" },
            { role: "hide" },
            { role: "hideOthers" },
            { role: "unhide" },
            { type: "separator" },
            { role: "quit" }
          ]
        },
        {
          label: "Edit",
          submenu: [
            { role: "undo" },
            { role: "redo" },
            { type: "separator" },
            { role: "cut" },
            { role: "copy" },
            { role: "paste" },
            { role: "selectAll" }
          ]
        }
      ];
      Menu.setApplicationMenu(Menu.buildFromTemplate(template));
    }
    
    createWindow();
    registerOverlayShortcut();
    // Isolated tasks run after first paint. Only enrolled launchers poll for requests.
    setInterval(()=>void storeHandoffs.check().catch(()=>{}),60000).unref();
    setInterval(()=>void storeController.poll().catch(()=>{}),30000).unref();
    const syncStores = () => {
      if (isAppQuitting || experience.deferDuringPlay(syncStores)) return;
      void storeController.sync().catch(()=>{});
      void localLibrary.refresh().then(changed => {
        if (changed && win && !win.isDestroyed()) win.webContents.send("store-library-changed");
      }).catch(()=>{});
    };
    setTimeout(syncStores,45000).unref();
    setInterval(syncStores,60*60_000).unref();
    void telemetry.launcherInstalled();
    void telemetry.flushQueue();
    void retryModInstallTelemetry();
    if (loadSettings().launcherToken) {
      startLauncherPresenceLoop();
      startRemotePlayLoop();
    }

    /*
     * Everything below used to run before createWindow(), which meant the
     * window did not exist until a network round trip to /api/launcher/catalog
     * had finished — and that fetch has no deadline of its own, so a captive
     * portal or a slow connection left the user staring at nothing with no
     * indication the app had started. None of it is needed to paint the first
     * screen: the renderer pulls the catalog through get-catalog per screen and
     * already falls back to the bundled-plus-cached copy, which is exactly what
     * it shows offline today.
     *
     * Running the install scan after the window also fixes a quiet bug. It ends
     * by sending "install-detected" to win, which did not exist yet at this
     * point in startup, so the result of the very first scan was dropped.
     */
    prefetchCatalogLiveStats();
    // Scan once after a fast refresh. Offline and slow connections still
    // detect local installs, then rescan only if the catalog actually changed.
    // On a normal first launch the reviewed import includes the same paths.
    // Do not run the automatic pass underneath it or race the user's choices.
    const reviewingLibrary = !loadSettings().firstRunSetupDone && !context &&
      !process.argv.includes("--playbound-local-host") && (!process.env.PLAYBOUND_SMOKE_ROOT || process.env.PLAYBOUND_SMOKE_SETUP_OS);
    let scannedCatalog;
    const scanOnOpen = () => {
      if (reviewingLibrary || scannedCatalog === catalog || isAppQuitting || experience.deferDuringPlay(scanOnOpen)) return;
      scannedCatalog = catalog;
      void scanKnownInstalls(() => {
        if (!experience.deferDuringPlay(scanOnOpen)) return false;
        // Restart from fresh installed state, even if the catalog is unchanged.
        scannedCatalog = undefined;
        return true;
      });
    };
    const localScan = setTimeout(scanOnOpen, 3500);
    // Flight-device profiles: this PC's calibrations and the site's shared list.
    require("./services/flightProfileStore").loadLocalProfiles(app.getPath("userData"));
    void require("./services/flightProfileStore").refreshRemoteProfiles({
      userDataPath: app.getPath("userData"),
      apiBase: getApiBase(),
      headers: launcherApiHeaders(),
    });
    void (async () => {
      await refreshRemoteCatalog();
      clearTimeout(localScan);
      scanOnOpen();
      await runAutoUpdates();
      const refreshForUpdates = async () => {
        if (isAppQuitting || experience.deferDuringPlay(refreshForUpdates)) return;
        await refreshRemoteCatalog().catch(() => {});
        await runAutoUpdates().catch((err) => console.warn("[game-update]", err?.message || err));
      };
      setInterval(refreshForUpdates, AUTO_UPDATE_EVERY_MS);
      for (const entry of catalog) {
        if (
          (entry.kind === "github-installer" || entry.kind === "direct-installer") &&
          !(Array.isArray(entry.knownExePaths) && entry.knownExePaths.length > 0)
        ) {
          console.warn(`[catalog] installer ${entry.slug} is missing knownExePaths`);
        }
      }
    })();

    setupAutoUpdater();
    scheduleLibrarySync();
    if (parsedLaunch) {
      handleDeepLink(parsedLaunch);
    }
    if (!parsedLaunch || parsedLaunch.action !== "sync") {
      setTimeout(() => void startupLibrarySync(), 2_000);
    }
    app.on("activate", () => {
      if (!win || win.isDestroyed() || !win.isVisible()) void openingUpdater?.reopen();
      showMainWindow();
    });
  });

  app.on("window-all-closed", () => {
    /* Friends pop-out (or a hidden main kept for it) keeps the process alive. */
    if (friendsPopoutOpen()) {
      ensureTray();
      return;
    }
    stopLauncherPresenceLoop();
    stopRemotePlayLoop();
    if (process.platform !== "darwin") app.quit();
  });

  /*
   * A global shortcut outlives the window that registered it, so an unregister
   * on quit is not optional — Electron warns that leaving one bound can keep
   * the chord swallowed until the OS notices the process is gone.
   */
  app.on("will-quit", () => {
    globalShortcut.unregisterAll();
  });

  require("electron").autoUpdater?.on("before-quit-for-update", () => {
    isAppQuitting = true;
    const slug = installerPollSlug;
    if (slug) {
      stopExeScan(slug);
      abortInstallerPoll(slug);
      clearPendingInstaller(slug);
    }
  });
  app.on("before-quit", () => {
    telemetry.note("launcher_quit");
    experience.stopHud(true);
    experience.resetCenter();
    gamepadBridge.deactivatePlayBoundControls();
    isAppQuitting = true;
    browserGames.close();
    stopLauncherPresenceLoop();
    stopRemotePlayLoop();
    // Close any play session still open. Fire-and-forget: quitting must not
    // wait on the network, and an unreported session is better than a hang.
    void telemetry.flushOpenSessions();
    /*
     * Hand back any router mappings we opened. Also fire-and-forget, and also
     * not a correctness requirement — mappings are requested with a lease, so
     * one we fail to release expires on its own rather than lingering forever.
     */
    void portMapping.closeAllPorts();
    if (librarySyncTimer) {
      clearInterval(librarySyncTimer);
      librarySyncTimer = null;
    }
    if (signInWindow.isOpen()) {
      signInWindow.destroy();
    }
    if (friendsWin && !friendsWin.isDestroyed()) {
      friendsWin.destroy();
      friendsWin = null;
    }
    if (tray) {
      tray.destroy();
      tray = null;
    }
  });

  // macOS deep-link event (Windows/Linux use argv + second-instance instead).
  app.on("open-url", (event, url) => {
    event.preventDefault();
    handleDeepLink(parseDeepLink(url));
  });
}
