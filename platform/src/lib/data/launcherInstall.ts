import type { LauncherInstall } from "@/lib/launcherInstall";
import {
  ARENA_GAMEFILES_FILE,
  ARENA_GAMEFILES_URL,
  TES_ARENA_EXE_HINT,
  TES_ARENA_KNOWN_EXE_PATHS,
} from "./tesArenaAssets";

/**
 * Seed recipes mirrored from launcher/catalog.js.
 * Used by seed:launcher-install and as fallback when Mongo has no recipe yet.
 */
export const launcherInstallBySlug: Record<string, LauncherInstall> = {
  "mechwarrior-3": {
    enabled:true, kind:"external", exeHint:"Mech3",
    knownExePaths:["Mech3.exe","MechWarrior3/Mech3.exe","C:/MicroProse/MechWarrior3/Mech3.exe","%PROGRAMFILES(X86)%/MicroProse/MechWarrior3/Mech3.exe"],
    url:"https://www.ebay.com/sch/i.html?_nkw=MechWarrior+3+PC+CD-ROM&_sacat=139973&LH_BIN=1",
    note:"An original MechWarrior 3 PC copy is required. Install from your disc, then locate Mech3.exe. UnMech3 is a separate engine download.",
  },
  openage: {
    enabled:true, kind:"external",
    url:"https://github.com/SFTtech/openage/blob/v0.6.0/doc/building.md",
    note:"Engine preview. Compile openage, convert supported Age of Empires assets and complete the first run. Use Locate to select your project folder.",
  },
  "cube-2-sauerbraten": {
    "enabled": true,
    "kind": "direct-installer",
    "url": "https://sourceforge.net/projects/sauerbraten/files/sauerbraten/2020_11_29/sauerbraten_2020_12_21_windows.exe/download",
    "fileName": "sauerbraten_2020_12_21_windows.exe",
    "exeHint": "sauerbraten.exe",
    "knownExePaths": [
      "%PROGRAMFILES%\\Sauerbraten\\bin64\\sauerbraten.exe",
      "%PROGRAMFILES(X86)%\\Sauerbraten\\bin64\\sauerbraten.exe",
      "sauerbraten.exe"
    ],
    "registryTitles": [
      "Sauerbraten"
    ]
  },
  "glest-and-glest-advanced-engine": {
    "enabled": true,
    "kind": "direct-installer",
    "url": "https://sourceforge.net/projects/glest/files/glest%20installer%20win32/3.2.2/glest_3.2.2.exe/download",
    "fileName": "glest_3.2.2.exe",
    "exeHint": "glest.exe",
    "knownExePaths": [
      "%PROGRAMFILES%\\Glest_3.2.2\\glest.exe",
      "%PROGRAMFILES(X86)%\\Glest_3.2.2\\glest.exe",
      "glest.exe"
    ],
    "registryTitles": [
      "Glest"
    ]
  },
  "megaglest": {
    "enabled": true,
    "kind": "direct-installer",
    "url": "https://github.com/MegaGlest/megaglest-source/releases/download/3.13.0/MegaGlest-Installer-3.13.0_windows_64bit.exe",
    "fileName": "MegaGlest-Installer-3.13.0_windows_64bit.exe",
    "exeHint": "megaglest.exe",
    "knownExePaths": [
      "%PROGRAMFILES%\\MegaGlest\\megaglest.exe",
      "%PROGRAMFILES(X86)%\\MegaGlest\\megaglest.exe",
      "megaglest.exe"
    ],
    "registryTitles": [
      "MegaGlest"
    ]
  },
  "shadow-warrior-classic-complete": {
    enabled: true,
    kind: "external",
    url: "https://www.gog.com/en/game/shadow_warrior_complete",
    exeHint: "JFSW|DOSBox|SW",
    knownExePaths: [
      "C:\\GOG Games\\Shadow Warrior Complete\\JFSW.exe",
      "C:\\GOG Games\\Shadow Warrior Complete\\DOSBOX\\DOSBox.exe",
      "%PROGRAMFILES(X86)%\\GOG Galaxy\\Games\\Shadow Warrior Complete\\JFSW.exe",
      "%PROGRAMFILES(X86)%\\GOG Galaxy\\Games\\Shadow Warrior Complete\\DOSBOX\\DOSBox.exe",
      "%PROGRAMFILES%\\GOG Galaxy\\Games\\Shadow Warrior Complete\\JFSW.exe",
      "%PROGRAMFILES%\\GOG Galaxy\\Games\\Shadow Warrior Complete\\DOSBOX\\DOSBox.exe",
    ],
    registryTitles: ["Shadow Warrior Classic Complete", "Shadow Warrior Complete"],
    note: "Claim and install the free GOG release. PlayBound watches for the finished install.",
  },
  "ye-guild-clerk": {
    enabled: true,
    kind: "external",
    url: "steam://run/3715020",
    steamAppId: "3715020",
    versionLabel: "Steam",
    note: "Installs or launches the full free Steam release directly.",
  },
  "the-dark-mod": {
    enabled: true,
    kind: "direct-zip",
    url: "https://update.thedarkmod.com/zipsync/tdm_installer.exe.zip",
    urlLinux: "https://update.thedarkmod.com/zipsync/tdm_installer.linux64.zip",
    fileName: "tdm_installer.exe.zip",
    versionLabel: "2.14",
    exeHint: "TheDarkModx64|TheDarkMod|DarkMod|thedarkmod.x64",
    registryTitles: ["The Dark Mod"],
    knownExePaths: [
      "%GAMES%\\the-dark-mod\\TheDarkModx64.exe",
      "%GAMES%\\the-dark-mod\\TheDarkMod.exe",
      "%PROGRAMFILES%\\TheDarkMod\\TheDarkModx64.exe",
      "%PROGRAMFILES(X86)%\\TheDarkMod\\TheDarkModx64.exe",
      "%PROGRAMFILES%\\The Dark Mod\\TheDarkModx64.exe",
      "%PROGRAMFILES(X86)%\\The Dark Mod\\TheDarkModx64.exe",
      "C:\\Games\\TheDarkMod\\TheDarkModx64.exe",
      "%COMPAT_PREFIXES%/the-dark-mod/drive_c/Program Files/TheDarkMod/TheDarkModx64.exe",
      "%COMPAT_PREFIXES%/the-dark-mod/drive_c/Program Files (x86)/TheDarkMod/TheDarkModx64.exe",
      "%COMPAT_PREFIXES%/the-dark-mod/drive_c/Program Files/The Dark Mod/TheDarkModx64.exe",
      "%COMPAT_PREFIXES%/the-dark-mod/drive_c/Program Files (x86)/The Dark Mod/TheDarkModx64.exe",
      "%COMPAT_PREFIXES%/the-dark-mod/drive_c/Games/TheDarkMod/TheDarkModx64.exe",
      "TheDarkModx64.exe",
      "TheDarkMod.exe",
      "DarkMod.exe",
      "thedarkmod.x64",
    ],
    note: "PlayBound runs the official tdm_installer unattended. Windows and Mac (via Wine) use the Windows zip; Linux uses the native linux64 installer.",
  },
  "goldeneye-source": {
    enabled: true,
    kind: "direct-installer",
    url: "https://mirror.playbound.club/games/goldeneye-source/5.0.6/GoldenEye_Source_v5.0.6_full.exe",
    fileName: "GoldenEye_Source_v5.0.6_full.exe",
    versionLabel: "5.0.6",
    // hl2 is Source SDK Base 2007 — gesource_run is only a handoff stub.
    exeHint: "hl2|gesource_run",
    knownExePaths: [
      "%PROGRAMFILES(X86)%\\Steam\\steamapps\\sourcemods\\gesource\\gameinfo.txt",
      "%PROGRAMFILES%\\Steam\\steamapps\\sourcemods\\gesource\\gameinfo.txt",
      "%PROGRAMFILES(X86)%\\Steam\\steamapps\\common\\Source SDK Base 2007\\hl2.exe",
      "%PROGRAMFILES%\\Steam\\steamapps\\common\\Source SDK Base 2007\\hl2.exe",
      "%PROGRAMFILES(X86)%\\Steam\\steamapps\\sourcemods\\gesource\\gesource_run.exe",
      "%PROGRAMFILES(X86)%\\Steam\\steamapps\\sourcemods\\gesource_run.exe",
      "%PROGRAMFILES%\\Steam\\steamapps\\sourcemods\\gesource\\gesource_run.exe",
      "%PROGRAMFILES%\\Steam\\steamapps\\sourcemods\\gesource_run.exe",
    ],
    connectArgs: ["+connect", "{host}:{port}"],
    steamPrerequisites: [{ appId: "218", name: "Source SDK Base 2007" }],
    note:
      "Requires Steam. PlayBound installs Source SDK Base 2007, then the official GoldenEye: Source setup into Steam's sourcemods folder. There is no standalone non-Steam install — Play launches via Steam (-applaunch 218).",
  },
  "volleyball-legends": {
    enabled: true,
    kind: "direct-installer",
    url: "https://setup.rbxcdn.com/RobloxPlayerInstaller.exe",
    fileName: "RobloxPlayerInstaller.exe",
    versionLabel: "Roblox",
    exeHint: "RobloxPlayerBeta",
    registryTitles: ["Roblox", "Roblox Player"],
    knownExePaths: [
      "%LOCALAPPDATA%\\Roblox\\Versions\\*\\RobloxPlayerBeta.exe",
      "%LOCALAPPDATA%\\Programs\\Roblox\\RobloxPlayerBeta.exe",
      "%PROGRAMFILES%\\Roblox\\Versions\\*\\RobloxPlayerBeta.exe",
      "%PROGRAMFILES(X86)%\\Roblox\\Versions\\*\\RobloxPlayerBeta.exe",
    ],
    note: "Installs the official Roblox Player and launches Volleyball Legends directly.",
  },
  "dune-legacy": {
    enabled: true,
    kind: "direct-installer",
    url: "https://downloads.sourceforge.net/project/dunelegacy/dunelegacy/0.98.0aplpha/DuneLegacy-0.99.5-Windows-x64.exe",
    urlMac: "https://downloads.sourceforge.net/project/dunelegacy/dunelegacy/0.98.0aplpha/DuneLegacy-0.99.5-macOS.dmg",
    urlLinux: "https://downloads.sourceforge.net/project/dunelegacy/dunelegacy/0.98.0aplpha/DuneLegacy-0.99.3-Linux-x64.tar.gz",
    fileName: "DuneLegacy-0.99.5-Windows-x64.exe",
    versionLabel: "0.99.5",
    exeHint: "dunelegacy",
    knownExePaths: [
      "%LOCALAPPDATA%\\Programs\\Dune Legacy\\dunelegacy.exe",
      "%PROGRAMFILES%\\Dune Legacy\\dunelegacy.exe",
      "%PROGRAMFILES(X86)%\\Dune Legacy\\dunelegacy.exe",
      "dunelegacy.exe",
    ],
    overlayUrl: "https://mirror.playbound.club/games/dune-legacy/data/dune2-shareware-pak-data.zip",
    overlayFileName: "dune2-shareware-pak-data.zip",
    overlayDest: "data",
    note: "Official standalone Windows installer paired with curated Dune II PAK assets from PlayBound mirror.",
  },
  "hindstrike": {
    enabled: true,
    kind: "direct-zip",
    exeHint: "hindstrike|hind_strike|hind",
    note: "Portable Hind Strike release with controller and local co-op support.",
  },
  "hindstrike-homebrew-retroarch": {
    enabled: true,
    kind: "direct-zip",
    exeHint: "hindstrike|hind_strike|hind",
    note: "Portable Hind Strike release with controller and local co-op support.",
  },
  "c-dogs-sdl": {
    enabled: true,
    kind: "github-zip",
    repo: "cxong/cdogs-sdl",
    assetPattern: "C-Dogs\\.SDL-.*-win32\\.zip$",
    exeHint: "C-DogsSDL",
    versionLabel: "latest",
    note: "Official portable Windows build from the C-Dogs SDL project.",
  },
  "sven-co-op": {
    enabled: true,
    kind: "external",
    url: "steam://run/225840",
    steamAppId: "225840",
    versionLabel: "Steam",
    note: "Installs the free official Sven Co-op release through Steam.",
  },
  teeworlds: {
    enabled: true,
    kind: "github-installer",
    repo: "teeworlds/teeworlds",
    assetPattern: "teeworlds-.*-win64\\.zip$",
    assetPatternMac: "teeworlds-.*-osx\\.dmg$",
    assetPatternLinux: "teeworlds-.*-linux_x86_64\\.tar\\.gz$",
    exeHint: "teeworlds",
    knownExePaths: [
      "teeworlds.exe",
      "teeworlds",
      "Teeworlds.app",
      "%APPLICATIONS%/Teeworlds.app",
      "%HOME_APPLICATIONS%/Teeworlds.app",
    ],
    versionLabel: "0.7.5",
    unwrapSingleRoot: true,
    note: "Official Teeworlds release — Windows zip, macOS DMG, or Linux x86_64 tarball.",
  },
  assaultcube: {
    enabled: true,
    kind: "github-installer",
    repo: "assaultcube/AC",
    assetPattern: "AssaultCube_.*\\.exe$",
    assetPatternMac: "AssaultCube_.*\\.dmg$",
    assetPatternLinux: "AssaultCube_.*\\.tar\\.bz2$",
    exeHint: "ac_client|linux_64_client|linux_client",
    registryTitles: ["AssaultCube"],
    knownExePaths: [
      "%PROGRAMFILES%\\AssaultCube\\bin_win32\\ac_client.exe",
      "%PROGRAMFILES(X86)%\\AssaultCube\\bin_win32\\ac_client.exe",
      "%LOCALAPPDATA%\\Programs\\AssaultCube\\bin_win32\\ac_client.exe",
      "%APPLICATIONS%/AssaultCube.app",
      "%HOME_APPLICATIONS%/AssaultCube.app",
      "bin_unix/linux_64_client",
      "bin_unix/linux_client",
      "bin_unix/ac_client",
    ],
    unwrapSingleRoot: true,
    note: "Official AssaultCube Lockdown release — Windows setup, Mac DMG, or Linux tar.bz2.",
  },
  openclonk: {
    enabled: true,
    kind: "direct-installer",
    url: "https://www.openclonk.org/builds/release/8.1/openclonk-8.1-x64.exe",
    fileName: "openclonk-8.1-x64.exe",
    versionLabel: "8.1",
    exeHint: "openclonk",
    registryTitles: ["OpenClonk"],
    knownExePaths: [
      "%PROGRAMFILES%\\OpenClonk\\openclonk.exe",
      "%PROGRAMFILES(X86)%\\OpenClonk\\openclonk.exe",
      "%LOCALAPPDATA%\\Programs\\OpenClonk\\openclonk.exe",
    ],
    note: "Official OpenClonk 8.1 64-bit Windows setup.",
  },
  "red-eclipse": {
    enabled: true,
    kind: "github-installer",
    repo: "redeclipse/base",
    assetPattern: "redeclipse_.*_win\\.exe$",
    exeHint: "redeclipse",
    registryTitles: ["Red Eclipse"],
    knownExePaths: [
      "%PROGRAMFILES%\\Red Eclipse\\redeclipse.exe",
      "%PROGRAMFILES(X86)%\\Red Eclipse\\redeclipse.exe",
      "%LOCALAPPDATA%\\Programs\\Red Eclipse\\redeclipse.exe",
    ],
    note: "Official Red Eclipse Windows installer from the project release.",
  },
  widelands: {
    enabled: true,
    kind: "github-installer",
    repo: "widelands/widelands",
    assetPattern: "Widelands-.*-x64\\.exe$",
    exeHint: "widelands",
    registryTitles: ["Widelands"],
    knownExePaths: [
      "%PROGRAMFILES%\\Widelands\\widelands.exe",
      "%PROGRAMFILES(X86)%\\Widelands\\widelands.exe",
      "%LOCALAPPDATA%\\Programs\\Widelands\\widelands.exe",
    ],
    note: "Official current 64-bit Windows installer.",
  },
  meteorite: {
    enabled: true,
    /*
     * The author's own Windows build, mirrored.
     *
     * itch is where Bauxite publishes it, but its uploads sit behind the
     * name-your-own-price step, which needs a session and a CSRF token — no
     * upload id ever reaches the page, so the scraper has nothing to fetch and
     * the install failed with "no download files found".
     *
     * GitHub is not the alternative it looks like. Both releases carry zero
     * assets, and the repo — which the Godot Asset Library also serves — is a
     * Godot 3.0 project with no executable. Its fonts/ folder holds only
     * main_font.tres, because the font is excluded from the repo: publishing
     * the raw .ttf would redistribute it, while embedding it in a compiled
     * build is permitted. That is why the README's "download a font first"
     * applies to building from source and not to this package, whose
     * Meteorite.pck already carries res://fonts/uni0553-webfont.ttf at 138,460
     * bytes. The game renders its text.
     *
     * Mirroring is ours to do: the Asset Library entry, Bauxite's own
     * submission, declares the project CC-BY-SA-4.0. The zip is byte-for-byte
     * theirs — nothing added, nothing repacked.
     */
    kind: "direct-zip",
    url: "https://mirror.playbound.club/games/meteorite/1.0.1/meteorite-win.zip",
    fileName: "meteorite-win.zip",
    /*
     * The mac and Linux builds, picked by resolveDownload from process.platform.
     * checksumMd5 stays the Windows one — it is a single field and the launcher
     * only ships for Windows today; a mac client verifying a Windows digest
     * would reject a good download, so the digest travels with the platform it
     * was taken from.
     */
    urlMac:
      "https://mirror.playbound.club/games/meteorite/1.0.1/meteorite-mac.zip",
    urlLinux:
      "https://mirror.playbound.club/games/meteorite/1.0.1/meteorite-linux.zip",
    versionLabel: "1.0.1",
    checksumMd5: "13fc2856905a4a616d6b6669ff4e199c",
    exeHint: "Meteorite",
    knownExePaths: ["Meteorite.exe"],
    note: "Mirrored from the author's itch release under CC-BY-SA-4.0. A lowres metroidvania FPS made in Godot for LOWREZJAM 2018.",
  },
  "alien-swarm": {
    enabled: true,
    /*
     * A Steam hand-off, and the reason is worth recording because the obvious
     * shortcut looks like it works.
     *
     * Reactive Drop (app 563560, now this game's default edition) carries
     * extended.freetodownload, so `login anonymous` really is granted its
     * depots: a plain SteamCMD run pulls the whole 6.8 GB client, VPKs and all,
     * with no Steam account. That was briefly shipped as a kind: "steamcmd"
     * recipe.
     *
     * The game does not then run. Launched with the Steam client closed it
     * opens its window, fails SteamAPI_Init and exits with "cannot connect to
     * steam client service" — steam_appid.txt and bin/steam_api.dll are both
     * present and it needs the client process regardless. So the download costs
     * 6.8 GB and ends at a game that still demands Steam, which is where
     * steam://install puts the player anyway, with Steam handling updates.
     *
     * Alien Swarm itself (app 630) is not even downloadable that way:
     * anonymous gets "Failed to install app '630' (No subscription)".
     */
    kind: "external",
    url: "steam://install/630",
    connectArgs: ["+connect", "{host}:{port}"],
    knownExePaths: [
      "%PROGRAMFILES(X86)%\\Steam\\steamapps\\common\\alien swarm\\swarm.exe",
      "%PROGRAMFILES%\\Steam\\steamapps\\common\\alien swarm\\swarm.exe",
      // Reactive Drop is this game's default edition and ships its own executable.
      // Locate and the install scan work from the game's entry, so without these an
      // existing Reactive Drop install was never found. Each is re-resolved under
      // every Steam library, not just the default one.
      "%PROGRAMFILES(X86)%\\Steam\\steamapps\\common\\Alien Swarm Reactive Drop\\reactivedrop.exe",
      "%PROGRAMFILES%\\Steam\\steamapps\\common\\Alien Swarm Reactive Drop\\reactivedrop.exe",
    ],
    note: "Free on Steam — Steam handles the download and the install. Multiplayer connects via Source engine +connect {host}:{port}.",
  },
  "alien-swarm-reactive-drop": {
    enabled: true,
    kind: "external",
    url: "steam://install/563560",
    // The launcher resolves the install through Steam's own app manifest, so a
    // second-drive library (D:\SteamLibrary) is found as readily as the default.
    steamAppId: "563560",
    exeHint: "^reactivedrop\\.exe$",
    connectArgs: ["+connect", "{host}:{port}"],
    // The shipped executable is reactivedrop.exe. Every entry is re-resolved
    // under each Steam library, not just the default one.
    knownExePaths: [
      "%PROGRAMFILES(X86)%\\Steam\\steamapps\\common\\Alien Swarm Reactive Drop\\reactivedrop.exe",
      "%PROGRAMFILES%\\Steam\\steamapps\\common\\Alien Swarm Reactive Drop\\reactivedrop.exe",
      "%PROGRAMFILES%\\Steam\\steamapps\\common\\Alien Swarm Reactive Drop\\swarm.exe",
      "%PROGRAMFILES%\\Steam\\steamapps\\common\\Alien Swarm Reactive Drop\\AlienSwarmReactiveDrop.exe",
      "%PROGRAMFILES%\\Steam\\steamapps\\common\\Alien Swarm Reactive Drop\\reactivedrop_x64.exe",
    ],
    note: "Free community continuation on Steam with official full controller support and active multiplayer.",
  },
  warfork: {
    enabled: true,
    kind: "steamcmd",
    steamAppId: "1136510",
    versionLabel: "Anonymous SteamCMD",
    exeHint: "warfork_x64\\.exe$",
    note: "One-click official Warfork client install through its public anonymous depot. No Steam client or account required.",
  },
  "slapshot-rebound": {
    enabled: true,
    kind: "external",
    url: "steam://run/1173370",
    steamAppId: "1173370",
    versionLabel: "Steam",
    note: "Installs the free official Slapshot: Rebound release through Steam.",
  },
  openra: {
    enabled: true,
    kind: "github-zip",
    repo: "OpenRA/OpenRA",
    assetPattern: "x64-winportable\\.zip$",
    exeHint: "RedAlert|OpenRA",
    // OpenRA's join setting is Launch.Connect. Game.Mod is required so OpenRA
    // launches directly into the target mod (e.g. Red Alert) instead of modchooser.
    connectArgs: ["Game.Mod=ra", "Launch.Connect={host}:{port}"],
  },
  opents: {
    enabled: true,
    kind: "github-zip",
    repo: "OpenTS-Developers/OpenTS",
    assetPattern: "^OpenTS-.*\\.zip$",
    exeHint: "Game|OpenTS",
    knownExePaths: [
      "%GAMES%\\opents\\Game.exe",
      "Game.exe",
    ],
    versionLabel: "v0.1.0",
    note: "Downloads the standalone OpenTS engine. Reads Tiberian Sun game data from the Run directory or a legitimate installation.",
  },
  "endless-sky": {
    enabled: true,
    kind: "github-zip",
    repo: "endless-sky/endless-sky",
    assetPattern: "^EndlessSky-win64-.*\\.zip$",
    exeHint: "EndlessSky",
  },
  /*
   * What installs here is the SS14 launcher, not the game. Content is fetched
   * per server on first join and cached, because the server decides which build
   * you run — so there is no game version for us to pin or to auto-update
   * against, and the first connection is slower than later ones.
   */
  "space-station-14": {
    enabled: true,
    kind: "github-zip",
    repo: "space-wizards/SS14.Launcher",
    assetPattern: "^SS14\\.Launcher_Windows\\.zip$",
    assetPatternMac: "^SS14\\.Launcher_macOS\\.zip$",
    assetPatternLinux: "^SS14\\.Launcher_Linux\\.zip$",
    exeHint: "SS14.Launcher",
    knownExePaths: ["SS14.Launcher.exe", "SS14.Launcher"],
    // Windows zip is framework-dependent (net10.0); Linux/mac ship their own runtime.
    needsDotNetMajor: 10,
    note: "Official SS14 Launcher — Windows, macOS, and Linux zips from GitHub. Game content downloads per server on first join.",
  },
  "warzone-2100": {
    enabled: true,
    kind: "github-zip",
    repo: "Warzone2100/warzone2100",
    assetPattern: "win_x64_archive\\.zip$",
    exeHint: "warzone2100",
    connectArgs: ["--join={host}:{port}"],
    addons: [
      {
        id: "hq-videos",
        name: "High Quality Campaign Videos",
        description: "Includes high-quality video sequences for the single-player campaign. (1GB)",
        url: "https://sourceforge.net/projects/warzone2100/files/warzone2100/Videos/high-quality-en/sequences.wz/download",
        fileName: "sequences.wz",
        required: true,
      },
    ],
  },
  supertuxkart: {
    enabled: true,
    kind: "github-zip",
    repo: "supertuxkart/stk-code",
    assetPattern: "-win\\.zip$",
    exeHint: "supertuxkart",
    connectArgs: ["--connect-now={host}:{port}"],
  },
  luanti: {
    enabled: true,
    kind: "github-zip",
    repo: "luanti-org/luanti",
    assetPattern: "-win64\\.zip$",
    exeHint: "luanti|minetest",
    connectArgs: ["--go", "--address", "{host}", "--port", "{port}"],
  },
  naev: {
    enabled: true,
    kind: "github-installer",
    repo: "naev/naev",
    assetPattern: "win64\\.exe$",
    knownExePaths: [
      "%PROGRAMFILES%\\Naev\\naev.exe",
      "%PROGRAMFILES(X86)%\\Naev\\naev.exe",
      "%PROGRAMFILES%\\naev\\naev.exe",
      "%LOCALAPPDATA%\\Programs\\naev\\naev.exe",
      "%LOCALAPPDATA%\\Programs\\Naev\\naev.exe",
    ],
  },
  xonotic: {
    enabled: true,
    kind: "direct-zip",
    url: "https://dl.xonotic.org/xonotic-0.8.6.zip",
    exeHint: "xonotic.*sdl|xonotic.*gl|xonotic.*x64|xonotic",
    connectArgs: ["+connect", "{host}:{port}"],
  },
  mindustry: {
    enabled: true,
    kind: "github-jar",
    repo: "Anuken/Mindustry",
    assetPattern: "^Mindustry\\.jar$",
    note: "Requires Java 17+ (Adoptium Temurin).",
    connectArgs: ["{host}:{port}"],
  },
  "battle-for-wesnoth": {
    enabled: true,
    kind: "direct-installer",
    url: "https://sourceforge.net/projects/wesnoth/files/wesnoth-1.18/wesnoth-1.18.7/wesnoth-1.18.7-win64.exe/download",
    urlMac: "https://downloads.sourceforge.net/project/wesnoth/wesnoth-1.18/wesnoth-1.18.7/Wesnoth_1.18.7.dmg",
    urlLinux: "https://downloads.sourceforge.net/project/wesnoth/wesnoth-1.18/wesnoth-1.18.7/wesnoth-1.18.7.tar.bz2",
    fileName: "wesnoth-1.18.7-win64.exe",
    versionLabel: "1.18.7",
    knownExePaths: [
      "%PROGRAMFILES%\\Battle for Wesnoth 1.18\\wesnoth.exe",
      "%PROGRAMFILES(X86)%\\Battle for Wesnoth 1.18\\wesnoth.exe",
      "%LOCALAPPDATA%\\Programs\\Battle for Wesnoth 1.18\\wesnoth.exe",
      "%LOCALAPPDATA%\\Programs\\Battle for Wesnoth\\wesnoth.exe",
    ],
  },
  "0ad": {
    enabled: true,
    kind: "direct-installer",
    url: "https://releases.wildfiregames.com/0ad-0.28.0-win64.exe",
    /*
     * Without this a Mac cannot install 0 A.D. at all: resolveDownload refuses
     * a direct-installer whose only URL ends in .exe rather than handing it to
     * Wine, so the install throws instead of running.
     *
     * urlMac is the Apple Silicon build and urlMacX64 the Intel one, picked by
     * process.arch. Wildfire ship both, and before urlMacX64 existed an Intel
     * Mac was handed an aarch64 slice it could not run.
     *
     * No urlLinux: the only Linux artifacts upstream are unix-build and
     * unix-data source tarballs, which need compiling. Linux keeps the Windows
     * installer and the Wine runner, which is a working path where a source
     * tarball is not.
     */
    urlMac: "https://releases.wildfiregames.com/0ad-0.28.0-macos-aarch64.dmg",
    urlMacX64: "https://releases.wildfiregames.com/0ad-0.28.0-macos-x86_64.dmg",
    fileName: "0ad-0.28.0-win64.exe",
    versionLabel: "0.28.0",
    exeHint: "pyrogenesis",
    knownExePaths: [
      "%PROGRAMFILES%\\0 A.D. alpha\\binaries\\system\\pyrogenesis.exe",
      "%PROGRAMFILES(X86)%\\0 A.D. alpha\\binaries\\system\\pyrogenesis.exe",
      "%LOCALAPPDATA%\\Programs\\0 A.D. alpha\\binaries\\system\\pyrogenesis.exe",
      "%LOCALAPPDATA%\\0 A.D. alpha\\binaries\\system\\pyrogenesis.exe",
      "0 A.D. alpha\\binaries\\system\\pyrogenesis.exe",
      "binaries\\system\\pyrogenesis.exe",
      "pyrogenesis.exe",
    ],
    installRoot: "%PROGRAMFILES%\\0 A.D. alpha",
  },
  veloren: {
    enabled: true,
    kind: "direct-installer",
    url: "https://gitlab.com/veloren/airshipper/-/releases/v0.17.0/downloads/binaries/windows-installer-x86_64",
    urlMac: "https://gitlab.com/veloren/airshipper/-/releases/v0.17.0/downloads/binaries/macos-client-x86_64.zip",
    urlLinux: "https://gitlab.com/veloren/airshipper/-/releases/v0.17.0/downloads/binaries/linux-client-x86_64.zip",
    fileName: "airshipper-installer.exe",
    versionLabel: "0.17.0",
    note: "Installs Airshipper, which downloads and updates Veloren.",
    exeHint: "airshipper",
    registryTitles: ["Airshipper", "Veloren"],
    knownExePaths: [
      "%LOCALAPPDATA%\\Programs\\Airshipper\\airshipper.exe",
      "%LOCALAPPDATA%\\airshipper\\airshipper.exe",
      "%PROGRAMFILES%\\Airshipper\\airshipper.exe",
      "%PROGRAMFILES(X86)%\\Airshipper\\airshipper.exe",
    ],
  },
  openttd: {
    enabled: true,
    kind: "openttd-zip",
    exeHint: "openttd",
    connectArgs: ["-n", "{host}:{port}"],
  },
  "beyond-all-reason": {
    enabled: true,
    kind: "github-installer",
    repo: "beyond-all-reason/BYAR-Chobby",
    assetPattern: "Beyond-All-Reason-.*\\.exe$",
    note: "Opens the BAR launcher — click Update, then Start.",
    registryTitles: ["Beyond All Reason", "Beyond-All-Reason", "BYAR-Chobby"],
    knownExePaths: [
      "%LOCALAPPDATA%\\Programs\\Beyond-All-Reason\\Beyond-All-Reason.exe",
      "%LOCALAPPDATA%\\Programs\\Beyond-All-Reason\\Beyond All Reason.exe",
      "%LOCALAPPDATA%\\Programs\\Beyond-All-Reason\\BeyondAllReason.exe",
      "%LOCALAPPDATA%\\Programs\\Beyond All Reason\\Beyond-All-Reason.exe",
      "%LOCALAPPDATA%\\Programs\\Beyond All Reason\\Beyond All Reason.exe",
      "%LOCALAPPDATA%\\Programs\\Beyond All Reason\\BeyondAllReason.exe",
      "%LOCALAPPDATA%\\Programs\\BYAR-Chobby\\Beyond-All-Reason.exe",
      "%LOCALAPPDATA%\\Programs\\BYAR-Chobby\\Beyond All Reason.exe",
      "%LOCALAPPDATA%\\Programs\\BYAR-Chobby\\BeyondAllReason.exe",
      "%LOCALAPPDATA%\\Programs\\BeyondAllReason\\BeyondAllReason.exe",
      "%LOCALAPPDATA%\\BYAR-Chobby\\Beyond-All-Reason.exe",
      "%LOCALAPPDATA%\\Beyond-All-Reason\\Beyond-All-Reason.exe",
      "%LOCALAPPDATA%\\Beyond All Reason\\Beyond All Reason.exe",
      "%PROGRAMFILES%\\Beyond-All-Reason\\Beyond-All-Reason.exe",
      "%PROGRAMFILES%\\Beyond All Reason\\Beyond All Reason.exe",
      "%PROGRAMFILES%\\Beyond All Reason\\BeyondAllReason.exe",
      "%PROGRAMFILES(X86)%\\Beyond-All-Reason\\Beyond-All-Reason.exe",
      "%PROGRAMFILES(X86)%\\Beyond All Reason\\Beyond All Reason.exe",
      "%PROGRAMFILES(X86)%\\Beyond All Reason\\BeyondAllReason.exe",
      "%APPDATA%\\Beyond-All-Reason\\Beyond-All-Reason.exe",
    ],
  },
  "shattered-pixel-dungeon": {
    enabled: true,
    kind: "github-zip",
    repo: "00-Evan/shattered-pixel-dungeon",
    assetPattern: "Windows\\.zip$",
    exeHint: "Shattered Pixel Dungeon.exe",
    knownExePaths: ["Shattered Pixel Dungeon.exe"],
  },
  supertux: {
    enabled: true,
    kind: "github-zip",
    repo: "SuperTux/supertux",
    assetPattern: "win64-portable\\.zip$",
    exeHint: "supertux",
  },
  "zero-k": {
    enabled: true,
    kind: "direct-exe",
    url: "https://zero-k.info/lobby/Zero-K.exe",
    note: "Downloads the Zero-K lobby, which fetches the game on first run.",
  },
  hedgewars: {
    enabled: true,
    kind: "direct-installer",
    url: "https://www.hedgewars.org/download/releases/Hedgewars-1.0.0.exe",
    urlMac: "https://www.hedgewars.org/download/releases/Hedgewars-1.0.0.dmg",
    // CPack NSIS uses CPACK_PACKAGE_INSTALL_DIRECTORY "Hedgewars ${version}"
    knownExePaths: [
      "%PROGRAMFILES%\\Hedgewars 1.0.0\\hedgewars.exe",
      "%PROGRAMFILES%\\Hedgewars 1.0.0\\bin\\hedgewars.exe",
      "%PROGRAMFILES(X86)%\\Hedgewars 1.0.0\\hedgewars.exe",
      "%PROGRAMFILES(X86)%\\Hedgewars 1.0.0\\bin\\hedgewars.exe",
      "%LOCALAPPDATA%\\Programs\\Hedgewars 1.0.0\\hedgewars.exe",
      "%LOCALAPPDATA%\\Programs\\Hedgewars 1.0.0\\bin\\hedgewars.exe",
      "%LOCALAPPDATA%\\Programs\\Hedgewars\\hedgewars.exe",
      "%LOCALAPPDATA%\\Programs\\Hedgewars\\bin\\hedgewars.exe",
      "%PROGRAMFILES%\\Hedgewars\\hedgewars.exe",
      "%PROGRAMFILES%\\Hedgewars\\bin\\hedgewars.exe",
      "%PROGRAMFILES(X86)%\\Hedgewars\\hedgewars.exe",
      "%PROGRAMFILES(X86)%\\Hedgewars\\bin\\hedgewars.exe",
      "%PROGRAMFILES%\\hedgewars\\hedgewars.exe",
      "%USERPROFILE%\\Hedgewars\\hedgewars.exe",
      "%USERPROFILE%\\Hedgewars\\bin\\hedgewars.exe",
      "C:\\Hedgewars 1.0.0\\hedgewars.exe",
      "C:\\Hedgewars 1.0.0\\bin\\hedgewars.exe",
      "C:\\Hedgewars\\hedgewars.exe",
      "C:\\Hedgewars\\bin\\hedgewars.exe",
      "%PROGRAMFILES(X86)%\\Steam\\steamapps\\common\\Hedgewars\\hedgewars.exe",
    ],
    registryTitles: ["Hedgewars", "Hedgewars 1.0.0"],
    exeHint: "hedgewars",
    /*
     * Hedgewars has no --connect: the 1.0.0 frontend's long options are
     * --nick/--port/--fullscreen/… with nothing to name a server, so this
     * previously said `["--connect", "{host}:{port}"]` and could never have
     * worked. Joining is a positional hwplay:// URL instead —
     * "hwplay://<HOST>[:<PORT>]", per the project's HWPlaySchemeSyntax page,
     * defaulting to 46631, which is the port the adapter hosts on.
     */
    connectArgs: ["hwplay://{host}:{port}"],
  },
  unvanquished: {
    enabled: true,
    kind: "github-zip",
    repo: "Unvanquished/updater",
    assetPattern: "UnvUpdaterWin\\.zip$",
    exeHint: "daemon|unvanquished|UnvanquishedUpdater|updater",
    note: "Installs the Unvanquished updater, which downloads the game.",
    connectArgs: ["+connect", "{host}:{port}"],
  },
  openciv3: {
    enabled: true,
    kind: "github-zip",
    repo: "C7-Game/OpenCiv3",
    assetPattern: "OpenCiv3_.*-Windows\\.zip$",
    exeHint: "OpenCiv3",
    note: "Runs standalone with placeholder art. PlayBound sets windowed 1920×1080 (Library → Display to change). Optional: install Civilization III Complete (Steam/GOG) for original graphics — OpenCiv3 auto-detects it.",
  },
  freeciv: {
    enabled: true,
    kind: "direct-installer",
    // Keep in sync with FREECIV_VERSION in platform/game-host/install.sh — party
    // hosting rejects clients when the VPS apt server is older than this build.
    url: "https://files.freeciv.org/packages/windows/Freeciv-3.2.5-msys2-win64-10-gtk4-setup.exe",
    /*
     * Linux gets the AppImage rather than the Windows setup under Wine. It is
     * the mainstream gtk4 client with the map editor — the same build the
     * project's own download page offers Linux users.
     *
     * The versions differ on purpose: upstream's newest Windows setup is still
     * 3.2.5 while the AppImage is 3.2.6, so each platform gets the newest
     * build that actually exists for it.
     */
    urlLinux: "https://files.freeciv.org/packages/appimage/Freeciv-gtk4-3.2.6-x86_64.AppImage",
    urlMac: "https://files.freeciv.org/packages/macos/freeciv-3.1.0-beta1-MacOS.tar.gz",
    fileName: "Freeciv-3.2.5-msys2-win64-10-gtk4-setup.exe",
    versionLabel: "3.2.5",
    exeHint: "freeciv-gtk4",
    registryTitles: ["Freeciv"],
    knownExePaths: [
      "%PROGRAMFILES%\\Freeciv-3.2.5-win64-10-client-gtk4\\freeciv-gtk4.exe",
      "%PROGRAMFILES(X86)%\\Freeciv-3.2.5-win64-10-client-gtk4\\freeciv-gtk4.exe",
      "%PROGRAMFILES%\\Freeciv-3.2.5-msys2-win64-10-gtk4\\freeciv-gtk4.exe",
      "%PROGRAMFILES(X86)%\\Freeciv-3.2.5-msys2-win64-10-gtk4\\freeciv-gtk4.exe",
      "%LOCALAPPDATA%\\Programs\\Freeciv-3.2.5-win64-10-client-gtk4\\freeciv-gtk4.exe",
    ],
    connectArgs: ["--autoconnect", "--server", "{host}", "--port", "{port}"],
    note: "Opens the official Freeciv GTK4 setup — finish the wizard, then Play.",
  },
  "villagers-and-heroes": {
    enabled: true,
    kind: "direct-installer",
    url: "https://villagersandheroes.com/VHSetup.exe",
    fileName: "VHSetup.exe",
    exeHint: "Villagers|VH|MadOtter",
    registryTitles: ["Villagers and Heroes", "Villagers & Heroes"],
    knownExePaths: [
      "%PROGRAMFILES%\\Villagers and Heroes\\Villagers and Heroes.exe",
      "%PROGRAMFILES(X86)%\\Villagers and Heroes\\Villagers and Heroes.exe",
      "%PROGRAMFILES%\\Mad Otter Games\\Villagers and Heroes\\Villagers and Heroes.exe",
      "%PROGRAMFILES(X86)%\\Mad Otter Games\\Villagers and Heroes\\Villagers and Heroes.exe",
      "%LOCALAPPDATA%\\Programs\\Villagers and Heroes\\Villagers and Heroes.exe",
      "%LOCALAPPDATA%\\Villagers and Heroes\\Villagers and Heroes.exe",
    ],
    note: "Official Mad Otter PC setup — finish the wizard, then Play. Steam not required.",
  },
  flightgear: {
    enabled: true,
    kind: "direct-installer",
    url: "https://download.flightgear.org/release-2024.1/flightgear-2024.1.6-windows-amd64.exe",
    urlMac: "https://download.flightgear.org/release-2024.1/flightgear-2024.1.6-macos-universal.dmg",
    urlLinux: "https://download.flightgear.org/release-2024.1/flightgear-2024.1.6-linux-amd64.AppImage",
    fileName: "flightgear-2024.1.6-windows-amd64.exe",
    versionLabel: "2024.1.6",
    exeHint: "fgfs",
    registryTitles: ["FlightGear"],
    knownExePaths: [
      "%PROGRAMFILES%\\FlightGear 2024.1.6\\bin\\fgfs.exe",
      "%PROGRAMFILES(X86)%\\FlightGear 2024.1.6\\bin\\fgfs.exe",
      "%PROGRAMFILES%\\FlightGear\\bin\\fgfs.exe",
      "%PROGRAMFILES(X86)%\\FlightGear\\bin\\fgfs.exe",
      "%LOCALAPPDATA%\\Programs\\FlightGear 2024.1.6\\bin\\fgfs.exe",
      "%LOCALAPPDATA%\\Programs\\FlightGear\\bin\\fgfs.exe",
    ],
    connectArgs: ["--multiplay=out,10,{host},{port}"],
    note: "Opens the official FlightGear Windows setup — finish the wizard, then Play.",
  },
  freedoom: {
    enabled: true,
    kind: "direct-zip",
    url: "https://zandronum.com/downloads/zandronum3.2.1-win64-base.zip",
    fileName: "zandronum3.2.1-win64-base.zip",
    exeHint: "zandronum",
    overlayUrl: "https://github.com/freedoom/freedoom/releases/download/v0.13.0/freedoom-0.13.0.zip",
    overlayFileName: "freedoom-0.13.0.zip",
    connectArgs: ["+connect", "{host}:{port}"],
    knownExePaths: [
      "%LOCALAPPDATA%\\Zandronum\\zandronum.exe",
      "%PROGRAMFILES%\\Zandronum\\zandronum.exe",
      "%PROGRAMFILES(X86)%\\Zandronum\\zandronum.exe",
      "~/PlayBound/Games/freedoom/zandronum/zandronum.exe",
      "~/PlayBound/Games/freedoom/zandronum.exe",
    ],
    note: "Bundles the Zandronum multiplayer source port with Freedoom Phase 1 & 2 IWADs for one-click play.",
  },
  freelancer: {
    /*
     * Owner-supplied, exactly like the EverQuest Titanium editions.
     *
     * Freelancer is still Microsoft's copyright and was never released as
     * freeware, so PlayBound never ships it — this used to point at a rip of
     * the 2003 retail CD on archive.org, which was both dead and not ours to
     * distribute. requiresBaseDir makes the launcher ask the player for their
     * own install first; everything PlayBound adds goes on top of that copy.
     */
    enabled: true,
    kind: "locate-then-zip",
    requiresBaseDir: true,
    exeHint: "Freelancer|FL",
    knownExePaths: [
      "%PROGRAMFILES%\\Microsoft Games\\Freelancer\\EXE\\Freelancer.exe",
      "%PROGRAMFILES(X86)%\\Microsoft Games\\Freelancer\\EXE\\Freelancer.exe",
      "%LOCALAPPDATA%\\Programs\\Freelancer\\EXE\\Freelancer.exe",
      "%USERPROFILE%\\Games\\Freelancer\\EXE\\Freelancer.exe",
    ],
    note: "Requires your own copy of Freelancer. PlayBound never ships the game — it locates your install and applies the community patches on top.",
  },
  "privateer-gemini-gold": {
    enabled: true,
    // The project publishes its own Windows installer on SourceForge; verified
    // 321 MB and serving 200 to the launcher's user agent.
    kind: "direct-installer",
    url: "https://downloads.sourceforge.net/project/privateer/Wing%20Commander%20Privateer/Privateer%20Gemini%20Gold%201.03/PrivateerGold1.03.exe",
    urlMac: "https://downloads.sourceforge.net/project/privateer/Wing%20Commander%20Privateer/Privateer%20Gemini%20Gold%201.03/PrivateerGold1.03.dmg",
    urlLinux: "https://downloads.sourceforge.net/project/privateer/Wing%20Commander%20Privateer/Privateer%20Gemini%20Gold%201.03/PrivateerGold1.03.bz2.bin",
    fileName: "PrivateerGold1.03.exe",
    versionLabel: "1.03",
    exeHint: "privateer|vegastrike",
    registryTitles: ["Privateer Gemini Gold", "Privateer"],
    knownExePaths: [
      "%PROGRAMFILES%\\Privateer Gemini Gold\\privateer.exe",
      "%PROGRAMFILES(X86)%\\Privateer Gemini Gold\\privateer.exe",
      "%LOCALAPPDATA%\\Programs\\Privateer Gemini Gold\\privateer.exe",
    ],
    note: "Downloads the official Privateer Gemini Gold setup for your operating system — finish the installer, then Play.",
  },
  "the-ur-quan-masters": {
    enabled: true,
    // Upstream never published a 0.8.0 zip — the 0.8 directory ships a win32
    // *installer*, so both the filename and the kind were wrong and the
    // download 404'd. Verified against the SourceForge 0.8 file listing.
    kind: "direct-installer",
    url: "https://downloads.sourceforge.net/project/sc2/UQM/0.8/uqm-0.8-win32.exe",
    urlMac: "https://downloads.sourceforge.net/project/sc2/UQM/0.8/uqm-0.8-macos.dmg",
    fileName: "uqm-0.8-win32.exe",
    exeHint: "uqm",
    overlayUrl: "https://downloads.sourceforge.net/project/sc2/UQM/0.8/uqm-0.8.0-content.uqm",
    overlayFileName: "uqm-0.8.0-content.uqm",
    knownExePaths: [
      "%PROGRAMFILES%\\The Ur-Quan Masters\\uqm.exe",
      "%PROGRAMFILES(X86)%\\The Ur-Quan Masters\\uqm.exe",
      "%LOCALAPPDATA%\\Programs\\The Ur-Quan Masters\\uqm.exe",
      "%USERPROFILE%\\Games\\UQM\\uqm.exe",
    ],
    note: "Official open-source port of Star Control II with full game content.",
  },
  airforce: {
    /*
     * DISABLED — allegro.cc is gone, not just this file. The whole host fails
     * to resolve, so the attachment this pointed at cannot be recovered from
     * it, and there is no other publisher: AirForce was distributed solely
     * through that community's attachment system.
     *
     * Left in place rather than deleted so the game keeps its catalog entry
     * and this note explains why it cannot be installed. Re-enable only
     * against a source that actually serves the file.
     */
    enabled: false,
    kind: "direct-zip",
    url: "https://www.allegro.cc/files/attachment/593457",
    fileName: "AirForce_Executable_1.0.0.0.zip",
    exeHint: "AirForce",
    note: "Classic 1942-style vertical shoot 'em up built with Allegro.",
  },
  bzflag: {
    enabled: true,
    // BZFlag tags releases on GitHub but attaches no binaries to them, so the
    // asset pattern could never match. Windows builds are published on their
    // own download host instead.
    kind: "direct-installer",
    url: "https://download.bzflag.org/bzflag/windows/2.4.30/bzflag-2.4.30.exe",
    urlMac: "https://download.bzflag.org/bzflag/macos/2.4.30/BZFlag-2.4.30-macOS.zip",
    fileName: "bzflag-2.4.30.exe",
    versionLabel: "2.4.30",
    exeHint: "bzflag",
    knownExePaths: [
      "%PROGRAMFILES%\\BZFlag\\bzflag.exe",
      "%PROGRAMFILES(X86)%\\BZFlag\\bzflag.exe",
      "%LOCALAPPDATA%\\Programs\\BZFlag\\bzflag.exe",
    ],
    connectArgs: ["-e", "{host}:{port}"],
    note: "3D multiplayer tank battle game with capture the flag.",
  },
  "beneath-a-steel-sky": {
    enabled: true,
    kind: "direct-zip",
    url: "https://downloads.scummvm.org/frs/extras/Beneath%20a%20Steel%20Sky/bass-cd-1.2.zip",
    fileName: "bass-cd-1.2.zip",
    exeHint: "scummvm|sky",
    knownExePaths: [
      "%PROGRAMFILES%\\GOG Galaxy\\Games\\Beneath a Steel Sky\\scummvm.exe",
      "%PROGRAMFILES(X86)%\\GOG Galaxy\\Games\\Beneath a Steel Sky\\scummvm.exe",
      "%PROGRAMFILES%\\Beneath a Steel Sky\\scummvm.exe",
      "%PROGRAMFILES(X86)%\\Beneath a Steel Sky\\scummvm.exe",
      "%PROGRAMFILES%\\Steam\\steamapps\\common\\Beneath a Steel Sky\\scummvm.exe",
      "%PROGRAMFILES(X86)%\\Steam\\steamapps\\common\\Beneath a Steel Sky\\scummvm.exe",
    ],
    note: "Official freeware release of the complete CD Talkie version by Revolution Software.",
  },
  "lincity-ng": {
    enabled: true,
    kind: "github-zip",
    repo: "lincity-ng/lincity-ng",
    assetPattern: "win64.*\\.zip$|windows.*\\.zip$|\\.zip$",
    exeHint: "lincity|lincity-ng",
  },
  openarena: {
    enabled: true,
    kind: "direct-zip",
    url: "https://downloads.sourceforge.net/project/oarena/openarena-0.8.8.zip",
    exeHint: "openarena",
    connectArgs: ["+connect", "{host}:{port}"],
  },
  wolfenstein: {
    enabled: true,
    // ECWolf tags versions but publishes no GitHub releases at all, so this
    // recipe could never resolve. Builds come from the project's own site.
    kind: "direct-zip",
    url: "https://maniacsvault.net/ecwolf/files/ecwolf/1.x/ecwolf-1.4.2_x64.zip",
    fileName: "ecwolf-1.4.2_x64.zip",
    versionLabel: "1.4.2",
    /*
     * The shareware episode, so Install produces a playable game rather than
     * an engine with nothing to run.
     *
     * ECWolf ships no game data, and this recipe used to say to add it
     * "separately" — which left the player with ecwolf.exe and no way in.
     * Apogee's 1992 shareware release is freely redistributable and ECWolf
     * carries a first-class definition for it: iwadinfo.txt declares
     * "Wolfenstein 3D Shareware" (Autoname Wolf.Wolf3D.Shareware), detected by
     * the BJPIC and VISACARD lumps these files supply.
     *
     * Curated to the eight files the engine reads. The original archive also
     * holds the DOS WOLF3D.EXE, which is not the engine we launch, and a saved
     * CONFIG.WL1 that would overwrite the player's own settings.
     *
     * No overlayDest: the ECWolf zip is flat, so the data belongs in the game
     * root beside ecwolf.exe and ecwolf.pk3.
     */
    overlayUrl:
      "https://mirror.playbound.club/games/wolfenstein/1.4.2/wolf3d-shareware-data.zip",
    overlayFileName: "wolf3d-shareware-data.zip",
    note: "ECWolf with the freely redistributable Wolfenstein 3D shareware episode — one install, ready to play.",
    exeHint: "ecwolf",
  },
  everquest: {
    enabled: true,
    kind: "external",
    url: "https://www.everquest.com",
    note: "Prefer an edition: EverQuest Live (Daybreak LaunchPad), Project Quarm, or Project 1999.",
  },
  starcraft: {
    enabled: true,
    kind: "external",
    url: "https://starcraft.com",
    note: "Install StarCraft Remastered free via Battle.net.",
  },
  "diablo-2": {
    enabled: true,
    kind: "external",
    url: "https://diablo2.blizzard.com",
    note: "Diablo II: Resurrected via Battle.net (or legal classic).",
  },
  "war-thunder": {
    enabled: true,
    kind: "external",
    url: "https://store.steampowered.com/app/236390/War_Thunder/",
    note: "Steam or Gaijin launcher.",
  },
  "world-of-tanks": {
    enabled: true,
    kind: "external",
    url: "https://worldoftanks.com",
    note: "Install via Wargaming Game Center.",
  },
  "apex-legends": {
    enabled: true,
    kind: "external",
    url: "https://store.steampowered.com/app/1172470/Apex_Legends/",
    note: "Steam or EA App.",
  },
  hearthstone: {
    enabled: true,
    kind: "external",
    url: "https://hearthstone.blizzard.com",
    note: "Install via Battle.net.",
  },
  "team-fortress-2": {
    enabled: true,
    kind: "external",
    url: "https://store.steampowered.com/app/440/Team_Fortress_2/",
    note: "Free on Steam.",
  },
  "genshin-impact": {
    enabled: true,
    kind: "direct-installer",
    url: "https://sg-hyp-public.hoyoverse.com/hyp/hyp-prod/pkg/installer/HYP_1.0.0.0_Setup.exe",
    fileName: "HYP_Genshin_Setup.exe",
    registryTitles: ["Genshin Impact", "HoYoPlay", "miHoYo Launcher"],
    knownExePaths: [
      "%PROGRAMFILES%\\Genshin Impact\\Genshin Impact Game\\GenshinImpact.exe",
      "%PROGRAMFILES%\\HoYoPlay\\launcher.exe",
      "%PROGRAMFILES(X86)%\\Genshin Impact\\launcher.exe",
      "C:\\Program Files\\Genshin Impact\\Genshin Impact Game\\GenshinImpact.exe",
      "C:\\Program Files\\HoYoPlay\\launcher.exe",
    ],
    exeHint: "GenshinImpact|HoYoPlay",
    note: "Official HoYoPlay standalone PC client from HoYoverse.",
  },
  "dota-2": {
    enabled: true,
    kind: "external",
    url: "https://store.steampowered.com/app/570/Dota_2/",
    registryTitles: ["Dota 2"],
    knownExePaths: [
      "%PROGRAMFILES(X86)%\\Steam\\steamapps\\common\\dota 2 beta\\game\\bin\\win64\\dota2.exe",
      "%PROGRAMFILES%\\Steam\\steamapps\\common\\dota 2 beta\\game\\bin\\win64\\dota2.exe",
    ],
    exeHint: "dota2|dota",
    note: "Free on Steam (App ID 570). Launches through Steam client.",
  },
  "league-of-legends": {
    enabled: true,
    kind: "direct-installer",
    url: "https://lol.secure.dyn.riotcdn.net/channels/public/x/installer/current/live.na.exe",
    /*
     * Riot ship the Mac installer as a zip, not a dmg — same path, different
     * extension. Verified: it carries "Install League of Legends na.app".
     *
     * The kind stays direct-installer, which on macOS hands the file to the
     * OS. A zip opens in Archive Utility and the player runs the .app it
     * extracts, so it is one step longer than a dmg but it is Riot's own
     * installer rather than a Windows binary the Mac would simply refuse.
     */
    urlMac: "https://lol.secure.dyn.riotcdn.net/channels/public/x/installer/current/live.na.zip",
    fileName: "Install-League-of-Legends-NA.exe",
    registryTitles: ["League of Legends", "Riot Client"],
    knownExePaths: [
      "C:\\Riot Games\\League of Legends\\LeagueClient.exe",
      "C:\\Riot Games\\Riot Client\\RiotClientServices.exe",
      "%PROGRAMFILES%\\Riot Games\\League of Legends\\LeagueClient.exe",
    ],
    exeHint: "LeagueClient|RiotClient",
    note: "Official Riot standalone installer for League of Legends and Riot Client.",
  },
  valorant: {
    enabled: true,
    kind: "external",
    url: "https://playvalorant.com",
    note: "Riot Client + Vanguard required.",
  },
  "counter-strike-2": {
    enabled: true,
    kind: "external",
    url: "https://store.steampowered.com/app/730/CounterStrike_2/",
    note: "Free on Steam.",
  },
  "quake-champions": {
    enabled: true,
    kind: "external",
    url: "https://store.steampowered.com/app/611500/Quake_Champions/",
    registryTitles: ["Quake Champions"],
    knownExePaths: [
      "%PROGRAMFILES(X86)%\\Steam\\steamapps\\common\\quakechampions\\client\\bin\\pc\\QuakeChampions.exe",
      "%PROGRAMFILES%\\Steam\\steamapps\\common\\quakechampions\\client\\bin\\pc\\QuakeChampions.exe",
    ],
    exeHint: "QuakeChampions|quake",
    note: "Free on Steam (App ID 611500). Launches through Steam client.",
  },

  /*
   * ── MMOs that ship their own installer ────────────────────────────
   *
   * These were seeded pointing at Steam, which meant "install" opened a store
   * page. Each one publishes a real installer that downloads without a login,
   * so the launcher can fetch and run it directly instead. Every URL below was
   * checked with a ranged GET and returned a real binary.
   *
   * What the user gets is the game's own installer/updater — the multi-GB
   * client download still happens inside that, which is unavoidable for
   * patch-based MMOs and is exactly how these games install normally.
   *
   * On detection: registryTitles is the load-bearing part, because the launcher
   * matches the Windows uninstall DisplayName by prefix and then resolves the
   * exe from DisplayIcon/InstallLocation. knownExePaths are accelerators for
   * default install locations — they let detection succeed without shelling out
   * to PowerShell, but a miss just falls through to the registry. Anyone who
   * installs to a custom directory is covered by the registry path.
   */

  "albion-online": {
    enabled: true,
    kind: "direct-installer",
    url: "https://live.albiononline.com/clients/latest/albion-online-setup.exe",
    // Same path, .pkg rather than .dmg — Albion ship a Mac installer package.
    urlMac: "https://live.albiononline.com/clients/latest/albion-online-setup.pkg",
    fileName: "albion-online-setup.exe",
    exeHint: "Albion.?Online",
    registryTitles: ["Albion Online"],
    knownExePaths: [
      "%PROGRAMFILES%\\AlbionOnline\\launcher\\Albion-Online.exe",
      "%PROGRAMFILES%\\Albion Online\\launcher\\Albion-Online.exe",
      "%LOCALAPPDATA%\\Programs\\AlbionOnline\\launcher\\Albion-Online.exe",
      "%LOCALAPPDATA%\\AlbionOnline\\launcher\\Albion-Online.exe",
    ],
    note: "Installs the Albion Online launcher, which then downloads the game.",
  },

  "guild-wars-2": {
    enabled: true,
    kind: "direct-installer",
    // account.arena.net/content/download/gw2/win/64 302s here; using the CDN
    // target directly avoids a redirect hop that rejects HEAD requests.
    url: "https://cloudfront.guildwars2.com/client/branches/Gw2Setup-64.exe",
    fileName: "Gw2Setup-64.exe",
    exeHint: "Gw2-64",
    registryTitles: ["Guild Wars 2"],
    knownExePaths: [
      "%PROGRAMFILES%\\Guild Wars 2\\Gw2-64.exe",
      "%PROGRAMFILES(X86)%\\Guild Wars 2\\Gw2-64.exe",
    ],
    note: "Gw2Setup is installer, updater and client in one — it downloads the game on first run.",
  },

  "lord-of-the-rings-online": {
    enabled: true,
    kind: "direct-installer",
    url: "https://akamai.lotro.com/lotro/lotrolive.exe",
    fileName: "lotrolive.exe",
    exeHint: "lotroclient|LotroLauncher",
    registryTitles: ["The Lord of the Rings Online", "Lord of the Rings Online"],
    knownExePaths: [
      "%PROGRAMFILES(X86)%\\StandingStoneGames\\The Lord of the Rings Online\\LotroLauncher.exe",
      "%PROGRAMFILES%\\StandingStoneGames\\The Lord of the Rings Online\\LotroLauncher.exe",
      // Pre-Standing-Stone installs still live under the Turbine folder.
      "%PROGRAMFILES(X86)%\\Turbine\\The Lord of the Rings Online\\LotroLauncher.exe",
    ],
    note: "Installs the LOTRO launcher, which then patches the full client.",
  },

  "dc-universe-online": {
    enabled: true,
    kind: "direct-installer",
    url: "https://launch.daybreakgames.com/installer/DCUO_setup.exe?v=23",
    fileName: "DCUO_setup.exe",
    exeHint: "LaunchPad|DCGAME",
    registryTitles: ["DC Universe Online", "DCUO"],
    knownExePaths: [
      "%PROGRAMFILES(X86)%\\Daybreak Game Company\\Installed Games\\DC Universe Online Live\\LaunchPad.exe",
      "%PROGRAMFILES(X86)%\\Sony Online Entertainment\\Installed Games\\DC Universe Online Live\\LaunchPad.exe",
      "%PUBLIC%\\Daybreak Game Company\\Installed Games\\DC Universe Online Live\\LaunchPad.exe",
      "%PUBLIC%\\Sony Online Entertainment\\Installed Games\\DC Universe Online Live\\LaunchPad.exe",
    ],
    note: "Installs the Daybreak launchpad, which then downloads the game.",
  },

  "star-wars-the-old-republic": {
    enabled: true,
    kind: "direct-installer",
    url: "https://cdn-d6patch.swtor.com/swtor/setup/SWTOR_setup.exe",
    fileName: "SWTOR_setup.exe",
    exeHint: "launcher|swtor",
    registryTitles: ["Star Wars", "Star Wars™: The Old Republic", "Star Wars: The Old Republic"],
    knownExePaths: [
      "%PROGRAMFILES(X86)%\\EA\\BioWare\\Star Wars-The Old Republic\\launcher.exe",
      "%PROGRAMFILES(X86)%\\Electronic Arts\\BioWare\\Star Wars-The Old Republic\\launcher.exe",
      "%PROGRAMFILES%\\EA\\BioWare\\Star Wars-The Old Republic\\launcher.exe",
    ],
    note: "Installs the SWTOR launcher, which then downloads the game.",
  },

  "old-school-runescape": {
    enabled: true,
    kind: "direct-installer",
    url: "https://www.runescape.com/downloads/oldschool.msi",
    // Jagex ship a Mac client; without it the .msi trips resolveDownload's
    // refusal and a Mac cannot install at all.
    urlMac: "https://www.runescape.com/downloads/oldschool.dmg",
    fileName: "OldSchool.msi",
    exeHint: "OldSchool|JagexLauncher",
    registryTitles: ["Old School RuneScape", "Jagex Launcher"],
    knownExePaths: [
      "%PROGRAMFILES(X86)%\\Jagex\\Old School RuneScape\\OldSchool.exe",
      "%PROGRAMFILES%\\Jagex\\Old School RuneScape\\OldSchool.exe",
      "%PROGRAMFILES(X86)%\\Jagex Launcher\\JagexLauncher.exe",
      "%LOCALAPPDATA%\\Jagex Launcher\\JagexLauncher.exe",
    ],
    note: "Small client — the game itself streams, so there is no large download.",
  },

  "world-of-sea-battle": {
    enabled: true,
    kind: "direct-installer",
    // Xsolla-hosted launcher build; the GUID is the game's launcher project id,
    // not a per-session token, so the URL is stable across builds.
    url: "https://installer.launcher.xsolla.com/xlauncher-builds/xsolla-launcher-update/786ad960-bdf8-464a-94ff-1c326c963292/bin/installer.exe",
    fileName: "WorldOfSeaBattle-Setup.exe",
    exeHint: "World.?of.?Sea.?Battle|xlauncher",
    registryTitles: ["World of Sea Battle", "Xsolla Launcher"],
    knownExePaths: [
      "%LOCALAPPDATA%\\Programs\\World of Sea Battle\\World of Sea Battle.exe",
      "%LOCALAPPDATA%\\XsollaLauncher\\xlauncher.exe",
      "%PROGRAMFILES%\\World of Sea Battle\\World of Sea Battle.exe",
    ],
    note: "Installs the Xsolla launcher used by World of Sea Battle.",
  },

  warframe: {
    enabled: true,
    kind: "direct-installer",
    url: "https://content.warframe.com/dl/Warframe.msi",
    fileName: "Warframe.msi",
    exeHint: "Warframe",
    registryTitles: ["Warframe"],
    knownExePaths: [
      "%PROGRAMFILES%\\Warframe\\Tools\\Launcher.exe",
      "%PROGRAMFILES%\\Warframe\\Downloaded\\Public\\Warframe.x64.exe",
      "%PROGRAMFILES(X86)%\\Steam\\steamapps\\common\\Warframe\\Tools\\Launcher.exe",
      "%PROGRAMFILES(X86)%\\Steam\\steamapps\\common\\Warframe\\Warframe.x64.exe",
    ],
    note: "Official Warframe.msi from Digital Extremes. Steam app 230410 is an alternative.",
  },

  "asphalt-legends": {
    enabled: true,
    kind: "external",
    url: "https://store.steampowered.com/app/1815780/Asphalt_Legends/",
    steamAppId: "1815780",
    exeHint: "asphalt",
    knownExePaths: [
      "%PROGRAMFILES(X86)%\\Steam\\steamapps\\common\\Asphalt Legends\\AsphaltLegends.exe",
      "%PROGRAMFILES(X86)%\\Steam\\steamapps\\common\\Asphalt Legends Unite\\AsphaltLegendsUnite.exe",
      "%PROGRAMFILES(X86)%\\Steam\\steamapps\\common\\Asphalt 9\\Asphalt9_wgp.exe",
      "%PROGRAMFILES%\\Steam\\steamapps\\common\\Asphalt Legends\\AsphaltLegends.exe",
      "%PROGRAMFILES%\\Steam\\steamapps\\common\\Asphalt Legends Unite\\AsphaltLegendsUnite.exe",
      "%PROGRAMFILES%\\Steam\\steamapps\\common\\Asphalt 9\\Asphalt9_wgp.exe",
      "Asphalt Legends\\AsphaltLegends.exe",
      "Asphalt Legends Unite\\AsphaltLegendsUnite.exe",
      "Asphalt 9\\Asphalt9_wgp.exe",
      "AsphaltLegends.exe",
      "AsphaltLegendsUnite.exe",
      "Asphalt9_wgp.exe",
    ],
    note: "Free on Steam (and Epic). Live-service client — always-online.",
  },

  "asherons-call": {
    enabled: true,
    kind: "direct-installer",
    url: "https://github.com/torreyd/ThwargLauncher/releases/download/v3.4.1.0/ThwargLauncherInstaller.exe",
    fileName: "ThwargLauncherInstaller.exe",
    versionLabel: "v3.4.1",
    exeHint: "thwarg|acclient",
    knownExePaths: [
      "%LOCALAPPDATA%\\Programs\\ThwargLauncher\\ThwargLauncher.exe",
      "%PROGRAMFILES(X86)%\\Thwargle Games\\ThwargLauncher\\ThwargLauncher.exe",
      "%PROGRAMFILES%\\Thwargle Games\\ThwargLauncher\\ThwargLauncher.exe",
      "%LOCALAPPDATA%\\ThwargLauncher\\ThwargLauncher.exe",
      "%PROGRAMFILES(X86)%\\Turbine\\Asheron's Call\\acclient.exe",
      "%PROGRAMFILES%\\Turbine\\Asheron's Call\\acclient.exe",
      "%LOCALAPPDATA%\\Turbine\\Asheron's Call\\acclient.exe",
      "ThwargLauncher.exe",
      "acclient.exe",
    ],
    note: "Installs ThwargLauncher, the universal launcher and server connector for Asheron's Call ACE servers.",
  },

  "tinywind-pixel-pirate-sailing-game": {
    enabled: true,
    kind: "external",
    url: "https://tinywind.io",
    note: "Plays in the browser. No PlayBound desktop installer yet.",
  },

  "marathon-2": {
    enabled: true,
    kind: "github-zip",
    repo: "Aleph-One-Marathon/alephone",
    assetPattern: "^Marathon2-\\d{8}-Win\\.zip$",
    exeHint: "Marathon2.exe",
    versionLabel: "Aleph One 1.6",
    note: "Bundles the Aleph One engine and complete Marathon 2 scenario.",
  },

  marathon: {
    enabled: true,
    kind: "github-zip",
    repo: "Aleph-One-Marathon/alephone",
    assetPattern: "^Marathon-\\d{8}-Win\\.zip$",
    exeHint: "Marathon.exe",
    versionLabel: "Aleph One 1.6",
    note: "Bundles the Aleph One engine and complete Marathon scenario.",
  },

  alephone: {
    enabled: true,
    kind: "github-zip",
    repo: "Aleph-One-Marathon/alephone",
    assetPattern: "^Marathon2-\\d{8}-Win\\.zip$",
    exeHint: "Marathon2.exe",
    versionLabel: "Aleph One 1.6",
    note: "Bundles the Aleph One engine and complete Marathon scenarios.",
  },

  "mega-man-unlimited": {
    enabled: true,
    /*
     * One click rather than a hand-off to the creator's page. The zip is
     * linked directly from that page and served by the creator's own host, so
     * PlayBound still hosts nothing — it just follows the same link the player
     * would have clicked. Verified: 200, application/zip, ~97.6 MB.
     */
    kind: "direct-zip",
    url: "https://megaphilx.com/Game/MegaManUnlimitedV131.zip",
    fileName: "MegaManUnlimitedV131.zip",
    versionLabel: "1.3.1",
    // Archive contains a single "MegaMan Unlimited/" folder holding MMU.exe.
    exeHint: "MMU",
    installRoot: "MegaMan Unlimited",
    note: "Unofficial fangame, downloaded straight from the creator’s site — PlayBound does not host the zip.",
  },

  holocure: {
    enabled: true,
    steamAppId: "2420510",
    kind: "direct-zip",
    url: "https://mirror.playbound.club/launcher-packages/games/holocure/1787200318272-HoloCure.zip",
    fileName: "HoloCure.zip",
    versionLabel: "0.7.1 (latest)",
    exeHint: "HoloCure|holocure",
    knownExePaths: [
      "%LOCALAPPDATA%\\HoloCure\\HoloCure.exe",
      "%PROGRAMFILES%\\HoloCure\\HoloCure.exe",
      "%PROGRAMFILES(X86)%\\Steam\\steamapps\\common\\HoloCure\\HoloCure.exe",
      "~/PlayBound/Games/holocure/HoloCure.exe",
      "~/.local/share/HoloCure/HoloCure.exe",
      "~/.steam/steam/steamapps/common/HoloCure/HoloCure.exe",
    ],
    note: "Downloads and extracts the official standalone HoloCure build. Runs on Windows and Linux (via Wine/Proton/Steam Deck).",
  },

  daggerfall: {
    enabled: true,
    kind: "direct-zip",
    url: "https://cdnstatic.bethsoft.com/elderscrolls.com/assets/files/tes/extras/DFInstall.zip",
    fileName: "DFInstall.zip",
    versionLabel: "1.0 (Bethesda freeware release)",
    exeHint: "FALL.EXE",
    knownExePaths: [
      "DFCD/DAGGER/FALL.EXE",
      "DAGGER/FALL.EXE",
      "FALL.EXE",
    ],
    launchArgs: ["Z.CFG"],
    needsDosBox: true,
    note: "Bethesda's freeware Classic DOS release, configured automatically and launched through PlayBound-managed DOSBox Staging. Daggerfall Unity is available as its own edition.",
  },

  /**
   * Default install is OpenMW (engine). Party / dedicated play uses the TES3MP
   * edition — keep Multiplayer + server launchMethods on the parent game so the
   * party picker does not treat Morrowind as singleplayer-only.
   */
  morrowind: {
    enabled: true,
    kind: "github-installer",
    repo: "OpenMW/openmw",
    assetPattern: "OpenMW-.*-Windows-x64\\.exe$",
    assetPatternMac: "OpenMW-.*-macOS-.*\\.dmg$",
    exeHint: "openmw.exe",
    knownExePaths: ["openmw.exe", "openmw-launcher.exe"],
    versionLabel: "OpenMW 0.51",
    note: "Install OpenMW, then point it at your legal Morrowind GOTY data folder. Use the TES3MP edition for multiplayer.",
  },

  "tes-arena": {
    enabled: true,
    kind: "direct-zip",
    url: ARENA_GAMEFILES_URL,
    fileName: ARENA_GAMEFILES_FILE,
    versionLabel: "1.06 (Bethesda freeware release)",
    exeHint: TES_ARENA_EXE_HINT,
    knownExePaths: [...TES_ARENA_KNOWN_EXE_PATHS],
    needsDosBox: true,
    note: "Bethesda's official freeware release. OpenTESArena is a separate edition and overlays these files into data/ARENA.",
  },

  "star-wars-galaxies": {
    enabled: true,
    kind: "external",
    // The project moved to swgr.org; swgrestoration.com no longer resolves at
    // all (no DNS, not a 404). Still actively developed — content updates
    // through 2026 — and their installer fetches the game client itself, so a
    // hand-off is the right shape here.
    url: "https://swgr.org/play/",
    exeHint: "SWGR|swg",
    knownExePaths: [
      "%LOCALAPPDATA%\\SWG Restoration\\SWGRestoration.exe",
      "%PROGRAMFILES%\\SWG Restoration\\SWGRestoration.exe",
      "~/PlayBound/Games/star-wars-galaxies/SWGRestoration.exe",
    ],
    note: "Star Wars Galaxies restoration MMO client with Windows and Linux launcher support.",
  },

  pixreveal: {
    enabled: true,
    kind: "external",
    url: "https://pixreveal.com",
    note: "Play directly in any web browser without installation.",
  },

  "gamebuddies-io": {
    enabled: true,
    kind: "external",
    url: "https://gamebuddies.io",
    note: "Play directly in any web browser without installation.",
  },

  "hurry-curry": {
    enabled: true,
    kind: "direct-exe",
    url: "https://hurrycurry-download.metamuffin.org/client-x86_64-pc-windows-gnu.exe",
    urlMac: "https://hurrycurry-download.metamuffin.org/client-all-apple-darwin.zip",
    urlLinux: "https://hurrycurry-download.metamuffin.org/client-x86_64-unknown-linux-gnu",
    fileName: "hurrycurry-client.exe",
    exeHint: "hurrycurry|HurryCurry",
    versionLabel: "v3.1.1",
    note: "Portable clients for Windows, macOS, and Linux. Also playable in the browser.",
  },
  freetrain: {
    enabled: true,
    kind: "direct-zip",
    url: "https://mirror.playbound.club/games/freetrain/20070604/freetrain-windows-32bit.zip",
    fileName: "freetrain-windows-32bit.zip",
    exeHint: "FreeTrain",
    knownExePaths: ["FreeTrain.exe"],
    needsDirectDrawWrapper: true,
    versionLabel: "2007-06-04",
    note:
      "PlayBound installs a DirectDraw compatibility layer (dgVoodoo2) automatically so FreeTrain can start on modern Windows.",
  },
  "gradius-remake": {
    enabled: true,
    kind: "direct-zip",
    url: "https://archive.org/download/gradius-remake-pc/GradiusRemake.zip",
    fileName: "GradiusRemake.zip",
    exeHint: "Gradius|Nemesis",
    versionLabel: "v1.2",
    note: "Standalone portable arcade shoot 'em up package with full gamepad and scanline options.",
  },
  "metal-slug-remake": {
    enabled: true,
    kind: "direct-zip",
    url: "https://archive.org/download/metal-slug-remake-pc/MetalSlugRemake.zip",
    fileName: "MetalSlugRemake.zip",
    exeHint: "MetalSlug",
    versionLabel: "v1.0",
    note: "Standalone portable arcade run-and-gun package with full controller mapping.",
  },
  bombsquad: {
    enabled: true,
    kind: "direct-zip",
    url: "https://files.ballistica.net/bombsquad/builds/BombSquad_Windows_1.8.0b3.zip",
    urlMac: "https://files.ballistica.net/bombsquad/builds/BombSquad_Mac_1.8.0b3.dmg",
    urlLinux: "https://files.ballistica.net/bombsquad/builds/BombSquad_Linux_x86_64_1.8.0b3.tar.gz",
    fileName: "BombSquad_Windows.zip",
    exeHint: "BombSquad",
    versionLabel: "1.8.0b3",
    note: "Official BombSquad desktop package (Windows zip, Mac DMG, Linux tar.gz) with gamepad and LAN party support.",
  },
  "re-volt-rvgl": {
    enabled: true,
    kind: "direct-zip",
    url: "https://distribute.re-volt.io/releases/rvgl_full_win64_original.zip",
    urlMac: "https://distribute.re-volt.io/releases/rvgl_full_macos_original.dmg",
    urlLinux: "https://distribute.re-volt.io/releases/rvgl_full_linux_original.zip",
    fileName: "rvgl_full_win64_original.zip",
    exeHint: "rvgl",
    versionLabel: "v23.1030a",
    connectArgs: ["-lobby", "{host}:{port}"],
    note: "Complete standalone Re-Volt (RVGL) 64-bit Windows release with original soundtrack and Dreamcast content.",
  },
  openhv: {
    enabled: true,
    kind: "github-zip",
    repo: "OpenHV/OpenHV",
    assetPattern: "x64-winportable\\.zip$",
    url: "https://github.com/OpenHV/OpenHV/releases/download/20250725/OpenHV-20250725-x64-winportable.zip",
    fileName: "OpenHV-x64-winportable.zip",
    exeHint: "OpenHV",
    versionLabel: "20250725",
    note: "Official OpenHV portable 64-bit Windows release.",
  },
  srb2: {
    enabled: true,
    kind: "direct-zip",
    url: "https://github.com/STJr/SRB2/releases/download/SRB2_release_2.2.13/SRB2-v2213-Full.zip",
    urlMac: "https://github.com/STJr/SRB2/releases/download/SRB2_release_2.2.13/SRB2-2.2.13-macOS-Installer.dmg",
    fileName: "SRB2-v2213-Full.zip",
    exeHint: "srb2win",
    versionLabel: "2.2.13",
    note: "Official 3D Sonic platformer built on a modified Doom engine.",
  },
  trackmania: {
    enabled: true,
    kind: "direct-installer",
    url: "https://static3.cdn.ubi.com/orbit/launcher_installer/UbisoftConnectInstaller.exe",
    fileName: "UbisoftConnectInstaller.exe",
    versionLabel: "Ubisoft Connect",
    exeHint: "Trackmania|upc",
    registryTitles: ["Ubisoft Connect", "Trackmania"],
    knownExePaths: [
      "%PROGRAMFILES%\\Ubisoft\\Ubisoft Game Launcher\\games\\Trackmania\\Trackmania.exe",
      "%PROGRAMFILES(X86)%\\Ubisoft\\Ubisoft Game Launcher\\games\\Trackmania\\Trackmania.exe",
      "%PROGRAMFILES%\\Ubisoft\\Ubisoft Game Launcher\\upc.exe",
      "%PROGRAMFILES(X86)%\\Ubisoft\\Ubisoft Game Launcher\\upc.exe",
    ],
    note: "Installs Ubisoft Connect (no Steam). Sign in, then install Trackmania Starter Access from your Connect library.",
  },
  "unknown-horizons": {
    enabled: true,
    kind: "direct-installer",
    url: "https://github.com/unknown-horizons/unknown-horizons/releases/download/2019.1/Unknown-Horizons-2019.1.214-Setup-VC15-x86.exe",
    fileName: "Unknown-Horizons-2019.1.214-Setup-VC15-x86.exe",
    versionLabel: "2019.1",
    exeHint: "run_uh",
    registryTitles: ["Unknown Horizons", "Unknown-Horizons"],
    knownExePaths: [
      "C:\\Unknown-Horizons\\unknown-horizons\\run_uh.bat",
      "C:\\Unknown-Horizons\\unknown-horizons\\run_uh.py",
      "%COMPAT_PREFIXES%/unknown-horizons/drive_c/Unknown-Horizons/unknown-horizons/run_uh.bat",
      "run_uh.bat",
      "run_uh.py",
    ],
    note: "Official 2019.1 Windows setup. PlayBound runs it silently; Play starts run_uh via bundled Python.",
  },
  "the-spike-cross": {
    enabled: true,
    kind: "external",
    url: "steam://install/3983810",
    steamAppId: "3983810",
    versionLabel: "Steam",
    note: "Free on Steam only — no DRM-free or non-Steam PC build exists. steam://install starts the one-click Steam install.",
  },
  "populous-the-beginning": {
    enabled: true,
    kind: "external",
    url: "https://www.gog.com/en/game/populous_the_beginning",
    knownExePaths: ["popTB.exe", "d3dpoptb.exe", "Populous.exe"],
    note: "Uses GOG's DRM-free offline installer.",
  },
  "earth-2140-trilogy": {
    enabled: true,
    kind: "external",
    url: "https://www.gog.com/en/game/earth_2140_trilogy",
    note: "Uses GOG's DRM-free offline installer. Prefer the OpenE2140 edition after purchase.",
  },
  "super-sidekicks": {
    enabled: true,
    kind: "external",
    url: "goggalaxy://openGameView/1410950050",
    knownExePaths: [
      "%PROGRAMFILES(X86)%\\GOG Galaxy\\Games\\SUPER SIDEKICKS\\ssideki.zip",
      "%PROGRAMFILES%\\GOG Galaxy\\Games\\SUPER SIDEKICKS\\ssideki.zip",
      "C:\\GOG Games\\SUPER SIDEKICKS\\ssideki.zip",
      "ssideki.zip",
      "%PROGRAMFILES(X86)%\\GOG Galaxy\\Games\\SUPER SIDEKICKS\\SUPER SIDEKICKS.exe",
      "%PROGRAMFILES%\\GOG Galaxy\\Games\\SUPER SIDEKICKS\\SUPER SIDEKICKS.exe",
      "C:\\GOG Games\\SUPER SIDEKICKS\\SUPER SIDEKICKS.exe",
      "SUPER SIDEKICKS.exe",
    ],
    note: "Opens GOG Galaxy for your owned copy. PlayBound detects the install, then uses RetroArch/FBNeo for Connect netplay.",
  },
  "baseball-stars-2": {
    enabled: true,
    kind: "external",
    url: "goggalaxy://openGameView/2020914910",
    knownExePaths: [
      "%PROGRAMFILES(X86)%\\GOG Galaxy\\Games\\BASEBALL STARS 2\\bstars2.zip",
      "%PROGRAMFILES%\\GOG Galaxy\\Games\\BASEBALL STARS 2\\bstars2.zip",
      "C:\\GOG Games\\BASEBALL STARS 2\\bstars2.zip",
      "bstars2.zip",
      "%PROGRAMFILES(X86)%\\GOG Galaxy\\Games\\BASEBALL STARS 2\\BASEBALL STARS 2.exe",
      "%PROGRAMFILES%\\GOG Galaxy\\Games\\BASEBALL STARS 2\\BASEBALL STARS 2.exe",
      "C:\\GOG Games\\BASEBALL STARS 2\\BASEBALL STARS 2.exe",
      "BASEBALL STARS 2.exe",
    ],
    note: "Opens GOG Galaxy for your owned copy. PlayBound detects the install, then uses RetroArch/FBNeo for Connect netplay.",
  },
  "soccer-brawl": {
    enabled: true,
    kind: "external",
    url: "goggalaxy://openGameView/1097533180",
    knownExePaths: [
      "%PROGRAMFILES(X86)%\\GOG Galaxy\\Games\\SOCCER BRAWL\\socbrawl.zip",
      "%PROGRAMFILES%\\GOG Galaxy\\Games\\SOCCER BRAWL\\socbrawl.zip",
      "C:\\GOG Games\\SOCCER BRAWL\\socbrawl.zip",
      "socbrawl.zip",
      "%PROGRAMFILES(X86)%\\GOG Galaxy\\Games\\SOCCER BRAWL\\SOCCER BRAWL.exe",
      "%PROGRAMFILES%\\GOG Galaxy\\Games\\SOCCER BRAWL\\SOCCER BRAWL.exe",
      "C:\\GOG Games\\SOCCER BRAWL\\SOCCER BRAWL.exe",
      "SOCCER BRAWL.exe",
    ],
    note: "Opens GOG Galaxy for your owned copy. PlayBound detects the install, then uses RetroArch/FBNeo for Connect netplay.",
  },
  "x-men-arcade-remake": {
    enabled: true,
    kind: "direct-zip",
    url: "https://mirror.playbound.club/launcher-packages/games/x-men-arcade-remake/1789150109652-xmarcadev2.zip",
    fileName: "xmarcadev2.zip",
    versionLabel: "2.0.0",
    /* Zip ships XMArcade/GAMEnew.exe — no OpenBOR.exe. Pin so size-fallback cannot misfire later. */
    exeHint: "GAMEnew|GAMEnew.exe",
    knownExePaths: ["XMArcade/GAMEnew.exe", "GAMEnew.exe"],
    note: "PlayBound-hosted X-Men Arcade Remake (XMKO) package. Local 4P couch co-op; online via Connect.",
  },
  "tmnt-rescue-palooza": {
    enabled: true,
    kind: "direct-zip",
    url: "https://mirror.playbound.club/launcher-packages/games/tmnt-rescue-palooza/1789256353987-tmnt-rescue-palooza-1.15.zip",
    fileName: "tmnt-rescue-palooza-1.15.zip",
    versionLabel: "1.1.5-clean",
    /* TMNT-only zip (no Balacera/other demos). Pin the full-game exe. */
    exeHint: "TMNT_Rescue_Palooza|TMNT_Rescue_Palooza.exe",
    knownExePaths: [
      "TMNT Rescue-Palooza 1.15/TMNT_Rescue_Palooza.exe",
      "TMNT_Rescue_Palooza.exe",
    ],
    note: "PlayBound-hosted full TMNT Rescue-Palooza 1.15 only. Local 4P couch co-op; online via Connect.",
  },
  "relic-hunters-zero-remix": {
    enabled: true,
    kind: "external",
    url: "https://www.gog.com/en/game/relic_hunters_zero_remix",
    knownExePaths: [
      "%PROGRAMFILES(X86)%\\GOG Galaxy\\Games\\Relic Hunters Zero Remix\\Relic Hunters Zero Remix.exe",
      "%PROGRAMFILES%\\GOG Galaxy\\Games\\Relic Hunters Zero Remix\\Relic Hunters Zero Remix.exe",
      "C:\\GOG Games\\Relic Hunters Zero Remix\\Relic Hunters Zero Remix.exe",
      "Relic Hunters Zero Remix.exe",
    ],
    note: "Claim the game free from GOG, then install it with Galaxy or GOG's DRM-free offline installer. PlayBound detects the installed copy. Local 2P couch co-op only.",
  },
  srb2kart: {
    enabled: true,
    kind: "direct-installer",
    url: "https://github.com/STJr/Kart-Public/releases/download/v1.6/srb2kart-v16-Installer.exe",
    urlMac: "https://github.com/STJr/Kart-Public/releases/download/v1.6/SRB2Kart-1.6-macOS.dmg",
    fileName: "srb2kart-v16-Installer.exe",
    exeHint: "srb2kart",
    versionLabel: "1.6",
    registryTitles: ["SRB2Kart"],
    knownExePaths: [
      "%PROGRAMFILES%\\SRB2Kart\\srb2kart.exe",
      "%PROGRAMFILES(X86)%\\SRB2Kart\\srb2kart.exe",
      "srb2kart.exe",
    ],
    note: "Official SRB2Kart v1.6 Windows installer; macOS dmg via urlMac.",
  },
  "lovers-in-a-dangerous-spacetime": {
    enabled: true,
    kind: "external",
    url: "goggalaxy://openGameView/1441290254",
    knownExePaths: [
      "%PROGRAMFILES(X86)%\\GOG Galaxy\\Games\\Lovers in a Dangerous Spacetime\\LoversInADangerousSpacetime.exe",
      "%PROGRAMFILES%\\GOG Galaxy\\Games\\Lovers in a Dangerous Spacetime\\LoversInADangerousSpacetime.exe",
      "C:\\GOG Games\\Lovers in a Dangerous Spacetime\\LoversInADangerousSpacetime.exe",
      "LoversInADangerousSpacetime.exe",
      "Lovers in a Dangerous Spacetime.exe",
    ],
    note: "Opens GOG Galaxy for your owned copy. Local 1–4P couch co-op only.",
  },
  "flatout-2": {
    enabled: true,
    kind: "external",
    url: "goggalaxy://openGameView/1207660523",
    knownExePaths: [
      "%PROGRAMFILES(X86)%\\GOG Galaxy\\Games\\FlatOut 2\\FlatOut2.exe",
      "%PROGRAMFILES%\\GOG Galaxy\\Games\\FlatOut 2\\FlatOut2.exe",
      "C:\\GOG Games\\FlatOut 2\\FlatOut2.exe",
      "FlatOut2.exe",
      "flatout2.exe",
    ],
    note: "Opens GOG Galaxy for your owned copy. Official online offline; LAN via PlayBound Connect.",
  },
  "stalker-lost-alpha": {
    enabled: true,
    kind: "external",
    needsAdmin: false,
    launchArgs: ["-noprefetch", "-nospawncheck"],
    url: "https://www.moddb.com/mods/lost-alpha/downloads/lost-alpha-developers-cut-v14007",
    exeHint: "XR_3DA",
    knownExePaths: [
      "bins\\XR_3DA.exe",
      "XR_3DA.exe",
      "Lost Alpha Configurator.exe",
      "Lost Alpha.exe",
    ],
    registryTitles: [
      "S.T.A.L.K.E.R. - Lost Alpha DC",
      "Lost Alpha DC",
      "Lost Alpha",
    ],
    note:
      "Legacy alias only — Lost Alpha is the SoC edition lost-alpha, not a CatalogGame. Install standalone Lost Alpha Developer's Cut from ModDB (~9.5 GB). PlayBound launches bins\\XR_3DA.exe.",
  },
  "stalker-anomaly": {
    enabled: true,
    kind: "external",
    url: "https://www.moddb.com/mods/stalker-anomaly",
    exeHint: "AnomalyLauncher|AnomalyDX11|AnomalyDX10|AnomalyDX9|AnomalyDX8|AnomalyDX11AVX|AnomalyDX10AVX|AnomalyDX9AVX|AnomalyDX8AVX|AnomalyDX11EXE|AnomalyDX9EXE",
    knownExePaths: [
      "AnomalyLauncher.exe",
      "bin\\AnomalyDX11.exe",
      "bin\\AnomalyDX11AVX.exe",
      "bin\\AnomalyDX10.exe",
      "bin\\AnomalyDX10AVX.exe",
      "bin\\AnomalyDX9.exe",
      "bin\\AnomalyDX8.exe",
      "bin\\AnomalyDX11EXE.exe",
      "bin\\AnomalyDX9EXE.exe",
    ],
    note: "Standalone ModDB install — no Call of Pripyat GOG copy required. For G.A.M.M.A. hardcore, install Anomaly first then use edition gamma → https://github.com/Grokitach/Stalker_GAMMA/wiki/Installing-GAMMA",
  },
  "s-t-a-l-k-e-r-clear-sky": {
    enabled: true,
    kind: "external",
    url: "https://www.gog.com/en/game/stalker_clear_sky",
    knownExePaths: ["bin\\xrEngine.exe", "xrEngine.exe"],
    note: "Uses GOG's DRM-free offline installer.",
  },
  "pokemon-blaze-online": {
    enabled: true,
    kind: "direct-zip",
    url: "https://pbo-downloads.s3.eu-central-003.backblazeb2.com/pbo-windows.zip",
    urlLinux: "https://d5umvyciulivv.cloudfront.net/pbo-linux.tar.gz",
    urlMac: "https://pbo-downloads.s3.eu-central-003.backblazeb2.com/pbo-mac.dmg",
    fileName: "pbo-windows.zip",
    versionLabel: "Desktop 64-bit",
    exeHint: "pbo|pokemonblazeonline|PBO",
    knownExePaths: [
      "%GAMES%\\pokemon-blaze-online\\pbo.exe",
      "%GAMES%\\pokemon-blaze-online\\PBO.exe",
      "pbo.exe",
      "PBO.exe",
      "pbo",
    ],
    registryTitles: ["Pokémon Blaze Online", "Pokemon Blaze Online"],
    note: "Extracts official 64-bit PBO desktop build. Linux users receive native x86_64 tarball; Mac users receive DMG.",
  },
  pokemmo: {
    enabled: true,
    kind: "direct-zip",
    url: "https://dl.pokemmo.com/PokeMMO-Client.zip",
    urlLinux: "https://dl.pokemmo.com/PokeMMO-Client.zip",
    fileName: "PokeMMO-Client.zip",
    versionLabel: "Portable Client",
    exeHint: "PokeMMO|PokeMMO.exe|PokeMMO.sh",
    knownExePaths: [
      "%GAMES%\\pokemmo\\PokeMMO.exe",
      "%GAMES%\\pokemmo\\PokeMMO.sh",
      "PokeMMO.exe",
      "PokeMMO.sh",
    ],
    registryTitles: ["PokeMMO"],
    note: "Unpacks official portable client. Runs PokeMMO.exe on Windows, PokeMMO.sh on Linux. Supply your legal ROMs (Black/White required) on first launch.",
  },
  "castlevania-revamped": {
    enabled: true,
    kind: "direct-zip",
    url: "https://archive.org/download/castlevania-revamped/Castlevania%20ReVamped%20%28Windows%29.zip",
    urlLinux: "https://archive.org/download/castlevania-revamped/Castlevania%20ReVamped%20%28Ubuntu%29.zip",
    fileName: "Castlevania ReVamped (Windows).zip",
    versionLabel: "v1.1.1 Standalone",
    exeHint: "Castlevania ReVamped|CastlevaniaReVamped|Castlevania_ReVamped|Castlevania",
    knownExePaths: [
      "%GAMES%\\castlevania-revamped\\Castlevania ReVamped.exe",
      "%GAMES%\\castlevania-revamped\\CastlevaniaReVamped.exe",
      "Castlevania ReVamped.exe",
      "CastlevaniaReVamped.exe",
    ],
    registryTitles: ["Castlevania ReVamped"],
    windowSize: {
      width: 1280,
      height: 720,
      processName: "Castlevania ReVamped",
    },
    note: "Extracts standalone Metroidvania engine. Native XInput and DirectInput gamepad support out of the box.",
  },
  "hawken-hawkening": {
    enabled: true,
    kind: "direct-installer",
    url: "https://hawakening.com/downloads/Hawkening-Setup.msi",
    fileName: "Hawkening-Setup.msi",
    versionLabel: "Hawkening Client",
    exeHint: "Hawkening|Hawken|Hawken-Win32-Shipping",
    knownExePaths: [
      "%GAMES%\\hawken-hawkening\\Hawken.exe",
      "%LOCALAPPDATA%\\Hawkening\\Hawken.exe",
      "Hawken.exe",
      "Hawken-Win32-Shipping.exe",
    ],
    registryTitles: ["Hawkening", "HAWKEN"],
    note: "Installs the official Hawkening community client. Enlist your pilot callsign at hawakening.com before initial launch.",
  },
  "citadel-remonstered": {
    enabled: true,
    kind: "external",
    url: "goggalaxy://openGameView/1786501441",
    exeHint: "citadel",
    knownExePaths: [
      "%PROGRAMFILES(X86)%\\GOG Galaxy\\Games\\Citadel Remonstered\\citadel.exe",
      "%PROGRAMFILES%\\GOG Galaxy\\Games\\Citadel Remonstered\\citadel.exe",
      "C:\\GOG Games\\Citadel Remonstered\\citadel.exe",
      "%GAMES%\\Citadel Remonstered\\citadel.exe",
      "citadel.exe",
    ],
    note: "Free on GOG under the Preservation Program. Opens GOG Galaxy to claim and install with one click.",
  },
  "deus-ex-goty-edition": {
    enabled: true,
    kind: "external",
    url: "goggalaxy://openGameView/1207658995",
    exeHint: "DeusEx",
    knownExePaths: [
      "%PROGRAMFILES(X86)%\\GOG Galaxy\\Games\\Deus Ex GOTY\\System\\DeusEx.exe",
      "%PROGRAMFILES%\\GOG Galaxy\\Games\\Deus Ex GOTY\\System\\DeusEx.exe",
      "C:\\GOG Games\\Deus Ex GOTY\\System\\DeusEx.exe",
      "%GAMES%\\Deus Ex GOTY\\System\\DeusEx.exe",
      "%PROGRAMFILES(X86)%\\Steam\\steamapps\\common\\Deus Ex\\System\\DeusEx.exe",
      "%PROGRAMFILES%\\Steam\\steamapps\\common\\Deus Ex\\System\\DeusEx.exe",
      "%STEAM%\\steamapps\\common\\Deus Ex\\System\\DeusEx.exe",
      "DeusEx.exe",
    ],
    note: "Opens GOG Galaxy for your copy of Deus Ex: Game of the Year Edition. PlayBound detects your GOG or Steam install so editions can locate the base game.",
  },
};
