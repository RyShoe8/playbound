"use strict";
const path = require("node:path");

function availableAddons(entry, platform = process.platform, arch = process.arch) {
  return (Array.isArray(entry?.addons) ? entry.addons : []).filter(addon => {
    for (const key of ["platforms", "architectures"]) {
      if (addon[key] != null && (!Array.isArray(addon[key]) || !addon[key].length)) throw new Error(`Invalid add-on ${key}`);
    }
    return (!addon.platforms || addon.platforms.includes(platform)) && (!addon.architectures || addon.architectures.includes(arch));
  });
}

function assertRequiredArchitecture(entry, platform = process.platform, arch = process.arch) {
  for (const addon of entry?.addons || []) {
    if (addon.required && (!addon.platforms || addon.platforms.includes(platform)) && addon.architectures && !addon.architectures.includes(arch)) {
      throw new Error(`This game's required content supports ${addon.architectures.join(", ")}; no ${arch} package is configured.`);
    }
  }
}

function selectedAddons(entry, selected = [], platform = process.platform, arch = process.arch) {
  const requested = new Set(Array.isArray(selected) ? selected : []);
  return availableAddons(entry, platform, arch).filter(addon => {
    return addon.required || requested.has(addon.id);
  }).map(addon => {
    if (!addon.fileName || /[\\/:\x00-\x1f]/.test(addon.fileName) || [".", ".."].includes(addon.fileName)) throw new Error("Unsafe add-on filename");
    if (addon.sha256 && !/^[a-f0-9]{64}$/i.test(addon.sha256)) throw new Error("Invalid add-on checksum");
    const dest = addon.dest || "";
    if (path.isAbsolute(dest) || dest.split(/[\\/]/).includes("..") || /[:\x00-\x1f]/.test(dest)) throw new Error("Unsafe add-on destination");
    return addon;
  });
}

module.exports = { selectedAddons, availableAddons, assertRequiredArchitecture };
