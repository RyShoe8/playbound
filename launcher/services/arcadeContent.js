"use strict";
const path = require("node:path");

// Parent sets from FBNeo src/burn/drv/neogeo/d_neogeo.cpp. This is an
// explicit Locate route only. Never replace a store executable with a sibling.
// Global Match is a separate PC release. kof97.zip is not that release.
const drivers = Object.freeze({
  "alpha-mission-ii": "alpham2",
  "garou-mark-of-the-wolves": "garou",
  "king-of-the-monsters-2-the-next-thing": "kotm2",
  "last-resort": "lresort",
  "samurai-shodown-iv-amakusas-revenge": "samsho4",
  "sengoku-2": "sengoku2",
  "the-last-blade-2": "lastbld2",
  "top-hunter-roddy-and-cathy": "tophuntr",
});

function archiveDriver(slug, file) {
  if (!Object.hasOwn(drivers, slug) || typeof file !== "string") return null;
  const driver = drivers[slug];
  // The save resolver requires the exact lowercase stem.
  return path.win32.basename(file) === driver + ".zip" ? driver : null;
}

function locateFilter(slug) {
  if (slug === "hindstrike-homebrew-retroarch") return { name: "Hind Strike (SNES)", extensions: ["sfc", "smc"] };
  if (Object.hasOwn(drivers, slug)) return { name: "FinalBurn Neo (" + drivers[slug] + ".zip)", extensions: ["zip"] };
  return null;
}

// Only a catalog route with no store, download or alternate edition can
// start a local cartridge picker. Arcade ZIPs remain explicit Locate actions.
function cartridgeInstallFilter(entry, platform = process.platform) {
  if (platform !== "win32" || entry?.kind !== "external" || entry.enabled === false ||
      entry.url || entry.urlWinArm64 || entry.steamAppId || entry.browserPlayable) return null;
  const filter = locateFilter(entry.slug);
  return filter?.extensions.includes("sfc") ? filter : null;
}

function hindStrikeFile(file) {
  return typeof file === "string" && /^hind[ _-]?strike(?:[ _-]+[(\[][a-z0-9 _-]+[)\]])*\.(?:sfc|smc)$/i.test(path.win32.basename(file));
}

function validateSelection(slug, file) {
  if (slug === "hindstrike-homebrew-retroarch") {
    if (!hindStrikeFile(file)) {
      throw new Error("Choose your own Hind Strike .sfc or .smc file.");
    }
  } else if (Object.hasOwn(drivers, slug) && !archiveDriver(slug, file)) {
    throw new Error("Choose the matching " + drivers[slug] + ".zip archive or locate the Windows executable.");
  }
}

// Bind only an explicitly selected archive or the managed process that
// launched it. The effective config and runtime are checked again on access.
function arcadeSaveRule(slug, ctx) {
  if ((ctx.platform || process.platform) !== "win32") return undefined;
  const launch = ctx.retroArchLaunch;
  if (slug === "hindstrike-homebrew-retroarch") {
    if (!hindStrikeFile(launch?.romPath ?? ctx.executable) ||
        (launch && (launch.core !== "snes9x" || (ctx.executable !== launch.runtimeBinary && ctx.executable !== launch.romPath)))) return undefined;
    return {
      verified: "https://docs.libretro.com/library/snes9x/ (cartridge battery save, when written)",
      path: { requires: "effective-retroarch", path: { core: "snes9x" } },
      notice: "Only an existing Snes9x battery save for the selected Hind Strike file can be backed up. A build without saved progress has nothing to sync. Emulator states are excluded.",
    };
  }
  const driverName = archiveDriver(slug, launch?.romPath ?? ctx.executable);
  if (!driverName || (launch && (launch.core !== "fbneo" || launch.driverName !== driverName ||
      (ctx.executable !== launch.runtimeBinary && ctx.executable !== launch.romPath)))) return undefined;
  return {
    verified: "FBNeo libretro.cpp g_autofs_path and per-game szMemoryCardFile",
    path: { requires: "effective-retroarch", path: { core: "fbneo", driverName } },
    notice: "Backs up FinalBurn Neo game memory and individual memory cards when present. Shared cards, save states and the Windows release are separate.",
  };
}

module.exports = { drivers, archiveDriver, hindStrikeFile, locateFilter, cartridgeInstallFilter, validateSelection, arcadeSaveRule };
