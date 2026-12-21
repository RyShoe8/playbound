/**
 * Phase 2+ editions: Daggerfall Unity remaster, EQ private eras, SWG community.
 * Seed script defaults unpublished seeds to coming_soon + unlisted; set
 * status/visibility on an entry to publish (e.g. Quarm / P99).
 */
import type {
  EditionInstallConfig,
  EditionType,
  EditionStatus,
  EditionVisibility,
  InstallMethod,
  VerificationLevel,
} from "@/lib/editionTypes";
import type { HardwareRequirementsBlock } from "@/lib/hardware/types";
import type { InstallStep } from "@/lib/data/types";
import { outcastCampaigns } from "./jediOutcastMods";
import { DEUS_EX_HX_URL } from "@/lib/data/deusExMods";
import {
  ARENA_GAMEFILES_FILE,
  ARENA_GAMEFILES_URL,
  OPENTESARENA_EXE_HINT,
  OPENTESARENA_KNOWN_EXE_PATHS,
  TES_ARENA_EXE_HINT,
  TES_ARENA_KNOWN_EXE_PATHS,
} from "@/lib/data/tesArenaAssets";

export type EditionSeed = {
  gameSlug: string;
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  type?: EditionType;
  status?: EditionStatus;
  visibility?: EditionVisibility;
  sortOrder?: number;
  isDefault?: boolean;
  isStandalone?: boolean;
  branding?: {
    logo?: string | null;
    heroImage?: string | null;
    screenshots?: string[];
    videos?: string[];
  };
  links?: {
    website?: string | null;
    discord?: string | null;
    wiki?: string | null;
    github?: string | null;
    forum?: string | null;
  };
  installMethod: InstallMethod;
  installConfig?: EditionInstallConfig;
  requirements?: { min?: string; recommended?: string; notes?: string };
  hardwareRequirements?: HardwareRequirementsBlock | null;
  /** Native operating systems for this edition. Inherits the parent when omitted. */
  platforms?: string[];
  features?: string[];
  tags?: string[];
  hasControllerSupport?: boolean;
  hasFlightstickSupport?: boolean;
  aliases?: string[];
  serverName?: string | null;
  languages?: string[];
  developerSlug?: string | null;
  developerName?: string | null;
  credits?: { name: string; role: string; url?: string }[];
  license?: string | null;
  releaseYear?: number | null;
  longDescription?: string | null;
  whyWePickedIt?: string | null;
  bestFor?: string[];
  notFor?: string[];
  version?: string | null;
  firstPlaySteps?: InstallStep[];
  multiplayerGamingSteps?: InstallStep[];
  faq?: { q: string; a: string }[];
  verificationLevel?: VerificationLevel;
  verificationNote?: string | null;
};

const xrRazomPage = "https://www.moddb.com/mods/stalker-anomaly/addons/xrrazom-stalker-anomaly-co-op-slim";

export const editions: EditionSeed[] = [
  ...outcastCampaigns.map((p, i): EditionSeed => ({
    gameSlug: "star-wars-jedi-knight-ii", slug: p.slug.slice(4), name: p.title,
    type: "community", status: "active", visibility: "public", sortOrder: 40+i,
    isStandalone: false, shortDescription: p.description.split(". ")[0]+".",
    description: p.description, developerName: p.author, credits: [{name:p.author,role:"Campaign creator",url:p.url}],
    links: { website:p.url }, platforms:["Windows"], features:["Singleplayer","Story Campaign"],
    tags:["Singleplayer","Campaign"], releaseYear:p.year, version:p.sha256.slice(0,12),
    whyWePickedIt: [
      "The Mainframe hands you a lightsaber problem. Its sequel gives that fight a proper story, with a prologue and an ending to bookend three chapters.",
      "The carbon freezing chamber gets all the attention. We like that you have to work your way through the guts of Cloud City to get there.",
      "Kyle without the Force? Try six maps without a lightsaber, either. You start looking at the ammo counter an awful lot more often.",
    ][i],
    installMethod:"playbound_installer", installConfig:{playbound_installer:{
      kind:"locate-then-zip", requiresBaseDir:true, overlayUrl:p.url, overlayFileName:p.slug+".zip",
      baseExeHint:"jk2sp", exeHint:"^jk2sp[.]exe$", knownExePaths:["jk2sp.exe"],
      versionLabel:p.sha256.slice(0,12), note:"Install Jedi Outcast first. PlayBound verifies the JKHub archive and sets up a private campaign folder.",
    }},
  })),
  {
    gameSlug: "quake-ii-enhanced",
    slug: "original",
    name: "Quake II (Original)",
    shortDescription: "The 1997 GOG build, with classic deathmatch and PlayBound hosted servers.",
    description: "This is the original Quake II client included as a separate download with GOG's Quake II purchase. Its classic multiplayer protocol is what PlayBound's dedicated server runs; the 2023 Enhanced client cannot join that server. Install the Original download from your GOG library, choose this edition in a party, and PlayBound can host a private deathmatch server for the group.",
    type: "official",
    status: "active",
    visibility: "public",
    sortOrder: 5,
    links: { website: "https://www.gog.com/en/game/quake_ii_quad_damage" },
    installMethod: "playbound_installer",
    installConfig: { playbound_installer: {
      kind: "external", url: "https://www.gog.com/en/game/quake_ii_quad_damage",
      exeHint: "quake2", knownExePaths: ["quake2.exe", "D:\\GOG\\Quake II\\quake2.exe", "C:\\GOG Games\\Quake II\\quake2.exe", "%PROGRAMFILES(X86)%\\GOG Galaxy\\Games\\Quake II\\quake2.exe"],
      connectArgs: ["+connect", "{host}:{port}"],
      note: "Choose Quake II (Original) in your GOG library. The 2023 Enhanced client uses a different network protocol.",
      steps: [
        { platform: "windows", text: "Install the Quake II (Original) download from your GOG library, alongside or instead of Enhanced." },
        { platform: "windows", text: "PlayBound finds quake2.exe. If you used a custom folder, use Locate once." },
        { platform: "windows", text: "Choose this Original edition in a party, then select PlayBound hosted server." },
      ],
    } },
    platforms: ["Windows"],
    features: ["Singleplayer", "Multiplayer", "Co-op", "LAN", "Dedicated Servers", "Custom Maps", "Mod Support"],
    tags: ["Classic", "Arena Shooter", "Private Party"],
    hasControllerSupport: false,
    aliases: ["Quake II Classic", "Quake 2 Original"],
    verificationLevel: "community_verified",
    verificationNote: "Original GOG pak files match the Yamagi reference hashes. The VPS server bound UDP and answered RCON in a localhost smoke test; end-to-end client joining remains to be tested.",
    multiplayerGamingSteps: [
      { platform: "windows", text: "Everyone in the party must use Quake II (Original). Enhanced and Original cannot join the same server." },
      { platform: "windows", text: "Start the dedicated room, then launch this edition; PlayBound passes the server address to quake2.exe." },
    ],
  },
  {
    gameSlug: "risk-of-rain-2",
    slug: "alloyed-collective",
    name: "Risk of Rain 2: Alloyed Collective",
    shortDescription: "Two new survivors and a fresh route through Petrichor V's mechanical uprising.",
    description:
      "Alloyed Collective makes another Risk of Rain 2 run feel unfamiliar again. New stages interrupt the routes you know, new items tempt you into different builds, and the Drifter and Operator give you two more ways to survive a bad landing. The new enemies and drones keep the pressure on while you learn what this part of Petrichor V is hiding.\n\nThis is paid DLC for Risk of Rain 2, not a second game or a separate executable. Buy and install the base game through Steam first, then add Alloyed Collective to that Steam account. PlayBound launches the installed Risk of Rain 2 client; Steam supplies the DLC content. One player owning the DLC can bring its stages, monsters, and items into a multiplayer lobby, while players without it cannot select its survivors or permanently unlock its content.",
    type: "official",
    status: "active",
    visibility: "public",
    sortOrder: 10,
    links: { website: "https://store.steampowered.com/app/2781620/Risk_of_Rain_2_Alloyed_Collective/" },
    installMethod: "steam",
    installConfig: { steam: { appId: "2781620" } },
    requirements: { notes: "Requires a Steam copy of the base game Risk of Rain 2 (app 632360). The DLC has no separate game executable." },
    platforms: ["Windows"],
    features: ["Singleplayer", "Multiplayer", "Co-op", "Controller Support"],
    aliases: ["Alloyed Collective", "Risk of Rain 2 DLC 3"],
    verificationLevel: "official",
    verificationNote: "Steam lists this as downloadable content requiring Risk of Rain 2; PlayBound launches the base game's executable.",
  },
  {
    gameSlug: "daggerfall",
    slug: "daggerfall-unity",
    name: "Daggerfall Unity",
    shortDescription: "Open-source Unity remaster of TES II with modern controls and mods.",
    description:
      "Daggerfall Unity rebuilds The Elder Scrolls II: Daggerfall in Unity with modern controls, graphics options and an extensive mod scene. PlayBound installs the current release for your operating system and sets up Daggerfall's free game data from Bethesda's freeware release.",
    type: "remaster",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://www.dfworkshop.net",
      github: "https://github.com/Interkarma/daggerfall-unity",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "Interkarma/daggerfall-unity",
        assetPattern: "^dfu_windows_64bit-.*\\.zip$",
        assetPatternMac: "^dfu_mac_universal-.*\\.zip$",
        assetPatternLinux: "^dfu_linux_64bit-.*\\.zip$",
        exeHint: "DaggerfallUnity",
        knownExePaths: ["DaggerfallUnity.exe", "DaggerfallUnity.x86_64", "DaggerfallUnity.app"],
        note: "Installs the current Daggerfall Unity release for your operating system, then sets up Daggerfall's free game data from Bethesda's freeware release.",
      },
    },
    requirements: {
      notes: "Daggerfall's game data is set up for you from Bethesda's freeware release. If you own Daggerfall on Steam or GOG, Daggerfall Unity can use that copy instead.",
    },
    features: ["Singleplayer", "Mod Support", "Controller Support"],
    tags: ["Remaster", "Open Source", "RPG"],
    aliases: ["DFU", "DaggerfallUnity"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "daggerfall",
    slug: "classic-dos",
    name: "Classic DOS (1996)",
    shortDescription: "Original 1996 DOS release of The Elder Scrolls II: Daggerfall.",
    description:
      "The unaltered 1996 MS-DOS release of Daggerfall as published by Bethesda Softworks. Play through DOSBox or DOSBox Staging for historical authenticity.",
    type: "official",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://elderscrolls.bethesda.net/en/daggerfall",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-zip",
        url: "https://cdnstatic.bethsoft.com/elderscrolls.com/assets/files/tes/extras/DFInstall.zip",
        fileName: "DFInstall.zip",
        versionLabel: "1.0 (Bethesda freeware release)",
        exeHint: "FALL.EXE",
        knownExePaths: ["DFCD/DAGGER/FALL.EXE", "DAGGER/FALL.EXE", "FALL.EXE"],
        launchArgs: ["Z.CFG"],
        needsDosBox: true,
        note: "Installs Bethesda's freeware DOS release, configures its full game data, and runs it through PlayBound-managed DOSBox Staging.",
      },
    },
    requirements: {
      notes: "Requires DOSBox or compatible DOS emulator.",
    },
    features: ["Singleplayer"],
    tags: ["Classic", "DOS", "Retro", "RPG"],
    aliases: ["Daggerfall DOS", "Vanilla Daggerfall"],
    verificationLevel: "official",
  },
  {
    gameSlug: "morrowind",
    slug: "openmw",
    name: "OpenMW (Modern Remaster)",
    shortDescription:
      "Modern 64-bit open-source engine recreation of Morrowind with widescreen, controller support, and uncapped performance.",
    description:
      "OpenMW is a free, modern 64-bit open-source engine reimplementation of The Elder Scrolls III: Morrowind. Built from scratch in C++ using OpenSceneGraph, OpenMW provides native widescreen rendering, modern physics, extended draw distance, full gamepad support, native macOS/Linux/Steam Deck compatibility, and an advanced Lua scripting engine without original engine memory crashes.\n\nRequires original Morrowind Game of the Year data files (Morrowind.esm, Tribunal, Bloodmoon).",
    type: "remaster",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://openmw.org",
      github: "https://github.com/OpenMW/openmw",
      discord: "https://discord.gg/openmw",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        // 0.51+ ships OpenMW-*-Windows-x64.exe (NSIS), not the old win64.zip.
        kind: "github-installer",
        repo: "OpenMW/openmw",
        assetPattern: "OpenMW-.*-Windows-x64\\.exe$",
        assetPatternMac: "OpenMW-.*-macOS-.*\\.dmg$",
        exeHint: "openmw.exe",
        knownExePaths: ["openmw.exe", "openmw-launcher.exe"],
        note: "Standalone OpenMW 64-bit engine installer. Point to your legal Morrowind GOTY data folder.",
      },
    },
    requirements: {
      notes: "Requires legal Morrowind Game of the Year game files (GOG / Steam / CD).",
    },
    features: ["Singleplayer", "Mod Support", "Controller Support", "High Framerate", "Widescreen Support", "Steam Deck Verified"],
    tags: ["Remaster", "Open Source", "RPG", "OpenMW", "Bethesda"],
    aliases: ["OpenMW", "Morrowind OpenMW", "Morrowind Remastered"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "morrowind",
    slug: "tes3mp",
    name: "TES3MP (Morrowind Multiplayer)",
    shortDescription:
      "Full multiplayer co-op and persistent server synchronization for Morrowind built on OpenMW.",
    description:
      "TES3MP brings true multiplayer to The Elder Scrolls III: Morrowind. Built on top of the open-source OpenMW engine, TES3MP synchronizes player movement, combat, NPC dialogue, quest progression, spells, world containers, and faction standing across dedicated servers.\n\nHost a private co-op party with friends or join public persistent RPG servers featuring custom Lua gameplay scripts, housing, PvP arenas, and faction wars.",
    type: "community",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://tes3mp.com",
      github: "https://github.com/TES3MP/TES3MP",
      discord: "https://discord.gg/tes3mp",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-release",
        repo: "TES3MP/TES3MP",
        // TES3MP names its Windows client `tes3mp.Win64.release.0.8.1.zip` —
        // dots, no "windows" — so the old `tes3mp-.*-windows` matched nothing
        // in any release and every install failed. The trailing version must
        // stay digits-only: the newest release is a VR respin whose only asset
        // is `...0.8.1.VR.client.zip`, and that is not the desktop client the
        // rest of this recipe describes.
        assetPattern: "^tes3mp\\.Win64\\.release\\.[0-9.]+\\.zip$",
        exeHint: "tes3mp.exe",
        knownExePaths: ["tes3mp.exe", "tes3mp-browser.exe", "tes3mp-server.exe"],
        note: "TES3MP multiplayer client. Connect to public PlayBound servers or host a party.",
      },
    },
    requirements: {
      notes: "Requires legal Morrowind Game of the Year game files.",
    },
    features: ["Multiplayer", "Dedicated Servers", "Co-op", "PvP", "Mod Support", "Controller Support", "Lua Scripting"],
    tags: ["Multiplayer", "Co-op", "OpenMW", "TES3MP", "RPG", "Dedicated Servers"],
    aliases: ["TES3MP", "Morrowind Multiplayer", "Morrowind Co-op"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "morrowind",
    slug: "classic-goty",
    name: "Classic GOTY (Original Engine)",
    shortDescription:
      "Original 2002 Bethesda Gamebryo executable for Morrowind Code Patch (MCP) and MGE XE purists.",
    description:
      "The original 2002 32-bit Morrowind executable as published by Bethesda. Recommended for players who want to use original DirectX 8/9 code hooks like Morrowind Code Patch (MCP), Morrowind Script Extender (MWSE), and MGE XE graphics enhancer.",
    type: "official",
    isDefault: false,
    sortOrder: 30,
    links: {
      website: "https://elderscrolls.bethesda.net/en/morrowind",
    },
    installMethod: "official_download",
    installConfig: {
      official_download: {
        url: "https://www.gog.com/en/game/the_elder_scrolls_iii_morrowind_goty_edition",
      },
    },
    requirements: {
      notes: "Installed directly via GOG / Steam or retail installer.",
    },
    features: ["Singleplayer", "Classic Engine", "MWSE Support"],
    tags: ["Classic", "Vanilla", "RPG", "Bethesda"],
    aliases: ["Vanilla Morrowind", "Morrowind GOTY Classic"],
    verificationLevel: "official",
  },
  {
    gameSlug: "asherons-call",
    slug: "coldeve",
    name: "Coldeve (Default PvE)",
    shortDescription: "End-of-Retail ACEmulator PvE server with active community and 3-account limit.",
    description:
      "Coldeve is the largest and most populated community server powered by ACEmulator. Features complete End-of-Retail content, quest dungeons, live world events, and a balanced 3-account simultaneous connection policy.",
    type: "community",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://coldeve.ac/",
      discord: "https://discord.gg/acemulator",
      github: "https://github.com/ACEmulator/ACE",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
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
        note: "Installs complete Asheron's Call client and ThwargLauncher configured for Coldeve.",
      },
    },
    features: ["Multiplayer", "Dedicated Servers", "Mod Support", "Open World"],
    tags: ["ACE", "PvE", "End of Retail", "Community"],
    aliases: ["Coldeve AC", "Coldeve Server"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "asherons-call",
    slug: "levistras",
    name: "Levistras (No-Bot Manual Play)",
    shortDescription: "Strictly manual play PvE server with zero tolerance for automated macros.",
    description:
      "Levistras is dedicated to players who want pure, nostalgic Asheron's Call gameplay without automated macroing or unattended botting. All characters must be actively played by hand.",
    type: "community",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://levistras.ac/",
      discord: "https://discord.gg/acemulator",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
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
        note: "Configured for Levistras manual-play server.",
      },
    },
    features: ["Multiplayer", "Dedicated Servers", "Open World", "Roleplay"],
    tags: ["Manual Play", "No Bots", "PvE", "Nostalgia"],
    aliases: ["Levistras AC"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "asherons-call",
    slug: "seedsow",
    name: "Seedsow (Classic 1999-2005 Era)",
    shortDescription: "Pre-Throne of Destiny classic mechanics and original Dereth geography.",
    description:
      "Recreates the beloved classic era of Asheron's Call before the Throne of Destiny expansion. Features original skill point costs, classic spell formulas, and vintage weapon balance.",
    type: "community",
    isDefault: false,
    sortOrder: 30,
    links: {
      website: "https://seedsow.ca/",
      discord: "https://discord.gg/acemulator",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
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
        note: "Configured for Seedsow classic era server.",
      },
    },
    features: ["Multiplayer", "Dedicated Servers", "Open World"],
    tags: ["Classic", "Pre-ToD", "Vintage", "Retro"],
    aliases: ["Seedsow AC", "Classic AC"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "asherons-call",
    slug: "dekarutide",
    name: "Dekarutide (Hardcore ARPG)",
    shortDescription: "Custom total overhaul with randomized loot rolls, action combat, and seasonal leagues.",
    description:
      "A complete reimagining of Asheron's Call as an Action-RPG. Features Diablo-style randomized item prefixes/suffixes, custom dungeon maps, and seasonal ladder resets.",
    type: "community",
    isDefault: false,
    sortOrder: 40,
    links: {
      website: "https://dekarutide.com/",
      discord: "https://discord.gg/acemulator",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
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
        note: "Configured for Dekarutide hardcore ARPG server.",
      },
    },
    features: ["Multiplayer", "Dedicated Servers", "Mod Support", "Open World"],
    tags: ["Hardcore", "ARPG", "Custom", "Random Loot"],
    aliases: ["Dekarutide AC"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "tomb-raider-123",
    slug: "web-wasm",
    name: "OpenLara WebAssembly Browser Edition",
    shortDescription: "Run the classic Tomb Raider data in OpenLara's instant WebAssembly engine.",
    description:
      "The instant WebAssembly release of OpenLara. Runs directly in any modern web browser at 60 FPS with full audio, dynamic water shaders, and shareware level data.",
    type: "community",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://xproger.info/projects/OpenLara/",
      github: "https://github.com/XProger/OpenLara",
    },
    installMethod: "browser",
    installConfig: {
      browser: {
        playUrl: "https://xproger.info/projects/OpenLara/",
      },
    },
    features: ["Singleplayer", "Controller Support", "Open Source", "Cross-Platform"],
    tags: ["WebAssembly", "WebGL", "Browser", "Instant Play"],
    aliases: ["OpenLara Web", "Browser Tomb Raider"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "tomb-raider-123",
    slug: "desktop-native",
    name: "OpenLara Desktop (OpenGL / VR / Split-Screen)",
    shortDescription: "A native OpenLara edition with modern rendering, VR, and local split-screen options.",
    description:
      "High-performance native desktop executable with OpenXR virtual reality headset support, uncapped framerates, 4K texture support, and local 2-player split-screen.",
    type: "community",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://xproger.info/projects/OpenLara/",
      github: "https://github.com/XProger/OpenLara",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "XProger/OpenLara",
        assetPattern: ".*\\.zip$",
        exeHint: "OpenLara.exe",
        note: "Installs native desktop OpenLara.",
      },
    },
    features: ["Singleplayer", "Controller Support", "Open Source", "Local Co-Op", "Mod Support"],
    tags: ["Native", "64-Bit", "VR", "Split-Screen"],
    aliases: ["OpenLara Desktop", "OpenLara PC"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "heroes-of-might-and-magic-3-complete",
    slug: "hd-mod",
    name: "Heroes III HD+",
    shortDescription: "The complete original game at modern resolutions, with HD+'s living online lobby and PlayBound party support.",
    description:
      "The PlayBound way to play Heroes III Complete with friends. HD Mod leaves the original campaigns and balance intact while adding modern resolutions, interface improvements, bug fixes, and the HD+ online lobby. PlayBound parties can use that public community lobby or switch to PlayBound Connect for a private shared network without port forwarding.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://sites.google.com/site/heroes3hd/",
      wiki: "https://sites.google.com/site/heroes3hd/eng/description",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-installer",
        url: "https://heroes3hd.com/HoMM3_HD_Latest_setup.exe",
        fileName: "HoMM3_HD_Latest_setup.exe",
        versionLabel: "latest",
        exeHint: "HD_Launcher",
        knownExePaths: [
          "%PROGRAMFILES(X86)%\\GOG Galaxy\\Games\\HoMM 3 Complete\\HD_Launcher.exe",
          "%PROGRAMFILES%\\GOG Galaxy\\Games\\HoMM 3 Complete\\HD_Launcher.exe",
          "C:\\GOG Games\\HoMM 3 Complete\\HD_Launcher.exe",
          "HD_Launcher.exe",
        ],
        note: "Requires Heroes III Complete. PlayBound downloads the official HD Mod installer; confirm the existing GOG game folder once, then launch through HD_Launcher.",
        steps: [
          { platform: "windows", text: "Install your DRM-free Heroes III Complete copy from GOG first." },
          { platform: "windows", text: "Click Install with PlayBound. In the official HD Mod installer, confirm the Heroes III Complete folder." },
          { platform: "windows", text: "Create or join the HD+ Online Lobby from HD_Launcher, or let PlayBound Connect place the party on one private network for LAN play." },
        ],
      },
    },
    features: ["Singleplayer", "Multiplayer", "Online Lobby", "LAN", "Hotseat", "PlayBound Connect", "High Resolution", "Mod Support"],
    tags: ["HD Mod", "HD+", "Community Lobby", "Private Party", "No Steam"],
    aliases: ["Heroes 3 HD Mod", "HoMM3 HD+", "Lobby HD"],
    verificationLevel: "community_verified",
    verificationNote: "Official HD Mod site confirms full Heroes III Complete compatibility and HD+ Online Lobby support.",
  },
  {
    gameSlug: "ground-control-anthology",
    slug: "online-lan",
    name: "Ground Control Anthology (online LAN play)",
    shortDescription: "The complete GOG Anthology with its surviving eight-player LAN mode carried across the internet.",
    description:
      "WON.net is gone, but Ground Control's LAN game still works. This edition keeps the DRM-free GOG build untouched and uses PlayBound Connect to put the whole party on one private network. The leader creates a LAN game, everyone else joins from the game's LAN list, and nobody opens a router port.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://www.gog.com/en/game/ground_control_expansion",
      wiki: "https://shared.steamstatic.com/store_item_assets/steam/apps/254820/manuals/Ground_Control_Anthology_Manual.pdf?t=1579791410",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "external",
        url: "https://www.gog.com/en/game/ground_control_expansion",
        exeHint: "gc",
        knownExePaths: [
          "%PROGRAMFILES(X86)%\\GOG Galaxy\\Games\\Ground Control Anthology\\gc.exe",
          "%PROGRAMFILES%\\GOG Galaxy\\Games\\Ground Control Anthology\\gc.exe",
          "C:\\GOG Games\\Ground Control Anthology\\gc.exe",
          "gc.exe",
        ],
        note: "Install the DRM-free GOG build, then PlayBound locates gc.exe and supplies the private party network.",
        steps: [
          { platform: "windows", text: "Install Ground Control Anthology with GOG's offline installer; Galaxy is not required." },
          { platform: "windows", text: "Join the PlayBound party and choose PlayBound Connect — host locally." },
          { platform: "windows", text: "Leader: create a LAN game. Everyone else: open LAN and join the leader's session." },
        ],
      },
    },
    features: ["Singleplayer", "Multiplayer", "LAN", "Co-op", "PlayBound Connect"],
    tags: ["Virtual LAN", "Private Party", "Eight Players", "No Port Forwarding", "No Steam"],
    aliases: ["Ground Control Connect", "Ground Control LAN Edition"],
    verificationLevel: "community_verified",
    verificationNote: "The original manual documents LAN hosting; current storefront notices confirm public Internet play is gone while LAN remains.",
  },
  {
    gameSlug: "ground-control-2-operation-exodus",
    slug: "gc2-essentials",
    name: "Ground Control II + GC2 Essentials",
    shortDescription: "Modern widescreen and launch fixes, OpenSpy multiplayer, and a private PlayBound Connect fallback.",
    description:
      "PlayBound copies your legal GOG installation, then layers GC2 Essentials over the copy. The current community pack fixes wireless-device launch failures, improves zoom, repairs 16:9 presentation, and replaces the dead GameSpy backend with OpenSpy. Public community games work again, while PlayBound Connect keeps LAN hosting available for private parties.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://gc2.mkla.dev/",
      github: "https://github.com/Vegasq/gc2patch",
      wiki: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/254840/manuals/Ground_Control_II_Manual.pdf?t=1579791420",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "locate-then-zip",
        requiresBaseDir: true,
        overlayUrl: "https://github.com/Vegasq/gc2patch/releases/download/2026.01.02/GC2Essentials_2026.01.02.zip",
        overlayFileName: "GC2Essentials_2026.01.02.zip",
        checksumMd5: "610b30b6f7f45c016ae47e6fc7ad9bfd",
        versionLabel: "2026.01.02",
        exeHint: "gcii",
        knownExePaths: ["gcii.exe"],
        note: "Requires a legal GOG or Steam 1.0.0.8 install. PlayBound copies it and overlays GC2 Essentials; your original stays untouched.",
        steps: [
          { platform: "windows", text: "Install Ground Control 2 version 1.0.0.8 from your GOG offline installer." },
          { platform: "windows", text: "Click Install with PlayBound and select the folder containing gcii.exe. PlayBound copies it, then applies GC2 Essentials." },
          { platform: "windows", text: "Use OpenSpy for public online games, or choose PlayBound Connect and use the LAN menu for a private party." },
        ],
      },
    },
    features: ["Singleplayer", "Multiplayer", "Online Multiplayer", "LAN", "Three-Player Co-op", "PlayBound Connect", "Widescreen Support", "Community Fixes"],
    tags: ["GC2 Essentials", "OpenSpy", "Virtual LAN", "Eight Players", "No Steam"],
    aliases: ["GC2 Essentials", "Ground Control II OpenSpy", "GC2 PlayBound Edition"],
    verificationLevel: "community_verified",
    verificationNote: "Pinned to GC2 Essentials 2026.01.02 and verified against the published archive checksum and contents.",
  },
  {
    gameSlug: "stronghold-crusader-hd", slug: "ucp3", name: "Unofficial Crusader Patch 3", version: "1.0.15",
    shortDescription: "The living Crusader balance patch, mod framework, and AI workshop in one clean edition.",
    description: "UCP3 is where classic Crusader keeps evolving. It fixes long-standing problems, opens the game to modular balance sets, and makes custom AI and maps dramatically easier to share. PlayBound installs the official manager directly and keeps the patched copy separate from the GOG master.",
    type: "community", status: "active", visibility: "public", sortOrder: 10,
    links: { website: "https://unofficialcrusaderpatch.github.io/", github: "https://github.com/UnofficialCrusaderPatch/UCP3-GUI" },
    installMethod: "playbound_installer", installConfig: { playbound_installer: { kind: "github-installer", repo: "UnofficialCrusaderPatch/UCP3-GUI", assetPattern: "UCP3-GUI_.*_x64-setup\\.exe$", versionLabel: "v1.0.15", exeHint: "ucp3-gui", note: "Install Stronghold Crusader HD first; the official UCP3 manager asks for that folder." } },
    features: ["Singleplayer", "Multiplayer", "LAN Support", "Mod Support", "Custom Maps", "Community Content", "Team Play"], tags: ["Classic", "Competitive", "LAN", "Mods"], aliases: ["UCP3", "Unofficial Crusader Patch"], verificationLevel: "community_verified",
  },
  {
    gameSlug: "stronghold-crusader-hd", slug: "stronghold-europe", name: "Stronghold Europe — Total Conversion", version: "1.2",
    shortDescription: "Crusader's skirmish engine rebuilt around green fields, familiar castles, and the original Stronghold mood.", description: "Stronghold Europe is the full scenery-and-rules conversion for players who want Crusader's skirmish sandbox in the forests and farmland of the first game.", type: "community", status: "active", visibility: "public", sortOrder: 20, links: { website: "https://www.moddb.com/mods/stronghold-europe" }, installMethod: "external_installer", installConfig: { external_installer: { url: "https://www.moddb.com/mods/stronghold-europe" } }, features: ["Singleplayer", "Multiplayer", "LAN Support", "Mod Support", "Custom Maps", "Community Content", "Team Play"], tags: ["Classic", "Competitive", "LAN", "Mods"], aliases: ["Stronghold Europe"], verificationLevel: "community_verified",
  },
  {
    gameSlug: "s-t-a-l-k-e-r-call-of-pripyat",
    slug: "official",
    name: "Call of Pripyat — GOG Master (Default)",
    shortDescription: "DRM-free GOG release of S.T.A.L.K.E.R.: Call of Pripyat — the official trilogy finale.",
    description:
      "The official Call of Pripyat master from GOG: Major Degtyarev, three broad regions, and the campaign's consequential side quests. Install the DRM-free offline installer from your GOG library. Free standalones (Anomaly, GAMMA) are separate catalog entries — do not overwrite this folder with those packs.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 5,
    links: { website: "https://www.gog.com/en/game/stalker_call_of_pripyat" },
    installMethod: "official_download",
    installConfig: {
      official_download: {
        url: "https://www.gog.com/en/game/stalker_call_of_pripyat",
      },
    },
    features: ["Singleplayer", "Multiplayer", "LAN Support", "Dedicated Servers", "Mod Support", "Community Content", "Story Campaign"],
    tags: ["Open World", "Classic", "Mods"],
    aliases: ["STALKER CoP GOG", "Call of Pripyat Official"],
    verificationLevel: "official",
  },
  {
    gameSlug: "stalker-anomaly",
    slug: "official",
    name: "Anomaly — Standalone (Default)",
    version: "1.5.3",
    shortDescription:
      "Free standalone — no trilogy GOG install required. The whole Zone as a free-roaming survival sandbox.",
    description:
      "Anomaly is the great open-ended Zone: every major region, faction starts, story routes, economy and difficulty tuning deep enough that the same road feels different twice. Standalone ModDB package — no Call of Pripyat or Shadow of Chornobyl GOG copy required. Launch AnomalyLauncher once and confirm a save works before installing the optional GAMMA edition.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    isStandalone: true,
    sortOrder: 5,
    links: { website: "https://www.moddb.com/mods/stalker-anomaly" },
    installMethod: "external_installer",
    installConfig: {
      external_installer: {
        url: "https://www.moddb.com/mods/stalker-anomaly",
      },
    },
    features: ["Singleplayer", "Mod Support", "Community Content", "Story Campaign"],
    tags: ["Open World", "Mods", "Survival"],
    aliases: ["STALKER Anomaly", "Anomaly", "Anomaly 1.5.3"],
    verificationLevel: "community_verified",
    requirements: {
      min: "Windows 7 · Dual-core CPU · 4 GB RAM · DX9 GPU · 10 GB storage",
      recommended: "Windows 10 · Quad-core · 8 GB RAM · DX11 GPU · 20 GB storage",
    },
    hardwareRequirements: {
      min: {
        ramMB: 4096,
        storageMB: 10240,
        apis: ["dx9"],
        cpuText: "Dual-core CPU",
        gpuText: "DirectX 9 capable",
        cpuTier: "mid",
        gpuTier: "entry",
        notes: "Standalone Anomaly build; large install",
      },
      recommended: {
        ramMB: 8192,
        storageMB: 20480,
        apis: ["dx11"],
        cpuText: "Quad-core CPU",
        gpuText: "DirectX 11 dedicated GPU",
        cpuTier: "mid",
        gpuTier: "mid",
        notes: "Standalone Anomaly build; large install",
      },
      provenance: { source: "playbound_verified" },
    },
  },
  {
    gameSlug: "stalker-anomaly",
    slug: "xrrazom-slim",
    name: "xrRazom — Co-op Slim",
    version: "1.5",
    type: "community",
    status: "active",
    visibility: "public",
    sortOrder: 15,
    isDefault: false,
    isStandalone: false,
    platforms: ["Windows"],
    longDescription: `There’s a very particular conversation you’re going to have the first time you come across an artifact with a buddy in S.T.A.L.K.E.R. Anomaly. One of you has a detector. One of you has a decent suit. Neither of you wants to go in there. And the guy who was going to split the money with you fifty-fifty a minute ago has suddenly got some very interesting ideas about how much a good lookout is worth.

That’s the appeal of xrRazom in a nutshell. Anomaly already gives you a ridiculous number of little decisions to make on the way to doing whatever the hell it was you left camp to do. Now you get to hear somebody else make a strong case for the absolute worst one.

Harbingerr’s co-op mod lets a host and up to four friends play through Anomaly together. You’ve got all three storylines to work with, although we’d put the big plans on hold for an evening. Take a job close to the Rookie Village. Figure out who can hit anything with the gun they picked. See how much of the money you make goes right back to the trader in exchange for the medical supplies you used earning it. If you can get everybody back to Cordon in roughly the condition they left in, we’d call that a pretty productive night.

## Who’s got the quest item?

Anybody who’s played an RPG with friends knows the guy who gets to the quest giver while you’re still going through somebody’s pockets. He clicks through six pages of dialogue, takes a job on behalf of the entire group and immediately asks what you’re supposed to be doing.

Well, good news. You get the host’s quest log. Your friends can advance a job and the game keeps track of quest items across the group. There’s some real incentive to divide up the work here. If you’ve got somebody who actually enjoys figuring out what goes into repairing a rifle, let them loose at a workbench. The tools there and the recipes you’ve learned are shared. Your pack, position, rank and standing with the locals are personal. You can be on the same job and have very different opinions about whether it’s a good idea to walk through the front gate.

The little addition we’d get everybody to set up right away is the ping. Go to the xrRazom section at the bottom of the keybinds menu and give it a button. If you’ve ever had somebody tell you they spotted movement over by “that busted concrete building” in a former Soviet industrial complex, you’ll understand why.

## Leave yourself a breadcrumb

You can also right-click the PDA map and leave a mark with a color, an icon and a note. Everybody gets the same marks. Follow one and you can use it like a task. We’d save those for things you’ll care about an hour from now. The stash you had to leave behind because you were already hauling half a gun shop. A way around an anomaly field. The exact spot where the guy with the detector said he was absolutely positive you could get through.

That last one might come in handy if you turn on the wounded state. The host can let players pick each other up and decide whether a rescue costs a medkit. We like the idea of making it cost something. You’ve got a guy on the ground, somebody’s got to get to him and now would be a really good time to find out who was carrying the medicine. Get close to another player and you can send an item straight out of your inventory. You can send money too, which should settle at least one of the arguments you’ve had since breakfast.

## Five people, one save

Pick the person who usually makes it to game night to host. Their computer keeps the campaign, including the individual characters of the people who join. Everybody should pick a distinct name in the Player tab of the co-op settings and stick with it. Changing your name tells the host you’re a different stalker. If you come back tomorrow and your gear appears to have gone missing, check the spelling before you panic.

Somebody can show up halfway through a campaign and choose a loadout. If a friend drops out, they can usually get back in by returning to the menu and rejoining. The host needs to save before calling it a night. You’ll need that person back to pick up where you left off.

## Getting everybody into the same Zone

We picked Slim because getting five people to agree on an Anomaly mod list could very easily take up your entire Friday night. You get the modified engine and co-op animations. The Full Bundle adds a mod configuration menu, Food, Drug and Drinks Animations and Ukrainian translation and voices. Start with the same clean Anomaly 1.5.3 and Slim 1.5 setup across the group. Add extras together later. If somebody gets turned away, look for cfg-diff in the log. It’ll point you at the file you disagree on.

For a PlayBound Connect party, quit Steam on every PC before you launch. Closing the Steam window can leave it running in the tray. Use Exit. The game decides which network to use at startup, and you want LAN for this. Have the leader turn on hosting when the game starts and leave Steam ID hosting off. Once they’ve loaded in, the rest of you can paste the leader’s Connect address into Connect to Session.

One last suggestion. If you recruit an AI companion, agree on who’s giving the orders. He’ll take them from anybody in the party and follow whoever spoke last. You’ve got enough trouble getting the humans to go in the same direction.`,
    faq: [
      { q: "Do we all need Call of Pripyat?", a: "PlayBound Connect uses LAN with Steam closed. The separate Steam networking option requires every player to own Call of Pripyat on Steam." },
      { q: "Can we join a GAMMA campaign?", a: "Use the same Slim installation for the whole party. GAMMA uses its own mod manager and needs separate setup." },
      { q: "Can anybody reopen the save?", a: "The host keeps the world and player data. Have the same person host next time and keep your player names consistent." },
    ],
    developerName: "Harbingerr",
    branding: { heroImage: "https://media.moddb.com/images/downloads/1/315/314090/anomaly_splash_v1.5_1920x1440.png" },
    credits: [
      { name: "Harbingerr", role: "xrRazom creator", url: xrRazomPage },
      { name: "themrdemonized and contributors", role: "Anomaly modded executables" },
      { name: "Chemzs and Nazerttop", role: "xAGNA animations" },
      { name: "xrMPE team", role: "Animations and inspiration" },
      { name: "Leer", role: "Rescue, passenger and outfit animations" },
    ],
    links: { website: xrRazomPage },
    releaseYear: 2026,
    features: ["Online Co-op", "LAN", "Multiplayer", "Story Campaign"],
    tags: ["Co-op", "Survival", "Open World"],
    aliases: ["xrRazom", "STALKER Anomaly Co-op Slim"],
    shortDescription: "Take up to four friends into the Zone. Play all three Anomaly storylines together over LAN or Steam.",
    description: "You know that friend who insists he knows a shortcut? Give him the keys. The rest of you can pile into the car, watch it take damage and spend the ride deciding who gets out first. In xrRazom, even crossing into the next map is something you can do together.\n\nThe host keeps the world and everyone’s progress. Mark a stash on the shared PDA map, pass a buddy the ammo he forgot to buy or drag the expedition back from the brink with a rescue. Slim includes the co-op engine and animations. Pick it for a small, matching setup across the group.",
    whyWePickedIt: "You can both give orders to the same companion. He listens to whoever spoke last. Good luck agreeing on who’s in charge.",
    bestFor: ["Two to five stalkers playing a campaign together", "LAN nights"],
    notFor: ["Always-on dedicated servers", "Mixing different mod lists"],
    verificationLevel: "community_verified",
    verificationNote: "Author-documented release. Gameplay and multiplayer joins have not been verified by PlayBound.",
    requirements: { notes: "Requires clean standalone Anomaly 1.5.3 on Windows and space for a separate copy. Each Steam player needs Call of Pripyat on Steam. LAN works with Steam closed." },
    installMethod: "playbound_installer",
    installConfig: { playbound_installer: {
      kind: "locate-then-zip", requiresBaseDir: true,
      baseExeHint: "AnomalyLauncher", exeHint: "AnomalyLauncher",
      knownExePaths: ["AnomalyLauncher.exe"],
      overlayUrl: xrRazomPage, overlayFileName: "xrRazom-1.5-Slim.zip",
      versionLabel: "1.5",
      note: "Install or locate clean Anomaly 1.5.3 first. PlayBound sets up Slim in a separate folder. Use the same mods on every PC.",
    } },
    firstPlaySteps: [
      { platform: "windows", text: "Use standalone Anomaly 1.5.3 as your base. Leave your GAMMA folder alone." },
      { platform: "windows", text: "For a PlayBound Connect party, quit Steam completely on every PC before launch. Connect uses LAN." },
      { platform: "windows", text: "Set a unique, consistent name under Settings → xrRazom Co-op → Player. The host uses it to find your character. Bind tag and chat under Control → Keybinds." },
    ],
    multiplayerGamingSteps: [
      { platform: "windows", text: "Host: start a PlayBound Connect party on your PC. Under xrRazom Co-op → Hosting, enable Host session on game start and turn off Host via Steam ID. Start or load a game." },
      { platform: "windows", text: "Friends: choose Connect to Session, paste the host’s PlayBound Connect IP and click Join. If rejected, compare the cfg-diff log and match your mods." },
      { platform: "windows", text: "Have the host save before quitting. Return with the same player names next time." },
    ],
  },
  {
    gameSlug: "stalker-anomaly",
    slug: "gamma",
    name: "G.A.M.M.A. — Hardcore Survival Pack",
    version: "0.9.4",
    shortDescription:
      "Requires Anomaly (default edition) first. Grok's curated hardcore survival overhaul — install from the official Grokitach/Stalker_GAMMA GitHub guide.",
    description:
      "G.A.M.M.A. (Grok's Automated Modular Modpack for Anomaly) is a hardcore, curated survival overhaul built on Anomaly — crafting, economy, ballistics, AI, and graphics reshaped into one balanced package via Mod Organizer 2 and the G.A.M.M.A. launcher.\n\nInstall order: (1) install PlayBound's Anomaly — Standalone (Default) edition and launch once to the main menu; (2) follow Installing-GAMMA on the official GitHub repo https://github.com/Grokitach/Stalker_GAMMA (wiki + G.A.M.M.A. launcher). Do not overwrite a GOG trilogy folder. Expect a large download and a long first install. Optional alternate: GOG one-click GAMMA if you prefer that storefront.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 10,
    links: {
      website: "https://www.stalkergamma.com/",
      github: "https://github.com/Grokitach/Stalker_GAMMA",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "external",
        url: "https://github.com/Grokitach/Stalker_GAMMA/wiki/Installing-GAMMA",
        exeHint: "AnomalyLauncher|AnomalyDX11EXE|AnomalyDX9EXE|G.A.M.M.A. Launcher",
        knownExePaths: [
          "bin\\AnomalyDX11EXE.exe",
          "bin\\AnomalyDX9EXE.exe",
          "AnomalyLauncher.exe",
          ".Grok's Modpack Installer\\G.A.M.M.A. Launcher.exe",
        ],
        note:
          "Requires a working Anomaly 1.5.x install first (PlayBound Anomaly — Standalone edition). Then open the official Grokitach/Stalker_GAMMA Installing-GAMMA wiki and run the G.A.M.M.A. launcher — it pulls addons from ModDB/GitHub automatically. Large download; SSD recommended.",
      },
    },
    features: ["Singleplayer", "Mod Support", "Community Content", "Story Campaign"],
    tags: ["Open World", "Mods", "Survival", "Hardcore"],
    aliases: ["GAMMA", "G.A.M.M.A.", "Stalker GAMMA", "Grok GAMMA", "Stalker_GAMMA"],
    verificationLevel: "community_verified",
    requirements: {
      min: "Working Anomaly 1.5.x · Windows 10 · Quad-core · 8 GB RAM · DX11 GPU · ~80 GB free for downloads",
      recommended: "Windows 10/11 · 16 GB RAM · modern DX11 GPU · 130 GB+ free storage · SSD strongly preferred",
      notes:
        "Requires PlayBound's Anomaly — Standalone (Default) edition installed and launched once before running the G.A.M.M.A. launcher from https://github.com/Grokitach/Stalker_GAMMA",
    },
    hardwareRequirements: {
      min: {
        ramMB: 8192,
        storageMB: 81920,
        apis: ["dx11"],
        cpuText: "Quad-core CPU",
        gpuText: "DirectX 11 dedicated GPU (GTX 1650 / RX 470 class)",
        cpuTier: "mid",
        gpuTier: "mid",
        notes: "Requires Anomaly first; GAMMA launcher pulls many addons",
      },
      recommended: {
        ramMB: 16384,
        storageMB: 133120,
        apis: ["dx11"],
        cpuText: "Modern hex/octa-core",
        gpuText: "Dedicated mid-range DX11+ GPU",
        cpuTier: "high",
        gpuTier: "mid",
        notes: "SSD strongly preferred for MO2 + large addon set",
      },
      provenance: { source: "playbound_verified", verifiedAt: "2026-09-13" },
    },
  },
  {
    gameSlug: "s-t-a-l-k-e-r-clear-sky",
    slug: "official",
    name: "Clear Sky — GOG Master (Default)",
    shortDescription: "DRM-free GOG release of S.T.A.L.K.E.R.: Clear Sky — the trilogy prequel.",
    description:
      "The official Clear Sky master from GOG: Scar, faction wars, and emissions between Shadow of Chornobyl and Call of Pripyat. Install the DRM-free offline installer from your GOG library. Does not require owning the other trilogy games.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 5,
    links: { website: "https://www.gog.com/en/game/stalker_clear_sky" },
    installMethod: "official_download",
    installConfig: {
      official_download: {
        url: "https://www.gog.com/en/game/stalker_clear_sky",
      },
    },
    features: ["Singleplayer", "Multiplayer", "LAN Support", "Dedicated Servers", "Mod Support", "Community Content", "Story Campaign"],
    tags: ["Open World", "Classic", "Mods"],
    aliases: ["STALKER Clear Sky GOG", "Clear Sky Official"],
    verificationLevel: "official",
  },
  {
    gameSlug: "s-t-a-l-k-e-r-shadow-of-chernobyl",
    slug: "official",
    name: "Shadow of Chornobyl — GOG Master (Default)",
    shortDescription: "DRM-free GOG release of S.T.A.L.K.E.R.: Shadow of Chornobyl — the original Zone.",
    description:
      "The official Shadow of Chornobyl master from GOG. Default Install opens the commercial DRM-free campaign. Lost Alpha and True Stalker stay as separate standalone editions so Install never points at ModDB by default.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 5,
    links: { website: "https://www.gog.com/en/game/stalker_shadow_of_chernobyl" },
    installMethod: "official_download",
    installConfig: {
      official_download: {
        url: "https://www.gog.com/en/game/stalker_shadow_of_chernobyl",
      },
    },
    features: ["Singleplayer", "Multiplayer", "LAN Support", "Dedicated Servers", "Mod Support", "Community Content", "Story Campaign"],
    tags: ["Open World", "Classic", "Mods"],
    aliases: ["STALKER SoC GOG", "Shadow of Chernobyl Official"],
    verificationLevel: "official",
  },
  {
    gameSlug: "s-t-a-l-k-e-r-shadow-of-chernobyl",
    slug: "lost-alpha",
    name: "Lost Alpha: Developer's Cut — Standalone",
    version: "1.4007",
    shortDescription:
      "Standalone — no Shadow of Chornobyl GOG install required. The abandoned early vision rebuilt into a huge journey.",
    description:
      "Lost Alpha Developer's Cut imagines the game Shadow of Chornobyl might have become before years of cuts reshaped it: wider maps, restored ideas, new routes, and its own campaign. Standalone ModDB install into its own folder — no GOG Shadow of Chornobyl copy required. PlayBound launches bins\\XR_3DA.exe; use Lost Alpha Configurator once for graphics if needed.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    isStandalone: true,
    sortOrder: 20,
    links: { website: "https://www.moddb.com/mods/lost-alpha" },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "external",
        needsAdmin: true,
        url: "https://www.moddb.com/mods/lost-alpha",
        exeHint: "XR_3DA",
        knownExePaths: ["bins\\XR_3DA.exe", "XR_3DA.exe"],
        registryTitles: [
          "S.T.A.L.K.E.R. - Lost Alpha DC",
          "Lost Alpha DC",
          "Lost Alpha",
        ],
        note:
          "Standalone ModDB install — no Shadow of Chornobyl GOG copy required. PlayBound launches bins\\XR_3DA.exe — use Lost Alpha Configurator once for graphics if you need it; Play does not open that tweaker.",
      },
    },
    features: ["Singleplayer", "Mod Support", "Community Content", "Story Campaign"],
    tags: ["Open World", "Mods"],
    aliases: ["STALKER Lost Alpha", "Lost Alpha DC", "Lost Alpha Developer's Cut"],
    verificationLevel: "community_verified",
    requirements: {
      min: "Windows 7 · Dual-core · 2 GB RAM · DX9 GPU · ~10 GB storage",
      recommended: "Windows 10 · Quad-core · 4 GB RAM · Dedicated GPU · ~12 GB storage",
    },
    hardwareRequirements: {
      min: {
        ramMB: 2048,
        storageMB: 10240,
        apis: ["dx9"],
        cpuText: "Dual-core CPU",
        gpuText: "DirectX 9 capable",
        cpuTier: "entry",
        gpuTier: "entry",
        notes: "Standalone Lost Alpha DC; no SoC GOG required",
      },
      recommended: {
        ramMB: 4096,
        storageMB: 12288,
        apis: ["dx9"],
        cpuText: "Quad-core CPU",
        gpuText: "Dedicated DirectX 9 GPU",
        cpuTier: "mid",
        gpuTier: "low",
      },
      provenance: { source: "playbound_verified", verifiedAt: "2026-09-13" },
    },
  },
  {
    gameSlug: "s-t-a-l-k-e-r-shadow-of-chernobyl",
    slug: "true-stalker",
    name: "True Stalker — Standalone",
    version: "1.5",
    shortDescription:
      "Standalone — no Shadow of Chornobyl GOG install required. A polished fan-made campaign in a familiar Zone.",
    description:
      "True Stalker is a complete standalone story with its own protagonist, quests, performances, and carefully rebuilt spaces. Install from ModDB into its own folder — no Shadow of Chornobyl GOG purchase or install is required. Keep it separate from the GOG master and from Lost Alpha.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    isStandalone: true,
    sortOrder: 30,
    links: { website: "https://www.moddb.com/mods/true-stalker" },
    installMethod: "external_installer",
    installConfig: { external_installer: { url: "https://www.moddb.com/mods/true-stalker" } },
    features: ["Singleplayer", "Mod Support", "Community Content", "Story Campaign"],
    tags: ["Open World", "Mods"],
    aliases: ["True Stalker", "STALKER True Stalker"],
    verificationLevel: "community_verified",
    requirements: {
      min: "Windows 7 · Dual-core · 2 GB RAM · DX9 GPU · ~8 GB storage",
      recommended: "Windows 10 · Quad-core · 4 GB RAM · Dedicated GPU",
    },
    hardwareRequirements: {
      min: {
        ramMB: 2048,
        storageMB: 8192,
        apis: ["dx9"],
        cpuText: "Dual-core CPU",
        gpuText: "DirectX 9 capable",
        cpuTier: "entry",
        gpuTier: "entry",
        notes: "Standalone True Stalker; no SoC GOG required",
      },
      recommended: {
        ramMB: 4096,
        storageMB: 10240,
        apis: ["dx9"],
        cpuText: "Quad-core CPU",
        gpuText: "Dedicated DirectX 9 GPU",
        cpuTier: "mid",
        gpuTier: "low",
      },
      provenance: { source: "playbound_verified", verifiedAt: "2026-09-13" },
    },
  },
  {
    gameSlug: "star-wars-knights-of-the-old-republic", slug: "k1-community-patch", name: "KOTOR Community Patch", version: "1.10",
    shortDescription: "The original adventure with hundreds of quest, script, dialogue, and visual fixes.", description: "K1 Community Patch is the quiet definitive edition: it fixes broken triggers, inaccessible content, continuity mistakes, and visual oddities without rewriting the game.", type: "community", status: "active", visibility: "public", sortOrder: 10, links: { website: "https://deadlystream.com/files/file/1258-kotor-1-community-patch/", github: "https://github.com/KOTORCommunityPatches/K1_Community_Patch" }, installMethod: "external_installer", installConfig: { external_installer: { url: "https://deadlystream.com/files/file/1258-kotor-1-community-patch/" } }, features: ["Singleplayer", "Mod Support", "Community Content", "Story Campaign"], tags: ["Classic", "Mods", "Sci-Fi"], aliases: ["K1CP"], verificationLevel: "community_verified",
  },
  {
    gameSlug: "star-wars-knights-of-the-old-republic", slug: "brotherhood-of-shadow", name: "Brotherhood of Shadow: Solomon's Revenge — Total Conversion", version: "1.1",
    shortDescription: "A full companion-driven campaign woven through KOTOR's galaxy.", description: "Brotherhood of Shadow is another RPG tucked inside the first one: new companions, planets, voiced scenes, and a long narrative crossing the main campaign.", type: "community", status: "active", visibility: "public", sortOrder: 20, links: { website: "https://deadlystream.com/files/file/761-brotherhood-of-shadow-solomons-revenge/" }, installMethod: "external_installer", installConfig: { external_installer: { url: "https://deadlystream.com/files/file/761-brotherhood-of-shadow-solomons-revenge/" } }, features: ["Singleplayer", "Mod Support", "Community Content", "Story Campaign"], tags: ["Classic", "Mods", "Sci-Fi"], aliases: ["BOSSR"], verificationLevel: "community_verified",
  },
  {
    gameSlug: "star-wars-knights-of-the-old-republic-ii-the-sith-lords", slug: "tslrcm", name: "The Sith Lords Restored Content", version: "1.8.6",
    shortDescription: "The missing connective tissue, character scenes, and ending work restored to KOTOR II.", description: "TSLRCM is the closest thing KOTOR II has to a director's cut, restoring quests, companion material, combat sequences, and the connective scenes that help the final act breathe.", type: "community", status: "active", visibility: "public", sortOrder: 10, links: { website: "https://deadlystream.com/files/file/578-tsl-restored-content-mod/" }, installMethod: "external_installer", installConfig: { external_installer: { url: "https://deadlystream.com/files/file/578-tsl-restored-content-mod/" } }, features: ["Singleplayer", "Mod Support", "Community Content", "Story Campaign"], tags: ["Classic", "Mods", "Sci-Fi"], aliases: ["TSLRCM"], verificationLevel: "community_verified",
  },
  {
    gameSlug: "star-wars-knights-of-the-old-republic-ii-the-sith-lords", slug: "m4-78-enhancement-project", name: "M4-78 Enhancement Project — Restored Planet Edition", version: "1.5.1",
    shortDescription: "TSLRCM plus the lost droid world rebuilt as a full playable chapter.", description: "M4-78EP reconstructs the cut droid planet as a substantial new stop in the Exile's journey and is intended for returning players using TSLRCM.", type: "community", status: "active", visibility: "public", sortOrder: 20, links: { website: "https://deadlystream.com/files/file/277-m4-78-enhancement-project/" }, installMethod: "external_installer", installConfig: { external_installer: { url: "https://deadlystream.com/files/file/277-m4-78-enhancement-project/" } }, features: ["Singleplayer", "Mod Support", "Community Content", "Story Campaign"], tags: ["Classic", "Mods", "Sci-Fi"], aliases: ["M4-78EP"], verificationLevel: "community_verified",
  },
  {
    gameSlug: "thief-gold", slug: "the-black-parade", name: "The Black Parade — Total Campaign Edition", version: "1.0",
    shortDescription: "Ten enormous missions that understand exactly why the dark still feels dangerous.", description: "The Black Parade is a fan campaign with the confidence and craft of a lost Looking Glass sequel: dense city spaces, patient environmental storytelling, and ten missions that keep unfolding.", type: "community", status: "active", visibility: "public", sortOrder: 10, links: { website: "https://www.thiefguild.com/fanmissions/26275/thief-the-black-parade" }, installMethod: "external_installer", installConfig: { external_installer: { url: "https://www.thiefguild.com/fanmissions/26275/thief-the-black-parade" } }, features: ["Singleplayer", "Mod Support", "Custom Maps", "Community Content", "Story Campaign"], tags: ["Classic", "Mods"], aliases: ["The Black Parade", "TBP Thief"], verificationLevel: "community_verified",
  },
  {
    gameSlug: "thief-2-the-metal-age", slug: "t2x-shadows-of-the-metal-age", name: "T2X: Shadows of the Metal Age — Total Conversion", version: "1.1",
    shortDescription: "A thirteen-mission parallel campaign with a new thief, new story, and its own corner of the City.", description: "T2X spans thirteen missions, original art and audio, new locations, and a story that stands beside Thief II. PlayBound downloads and verifies the official installer directly.", type: "community", status: "active", visibility: "public", sortOrder: 10, links: { website: "https://www.thief2x.com/download/" }, installMethod: "playbound_installer", installConfig: { playbound_installer: { kind: "direct-installer", url: "https://www.thief2x.com/_dlfiles/t2x_v11_full.exe", fileName: "t2x_v11_full.exe", versionLabel: "1.1", checksumMd5: "f3f7e8e55626a61e9fbdc0bba0eddaa4", exeHint: "thief2", note: "Requires Thief II. The verified official installer asks for the separate PlayBound edition folder." } }, features: ["Singleplayer", "Mod Support", "Custom Maps", "Community Content", "Story Campaign"], tags: ["Classic", "Mods"], aliases: ["T2X", "Thief2X"], verificationLevel: "community_verified",
  },
  {
    gameSlug: "counter-strike-2",
    slug: "official",
    name: "Counter-Strike 2 (Default)",
    shortDescription: "Official Steam release powered by Source 2 with sub-tick architecture.",
    description:
      "Valve's primary tactical 5v5 competitive release. Features responsive volumetric smokes, Premier MMR matchmaking, and full Steam Workshop community support.",
    type: "official",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://www.counter-strike.net",
      discord: "https://discord.gg/counterstrike",
    },
    installMethod: "steam",
    installConfig: {
      steam: {
        appId: "730",
      },
    },
    features: ["Multiplayer", "Competitive", "Workshop", "Mod Support", "Dedicated Servers"],
    tags: ["FPS", "Tactical", "Esports", "Source 2"],
    aliases: ["CS2 Official", "Counter-Strike 2 Steam"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "counter-strike-2",
    slug: "csgo-legacy",
    name: "CS:GO Legacy Archive (Frozen 1.38.8.7)",
    shortDescription: "The frozen final 2023 build of CS:GO for custom community servers and demos.",
    description:
      "Accessible via Steam beta properties. Preserves the classic Global Offensive branch for viewing older replay demos and playing on legacy community servers.",
    type: "community",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://www.counter-strike.net",
    },
    installMethod: "steam",
    installConfig: {
      steam: {
        appId: "730",
      },
    },
    features: ["Multiplayer", "Legacy Server Support", "Demo Viewer"],
    tags: ["Legacy", "Archive", "Global Offensive"],
    aliases: ["CS:GO Legacy", "CSGO 2023"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "valorant",
    slug: "official",
    name: "Riot Client Edition (Default)",
    shortDescription: "Official standalone PC client direct from Riot Games.",
    description:
      "The primary PC client for VALORANT featuring direct Riot Vanguard anti-cheat updates, instant patch downloads, and access to all official ranked and casual queues.",
    type: "official",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://playvalorant.com",
      discord: "https://discord.gg/valorant",
    },
    installMethod: "official_download",
    installConfig: {
      official_download: {
        url: "https://playvalorant.com",
        fileName: "Install-VALORANT.exe",
        sizeMB: 65,
      },
    },
    features: ["Multiplayer", "Competitive", "Hero Roster", "128-Tick Servers"],
    tags: ["FPS", "Hero Shooter", "Tactical", "Esports"],
    aliases: ["Valorant Riot", "Valorant PC"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "valorant",
    slug: "epic",
    name: "Epic Games Edition",
    shortDescription: "Play VALORANT through the Epic Games launcher.",
    description:
      "Integrates VALORANT with your Epic Games account library, friend lists, and cross-game notifications while running the official Riot client backend.",
    type: "official",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://playvalorant.com",
    },
    installMethod: "epic",
    installConfig: {
      epic: {
        productSlug: "valorant",
        launchUrl: "com.epicgames.launcher://apps/Valorant?action=launch&silent=true",
      },
    },
    features: ["Multiplayer", "Epic Games Integration"],
    tags: ["Epic Games", "Launcher", "Free"],
    aliases: ["Valorant Epic"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "war-thunder",
    slug: "official",
    name: "Steam Edition (Default)",
    shortDescription: "Official Steam release with automatic updates and SteamVR support.",
    description:
      "The official Steam client for War Thunder. Supports seamless Steam Wallet purchases, full Steam Deck integration, and native SteamVR cockpit head tracking.",
    type: "official",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://warthunder.com",
      discord: "https://discord.gg/warthunder",
    },
    installMethod: "steam",
    installConfig: {
      steam: {
        appId: "236390",
      },
    },
    features: ["Multiplayer", "Cross-Platform", "VR Support", "Controller Support"],
    tags: ["Vehicles", "Simulation", "Steam", "VR"],
    aliases: ["War Thunder Steam"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "war-thunder",
    slug: "gaijin-client",
    name: "Gaijin Direct Launcher Edition",
    shortDescription: "Standalone PC launcher with Ultra HQ 4K texture packages.",
    description:
      "Direct standalone launcher managed by Gaijin Entertainment. Offers modular downloads including Ultra HQ vehicle texture packs and direct WT Live integration.",
    type: "official",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://warthunder.com",
    },
    installMethod: "official_download",
    installConfig: {
      official_download: {
        url: "https://warthunder.com",
        fileName: "wt_launcher.exe",
        sizeMB: 35,
      },
    },
    features: ["Multiplayer", "Ultra HQ Textures", "WT Live Support"],
    tags: ["Gaijin", "Standalone", "4K"],
    aliases: ["War Thunder Gaijin"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "wolfenstein-enemy-territory",
    slug: "et-legacy",
    name: "ET: Legacy (Default)",
    shortDescription: "Modern 64-bit open-source engine with modern OpenGL, widescreen, and server downloader.",
    description:
      "ET: Legacy is the recommended, fully open-source modern engine for Wolfenstein: Enemy Territory. Compatible with all original 2.60b mods and maps, with native 64-bit performance, raw mouse input, and modern audio rendering.",
    type: "community",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://www.etlegacy.com/",
      github: "https://github.com/etlegacy/etlegacy",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        // Official ET: Legacy 2.84.0 Windows archive. x86 is deliberately
        // chosen here because it remains compatible with classic 32-bit mods
        // and servers, while x64 only works with 64-bit mods.
        kind: "direct-zip",
        url: "https://www.etlegacy.com/download/file/734",
        fileName: "etlegacy-v2.85.0-x86.zip",
        checksumMd5: "c03038ed28ff3a05e6aec0c5eeb45be1",
        exeHint: "etl",
        knownExePaths: ["etl.exe", "ETL.exe"],
        unwrapSingleRoot: true,
        overlayUrl:
          "https://mirror.playbound.club/games/wolfenstein-enemy-territory/2.60b/ET-260b-Base-Data.zip",
        overlayFileName: "ET-260b-Base-Data.zip",
        overlayDest: "etmain",
        note: "Installs ET: Legacy plus official free Enemy Territory etmain data (2.60b).",
      },
    },
    features: ["Multiplayer", "Dedicated Servers", "Mod Support", "Open Source", "Controller Support"],
    tags: ["Engine", "64-Bit", "Remaster", "Open Source"],
    aliases: ["ETL", "ET Legacy"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "wolfenstein-enemy-territory",
    slug: "steam",
    name: "Steam Official",
    shortDescription: "Official id Software / Bethesda release on Steam.",
    description:
      "The official release of Wolfenstein: Enemy Territory on Steam by id Software and Bethesda Softworks. Free to play.",
    type: "official",
    status: "archived",
    visibility: "unlisted",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://store.steampowered.com/app/1873030/Wolfenstein_Enemy_Territory/",
    },
    installMethod: "steam",
    installConfig: {
      steam: {
        appId: "1873030",
      },
    },
    features: ["Multiplayer", "Dedicated Servers", "Mod Support"],
    tags: ["Official", "Steam"],
    aliases: ["Steam ET"],
    verificationLevel: "official",
  },
  {
    gameSlug: "everquest",
    slug: "official",
    name: "EverQuest Live",
    shortDescription: "Official free-to-play EverQuest from Daybreak / Darkpaw.",
    description:
      "EverQuest Live is the official Daybreak progression client — free to download and play with optional All Access. PlayBound opens the official LaunchPad installer; you finish patching and log in with a Daybreak account.\n\nLive world activity shown on PlayBound uses Daybreak Census load bands (low/medium/high) mapped to conservative estimates — Daybreak does not publish exact concurrent counts for EQ1.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://www.everquest.com",
      forum: "https://forums.everquest.com/",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-installer",
        url: "https://launch.daybreakgames.com/installer/EQ_setup.exe",
        fileName: "EQ_setup.exe",
        versionLabel: "daybreak-launchpad",
        exeHint: "LaunchPad",
        knownExePaths: [
          "C:\\Users\\Public\\Daybreak Game Company\\Installed Games\\EverQuest\\LaunchPad.exe",
          "C:\\Program Files (x86)\\Sony\\EverQuest\\LaunchPad.exe",
          "C:\\Program Files\\Daybreak Game Company\\Installed Games\\EverQuest\\LaunchPad.exe",
        ],
        note:
          "Opens the official Daybreak EQ_setup.exe LaunchPad. Playing Now for Live worlds is estimated from Daybreak load bands (low≈15, medium≈60, high≈150).",
        steps: [
          {
            platform: "all",
            text: "Create a free Daybreak Games account at https://www.daybreakgames.com/ (or during LaunchPad signup). Confirm your email before trying to log in.",
          },
          {
            platform: "windows",
            text: "Click Install with PlayBound. The desktop app downloads EQ_setup.exe and opens the official Daybreak LaunchPad installer.",
          },
          {
            platform: "windows",
            text: "Finish the LaunchPad wizard, let it download/patch EverQuest Live, then sign in with your Daybreak account.",
          },
          {
            platform: "all",
            text: "On the server select screen pick any Live world. EverQuest is free-to-play; All Access removes more F2P limits if you want them later.",
          },
        ],
      },
    },
    requirements: {
      notes:
        "Requires a Daybreak account. LaunchPad installs/patches the official client — PlayBound does not redistribute EverQuest game data.",
      min: "Windows 10 64-bit · Dual-core CPU · 4 GB RAM · DX11 GPU · ~20 GB free",
      recommended: "Windows 10/11 · Quad-core · 8 GB RAM · Dedicated DX11 GPU · SSD",
    },
    hardwareRequirements: {
      min: {
        ramMB: 4096,
        apis: [
          "dx11",
        ],
        storageMB: 20480,
        cpuText: "Dual-core CPU",
        gpuText: "DX11 GPU",
        cpuTier: "low",
        gpuTier: "entry",
        notes: "Windows 10 64-bit",
      },
      recommended: {
        ramMB: 8192,
        apis: [
          "dx11",
        ],
        cpuText: "Quad-core",
        gpuText: "Dedicated DX11 GPU",
        cpuTier: "mid",
        gpuTier: "entry",
        notes: "Windows 10/11 · SSD",
      },
      provenance: {
        source: "unverified",
        enteredBy: "free-text-parser",
      },
    },
    serverName: "EverQuest Live",
    features: ["Multiplayer", "PvE", "Singleplayer"],
    tags: ["Official", "MMORPG", "F2P", "EQ"],
    aliases: ["EQ Live", "EverQuest Official", "Daybreak EQ"],
    faq: [
      {
        q: "Is EverQuest Live free?",
        a: "Yes. Create a Daybreak account and play Free-to-Play. An optional All Access subscription unlocks additional benefits and higher F2P limits.",
      },
      {
        q: "How do Live player counts work on PlayBound?",
        a: "Daybreak’s public Census API reports load bands (low / medium / high) per world, not exact concurrency. PlayBound maps those conservatively to ~15 / ~60 / ~150 players so Official can contribute to Playing Now without inventing precise counts. Each world row also shows the raw band as “Load: …”.",
      },
      {
        q: "Where does the installer come from?",
        a: "PlayBound downloads EQ_setup.exe from Daybreak’s LaunchPad CDN (launch.daybreakgames.com). We do not host EverQuest client files.",
      },
    ],
    verificationLevel: "community_verified",
    verificationNote: "Official Daybreak LaunchPad download; population uses Census load-band estimates.",
  },
  {
    gameSlug: "everquest",
    slug: "project-quarm",
    name: "Project Quarm",
    shortDescription:
      "Community EverQuest era with curated progression. Requires your own EverQuest client.",
    description:
      "Project Quarm is a community EverQuest server that uses the TAKP classic client and login system.\n\nYou provide your own legal EverQuest client — PlayBound does not distribute it. You will also need a TAKP forum and game account and the latest Quarm patch from their Discord before you can log in.\n\nQuarm is a third-party community project and is not affiliated with Daybreak. Always get patches and rules from official Quarm channels.",
    type: "community",
    status: "active",
    visibility: "public",
    sortOrder: 20,
    links: {
      website: "https://www.projectquarm.com/",
      discord: "https://discord.gg/projectquarm",
      wiki: "https://wiki.projectquarm.com/",
      forum: "https://www.takproject.net/forums/",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        /*
         * BROKEN UPSTREAM — sahaquiel.us stopped resolving entirely (no DNS,
         * not a 404), and it was a community mirror rather than an official
         * source, so there is nothing to retarget it to. projectquarm.com and
         * takproject.net are both still up and remain the real distribution
         * route, which is what the steps below already walk players through.
         *
         * Kept as "external" rather than deleted: the edition's setup guide is
         * genuinely useful and the server is alive, so PlayBound hands off to
         * the project instead of pretending it can install the client. Restore
         * a direct recipe only against a URL that upstream actually publishes.
         */
        kind: "external",
        url: "https://www.projectquarm.com/",
        exeHint: "eqgame",
        // Deliberately no postInstallDiscord: installing should not throw the
        // player into a chat app. The patch step is covered by `steps` below
        // and the Discord link is on the edition page.
        postInstallEqw: true,
        note:
          "Installing here only sets up the base client. You still need a TAKP game account and the latest Quarm Discord patch before login will work.",
        steps: [
          {
            platform: "all",
            text: "Create ONE forum account on the Al`Kabor Project forums (Quarm uses TAKP accounts): https://www.takproject.net/forums/ — pick a careful username; forum accounts cannot be renamed later.",
          },
          {
            platform: "all",
            text: "While logged into the forums, open Game Accounts → Create Login Server Account (https://www.takproject.net/forums/tools.php?tool=account). Use this game account username/password at the client login screen — not your forum password alone.",
          },
          {
            platform: "all",
            text: "Join Project Quarm Discord (https://discord.gg/projectquarm) and open #server-files. You will need the latest Quarm patch zip after the base client is installed.",
          },
          {
            platform: "windows",
            text: "Click Install with PlayBound. The launcher downloads TAKP/Quarm v2.2, extracts it under PlayBound Games/everquest/project-quarm, and fetches the latest public eqw.dll.",
          },
          {
            platform: "windows",
            text: "When Discord and the install folder open, download the newest Patch-… zip from #server-files and extract it into that same folder (overwrite when prompted). Do not skip this — an unpatched client cannot stay connected to Quarm.",
          },
          {
            platform: "windows",
            text: "Click Play in PlayBound (or run eqgame.exe). Finish first-run graphics settings, then log in with your TAKP game account and choose Project Quarm.",
          },
        ],
      },
    },
    requirements: {
      notes:
        "Requires a TAKP forum account + linked game (login server) account. Create only one forum account. Quarm patches come from Discord #server-files — not from PlayBound.",
      min: "Windows 10 · Dual-core CPU · 4 GB RAM · DirectX 9/11 GPU · ~4 GB free for client",
      recommended: "Windows 10/11 · Quad-core · 8 GB RAM · Dedicated GPU · SSD",
    },
    hardwareRequirements: {
      min: {
        ramMB: 4096,
        apis: [
          "dx9",
        ],
        storageMB: 4096,
        cpuText: "Dual-core CPU",
        gpuText: "DirectX 9/11 GPU",
        cpuTier: "low",
        gpuTier: "entry",
        notes: "Windows 10 · for client",
      },
      recommended: {
        ramMB: 8192,
        cpuText: "Quad-core",
        gpuText: "Dedicated GPU",
        cpuTier: "mid",
        gpuTier: "entry",
        notes: "Windows 10/11 · SSD",
      },
      provenance: {
        source: "unverified",
        enteredBy: "free-text-parser",
      },
    },
    serverName: "Project Quarm",
    features: ["Multiplayer", "PvE", "Singleplayer"],
    tags: ["Private Server", "Classic", "EQ"],
    aliases: ["Quarm"],
    faq: [
      {
        q: "Why do I need a TAKP forum account for Quarm?",
        a: "Project Quarm uses the Al`Kabor Project (TAKP) account and login systems. Your game login is created under Game Accounts on the TAKP forums after you register a forum account.",
      },
      {
        q: "Can I create more than one forum account?",
        a: "No. Create only one TAKP forum account. You may create multiple game accounts under that single forum account (up to the TAKP limits). Extra forum accounts can be deleted and lock you out of linked game accounts.",
      },
      {
        q: "I get error 1001 / cannot log in — what did I miss?",
        a: "You likely only made a forum account. Open Game Accounts on the TAKP forums and create a Login Server Account, then use that game username/password in eqgame.exe.",
      },
      {
        q: "Is installing in PlayBound enough to play Quarm?",
        a: "No. After the base client installs you must extract the latest patch from Quarm Discord #server-files into the install folder, then log in with your TAKP game account.",
      },
      {
        q: "Where do Quarm player counts on PlayBound come from?",
        a: "Live Playing Now for Quarm uses the concurrent player count shown on the public EQEmulator server list for “Project Quarm” (not TAKP zone population). Numbers refresh periodically and can lag a few minutes.",
      },
    ],
    verificationLevel: "community_verified",
    verificationNote:
      "Auto-installs the public TAKP v2.2 zip; Quarm patches and accounts remain on Quarm/TAKP official channels.",
  },
  {
    gameSlug: "everquest",
    slug: "project-99",
    name: "Project 1999",
    shortDescription:
      "Classic EverQuest recreation circa late 1990s / early Velious. Requires your own Titanium client.",
    description:
      "Project 1999 recreates classic EverQuest eras on community servers. PlayBound cannot ship Titanium — you provide a legal EverQuest Titanium install, then PlayBound copies it, overlays the public P99Files zip, and launches with patchme.\n\nYou also need a Project 1999 forum account and a login-server account before the client will authenticate. P99 is not affiliated with Daybreak.",
    type: "community",
    status: "active",
    visibility: "public",
    sortOrder: 30,
    links: {
      website: "https://www.project1999.com/",
      wiki: "https://wiki.project1999.com/",
      forum: "https://www.project1999.com/forums/",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "locate-then-zip",
        requiresBaseDir: true,
        overlayUrl: "https://www.project1999.com/files/P99FilesV61.zip",
        overlayFileName: "P99FilesV61.zip",
        versionLabel: "p99files-v61",
        exeHint: "eqgame",
        connectArgs: ["patchme"],
        note:
          "PlayBound never ships Titanium. Installing here copies your legal Titanium folder and merges P99Files, then Play launches with patchme.",
        steps: [
          {
            platform: "all",
            text: "Own a legal EverQuest Titanium client (discs/ISO/existing install). Install Titanium somewhere clean if needed, and do not Daybreak-live-patch that folder before using it with P99.",
          },
          {
            platform: "all",
            text: "Register on the Project 1999 forums (https://www.project1999.com/forums/), confirm your email, then create a login-server (game) account. That game username/password is what you type in the client.",
          },
          {
            platform: "windows",
            text: "Click Install with PlayBound and select the folder that contains your Titanium eqgame.exe. PlayBound copies that tree into Games/everquest/project-99 (your original folder is left untouched).",
          },
          {
            platform: "windows",
            text: "PlayBound downloads and merges the public P99Files zip into the copy. Wait until status says install complete.",
          },
          {
            platform: "windows",
            text: "Click Play. PlayBound runs eqgame.exe with the patchme argument (required). Log in with your P99 login-server account and pick a Project 1999 server (for example Green).",
          },
        ],
      },
    },
    requirements: {
      notes:
        "Requires (1) a legal Titanium client folder with eqgame.exe and (2) a Project 1999 forum account plus linked login-server account. PlayBound does not redistribute Titanium.",
      min: "Windows 10 · Dual-core CPU · 4 GB RAM · DirectX 9 GPU · Titanium install + ~6 GB free",
      recommended: "Windows 10/11 · Quad-core · 8 GB RAM · Dedicated GPU · SSD",
    },
    hardwareRequirements: {
      min: {
        ramMB: 4096,
        apis: [
          "dx9",
        ],
        storageMB: 6144,
        cpuText: "Dual-core CPU",
        gpuText: "DirectX 9 GPU",
        cpuTier: "low",
        gpuTier: "entry",
        notes: "Windows 10 · Titanium install +",
      },
      recommended: {
        ramMB: 8192,
        cpuText: "Quad-core",
        gpuText: "Dedicated GPU",
        cpuTier: "mid",
        gpuTier: "entry",
        notes: "Windows 10/11 · SSD",
      },
      provenance: {
        source: "unverified",
        enteredBy: "free-text-parser",
      },
    },
    serverName: "Project 1999",
    features: ["Multiplayer", "PvE", "PvP", "Singleplayer"],
    tags: ["Private Server", "Classic", "EQ"],
    aliases: ["P99", "Project1999"],
    faq: [
      {
        q: "Do I need a Project 1999 forum account?",
        a: "Yes. Register on the Project 1999 forums, confirm your email, then create a login-server account. Use the login-server account credentials in the game client — not Live Daybreak credentials.",
      },
      {
        q: "Where do I get Titanium?",
        a: "From a legal EverQuest Titanium copy you already own (discs/ISO/prior install). PlayBound will not download or host Titanium; the installer only asks you to locate your existing folder.",
      },
      {
        q: "Why does PlayBound launch with patchme?",
        a: "Titanium must be started with the patchme argument for P99. PlayBound stores that automatically so Play runs eqgame.exe patchme for you.",
      },
      {
        q: "Will installing P99 change my original Titanium folder?",
        a: "No. PlayBound copies Titanium into Games/everquest/project-99 and merges P99Files there. Your source Titanium install stays as you left it.",
      },
      {
        q: "Where do Project 1999 player counts on PlayBound come from?",
        a: "Playing Now for P99 sums the concurrent counts for Project 1999 Green, Blue, and Red from the public EQEmulator server list. Each realm also appears as its own row in the EverQuest server browser.",
      },
    ],
    verificationLevel: "community_verified",
    verificationNote: "Locate-Titanium + public P99Files overlay; Titanium itself is never redistributed.",
  },
  {
    gameSlug: "star-wars-galaxies",
    slug: "swgemu-finalizer",
    name: "SWGEmu: Finalizer (Pre-CU Classic)",
    shortDescription: "The definitive 2003–2004 Pre-Combat Upgrade classic 14.1 experience.",
    description:
      "SWGEmu Finalizer faithfully recreates the original 2003 Star Wars Galaxies 14.1 experience: 32 skill-based professions, deep non-combat crafting economies, player-founded planetary cities, and classic bounty hunting.",
    type: "community",
    sortOrder: 10,
    isDefault: true,
    links: {
      website: "https://www.swgemu.com/",
      discord: "https://discord.gg/swgemu",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "locate-then-zip",
        requiresBaseDir: true,
        url: "https://www.swgemu.com",
        note: "Requires original SWG 14.1 game data files, then updates with SWGEmu Launchpad.",
      },
    },
    serverName: "Finalizer",
    features: ["Multiplayer", "MMORPG", "Pre-CU 14.1", "Player Cities", "32 Professions"],
    tags: ["Pre-CU", "Classic", "Sandbox", "SWGEmu"],
    aliases: ["SWGEmu", "Finalizer", "SWG Classic"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "star-wars-galaxies",
    slug: "legends",
    name: "SWG Legends (NGE + Jump to Lightspeed)",
    shortDescription: "Post-NGE era with full space dogfights, Bespin, and high-level Heroics.",
    description:
      "SWG Legends continues the New Game Experience era featuring complete space combat in Jump to Lightspeed, player-piloted gunships, custom Bespin and Mandalore content, and endgame Heroic instances.",
    type: "community",
    sortOrder: 20,
    isDefault: false,
    links: {
      website: "https://www.swglegends.com/",
      discord: "https://discord.gg/swglegends",
    },
    installMethod: "external_installer",
    installConfig: {
      external_installer: {
        url: "https://www.swglegends.com/",
        instructions: "Download the SWG Legends Launcher from swglegends.com and point it to your SWG directory.",
      },
    },
    serverName: "Legends",
    features: ["Multiplayer", "NGE", "Jump to Lightspeed", "Space Combat", "Heroic Instances"],
    tags: ["NGE", "Space", "Legends", "Bespin"],
    aliases: ["Legends", "SWG Legends NGE"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "star-wars-galaxies",
    slug: "restoration",
    name: "SWG Restoration 3 (Combat Upgrade Hybrid)",
    shortDescription: "Custom hybrid ruleset blending Combat Upgrade and active space warfare.",
    description:
      "SWG Restoration 3 combines the depth of classic Pre-CU profession crafting with enhanced Combat Upgrade (CU) combat balance, active ground-to-space faction warfare, and modern client visual upgrades.",
    type: "community",
    sortOrder: 30,
    isDefault: false,
    links: {
      website: "https://swgrestoration.com/",
      discord: "https://discord.gg/swgrestoration",
    },
    installMethod: "external_installer",
    installConfig: {
      external_installer: {
        url: "https://swgrestoration.com/",
        instructions: "Download the Restoration 3 launcher from swgrestoration.com.",
      },
    },
    serverName: "Restoration",
    features: ["Multiplayer", "Combat Upgrade", "Custom Progression", "Space Combat"],
    tags: ["CU", "Restoration", "Hybrid"],
    aliases: ["Restoration", "SWG Restoration 3"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "star-wars-galaxies",
    slug: "infinity",
    name: "SWG Infinity (Enhanced Pre-CU)",
    shortDescription: "Enhanced Pre-CU galaxy with custom quality-of-life systems.",
    description:
      "SWG Infinity offers a Pre-CU 14.1 foundation enhanced with unique custom planetary events, quality-of-life buff terminals, expanded vehicle selections, and active PvP battlefields.",
    type: "community",
    sortOrder: 40,
    isDefault: false,
    links: {
      website: "https://www.swginfinity.com/",
      discord: "https://discord.gg/swginfinity",
    },
    installMethod: "external_installer",
    installConfig: {
      external_installer: {
        url: "https://www.swginfinity.com/",
        instructions: "Download the Infinity launcher from swginfinity.com.",
      },
    },
    serverName: "Infinity",
    features: ["Multiplayer", "Pre-CU QoL", "PvP Battlefields", "Custom Content"],
    tags: ["SWGemu", "Infinity", "Pre-CU"],
    aliases: ["Infinity", "SWG Infinity"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "freedoom",
    slug: "gzdoom",
    name: "Freedoom + GZDoom (Singleplayer)",
    shortDescription: "Modern OpenGL/Vulkan source port with dynamic lighting and mouselook.",
    description:
      "The recommended way to experience Freedoom: Phase 1, Phase 2, and FreeDM in singleplayer. Bundled with GZDoom for uncapped framerates, widescreen 4K resolutions, ambient lighting, and controller support.",
    // The default Freedoom install is the regular single-player game. Parties
    // pick the Zandronum edition explicitly (it is the only client/server one).
    type: "community",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://freedoom.github.io",
      github: "https://github.com/freedoom/freedoom",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "ZDoom/gzdoom",
        assetPattern: "gzdoom-.*-windows\\.zip$",
        exeHint: "gzdoom",
        overlayUrl: "https://github.com/freedoom/freedoom/releases/download/v0.13.0/freedoom-0.13.0.zip",
        overlayFileName: "freedoom-0.13.0.zip",
        note: "Bundles GZDoom engine with Freedoom Phase 1 & 2 game assets.",
      },
    },
    features: ["Singleplayer", "Deathmatch", "Mod Support", "Controller Support", "OpenGL / Vulkan"],
    tags: ["Boomer Shooter", "Retro FPS", "GZDoom", "Open Source", "Controller Support"],
    aliases: ["Freedoom GZDoom", "Freedoom Official"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "freedoom",
    slug: "zandronum",
    name: "Freedoom + Zandronum (Multiplayer)",
    shortDescription: "Leading multiplayer Doom engine supporting up to 64 players with client/server netcode, co-op, survival, and deathmatch.",
    description:
      "Zandronum brings robust client/server multiplayer netcode to Freedoom, supporting up to 64 players with minimal lag, spectator modes, and built-in voting. Perfect for online parties playing co-op campaigns, survival waves, capture the flag, invasion, and classic deathmatch.\n\nPre-configured with Freedoom Phase 1, Phase 2, and FreeDM IWADs, native controller/gamepad support, uncapped framerates, and instant PlayBound party connect.",
    type: "community",
    isDefault: false,
    sortOrder: 15,
    links: {
      website: "https://zandronum.com/",
      wiki: "https://wiki.zandronum.com/",
      forum: "https://zandronum.com/forum/",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-zip",
        url: "https://zandronum.com/downloads/zandronum3.2.1-win64-base.zip",
        fileName: "zandronum3.2.1-win64-base.zip",
        exeHint: "zandronum",
        overlayUrl: "https://github.com/freedoom/freedoom/releases/download/v0.13.0/freedoom-0.13.0.zip",
        overlayFileName: "freedoom-0.13.0.zip",
        knownExePaths: [
          "%LOCALAPPDATA%\\Zandronum\\zandronum.exe",
          "%PROGRAMFILES%\\Zandronum\\zandronum.exe",
          "%PROGRAMFILES(X86)%\\Zandronum\\zandronum.exe",
          "~/PlayBound/Games/freedoom/zandronum/zandronum.exe",
          "~/PlayBound/Games/freedoom/zandronum.exe",
        ],
        connectArgs: ["+connect", "{host}:{port}"],
        note: "Bundles Zandronum 3.2.1 64-bit multiplayer engine with official Freedoom IWADs.",
      },
    },
    features: [
      "Multiplayer",
      "Co-op",
      "Deathmatch",
      "Capture The Flag",
      "Survival Mode",
      "Invasion Mode",
      "Up to 64 Players",
      "Controller Support",
      "Client / Server Netcode",
      "OpenGL / Software",
    ],
    tags: ["Multiplayer", "Co-op", "PvP", "Retro FPS", "Zandronum", "Boomer Shooter", "Controller Support"],
    aliases: ["Freedoom Zandronum", "Zandronum", "Freedoom Multiplayer"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "freedoom",
    slug: "dsda-doom",
    name: "Freedoom + DSDA-Doom (Speedrunning)",
    shortDescription: "Strict vanilla-compatible speedrunning engine with demo recording.",
    description:
      "For competitive speedrunners and classic purists. DSDA-Doom provides cycle-accurate Doom compatibility, advanced demo analysis tools, and strict vanilla physics.",
    type: "community",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://github.com/kraflab/dsda-doom",
      github: "https://github.com/kraflab/dsda-doom",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "kraflab/dsda-doom",
        assetPattern: "dsda-doom-.*-win64\\.zip$",
        exeHint: "dsda-doom",
        overlayUrl: "https://github.com/freedoom/freedoom/releases/download/v0.13.0/freedoom-0.13.0.zip",
        overlayFileName: "freedoom-0.13.0.zip",
        note: "Bundles DSDA-Doom speedrunning engine with Freedoom IWADs.",
      },
    },
    features: ["Singleplayer", "Demo Recording", "Speedrunning", "Vanilla Physics"],
    tags: ["DSDA", "Speedrunning", "Vanilla"],
    aliases: ["Freedoom DSDA"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "world-of-sea-battle",
    slug: "official",
    name: "Official Standalone Launcher (Default)",
    shortDescription: "Official direct launcher edition with auto-updates and dedicated server browser.",
    description:
      "The official PC client for World of Sea Battle. Includes direct launcher updates, high-resolution textures, and full guild fleet synchronization.",
    type: "official",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://www.worldofseabattle.com",
      discord: "https://discord.gg/worldofseabattle",
    },
    installMethod: "official_download",
    installConfig: {
      official_download: {
        url: "https://installer.launcher.xsolla.com/xlauncher-builds/xsolla-launcher-update/786ad960-bdf8-464a-94ff-1c326c963292/bin/installer.exe",
        fileName: "WorldOfSeaBattle-Setup.exe",
        sizeMB: 45,
      },
    },
    features: ["Multiplayer", "MMORPG", "Open World", "Trade Economy", "PvP Battles"],
    tags: ["Naval", "Pirates", "MMO", "Standalone"],
    aliases: ["WOSB Standalone", "World of Sea Battle Launcher"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "world-of-sea-battle",
    slug: "steam",
    name: "Steam Edition",
    shortDescription: "Official Steam release with Steam Deck support and Steam Wallet integration.",
    description:
      "Play World of Sea Battle via Steam with seamless cloud synchronization, Steam Community hubs, and Steam Deck verification.",
    type: "official",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://www.worldofseabattle.com",
      discord: "https://discord.gg/worldofseabattle",
    },
    installMethod: "steam",
    installConfig: {
      steam: {
        appId: "2579170",
      },
    },
    features: ["Multiplayer", "MMORPG", "Steam Integration", "Steam Deck"],
    tags: ["Naval", "Steam", "MMO"],
    aliases: ["WOSB Steam", "World of Sea Battle Steam"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "old-school-runescape",
    slug: "runelite",
    name: "RuneLite Enhanced Client (Default)",
    shortDescription: "The premier open-source client with 117 HD graphics, quest helpers, and plugins.",
    description:
      "RuneLite is the officially approved, community-built client for Old School RuneScape. Features the 117 HD graphics plugin, GPU rendering, tile indicators, quest helper guides, and an enormous plugin hub.",
    type: "community",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://runelite.net/",
      github: "https://github.com/runelite/runelite",
      discord: "https://discord.gg/runelite",
    },
    installMethod: "official_download",
    installConfig: {
      official_download: {
        url: "https://github.com/runelite/launcher/releases/download/2.7.3/RuneLiteSetup.exe",
        fileName: "RuneLiteSetup.exe",
        sizeMB: 35,
      },
    },
    features: ["Multiplayer", "117 HD Graphics", "Plugin Hub", "Quest Helper", "GPU Rendering"],
    tags: ["OSRS", "RuneLite", "Open Source", "HD"],
    aliases: ["RuneLite", "OSRS RuneLite"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "old-school-runescape",
    slug: "official",
    name: "Official Jagex Launcher Edition",
    shortDescription: "Official Jagex account launcher with instant 1-click RuneLite switching.",
    description:
      "The official launcher managed by Jagex. Supports multi-character Jagex accounts, automatic game updates, and official client launches.",
    type: "official",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://www.jagex.com/launcher",
    },
    installMethod: "official_download",
    installConfig: {
      official_download: {
        url: "https://www.jagex.com/launcher",
        fileName: "JagexLauncherInstaller.exe",
        sizeMB: 25,
      },
    },
    features: ["Multiplayer", "Official Launcher", "Jagex Account", "Auto Updates"],
    tags: ["Jagex", "Official", "OSRS"],
    aliases: ["Jagex Launcher OSRS"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "old-school-runescape",
    slug: "steam",
    name: "Steam Edition",
    shortDescription: "Official Steam client with Steam achievements and Steam Deck verification.",
    description:
      "Play Old School RuneScape directly through Steam with full Steam achievements, trading cards, and Steam Deck verification.",
    type: "official",
    isDefault: false,
    sortOrder: 30,
    links: {
      website: "https://oldschool.runescape.com",
    },
    installMethod: "steam",
    installConfig: {
      steam: {
        appId: "1343370",
      },
    },
    features: ["Multiplayer", "Steam Achievements", "Steam Deck", "Trading Cards"],
    tags: ["Steam", "OSRS", "MMORPG"],
    aliases: ["OSRS Steam"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "swtor",
    slug: "official",
    name: "Steam Edition (Default)",
    shortDescription: "Official Steam release with automatic updates and Steam Deck support.",
    description:
      "The official Steam client for Star Wars: The Old Republic. Includes 64-bit client optimization, DirectX 11, and seamless Steam Wallet integration.",
    type: "official",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://www.swtor.com",
      discord: "https://discord.gg/swtor",
    },
    installMethod: "steam",
    installConfig: {
      steam: {
        appId: "1286830",
      },
    },
    features: ["Multiplayer", "MMORPG", "64-bit Client", "Steam Integration", "Steam Deck"],
    tags: ["Star Wars", "BioWare", "Steam", "MMO"],
    aliases: ["SWTOR Steam"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "swtor",
    slug: "standalone",
    name: "Official Standalone Launcher Edition",
    shortDescription: "Direct PC installer managed by Broadsword and Electronic Arts.",
    description:
      "Direct standalone installer for SWTOR with integrated BitRaider streaming support and direct account portal integration.",
    type: "official",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://www.swtor.com",
    },
    installMethod: "official_download",
    installConfig: {
      official_download: {
        url: "https://www.swtor.com",
        fileName: "SWTOR_setup.exe",
        sizeMB: 50,
      },
    },
    features: ["Multiplayer", "MMORPG", "Standalone Client"],
    tags: ["Star Wars", "Standalone", "MMO"],
    aliases: ["SWTOR Standalone", "SWTOR Direct"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "dune-legacy",
    slug: "modern-engine",
    name: "Dune Legacy Modern Engine (Default)",
    shortDescription: "Open-source 64-bit engine with drag-box selection, HD zoom, and multiplayer.",
    description:
      "Modernized open-source client for Dune II: Battle for Arrakis. Includes drag-box multi-unit selection, right-click move/attack orders, high-res widescreen graphics, and online multiplayer.",
    type: "official",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://dunelegacy.sourceforge.net/",
      github: "https://github.com/henricj/dunelegacy",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        /*
         * The henricj GitHub zip is engine-only (~3 MB) and does not ship the
         * Dune II PAK assets. Campaign and multiplayer then fail with "need
         * Dune 2 data files" after a long boot — while a SourceForge install
         * (which bundles PAKs) still works from Library Play if that exe was
         * located separately. Use the official Windows installer that includes
         * the assets, matching the live catalog recipe.
         */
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
        note: "Official standalone Windows installer with bundled Dune II PAK assets — no separate base-game purchase. Do not use the GitHub engine-only zip.",
      },
    },
    features: ["Singleplayer", "Multiplayer", "Mod Support", "Modern Controls", "High Resolution"],
    tags: ["RTS", "Classic", "Dune", "Open Source"],
    aliases: ["Dune Legacy Default"],
    verificationLevel: "playbound_verified",
    verificationNote: "SourceForge Windows installer includes PAK data; GitHub zip alone does not.",
  },
  {
    gameSlug: "dune-legacy",
    slug: "recommended-setup",
    name: "Dune Legacy (recommended setup)",
    shortDescription: "Same official Windows package as Modern Engine (bundled Dune II PAKs).",
    description:
      "PlayBound's labeled edition of Dune Legacy. Installs the official SourceForge Windows package that includes Dune II PAK assets — identical recipe to Modern Engine. Do not use the henricj GitHub engine-only zip.",
    type: "enhanced",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://dunelegacy.sourceforge.net/",
      github: "https://github.com/henricj/dunelegacy",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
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
        note: "Official standalone Windows installer with bundled Dune II PAK assets — no separate base-game purchase. Do not use the GitHub engine-only zip.",
      },
    },
    features: ["Singleplayer", "Multiplayer", "Mod Support", "Modern Controls", "High Resolution"],
    tags: ["RTS", "Classic", "Dune", "Open Source"],
    aliases: ["Dune Legacy PlayBound"],
    verificationLevel: "playbound_verified",
    verificationNote: "Same SourceForge installer as modern-engine; fixes the stale 0.99.4 404 URL.",
  },
  {
    gameSlug: "mrboom",
    slug: "standalone",
    name: "Mr. Boom (Portable Standalone Edition)",
    shortDescription: "Portable DRM-free open-source build for PC with zero install footprint.",
    description:
      "The lightweight standalone open-source release of Mr. Boom. Provides instant portable 8-player party action with native gamepad support and zero installation dependencies.\n\nNo longer downloadable: the author's host stopped serving this build, and upstream now publishes source only. Install the RetroArch edition instead — same game, from the libretro core that is still maintained.",
    type: "official",
    /*
     * Archived because the download is gone, not because the edition was
     * retired on purpose. mrboom.mumble.info answers every request with 421 —
     * the parent domain is alive but this vhost has been removed — which is
     * what the catalog version probe reports as "broken — HTTP 421". Kept
     * listed rather than deleted so the history is visible, but it can no
     * longer be the default install route.
     */
    status: "archived",
    visibility: "public",
    isDefault: false,
    sortOrder: 30,
    links: {
      website: "http://mrboom.mumble.info/",
      github: "https://github.com/Javanaise/mrboom-libretro",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-zip",
        url: "http://mrboom.mumble.info/",
        fileName: "mrboom_win64.zip",
        exeHint: "mrboom",
        note: "Standalone open-source portable 8-player Bomberman package.",
      },
    },
    requirements: {
      min: "1.0 GHz CPU / 512 MB RAM / DirectX 9.0c GPU / 100 MB storage",
      recommended: "Dual-Core 2.0 GHz / 2 GB RAM / USB Gamepads",
    },
    features: ["Multiplayer", "Local Co-Op", "Portable", "DRM-Free", "8-Player Support"],
    tags: ["Standalone", "Open Source", "Party", "Bomberman"],
    aliases: ["Mr. Boom Standalone", "Mr. Boom Portable"],
    version: "v5.5",
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "mrboom",
    slug: "steam",
    name: "Mr. Boom (Steam Edition)",
    shortDescription: "Official Steam release with cloud stats, automatic updates, and Steam Deck integration.",
    description:
      "The official Steam release of Mr. Boom. Supports 8 simultaneous controllers, netplay, AI bots, and full Steam Deck verification.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "http://mrboom.mumble.info/",
    },
    installMethod: "steam",
    installConfig: {
      steam: {
        appId: "1351050",
      },
    },
    requirements: {
      min: "1.0 GHz CPU / 512 MB RAM / DirectX 9.0c GPU / 100 MB storage",
      recommended: "Dual-Core 2.0 GHz / 2 GB RAM / USB Gamepads",
    },
    features: ["Multiplayer", "Local Co-Op", "AI Bots", "Controller Support", "Steam Deck"],
    tags: ["Bomberman", "Party", "Steam", "Retro"],
    aliases: ["Mr. Boom Steam"],
    version: "Steam Release",
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "medal-of-honor-allied-assault",
    slug: "openmohaa",
    name: "OpenMOHAA Modern Engine (Default)",
    shortDescription: "Modern 64-bit id Tech 3 engine with widescreen 4K and raw input.",
    description:
      "The recommended modern engine for Medal of Honor: Allied Assault. Brings 64-bit performance, widescreen resolutions, modern raw mouse input, and full singleplayer/multiplayer compatibility.",
    type: "official",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://openmohaa.org",
      github: "https://github.com/openmoh/openmohaa",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "locate-then-zip",
        // openmohaa/openmohaa 404s — the project lives under the openmoh org.
        repo: "openmoh/openmohaa",
        /*
         * Upstream names these "windows-x64", not "win64", so the old pattern
         * matched nothing even once the repo was right. Anchored to .zip so the
         * -pdb.zip symbol bundle and the .msi installer are both skipped.
         */
        assetPattern: "openmohaa-.*-windows-x64\\.zip$",
        exeHint: "openmohaa",
        note: "Requires base MOHAA game assets (Main/pak*.pk3), then overlays modern 64-bit OpenMOHAA binaries.",
      },
    },
    features: ["Singleplayer", "Multiplayer", "64-bit Engine", "Widescreen Support", "Raw Input", "Controller Support"],
    tags: ["WWII", "Shooter", "Open Source", "Classic"],
    aliases: ["OpenMOHAA Default"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "microsoft-allegiance",
    slug: "freeallegiance",
    name: "FreeAllegiance Standalone Client (Default)",
    shortDescription: "Official standalone community client maintained by FreeAllegiance with custom texture options.",
    description:
      "The definitive standalone release of Microsoft Allegiance maintained by the FreeAllegiance community. Includes modern wide-aspect cockpit resolutions, integrated server browser, squad tournament tools, and zero DRM.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://www.freeallegiance.org/",
      discord: "https://discord.gg/freeallegiance",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-installer",
        url: "https://www.freeallegiance.org/download/Allegiance_Setup.exe",
        fileName: "Allegiance_Setup.exe",
        exeHint: "Allegiance",
        note: "Official FreeAllegiance standalone installer.",
      },
    },
    requirements: {
      min: "Dual-Core 2.0 GHz / 2 GB RAM / DirectX 9.0c GPU / 2 GB storage",
      recommended: "Quad-Core CPU / 4 GB RAM / Dedicated GPU / Flight Joystick / HOTAS",
    },
    features: ["Multiplayer", "RTS Commander Mode", "Space Flight Sim", "Dedicated Servers", "Voice Chat", "Joystick Support"],
    tags: ["Space Sim", "RTS", "Open Source"],
    aliases: ["FreeAllegiance Standalone", "Allegiance Direct"],
    version: "v1.4",
    verificationLevel: "playbound_verified",
    faq: [
      {
        q: "Does this connect to the same multiplayer servers as Steam?",
        a: "Yes! Both the standalone client and Steam edition connect to the same central FreeAllegiance server lobby and match servers.",
      },
    ],
  },
  {
    gameSlug: "microsoft-allegiance",
    slug: "steam",
    name: "Microsoft Allegiance (Steam Edition)",
    shortDescription: "Official Steam release with automatic updates and community server browser integration.",
    description:
      "Play Microsoft Allegiance via Steam with automatic updates, server browser integration, and full flight joystick/HOTAS support.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://www.freeallegiance.org/",
      discord: "https://discord.gg/freeallegiance",
    },
    installMethod: "steam",
    installConfig: {
      steam: {
        appId: "700480",
      },
    },
    requirements: {
      min: "Dual-Core 2.0 GHz / 2 GB RAM / DirectX 9.0c GPU / 2 GB storage",
      recommended: "Quad-Core CPU / 4 GB RAM / Dedicated GPU / Flight Joystick / HOTAS",
    },
    features: ["Multiplayer", "RTS Commander Mode", "Space Flight Sim", "Dedicated Servers", "Voice Chat"],
    tags: ["Space Sim", "RTS", "Steam", "Open Source"],
    aliases: ["Allegiance Steam", "FreeAllegiance Steam"],
    version: "Steam Release",
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "holocure",
    slug: "multiplayer-mod",
    name: "HoloCure: Multiplayer (Experimental)",
    shortDescription:
      "Online co-op for HoloCure over a shared PlayBound Connect network. No Steam, no port forwarding, no Hamachi to set up yourself. Experimental — expect occasional crashes; stagger level-up weapon picks when possible.",
    description:
      "Adds PippleCultist's HoloCure Multiplayer Mod to HoloCure — Save the Fans!, so you can run stages co-op with friends. PlayBound installs the Aurie mod loader and the mod for you in one click.\n\nThe mod plays over LAN: one player hosts a session and everyone else finds it on the same network. PlayBound Connect supplies that network. Click Join Game in a party and Connect puts every member on one shared segment, then points HoloCure at it, so a LAN session works across the internet without you configuring anything. In game it is Play → Multiplayer → use the saved network adapter, then Host LAN Session for the leader and Join LAN Session for everyone else.\n\nThis is experimental community software, not an official HoloCure feature. The mod's author notes it may have occasional crashes since a lot is modified in the game to get networking working. Known rough edges: controller navigation can fail in some multiplayer menus (use mouse/keyboard for lobby and level-up picks if the pad stops responding); simultaneous weapon upgrades have historically crashed the host — PlayBound ships a patched multiplayer DLL when available, and staggering level-ups still helps. Your saves remain completely safe in %LOCALAPPDATA%\\HoloCure and you can switch to unmodded vanilla HoloCure at any time.",
    type: "community",
    // Deliberately NOT the default. The mod is self-described as crash-prone,
    // so the vanilla edition stays the one-click path for anyone who just
    // wants to play HoloCure, and this is strictly opt-in.
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://kay-yu.itch.io/holocure",
      wiki: "https://holocure.wiki.gg/",
      // Was https://github.com/Kay-Yu-Mods/HoloCure-Multiplayer, which does not
      // exist (404). The real multiplayer mod is PippleCultist's, below.
      github: "https://github.com/PippleCultist/HoloCureMultiplayerMod",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        /*
         * Our own mirror, not itch.io.
         *
         * The itch path was a page scrape for `data-upload_id`, a POST for a
         * signed URL, then a download — and itch began returning 403 on that
         * last step, which failed every install with no fallback. The scrape
         * was always going to break; it depends on markup itch never promised
         * us. This is the same 0.7 build (5/7/2025), checksummed.
         */
        kind: "direct-zip",
        url: "https://mirror.playbound.club/launcher-packages/games/holocure/1787200318272-HoloCure.zip",
        /*
         * Checksum lives on the Artifact record, not here.
         *
         * The launcher verifies against `resolved.artifact.sha256` from
         * /api/downloads — its one call site never passes an expected digest
         * from the recipe — so a sha256 in this object would be silently
         * ignored, which is worse than none. For this build it is
         * e304d2a92e6e65b32f829f943448096c874977d55b5dbf2cea8fc808d9330f4c
         * (226 MB); put it on the artifact so both the launcher download and
         * the VPS archive transfer check it.
         */
        versionLabel: "0.7.1746645739",
        fileName: "HoloCure.zip",
        exeHint: "HoloCure|holocure",
        knownExePaths: [
          "%LOCALAPPDATA%\\HoloCure\\HoloCure.exe",
          "%PROGRAMFILES%\\HoloCure\\HoloCure.exe",
          "%PROGRAMFILES(X86)%\\Steam\\steamapps\\common\\HoloCure\\HoloCure.exe",
          "~/PlayBound/Games/holocure/HoloCure.exe",
          "~/.local/share/HoloCure/HoloCure.exe",
          "~/.steam/steam/steamapps/common/HoloCure/HoloCure.exe",
        ],
        note: "Downloads and extracts official HoloCure standalone build and configures PlayBound multiplayer automatically in 1 click.",
        // Layout is upstream's and is not negotiable — Aurie only loads DLLs
        // from mods/Aurie, and the mod only finds emotes at
        // MultiplayerMod/Emotes with no folder in between.
        modLoader: {
          kind: "aurie",
          testedGameVersion: "0.7.1746645739",
          files: [
            {
              url: "https://github.com/AurieFramework/Aurie/releases/download/v2.0.2/AurieCore.dll",
              fileName: "AurieCore.dll",
              dest: "mods/Native",
            },
            {
              /*
               * YYToolkit — the GameMaker interface every one of the mods below
               * asks Aurie for.
               *
               * mods/Aurie, NOT mods/Native, even though it is a framework
               * rather than a mod. Native modules are mapped raw at process
               * attach and never run the Aurie module lifecycle, so a
               * mods/Native YYToolkit loads and then registers nothing: the
               * three mods below fail MdpMapImage with AURIE_EXTERNAL_ERROR
               * (their imports resolve against YYToolkit), Aurie logs
               * "Failed to get YYTK interface", and CallbackManagerMod is
               * purged with AURIE_MODULE_DEPENDENCY_NOT_RESOLVED. From
               * mods/Aurie it exports YYTK_ZeusPrivate and YYTK_ZeusMain and
               * all three mods map clean. Verified against aurie.log on a real
               * install, both ways.
               *
               * v5 specifically: HoloCureMultiplayerMod v1.4.1's notes say
               * "Updated for YYTK v5 (WARNING: May become incompatible with
               * previous versions of YYTK)". v5.0.0c is flagged prerelease
               * upstream but is the only v5 published, so pinning it is
               * deliberate rather than an oversight. x64 to match AurieCore.dll
               * above — the -x86 builds pair with AurieCore-x86.dll.
               */
              url: "https://github.com/AurieFramework/YYToolkit/releases/download/v5.0.0c/YYToolkit.dll",
              fileName: "YYToolkit.dll",
              dest: "mods/Aurie",
            },
            {
              url: "https://github.com/AurieFramework/Aurie/releases/download/v2.0.2/AuriePatcher.exe",
              fileName: "AuriePatcher.exe",
              dest: "mods",
            },
            {
              /*
               * Upstream v1.4.1 until PlayBound builds/uploads
               * HolocureMultiplayerMod-1.4.2-playbound.1.dll (see
               * holocure-multiplayer-mod/PLAYBOUND_PATCHES.md). When that
               * artifact is live, switch `url` to the mirror and set
               * version to "1.4.2-playbound.1" so ensureEditionMods replaces
               * existing installs via the .pbversion marker.
               */
              url: "https://github.com/PippleCultist/HoloCureMultiplayerMod/releases/download/v1.4.1/HolocureMultiplayerMod.dll",
              fileName: "HolocureMultiplayerMod.dll",
              dest: "mods/Aurie",
              version: "1.4.1",
            },
            {
              url: "https://github.com/PippleCultist/HoloCureMultiplayerMod/releases/download/v1.4.1/HoloCureMenuMod.dll",
              fileName: "HoloCureMenuMod.dll",
              dest: "mods/Aurie",
            },
            {
              url: "https://github.com/PippleCultist/HoloCureMultiplayerMod/releases/download/v1.4.1/CallbackManagerMod.dll",
              fileName: "CallbackManagerMod.dll",
              dest: "mods/Aurie",
            },
            {
              url: "https://github.com/PippleCultist/HoloCureMultiplayerMod/releases/download/v1.4.1/Emotes.zip",
              fileName: "Emotes.zip",
              dest: "MultiplayerMod",
              extract: true,
              extractedMarker: "Emotes",
            },
          ],
          patcherFileName: "AuriePatcher.exe",
          patcherDest: "mods",
          nativeDllFileName: "AurieCore.dll",
          nativeDllDest: "mods/Native",
        },
      },
    },
    features: [
      "Multiplayer",
      "Sandbox Mode",
      "Character Expansions",
      "Discord Rich Presence",
      "Verified Mod Pack",
      "Automatic Updates",
      "PlayBound Integration",
      "Controller Support",
      "Steam Deck Playable",
    ],
    tags: [
      "Co-op",
      "Sandbox",
      "Custom Characters",
      "Verified Mods",
      "PlayBound Edition",
    ],
    aliases: ["HoloCure PlayBound", "HoloCure Multiplayer", "HoloCure Enhanced"],
    verificationLevel: "playbound_verified",
    branding: {
      // HoloCure's official Steam capsule. The multiplayer mod has no artwork of
      // its own, and the earlier "PlayBound Edition" banner was not real art.
      heroImage: "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/2420510/capsule_616x353.jpg",
      screenshots: [
        "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/2420510/ss_0b4a50d12f737a522960ba3b3229546f536ff57f.1920x1080.jpg",
        "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/2420510/ss_a393d743965dc088d53d97c493ee6728d74b384d.1920x1080.jpg",
      ],
    },
    faq: [
      {
        q: "What is included in the HoloCure PlayBound Edition?",
        a: "One-click install of PippleCultist's multiplayer mod (Aurie + YYToolkit + HolocureMultiplayerMod + MenuMod + CallbackManager + emotes) over PlayBound Connect virtual LAN. Sandbox / character-expansion packs listed in older copy are not part of this recipe unless you add them separately from Mods.",
      },
      {
        q: "Controller does not work in every multiplayer menu — why?",
        a: "Vanilla HoloCure has native pad support, but after Play → Multiplayer some lobby and level-up menus only partially accept the controller (a known mod limitation). Use mouse or keyboard for those screens; in-stage twin-stick play usually still works. Emotes: Y to open, right stick to select, A to confirm.",
      },
      {
        q: "The host crashed when we all upgraded weapons — is that PlayBound?",
        a: "That class of crash is inside the multiplayer mod's level-up sync (upstream issue #57), not PlayBound Connect. Prefer staggering weapon upgrades when you can. PlayBound ships a patched HolocureMultiplayerMod build when available; switch to Official Vanilla for stable single-player.",
      },
      {
        q: "Can I install these mods individually?",
        a: "Yes. Every mod included in the PlayBound Edition is also listed as an individual mod option in the Mods tab so you can enable, configure, or remove specific mods independently.",
      },
      {
        q: "Will this affect my existing HoloCure save files?",
        a: "No. HoloCure saves are stored separately in %LOCALAPPDATA%\\HoloCure (save_n.dat) and are never overwritten or deleted by PlayBound.",
      },
      {
        q: "Can I still play the vanilla single-player edition?",
        a: "Yes. The standard unmodded Official Edition remains available and can be launched or selected at any time.",
      },
    ],
  },
  {
    gameSlug: "holocure",
    slug: "official",
    name: "Official Vanilla Edition",
    shortDescription: "Standard unmodded HoloCure, straight from the official release.",
    description:
      "The original, pure single-player HoloCure experience directly from official distributions without modifications.",
    type: "official",
    status: "active",
    visibility: "public",
    // The default on purpose: the multiplayer edition is experimental
    // community software, so anyone who just wants to play HoloCure lands on
    // the unmodified game.
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://kay-yu.itch.io/holocure",
      wiki: "https://holocure.wiki.gg/",
    },
    // Asset hashes verified live against the Steam appdetails API for appid
    // 2420510. The previous two URLs both 404'd, which left this edition's
    // card with no cover at all — EditionCard falls back heroImage → logo →
    // game.coverImage, and a dead URL satisfies the first branch without
    // rendering. Re-check these if the card ever goes blank again.
    branding: {
      heroImage:
        "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/2420510/ss_0b4a50d12f737a522960ba3b3229546f536ff57f.1920x1080.jpg",
      screenshots: [
        "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/2420510/ss_0b4a50d12f737a522960ba3b3229546f536ff57f.1920x1080.jpg",
        "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/2420510/ss_a393d743965dc088d53d97c493ee6728d74b384d.1920x1080.jpg",
        "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/2420510/ss_f678c4dd81fd2c42b0682cba66317e6914bde75b.1920x1080.jpg",
      ],
    },
    /*
     * One click, same as the multiplayer edition.
     *
     * This was `official_download`, which sends the player to itch.io to fetch
     * and unpack the game themselves — a worse experience than the experimental
     * edition beside it, on the edition most people should be choosing. It is
     * the identical archive; the multiplayer edition is that plus a mod loader,
     * so there is no reason the plain one should be the harder install.
     */
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-zip",
        url: "https://mirror.playbound.club/launcher-packages/games/holocure/1787200318272-HoloCure.zip",
        versionLabel: "0.7.1746645739",
        fileName: "HoloCure.zip",
        exeHint: "HoloCure|holocure",
        knownExePaths: [
          "%LOCALAPPDATA%\\HoloCure\\HoloCure.exe",
          "%PROGRAMFILES%\\HoloCure\\HoloCure.exe",
          "%PROGRAMFILES(X86)%\\Steam\\steamapps\\common\\HoloCure\\HoloCure.exe",
          "~/PlayBound/Games/holocure/HoloCure.exe",
        ],
        note: "Downloads and extracts the official HoloCure standalone build in one click. No mods.",
      },
    },
    features: ["Singleplayer", "Controller Support", "Steam Deck Playable"],
    tags: ["Vanilla", "Official"],
    aliases: ["Vanilla", "Standard"],
    verificationLevel: "official",
  },
  {
    gameSlug: "freelancer",
    slug: "freelancer-hd-fluf",
    name: "Freelancer: HD Edition (FLUF Enhanced)",
    shortDescription:
      "HD overhaul, widescreen UI, 60+ FPS engine and the FLUF framework. Requires your own copy of Freelancer.",
    description:
      "The definitive modern way to experience Freelancer. Bundles high-resolution textures, high-polygon ship models, a modernised widescreen interface, and TheStarport's FLUF (Freelancer Universal Framework) for crash prevention, modern memory management and solid Windows 10/11 compatibility.\n\nYou need your own copy of Freelancer installed. PlayBound does not distribute the game — the launcher asks you to point at your existing install, then applies this edition on top of it. Your original files are left intact.",
    type: "remaster",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://the-starport.net",
      github: "https://codeberg.org/TheStarport/FLUF",
      wiki: "https://freelancer.fandom.com",
    },
    // No branding art: these pointed at a Resources/Screenshots folder on a
    // "master" branch of FLHDE/freelancer-hd-edition-installer. That repo's
    // default branch is "main" and it has no such folder, so all three 404'd
    // and left an empty card. EditionCard degrades to game.coverImage /
    // GameArt when branding is absent.
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        // Owner-supplied, matching the EverQuest Titanium editions: PlayBound
        // never ships Freelancer, it applies this on top of a copy the player
        // already has. See launcherInstall.ts for the base recipe.
        kind: "locate-then-zip",
        requiresBaseDir: true,
        exeHint: "Freelancer|FL",
        versionLabel: "HD Edition + FLUF",
        note: "Requires your own copy of Freelancer. PlayBound never ships the game — it copies your install and applies the HD Edition and FLUF on top.",
        steps: [
          {
            platform: "all",
            text: "Install Freelancer from your own disc or backup. PlayBound does not distribute the game.",
          },
          {
            platform: "all",
            text: "Choose Install here and point PlayBound at that Freelancer folder when prompted.",
          },
          {
            platform: "all",
            text: "PlayBound copies it into your library and layers the HD Edition and FLUF on the copy, leaving your original untouched.",
          },
        ],
      },
    },
    features: [
      "HD Textures",
      "Widescreen Support",
      "60+ FPS Engine",
      "FLUF Framework",
      "High-Poly Ships",
      "Singleplayer Campaign",
      "Multiplayer Servers",
    ],
    tags: ["Remaster", "HD Overhaul", "Widescreen", "FLUF", "Modernized"],
    aliases: ["FLHD", "FLUF", "HD Edition"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "freelancer",
    slug: "freelancer-vanilla",
    name: "Freelancer (Vanilla / Classic)",
    shortDescription:
      "The original 2003 release, unmodified. Requires your own copy of Freelancer.",
    description:
      "The pure 2003 Digital Anvil experience, preserving the original presentation and mechanics.\n\nYou need your own copy of Freelancer. PlayBound does not distribute the game — this edition exists so the launcher can track and launch an install you already own alongside the modded editions.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://the-starport.net",
      wiki: "https://freelancer.fandom.com",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        // Owner-supplied. Vanilla Freelancer has to come from the player's own
        // copy — PlayBound locates it rather than distributing it.
        kind: "locate-then-zip",
        requiresBaseDir: true,
        exeHint: "Freelancer|FL",
        versionLabel: "1.1 Classic",
        note: "Classic 2003 unmodded experience. Requires your own copy of Freelancer.",
      },
    },
    features: ["Singleplayer Campaign", "Multiplayer Servers", "Classic Graphics"],
    tags: ["Vanilla", "Classic", "Original"],
    aliases: ["Vanilla", "Retail"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "the-ur-quan-masters",
    slug: "uqm-08",
    name: "The Ur-Quan Masters",
    shortDescription:
      "The complete Star Control II remaster with 3DO voice acting, 3DO music, official remix packs, and modern controls.",
    description:
      "The definitive way to experience Star Control II. Pre-configures the full UQM content package, the complete legendary 3DO voice acting recordings for all alien species, remastered 3DO orchestral soundtrack, official project add-on packs (Super Melee!, Neutral Aliens, Ur-Quan Hierarchy, New Alliance of Free Stars), and optimized gamepad controller configurations.",
    type: "remaster",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://urquanmasters.com",
      wiki: "https://wiki.uqm.stack.nl",
      github: "https://github.com/uqm-fork/uqm",
    },
    // No branding art: the sc2.sourceforge.net screenshot URLs previously here
    // all 404'd, which renders an empty card rather than falling through.
    // EditionCard degrades to game.coverImage / GameArt when branding is
    // absent, so leaving this off looks correct until real art is supplied.
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        // Upstream ships a win32 installer in the 0.8 directory; there is no
        // 0.8.0 zip and this URL 404'd. See launcherInstall.ts for the same fix.
        kind: "direct-installer",
        url: "https://downloads.sourceforge.net/project/sc2/UQM/0.8/uqm-0.8-win32.exe",
        urlMac: "https://downloads.sourceforge.net/project/sc2/UQM/0.8/uqm-0.8-macos.dmg",
        fileName: "uqm-0.8-win32.exe",
        exeHint: "uqm",
        versionLabel: "0.8 Remaster",
        note: "Includes full game content package, 3DO voice acting, and remastered music.",
      },
    },
    features: [
      "3DO Full Voice Acting",
      "Remastered 3DO Music",
      "Official Remix Add-On Packs",
      "Super Melee! Head-to-Head Combat",
      "Gamepad & Steam Deck Support",
      "40+ Hour Space RPG Story",
    ],
    tags: ["Remaster", "3DO Voice Acting", "Remix Packs", "Super Melee", "Official"],
    aliases: ["UQM", "Star Control 2", "PlayBound Edition"],
    verificationLevel: "official",
  },
  {
    gameSlug: "the-ur-quan-masters",
    slug: "uqm-classic",
    name: "The Ur-Quan Masters (Classic DOS)",
    shortDescription: "The pure 1992 Star Control II experience with original DOS music and sound.",
    description:
      "Original 1992 Star Control II presentation with classic MIDI sound and unmodded balance, running natively on modern operating systems.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://urquanmasters.com",
      wiki: "https://wiki.uqm.stack.nl",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-installer",
        url: "https://downloads.sourceforge.net/project/sc2/UQM/0.8/uqm-0.8-win32.exe",
        urlMac: "https://downloads.sourceforge.net/project/sc2/UQM/0.8/uqm-0.8-macos.dmg",
        fileName: "uqm-0.8-win32.exe",
        exeHint: "uqm",
        versionLabel: "0.8 Classic",
        note: "Classic 1992 Star Control II presentation.",
      },
    },
    features: ["Classic Story Campaign", "Super Melee! Combat", "Classic DOS Audio"],
    tags: ["Vanilla", "Classic", "DOS"],
    aliases: ["Classic", "DOS"],
    verificationLevel: "official",
  },

  /* ── Shattered Pixel Dungeon ────────────────────────────────────────────
   * SPD is GPLv3 and has a large family of forks that are full standalone
   * games rather than mods — each ships its own desktop build, keeps its own
   * saves, and runs alongside vanilla. That makes them editions.
   *
   * The "official" entry below is NOT optional. listEditionsForGame() only
   * synthesizes a virtual official edition when a game has zero stored
   * editions, so adding the forks alone would remove vanilla Shattered Pixel
   * Dungeon as an install option entirely.
   */
  {
    gameSlug: "shattered-pixel-dungeon",
    slug: "official",
    name: "Shattered Pixel Dungeon",
    shortDescription: "The original roguelike by Evan Debenham, as released upstream.",
    description:
      "Shattered Pixel Dungeon is a traditional roguelike dungeon crawler with randomized levels, dozens of enemies and hundreds of items, built on the source of Watabou's original Pixel Dungeon. This is the unmodified game from its own developer.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://shatteredpixel.com",
      github: "https://github.com/00-Evan/shattered-pixel-dungeon",
      wiki: "https://pixeldungeon.fandom.com/wiki/Shattered_Pixel_Dungeon",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "00-Evan/shattered-pixel-dungeon",
        assetPattern: "Windows\\.zip$",
        exeHint: "Shattered Pixel Dungeon.exe",
        knownExePaths: ["Shattered Pixel Dungeon.exe"],
      },
    },
    features: ["Singleplayer", "Daily Runs", "Controller Support"],
    tags: ["Roguelike", "Open Source", "Vanilla"],
    aliases: ["SPD", "Shattered"],
    verificationLevel: "official",
  },
  {
    gameSlug: "shattered-pixel-dungeon",
    slug: "rat-king-adventure",
    name: "Rat King Adventure",
    shortDescription: "Sprawling fork with far more heroes, items and mechanics than vanilla.",
    description:
      "Rat King Adventure is a long-running fork of Shattered Pixel Dungeon that expands well past the original's scope — extra hero classes, a much larger item pool, reworked mechanics and new content layered throughout the dungeon. It installs and saves separately, so it never disturbs a vanilla run.\n\nDesktop builds are Java, so PlayBound installs a Java runtime for you if one isn't already present.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      github: "https://github.com/TrashboxBobylev/Rat-King-Adventure",
      website: "https://github.com/TrashboxBobylev/Rat-King-Adventure/releases",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-jar",
        repo: "TrashboxBobylev/Rat-King-Adventure",
        // Releases ship android-debug.apk, android-release.apk and
        // desktop-<version>.jar side by side; anchor so only the desktop jar
        // can ever match.
        assetPattern: "^desktop-[\\d.]+\\.jar$",
        exeHint: "Rat-King-Adventure|desktop",
        note: "Java desktop build. PlayBound installs a Java runtime if needed.",
      },
    },
    features: ["Singleplayer", "Daily Runs"],
    tags: ["Roguelike", "Fork", "Open Source", "Expanded"],
    aliases: ["RKA", "Rat King"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "shattered-pixel-dungeon",
    slug: "rkpd2",
    name: "Rat King Pixel Dungeon 2",
    shortDescription: "Deliberately generous fork — stronger heroes, a more forgiving run.",
    description:
      "Rat King Pixel Dungeon 2 rebuilds Shattered's Rat King Dungeon April Fools mod as a full game. Heroes are dramatically buffed and the run is intentionally easier than vanilla, which makes it a good way in for players who bounce off Shattered's difficulty. Installs and saves separately from vanilla.\n\nDesktop builds are Java, so PlayBound installs a Java runtime for you if one isn't already present.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 30,
    links: {
      github: "https://github.com/Zrp200/rkpd2",
      website: "https://zrp200.itch.io/rkpd2",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-jar",
        repo: "Zrp200/rkpd2",
        // Releases carry both a stable jar and an -INDEV jar. Requiring the
        // version to run straight into ".jar" excludes the INDEV build, which
        // is a work-in-progress and should not be what players get.
        assetPattern: "^rkpd2-[\\d.]+\\.jar$",
        exeHint: "rkpd2",
        note: "Java desktop build. PlayBound installs a Java runtime if needed.",
      },
    },
    features: ["Singleplayer", "Daily Runs"],
    tags: ["Roguelike", "Fork", "Open Source", "Beginner Friendly"],
    aliases: ["RKPD2", "Rat King Pixel Dungeon"],
    verificationLevel: "community_verified",
  },
  // --- Space Station 14 ---
  {
    gameSlug: "space-station-14",
    slug: "official",
    name: "Space Station 14 Official",
    shortDescription: "Official Space Wizards Federation client and server hub.",
    description:
      "The official release of Space Station 14. Installs the SS14 launcher, which automatically manages server assets and game builds for all official and community stations.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://spacestation14.com/",
      github: "https://github.com/space-wizards/space-station-14",
      discord: "https://discord.gg/ss14",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "space-wizards/SS14.Launcher",
        assetPattern: "SS14.Launcher_Windows\\.zip$",
        exeHint: "SS14.Launcher.exe",
      },
    },
    features: ["Multiplayer", "Community Servers", "Mod Support", "Cross-Platform"],
    tags: ["Simulation", "Sandbox", "Open Source", "Official"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "space-station-14",
    slug: "frontier-station",
    name: "Frontier Station",
    shortDescription: "Open-space persistent exploration and trading fork of SS14.",
    description:
      "Frontier Station turns Space Station 14 into an open-universe sandbox RPG where players own personal starships, mine asteroid belts, explore abandoned derelicts, and trade across orbital stations.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://github.com/Space-Wizards/space-station-14",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "space-wizards/SS14.Launcher",
        assetPattern: "SS14.Launcher_Windows\\.zip$",
        exeHint: "SS14.Launcher.exe",
      },
    },
    features: ["Multiplayer", "Persistent Universe", "Open World", "Space Exploration"],
    tags: ["Fork", "Open Space", "RPG", "Exploration"],
    verificationLevel: "community_verified",
  },
  // --- Marathon 2 / Aleph One ---
  {
    gameSlug: "alephone",
    slug: "official",
    name: "Marathon 2: Durandal – XBLA HD Edition",
    shortDescription: "Bungie's 1995 sequel in Aleph One with high-definition XBLA textures and remastered audio.",
    description:
      "Bungie's 1995 sequel remastered on the open-source Aleph One engine with high-resolution Xbox Live Arcade (XBLA) textures, enhanced sprites, 60fps mouselook, and native controller support.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://alephone.lhowon.org/",
      github: "https://github.com/Aleph-One-Marathon/alephone",
      discord: "https://discord.gg/vK2eQ9h",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "Aleph-One-Marathon/alephone",
        assetPattern: "^Marathon2-\\d{8}-Win\\.zip$",
        exeHint: "Marathon2.exe",
        note: "Includes the Aleph One engine, complete Marathon 2 scenario, and high-definition XBLA graphical replacements.",
      },
    },
    features: ["Singleplayer", "Multiplayer", "Controller Support", "Hi-Res Textures", "Mod Support", "Open Source"],
    tags: ["FPS", "Sci-Fi", "Classic", "Official", "Remaster"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "alephone",
    slug: "marathon-1",
    name: "Marathon (1994) – Hi-Res Edition",
    shortDescription: "Bungie's 1994 classic FPS in Aleph One with community HD textures and 3D weapon models pre-installed.",
    description:
      "Where the story began: defend the colony ship UESC Marathon against the Pfhor invasion. Includes the complete original 1994 scenario running on Aleph One with pre-configured high-resolution texture replacements, 3D monster/weapon models, and native controller support.",
    type: "enhanced",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://alephone.lhowon.org/",
      github: "https://github.com/Aleph-One-Marathon/alephone",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "Aleph-One-Marathon/alephone",
        assetPattern: "^Marathon-\\d{8}-Win\\.zip$",
        exeHint: "Marathon.exe",
        note: "Includes the Aleph One engine, Marathon (M1) scenario, and high-resolution texture mod pack.",
      },
    },
    features: ["Singleplayer", "Classic Campaign", "Controller Support", "Hi-Res Textures", "Open Source"],
    tags: ["FPS", "Prequel", "Retro", "Remaster"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "marathon-2",
    slug: "official",
    name: "Marathon 2: Durandal – XBLA HD Edition",
    shortDescription: "The complete Marathon 2 scenario bundled with Aleph One and high-definition XBLA assets.",
    description:
      "Bungie's 1995 sequel remastered on the open-source Aleph One engine with modern widescreen resolutions, high-definition Xbox Live Arcade (XBLA) graphics, 60fps mouselook, and native controller support.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://alephone.lhowon.org/",
      github: "https://github.com/Aleph-One-Marathon/alephone",
      discord: "https://discord.gg/vK2eQ9h",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "Aleph-One-Marathon/alephone",
        assetPattern: "^Marathon2-\\d{8}-Win\\.zip$",
        exeHint: "Marathon2.exe",
        note: "Includes the Aleph One engine, full Marathon 2 scenario, and high-definition XBLA graphical replacements.",
      },
    },
    features: ["Singleplayer", "Multiplayer", "Controller Support", "Hi-Res Textures", "Mod Support", "Open Source"],
    tags: ["FPS", "Sci-Fi", "Classic", "Official", "Remaster"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "marathon-2",
    slug: "marathon-1",
    name: "Marathon (1994) – Hi-Res Edition",
    shortDescription: "Bungie's 1994 classic FPS in Aleph One with community HD textures and 3D weapon models pre-installed.",
    description:
      "Where the story began: defend the colony ship UESC Marathon against the Pfhor invasion. Includes the complete original 1994 scenario running on Aleph One with pre-configured high-resolution texture replacements, 3D monster/weapon models, and native controller support.",
    type: "enhanced",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://alephone.lhowon.org/",
      github: "https://github.com/Aleph-One-Marathon/alephone",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "Aleph-One-Marathon/alephone",
        assetPattern: "^Marathon-\\d{8}-Win\\.zip$",
        exeHint: "Marathon.exe",
        note: "Includes the Aleph One engine, Marathon (M1) scenario, and high-resolution texture mod pack.",
      },
    },
    features: ["Singleplayer", "Classic Campaign", "Controller Support", "Hi-Res Textures", "Open Source"],
    tags: ["FPS", "Prequel", "Retro", "Remaster"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "marathon-2",
    slug: "marathon-infinity",
    name: "Marathon Infinity – Hi-Res Edition",
    shortDescription: "The mind-bending finale in Aleph One with high-resolution landscapes and creature textures.",
    description:
      "Marathon Infinity concludes the trilogy with non-linear realities, multiple timelines, and expanded multiplayer weapons on the Aleph One engine, pre-configured with high-resolution texture replacements and native controller support.",
    type: "enhanced",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 30,
    links: {
      website: "https://alephone.lhowon.org/",
      github: "https://github.com/Aleph-One-Marathon/alephone",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "Aleph-One-Marathon/alephone",
        assetPattern: "^MarathonInfinity-\\d{8}-Win\\.zip$",
        exeHint: "MarathonInfinity.exe",
        note: "Includes the Aleph One engine, Infinity scenario, and pre-packaged high-definition texture replacements.",
      },
    },
    features: ["Singleplayer", "Multiplayer", "Non-linear Campaign", "Controller Support", "Hi-Res Textures", "Open Source"],
    tags: ["FPS", "Finale", "Sci-Fi", "Remaster"],
    verificationLevel: "community_verified",
  },
  // --- The Elder Scrolls: Arena ---
  {
    gameSlug: "tes-arena",
    slug: "official",
    name: "The Elder Scrolls: Arena (DOSBox)",
    shortDescription: "Bethesda's official 1.06 freeware release configured for DOSBox.",
    description:
      "The original 1994 Tamriel RPG released free by Bethesda. Packaged to run out of the box with DOSBox emulation and authentic Roland MT-32 audio support.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://elderscrolls.bethesda.net/en/arena",
      discord: "https://discord.gg/elderscrolls",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-zip",
        url: ARENA_GAMEFILES_URL,
        fileName: ARENA_GAMEFILES_FILE,
        versionLabel: "1.06 (Bethesda freeware release)",
        exeHint: TES_ARENA_EXE_HINT,
        knownExePaths: [...TES_ARENA_KNOWN_EXE_PATHS],
        needsDosBox: true,
        note: "Extracted Bethesda 1.06 freeware (A.EXE). Original Arena106Setup.zip is archived on the VPS.",
      },
    },
    features: ["Singleplayer", "Open World", "Retro RPG"],
    tags: ["RPG", "Classic", "Official"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "tes-arena",
    slug: "opentesarena",
    name: "OpenTESArena Engine",
    shortDescription: "Modern open-source C++ engine reimplementation for TES: Arena.",
    description:
      "Recreates the Arena engine from scratch in modern C++. Adds native modern resolutions, smooth 60fps frame rates, and mouselook camera controls while reading legal Arena 1.06 data files.",
    type: "remaster",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://github.com/afritz1/OpenTESArena",
      github: "https://github.com/afritz1/OpenTESArena",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-zip",
        url: "https://mirror.playbound.club/launcher-packages/games/tes-arena/1786989627126-OpenTESArena-PlayBound-0.18.0.zip",
        fileName: "OpenTESArena-PlayBound-0.18.0.zip",
        versionLabel: "0.18.0",
        exeHint: OPENTESARENA_EXE_HINT,
        knownExePaths: [...OPENTESARENA_KNOWN_EXE_PATHS],
        note: "Verified portable OpenTESArena 0.18.0 package with Bethesda's freeware Arena 1.06 data already in data/ARENA.",
      },
    },
    features: ["Singleplayer", "Hardware Rendering", "Mouselook Controls", "Open Source"],
    tags: ["Engine Port", "Remaster", "Modern Controls"],
    verificationLevel: "community_verified",
  },
  // --- Dungeon Keeper Gold ---
  {
    gameSlug: "dungeon-keeper-gold",
    slug: "keeperfx",
    name: "KeeperFX (Modern Remaster)",
    shortDescription: "The definitive open-source 4K Dungeon Keeper rebuild.",
    description:
      "The complete open-source overhaul of Bullfrog's 1997 classic with modern widescreen and 4K resolutions, rewritten creature AI, custom campaign support, and direct multiplayer. Overlays onto your existing legal Dungeon Keeper install.",
    type: "remaster",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://keeperfx.net/",
      github: "https://github.com/dkfans/keeperfx",
      discord: "https://discord.gg/zKTjfdh",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "dkfans/keeperfx",
        assetPattern: "keeperfx_.*_complete\\.7z$",
        exeHint: "keeperfx.exe",
        note: "Requires legal Dungeon Keeper files.",
      },
    },
    features: ["Singleplayer", "Multiplayer", "Mod Support", "High Resolution", "Custom AI"],
    tags: ["Strategy", "Management", "Remaster", "KeeperFX"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "dungeon-keeper-gold",
    slug: "classic-dos",
    name: "Classic DOS (1997)",
    shortDescription: "Original 1997 MS-DOS Bullfrog release of Dungeon Keeper.",
    description:
      "The unaltered original 1997 MS-DOS release of Dungeon Keeper by Bullfrog Productions, running via DOSBox Staging.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://www.gog.com/en/game/dungeon_keeper",
    },
    installMethod: "official_download",
    installConfig: {
      official_download: {
        url: "https://www.gog.com/en/game/dungeon_keeper",
      },
    },
    features: ["Singleplayer", "Classic Engine"],
    tags: ["Classic", "DOS", "Retro", "Bullfrog"],
    verificationLevel: "official",
  },
  // --- StarCraft ---
  {
    gameSlug: "starcraft",
    slug: "official",
    name: "StarCraft Anthology (Battle.net)",
    shortDescription: "Official Blizzard freeware release (StarCraft + Brood War).",
    description:
      "Blizzard's permanent freeware release of the original StarCraft and the Brood War expansion via the Battle.net client, patched for modern Windows.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://starcraft.com",
      discord: "https://discord.gg/starcraft",
    },
    installMethod: "external_installer",
    installConfig: {
      external_installer: {
        url: "https://download.battle.net/en-us/desktop",
        instructions: "Install the Battle.net app, sign in, then choose StarCraft from the game list — the free version includes Brood War.",
      },
    },
    features: ["Singleplayer", "Multiplayer", "Classic Campaign", "Official Matchmaking"],
    tags: ["RTS", "Esports", "Classic", "Official"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "starcraft",
    slug: "shieldbattery",
    name: "ShieldBattery Edition",
    shortDescription: "Modern community client with rollback netcode and 60fps interpolation.",
    description:
      "The premier community platform for StarCraft 1. Features 60fps frame interpolation, responsive rollback netcode, integrated competitive ladder, automated tournaments, and web replays.",
    type: "launcher",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://shieldbattery.net",
      github: "https://github.com/ShieldBattery/ShieldBattery",
      discord: "https://discord.gg/cW8nS7k",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        /*
         * Hand-off, not a one-click install. The ShieldBattery repo exists but
         * publishes no GitHub releases, so this recipe could never find an
         * installer and Install failed outright. Their installer is served from
         * their own site through a client-rendered page, so there is no static
         * URL to point a direct recipe at.
         */
        kind: "external",
        url: "https://shieldbattery.net/download",
        exeHint: "ShieldBattery.exe",
        note: "Download and run the ShieldBattery installer from their site, then sign in.",
      },
    },
    features: ["Rollback Netcode", "60fps Interpolation", "Ranked Ladder", "Cloud Replays"],
    tags: ["Competitive", "Client", "Esports", "Open Source"],
    verificationLevel: "community_verified",
  },
  // --- Team Fortress 2 ---
  {
    gameSlug: "team-fortress-2",
    slug: "official",
    name: "Team Fortress 2 (Steam Free-to-Play)",
    shortDescription: "The complete official release with casual & competitive matchmaking and MvM.",
    description:
      "The complete official release of Team Fortress 2 on Steam. Includes all 9 classes, official casual and competitive matchmaking, Mann vs. Machine co-op defense, and full Steam Workshop integration.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://www.teamfortress.com",
      discord: "https://discord.gg/tf2",
    },
    installMethod: "external_installer",
    installConfig: {
      external_installer: {
        url: "steam://run/440",
        instructions: "Install and launch Team Fortress 2 for free on Steam.",
      },
    },
    features: ["Casual Matchmaking", "Mann vs. Machine", "Steam Workshop", "Dedicated Servers", "Community Market"],
    tags: ["Official", "Valve", "Class Shooter"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "team-fortress-2",
    slug: "tf2-classified",
    name: "Team Fortress 2 Classic",
    shortDescription: "The acclaimed community reimagining of 2008–2009 era TF2 with 4-team and VIP modes.",
    description:
      "Team Fortress 2 Classic (TF2C) is a standalone Source SDK mod that reimagines TF2's golden era with classic gameplay, restored beta weapons, 4-team battles (RED, BLU, GRN, YLW), and the Civilian VIP escort mode.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://tf2classic.com",
      discord: "https://discord.gg/tf2c",
    },
    installMethod: "external_installer",
    installConfig: {
      external_installer: {
        url: "https://tf2classic.com",
        instructions: "Download the TF2 Classic launcher or standalone archive and extract to sourcemods/tf2classic.",
      },
    },
    features: ["4-Team Mode", "Civilian VIP Mode", "Classic Weapons", "Community Dedicated Servers"],
    tags: ["Source Mod", "Standalone", "Classic Era", "Community"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "team-fortress-2",
    slug: "open-fortress",
    name: "Open Fortress",
    shortDescription: "Fast-paced arena deathmatch mod with bunnyhopping and weapon pickups.",
    description:
      "Open Fortress brings classic 90s arena FPS gameplay (Quake/Unreal style) into the Source engine, featuring Deathmatch, weapon pickups, the Mercenary class, and lightning-fast bunnyhopping movement.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 30,
    links: {
      website: "https://openfortress.fun",
      discord: "https://discord.gg/openfortress",
    },
    installMethod: "external_installer",
    installConfig: {
      external_installer: {
        url: "https://openfortress.fun",
        instructions: "Download the Open Fortress installer and launch via Steam / Source SDK 2013 Multiplayer.",
      },
    },
    features: ["Arena Deathmatch", "Bunnyhopping", "Weapon Pickups", "Custom Maps", "Community Servers"],
    tags: ["Arena FPS", "Fast Paced", "Source Mod", "Community"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "quake-champions",
    slug: "qc-steam",
    name: "Quake Champions (Steam Free-to-Play)",
    shortDescription: "Official free-to-play arena FPS client with casual and competitive ranked matchmaking.",
    description:
      "The official Steam release of Quake Champions. Provides immediate free access to casual Deathmatch, Team Deathmatch, Instagib, Unholy Trinity, and competitive 1v1 Duel ladders, with in-game Shards to unlock all Champions.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://quake.bethesda.net",
    },
    installMethod: "official_download",
    installConfig: {
      official_download: {
        url: "https://store.steampowered.com/app/611500/Quake_Champions/",
      },
    },
    requirements: {
      min: "Intel Core i5-750 / 8 GB RAM / Nvidia GT 730 (2 GB) / 35 GB storage",
      recommended: "Intel Core i7-7700K / 16 GB RAM / GTX 1080 (8 GB) / NVMe SSD",
    },
    features: ["Multiplayer", "Competitive", "Crossplay", "Controller Support", "Leaderboards", "Custom Lobbies"],
    tags: ["Arena Shooter", "FPS", "Competitive", "Esports"],
    aliases: ["QC Steam", "Quake Champions Free"],
    version: "Season 24",
    verificationLevel: "official",
    faq: [
      {
        q: "What is included with the free Steam edition?",
        a: "Full access to all casual and competitive modes, custom matches, daily challenges, and in-game earnable currency to unlock every Champion.",
      },
    ],
  },
  {
    gameSlug: "dota-2",
    slug: "dota-2-steam",
    name: "Dota 2 (Steam Edition)",
    shortDescription: "The official Source 2 client with all 124+ heroes unlocked and full ranked matchmaking.",
    description:
      "The definitive release of Dota 2 on Steam. Provides instant, unconditional access to all 124+ heroes, ranked matchmaking, casual Turbo and All Pick queues, and built-in spectator tournament hub.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://www.dota2.com",
    },
    installMethod: "official_download",
    installConfig: {
      official_download: {
        url: "https://store.steampowered.com/app/570/Dota_2/",
      },
    },
    requirements: {
      min: "Dual core 2.8 GHz / 4 GB RAM / Nvidia 8600/9600GT / 60 GB storage",
      recommended: "Quad core Intel/AMD / 8 GB RAM / GTX 960 / SSD",
    },
    features: ["Multiplayer", "Competitive", "Crossplay", "Ranked", "All Heroes Free", "Vulkan Support"],
    tags: ["MOBA", "Esports", "Strategy", "Vulkan"],
    aliases: ["Dota 2 Steam", "Dota Free"],
    version: "Crownfall Update",
    verificationLevel: "official",
    faq: [
      {
        q: "Are all heroes included in this edition?",
        a: "Yes. All 124+ heroes are 100% free and unlocked from your very first match with zero grinding.",
      },
    ],
  },
  {
    gameSlug: "dota-2",
    slug: "dota-2-workshop",
    name: "Dota 2 (Arcade & Custom Games)",
    shortDescription: "Community custom games, Auto Chess, Overthrow, and user-generated scripting mods via Steam Workshop.",
    description:
      "Access to thousands of community-crafted custom games, standalone mini-games, and alternative game modes powered by the Dota 2 Source 2 Workshop tools.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://steamcommunity.com/app/570/workshop/",
    },
    installMethod: "official_download",
    installConfig: {
      official_download: {
        url: "https://steamcommunity.com/app/570/workshop/",
      },
    },
    requirements: {
      min: "Dual core 2.8 GHz / 4 GB RAM / DX11 GPU / 60 GB storage",
      recommended: "Quad core / 8 GB RAM / GTX 960 / SSD",
    },
    features: ["Custom Games", "Mod Support", "Workshop Integration", "Arcade Hub", "Multiplayer"],
    tags: ["Workshop", "Custom Games", "Auto Chess", "Arcade"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "genshin-impact",
    slug: "genshin-pc-hoyoplay",
    name: "Genshin Impact (HoYoPlay PC Client)",
    shortDescription: "The official standalone PC client powered by HoYoPlay with full 4K HDR graphics and controller support.",
    description:
      "The definitive PC release of Genshin Impact. Features direct launcher integration, full 60 FPS / 4K resolution support, customizable controller bindings, and cross-save progression.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://genshin.hoyoverse.com",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-installer",
        url: "https://sg-hyp-public.hoyoverse.com/hyp/hyp-prod/pkg/installer/HYP_1.0.0.0_Setup.exe",
        fileName: "HYP_Genshin_Setup.exe",
        exeHint: "GenshinImpact|HoYoPlay",
        note: "Official HoYoPlay standalone PC client installer from HoYoverse.",
      },
    },
    requirements: {
      min: "Intel Core i5-2500K / 8 GB RAM / GT 1030 2GB / 85 GB storage",
      recommended: "Intel Core i7-7700K / 16 GB RAM / GTX 1060 6GB / NVMe SSD",
    },
    features: ["Singleplayer", "Co-op", "Crossplay", "Controller Support", "Direct Installer", "4K HDR"],
    tags: ["Open World", "Action RPG", "Anime", "Co-op"],
    aliases: ["Genshin PC", "HoYoPlay Genshin"],
    version: "Luna Rite / Natlan Update",
    verificationLevel: "official",
    faq: [
      {
        q: "Does this installer include all game files?",
        a: "The installer sets up the official HoYoPlay launcher, which will download and manage the full 85 GB game client with automatic background patch updates.",
      },
    ],
  },
  {
    gameSlug: "genshin-impact",
    slug: "genshin-epic",
    name: "Genshin Impact (Epic Games Edition)",
    shortDescription: "The Epic Games Store edition with Epic social friends and wallet integration.",
    description:
      "Genshin Impact delivered through the Epic Games Launcher, sharing the same live servers, accounts, and cross-save data as the official standalone client.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://store.epicgames.com/p/genshin-impact",
    },
    installMethod: "official_download",
    installConfig: {
      official_download: {
        url: "https://store.epicgames.com/p/genshin-impact",
      },
    },
    requirements: {
      min: "Intel Core i5-2500K / 8 GB RAM / GT 1030 2GB / 85 GB storage",
      recommended: "Intel Core i7-7700K / 16 GB RAM / GTX 1060 6GB / SSD",
    },
    features: ["Singleplayer", "Co-op", "Epic Store Integration", "Crossplay", "Controller Support"],
    tags: ["Epic Games", "Open World", "Action RPG"],
    verificationLevel: "official",
  },
  {
    gameSlug: "gradius-remake",
    slug: "gradius-remake-portable",
    name: "Gradius Remake (Portable PC Edition)",
    shortDescription: "Standalone portable arcade remake with 60 FPS widescreen action, CRT filters, and gamepad support.",
    description:
      "The definitive standalone PC release of Gradius Remake. Features instant zero-install portable execution, customizable controls, scanline options, and stereo soundtrack.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://archive.org/details/gradius-remake-pc",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-zip",
        url: "https://archive.org/download/gradius-remake-pc/GradiusRemake.zip",
        fileName: "GradiusRemake.zip",
        exeHint: "Gradius|Nemesis",
        note: "Standalone portable arcade shoot 'em up package.",
      },
    },
    requirements: {
      min: "1.0 GHz CPU / 512 MB RAM / DirectX 9.0c GPU / 100 MB storage",
      recommended: "Dual-Core 2.0 GHz / 2 GB RAM / Dedicated GPU / USB Gamepad",
    },
    features: ["Singleplayer", "Controller Support", "Pixel Art", "Widescreen Support", "High Framerate", "Scanline Filter"],
    tags: ["Shmup", "Arcade", "Retro", "Space", "2D"],
    aliases: ["Gradius PC", "Gradius Portable", "Nemesis Remake"],
    version: "v1.2",
    verificationLevel: "community_verified",
    faq: [
      {
        q: "Does this require an emulator?",
        a: "No. Gradius Remake runs natively on modern Windows PC without needing external emulators or ROM files.",
      },
    ],
  },
  {
    gameSlug: "gradius-remake",
    slug: "gradius-arcade-original",
    name: "Gradius (1985 Arcade Edition)",
    shortDescription: "The original 1985 Konami arcade coin-op edition with authentic dip-switch options.",
    description:
      "The legendary original 1985 Konami Bubble System arcade coin-op experience with authentic DIP switch configuration, original 4:3 raster resolution, and classic FM sound.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://archive.org/details/arcade_gradius",
    },
    installMethod: "official_download",
    installConfig: {
      official_download: {
        url: "https://archive.org/details/arcade_gradius",
      },
    },
    requirements: {
      min: "Modern web browser or arcade emulator / 512 MB RAM",
      recommended: "Arcade Fight Stick / Gamepad",
    },
    features: ["Singleplayer", "Authentic Arcade", "Original Soundtrack", "DIP Switches"],
    tags: ["Arcade", "Retro", "Classic", "Konami", "Shmup"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "re-volt-rvgl",
    slug: "rvgl-original",
    name: "Re-Volt (RVGL) — Original Soundtrack Edition (Default)",
    shortDescription: "The definitive 64-bit RVGL release with original soundtrack, Dreamcast tracks, and full controller support.",
    description:
      "The full modern RVGL package for Re-Volt on Windows. Includes the updated high-definition engine, the full classic soundtrack, Dreamcast bonus cars and tracks, and plug-and-play controller configuration.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://re-volt.io",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-zip",
        url: "https://distribute.re-volt.io/releases/rvgl_full_win64_original.zip",
        urlMac: "https://distribute.re-volt.io/releases/rvgl_full_macos_original.dmg",
        urlLinux: "https://distribute.re-volt.io/releases/rvgl_full_linux_original.zip",
        fileName: "rvgl_full_win64_original.zip",
        exeHint: "rvgl",
        note: "Complete standalone Re-Volt (RVGL) 64-bit Windows release.",
      },
    },
    requirements: {
      min: "1.0 GHz CPU / 512 MB RAM / OpenGL 2.1 / 500 MB storage",
      recommended: "Dual-Core CPU / 2 GB RAM / Dedicated GPU / USB Gamepad",
    },
    features: ["Singleplayer", "Multiplayer", "Controller Support", "Split-Screen", "LAN Support", "Custom Tracks"],
    tags: ["Racing", "Arcade", "RC Cars", "Multiplayer", "Classic"],
    aliases: ["Re-Volt RVGL", "RVGL PC", "Re-Volt Original"],
    version: "23.1030a",
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "re-volt-rvgl",
    slug: "rvgl-online",
    name: "Re-Volt (RVGL) — Community Online Edition",
    shortDescription: "RVGL packed with community cars, modern tracks, and custom online multiplayer content.",
    description:
      "An expanded RVGL installation featuring community-created multiplayer tracks, bonus vehicles, custom sound packs, and competitive online presets.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://re-volt.io",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-zip",
        url: "https://distribute.re-volt.io/releases/rvgl_full_win64_online.zip",
        fileName: "rvgl_full_win64_online.zip",
        exeHint: "rvgl",
        note: "Community expanded Re-Volt (RVGL) 64-bit Windows release.",
      },
    },
    requirements: {
      min: "1.0 GHz CPU / 512 MB RAM / OpenGL 2.1 / 600 MB storage",
      recommended: "Dual-Core CPU / 2 GB RAM / Dedicated GPU / USB Gamepad",
    },
    features: ["Singleplayer", "Multiplayer", "Controller Support", "Custom Tracks", "Community Content"],
    tags: ["Racing", "Arcade", "Community Content", "Online Multiplayer"],
    aliases: ["RVGL Online", "Re-Volt Community Edition"],
    version: "23.1030a",
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "wipeout-rewrite",
    slug: "web-wasm",
    name: "wipEout WebAssembly Browser Edition",
    shortDescription: "Play wipEout instantly in any modern web browser via WebAssembly.",
    description:
      "The PhobosLab WebAssembly rewrite of wipEout running directly in your web browser. Features hardware-accelerated 3D rendering and instant browser play without local installation.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://phoboslab.org/wipegame/",
    },
    installMethod: "browser",
    installConfig: {
      browser: {
        playUrl: "https://phoboslab.org/wipegame/",
      },
    },
    requirements: {
      min: "Modern web browser (Chrome, Edge, Firefox, Safari) with WebGL support",
    },
    features: ["Singleplayer", "Browser Playable", "WebGL 3D"],
    tags: ["Browser", "WebAssembly", "WebGL", "Retro"],
    aliases: ["Wipeout Web", "Wipegame"],
    version: "Web",
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "triplea",
    slug: "triplea-official",
    name: "TripleA (Official Windows Edition)",
    shortDescription: "The official 64-bit Windows release with bundled Java runtime and built-in map downloader.",
    description:
      "The complete official release of TripleA for Windows. Includes an integrated Java environment, online multiplayer lobby client, map downloader with 400+ scenarios, and save game support.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://triplea-game.org/",
      github: "https://github.com/triplea-game/triplea",
    },
    installMethod: "playbound_installer",
    installConfig: {
      /*
       * This was `github-zip` with `triplea_.*_windows-64bit\.exe$|\.zip$`,
       * and both halves were wrong. The real asset is `TripleA_..._windows-
       * 64bit.exe` — capitalised — so the first alternative never matched and
       * the pattern fell through to `\.zip$`, picking up game-headed.zip or
       * game-headless.zip instead. Neither contains a Windows executable, so
       * the install ended in "Extracted, but no executable found".
       *
       * The asset is an install4j installer, not an archive, so it has to be
       * run rather than extracted: hence `github-installer`. knownExePaths
       * lists install4j's usual destinations rather than one guess; if the
       * player picks somewhere else the installer poll falls back to asking
       * them to locate the exe, which is the existing behaviour for every
       * installer-kind game.
       */
      playbound_installer: {
        kind: "github-installer",
        repo: "triplea-game/triplea",
        assetPattern: "_windows-64bit\\.exe$",
        exeHint: "triplea",
        knownExePaths: [
          "%LOCALAPPDATA%\\Programs\\TripleA\\TripleA.exe",
          "%PROGRAMFILES%\\TripleA\\TripleA.exe",
          "%PROGRAMFILES(X86)%\\TripleA\\TripleA.exe",
          "%USERPROFILE%\\TripleA\\TripleA.exe",
        ],
        note: "Official Windows 64-bit install4j installer with bundled JRE.",
      },
    },
    requirements: {
      min: "1.0 GHz CPU / 1 GB RAM / OpenGL GPU / 200 MB storage",
      recommended: "Dual-Core 2.0 GHz / 4 GB RAM / Dedicated GPU",
    },
    features: ["Singleplayer", "Multiplayer", "Online Lobby", "Map Downloader", "AI Bots", "PBEM Support"],
    tags: ["Strategy", "Turn-Based", "Grand Strategy", "Wargame", "Open Source"],
    aliases: ["TripleA Windows", "TripleA Official"],
    version: "v2.6.14688",
    verificationLevel: "playbound_verified",
    faq: [
      {
        q: "Does this require installing Java separately?",
        a: "No. The official Windows installer bundles its own Java runtime environment.",
      },
    ],
  },
  {
    gameSlug: "triplea",
    slug: "triplea-portable",
    name: "TripleA (Multi-Platform Portable Edition)",
    shortDescription: "Portable universal Java package for Windows, Linux, and macOS.",
    description:
      "Universal portable distribution of TripleA. Runs on any platform with Java 11 or higher with zero installation footprint.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://triplea-game.org/",
      github: "https://github.com/triplea-game/triplea",
    },
    /*
     * One-click rather than a link to the download page. The upstream release
     * ships `game-headed.zip`, whose only runnable is
     * `bin/game-headed-<version>.jar` — confirmed by listing the archive — and
     * the launcher ranks .jar above .exe when locating an executable and
     * already manages a Java runtime for jar-based games. So the portable
     * edition installs and launches with no extra machinery.
     *
     * The asset name carries no version, so the pattern stays exact rather
     * than fuzzy; game-headless.zip is the dedicated server and must not match.
     */
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "triplea-game/triplea",
        assetPattern: "^game-headed\\.zip$",
        exeHint: "game-headed",
        note: "Portable multi-platform build. Runs the bundled jar; PlayBound supplies Java if missing.",
      },
    },
    requirements: {
      min: "Java 11+ / 1 GB RAM / OpenGL GPU",
      recommended: "Java 17+ / 4 GB RAM",
    },
    features: ["Multiplayer", "Cross-Platform", "Portable", "DRM-Free"],
    tags: ["Portable", "Cross-Platform", "Java", "Open Source"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "trigger-rally",
    slug: "trigger-rally-portable",
    name: "Trigger Rally (Official Windows Portable Edition)",
    shortDescription: "Official 64-bit standalone package with all tracks, cars, and copilot audio.",
    description:
      "The complete, official 64-bit Windows release of Trigger Rally. Includes all 100+ championship stages, vehicle tuning profiles, and zero-installation portable execution.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://trigger-rally.sourceforge.net/",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-zip",
        url: "https://sourceforge.net/projects/trigger-rally/files/trigger-0.6.6.1/trigger-rally-0.6.6.1-win64.zip/download",
        exeHint: "trigger-rally|trigger",
        note: "Standalone portable 64-bit Windows release.",
      },
    },
    requirements: {
      min: "1.0 GHz CPU / 512 MB RAM / OpenGL 1.4 GPU / 200 MB storage",
      recommended: "Dual-Core 2.0 GHz / 2 GB RAM / Dedicated GPU / USB Gamepad",
    },
    features: ["Singleplayer", "Time Attack", "Championship Cups", "Controller Support", "Track Editor", "Portable", "DRM-Free"],
    tags: ["Racing", "Rally", "Arcade", "Open Source", "Portable"],
    aliases: ["Trigger Rally Windows", "Trigger Rally Portable"],
    version: "v0.6.6.1",
    verificationLevel: "official",
  },
  {
    gameSlug: "trigger-rally",
    slug: "trigger-rally-web",
    name: "Trigger Rally (Online WebGL Edition)",
    shortDescription: "Instant browser-playable WebGL port running directly in any modern web browser.",
    description:
      "A modern WebGL conversion of Trigger Rally by CodeArtemis. Race classic off-road circuits directly in your browser with zero downloads required.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://codeartemis.github.io/TriggerRally/",
      github: "https://github.com/CodeArtemis/TriggerRally",
    },
    installMethod: "browser",
    installConfig: {
      browser: {
        playUrl: "https://codeartemis.github.io/TriggerRally/",
      },
    },
    requirements: {
      min: "WebGL-compatible web browser (Chrome, Firefox, Edge, Safari)",
      recommended: "Hardware-accelerated WebGL GPU",
    },
    features: ["Browser Playable", "Zero Install", "Instant Play", "Cross-Platform"],
    tags: ["Browser", "WebGL", "Instant Play", "Open Source"],
    aliases: ["Trigger Rally Web", "Trigger Rally Online"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "brawlhalla",
    slug: "brawlhalla-steam",
    name: "Brawlhalla (Official Steam Edition)",
    shortDescription: "Official Steam release with full cross-play multiplayer, ranked queues, and cloud progression.",
    description:
      "The complete, official Steam release of Brawlhalla. Includes access to all game modes, weekly free Legend rotation, 1v1 and 2v2 ranked matchmaking, and cross-play across all platforms.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://www.brawlhalla.com/",
    },
    installMethod: "steam",
    installConfig: {
      steam: {
        appId: "291550",
      },
    },
    requirements: {
      min: "2.0 GHz CPU / 2 GB RAM / 128 MB VRAM GPU / 2 GB storage",
      recommended: "Dual-Core 2.8 GHz CPU / 4 GB RAM / Dedicated GPU / USB Gamepad",
    },
    features: ["Multiplayer", "Online PvP", "Cross-Play", "Ranked 1v1/2v2", "Controller Support", "Steam Achievements", "Cloud Saves"],
    tags: ["Fighting", "Platform Fighter", "PvP", "Esports"],
    aliases: ["Brawlhalla Steam", "Brawlhalla Official"],
    verificationLevel: "official",
  },
  {
    gameSlug: "brawlhalla",
    slug: "brawlhalla-competitive",
    name: "Brawlhalla (Tournament & Esports Profile)",
    shortDescription: "Optimized competitive setup with tournament stage clarity and frame-perfect controller deadzones.",
    description:
      "A competitive profile for Brawlhalla tailored for ranked ladder climbing and tournament play. Pre-configured for high refresh rate displays, linear input response curves, and tournament-compliant stage visibility.",
    type: "enhanced",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://www.brawlhalla.com/esports/",
    },
    installMethod: "steam",
    installConfig: {
      steam: {
        appId: "291550",
      },
    },
    requirements: {
      min: "2.0 GHz CPU / 2 GB RAM / 128 MB VRAM GPU",
      recommended: "144Hz+ Display / Low-latency USB Controller or Mechanical Keyboard",
    },
    features: ["Multiplayer", "Esports Ready", "Clean Stage Backgrounds", "Low Latency Input"],
    tags: ["Competitive", "Esports", "Ranked", "Tournament"],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "ysoccer",
    slug: "ysoccer-portable",
    name: "YSoccer Online",
    shortDescription: "PlayBound online build with direct dedicated-server join and controller detection.",
    description:
      "The PlayBound-maintained online build of YSoccer, compiled from current upstream GPL source with direct-connect launcher arguments. Join a party server automatically — no manual IP entry — and use Assign Players to pick your slot before kickoff.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://ysoccer.sourceforge.io/",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-zip",
        url: "https://github.com/RyShoe8/playbound/releases/download/ysoccer-online-latest/ysoccer-online-windows.zip",
        exeHint: "ysoccer-online",
        connectArgs: ["--connect={host}", "--tcp-port={port}", "--udp-port={port}"],
        note: "PlayBound online build with direct dedicated-server join.",
      },
    },
    requirements: {
      min: "1.5 GHz CPU / 1 GB RAM / OpenGL 2.0 GPU / 200 MB storage",
      recommended: "Dual-Core 2.0 GHz CPU / 2 GB RAM / Dedicated GPU / USB Gamepads (1–4 players)",
    },
    features: ["Singleplayer", "Local Multiplayer", "Online Multiplayer", "Controller Support", "1–4 Players", "Custom Leagues", "Tactics Editor", "Team Editor", "DRM-Free", "Portable"],
    tags: ["Sports", "Soccer", "Football", "Retro", "Pixel Art", "Open Source"],
    aliases: ["YSoccer Windows", "YSoccer Online"],
    version: "PlayBound Online",
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "ysoccer",
    slug: "ysoccer-tournament",
    name: "YSoccer (Classic SWOS & Tournament Setup)",
    shortDescription: "Pre-configured classic 16-bit Sensible Soccer pitch layouts, custom formations, and 4-player controls.",
    description:
      "A tournament-tailored profile for YSoccer featuring classic Sensible Soccer pitch textures, tuned camera follow speeds, calibrated 4-player gamepad mappings, and legendary retro tactical formations. Uses the same PlayBound online build as the default edition so party play still works.",
    type: "enhanced",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://ysoccer.sourceforge.io/",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-zip",
        url: "https://github.com/RyShoe8/playbound/releases/download/ysoccer-online-latest/ysoccer-online-windows.zip",
        exeHint: "ysoccer-online",
        connectArgs: ["--connect={host}", "--tcp-port={port}", "--udp-port={port}"],
        note: "PlayBound online build with tournament preset metadata.",
      },
    },
    requirements: {
      min: "1.5 GHz CPU / 1 GB RAM / OpenGL 2.0 GPU",
      recommended: "Dual-Core 2.0 GHz CPU / 2 GB RAM / 4x USB Gamepads",
    },
    features: ["Local Multiplayer", "Online Multiplayer", "Controller Support", "Tournament Ready", "Classic SWOS Pitches", "Calibrated 4-Player Controls"],
    tags: ["Sports", "Tournament", "Retro", "SWOS", "Local PvP"],
    verificationLevel: "playbound_verified",
  },

  // --- Mr. Boom ---
  {
    gameSlug: "mrboom",
    slug: "retroarch",
    name: "Mr. Boom (RetroArch Edition)",
    shortDescription:
      "The libretro build, bundled with RetroArch so it installs and plays in one click.",
    description:
      "Mr. Boom's standalone Windows download is gone — the author's site no longer serves it, and upstream publishes source only. What is still maintained is the libretro core, which needs RetroArch to run it.\n\nThis edition installs RetroArch from its official buildbot, drops the Mr. Boom core beside it, and launches straight into the game. Nothing is redistributed by PlayBound: both downloads come from the projects' own servers.\n\nThe core carries its own game data, so there is no ROM to supply. Up to eight players locally.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://github.com/Javanaise/mrboom-libretro",
      github: "https://github.com/Javanaise/mrboom-libretro",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        /*
         * RetroArch publishes .7z only — no zip and no setup exe, on stable or
         * nightly. Windows' bundled tar reads the 7z container but is built
         * without LZMA, so the launcher ships a 7-Zip binary for this.
         */
        kind: "direct-7z",
        url: "https://buildbot.libretro.com/stable/1.19.1/windows/x86_64/RetroArch.7z",
        fileName: "RetroArch.7z",
        versionLabel: "1.19.1",
        exeHint: "retroarch",
        installRoot: "RetroArch-Win64",
        /*
         * Boot straight into the core rather than RetroArch's menu. These are
         * static args, so playGame passes them on an ordinary launch (see the
         * connectArgs handling in main.js — templated entries are join-only).
         * Paths are relative to the executable, which is also the launch cwd.
         */
        connectArgs: ["-L", "cores/mrboom_libretro.dll", "-f"],
        modLoader: {
          // Files only: RetroArch runs as shipped, it just needs the core.
          kind: "files",
          files: [
            {
              url: "https://buildbot.libretro.com/nightly/windows/x86_64/latest/mrboom_libretro.dll.zip",
              fileName: "mrboom_libretro.dll.zip",
              dest: "RetroArch-Win64/cores",
              extract: true,
              // Archive holds exactly this one file at its root.
              extractedMarker: "mrboom_libretro.dll",
            },
          ],
        },
        note: "Installs RetroArch plus the Mr. Boom core, both from their official builds.",
      },
    },
    features: ["Local Multiplayer", "8 Players", "Open Source", "No ROM Needed"],
    tags: ["Party", "Arcade", "Bomberman", "Local PvP"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "freedoom",
    slug: "ashes-2063",
    name: "Ashes 2063 & Afterglow",
    shortDescription:
      "Post-apocalyptic GZDoom total conversion. Standalone pack includes Episode 1, Afterglow, and Hard Reset on Freedoom.",
    description:
      "Ashes 2063 is Vostyok's post-apocalyptic GZDoom campaign set in the southeastern United States in 2063. Maps lean Build-engine: tight interiors, outdoor wreckage, and a lot of looting. Combat stays Doom-fast, but the cast is raiders, mutants, and scavengers rather than demons, with retrofit firearms, a journal, and a motorcycle between set pieces. The tone sits between Fallout and STALKER without copying either plot.\n\nPlayBound installs the ModDB standalone (currently 1.51) as a one-click zip. It bundles a known-good GZDoom build with Freedoom assets, so Doom II is not required. Inside the pack, Episode 1 is the Enriched Edition of Ashes 2063 (the original campaign plus Dead Man Walking), Episode 2 is Afterglow, and Hard Reset is the Afterglow prequel. Each episode launches separately; inventory and map progress do not carry over.\n\nPK3-only downloads still exist on ModDB for players who already run GZDoom plus Freedoom or Doom II. Afterglow is a large second campaign, not a map pack, and is the reason this edition's name includes both episodes.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 30,
    links: {
      website: "https://www.moddb.com/mods/ashes-2063",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-zip",
        url: "https://www.moddb.com/mods/ashes-2063/downloads/ashes-stand-alone-version-101",
        fileName: "AshesStandalone_V1_51.zip",
        versionLabel: "1.51",
        exeHint: "gzdoom|Ashes|ashes",
        note: "Ashes 2063 standalone 1.51 pack (GZDoom + Freedoom + Afterglow + Hard Reset), resolved from its ModDB file page at install time and checked against ModDB's MD5. The page slug says 1.01 but carries 1.51 (AshesStandalone_V1_51.zip).",
      },
    },
    requirements: {
      notes:
        "One-click standalone. Extracted pack includes GZDoom and Freedoom. Use the episode launcher for 2063, Afterglow, or Hard Reset. PK3-only installs on ModDB still need GZDoom plus Freedoom Phase 2 or Doom II.",
    },
    features: ["Singleplayer", "Story Campaign", "Vehicles", "Freedoom Standalone"],
    tags: ["Total Conversion", "GZDoom", "Post-Apocalyptic", "Freedoom"],
    aliases: ["Ashes 2063", "Ashes Afterglow", "Ashes Standalone", "Ashes: Hard Reset"],
    verificationLevel: "community_verified",
    faq: [
      {
        q: "Do I need Doom II?",
        a: "Not for the standalone. That pack uses Freedoom. The PK3-only files need GZDoom plus Freedoom Phase 2 or a legal Doom II IWAD.",
      },
      {
        q: "Is Afterglow included?",
        a: "Yes, in the 1.51 standalone, along with Hard Reset. Afterglow is a separate episode with its own launch option; it does not continue a 2063 save.",
      },
      {
        q: "Do I still go to ModDB?",
        a: "Not for this edition. PlayBound installs the mirrored standalone zip. ModDB remains the project page for news and PK3-only files.",
      },
    ],
  },
  {
    gameSlug: "freedoom",
    slug: "pirate-doom",
    name: "Pirate Doom!",
    shortDescription:
      "GZDoom pirate total conversion: 18 maps, reskinned monsters, cutlasses and flintlocks. Runs on Freedoom or Doom II.",
    description:
      "Pirate Doom! is Arch's GZDoom total conversion that rebuilds Doom II as a Caribbean raid. Every stock monster gets a pirate pass — peg-leg Cyberdemon, hat-flipping imps, braided pain elementals — and the arsenal swaps to a cutlass, flintlock, cannons, and a dynamite thrower in place of the BFG. There is no chainsaw. Freelook is the intended way to play.\n\nThe campaign is 18 action maps plus a credits/epilogue map, moving through ships, islands, caves, temples, and a circus, with Caribbean music and full cooperative and deathmatch support. The conversion can also ride other mapsets because the monster and weapon replacements are not locked to the bundled levels.\n\nVersion 1.8 is the last upstream package. Sounds mute on many GZDoom 1.9+ builds; the community 1.8b fix on ModDB is the one to grab for current GZDoom. PlayBound's Freedoom + GZDoom edition is a valid IWAD host. This is a ModDB download, not a one-click PlayBound zip.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 40,
    links: {
      website: "https://www.moddb.com/mods/pirate-doom",
      wiki: "https://www.doomworld.com/files/file/17722-pirate-doom/",
    },
    installMethod: "official_download",
    installConfig: {
      official_download: {
        url: "https://www.moddb.com/mods/pirate-doom/downloads",
        fileName: "PirateDoom.zip",
        sizeMB: 27,
      },
    },
    requirements: {
      notes:
        "Download PirateDoom v1.8b fixed for current GZDoom. Load with Freedoom Phase 2 or Doom II. Original v1.8 mutes many sounds on GZDoom 1.9 and newer.",
    },
    features: ["Singleplayer", "Co-Op", "Deathmatch", "Total Conversion"],
    tags: ["GZDoom", "Freedoom", "Humour"],
    aliases: ["Pirate Doom", "PirateDoom"],
    verificationLevel: "community_verified",
    faq: [
      {
        q: "Which download should I use?",
        a: "PirateDoom v1.8b fixed. The 2014 v1.8 package breaks sound on modern GZDoom. The standalone 'plays with other megawads' pack is optional if you want to drop the weapons and monsters onto a different mapset.",
      },
    ],
  },
  {
    gameSlug: "openttd",
    slug: "jgrpp",
    name: "JGR's Patchpack",
    shortDescription:
      "Separate OpenTTD build with extra signals, programming, and map tools. Installs beside vanilla, not as a NewGRF.",
    description:
      "JGR's Patchpack is Jonathan Rennison's long-running fork of OpenTTD. It is a different executable you install next to vanilla OpenTTD, not a NewGRF, AI, or Game Script. Multiplayer requires every player on the same jgrpp version; vanilla clients cannot join a patchpack server.\n\nThe extra surface is large: programmable signals, more flexible stations, extra map sizes and height levels, cargo dest, improved logic for breakdowns and infrastructure, and a pile of smaller UI and construction tools the trunk game has not taken. Savegames are not a free round-trip with vanilla — treat it as its own game with OpenGFX/OpenSFX (or original TTD baseset files) the same way you would stock OpenTTD.\n\nPlayBound installs the 64-bit Windows zip from JGRennison/OpenTTD-patches. macOS ships a universal dmg on the same tag; Linux has distro packages and a generic tarball. OpenGFX downloads on first run when no original graphics are present.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://github.com/JGRennison/OpenTTD-patches",
      github: "https://github.com/JGRennison/OpenTTD-patches",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "JGRennison/OpenTTD-patches",
        assetPattern: "openttd-jgrpp-.*-windows-win64\\.zip$",
        exeHint: "openttd",
        note: "JGR's Patchpack 64-bit Windows build. Keep vanilla OpenTTD installed separately if you still play standard servers.",
      },
    },
    features: ["Singleplayer", "Multiplayer", "NewGRF Support", "Programmable Signals"],
    tags: ["OpenTTD", "Fork", "Patchpack", "Simulation"],
    aliases: ["JGRPP", "JGR Patchpack", "OpenTTD JGR"],
    verificationLevel: "community_verified",
    faq: [
      {
        q: "Can I load this from OpenTTD's BaNaNaS menu?",
        a: "No. This is a separate OpenTTD binary. NewGRFs you already use (CZTR, av8, eGRVTS) still install through the patchpack's own content download once this build is running.",
      },
      {
        q: "Will my vanilla save open?",
        a: "Often one way, not back. Keep vanilla OpenTTD for trunk saves and play JGRPP in its own folder.",
      },
    ],
  },
  {
    gameSlug: "wolfenstein-enemy-territory",
    slug: "truecombat-elite",
    name: "TrueCombat: Elite",
    shortDescription:
      "Military-sim total conversion for Enemy Territory. Realistic weapons and objectives on ET: Legacy.",
    description:
      "TrueCombat: Elite (TC:E) is the long-running Enemy Territory conversion that throws out class-based Wolfenstein fantasy for a military simulator: weapon handling, hitboxes, and objective modes closer to early Call of Duty mixed with Counter-Strike, running on ET maps. Close Quarters Battle (CQB) is the companion indoor ruleset packaged with current community installers.\n\nThe live version is TC:E 0.49b. Classic 32-bit ET mods still matter here — ET: Legacy's x86 build is the engine community installers bundle, because x64 ETL will not load 32-bit mods. PlayBound's default ET: Legacy edition stays the stock etmain client; this edition is the TC:E installer path, not a replacement for vanilla ET.\n\nThere is no single upstream zip PlayBound can fetch. Community all-in-one installers (ET: Legacy + TC:E 0.49b + CQB 0.223 + optional maps) are what players actually use. This edition opens that download page.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 30,
    links: {
      website: "https://tc.oneladgames.com/",
      github: "https://github.com/chuckie1992/ETLegacy-TCE-0.49b",
    },
    installMethod: "official_download",
    installConfig: {
      official_download: {
        url: "https://tc.oneladgames.com/",
        fileName: "ETL-TCE-installer.exe",
        sizeMB: 823,
      },
    },
    requirements: {
      notes:
        "Community all-in-one installer. Prefer the ET: Legacy + TC:E package over dropping files into a Steam ET folder. 32-bit (x86) ET: Legacy is required for TC:E 0.49b.",
    },
    features: ["Multiplayer", "Objective Modes", "Realistic Weapons", "Community Servers"],
    tags: ["Total Conversion", "Military Sim", "ET: Legacy", "Tactical"],
    aliases: ["TC:E", "True Combat Elite", "TCE", "TrueCombat"],
    verificationLevel: "community_verified",
    faq: [
      {
        q: "Does this replace ET: Legacy?",
        a: "No. Keep PlayBound's ET: Legacy edition for vanilla etmain. TC:E is a separate install that bundles its own ETL x86 client plus the tcetest mod.",
      },
      {
        q: "Can I use the 64-bit ET: Legacy build?",
        a: "Not for this mod. TC:E 0.49b is 32-bit. Community installers ship ETL x86 for that reason.",
      },
    ],
  },
  {
    gameSlug: "openra",
    slug: "official",
    name: "OpenRA (Official)",
    shortDescription:
      "Stock OpenRA portable: Red Alert, Tiberian Dawn, and Dune 2000. Default client for this game.",
    description:
      "The official OpenRA Windows portable from OpenRA/OpenRA. Same recipe PlayBound already used when this game had no stored editions — Red Alert, Tiberian Dawn, and Dune 2000 in one client, with the project's own matchmaking.\n\nThis row exists so Combined Arms can be a choosable edition without replacing stock OpenRA. Keep this as the default if you want vanilla skirmish and the official servers.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://www.openra.net/",
      github: "https://github.com/OpenRA/OpenRA",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "OpenRA/OpenRA",
        assetPattern: "x64-winportable\\.zip$",
        exeHint: "RedAlert|OpenRA",
        connectArgs: ["Launch.Connect={host}:{port}"],
        note: "Official OpenRA x64 Windows portable. Combined Arms is a separate edition.",
      },
    },
    features: ["Multiplayer", "Skirmish", "Red Alert", "Tiberian Dawn", "Dune 2000"],
    tags: ["OpenRA", "RTS", "Official", "Portable"],
    aliases: ["OpenRA Official", "OpenRA Portable"],
    verificationLevel: "playbound_verified",
    faq: [
      {
        q: "Is this Combined Arms?",
        a: "No. This is stock OpenRA. Combined Arms is its own edition and installs a different portable client.",
      },
    ],
  },
  {
    gameSlug: "openra",
    slug: "combined-arms",
    name: "Combined Arms",
    shortDescription:
      "Cross-era Command & Conquer total conversion. Standalone OpenRA portable — stock OpenRA not required.",
    description:
      "Combined Arms mashes Tiberium, Red Alert, Dune, and later C&C factions into one competitive OpenRA client. It ships as its own Windows portable from Inq8/CAmod; you do not install stock OpenRA first.\n\nPlayBound's default OpenRA edition stays the official portable. This edition is the CA winportable: CombinedArms-*-x64-winportable.zip from GitHub releases. ModDB remains the project news page. The Combined Arms row on the Mods tab is left in place for anyone who already installed it that way.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://www.moddb.com/mods/command-conquer-combined-arms",
      github: "https://github.com/Inq8/CAmod",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "Inq8/CAmod",
        assetPattern: "CombinedArms-.*-x64-winportable\\.zip$",
        exeHint: "CombinedArms|OpenRA",
        note: "Combined Arms Windows portable. Does not need stock OpenRA.",
      },
    },
    features: ["Multiplayer", "Skirmish", "Total Conversion", "Portable Client"],
    tags: ["OpenRA", "Command & Conquer", "RTS", "Community"],
    aliases: ["CA", "CAmod", "Command & Conquer Combined Arms"],
    verificationLevel: "community_verified",
    faq: [
      {
        q: "Do I install OpenRA first?",
        a: "No. The winportable zip is a self-contained client. Stock OpenRA is the other edition on this game.",
      },
    ],
  },
  {
    gameSlug: "openra",
    slug: "tiberian-dawn-hd",
    name: "Tiberian Dawn HD",
    shortDescription:
      "OpenRA Tiberian Dawn with modern Command & Conquer Remastered 4K assets and artwork.",
    description:
      "Tiberian Dawn HD replaces the classic 1995 sprites with high-definition remastered assets while retaining OpenRA's modern netcode, fluid controls, and balance.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 30,
    links: {
      website: "https://github.com/OpenRA/TiberianDawnHD",
      github: "https://github.com/OpenRA/TiberianDawnHD",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "OpenRA/TiberianDawnHD",
        assetPattern: "x64-winportable\\.zip$",
        exeHint: "TiberianDawnHD|OpenRA",
        note: "Standalone OpenRA Tiberian Dawn HD portable client.",
      },
    },
    features: ["Singleplayer", "Multiplayer", "HD Graphics", "Classic RTS"],
    tags: ["OpenRA", "Tiberian Dawn", "Remaster", "HD"],
    aliases: ["TD HD", "OpenRA TD HD"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "openra",
    slug: "openhv",
    name: "OpenHV",
    shortDescription:
      "Original open-source sci-fi RTS built on the OpenRA engine with Hard Vacuum pixel art.",
    description:
      "OpenHV is an original, fully open-source real-time strategy game built on OpenRA, utilizing artwork from the unreleased 90s RTS Hard Vacuum with unique factions, soundtrack, and gameplay.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 50,
    links: {
      website: "https://www.openhv.net/",
      github: "https://github.com/OpenHV/OpenHV",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "OpenHV/OpenHV",
        assetPattern: "x64-winportable\\.zip$",
        url: "https://github.com/OpenHV/OpenHV/releases/download/20250725/OpenHV-20250725-x64-winportable.zip",
        fileName: "OpenHV-x64-winportable.zip",
        exeHint: "OpenHV",
        note: "OpenHV Windows portable release.",
      },
    },
    features: ["Singleplayer", "Multiplayer", "Original IP", "Pixel Art"],
    tags: ["OpenRA", "OpenHV", "Hard Vacuum", "Sci-Fi RTS"],
    aliases: ["Hard Vacuum", "Open HV"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "earth-2140-trilogy",
    slug: "opene2140",
    name: "OpenE2140 (Default modern engine)",
    shortDescription:
      "Earth 2140 on a modern engine — requires the GOG / licensed trilogy assets.",
    description:
      "OpenE2140 recreates Earth 2140 with modern rendering and netcode. Install the GOG Earth 2140 Trilogy first; OpenE2140 detects and copies the required .WD assets on first launch.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://opene2140.net/",
      github: "https://github.com/OpenE2140/OpenE2140",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "locate-then-zip",
        repo: "OpenE2140/OpenE2140",
        assetPattern: "OpenE2140-.*-x64-winportable\\.zip$",
        exeHint: "OpenE2140",
        connectArgs: ["Game.Mod=e2140", "Launch.Connect={host}:{port}"],
        note: "Requires Earth 2140 Trilogy game files (GOG). Locate the GOG install, then PlayBound overlays the OpenE2140 portable build.",
      },
    },
    features: ["Singleplayer", "Multiplayer", "Earth 2140", "Futuristic RTS"],
    tags: ["Earth 2140", "Retro RTS", "Open Source"],
    aliases: ["Earth 2140", "Open Earth 2140", "OpenE2140"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "openra",
    slug: "ra2",
    name: "Romanov's Vengeance (Red Alert 2)",
    shortDescription:
      "Community recreation of Red Alert 2 mechanics and factions on the OpenRA platform.",
    description:
      "OpenRA RA2 brings the Allied vs Soviet warfare of Red Alert 2 to the modern OpenRA platform with high framerate rendering, modern netcode, and updated lobby systems.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 70,
    links: {
      website: "https://github.com/MustaphaTR/Romanovs-Vengeance",
      github: "https://github.com/MustaphaTR/Romanovs-Vengeance",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "MustaphaTR/Romanovs-Vengeance",
        assetPattern: "Romanovs\\.Vengeance-.*-x64-winportable\\.zip$",
        exeHint: "Romanovs Vengeance|OpenRA",
        note: "Romanov's Vengeance x64 Windows portable, a maintained Red Alert 2 OpenRA client.",
      },
    },
    features: ["Singleplayer", "Multiplayer", "Red Alert 2", "Competitive"],
    tags: ["OpenRA", "Red Alert 2", "RA2", "Community"],
    aliases: ["OpenRA RA2", "RA2 OpenRA"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "luanti",
    slug: "official",
    name: "Luanti (Official)",
    shortDescription:
      "Stock Luanti / Minetest engine. Pick a game from ContentDB or the Mods tab after install.",
    description:
      "The official Luanti Windows build from luanti-org/luanti. Same recipe PlayBound used when this game had no stored editions.\n\nThis row stays the default so VoxeLibre can be a choosable edition without replacing the engine-only client. After install, Minetest Game and other packs still land from ContentDB or the Mods tab.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://www.luanti.org/",
      github: "https://github.com/luanti-org/luanti",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "luanti-org/luanti",
        assetPattern: "-win64\\.zip$",
        exeHint: "luanti|minetest",
        connectArgs: ["--go", "--address", "{host}", "--port", "{port}"],
        note: "Official Luanti 64-bit Windows build. VoxeLibre is a separate edition that overlays the game pack.",
      },
    },
    features: ["Singleplayer", "Multiplayer", "Mod Support", "Voxel Sandbox"],
    tags: ["Luanti", "Minetest", "Official", "Engine"],
    aliases: ["Minetest", "Luanti Official"],
    verificationLevel: "playbound_verified",
    faq: [
      {
        q: "Is VoxeLibre included?",
        a: "No. This is the engine. Use the VoxeLibre edition for a one-click survival game, or install packs from the Mods tab.",
      },
    ],
  },
  {
    gameSlug: "luanti",
    slug: "voxelibre",
    name: "VoxeLibre",
    shortDescription:
      "Luanti engine plus the VoxeLibre (MineClone2) survival game. One-click, no ContentDB browsing.",
    description:
      "VoxeLibre is the MineClone2 successor: a Minecraft-inspired survival sandbox on Luanti, GPL/CC-BY-SA, with no storefront monetisation. PlayBound installs the official Luanti win64 build, then overlays the ContentDB game package into games/mineclone2 and launches with --gameid mineclone2.\n\nStock Luanti stays the default edition. The VoxeLibre row on the Mods tab still one-clicks the same ContentDB zip into an existing Luanti install.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://content.luanti.org/packages/Wuzzy/mineclone2/",
      github: "https://github.com/VoxeLibre/VoxeLibre",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "luanti-org/luanti",
        assetPattern: "-win64\\.zip$",
        exeHint: "luanti|minetest",
        overlayUrl: "https://content.luanti.org/packages/Wuzzy/mineclone2/download/",
        overlayFileName: "mineclone2.zip",
        overlayDest: "games",
        launchArgs: ["--gameid", "mineclone2"],
        connectArgs: ["--go", "--address", "{host}", "--port", "{port}"],
        note: "Luanti 64-bit Windows plus VoxeLibre from ContentDB into games/. Launches mineclone2.",
      },
    },
    features: ["Singleplayer", "Multiplayer", "Survival", "Crafting"],
    tags: ["Luanti", "VoxeLibre", "MineClone2", "Sandbox"],
    aliases: ["MineClone2", "MineClone 2", "Voxe Libre"],
    verificationLevel: "community_verified",
    faq: [
      {
        q: "Why mineclone2 in the launch args?",
        a: "That is still the ContentDB technical name. The player-facing title is VoxeLibre.",
      },
    ],
  },
  {
    gameSlug: "luanti",
    slug: "mineclonia",
    name: "Mineclonia",
    shortDescription:
      "Lightweight, feature-rich voxel survival total conversion on the Luanti platform.",
    description:
      "Mineclonia is a high-performance survival game built for Luanti featuring survival mechanics, mob AI, farming, mining, and enchanting with low hardware requirements.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 30,
    links: {
      website: "https://content.luanti.org/packages/ryvnf/mineclonia/",
      github: "https://github.com/ryvnf/mineclonia",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "luanti-org/luanti",
        assetPattern: "-win64\\.zip$",
        exeHint: "luanti|minetest",
        overlayUrl: "https://content.luanti.org/packages/ryvnf/mineclonia/download/",
        overlayFileName: "mineclonia.zip",
        overlayDest: "games",
        launchArgs: ["--gameid", "mineclonia"],
        connectArgs: ["--go", "--address", "{host}", "--port", "{port}"],
        note: "Luanti win64 with Mineclonia survival game overlaid.",
      },
    },
    features: ["Singleplayer", "Multiplayer", "Survival", "Low-End PC Friendly"],
    tags: ["Luanti", "Mineclonia", "Survival", "Sandbox"],
    aliases: ["Mineclonia Luanti"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "luanti",
    slug: "nodecore",
    name: "NodeCore",
    shortDescription:
      "Abstract discovery-focused voxel crafting total conversion with zero GUI crafting tables.",
    description:
      "NodeCore is a deeply unique puzzle-survival game on Luanti. With zero text prompts, inventory crafting menus, or GUI windows, crafting happens purely through direct in-world physical interactions.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 40,
    links: {
      website: "https://content.luanti.org/packages/Warr1024/nodecore/",
      github: "https://github.com/nodecore-mt/nodecore",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "luanti-org/luanti",
        assetPattern: "-win64\\.zip$",
        exeHint: "luanti|minetest",
        overlayUrl: "https://content.luanti.org/packages/Warr1024/nodecore/download/",
        overlayFileName: "nodecore.zip",
        overlayDest: "games",
        launchArgs: ["--gameid", "nodecore"],
        note: "Luanti win64 with NodeCore game package overlaid.",
      },
    },
    features: ["Singleplayer", "Multiplayer", "Puzzle Crafting", "Abstract Voxel"],
    tags: ["Luanti", "NodeCore", "Puzzle", "Unique"],
    aliases: ["NodeCore"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "luanti",
    slug: "exile",
    name: "Exile",
    shortDescription:
      "Harsh wilderness survival total conversion with temperature, thirst, and primitive tech trees.",
    description:
      "Exile throws players into an unforgiving wilderness where temperature exposure, nutrition, thirst, and wildlife pose immediate threats. Advance from stone-age knapping to metallurgy.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 50,
    links: {
      website: "https://content.luanti.org/packages/Mantar/exile/",
      github: "https://github.com/Mantar/exile",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "luanti-org/luanti",
        assetPattern: "-win64\\.zip$",
        exeHint: "luanti|minetest",
        overlayUrl: "https://content.luanti.org/packages/Mantar/exile/download/",
        overlayFileName: "exile.zip",
        overlayDest: "games",
        launchArgs: ["--gameid", "exile"],
        note: "Luanti win64 with Exile survival game package overlaid.",
      },
    },
    features: ["Singleplayer", "Multiplayer", "Hardcore Survival", "Primitive Tech"],
    tags: ["Luanti", "Exile", "Wilderness Survival"],
    aliases: ["Exile Luanti"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "luanti",
    slug: "asuna",
    name: "Asuna",
    shortDescription:
      "Vibrant fantasy biome exploration and roleplaying total conversion for Luanti.",
    description:
      "Asuna provides a gentle, exploration-focused voxel RPG experience with lush custom biomes, flora, fauna, and architectural building materials.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 60,
    links: {
      website: "https://content.luanti.org/packages/EmptyStar/asuna/",
      github: "https://github.com/asuna-mt/asuna",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-zip",
        repo: "luanti-org/luanti",
        assetPattern: "-win64\\.zip$",
        exeHint: "luanti|minetest",
        overlayUrl: "https://content.luanti.org/packages/EmptyStar/asuna/download/",
        overlayFileName: "asuna.zip",
        overlayDest: "games",
        launchArgs: ["--gameid", "asuna"],
        note: "Luanti win64 with Asuna game package overlaid.",
      },
    },
    features: ["Singleplayer", "Multiplayer", "Exploration", "Fantasy Biomes"],
    tags: ["Luanti", "Asuna", "RPG", "Adventure"],
    aliases: ["Asuna Luanti"],
    verificationLevel: "community_verified",
  },
  // --- Earth 2140 Trilogy ---
  {
    gameSlug: "earth-2140-trilogy",
    slug: "official",
    name: "Earth 2140 Trilogy — GOG Master",
    shortDescription: "DRM-free GOG trilogy (Earth 2140 + mission packs).",
    description:
      "The licensed GOG Earth 2140 Trilogy. Required for OpenE2140, which copies .WD assets from this install on first launch.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: { website: "https://www.gog.com/en/game/earth_2140_trilogy" },
    installMethod: "official_download",
    installConfig: {
      official_download: {
        url: "https://www.gog.com/en/game/earth_2140_trilogy",
      },
    },
    features: ["Singleplayer", "Multiplayer", "Story Campaign"],
    tags: ["Classic", "RTS", "Sci-Fi"],
    aliases: ["Earth 2140 GOG"],
    verificationLevel: "official",
  },
  // --- Populous: The Beginning ---
  {
    gameSlug: "populous-the-beginning",
    slug: "official",
    name: "Populous: The Beginning — GOG Master (Default)",
    shortDescription: "DRM-free GOG release with Undiscovered Worlds.",
    description:
      "Bullfrog's Populous: The Beginning from GOG, including the Undiscovered Worlds expansion. Use the Populous Reincarnated edition for modern online Matchmaker play.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: { website: "https://www.gog.com/en/game/populous_the_beginning" },
    installMethod: "official_download",
    installConfig: {
      official_download: {
        url: "https://www.gog.com/en/game/populous_the_beginning",
      },
    },
    features: ["Singleplayer", "Multiplayer", "Story Campaign"],
    tags: ["Classic", "Strategy", "God Game"],
    aliases: ["Populous 3", "PTB GOG"],
    verificationLevel: "official",
  },
  {
    gameSlug: "populous-the-beginning",
    slug: "populous-reincarnated",
    name: "Populous Reincarnated — Matchmaker",
    shortDescription: "Community Matchmaker for online Populous: The Beginning.",
    description:
      "Populous Reincarnated's Matchmaker replaces the defunct EA lobby. Install the GOG master first, then download the Matchmaker from PopRe.net, point it at your Populous folder, and register a PopRe account.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://www.popre.net/",
    },
    installMethod: "external_installer",
    installConfig: {
      external_installer: {
        url: "https://www.popre.net/downloads.php",
        instructions:
          "Download Populous Matchmaker from PopRe. Requires the GOG Populous: The Beginning install.",
      },
    },
    features: ["Multiplayer", "Community Content", "Custom Maps"],
    tags: ["Classic", "Strategy", "Multiplayer"],
    aliases: ["PopRe", "Populous Matchmaker", "populous-reincarnated"],
    multiplayerGamingSteps: [
      { platform: "all", text: "Install Populous: The Beginning (GOG master edition) first." },
      { platform: "all", text: "Download and install the Populous Matchmaker from popre.net/downloads." },
      { platform: "all", text: "Register on PopRe.net, open the Matchmaker, and point it at your Populous folder." },
      { platform: "all", text: "Log in and host or join a game from the Matchmaker lobby." },
    ],
    verificationLevel: "community_verified",
  },
  // --- Pokémon Blaze Online ---
  {
    gameSlug: "pokemon-blaze-online",
    slug: "official",
    name: "Pokémon Blaze Online (64-bit Default)",
    shortDescription: "Official 64-bit desktop client for Windows, Linux, and macOS.",
    description:
      "The primary 64-bit client for Pokémon Blaze Online. Explore Kanto, Johto, Hoenn, and Sinnoh with full co-op battles, trading, and cross-platform sync.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://www.pokemonblazeonline.com/",
      discord: "https://discord.gg/QeZcXubj9y",
      forum: "https://forums.pokemonblazeonline.com/",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-zip",
        url: "https://pbo-downloads.s3.eu-central-003.backblazeb2.com/pbo-windows.zip",
        urlLinux: "https://d5umvyciulivv.cloudfront.net/pbo-linux.tar.gz",
        urlMac: "https://pbo-downloads.s3.eu-central-003.backblazeb2.com/pbo-mac.dmg",
        fileName: "pbo-windows.zip",
        versionLabel: "64-bit",
        exeHint: "pbo|PBO",
        knownExePaths: ["pbo.exe", "PBO.exe", "pbo"],
        note: "Official 64-bit native package. Linux downloads native tarball; macOS downloads DMG.",
      },
    },
    platforms: ["Windows", "Linux", "macOS"],
    features: ["Singleplayer", "Multiplayer", "Co-op", "Dedicated Servers", "Cross-play", "Controller Support", "Community Content"],
    tags: ["2D", "Pixel Art", "Open World", "Turn-Based", "Co-op"],
    hasControllerSupport: true,
    verificationLevel: "official",
  },
  {
    gameSlug: "pokemon-blaze-online",
    slug: "windows-32",
    name: "Pokémon Blaze Online (Windows 32-bit Legacy)",
    shortDescription: "Official 32-bit Windows client for older x86 machines.",
    description:
      "The official 32-bit legacy client build of Pokémon Blaze Online, maintained for older 32-bit Windows machines and low-spec systems.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://www.pokemonblazeonline.com/downloads",
      discord: "https://discord.gg/QeZcXubj9y",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-zip",
        url: "https://pbo-downloads.s3.eu-central-003.backblazeb2.com/pbo-windows-32.zip",
        fileName: "pbo-windows-32.zip",
        versionLabel: "32-bit Legacy",
        exeHint: "pbo|PBO",
        knownExePaths: ["pbo.exe", "PBO.exe"],
        note: "Official 32-bit x86 Windows package for legacy hardware.",
      },
    },
    platforms: ["Windows"],
    features: ["Singleplayer", "Multiplayer", "Co-op", "Dedicated Servers", "Controller Support", "Community Content"],
    tags: ["2D", "Pixel Art", "Open World", "Turn-Based", "Co-op"],
    hasControllerSupport: true,
    verificationLevel: "official",
  },
  // --- PokeMMO ---
  {
    gameSlug: "pokemmo",
    slug: "official",
    name: "PokeMMO Client (Portable Multi-Region)",
    shortDescription: "Official portable PokeMMO client uniting five handheld generations.",
    description:
      "The official portable cross-platform PokeMMO client. Run PokeMMO.exe on Windows or PokeMMO.sh on Linux. Supply your legally owned base ROMs (Pokémon Black/White required) on first launch.",
    type: "official",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    links: {
      website: "https://pokemmo.com/",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-zip",
        url: "https://dl.pokemmo.com/PokeMMO-Client.zip",
        urlLinux: "https://dl.pokemmo.com/PokeMMO-Client.zip",
        fileName: "PokeMMO-Client.zip",
        versionLabel: "Portable Client",
        exeHint: "PokeMMO|PokeMMO.exe|PokeMMO.sh",
        knownExePaths: ["PokeMMO.exe", "PokeMMO.sh"],
        note: "Official portable multi-region client. Supply Pokémon Black/White 1 ROM on first launch.",
      },
    },
    platforms: ["Windows", "Linux", "macOS"],
    features: ["Singleplayer", "Multiplayer", "Dedicated Servers", "Cross-play", "Controller Support", "Ranked Ladder", "Community Content"],
    tags: ["2D", "Pixel Art", "Competitive", "Turn-Based", "Open World"],
    hasControllerSupport: true,
    verificationLevel: "official",
  },
  {
    gameSlug: "star-wars-galactic-battlegrounds-saga",
    slug: "expanding-fronts",
    name: "Star Wars: Galactic Battlegrounds — Expanding Fronts",
    version: "1.5.5",
    shortDescription:
      "The definitive modern community expansion for Galactic Battlegrounds, introducing widescreen support, new civilizations, overhauled campaigns, and refined balance.",
    description:
      "Expanding Fronts is a massive, fan-created expansion that revitalizes Star Wars: Galactic Battlegrounds for modern systems. Building upon the classic Genie Engine foundation, it introduces entire new playable factions including the Resistance, First Order, Zann Consortium, and Geonosians, while expanding existing rosters with authentic units and technologies from across the Star Wars timeline.\n\nCritically, Expanding Fronts completely resolves resolution and rendering limitations of the 2001 release, integrating high-resolution widescreen rendering, smooth frame pacing, enhanced AI routines, and modernized multiplayer stability. It preserves full campaign compatibility alongside new and remastered scenarios, making it the premier way to experience Galactic Battlegrounds today.",
    type: "community",
    status: "active",
    visibility: "public",
    sortOrder: 1,
    branding: {
      heroImage:
        "https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/356500/library_600x900_2x.jpg",
    },
    links: {
      website: "https://www.moddb.com/mods/star-wars-galactic-battlegrounds-expanding-fronts",
      wiki: "https://expanding-fronts.fandom.com/wiki/SWGB:_Expanding_Fronts_Wiki",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "locate-then-zip",
        requiresBaseDir: true,
        overlayUrl:
          "https://mirror.playbound.club/launcher-packages/editions/star-wars-galactic-battlegrounds-saga/expanding-fronts/SWGB_EF_v1.5.5_Full5.zip",
        overlayFileName: "SWGB_EF_v1.5.5_Full5.zip",
        versionLabel: "1.5.5",
        exeHint: "battlegrounds_x2",
        baseExeHint: "battlegrounds_x1",
        knownExePaths: [
          "Game/battlegrounds_x2.exe",
          "battlegrounds_x2.exe",
          "Game/Expanding Fronts.exe",
          "Expanding Fronts.exe",
        ],
        note: "Requires a legitimate Star Wars: Galactic Battlegrounds Saga install (GOG or Steam). If already added to PlayBound, installation is one-click: PlayBound copies your base game files to a dedicated folder and applies Expanding Fronts, keeping your original untouched.",
        steps: [
          {
            platform: "windows",
            text: "Install Star Wars: Galactic Battlegrounds Saga from GOG or Steam on your system.",
          },
          {
            platform: "windows",
            text: "Click Install with PlayBound and select your Galactic Battlegrounds installation directory (containing battlegrounds_x1.exe).",
          },
          {
            platform: "windows",
            text: "PlayBound copies the base game assets and overlays the Expanding Fronts modern expansion files.",
          },
          {
            platform: "windows",
            text: "Click Play. The Expanding Fronts configurator will launch on first run to configure your desired widescreen resolution and visual preferences.",
          },
        ],
      },
    },
    platforms: ["Windows"],
    features: [
      "Singleplayer",
      "Multiplayer",
      "LAN Support",
      "Widescreen Support",
      "New Civilizations",
      "Custom Campaigns",
      "Balance Overhaul",
      "Modern AI",
    ],
    tags: [
      "Expanding Fronts",
      "Expanding Frontiers",
      "SWGB EF",
      "Community Expansion",
      "Modern RTS",
      "Star Wars",
    ],
    aliases: [
      "Expanding Frontiers",
      "SWGB Expanding Fronts",
      "SWGB EF",
      "Expanding Fronts 1.5",
    ],
    verificationLevel: "community_verified",
    verificationNote:
      "Verified against the official Expanding Fronts ModDB distribution and community installation standard.",
  },
  /*
   * HorizonXI — the only Final Fantasy XI route PlayBound installs.
   *
   * `isStandalone: true` is load-bearing and not decoration: the launcher
   * downloads a complete FFXI client, so this edition needs nothing from the
   * retail product, and `loadAccessGraph` reads that flag to stop the edition
   * inheriting the parent game's price. Set it false and a free server
   * resolves to VALUE and disappears from Free mode.
   *
   * There is deliberately no `official` edition row for retail FFXI. The parent
   * game carries `installSteps`, which is enough for `listedEditionsFromStored`
   * to synthesize the base edition itself — writing one by hand is the
   * duplicate-edition mistake the Alien Swarm cleanup was about.
   *
   * Install paths come from the Squirrel package: the release ships
   * `HorizonXI_Launcher-2.0.3-full.nupkg` containing `lib/net45/HorizonXI-Launcher.exe`,
   * so Squirrel lays down a stable stub at
   * %LOCALAPPDATA%\HorizonXI_Launcher\HorizonXI-Launcher.exe with the versioned
   * copy under app-<version>\.
   */
  {
    gameSlug: "final-fantasy-xi",
    slug: "horizon",
    name: "HorizonXI",
    shortDescription:
      "Free level-75-era private server. The launcher downloads the whole client — no retail copy, no subscription.",
    description:
      "HorizonXI is a volunteer-run Final Fantasy XI server that has been live since 17 December 2022, built on the AirSkyBoat codebase. Its premise is that Square Enix never raised the level cap above 75: it launched at Chains of Promathia content, has patched through Treasures of Aht Urhgan, and rebalances post-75 expansions downward into level-75 content instead of replacing it.\n\nEra-accurate where it matters — movement speed 40, 1.0 experience and crafting rates, equipment scaling disabled, Square Enix's own Treasure Hunter and drop-rate charts, a player-stocked auction house, no Trusts and no home-point warps. Jobs get light adjustments under a stated rule that every change must push a job toward its own identity, so all fifteen Chains of Promathia jobs are viable.\n\nCompletely free. The launcher installs the game client itself, so nothing needs buying. Single-box: one account per IP address and three characters, with IP exceptions available from the Discord for shared households.\n\nHorizonXI is an unaffiliated community project. All Final Fantasy XI content and images remain Square Enix's.",
    type: "private",
    status: "active",
    visibility: "public",
    isDefault: true,
    isStandalone: true,
    sortOrder: 10,
    serverName: "HorizonXI",
    version: "Treasures of Aht Urhgan (level cap 75)",
    languages: ["English"],
    platforms: ["Windows"],
    features: ["Multiplayer", "Team Play", "Controller Support", "Community Content", "Story Campaign"],
    tags: ["Classic", "Fantasy", "Open World", "Free To Play", "Retro"],
    hasControllerSupport: true,
    aliases: ["Horizon", "Horizon XI", "HorizonFFXI", "Horizon 75"],
    links: {
      website: "https://horizonxi.com/",
      discord: "https://discord.gg/horizonxi",
      wiki: "https://horizonffxi.wiki/",
      github: "https://github.com/HorizonFFXI/HorizonXI-Launcher-Binaries",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "github-installer",
        repo: "HorizonFFXI/HorizonXI-Launcher-Binaries",
        assetPattern: "^HorizonXI-Launcher-.*\\.Setup\\.exe$",
        exeHint: "HorizonXI-Launcher",
        knownExePaths: [
          "%LOCALAPPDATA%\\HorizonXI_Launcher\\HorizonXI-Launcher.exe",
          "%LOCALAPPDATA%\\HorizonXI_Launcher\\HorizonXI-Launcher_ExecutionStub.exe",
        ],
        registryTitles: ["HorizonXI Launcher", "HorizonXI_Launcher"],
        versionLabel: "Launcher 2.0.3",
        note:
          "Installs the official HorizonXI launcher (176 MB). The launcher then downloads the Final Fantasy XI client itself — keep 25 GB free while it runs; the finished client is about 16 GB. Register a free account on horizonxi.com first.",
        steps: [
          {
            platform: "all",
            text: "Register a free account at https://horizonxi.com and verify your email. There is nothing to buy — no retail copy, no Square Enix account, no subscription.",
          },
          {
            platform: "windows",
            text: "Click Install with PlayBound. It downloads and runs the official HorizonXI launcher installer from the project's GitHub releases.",
          },
          {
            platform: "windows",
            text: "Open the launcher, choose an install location, and let it download the client. Keep 25 GB free during installation.",
          },
          {
            platform: "all",
            text: "Create your character on the HorizonXI website — race, nation and appearance are chosen there, not in-game.",
          },
          {
            platform: "windows",
            text: "Start the game from the launcher and sign in with your HorizonXI account. Set resolution and enable approved add-ons from the launcher's own settings.",
          },
        ],
      },
    },
    requirements: {
      min: "Windows 7 64-bit · Dual-core 2 GHz CPU · 2 GB RAM · DirectX 9 GPU · 25 GB free during install",
      recommended: "Windows 10/11 · Quad-core CPU · 8 GB RAM · dedicated GPU · SSD",
      notes:
        "25 GB free is needed while the launcher downloads; the finished client settles at about 16 GB. Broadband required. One account per IP address — request an exception in the HorizonXI Discord if two people share a connection.",
    },
    hardwareRequirements: {
      min: {
        os: ["windows"],
        ramMB: 2048,
        storageMB: 25600,
        apis: ["dx9"],
        cpuText: "Dual-core 2 GHz CPU",
        gpuText: "DirectX 9 capable",
        cpuTier: "entry",
        gpuTier: "entry",
        notes: "Peak requirement is during install, not play",
      },
      recommended: {
        os: ["windows"],
        ramMB: 8192,
        storageMB: 17408,
        apis: ["dx9"],
        cpuText: "Quad-core CPU",
        gpuText: "Any dedicated GPU",
        cpuTier: "mid",
        gpuTier: "entry",
        notes: "An SSD matters far more than a GPU on a 2002 DX9 engine",
      },
      provenance: {
        source: "developer",
        sourceUrl: "https://horizonxi.com/play-now",
        verifiedAt: "2026-09-22",
      },
    },
    firstPlaySteps: [
      {
        platform: "all",
        text: "Pick a starting nation on the website — San d'Oria, Bastok or Windurst. It decides your early quests and your first city, not your ceiling.",
      },
      {
        platform: "windows",
        text: "Plug in a controller if you have one. The interface was designed for a PlayStation 2 pad and is noticeably better with one.",
      },
      {
        platform: "all",
        text: "Join a linkshell in your first session. Horizon is balanced around group play and levelling past the early twenties expects a party.",
      },
    ],
    multiplayerGamingSteps: [
      {
        platform: "all",
        text: "Horizon is one shared world, so there is no lobby to join — use a PlayBound Party for voice and presence alongside it.",
      },
      {
        platform: "all",
        text: "Form parties in-game with /invite, and use the website's Seeking list to find people looking for a group at your level.",
      },
      {
        platform: "all",
        text: "Two players behind one IP address need an exception from the HorizonXI Discord first. File it well ahead of a planned session.",
      },
    ],
    faq: [
      {
        q: "Do I need to own Final Fantasy XI?",
        a: "No. The HorizonXI launcher downloads a complete game client itself. No retail purchase, no Square Enix account and no monthly subscription.",
      },
      {
        q: "What content is available?",
        a: "Everything up to and including Treasures of Aht Urhgan, at a permanent level 75 cap, matching a retail patch date of 17 April 2006. Later expansions are planned but will be rebalanced into level-75 content rather than raising the cap.",
      },
      {
        q: "Can I dual-box or play alongside someone in my house?",
        a: "Not by default — one account per IP address and three characters. Shared households and LAN parties request an IP exception in the HorizonXI Discord, which needs filing in advance.",
      },
      {
        q: "Which add-ons are allowed?",
        a: "HorizonXI publishes explicit approved and prohibited lists on its add-ons page, and anything not on the allowed list is not permitted. The launcher can enable approved ones for you. Submit a Discord ticket to have a new one reviewed.",
      },
    ],
    verificationLevel: "community_verified",
    verificationNote:
      "Recipe and install flow verified against the project's own Play Now page and its GitHub release assets on 2026-09-22. Not yet installed end to end by PlayBound.",
  },
  {
    gameSlug: "morrowind",
    slug: "rebirth",
    name: "Morrowind Rebirth — Total Overhaul",
    version: "6.6",
    shortDescription:
      "Total overhaul rebalancing Vvardenfell with expanded cities, redesigned dungeons, new gear, and rebalanced magic.",
    description:
      "Morrowind Rebirth is a monumental total overhaul for The Elder Scrolls III: Morrowind. It enriches and expands every city and settlement on Vvardenfell, overhauls dungeons and wilderness encounter design, rebalances the entire economy and enchanting progression, adds hundreds of new weapons, armor, and clutter items, and refines creature level lists. Fully compatible with OpenMW.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 25,
    links: { website: "https://www.moddb.com/mods/morrowind-rebirth" },
    installMethod: "external_installer",
    installConfig: { external_installer: { url: "https://www.moddb.com/mods/morrowind-rebirth" } },
    features: ["Singleplayer", "Mod Support", "Community Content", "Story Campaign", "Total Overhaul"],
    tags: ["RPG", "Open World", "Total Overhaul", "Fantasy"],
    aliases: ["Morrowind Rebirth", "Rebirth"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "heroes-of-might-and-magic-3-complete",
    slug: "hota",
    name: "Heroes of Might and Magic III: Horn of the Abyss (HotA)",
    version: "1.7.2",
    shortDescription:
      "The definitive community expansion introducing the Cove and Factory factions, new campaigns, and online lobby.",
    description:
      "Horn of the Abyss (HotA) is the gold standard expansion for Heroes of Might and Magic III: Complete. It introduces two fully-developed new factions (the piratical Cove and the industrial-steampunk Factory), original story campaigns, simultaneous turns for multiplayer, an active built-in online lobby, naval battlefield mechanics, new neutral creatures, and tournament-caliber balance.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 15,
    links: { website: "https://h3hota.com/en/download" },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-installer",
        url: "https://download.h3hota.com/HotA_1.7.2_setup.exe",
        fileName: "HotA_1.7.2_setup.exe",
        versionLabel: "1.7.2",
        exeHint: "HotA|Heroes3",
        note: "Official HotA setup. Installs into your Heroes of Might and Magic III: Complete folder.",
      },
    },
    features: ["Singleplayer", "Multiplayer", "Competitive", "Community Content", "Turn-Based Strategy"],
    tags: ["Strategy", "Turn-Based", "Fantasy", "Expansion"],
    aliases: ["Horn of the Abyss", "HotA"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "heroes-of-might-and-magic-3-complete",
    slug: "wog",
    name: "Heroes of Might and Magic III: In the Wake of Gods (WoG / ERA 3)",
    version: "3.9.6",
    shortDescription:
      "Total conversion platform adding Commander battlefield units, creature experience, and modular ERM scripting.",
    description:
      "In the Wake of Gods (WoG) / ERA 3 is a comprehensive total conversion platform that transforms Heroes III mechanics. Heroes are accompanied into tactical combat by unique Commander avatars, creatures gain experience and ranks through battle, and the modular Event Related Model (ERM) scripting engine unlocks hundreds of configurable options, unique map dwellings, and customizable artifacts.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: { website: "https://heroes3wog.net/era-3-download-installation/" },
    installMethod: "external_installer",
    installConfig: { external_installer: { url: "https://heroes3wog.net/era-3-download-installation/" } },
    features: ["Singleplayer", "Community Content", "Total Conversion", "Turn-Based Strategy"],
    tags: ["Strategy", "Turn-Based", "Fantasy", "Total Conversion"],
    aliases: ["In the Wake of Gods", "WoG", "ERA 3"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "freelancer",
    slug: "discovery",
    name: "Discovery Freelancer — Living Universe MMO Edition",
    version: "5.0",
    shortDescription:
      "15-year community masterwork turning Freelancer into an open galaxy with 100+ systems and pilotable capital ships.",
    description:
      "Discovery Freelancer is an ongoing total conversion and multiplayer roleplay universe. It dramatically expands the Sirius sector with over 100 interconnected star systems, pilotable dreadnoughts, battleships, and carriers, constructible player bases, dynamic economy mechanics, and persistent community-hosted roleplay servers.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 20,
    links: { website: "https://discoverygc.com/" },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-installer",
        url: "https://discoverygc.com/files/DiscoveryFreelancerSetup.exe",
        fileName: "DiscoveryFreelancerSetup.exe",
        versionLabel: "5.0",
        exeHint: "Freelancer|Discovery",
        note: "Standalone installer featuring Discovery's official auto-updating game launcher.",
      },
    },
    features: ["Multiplayer", "MMO", "Community Content", "Space Sim"],
    tags: ["Space", "Sci-Fi", "MMO", "Flight"],
    aliases: ["Discovery Freelancer", "Discovery FL"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "freelancer",
    slug: "crossfire",
    name: "Freelancer: Crossfire — Total Conversion",
    version: "2.0",
    shortDescription:
      "Massive graphical and narrative expansion with 150+ systems, HD shaders, and new storyline.",
    description:
      "Crossfire is an expansive singleplayer and multiplayer total conversion for Freelancer. It integrates an updated graphics engine with real-time dynamic lighting, destructible space stations, 150+ solar systems, and a continuation campaign that takes Edison Trent beyond Sirius into deep alien territory.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 30,
    links: { website: "https://www.moddb.com/mods/crossfire" },
    installMethod: "external_installer",
    installConfig: { external_installer: { url: "https://www.moddb.com/mods/crossfire" } },
    features: ["Singleplayer", "Multiplayer", "Community Content", "Story Campaign", "Total Conversion"],
    tags: ["Space", "Sci-Fi", "Total Conversion"],
    aliases: ["Crossfire Freelancer", "Crossfire"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "freelancer",
    slug: "shattered-worlds",
    name: "Shattered Worlds: Warpath — Fleet Combat Edition",
    version: "1.6",
    shortDescription:
      "Tactical multiplayer total conversion focused on capital fleet battles, carrier logistics, and territory control.",
    description:
      "Shattered Worlds: Warpath re-engineers Freelancer into a tactical space warfare simulator. It emphasizes carrier flight operations, capital ship broadsides, electronic countermeasures, and strategic sector territorial conquest across dynamic faction fronts.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 40,
    links: { website: "https://www.moddb.com/mods/shattered-worlds-warpath" },
    installMethod: "external_installer",
    installConfig: { external_installer: { url: "https://www.moddb.com/mods/shattered-worlds-warpath" } },
    features: ["Multiplayer", "Community Content", "Tactical", "Space Sim"],
    tags: ["Space", "Sci-Fi", "Tactical"],
    aliases: ["Shattered Worlds", "Warpath"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "cataclysm-dda",
    slug: "bright-nights",
    name: "Cataclysm: Bright Nights — Standalone Tactical Fork",
    version: "0.9",
    shortDescription:
      "Standalone fork refocusing on tactical sci-fi combat, vehicle engineering, and electricity grids.",
    description:
      "Cataclysm: Bright Nights is an independent standalone fork of CDDA. It removes cumbersome micro-management mechanics to emphasize action-packed sci-fi survival, responsive bionics, robust electrical grid management, intuitive vehicle construction, and balanced endgame combat against mutagens and robotic horrors.",
    type: "community",
    status: "active",
    visibility: "public",
    isStandalone: true,
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://github.com/cataclysmbnteam/Cataclysm-BN",
      github: "https://github.com/cataclysmbnteam/Cataclysm-BN",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "direct-zip",
        url: "https://github.com/cataclysmbnteam/Cataclysm-BN/releases/download/cbn-0.9/cbn-windows-x64-tiles.zip",
        fileName: "cbn-windows-x64-tiles.zip",
        versionLabel: "0.9",
        exeHint: "cataclysm-tiles|cbn-tiles",
        note: "Standalone portable release. Unpacks and runs directly without requiring base CDDA.",
      },
    },
    features: ["Singleplayer", "Open Source", "Roguelike", "Standalone"],
    tags: ["Roguelike", "Survival", "Sci-Fi", "Post-Apocalyptic"],
    aliases: ["Cataclysm Bright Nights", "Cataclysm-BN", "CBN"],
    verificationLevel: "community_verified",
  },
  {
    gameSlug: "deus-ex-goty-edition",
    slug: "gmdx",
    name: "Deus Ex: GMDX — Augmented Edition",
    version: "1.2",
    shortDescription:
      "The premier modern overhaul for Deus Ex with advanced AI, refined balance, restored content, visual polish, and Lay-D Denton compatibility.",
    description:
      "GMDX: Augmented Edition is the definitive modernization of Ion Storm's classic immersive sim. Building upon the beloved foundation of GMDX v9 and vRSD, Augmented Edition introduces modern rendering and high frame rate support, rebalanced augmentations and weapon handling, refined enemy AI tactics, expanded audio design, and comprehensive quality-of-life improvements without compromising the design ethos of the original game.\n\nPlayBound features one-click install: it detects your legal GOG or Steam installation of Deus Ex: Game of the Year Edition, creates an isolated edition folder, and applies GMDX: Augmented Edition on top while leaving your original installation completely untouched.",
    type: "community",
    status: "active",
    visibility: "public",
    sortOrder: 10,
    branding: {
      heroImage:
        "https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/6910/library_600x900_2x.jpg",
    },
    links: {
      website: "https://www.moddb.com/mods/give-me-deus-ex-augmented-edition",
      github: "https://github.com/tunbridgep/gmdx-vrsd-fork",
      wiki: "https://deusex.fandom.com/wiki/GMDX",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "locate-then-nsis",
        requiresBaseDir: true,
        versionLabel: "GMDX AE 1.2 Lite",
        exeHint: "^GMDX_AE\\.exe$",
        baseExeHint: "DeusEx",
        knownExePaths: [
          "System/GMDX_AE.exe",
          "System\\GMDX_AE.exe",
        ],
        note: "Requires a legal Deus Ex: Game of the Year Edition install (GOG or Steam). PlayBound verifies the official GMDX AE 1.2 Lite installer, copies your base game to a dedicated folder, and installs GMDX there. Your original stays untouched.",
        steps: [
          {
            platform: "windows",
            text: "Install Deus Ex: Game of the Year Edition from GOG or Steam on your system.",
          },
          {
            platform: "windows",
            text: "Click Install with PlayBound. PlayBound detects your base game, copies it into a separate edition folder, downloads the official GMDX installer, and applies it to that copy.",
          },
          {
            platform: "windows",
            text: "Click Play to start GMDX_AE.exe from the separate edition folder.",
          },
        ],
      },
    },
    platforms: ["Windows"],
    features: [
      "Singleplayer",
      "Modern Renderer",
      "Overhauled AI",
      "Rebalanced Augmentations",
      "High Resolution Audio",
      "Quality of Life Fixes",
      "Lay-D Denton Support",
    ],
    tags: [
      "GMDX",
      "Augmented Edition",
      "Cyberpunk",
      "Immersive Sim",
      "Overhaul",
      "Community Remaster",
    ],
    aliases: [
      "GMDX",
      "GMDX AE",
      "Give Me Deus Ex",
      "GMDX Augmented Edition",
      "GMDX v10",
      "GMDX v9",
    ],
    verificationLevel: "community_verified",
    verificationNote:
      "GMDX AE 1.2 Lite from the author's ModDB release; installer MD5 verified before running against an isolated copy of a legal GOG or Steam Deus Ex GOTY installation.",
  },
  {
    gameSlug: "deus-ex-goty-edition",
    slug: "hx-coop",
    name: "Deus Ex: HX Co-op",
    version: "0.9.89.4",
    shortDescription: "Deus Ex's original campaign, now a shared operation through HX and PlayBound Connect.",
    description:
      "A patrol is easier to outsmart when one agent watches the cameras and another slips through the back door. HX brings friends into Deus Ex's campaign together; PlayBound sets up the same mod build on each PC. Host on your own computer through PlayBound Connect or choose a PlayBound server, which runs the dedicated HX host on our VPS. This edition copies your legal GOG or Steam GOTY installation into its own folder, applies Hanfling's original HX archive, and launches HX.exe. Your untouched master copy stays where it is. HX is still an alpha: normal campaign saves are unavailable, and GMDX is not compatible.",
    type: "enhanced",
    status: "active",
    visibility: "public",
    sortOrder: 20,
    links: { website: "https://builds.hx.hanfling.de/testing/", wiki: "https://wiki.deusexcoop.com/index.php?title=Installation" },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        kind: "locate-then-zip",
        requiresBaseDir: true,
        overlayUrl: DEUS_EX_HX_URL,
        overlayFileName: "HX-0.9.89.4.zip",
        versionLabel: "HX 0.9.89.4",
        exeHint: "^HX\\.exe$",
        baseExeHint: "DeusEx",
        knownExePaths: ["System/HX.exe", "System\\HX.exe"],
        note: "Requires your own Deus Ex GOTY 1.112fm installation. PlayBound copies it to a separate edition folder, applies HX, and launches System/HX.exe.",
        steps: [
          { platform: "windows", text: "Install Deus Ex GOTY from GOG or Steam. Each player needs their own copy." },
          { platform: "windows", text: "Click Install with PlayBound. Your base game is copied into a separate HX edition folder and the official HX archive is applied." },
          { platform: "windows", text: "Join the same PlayBound party. Choose My computer for a server on the leader's PC, or PlayBound server for an HX host on our VPS. Start the HX edition and connect through HX → Net Game → IP Address using the address and port shown in the party." },
        ],
      },
    },
    platforms: ["Windows"],
    features: ["Co-op", "Multiplayer", "Story Campaign", "PlayBound Connect", "Mod Support"],
    tags: ["Cyberpunk", "Immersive Sim", "Classic", "Co-op"],
    aliases: ["DXHX", "HX", "Deus Ex Co-op"],
    multiplayerGamingSteps: [
      { platform: "windows", text: "Everyone installs the PlayBound HX Co-op Edition and joins the same PlayBound party." },
      { platform: "windows", text: "Choose My computer to run HCC.exe on the leader's PC, or PlayBound server to run the dedicated HX host on our VPS. The leader can also host a listen game from HX → Net Game → Host Game → Listen Server." },
      { platform: "windows", text: "Friends open HX → Net Game, enter the address and port shown in the PlayBound party in the IP Address field, and click Connect. The VPS uses an assigned UDP port; a local host uses the party network." },
    ],
    faq: [
      { q: "Does this edition include Deus Ex?", a: "No. It needs a legal Deus Ex GOTY installation from GOG or Steam on each PC." },
      { q: "Does PlayBound host the game?", a: "Yes. Choose PlayBound server for a dedicated HX room on our VPS, or My computer for a dedicated or listen server on the party leader's PC. Every player still needs their own Deus Ex GOTY copy and HX edition." },
      { q: "Can I combine it with GMDX?", a: "No. HX and GMDX are separate editions." },
    ],
    verificationLevel: "playbound_verified",
    verificationNote: "The upstream HX archive and file layout were checked, and the VPS dedicated server passed an isolated spawn and UDP-bind test.",
  },
  {
    gameSlug: "stardew-valley",
    slug: "unlimited-players",
    name: "Stardew Valley: Unlimited Players",
    shortDescription: "Your own copy of Stardew Valley with SMAPI and Armitxes' Unlimited Players mod, so one farm can hold more than eight people.",
    description:
      "Unlimited Players by Armitxes is a small SMAPI mod that lifts the game's player and cabin cap. The host sets a new limit (ten by default) and builds extra cabins at Robin's. Only the host needs the mod; everyone else joins with an ordinary copy of the game.\n\nPlayBound finds your Steam or GOG install of Stardew Valley, adds SMAPI 4.5.2 and the mod to it, and launches the game through SMAPI. Your vanilla game is not replaced: start Stardew Valley from Steam or GOG and it runs without mods.\n\nThe mod was last updated in April 2024, for game version 1.6.3. Stardew's multiplayer code still changes, and the author warns that very large farms can behave unexpectedly.",
    type: "community",
    status: "active",
    // Hidden until the PlayBound team has installed and played it on a real farm.
    visibility: "hidden",
    isDefault: false,
    sortOrder: 20,
    links: {
      website: "https://www.curseforge.com/stardewvalley/mods/unlimited-players",
      github: "https://github.com/Armitxes/StardewValley_UnlimitedPlayers",
    },
    installMethod: "playbound_installer",
    installConfig: {
      playbound_installer: {
        // Stardew is paid: PlayBound adds the mods to the copy the player owns.
        kind: "external",
        url: "https://www.gog.com/en/game/stardew_valley",
        exeHint: "Stardew Valley",
        knownExePaths: [
          "%PROGRAMFILES(X86)%\\Steam\\steamapps\\common\\Stardew Valley\\Stardew Valley.exe",
          "%PROGRAMFILES(X86)%\\GOG Galaxy\\Games\\Stardew Valley\\Stardew Valley.exe",
          "C:\\GOG Games\\Stardew Valley\\Stardew Valley.exe",
          "Stardew Valley.exe",
        ],
        registryTitles: ["Stardew Valley"],
        note: "Install Stardew Valley from Steam or GOG. PlayBound adds SMAPI and Unlimited Players to it and launches through SMAPI.",
        modLoader: {
          kind: "files",
          testedGameVersion: "1.6.15",
          files: [
            {
              /*
               * SMAPI's own installer only copies internal/windows/install.dat
               * (a zip) into the game folder and then copies the game's
               * deps.json, which the copy-file fix below does. Unpacking that
               * inner archive is the whole install, with no console prompts.
               */
              url: "https://github.com/Pathoschild/SMAPI/releases/download/4.5.2/SMAPI-4.5.2-installer.zip",
              fileName: "SMAPI-4.5.2-installer.zip",
              dest: "",
              extract: true,
              innerArchive: "SMAPI 4.5.2 installer/internal/windows/install.dat",
              extractedMarker: "StardewModdingAPI.exe",
              version: "4.5.2",
            },
            {
              // CurseForge file 5267967 (2024_04_16_UnlimitedPlayers.zip, GPL-3.0).
              url: "https://www.curseforge.com/api/v1/mods/362847/files/5267967/download",
              fileName: "2024_04_16_UnlimitedPlayers.zip",
              dest: "Mods",
              extract: true,
              extractedMarker: "UnlimitedPlayers/manifest.json",
              version: "2024.4.16",
            },
          ],
        },
        fixes: {
          preferExe: [{ names: ["StardewModdingAPI.exe"], platforms: ["win32"], editions: ["unlimited-players"] }],
          configs: [
            {
              writer: "copy-file",
              path: "{exeDir}/StardewModdingAPI.deps.json",
              params: { from: "{exeDir}/Stardew Valley.deps.json" },
              platforms: ["win32"],
              editions: ["unlimited-players"],
            },
          ],
        },
      },
    },
    platforms: ["Windows"],
    features: ["Multiplayer", "Online Co-Op", "Mod Support"],
    tags: ["SMAPI", "Large Farms", "Co-op"],
    aliases: ["Stardew Unlimited Players", "Stardew Valley more than 8 players"],
    developerName: "Armitxes",
    credits: [
      { name: "Armitxes", role: "Unlimited Players", url: "https://github.com/Armitxes/StardewValley_UnlimitedPlayers" },
      { name: "Pathoschild", role: "SMAPI", url: "https://smapi.io" },
    ],
    license: "GPL-3.0 (mod), LGPL-3.0 (SMAPI)",
    multiplayerGamingSteps: [
      { platform: "windows", text: "Only the host needs this edition. Friends join with their normal copy of Stardew Valley." },
      { platform: "windows", text: "Host: launch through PlayBound, load or start a co-op farm, and build a cabin at Robin's for each extra player." },
      { platform: "windows", text: "Friends join from Co-op in the title menu, or through a Steam or GOG invite." },
    ],
    faq: [
      { q: "Does everyone need the mod?", a: "No. Only the host runs Unlimited Players; other players join with an unmodded game." },
      { q: "How many players does it allow?", a: "Ten by default. The host can change the limit through the mod." },
      { q: "Does it change my normal Stardew Valley?", a: "No. Launching from Steam or GOG starts the game without mods. Only PlayBound launches it through SMAPI." },
    ],
    verificationLevel: "playbound_verified",
  },
  {
    gameSlug: "star-wars-empire-at-war-gold-pack",
    slug: "browser-edition",
    name: "Empire at War: Browser Edition",
    shortDescription: "Empire at War and Forces of Corruption on a completely new engine that runs in your browser, using the copy of the game you already own.",
    description:
      "Glenn332's fan project rebuilds the Empire at War engine for the web. Open the site, point it at your own Empire at War folder, and play space skirmishes, land skirmishes, Galactic Conquest and online multiplayer in a browser tab. The game's files are read from your computer and are not supplied by the site.\n\nSteam Workshop and local mods can be loaded and stacked in the order you choose. The project is still in development, and its author lists Galactic Conquest as a work in progress.",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: false,
    sortOrder: 30,
    isStandalone: false,
    branding: {
      heroImage: "https://playeaw.com/icons/share.jpg",
    },
    links: {
      website: "https://playeaw.com/",
      github: "https://github.com/Glenn332/Empire-At-War-Browser-Edition",
      discord: "https://discord.gg/KMv48XHfQe",
    },
    installMethod: "browser",
    installConfig: {
      browser: {
        playUrl: "https://playeaw.com/play.html",
      },
    },
    requirements: {
      min: "A computer with a current version of Chrome, Edge, Brave or Firefox",
      notes: "Requires your own copy of Empire at War with Forces of Corruption, such as the Gold Pack. The chosen folder must contain both GameData and corruption.",
    },
    platforms: ["Web"],
    features: ["Singleplayer", "Multiplayer", "LAN Support", "Mod Support"],
    tags: ["Browser", "New Engine", "WebAssembly", "Open Source", "Strategy", "Star Wars"],
    aliases: ["playeaw", "Play EaW", "EaW Browser Edition", "Empire at War browser", "Forces of Corruption browser"],
    developerName: "Glenn332",
    credits: [
      { name: "Glenn332", role: "Browser engine", url: "https://github.com/Glenn332/Empire-At-War-Browser-Edition" },
      { name: "Petroglyph", role: "Original game" },
    ],
    license: "GPL-3.0-or-later (engine only)",
    longDescription: `Somewhere on your drive is a folder full of Star Destroyers. Empire at War: Browser Edition asks to borrow it, and then stages the war in a browser tab.

This is not a video stream of the old game, and it is not the original program squeezed through a compatibility layer. Glenn332 has written a new engine for Empire at War and Forces of Corruption that reads the ships, maps, sounds and rules from the copy you already own. The site supplies the engine. You supply the galaxy.

Space and land skirmishes are both here. Space battles bring the fleets, fighters and hardpoints, while land battles have reinforcement points, buildings, garrisons and turrets to fight over. Galactic Conquest is playable too, although the author still describes it as in progress. Multiplayer works over the internet or a local network through the game's familiar lobby screens, and multiplayer games can be saved.

What we love is the ambition behind the new engine. It was built with very large battles in mind, and the project's own benchmark goes all the way up to 400 ships per side. If you have ever looked at a respectable fleet and thought it needed several more fleets, you have found your people.

Mods come along as well. You can load Steam Workshop and local mods, choose their order, and keep different combinations in profiles. A large mod can take a few minutes to import and needs its full size in free space. Most are made for Forces of Corruption, so switch them off before playing the original game.

There are some rough edges to expect. The project keeps a public list of what is finished, simplified or missing. Bink movies do not play full screen yet, some visual effects are simplified, and it uses its own save format, so saves from the original game will not carry over. If you want the story campaigns exactly as Petroglyph made them, play the original Gold Pack.

The Browser Edition is an unofficial, non-commercial fan project. Petroglyph developed the original games, and the project is not affiliated with Petroglyph or Lucasfilm.`,
    whyWePickedIt: "A new engine that turns the Empire at War folder you already own into something you can play in a browser tab, with multiplayer and mods included, is too good an idea to leave off the list.",
    bestFor: ["Large space skirmishes", "Playing on a computer without installing the game's original engine", "Trying Workshop mods in a new engine"],
    notFor: ["Players who do not own Empire at War", "The original story campaigns", "Continuing saves from the original game"],
    firstPlaySteps: [
      { platform: "all", text: "Install your own copy of Empire at War with Forces of Corruption. The Gold Pack includes both." },
      { platform: "all", text: "If the game is in a protected folder such as Program Files, move it to one your browser can open, for example D:\\SteamLibrary or C:\\Games." },
      { platform: "all", text: "Press Play now, then choose the game folder that contains GameData and corruption." },
      { platform: "all", text: "If your browser cannot open folders, pack the game folder into a .tar file (about 4 GB) and import that instead. Zip and 7z files do not work." },
    ],
    multiplayerGamingSteps: [
      { platform: "all", text: "Each player opens the site and loads their own copy of the game." },
      { platform: "all", text: "Turn on the same mods in the same order, or turn them all off." },
      { platform: "all", text: "Set a commander name, open Multiplayer, and meet in the internet or LAN lobby." },
    ],
    faq: [
      { q: "Do I need to own Empire at War?", a: "Yes. The site does not include any of the game. You need your own copy of Empire at War with Forces of Corruption, such as the Gold Pack." },
      { q: "Does it upload my game?", a: "The site says it reads the game from the folder where it already sits. If you import an archive instead, it is stored in your browser." },
      { q: "Can I use my original saves?", a: "No. The Browser Edition uses its own save format and cannot read saves from the original game." },
      { q: "Does it work with mods?", a: "Yes. It loads Steam Workshop and local mods, and you can choose the order they load in. Not every kind of mod change is supported yet." },
      { q: "Does it work on a phone or tablet?", a: "The site can import a game archive on a phone or tablet, but touch support is only partly finished. A computer with a keyboard and mouse is the better choice." },
    ],
    verificationLevel: "playbound_verified",
  },
];

/** Clean display name for an edition pill/chip (e.g. removes trailing parenthesized subtitles). */
function formatEditionChipName(name: string): string {
  if (!name) return "";
  const cleaned = name.replace(/\s*\([^)]*\)/g, "").trim();
  return cleaned || name;
}

/**
 * The same tidying, applied to a game's editions together.
 *
 * The parenthetical is sometimes the only thing telling two editions apart.
 * YSoccer ships "YSoccer (Portable)" and "YSoccer (Tournament)"; formatted one
 * at a time they both became "YSoccer", so the launcher library listed two
 * editions under the game's own name and a player had no way to tell which was
 * which — or that they were different at all.
 *
 * A name is only shortened when the short form stays unique within the game.
 * Where it collides, every colliding edition keeps what it was actually
 * called, which is longer and correct.
 */
export function formatEditionChipNames(names: readonly string[]): string[] {
  const formatted = names.map((n) => formatEditionChipName(n));
  const counts = new Map<string, number>();
  for (const name of formatted) counts.set(name, (counts.get(name) || 0) + 1);
  return formatted.map((name, i) =>
    (counts.get(name) || 0) > 1 ? String(names[i] || name) : name
  );
}

/**
 * Returns distinct / non-generic editions for a game (excluding purely standard/fallback "official"
 * or "default" entries where no notable community/remaster/alternate editions exist).
 * If a game only has a single generic "official" or "default" edition, it returns empty [].
 */
export function getDisplayEditionsForGame(gameSlug: string): EditionSeed[] {
  const gameEditions = editions.filter(
    (e) => e.gameSlug === gameSlug && e.visibility !== "hidden" && e.status !== "archived"
  );
  if (gameEditions.length === 0) return [];

  // If the only edition is a generic official/default with no distinct custom branding
  if (
    gameEditions.length === 1 &&
    (gameEditions[0].slug === "official" || gameEditions[0].slug === "default") &&
    gameEditions[0].type === "official"
  ) {
    return [];
  }

  return gameEditions;
}
