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

function validateSelection(slug, file) {
  if (slug === "hindstrike-homebrew-retroarch") {
    if (!/^hind[ _-]?strike(?:[ _-]+[(\[].*?[)\]])*\.(?:sfc|smc)$/i.test(path.win32.basename(file))) {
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
  const driverName = archiveDriver(slug, launch?.romPath ?? ctx.executable);
  if (!driverName || (launch && (launch.core !== "fbneo" || launch.driverName !== driverName ||
      (ctx.executable !== launch.runtimeBinary && ctx.executable !== launch.romPath)))) return undefined;
  return {
    verified: "FBNeo libretro.cpp g_autofs_path and per-game szMemoryCardFile",
    path: { requires: "effective-retroarch", path: { core: "fbneo", driverName } },
    notice: "Backs up FinalBurn Neo game memory and individual memory cards when present. Shared cards, save states and the Windows release are separate.",
  };
}

module.exports = { drivers, archiveDriver, locateFilter, validateSelection, arcadeSaveRule };
