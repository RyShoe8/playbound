"use strict";

/**
 * Which file a fixed-URL download fetches, and what it is called on disk.
 *
 * Pure functions of the catalog entry and the platform, lifted out of
 * resolveDownload (services/main/core.js) so the rules can be tested by
 * calling them rather than by cutting their source out of a file.
 */
const path = require("path");

/**
 * The URL for this platform: urlMac / urlLinux override the Windows `url`.
 *
 * Apple ship two architectures and several projects build for both, so one
 * urlMac hands half of Mac users a slice they cannot run. 0 A.D. is the case:
 * macos-aarch64.dmg and macos-x86_64.dmg, and an Intel Mac given the first gets
 * nothing. urlMac stays the default — Apple Silicon, which is every Mac sold
 * since 2020 — and urlMacX64 is the Intel override. A recipe with only urlMac
 * keeps working exactly as before.
 */
function selectDownloadUrl(entry, platform = process.platform, arch = process.arch) {
  if (platform === "win32" && arch === "arm64" && entry.urlWinArm64) return entry.urlWinArm64;
  if (platform === "linux" && arch === "arm64" && entry.urlLinuxArm64) return entry.urlLinuxArm64;
  if (platform === "darwin" && entry.urlMac) {
    return arch !== "arm64" && entry.urlMacX64 ? entry.urlMacX64 : entry.urlMac;
  }
  if (platform === "linux" && entry.urlLinux) return entry.urlLinux;
  return entry.url;
}

/** The recipe checksum covers the default archive. A native override is
 * another file and can have its own digest from the download resolver. */
function selectedDownloadMd5(entry, download, platform = process.platform, arch = process.arch) {
  const isDefault = selectDownloadUrl(entry, platform, arch) === entry.url;
  return (isDefault && entry.checksumMd5) || download.md5;
}

/** Only the selected install destination determines the store. A standalone
 * build can also list a Steam app ID for detection or store information. */
function platformSteamRoute(entry, platform = process.platform, arch = process.arch) {
  if (!entry || entry.kind === "steamcmd" || entry.multiPassExclusive) return null;
  const raw = selectDownloadUrl(entry, platform, arch);
  if (!raw) return null;
  // Repository and build-based installers resolve their own downloads. Their
  // default URL can be a product page, even when Steam is optional.
  if (raw === entry.url && entry.kind && entry.kind !== "external" && !entry.kind.startsWith("direct-")) return null;
  if (entry.kind === "external") {
    const id = require("./steamEditions").steamAppIdFromLink(raw);
    if (id) return { url: raw, appId: id };
  }
  return steamStoreRoute(raw);
}

function steamStoreRoute(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.hostname !== "store.steampowered.com" || url.username || url.password || url.port) return null;
    const match = /^\/app\/(\d+)(?:\/[^?#]*)?$/.exec(url.pathname);
    return match ? { url: raw, appId: match[1] } : null;
  } catch { return null; }
}

/** Refuse a Windows-only installer on a Mac rather than download something that cannot run. */
function assertInstallableOnPlatform(entry, effectiveUrl, platform = process.platform) {
  if (
    platform === "darwin" &&
    (entry.kind === "direct-installer" || entry.kind === "direct-exe") &&
    !entry.urlMac &&
    /\.(exe|msi)$/i.test(String(effectiveUrl || entry.fileName || ""))
  ) {
    throw new Error(
      "This game only ships a Windows installer in the catalog. On Mac, use Locate to select the .app if you already installed it."
    );
  }
}

/**
 * The on-disk name for a download.
 *
 * `fileName` describes the Windows build, so a per-platform override must not
 * be allowed to keep it — the extension decides how the download is installed,
 * and 7KAA's Linux .tar.gz saved as 7kaa-install-win32.exe gets openPath'd as
 * an installer instead of extracted.
 *
 * The basename alone is not enough to catch it: SourceForge serves
 * .../7kaa-2.15.7-linux-x86-64.tar.gz/download, so the basename is "download"
 * and the real name is the segment before it. Scan from the end so that
 * trailing-segment shape resolves to the file rather than to some earlier
 * archive-looking directory.
 */
function downloadFileName(entry, effectiveUrl, platform = process.platform) {
  const platformName = platform === "darwin" ? entry.fileNameMac : platform === "linux" ? entry.fileNameLinux : null;
  if (platformName) {
    if (/[\\/:\x00-\x1f]/.test(platformName) || platformName === "." || platformName === "..") {
      throw new Error("Invalid platform download filename");
    }
    return platformName;
  }
  const overridden = effectiveUrl !== entry.url;
  let name = entry.fileName;
  try {
    const urlFileName = path.basename(new URL(effectiveUrl).pathname);
    if (overridden || !name || name === "download" || !name.includes(".")) {
      if (urlFileName && urlFileName !== "download" && urlFileName.includes(".")) {
        name = urlFileName;
      }
    }
  } catch {}
  if ((overridden && name === entry.fileName) || !name || name === "download" || !name.includes(".")) {
    try {
      const parts = new URL(effectiveUrl).pathname.split("/").filter(Boolean).reverse();
      const fromPath = parts.find((p) =>
        /\.(exe|zip|7z|rar|msi|dmg|pkg|jar|tar\.gz|tar\.xz|tar\.bz2|tar|tgz|appimage|bin)$/i.test(decodeURIComponent(p))
      );
      name = (fromPath && decodeURIComponent(fromPath)) || entry.fileName || `${entry.slug}.bin`;
    } catch {
      name = entry.fileName || `${entry.slug}.bin`;
    }
  }
  return name;
}

// A platform override can be a portable archive even when Windows uses setup.exe.
function isPortableArchive(name) {
  return /\.(zip|7z|rar|tar|tar\.gz|tar\.xz|tar\.bz2|tgz)$/i.test(String(name || ""));
}

// Some titles use a publisher handoff on Windows but offer managed
// packages elsewhere. Never interpret an arbitrary store URL as a file.
function nativePackageRoute(entry, platform = process.platform, arch = process.arch) {
  if (entry?.kind !== "external" || entry.steamAppId) return entry;
  const url = selectDownloadUrl(entry, platform, arch);
  if (platform === "linux" && require("./flatpakInstall").flatpakAppId(url, platform)) {
    return { ...entry, kind: "direct-zip" };
  }
  if (platform !== "darwin" || !entry.urlMac) return entry;
  const apps = {
    "cataclysm-dda": ["CleverRaven/Cataclysm-DDA", "Cataclysm.app"],
    srb2: ["STJr/SRB2", "Sonic Robo Blast 2.app"],
  };
  if (!Object.hasOwn(apps, entry.slug)) return entry;
  const [repo, exeHint] = apps[entry.slug];
  const prefix = "https://github.com/" + repo + "/releases/download/";
  if (!url.startsWith(prefix) || !/^[A-Za-z0-9_-][\w.-]*\/[\w.-]+\.dmg$/.test(url.slice(prefix.length))) return entry;
  return { ...entry, kind: "direct-zip", exeHint, checksumMd5: undefined, knownExePaths: [exeHint] };
}

/** Official downloads open in the browser. Never substitute another OS's installer. */
function officialEditionUrl(edition, platform = process.platform) {
  const config = edition.installConfig?.official_download;
  const key = { win32: "windows", darwin: "macos", linux: "linux" }[platform];
  const override = config?.platformUrls?.[key];
  const raw = override ?? (config?.url || edition.links?.website || edition.installAction?.href);
  const invalid = () => new Error("No valid official download for this platform.");
  if (typeof raw !== "string" || !/^https?:\/\/[^\s\\]+$/i.test(raw)) throw invalid();
  const url = new URL(raw);
  if (url.username || url.password || (override != null && url.protocol !== "https:")) throw invalid();
  if (platform !== "win32" && /\.(exe|msi)$/i.test(url.pathname)) throw invalid();
  if (platform !== "darwin" && /\.(dmg|pkg)$/i.test(url.pathname)) throw invalid();
  return raw;
}

module.exports = { officialEditionUrl, nativePackageRoute, selectDownloadUrl, selectedDownloadMd5, platformSteamRoute, steamStoreRoute, assertInstallableOnPlatform, downloadFileName, isPortableArchive };
