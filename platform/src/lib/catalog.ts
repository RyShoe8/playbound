import { reviewedSource } from "./artwork/reviewedMedia";
import { activeLayout } from "./artwork/selection";
import { projectGameArtwork } from "./artwork/linked";
import { visibleCatalogGames } from "./catalogCounts";
import { rankCatalog } from "./catalogSearch";
import { gameEngine } from "./gameEngines";
import { withInputGuide } from "./controls/inputGuides";
import { withSaveDefaults } from "./catalogSaveDefaults";
import { PLAY_END_MATCH } from "./admin/gameplayEvents";
import { mapSoundtrack } from "@/lib/soundtrack";
import { cache } from "react";
import { instanceMemo } from "@/lib/instanceMemo";
import { withAccurateMultiplayerFaq } from "@/lib/multiplayerFaq";
import { unstable_cache } from "next/cache";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import type { Game, Genre, LaunchMethod } from "@/lib/data/types";
import type { LauncherInstall } from "@/lib/launcherInstall";
import { withStoredLauncherFixes } from "@/lib/launcherInstall";
import { games as seedRows } from "@/lib/data/games";
import { editorial } from "@/lib/data/editorial";
import {
  DUNGEON_KEEPER_GOLD_SLUG,
  dungeonKeeperGoldHardwareRequirements,
  dungeonKeeperGoldSystemRequirements,
} from "@/lib/data/dungeonKeeperGoldSpecs";
import { launcherInstallBySlug } from "@/lib/data/launcherInstall";
import { partyMaxPlayersBySlug } from "@/lib/data/partyMaxPlayers";
import { collections } from "@/lib/data";
import { listCollections } from "@/lib/collections";
import { listDevelopers } from "@/lib/developers";
import { searchEditions } from "@/lib/editions";
import type { Edition } from "@/lib/editionTypes";
import { mongoVisibleFilter, normalizeStatus, type CatalogStatus } from "@/lib/catalogStatus";
import { normalizeQualityBar, normalizeTags, GENRES, FEATURES } from "@/lib/gamePayload";
import { accessFromDoc } from "@/lib/access/docs";
import { pickHardwareRequirements, pickSystemRequirements } from "@/lib/catalogRequirements";
import { repairMorrowindMultiplayerFromSeed } from "@/lib/catalog/morrowindMultiplayerRepair";
import { CATALOG_SLUG_BOUNDS, slugInShard } from "@/lib/catalogCacheShards";
import { catalogGameTags } from "@/lib/catalogCacheTags";

export type { Game } from "@/lib/data/types";
import type { Collection, Developer } from "@/lib/data/types";
// Developers are deliberately no longer re-exported here. They are database
// backed now, so reaching for the static list would silently serve only the
// nineteen seed entries and miss anything added through the admin — import
// from "@/lib/developers" instead.
export { collections,  };

type LeanGame = Record<string, unknown>;

// Client app IDs only. Never infer an install ID from a population counter:
// a mobile title can reference its desktop sibling there.
const externalSteamClients = new Map([
  ["star-wars-jedi-knight-jedi-academy", "6020"],
  ["star-wars-galactic-battlegrounds-saga", "356500"],
  ["ballisticng", "473770"],
  ["barotrauma", "602960"],
  ["factorio", "427520"],
  ["necesse", "1169040"],
]);

// Explicit retail clients, independent of popularity IDs and server tools.
// The fallback only applies where the store ships every listed desktop build.
const retailClients = new Map<string, { id: string; systems: string[] }>([
  ["all-walls-must-fall", "628290", "windows macos linux"],
  ["core-keeper", "1621690", "windows linux"],
  ["defilade", "5246700", "windows macos"],
  ["descent", "273570", "windows macos linux"],
  ["dont-starve-together", "322330", "windows macos linux"],
  ["dr-langeskov-the-tiger-and-the-terribly-cursed-emerald-a-whirlwind-heist", "409160", "windows macos"],
  ["fountains", "1841240", "windows macos linux"],
  ["loria", "946660", "windows macos linux"],
  ["lovers-in-a-dangerous-spacetime", "252110", "windows macos linux"],
  ["monday-night-combat", "63200", "windows"],
  ["arcane-merchant", "4086760", "windows"],
  ["ardenfall", "1154960", "windows"],
  ["smith-and-winston", "942250", "windows macos linux"],
  ["zombies-ate-my-neighbors-and-ghoul-patrol", "1137970", "windows"],
  ["party-jousting", "437900", "windows"],
  ["relic-hunters-zero-remix", "382490", "windows macos linux"],
  ["starbound", "211820", "windows macos linux"],
  ["stardew-valley", "413150", "windows macos linux"],
  ["sudden-strike-2-gold", "612520", "windows"],
  ["terraria", "105600", "windows macos linux"],
  ["terror-of-hemasaurus", "1016180", "windows"],
  ["the-forgotten-city", "874260", "windows"],
  ["ultimate-chicken-horse", "386940", "windows macos linux"],
  ["umamusume-pretty-derby", "3224770", "windows"],
  ["verde-station", "324120", "windows macos linux"],
  ["x-com-ufo-defense", "7760", "windows"],
].map(([slug, id, systems]) => [slug, { id, systems: systems.split(" ") }] as const));

function retailClient(game: Game) {
  const client = retailClients.get(game.slug);
  if (!client || (game.steamAppId && String(game.steamAppId) !== client.id)) return;
  const desktop = game.platforms.map(p => p.toLowerCase().replace(/^(mac|os x)$/, "macos"))
    .filter(p => ["windows", "macos", "linux"].includes(p));
  if (desktop.length && desktop.every(p => client.systems.includes(p))) return client;
}

// Keep curated Windows handoffs intact. These projects also publish
// universal Mac bundles and stable Flathub packages.
const nativePackages = new Map(Object.entries({
  "cataclysm-dda": {
    "app": "Cataclysm.app",
    "linux": "org.cataclysmdda.CataclysmDDA",
    "mac": "CleverRaven/Cataclysm-DDA/releases/download/0.I-1/cdda-osx-with-graphics-universal-2026-09-19-2324.dmg"
  },
  "srb2": {
    "app": "Sonic Robo Blast 2.app",
    "linux": "org.srb2.SRB2",
    "mac": "STJr/SRB2/releases/download/SRB2_release_2.2.15/SRB2-2.2.15-macOS-Installer.dmg"
  }
}));
const windowsStoreHandoffs = new Map([
  ["caravan-sandwitch", "https://store.epicgames.com/p/caravan-sandwitch-05ff58"],
  ["metal-slug-2", "https://www.gog.com/en/game/metal_slug_2"],
  ["metal-slug-4", "https://www.gog.com/en/game/metal_slug_4"],
]);

const desktopHints = new Map<string, string[]>([
  ["star-wars-jedi-knight-jedi-academy", ["GameData\\jamp.exe", "GameData\\jasp.exe"]],
  ["swat-4-gold-edition", ["Content\\System\\Swat4.exe", "ContentExpansion\\System\\Swat4X.exe"]],
  ["supreme-commander-gold-edition", ["bin\\SupremeCommander.exe", "bin\\ForgedAlliance.exe"]],
  ["s-t-a-l-k-e-r-call-of-pripyat", ["Stalker-COP.exe", "C:\\GOG Games\\S.T.A.L.K.E.R. Call of Pripyat\\Stalker-COP.exe"]],
  // Steam launch configuration and Windows retail manifests.
  ["arcane-merchant", ["Arcane Merchant.exe"]],
  ["smith-and-winston", ["SmithAndWinston.exe"]],
  ["caravan-sandwitch", ["CaravanSandWitch.exe"]],
  ["ardenfall", ["Ardenfall.exe"]],
  ["metal-slug-2", ["mslug2.exe"]],
  ["metal-slug-4", ["mslug4.exe"]],
  ["zombies-ate-my-neighbors-and-ghoul-patrol", ["ZAMN_GP.exe"]],
  // https://us.forums.blizzard.com/en/starcraft/t/solved-fix-menu-slowness-on-newer-macs-m-series/3862
  ["starcraft", ["/Applications/StarCraft/x86_64/StarCraft.app"]],
  // The Arena package spells its AppData directory "Competetive".
  // https://github.com/dginovker/bfme-linux-fix/blob/main/README.md
  ["bfme-arena", ["%APPDATA%\\BFME Competetive Arena\\BfmeFoundationProject_OnlineArena.exe", "BfmeFoundationProject_OnlineArena.exe"]],
  ["hearthstone", ["%PROGRAMFILES(X86)%\\Hearthstone\\Hearthstone.exe", "%PROGRAMFILES%\\Hearthstone\\Hearthstone.exe", "Hearthstone.exe"]],
  ["league-of-legends", ["/Applications/League of Legends.app", "C:\\Riot Games\\League of Legends\\LeagueClient.exe"]],
  ["star-wars-empire-at-war-gold-pack", ["GameData\\sweaw.exe", "Empire at War\\GameData\\sweaw.exe"]],
  // https://sites.google.com/view/marbleblastglc/system-requirements (Gold, both builds)
  ["return-to-castle-wolfenstein", ["WolfMP.exe", "WolfSP.exe"]],
  ["marble-blast", ["MarbleBlast.exe", "MarbleBlastGold.exe"]],
  ["diablo-hellfire", ["Diablo.exe"]],
  ["disciples-2-gold", ["Disciple.exe", "Discipl2.exe"]],
  ["vintage-story", ["/Applications/Vintagestory.app", "/Applications/Vintage Story.app", "~/.local/share/vintagestory/Vintagestory", "~/ApplicationData/vintagestory/Vintagestory"]],
]);
const placeholderInstallers = new Set(["cube-2-sauerbraten", "glest-and-glest-advanced-engine", "megaglest"]);

function attachLauncherInstall(game: Game, doc?: LeanGame): Game {
  const resolved = resolveLauncherInstall(game, doc);
  if (!resolved.launcherInstall) return resolved;
  const launcherInstall = withSaveDefaults(resolved.slug, resolved.launcherInstall);
  return launcherInstall === resolved.launcherInstall ? resolved : { ...resolved, launcherInstall };
}

function resolveLauncherInstall(game: Game, doc?: LeanGame): Game {
  const fromDoc = doc?.launcherInstall as LauncherInstall | null | undefined;
  // These imports point at web games. Only repair their original empty
  // desktop setup, leaving later install instructions or packages intact.
  const webGame = game.slug === "far-worlds" && game.website === "https://farworlds.com/play"
    ? game.website
    : game.slug === "vidrip-party" && game.website === "https://vidrip.party/get/?s=playbound"
      ? "https://vidrip.app/party/?s=playbound" : null;
  if (webGame && !fromDoc && !game.installSteps?.length && game.launchMethods.length === 1 &&
      game.launchMethods[0] === "install" && game.platforms.length === 1 && game.platforms[0] === "Windows") {
    return { ...game, website: webGame, browserPlayable: true, launchMethods: ["browser"],
      platforms: ["Web"], launcherInstall: undefined };
  }
  // The first itch upload is a press kit. Pin the actual playable Windows
  // ZIP and never substitute another upload if the developer removes it.
  if (game.slug === "green-and-grey" && fromDoc?.enabled && fromDoc.kind === "external" &&
      fromDoc.url === "https://prayer90.itch.io/green-and-grey" && !fromDoc.uploadId &&
      !fromDoc.repo && !fromDoc.steamAppId && !fromDoc.exeHint && !fromDoc.knownExePaths?.length &&
      !fromDoc.urlMac && !fromDoc.urlLinux && game.platforms.length === 1 && game.platforms[0] === "Windows") {
    return { ...game, launcherInstall: { ...fromDoc, kind: "itch-zip", uploadId: "11726350",
      exeHint: "greenandgrey_0.392.exe", knownExePaths: ["greenandgrey_0.392.exe"] } };
  }
  // The project link was imported with generic installer steps for all three
  // desktops. Upstream only distributes Windows and Linux x64 engine archives.
  // Leave custom packages, manual detection, disabled installs and forks alone.
  if (game.slug === "offroad-recomp" && fromDoc?.enabled && fromDoc.kind === "external" &&
      fromDoc.url === "https://github.com/deten/offroad-recomp" &&
      !fromDoc.exeHint && !fromDoc.knownExePaths?.length && !fromDoc.steamAppId &&
      (!fromDoc.repo || fromDoc.repo === "deten/offroad-recomp") &&
      !fromDoc.urlLinux && !fromDoc.urlMac && !fromDoc.urlMacX64 && !fromDoc.urlLinuxArm64 &&
      !fromDoc.assetPattern && !fromDoc.assetPatternLinux && !fromDoc.assetPatternMac) {
    const launcherInstall: LauncherInstall = {
      ...fromDoc,
      enabled: true, kind: "github-zip", repo: "deten/offroad-recomp",
      assetPattern: "^OffroadRecomp-v[0-9.]+-Windows-x64\\.zip$",
      assetPatternLinux: "^OffroadRecomp-v[0-9.]+-Linux-x64\\.tar\\.gz$",
      exeHint: "offroad-recomp", knownExePaths: ["offroad-recomp.exe", "offroad-recomp"],
      unwrapSingleRoot: true,
      note: "Installs the engine on Windows or Linux x64. Import your own compatible arcade, NES or SNES game data on first run.",
    };
    delete launcherInstall.url;
    const genericSteps = game.installSteps?.some(step =>
      step.platform === "macos" && step.text.startsWith("Open the downloaded .dmg"));
    return {
      ...game, launcherInstall,
      platforms: game.platforms.filter(p => !/^(macos|mac|os x)$/i.test(p)),
      installSteps: genericSteps || !game.installSteps?.length ? [
        { platform: "all", text: "Install Offroad Recomp in PlayBound or download the x64 release for your system from the project’s GitHub releases." },
        { platform: "windows", text: "For manual setup, extract the Windows ZIP to a writable folder and run offroad-recomp.exe." },
        { platform: "linux", text: "For manual setup, extract the Linux tar.gz archive and run offroad-recomp from the extracted folder." },
        { platform: "all", text: "On first launch, select your own compatible arcade, NES or SNES game files. Choose Options > Players to assign each driver a controller." },
      ] : game.installSteps,
    };
  }
  const seed = seedBySlug.get(game.slug)?.launcherInstall || launcherInstallBySlug[game.slug];
  if (fromDoc?.enabled && fromDoc?.kind) {
    const merged: LauncherInstall = { ...fromDoc };
    if (merged.kind === "external") {
      // Only upgrade the original experience link. An explicit custom client,
      // alternative store or disabled acquisition must keep its own settings.
      if (game.slug === "volleyball-legends" &&
          merged.url === "https://www.roblox.com/games/73956553001240/Volleyball-Legends" &&
          !merged.exeHint && !merged.knownExePaths?.length && !merged.steamAppId) {
        Object.assign(merged, launcherInstallBySlug["volleyball-legends"]);
      }
      if (placeholderInstallers.has(game.slug) && seed?.kind === "direct-installer" &&
          /^https?:\/\/(?:www\.)?example\.com\/?$/i.test(merged.url ?? "") &&
          !merged.knownExePaths?.length && !merged.exeHint && !merged.steamAppId) {
        Object.assign(merged, seed);
      }
      if (game.slug === "starcraft" && merged.kind === "external" && !merged.steamAppId &&
          !merged.urlLinux && !merged.urlLinuxArm64 && merged.url === "https://download.battle.net/en-us/desktop") {
        merged.urlLinux = "https://lutris.net/games/starcraft/";
      }
      const native = nativePackages.get(game.slug);
      if (native && !merged.steamAppId) {
        if (!merged.urlMac && !merged.urlMacX64) {
          merged.urlMac = "https://github.com/" + native.mac;
          merged.knownExePaths = [...new Set([...(merged.knownExePaths ?? []),
            "/Applications/" + native.app, "~/Applications/" + native.app])];
        }
        if (!merged.urlLinux && !merged.urlLinuxArm64) {
          merged.urlLinux = "https://dl.flathub.org/repo/appstream/" + native.linux + ".flatpakref";
        }
      }
      if (game.slug === "sensible-world-of-soccer" &&
          /^https:\/\/(?:www\.)?gog\.com\/(?:[a-z-]+\/)?game\/sensible_world_of_soccer_9697(?:[/?#]|$)/i.test(merged.url ?? "")) {
        const folder = "Sensible World of Soccer 96-97";
        merged.registryTitles = [...new Set([...(merged.registryTitles ?? []), folder, "Sensible World of Soccer 96/97"])];
        // Never match a bare DOSBox.exe from some other GOG package.
        const roots = ["%PROGRAMFILES(X86)%\\GOG Galaxy\\Games", "%PROGRAMFILES%\\GOG Galaxy\\Games", "C:\\GOG Games"];
        merged.knownExePaths = [...new Set([...(merged.knownExePaths ?? []),
          ...roots.map(root => root + "\\" + folder + "\\DOSBOX\\DOSBox.exe")])];
      }
      if (game.slug === "norco-act-one" && merged.url === "https://www.gog.com/en/game/norco_act_one") {
        // GOG macOS build 55434783140973233. The Windows folder is shared
        // with the full game, so require the Act One title or product ID.
        merged.knownExePaths = [...new Set([...(merged.knownExePaths ?? []),
          "/Applications/NORCO Act One.app", "~/Applications/NORCO Act One.app",
          "/Applications/GOG Galaxy/Games/NORCO Act One.app"])];
        merged.registryTitles = [...new Set([...(merged.registryTitles ?? []), "NORCO Act One"])];
      }
      if (game.slug === "hand-to-hand-wizardry" &&
          merged.url === "https://store.epicgames.com/p/hand-to-hand-wizardry-33dd53") {
        merged.registryTitles = [...new Set([...(merged.registryTitles ?? []), "Hand To Hand Wizardry"])];
      }
      const hints = desktopHints.get(game.slug);
      if (hints) merged.knownExePaths = Array.from(new Set([...(merged.knownExePaths ?? []), ...hints]));
      // Empty CMS defaults can shadow curated store detection. Keep the
      // destination and all explicit hints, including third-party overrides.
      if (seed?.kind === "external" && !merged.knownExePaths?.length && !merged.exeHint &&
          seed.knownExePaths?.length && seed.knownExePaths.every(name => /^[a-z0-9_. -]+\.exe$/i.test(name))) {
        merged.knownExePaths = [...seed.knownExePaths];
      }
      const steamId = externalSteamClients.get(game.slug) ?? retailClient(game)?.id;
      if (steamId && !merged.steamAppId && (!game.steamAppId || String(game.steamAppId) === steamId) &&
          !/^(?:steam:|https?:\/\/store\.steampowered\.com\/app\/)/i.test(merged.url ?? "")) {
        merged.steamAppId = steamId;
      }
    }
    if (!merged.connectArgs?.length && seed?.connectArgs?.length) {
      merged.connectArgs = seed.connectArgs;
    }
    if (!merged.steamPrerequisites?.length && seed?.steamPrerequisites?.length) {
      merged.steamPrerequisites = seed.steamPrerequisites;
    }
    // A content overlay can safely fill in only when the stored recipe has no
    // value. This keeps existing database curation authoritative while letting
    // a narrowly-scoped launcher repair (such as Daggerfall's free game data)
    // reach already-stored catalog rows without a database write.
    if (!merged.overlayUrl && seed?.overlayUrl) merged.overlayUrl = seed.overlayUrl;
    if (!merged.overlayFileName && seed?.overlayFileName) merged.overlayFileName = seed.overlayFileName;
    if (!merged.overlayDest && seed?.overlayDest) merged.overlayDest = seed.overlayDest;
    if (!merged.unwrapSingleRoot && seed?.unwrapSingleRoot) merged.unwrapSingleRoot = true;
    if (!merged.needsDosBox && seed?.needsDosBox) merged.needsDosBox = true;
    if (!merged.needsDotNetMajor && seed?.needsDotNetMajor) {
      merged.needsDotNetMajor = seed.needsDotNetMajor;
    }
    if (game.slug === "unknown-horizons") {
      // Only the exact upstream Inno installer has a known Wine layout.
      if (seed?.urlMac && merged.kind === "direct-installer" && merged.url === seed.url &&
          (!merged.urlMac || merged.urlMac === seed.urlMac) && !merged.urlMacX64) {
        merged.urlMac = seed.urlMac;
        const prefixPaths = seed.knownExePaths?.filter(p => p.startsWith("%COMPAT_PREFIXES%/")) ?? [];
        merged.knownExePaths = [...new Set([...(merged.knownExePaths ?? []), ...prefixPaths])];
        if (seed.note && !merged.note?.includes(seed.note)) {
          merged.note = [merged.note, seed.note].filter(Boolean).join(" ");
        }
        const defaults = seed.fixes?.compatibility;
        const current = merged.fixes?.compatibility;
        if (defaults && "darwin" in defaults && defaults.darwin &&
            (!current || (!("preferredRunners" in current) && !current.darwin && !current.default))) {
          merged.fixes = { ...merged.fixes, compatibility: { ...current, darwin: defaults.darwin } };
        }
      }
    } else if (!merged.urlMac && seed?.urlMac) merged.urlMac = seed.urlMac;
    if (!merged.urlLinux && seed?.urlLinux) merged.urlLinux = seed.urlLinux;
    if (!merged.launchArgs?.length && seed?.launchArgs?.length) merged.launchArgs = seed.launchArgs;
    // ET: Legacy has no GitHub release assets and the former database recipe
    // was an external download-page hand-off. Serve the verified official
    // archive recipe at read time until that one game is next edited; this is
    // deliberately read-only and leaves every stored catalog field intact.
    if (
      game.slug === "wolfenstein-enemy-territory" &&
      seed?.kind === "direct-zip" &&
      (merged.kind === "github-zip" || merged.kind === "external")
    ) {
      merged.kind = seed.kind;
      merged.url = seed.url;
      merged.fileName = seed.fileName;
      merged.checksumMd5 = seed.checksumMd5;
      merged.exeHint = seed.exeHint;
      merged.versionLabel = seed.versionLabel;
    }
    // tes-arena: a PlayBound OpenTESArena zip was previously saved as the
    // parent game recipe. That package is the engine edition; the original
    // freeware files are a separate archive. Restore the seed until Mongo is
    // next saved for this slug.
    if (
      game.slug === "tes-arena" &&
      seed?.kind === "direct-zip" &&
      typeof merged.url === "string" &&
      /OpenTESArena/i.test(merged.url)
    ) {
      merged.kind = seed.kind;
      merged.url = seed.url;
      merged.fileName = seed.fileName;
      merged.exeHint = seed.exeHint;
      merged.knownExePaths = seed.knownExePaths;
      merged.versionLabel = seed.versionLabel;
      merged.note = seed.note;
      if (seed.needsDosBox) merged.needsDosBox = true;
    }
    // The parent Daggerfall record accidentally received the Unity edition's
    // package. Keep the parent/default on Classic DOS; Unity has its own
    // edition and verified package.
    if (
      game.slug === "daggerfall" &&
      seed?.kind === "direct-zip" &&
      (/DaggerfallUnity/i.test(String(merged.exeHint || "")) ||
        /Daggerfall-Unity|dfu_/i.test(String(merged.url || merged.fileName || "")))
    ) {
      merged.kind = seed.kind;
      merged.url = seed.url;
      merged.fileName = seed.fileName;
      merged.versionLabel = seed.versionLabel;
      merged.exeHint = seed.exeHint;
      merged.knownExePaths = seed.knownExePaths;
      merged.launchArgs = seed.launchArgs;
      merged.note = seed.note;
      merged.repo = null;
      merged.assetPattern = null;
      merged.overlayUrl = null;
      merged.overlayFileName = null;
      merged.overlayDest = null;
      if (seed.needsDosBox) merged.needsDosBox = true;
    }
    if (
      game.slug === "the-dark-mod" &&
      (merged.exeHint?.includes("tdm_installer") || !merged.knownExePaths?.length)
    ) {
      merged.exeHint = seed?.exeHint || "TheDarkModx64|TheDarkMod|DarkMod";
      merged.knownExePaths = seed?.knownExePaths || [
        "%GAMES%\\the-dark-mod\\TheDarkModx64.exe",
        "%GAMES%\\the-dark-mod\\TheDarkMod.exe",
        "%PROGRAMFILES%\\TheDarkMod\\TheDarkModx64.exe",
        "%PROGRAMFILES(X86)%\\TheDarkMod\\TheDarkModx64.exe",
        "%PROGRAMFILES%\\The Dark Mod\\TheDarkModx64.exe",
        "%PROGRAMFILES(X86)%\\The Dark Mod\\TheDarkModx64.exe",
        "TheDarkModx64.exe",
        "TheDarkMod.exe",
        "DarkMod.exe",
      ];
      if (seed?.registryTitles) merged.registryTitles = seed.registryTitles;
    }
    if (
      game.slug === "castlevania-revamped" &&
      seed?.kind === "direct-zip" &&
      (typeof merged.url !== "string" || /archive\/refs\/heads\/main\.zip/i.test(merged.url))
    ) {
      merged.kind = seed.kind;
      merged.url = seed.url;
      merged.urlLinux = seed.urlLinux;
      merged.fileName = seed.fileName;
      merged.exeHint = seed.exeHint;
      merged.knownExePaths = seed.knownExePaths;
      merged.versionLabel = seed.versionLabel;
      merged.note = seed.note;
    }
    // GoldenEye: Source — gesource_run exits 0 after handing off to hl2.exe.
    // Without hl2 in exeHint, spawnTrackedExe treats a successful Steam handoff
    // as EARLY_EXIT. Seed fills missing/outdated Mongo recipes at read time.
    if (game.slug === "goldeneye-source" && seed?.exeHint) {
      if (!merged.exeHint || !/\bhl2\b/i.test(String(merged.exeHint))) {
        merged.exeHint = seed.exeHint;
      }
      if (seed.note) merged.note = seed.note;
    }
    return { ...game, launcherInstall: merged };
  }
  // With no stored recipe, recognize only these exact Windows products.
  // Keep the original acquisition URL, including the Epic giveaway.
  const product = windowsStoreHandoffs.get(game.slug);
  if (product && !seed && !fromDoc?.kind && fromDoc?.enabled !== false &&
      [game.website, game.epicStoreUrl, game.gogStoreUrl].includes(product) &&
      game.launchMethods.includes("install") &&
      game.platforms?.some(p => p.toLowerCase() === "windows")) {
    return { ...game, launcherInstall: withStoredLauncherFixes({
      enabled: true, kind: "external", url: product,
      knownExePaths: desktopHints.get(game.slug)?.slice(),
      registryTitles: [game.title],
    }, fromDoc) };
  }
  const client = retailClient(game);
  if (seed) {
    const recipe = withStoredLauncherFixes(seed, fromDoc);
    const launcherInstall = client && recipe.kind === "external" && !recipe.steamAppId &&
      /^(?:goggalaxy:|https:\/\/(?:www\.)?gog\.com\/)/i.test(recipe.url ?? "")
      ? { ...recipe, steamAppId: client.id } : recipe;
    return repairControllerClaims(repairBrowserOnlyFromSeed({ ...game, launcherInstall }));
  }
  if (client && !fromDoc?.kind && fromDoc?.enabled !== false && game.launchMethods.includes("install")) {
    const keepStore = (game.slug === "smith-and-winston" || game.slug === "arcane-merchant") &&
      /^https:\/\/(?:[\w-]+\.itch\.io|(?:www\.)?findiestudio[s]?\.com)\//i.test(game.website);
    const url = keepStore || /^https:\/\/(?:www\.)?gog\.com\/(?:[a-z-]+\/)?game\/[\w-]+/i.test(game.website)
      ? game.website : "https://store.steampowered.com/app/" + client.id + "/";
    return { ...game, launcherInstall: withStoredLauncherFixes({
      enabled: true, kind: "external", url, steamAppId: client.id,
      ...(desktopHints.has(game.slug) ? { knownExePaths: desktopHints.get(game.slug)?.slice() } : {}),
    }, fromDoc) };
  }
  return repairControllerClaims(repairBrowserOnlyFromSeed(game));
}

/**
 * When seed drops a desktop install (e.g. wipEout → browser-only), stale Mongo
 * fields must not keep offering a Windows zip or Phantom Edition paths.
 */
function repairBrowserOnlyFromSeed(game: Game): Game {
  const seed = seedBySlug.get(game.slug);
  if (!seed?.launchMethods?.includes("browser") || seed.launchMethods.includes("install")) {
    return game;
  }
  if (seed.launcherInstall?.enabled && seed.launcherInstall?.kind) {
    return game;
  }
  return {
    ...game,
    tagline: seed.tagline || game.tagline,
    description: seed.description || game.description,
    platforms: seed.platforms?.length ? seed.platforms : game.platforms,
    features: seed.features?.length ? seed.features : game.features,
    launchMethods: seed.launchMethods,
    browserPlayable: true,
    steamDeck: seed.steamDeck ?? false,
    sizeMB: seed.sizeMB ?? game.sizeMB,
    website: seed.website || game.website,
    githubRepo: seed.githubRepo,
    launcherInstall: undefined,
  };
}

/*
 * Space Station 14 is keyboard/mouse roleplay. A stale Mongo feature list still
 * carried "Controller Support", which made the launcher offer a pad modal that
 * cannot deliver a playable gamepad experience.
 */
function repairControllerClaims(game: Game): Game {
  if (game.slug !== "space-station-14") return withInputGuide(game);
  const features = (game.features || []).filter(
    (f) => String(f).toLowerCase() !== "controller support"
  );
  if (features.length === (game.features || []).length) return game;
  return { ...game, features };
}

const ALLOWED_GENRES = new Set<string>(GENRES);
const ALLOWED_FEATURES = new Set<string>(FEATURES);

function sanitizeGenres(genres: Genre[]): Genre[] {
  return genres.filter((g) => ALLOWED_GENRES.has(g));
}

function sanitizeTags(tags: string[]): string[] {
  const normalized = normalizeTags(tags);
  return Array.isArray(normalized) ? (normalized as string[]) : tags;
}

function sanitizeFeatures(features: string[]): string[] {
  return features.filter((f) => ALLOWED_FEATURES.has(f));
}

function pickPlatforms(docPlatforms?: string[], seedPlatforms?: string[]): string[] {
  // If the curated seed restricts platforms to Windows-only or Windows+Web (no native macOS or Linux packages),
  // honor the seed platforms so macOS/Linux users receive accurate guidance.
  if (
    seedPlatforms?.length &&
    !seedPlatforms.includes("macOS") &&
    !seedPlatforms.includes("Linux")
  ) {
    return seedPlatforms;
  }
  // If the stored document has only ["Web"] (common artifact of website scraper),
  // but seed defines real client platforms, honor the curated seed platforms.
  if (
    seedPlatforms?.length &&
    (!docPlatforms?.length || (docPlatforms.length === 1 && docPlatforms[0] === "Web" && !seedPlatforms.includes("Web")))
  ) {
    return seedPlatforms;
  }
  return docPlatforms?.length ? docPlatforms : (seedPlatforms ?? []);
}

export function toGame(doc: LeanGame): Game {
  return projectGameArtwork(gameForCache(doc));
}

// Keep deployment-specific artwork outside the shared Next cache.
function gameForCache(doc: LeanGame): Game {
  const seed = seedBySlug.get(String(doc.slug));
  const extra = overlayForMongoOnly(String(doc.slug));
  const status = normalizeStatus(doc);

  // Scraped website imports often set tagline = description.slice(0, 200). If seed has a distinct tagline, use it.
  const docTagline = String(doc.tagline || "").trim();
  const docDesc = String(doc.description || "").trim();
  const tagline =
    docTagline && (!docDesc || docTagline !== docDesc || !seed?.tagline)
      ? docTagline
      : seed?.tagline || docTagline || "";

  // Scraped website imports default to ["browser"] and browserPlayable: true.
  // If seed defines install recipes and browserPlayable: false, do not let scraped web defaults stick.
  const isScrapedWebDefault =
    doc.browserPlayable === true &&
    Array.isArray(doc.launchMethods) &&
    doc.launchMethods.length === 1 &&
    doc.launchMethods[0] === "browser" &&
    seed?.browserPlayable === false &&
    seed?.launchMethods?.includes("install");

  const launchMethods = isScrapedWebDefault
    ? (seed?.launchMethods ?? ["install"])
    : (doc.launchMethods as LaunchMethod[])?.length
      ? (doc.launchMethods as LaunchMethod[])
      : (seed?.launchMethods ?? ["install"]);

  const browserPlayable = isScrapedWebDefault
    ? false
    : Boolean(doc.browserPlayable ?? seed?.browserPlayable);

  const base: Game = {
    slug: String(doc.slug),
    title: String(doc.title) || seed?.title || "",
    tagline,
    description: docDesc || seed?.description || "",
    developerSlug: String(doc.developerSlug) || seed?.developerSlug || "",
    genres: (() => {
      const fromDoc = sanitizeGenres((doc.genres as Genre[]) ?? []);
      return fromDoc.length ? fromDoc : (seed?.genres ?? []);
    })(),
    // An empty list is a decision to show no tags, so only a missing field uses the seed.
    tags: sanitizeTags(Array.isArray(doc.tags) ? (doc.tags as string[]) : (seed?.tags ?? [])),
    aliases: (doc.aliases as string[])?.length ? (doc.aliases as string[]) : (seed?.aliases ?? []),
    engine: gameEngine(String(doc.slug), doc.engine),
    license: String(doc.license) || seed?.license || "",
    releaseYear: (typeof doc.releaseYear === "number" && doc.releaseYear >= 1970 ? doc.releaseYear : seed?.releaseYear) || 0,
    sizeMB: (typeof doc.sizeMB === "number" && doc.sizeMB > 0 ? doc.sizeMB : seed?.sizeMB) || 0,
    // Mongo is authoritative for visibility. A seed only fills editorial
    // fields that are absent from an older document; it must never turn an
    // explicitly drafted game back into a public one.
    status,
    platforms: pickPlatforms(doc.platforms as string[], seed?.platforms),
    features: (() => {
      const fromDoc = sanitizeFeatures((doc.features as string[]) ?? []);
      return fromDoc.length ? fromDoc : (seed?.features ?? []);
    })(),
    hasControllerSupport: typeof doc.hasControllerSupport === "boolean" ? doc.hasControllerSupport : undefined,
    hasFlightstickSupport: typeof doc.hasFlightstickSupport === "boolean" ? doc.hasFlightstickSupport : undefined,
    maxPlayers:
      typeof doc.maxPlayers === "number"
        ? doc.maxPlayers
        : partyMaxPlayersBySlug[String(doc.slug)] ??
          (typeof seed?.maxPlayers === "number" ? seed.maxPlayers : null),
    launchMethods,
    browserPlayable,
    steamDeck: Boolean(doc.steamDeck ?? seed?.steamDeck),
    website: String(doc.website) || seed?.website || "",
    steamAppId: (doc.steamAppId as string) || seed?.steamAppId,
    androidStoreUrl: (doc.androidStoreUrl as string) || seed?.androidStoreUrl,
    iosStoreUrl: (doc.iosStoreUrl as string) || seed?.iosStoreUrl,
    githubRepo: (doc.githubRepo as string) || seed?.githubRepo,
    gameOfWeek: Boolean(doc.gameOfWeek ?? seed?.gameOfWeek),
    hiddenGem: Boolean(doc.hiddenGem ?? seed?.hiddenGem),
    multiPassExclusive: doc.multiPassExclusive===true,
    masterCopy: Boolean(doc.masterCopy ?? seed?.masterCopy),
    complete: Boolean(doc.complete ?? seed?.complete),
    // Left undefined when unclassified, which every consumer reads as free.
    access: accessFromDoc(doc.access) ?? seed?.access,
    art: (doc.art as Game["art"]) || seed?.art || { from: "#1e293b", to: "#64748b", icon: "Gamepad2" },
    ...(!!doc.mediaLayout && { mediaLayout: activeLayout(doc.mediaLayout, reviewedSource({
      title: String(doc.title), product: String(doc.steamAppId || doc.githubRepo || doc.website || ""),
      cover: doc.coverImage as string, shots: doc.screenshots as string[],
    }, { slug: String(doc.slug), status })) }),
    coverImage: (doc.coverImage as string) || usableSeedMedia(seed?.coverImage),
    screenshots: (doc.screenshots as string[])?.length
      ? (doc.screenshots as string[])
      : usableSeedScreenshots(seed?.screenshots),
    videos: (doc.videos as string[])?.length ? (doc.videos as string[]) : seed?.videos,
    systemRequirements: pickSystemRequirements(
      doc.systemRequirements,
      seed?.systemRequirements,
      extra?.systemRequirements
    ),
    hardwareRequirements: pickHardwareRequirements(
      doc.hardwareRequirements as Game["hardwareRequirements"],
      seed?.hardwareRequirements,
      extra?.hardwareRequirements
    ),

    /*
     * Live only. There is no seed for controls and there should not be: the
     * whole point is that a person documented them against the game, so a
     * build-time copy could only ever be a stale guess at that.
     */
    controls: (doc.controls as Game["controls"]) ?? undefined,

    verdictHighlight: (doc.verdictHighlight as string | undefined)?.trim() || undefined,
    qualityBar:
      normalizeQualityBar(
        (doc.qualityBar && typeof doc.qualityBar === "object" && (doc.qualityBar as { verdict?: string }).verdict)
          ? (doc.qualityBar as Parameters<typeof normalizeQualityBar>[0])
          : seed?.qualityBar ?? extra?.qualityBar
      ) ?? undefined,
    longDescription:
      (doc.longDescription as string) || seed?.longDescription || extra?.longDescription,
    whyWePickedIt:
      (doc.whyWePickedIt as string) || seed?.whyWePickedIt || extra?.whyWePickedIt,
    thatOneThing:
      (doc.thatOneThing as string) || seed?.thatOneThing || extra?.thatOneThing,
    installSteps:
      (doc.installSteps as Game["installSteps"])?.length
        ? (doc.installSteps as Game["installSteps"])
        : seed?.installSteps ?? extra?.installSteps,
    firstPlaySteps:
      (doc.firstPlaySteps as Game["firstPlaySteps"])?.length
        ? (doc.firstPlaySteps as Game["firstPlaySteps"])
        : seed?.firstPlaySteps ?? [],
    multiplayerGamingSteps:
      (doc.multiplayerGamingSteps as Game["multiplayerGamingSteps"])?.length
        ? (doc.multiplayerGamingSteps as Game["multiplayerGamingSteps"])
        : seed?.multiplayerGamingSteps ?? [],
    faq: (doc.faq as Game["faq"])?.length
      ? (doc.faq as Game["faq"])
      : seed?.faq ?? extra?.faq,
    bestFor: (doc.bestFor as string[])?.length
      ? (doc.bestFor as string[])
      : seed?.bestFor ?? extra?.bestFor,
    notFor: (doc.notFor as string[])?.length
      ? (doc.notFor as string[])
      : seed?.notFor ?? extra?.notFor,
    comparableTo: (doc.comparableTo as string[])?.length
      ? (doc.comparableTo as string[])
      : seed?.comparableTo ?? extra?.comparableTo,
    soundtrack: mapSoundtrack(doc.soundtrack),
    adminUpdatedAt: (doc as { adminUpdatedAt?: Date | null }).adminUpdatedAt
      ? new Date((doc as { adminUpdatedAt: Date }).adminUpdatedAt).toISOString()
      : null,
    updatedAt: (doc as { adminUpdatedAt?: Date | null }).adminUpdatedAt
      ? new Date((doc as { adminUpdatedAt: Date }).adminUpdatedAt).toISOString()
      : (doc as { updatedAt?: Date }).updatedAt
      ? new Date((doc as { updatedAt: Date }).updatedAt).toISOString()
      : undefined,
    publishedAt: (doc as { publishedAt?: Date | null }).publishedAt
      ? new Date((doc as { publishedAt: Date }).publishedAt).toISOString()
      : undefined,
    createdAt: (doc as { createdAt?: Date }).createdAt
      ? new Date((doc as { createdAt: Date }).createdAt).toISOString()
      : undefined,
    communityLinks: mapCommunityLinks(doc.communityLinks) || seed?.communityLinks,
    playboundSupported: doc.playboundSupported !== false,
    epicStoreUrl: (doc.epicStoreUrl as string) || undefined,
    gogStoreUrl: (doc.gogStoreUrl as string) || undefined,
    externalIds: (doc.externalIds as Game["externalIds"]) || undefined,
  };
  return withAccurateMultiplayerFaq(
    repairControllerClaims(
      repairBrowserOnlyFromSeed(attachLauncherInstall(repairMorrowindMultiplayerFromSeed(base, seed), doc))
    )
  );
}

function mapCommunityLinks(raw: unknown): Game["communityLinks"] | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const links = raw as {
    officialDiscord?: {
      inviteUrl?: string | null;
      serverName?: string | null;
      verified?: boolean;
      verifiedSourceUrl?: string | null;
      verifiedAt?: Date | string | null;
    };
  };
  const official = links.officialDiscord;
  const out: NonNullable<Game["communityLinks"]> = {};
  if (official?.inviteUrl) {
    out.officialDiscord = {
      inviteUrl: official.inviteUrl,
      serverName: official.serverName || undefined,
      verified: Boolean(official.verified),
      verifiedSourceUrl: official.verifiedSourceUrl || undefined,
      verifiedAt: official.verifiedAt
        ? new Date(official.verifiedAt).toISOString()
        : undefined,
    };
  }
  return out.officialDiscord ? out : undefined;
}

// The fallback list must agree with detail lookup when legacy rows share a slug.
const seedGames = [...new Map(seedRows.map(game => [game.slug, game])).values()];

/** Seed lookup, used to backfill editorial fields absent from DB documents. */
const seedBySlug = new Map<string, Game>();
for (const g of seedGames) {
  seedBySlug.set(g.slug, g);
  if (g.aliases) {
    for (const alias of g.aliases) {
      const lower = alias.toLowerCase();
      if (!seedBySlug.has(lower)) {
        seedBySlug.set(lower, g);
      }
    }
  }
}

/** Mongo-only titles with overlay copy/specs and no games.ts stub. */
function overlayForMongoOnly(slug: string) {
  if (slug !== DUNGEON_KEEPER_GOLD_SLUG) return undefined;
  const ed = editorial[slug];
  return {
    ...(ed ?? {}),
    systemRequirements: dungeonKeeperGoldSystemRequirements,
    hardwareRequirements: dungeonKeeperGoldHardwareRequirements,
  };
}

function seedGameWithInstall(g: Game): Game {
  const seed = seedBySlug.get(g.slug);
  return repairControllerClaims(
    repairBrowserOnlyFromSeed(
      attachLauncherInstall(repairMorrowindMultiplayerFromSeed({ ...g, tags: sanitizeTags(g.tags ?? []), engine: gameEngine(g.slug, g.engine) }, seed || g))
    )
  );
}

/** Seed local /games/... paths mostly 404; only keep remote seed media. */
function usableSeedMedia(url?: string): string | undefined {
  const value = String(url || "").trim();
  if (!value || value.startsWith("/games/")) return undefined;
  return value;
}

function usableSeedScreenshots(urls?: string[]): string[] | undefined {
  if (!urls?.length) return undefined;
  const kept = urls.map((u) => usableSeedMedia(u)).filter((u): u is string => Boolean(u));
  return kept.length ? kept : undefined;
}

async function fromMongo(
  filter: Record<string, unknown> = {},
  mapGame: (doc: LeanGame) => Game = toGame,
): Promise<Game[]> {
  try {
    await dbConnect();
    const docs = await CatalogGame.find(filter).sort({ title: 1 }).lean();
    return docs.map((d) => mapGame(d as LeanGame));
  } catch (err) {
    console.error("[catalog] Mongo read failed:", err);

    /*
     * Two different failures, two different right answers.
     *
     * At build time the deploy must not depend on the database being up.
     * Throwing here turned an Atlas wobble into a red build twice in one
     * evening, and a deploy that cannot ship is worse than one shipping
     * slightly stale content — especially since these pages revalidate within
     * minutes of the first request. So the build falls back to seed, which is
     * real content and never empty.
     *
     * At request time it rethrows. Returning [] made a failed read
     * indistinguishable from an empty catalog, and that is how a games page
     * with no games got served for hours: silently, with nothing to notice.
     * Throwing makes Next keep serving the last good page instead of replacing
     * it with nothing, and only a genuinely empty collection renders as empty.
     */
    if (!process.env.MONGODB_URI || process.env.NEXT_PHASE === "phase-production-build") {
      console.warn(
        `[catalog] Falling back to ${seedGames.length} seed games.`
      );
      return seedGames.map(seedGameWithInstall);
    }

    throw new Error(
      `Catalog read failed: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

/**
 * Published games for the public site, memoized for the lifetime of one
 * request.
 *
 * Nearly every catalog helper below is a filter over the full list, and a
 * single page routinely calls several of them (the home page alone wants the
 * game of the week, the full list and the hidden gems). Without `cache()` each
 * of those re-queried Mongo. Reading once and filtering in memory also lets us
 * drop the old countDocuments() probe, which doubled the round trips just to
 * decide whether the collection was empty — an empty result says the same
 * thing for free.
 */
async function readVisibleGames(
  includeTesting: boolean,
  lower?: string,
  upper?: string
): Promise<Game[]> {
  const filter = {
    ...mongoVisibleFilter({ includeTesting }),
    playboundSupported: { $ne: false },
    ...(lower || upper ? { slug: { ...(lower ? { $gte: lower } : {}), ...(upper ? { $lt: upper } : {}) } } : {}),
  };
  const games = await fromMongo(filter, gameForCache);
  // fromMongo uses the seed catalog during builds. Apply the same range to
  // that fallback so every seed game appears in exactly one shard.
  return lower || upper ? games.filter((game) => slugInShard(game.slug, lower, upper)) : games;
}

/**
 * Two layers on purpose, because they solve different problems.
 *
 * `cache()` dedupes within a single request — the reason it was here already.
 * `unstable_cache` persists across requests, which is what the pages actually
 * needed: every page calls getServerSession (see requestIncludesTesting), which
 * makes it dynamic and therefore never CDN-cached, so each visitor was paying
 * this query from scratch. Tagged so admin writes can drop it immediately
 * rather than serving a stale catalog for the full window.
 */
async function readCachedVisibleGames(includeTesting: boolean): Promise<Game[]> {
  // The full published catalog exceeded Next's 2 MiB limit for one
  // unstable_cache value. The indexed slug ranges keep each cache entry small
  // while preserving the full Game objects needed by detail pages. Limit cold
  // refreshes to two concurrent Mongo reads to protect the connection pool.
  const bounds: Array<string | undefined> = [undefined, ...CATALOG_SLUG_BOUNDS, undefined];
  const shards: Game[][] = [];
  for (let index = 0; index < bounds.length - 1; index += 2) {
    const batch = [index, index + 1].filter((i) => i < bounds.length - 1);
    shards.push(...(await Promise.all(batch.map((i) => {
      const lower = bounds[i];
      const upper = bounds[i + 1];
      return unstable_cache(
        () => readVisibleGames(includeTesting, lower, upper),
        ["catalog-games", "slug-shard-v2", includeTesting ? "with-testing" : "published", lower ?? "", upper ?? ""],
        { revalidate: 300, tags: ["catalog"] }
      )();
    }))));
  }
  // Match Mongo's default binary title sort rather than changing catalog
  // ordering when the results from separate ranges are joined.
  // Project once per instance memo refresh, outside the five-minute shard cache.
  return shards.flat().map(projectGameArtwork).sort((a, b) => a.title < b.title ? -1 : a.title > b.title ? 1 : 0);
}

// Copied per call so a caller sorting the list in place cannot reorder it for
// every other request sharing the instance memo.
const CATALOG_MEMO_MS = 20_000;
const loadPublishedGames = cache(async () => [...await instanceMemo("catalog:published", CATALOG_MEMO_MS, () => readCachedVisibleGames(false))]);
const loadPublishedAndTestingGames = cache(async () => [...await instanceMemo("catalog:with-testing", CATALOG_MEMO_MS, () => readCachedVisibleGames(true))]);

/** Visible catalog. Pass `includeTesting` for admin viewers (published + testing + ready). */
export async function listGames(opts?: { includeTesting?: boolean }): Promise<Game[]> {
  return visibleCatalogGames(await (opts?.includeTesting ? loadPublishedAndTestingGames() : loadPublishedGames()));
}

/**
 * The slice of a game the friends/party path needs — and nothing else.
 *
 * `resolveJoinCapability` takes a `Pick` of five fields and `supportsMultiplayer`
 * additionally reads `launchMethods`; a friends list otherwise only wants
 * slug -> title. Six fields, out of a document carrying descriptions, media,
 * screenshots, system requirements, FAQ and install recipes.
 */
export type JoinCatalogGame = Pick<
  Game,
  "slug" | "title" | "features" | "tags" | "launchMethods" | "browserPlayable"
>;

/**
 * Exported for the equivalence test in catalogJoinProjection.test.ts, which
 * asserts that a projected game resolves the same join capability as the full
 * one for every game in the catalog. If `supportsMultiplayer` or
 * `resolveJoinCapability` grows a new field, that test is what fails.
 */
export function toJoinCatalogGame(game: Game): JoinCatalogGame {
  return {
    slug: game.slug,
    title: game.title,
    features: game.features,
    tags: game.tags,
    launchMethods: game.launchMethods,
    browserPlayable: game.browserPlayable,
  };
}

/**
 * A separate cache entry holding only those six fields.
 *
 * `unstable_cache` stores its value as a JSON string and calls JSON.parse on
 * every hit, not just on a miss (next/dist/server/web/spec-extension/
 * unstable-cache.js). So a cache hit is not free: it costs a full deserialize
 * of whatever was cached. Measured against the seed catalog that is 607 KB and
 * ~1.9ms to reach six fields totalling 25.8 KB — and `listFriendsForUser` is on
 * /api/friends and /api/party-sync, which a party polls every 3 seconds.
 *
 * Deliberately derived by running the same `readVisibleGames` -> `toGame`
 * pipeline and projecting the result, rather than by querying Mongo with a
 * projection. `toGame` merges each document against its seed entry field by
 * field, so a second reader that skipped it would quietly answer differently
 * about launchMethods or browserPlayable for any game relying on that merge —
 * and "joinable" changing for some games is a far worse outcome than the
 * duplicate read this costs once per revalidate window.
 *
 * Carries the `catalog` tag, so an admin write drops this alongside the full
 * entries instead of leaving the two to disagree.
 */
const loadJoinCatalog = cache(async (): Promise<JoinCatalogGame[]> =>
  unstable_cache(
    async () => (await readVisibleGames(true)).map(toJoinCatalogGame),
    ["catalog-games", "join"],
    { revalidate: 300, tags: ["catalog"] }
  )()
);

const loadPublishedJoinCatalog = cache(async (): Promise<JoinCatalogGame[]> =>
  unstable_cache(
    async () => (await readVisibleGames(false)).map(toJoinCatalogGame),
    ["catalog-games", "join-published"],
    { revalidate: 300, tags: ["catalog"] }
  )()
);

/**
 * Visible catalog, projected for join/presence resolution.
 *
 * Use this anywhere a caller only needs to answer "is this multiplayer, and
 * what is it called" — notably the friends list and shared-library lookups.
 * Anything rendering a game needs `listGames` and its full objects.
 */
export function listGamesForJoin(opts?: { includeTesting?: boolean }): Promise<JoinCatalogGame[]> {
  return opts?.includeTesting === false ? loadPublishedJoinCatalog() : loadJoinCatalog();
}

/** All games including drafts (admin). */
type AdminGame = Game & {
  published: boolean;
  status: CatalogStatus;
  updatedAt?: string;
  publishedAt?: string | null;
  installCount?: number;
};

async function computeAllGames(): Promise<AdminGame[]> {
  try {
    await dbConnect();
    const docs = await CatalogGame.find().sort({ adminUpdatedAt: -1, updatedAt: -1 })
      .select(
        "-description -longDescription -whyWePickedIt -thatOneThing -soundtrack -installSteps -firstPlaySteps -multiplayerGamingSteps -faq -screenshots -videos -hardwareRequirements -reviews -evidence -sourceMaterial"
      )
      .lean();
    const dbGames = docs.map((d) => {
      const lean = d as LeanGame;
      const status = normalizeStatus(lean);
      const adminDate = (d as { adminUpdatedAt?: Date | null }).adminUpdatedAt;
      const fallbackDate = (d as { updatedAt?: Date }).updatedAt;
      const effectiveDate = adminDate ?? fallbackDate;
      const game = toGame(lean);
      return {
        ...game,
        description: "",
        longDescription: undefined,
        whyWePickedIt: undefined,
        thatOneThing: undefined,
        installSteps: undefined,
        firstPlaySteps: undefined,
        multiplayerGamingSteps: undefined,
        faq: undefined,
        screenshots: [],
        videos: [],
        systemRequirements: { min: "", recommended: "" },
        hardwareRequirements: undefined,
        published: status === "published",
        status,
        adminUpdatedAt: adminDate ? new Date(adminDate).toISOString() : null,
        updatedAt: effectiveDate ? new Date(effectiveDate).toISOString() : undefined,
        publishedAt: (d as { publishedAt?: Date | null }).publishedAt?.toISOString() ?? null,
        installCount: Number((d as { installCount?: number }).installCount) || 0,
      };
    });

    return dbGames;
  } catch (err) {
    console.error("[catalog] listAllGames failed:", err);
    return [];
  }
}

/**
 * Cached so the admin dashboard (and any other admin page reading the full
 * catalog) does not re-scan every CatalogGame document on every load.
 * Tagged with "catalog" so admin writes invalidate it immediately via
 * revalidateTag.
 */
export function listAllGames(): Promise<AdminGame[]> {
  return unstable_cache(computeAllGames, ["catalog-all-games"], {
    revalidate: 60,
    tags: ["catalog"],
  })();
}

/** A detail page needs one game, not a JSON parse of the whole catalog. */
const loadVisibleGame = cache((slug: string, includeTesting: boolean): Promise<Game | null> =>
  unstable_cache(
    async () => {
      try {
        await dbConnect();
        const query = {
          $and: [{ slug }, mongoVisibleFilter({ includeTesting })],
        };
        const doc = await CatalogGame.findOne(query).lean();
        return doc ? gameForCache(doc as LeanGame) : null;
      } catch (err) {
        // Keep the same build/local fallback as the list endpoint. A failed
        // production read must fail visibly instead of caching a false 404.
        if (!process.env.MONGODB_URI || process.env.NEXT_PHASE === "phase-production-build") {
          const seed = seedBySlug.get(slug);
          return seed?.slug === slug ? seedGameWithInstall(seed) : null;
        }
        throw new Error(
          `Catalog game read failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    },
    ["catalog-game-v3", includeTesting ? "published+testing+ready" : "published", slug],
    { revalidate: 300, tags: catalogGameTags([slug]) }
  )().then(game => game && projectGameArtwork(game))
);

export async function getGame(
  slug: string,
  opts?: { includeUnpublished?: boolean; includeTesting?: boolean }
): Promise<Game | undefined> {
  if (!opts?.includeUnpublished) {
    return (await loadVisibleGame(slug, Boolean(opts?.includeTesting))) ?? undefined;
  }

  try {
    await dbConnect();
    const doc = await CatalogGame.findOne({ slug }).lean();
    if (doc) return toGame(doc as LeanGame);
  } catch (err) {
    console.error("[catalog] getGame failed:", err);
  }

  return undefined;
}

/**
 * Resolve a retired slug to the game's current one.
 *
 * Returns null when the slug was never used, so callers can fall through to a
 * genuine 404 rather than redirecting on every unknown URL.
 */
export const canonicalSlugFor = cache(async (slug: string): Promise<string | null> => {
  try {
    await dbConnect();
    const doc = await CatalogGame.findOne({ previousSlugs: slug })
      .select("slug published")
      .lean();
    const found = doc as { slug?: string; published?: boolean } | null;
    if (!found?.slug || !found.published) return null;
    return found.slug;
  } catch {
    return null;
  }
});

/** Lobby credentials for Zero-K / 0 A.D. listings — never expose on public Game. */
export async function getServerLobbyAuth(
  slug: string
): Promise<{ username: string; password: string } | null> {
  try {
    await dbConnect();
    const doc = await CatalogGame.findOne({ slug }).select("serverLobbyAuth").lean();
    const auth = (doc as LeanGame | null)?.serverLobbyAuth as
      | { username?: string | null; password?: string | null }
      | null
      | undefined;
    const username = auth?.username?.trim();
    const password = auth?.password?.trim();
    if (!username || !password) return null;
    return { username, password };
  } catch (err) {
    console.error("[catalog] getServerLobbyAuth failed:", err);
    return null;
  }
}

/**
 * Resolve a game for launcher library sync.
 * Accepts published Mongo games, unpublished CMS drafts, or static seed catalog slugs
 * so launcher installs still sync when CMS is incomplete.
 */
export async function resolveGameForSync(slug: string): Promise<Game | undefined> {
  const fromCms = await getGame(slug, { includeUnpublished: true });
  if (fromCms) return fromCms;
  const seed = seedGames.find((g) => g.slug === slug);
  return seed ? seedGameWithInstall(seed) : undefined;
}

export async function gamesFor(
  slugs: string[],
  opts?: { includeUnpublished?: boolean }
): Promise<Game[]> {
  if (!slugs.length) return [];

  if (opts?.includeUnpublished) {
    const unique = [...new Set(slugs)];
    const map = new Map<string, Game>();
    try {
      await dbConnect();
      const docs = await CatalogGame.find({ slug: { $in: unique } }).lean();
      for (const d of docs) {
        const game = toGame(d as LeanGame);
        map.set(game.slug, game);
      }
    } catch (err) {
      console.error("[catalog] gamesFor batch find failed:", err);
    }
    for (const slug of unique) {
      if (!map.has(slug)) {
        const seed = seedGames.find((g) => g.slug === slug);
        if (seed) map.set(slug, seedGameWithInstall(seed));
      }
    }
    return slugs.map((s) => map.get(s)).filter((g): g is Game => Boolean(g));
  }

  /*
   * A handful of games should not cost the whole catalog.
   *
   * This used to read listGames() — every visible game, with its long
   * description, FAQ and media — to pick out the five to ten an alternatives or
   * comparison page names. When that cache was cold (every admin write drops it
   * immediately, and a crawler arriving afterwards regenerates dozens of pages
   * at once) each page paid for the full read, and the 27 /alternatives pages
   * measured 19–30 seconds. Asking Mongo for just these slugs, behind its own
   * cache entry, makes a cold page a single small query.
   *
   * Long lists still take the full path, where one shared read is cheaper than
   * a key per slug set.
   */
  const unique = [...new Set(slugs)].sort();
  if (unique.length <= 60) {
    const found = await unstable_cache(
      () => readVisibleGamesBySlugs(unique),
      ["catalog-games-by-slugs-v2", unique.join(",")],
      { revalidate: 300, tags: catalogGameTags(unique) }
    )();
    const bySlug = new Map(found.map((g) => [g.slug, g]));
    return slugs.map((s) => bySlug.get(s)).filter((g): g is Game => Boolean(g));
  }

  const all = await listGames();
  const map = new Map(all.map((g) => [g.slug, g]));
  return slugs.map((s) => map.get(s)).filter((g): g is Game => Boolean(g));
}

async function readVisibleGamesBySlugs(slugs: string[]): Promise<Game[]> {
  return fromMongo({
    ...mongoVisibleFilter({ includeTesting: false }),
    playboundSupported: { $ne: false },
    slug: { $in: slugs },
  });
}

/** Newest catalog game by Mongo `createdAt` (homepage spotlight). */
export async function newestGame(): Promise<Game | undefined> {
  const all = await listGames();
  if (!all.length) return undefined;
  return [...all].sort(compareNewestFirst)[0];
}

/** Games newest-first — for client hero / listings that need recency order. */
export async function listGamesNewestFirst(): Promise<Game[]> {
  return [...(await listGames())].sort(compareNewestFirst);
}

function compareNewestFirst(a: Game, b: Game): number {
  const ta = Date.parse(a.publishedAt || a.createdAt || a.updatedAt || "") || 0;
  const tb = Date.parse(b.publishedAt || b.createdAt || b.updatedAt || "") || 0;
  if (tb !== ta) return tb - ta;
  return a.title.localeCompare(b.title);
}

/**
 * Published games ranked by all-time playtime (`completed session duration`).
 * Cached briefly so the homepage does not re-aggregate telemetry every request.
 * Falls back to installCount when playtime data is thin.
 */
export async function mostPopularGames(limit = 12, days?: number): Promise<Game[]> {
  return unstable_cache(
    () => computeMostPopularGames(limit, days),
    ["catalog-most-popular-playtime-v2", String(limit), String(days ?? "all")],
    { revalidate: 900, tags: ["catalog", "live-activity"] }
  )();
}

/**
 * Popularity order as slugs only. The hosting pages rank by slug, and caching
 * 1,000 full Game objects (about 2.1 MB) went over Next's 2 MB data-cache
 * limit, so the all-time telemetry aggregation reran on every request.
 */
export async function mostPopularGameSlugs(limit = 1000, days?: number): Promise<string[]> {
  return unstable_cache(
    async () => (await computeMostPopularGames(limit, days)).map((game) => game.slug),
    ["catalog-most-popular-slugs-v1", String(limit), String(days ?? "all")],
    { revalidate: 900, tags: ["catalog", "live-activity"] }
  )();
}

async function computeMostPopularGames(limit: number, days?: number): Promise<Game[]> {
  const published = await listGames();
  if (!published.length) return [];
  const bySlug = new Map(published.map((g) => [g.slug, g]));
  const seen = new Set<string>();
  const ordered: Game[] = [];

  const pushSlug = (slug: string) => {
    if (seen.has(slug)) return;
    const game = bySlug.get(slug);
    if (!game) return;
    seen.add(slug);
    ordered.push(game);
  };

  try {
    await dbConnect();
    const rows = await TelemetryEvent.aggregate<{ _id: string; totalMs: number }>([
      {
        $match: {
          ...PLAY_END_MATCH,
          isBot: { $ne: true },
          ...(days ? { createdAt: { $gte: new Date(Date.now() - days * 86400000) } } : {}),
          "properties.durationMs": { $exists: true, $gt: 0 },
          "properties.gameSlug": { $type: "string", $ne: "" },
        },
      },
      {
        $group: {
          _id: "$properties.gameSlug",
          totalMs: { $sum: "$properties.durationMs" },
        },
      },
      { $sort: { totalMs: -1 } },
      { $limit: Math.max(limit * 3, 24) },
    ]);

    for (const row of rows) {
      pushSlug(String(row._id));
      if (ordered.length >= limit) return ordered.slice(0, limit);
    }

    // Fill remaining slots from catalog install counts when playtime is sparse. A "this week"
    // window used to stop here, so a quiet week left the homepage row with only the three or
    // four games that happened to be played; played games still rank first.
    const installDocs = await CatalogGame.find(mongoVisibleFilter({ includeTesting: false }))
      .select("slug installCount")
      .sort({ installCount: -1, title: 1 })
      .lean();

    for (const doc of installDocs) {
      pushSlug(String((doc as { slug?: string }).slug || ""));
      if (ordered.length >= limit) break;
    }
  } catch (err) {
    console.error("[catalog] mostPopularGames failed:", err);
    return days ? [] : published.slice(0, limit);
  }

  if (ordered.length < limit) {
    for (const game of published) {
      pushSlug(game.slug);
      if (ordered.length >= limit) break;
    }
  }

  return ordered.slice(0, limit);
}

export async function gamesByDeveloper(devSlug: string): Promise<Game[]> {
  return (await listGames()).filter((g) => g.developerSlug === devSlug);
}

/** Collections containing a game. Reads the managed list, not the static seed. */
export async function collectionsFeaturing(slug: string): Promise<Collection[]> {
  return (await listCollections()).filter((c) => c.gameSlugs.includes(slug));
}

/** An edition match, carried with the game it belongs to so the UI can link it. */
export interface EditionSearchHit {
  edition: Edition;
  game: Game;
}

export interface SearchResults {
  games: Game[];
  developers: (Developer & { gameSlugs?: string[] })[];
  collections: Collection[];
  /**
   * Editions matching by name, tag or slug. Searching "Turtle" has to surface
   * Turtle WoW even though its game is called World of Warcraft, so editions
   * are searched independently of game titles and joined back to their game.
   */
  editions: EditionSearchHit[];
}

export async function searchAll(
  query: string,
  opts?: { includeTesting?: boolean; skipGames?: boolean }
): Promise<SearchResults> {
  const q = query.trim().toLowerCase();
  const has = (...fields: (string | string[])[]) =>
    fields.some((f) =>
      Array.isArray(f) ? f.some((x) => x.toLowerCase().includes(q)) : f.toLowerCase().includes(q)
    );
  if (!q) return { games: [], developers: [], collections: [], editions: [] };
  const [games, allCollections, allDevelopers, editionMatches] = await Promise.all([
    listGames({ includeTesting: opts?.includeTesting }),
    listCollections(),
    listDevelopers(),
    searchEditions(query),
  ]);

  // Join each edition hit back to its game, dropping any whose game is not
  // visible to this viewer so a hidden game cannot leak through its editions.
  const gameBySlug = new Map(games.map((g) => [g.slug, g]));
  const editions: EditionSearchHit[] = [];
  for (const edition of editionMatches) {
    const game = gameBySlug.get(edition.gameSlug);
    if (game) editions.push({ edition, game });
  }

  return {
    // Aliases catch the shorthand people actually type ("WoW", "C&C") which
    // appears nowhere in the title or tags.
    games: opts?.skipGames ? [] : rankCatalog(games, allDevelopers, q),
    developers: allDevelopers.filter((d) => has(d.name, d.tagline)).map(d => ({
      ...d,
      gameSlugs: games.filter(game => game.developerSlug === d.slug).map(game => game.slug),
    })),
    collections: allCollections.filter((c) => has(c.title, c.description)),
    editions,
  };
}

/**
 * Completed play sessions per slug, all time.
 *
 * Counts canonical game ends rather than summing their durationMs: the
 * question "plays" answers is how many times a game got played, which a
 * handful of marathon sessions should not be able to dominate — that is what
 * mostPopularGames already ranks by. Cached on the same cadence as the rest of
 * the activity figures.
 */
function playCountsBySlug(): Promise<Record<string, number>> {
  return unstable_cache(computePlayCountsBySlug, ["catalog-play-counts"], {
    revalidate: 900,
    tags: ["catalog", "live-activity"],
  })();
}

async function computePlayCountsBySlug(): Promise<Record<string, number>> {
  try {
    await dbConnect();
    const rows = await TelemetryEvent.aggregate<{ _id: string; plays: number }>([
      {
        $match: {
          ...PLAY_END_MATCH,
          isBot: { $ne: true },
          "properties.gameSlug": { $type: "string", $ne: "" },
        },
      },
      { $group: { _id: "$properties.gameSlug", plays: { $sum: 1 } } },
    ]);
    const out: Record<string, number> = {};
    for (const row of rows) out[String(row._id)] = Number(row.plays) || 0;
    return out;
  } catch (err) {
    console.error("[catalog] playCountsBySlug failed:", err);
    return {};
  }
}

export interface GameFilter {
  q?: string;
  genres?: string[];
  tags?: string[];
  platforms?: string[];
  features?: string[];
  /*
   * No "sizeMB". Size survives as the maxSizeMB *filter*, which is the real
   * question ("what fits on my disk"); ordering the whole catalog by megabytes
   * ranks games by something nobody is shopping for.
   */
  sort?: "relevance" | "title" | "releaseYear" | "players" | "plays";
  sortDir?: "asc" | "desc";
  maxSizeMB?: number;
}

export async function searchGames(
  filter: GameFilter,
  opts?: {
    includeTesting?: boolean;
    /**
     * Live concurrent players per slug, for sort=players. Passed in rather
     * than imported because liveActivity imports this module — reaching back
     * the other way would close an import cycle.
     */
    playingNow?: Record<string, number>;
  }
): Promise<Game[]> {
  const [catalog, studios] = await Promise.all([
    listGames({ includeTesting: opts?.includeTesting }),
    filter.q?.trim() ? listDevelopers() : [],
  ]);
  let games = filter.q?.trim() ? rankCatalog(catalog, studios, filter.q) : catalog;

  if (filter.genres?.length) {
    const set = new Set(filter.genres);
    games = games.filter((g) => g.genres.some((genre) => set.has(genre)));
  }

  if (filter.tags?.length) {
    const set = new Set(filter.tags.map((t) => t.toLowerCase()));
    games = games.filter((g) =>
      g.tags.some((tag) => set.has(tag.toLowerCase()))
    );
  }

  if (filter.platforms?.length) {
    const set = new Set(filter.platforms.map((p) => p.toLowerCase()));
    games = games.filter((g) =>
      g.platforms.some((p) => set.has(p.toLowerCase()))
    );
  }

  if (filter.features?.length) {
    const set = new Set(filter.features.map((f) => f.toLowerCase()));
    games = games.filter((g) =>
      g.features.some((f) => set.has(f.toLowerCase()))
    );
  }

  if (filter.maxSizeMB != null && filter.maxSizeMB > 0) {
    games = games.filter((g) => g.sizeMB <= filter.maxSizeMB!);
  }

  const sortKey = filter.sort ?? (filter.q?.trim() ? "relevance" : "title");
  if (sortKey === "relevance" && filter.q?.trim()) return games;
  const dir = filter.sortDir ?? "asc";

  const players = sortKey === "players" ? opts?.playingNow ?? {} : null;
  const plays = sortKey === "plays" ? await playCountsBySlug() : null;

  const byTitle = (a: Game, b: Game) =>
    a.title.localeCompare(b.title, undefined, { sensitivity: "base" });

  games.sort((a, b) => {
    let cmp = 0;
    if (sortKey === "title") {
      cmp = byTitle(a, b);
    } else if (sortKey === "releaseYear") {
      cmp = a.releaseYear - b.releaseYear;
    } else if (players) {
      cmp = (players[a.slug] ?? 0) - (players[b.slug] ?? 0);
    } else if (plays) {
      cmp = (plays[a.slug] ?? 0) - (plays[b.slug] ?? 0);
    }
    if (cmp !== 0) return dir === "desc" ? -cmp : cmp;
    /*
     * Most games share a count of zero on both activity sorts, so without a
     * tiebreak their order is whatever listGames happened to return and shifts
     * between requests. Title breaks the tie, and deliberately outside the
     * direction flip: on "most players first" the inactive tail should still
     * read A–Z rather than Z–A.
     */
    return sortKey === "title" ? 0 : byTitle(a, b);
  });

  return games;
}

;

/**
 * Find a catalog game by store-specific external ID.
 * Used during ingestion to match free-offer games against the catalog.
 */
export async function findGameByExternalId(
  store: "epic" | "steam" | "gog",
  externalId: string
): Promise<Game | undefined> {
  try {
    await dbConnect();
    const filter: Record<string, unknown> =
      store === "steam"
        ? { $or: [{ [`externalIds.${store}`]: externalId }, { steamAppId: externalId }] }
        : { [`externalIds.${store}`]: externalId };
    const doc = await CatalogGame.findOne(filter).lean();
    return doc ? toGame(doc as LeanGame) : undefined;
  } catch (err) {
    console.error("[catalog] findGameByExternalId failed:", err);
    return undefined;
  }
}

/**
 * Find a catalog game by store URL (exact match on epicStoreUrl / gogStoreUrl / website).
 */
export async function findGameByStoreUrl(
  store: "epic" | "steam" | "gog",
  url: string
): Promise<Game | undefined> {
  try {
    await dbConnect();
    const filter: Record<string, unknown> =
      store === "epic"
        ? { epicStoreUrl: url }
        : store === "gog"
          ? { gogStoreUrl: url }
          : { website: url };
    const doc = await CatalogGame.findOne(filter).lean();
    return doc ? toGame(doc as LeanGame) : undefined;
  } catch (err) {
    console.error("[catalog] findGameByStoreUrl failed:", err);
    return undefined;
  }
}

/**
 * Find catalog games by normalized title for matching.
 * Returns all title matches — the caller decides on confidence.
 */
export async function findGamesByTitle(title: string): Promise<Game[]> {
  if (!title.trim()) return [];
  try {
    await dbConnect();
    const regex = new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
    const docs = await CatalogGame.find({ title: regex }).lean();
    return docs.map((d) => toGame(d as LeanGame));
  } catch (err) {
    console.error("[catalog] findGamesByTitle failed:", err);
    return [];
  }
}
