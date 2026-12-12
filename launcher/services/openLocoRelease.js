"use strict";

// OpenLoco publishes debugging symbols alongside the playable portable archives.
// Match the exact tag and distribution so the symbols cannot win on sort order.
function openLocoReleaseAsset(release, platform = process.platform, arch = process.arch) {
  const packages = {
    win32: { x64: "windows-portable-x64.zip", ia32: "windows-portable-win32.zip", arm64: "windows-portable-x64.zip" },
    darwin: { arm64: "macos-arm64.zip", x64: "macos-x64.zip" },
    linux: { x64: "linux-x64.AppImage", arm64: "linux-arm64.AppImage" },
  };
  const suffix = packages[platform]?.[arch];
  if (!suffix || !release.tag_name) return null;
  const name = `OpenLoco-${release.tag_name}-${suffix}`.toLowerCase();
  return release.assets?.find(asset => asset.name?.toLowerCase() === name) || null;
}

module.exports = { openLocoReleaseAsset };
