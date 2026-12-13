"use strict";

const path = require("node:path");

/** Bounded locations only: never recursively crawl an entire drive or WindowsApps. */
function standardInstallationRoots({ drives = [], env = process.env } = {}) {
  const p = path.win32;
  const programRoots = [...drives.flatMap((drive) => [p.join(drive, "Program Files"), p.join(drive, "Program Files (x86)")]),
    env.ProgramFiles, env["ProgramFiles(x86)"], env.ProgramW6432].filter(Boolean);
  const storeFolders = ["GOG", "GOG Games", "Epic Games", "EpicGames", "EA Games", "Origin Games",
    "Ubisoft Games", "Ubisoft Game Launcher\\games", "Ubisoft\\Ubisoft Game Launcher\\games",
    "Battle.net", "Blizzard Entertainment", "XboxGames", "Amazon Games\\Library", "GOG Galaxy\\Games",
    "Riot Games", "Rockstar Games", "Microsoft Games", "Electronic Arts", "Activision", "Bethesda Softworks",
    "Amazon Games", "Legacy Games", "Humble Games Collection", "Game Jolt Games", "itch Games", "SquareEnix", "Grinding Gear Games", "ArenaNet", "LucasArts", "THQ", "Sierra", "Atari", "2K Games", "id Software"];
  const gameRoots = [
    ...require("./eaInventory").eaLibraryRoots(env),
    ...drives.flatMap((drive) => [p.join(drive, "Games"), ...storeFolders.flatMap((folder) => [p.join(drive, folder), p.join(drive, "Games", folder)])]),
    ...programRoots.flatMap((root) => [root, ...storeFolders.map((folder) => p.join(root, folder))]),
    ...(env.LOCALAPPDATA ? [p.join(env.LOCALAPPDATA, "Programs"), p.join(env.LOCALAPPDATA, "itch", "apps")] : []),
    ...(env.USERPROFILE ? [p.join(env.USERPROFILE, "Games")] : []),
  ];
  const steamRoots = [...drives.flatMap((drive) => ["Steam", "SteamLibrary", "Steam Library", "Games\\Steam", "Games\\SteamLibrary"].map((folder) => p.join(drive, folder))),
    ...programRoots.map((root) => p.join(root, "Steam"))];
  const epicManifestRoots = [p.join(env.ProgramData || p.join(env.SystemDrive || "C:", "ProgramData"), "Epic", "EpicGamesLauncher", "Data", "Manifests"),
    ...(env.LOCALAPPDATA ? [p.join(env.LOCALAPPDATA, "EpicGamesLauncher", "Saved", "Manifests")] : [])];
  const unique = (values) => [...new Map(values.map((value) => [value.toLowerCase(), value])).values()];
  return { gameRoots: unique(gameRoots), steamRoots: unique(steamRoots), epicManifestRoots: unique(epicManifestRoots) };
}

module.exports = { standardInstallationRoots };
