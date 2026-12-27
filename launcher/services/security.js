/**
 * security.js — the launcher's trust boundaries.
 *
 * Three questions live here: which origin may we treat as the API, which hosts
 * may we download an executable from, and which URLs may we hand to the OS.
 * They were spread through main.js as a wall of one-line host tests, which made
 * them hard to review and impossible to unit test — see security.test.js, which
 * checks this module against the original logic host-for-host.
 *
 * The download list is the one that matters most: the launcher runs what it
 * downloads, so this is what contains a compromised or rogue catalog entry.
 * Two rules when editing it:
 *
 *   1. Never use an unanchored substring test. "sourceforge.net" as a substring
 *      also accepts sourceforge.net.attacker.example.
 *   2. Prefer exactOrSubdomain() over hand-written endsWith chains.
 */

const { isEpicLauncherStoreLink } = require("./epicLauncher");

/** Exact host, or any subdomain of it. The safe default for an allowlist. */
function exactOrSubdomain(host, domain) {
  return host === domain || host.endsWith("." + domain);
}

/**
 * Domains trusted at the apex and below.
 *
 * Each entry means "this host or anything under it", so adding one grants every
 * subdomain — only list domains whose DNS we believe is controlled by the
 * project that owns the download.
 */
const DOWNLOAD_DOMAINS = [
  // ModDB's signed download CDN; GMDX is verified against the author's MD5.
  "dl.dbolical.com",
  // Project download sites reached by one-click recipes.
  "sourceforge.net",
  "gitlab.com",
  "zero-k.info",
  "hedgewars.org",
  "openarena.ws",
  "megaphilx.com",
  "villagersandheroes.com",
  "bzflag.org",
  "scummvm.org",
  "itch.io",
  "zandronum.com",
  // Wesnoth's own add-on downloads, for its community campaigns.
  "files.wesnoth.org",
  "archive.org",
  "codeberg.org",
  "myabandonware.com",
  "allegro.cc",
  "ballistica.net",
  "re-volt.io",
  "rvgl.org",
  // Official GameJolt build resolver and download CDN.
  "gamejolt.com",
  "gamejolt.net",
  // ET: Legacy's official download endpoint redirects to its release bucket.
  "etl-uploads.fra1.digitaloceanspaces.com",
  // PlayBound's Ceph S3 archive; signed URLs are issued by the site.
  "s3.rogly.net",
  /*
   * RetroArch and every libretro core the launcher manages — see
   * services/ManagedRetroArch.js. Both the emulator itself and the seven cores
   * behind it come from buildbot.libretro.com, so without this the whole
   * RetroArch path fails at the first download with "Download host not
   * allowed": Deadeus, Mrboom, and every other cartridge title.
   */
  "libretro.com",
  // Brewall's EverQuest map packs — see verifiedModsWave.ts.
  "eqmaps.info",
  // MMOs that ship their own installer — see launcherInstallBySlug in
  // platform/src/lib/data/launcherInstall.ts.
  "albiononline.com",
  "guildwars2.com",
  "arena.net",
  "lotro.com",
  "daybreakgames.com",
  "swtor.com",
  "runescape.com",
  "xsolla.com",
  /*
   * Daggerfall's free game-data overlay is a Dropbox share link
   * (www.dropbox.com/s/…?dl=1). That host is the download URL in the recipe;
   * Dropbox then redirects onto dropboxusercontent.com. Allow the share apex
   * so the first hop is not blocked, and keep the content CDN on the suffix
   * list below for the redirect.
   */
  "dropbox.com",
  // Bethesda's official TES: Arena freeware zip (cdnstatic.bethsoft.com).
  "bethsoft.com",
  // PlayBound VPS mirror, including mirror.playbound.club launcher packages.
  "playbound.club",
];

/**
 * Suffixes trusted only below the apex.
 *
 * These are shared-tenant CDNs and object stores: the apex belongs to the
 * provider, not to us, so only the subdomain form is meaningful. Note that
 * anyone can put a file on most of these — they are here because real catalog
 * downloads redirect through them, and the checksum in the recipe is what
 * actually authenticates the payload.
 */
const DOWNLOAD_SUFFIXES = [
  ".githubusercontent.com",
  ".adoptium.net",
  /*
   * Project sites whose apex was never allowed — the original rules paired a
   * named host (cdn., files., dl., releases., download., contentdb., content.)
   * with a dotted suffix, so only subdomains ever passed. Kept that way
   * deliberately: security.test.js compares against the original decision for
   * every host, and promoting these to the apex form fails it.
   */
  ".openttd.org",
  ".luanti.org",
  ".minetest.net",
  ".freeciv.org",
  ".xonotic.org",
  ".wildfiregames.com",
  ".flightgear.org",
  ".vercel-storage.com",
  ".gitlab-static.net",
  ".itch.zone",
  ".r2.cloudflarestorage.com",
  ".hwcdn.net",
  ".s3.amazonaws.com",
  ".cloudfront.net",
  ".fastly.net",
  ".akamaihd.net",
  ".azureedge.net",
  /*
   * Dropbox content CDN. Share links on dropbox.com redirect here (often
   * dl.dropboxusercontent.com, sometimes a deeper subdomain). The previous
   * ".dl.dropboxusercontent.com" suffix only matched hosts *under* that name,
   * so the apex itself was blocked after the redirect.
   */
  ".dropboxusercontent.com",
];

/** itch.io's mirror hosts. Anchored at both ends; see rule 1 above. */
const ITCHIO_MIRROR = /^itchio-mirror[a-z0-9-]*\.(hwcdn\.net|b-cdn\.net)$/;

/** Origins the settings UI may retarget as API base. */
const ALLOWED_API_BASE_HOSTS = new Set([
  "playbound.club",
  "www.playbound.club",
  "localhost",
  "127.0.0.1",
]);

/** Loopback may be plain http; everything else must be https. */
function isLoopback(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

function httpsOrLoopback(u) {
  return u.protocol === "https:" || (u.protocol === "http:" && isLoopback(u.hostname));
}

/**
 * @param {object} deps
 * @param {() => boolean} deps.isPackaged   Whether this is a shipped build.
 * @param {() => string}  deps.getApiBase   Current API origin; read lazily to
 *                                          avoid a cycle with settings.js.
 */
function createSecurity({ isPackaged, getApiBase }) {
  /** Hosts learned from catalog and edition payloads served by our own API. */
  const dynamicAllowedDownloadHosts = new Set();

  function registerDownloadHostFromUrl(rawUrl) {
    try {
      if (!rawUrl) return;
      const u = new URL(String(rawUrl));
      if (u.hostname) {
        dynamicAllowedDownloadHosts.add(u.hostname.toLowerCase());
      }
    } catch {
      /* ignore */
    }
  }

  function registerCatalogEntryHosts(entry) {
    if (!entry || typeof entry !== "object") return;
    registerDownloadHostFromUrl(entry.url);
    registerDownloadHostFromUrl(entry.urlWinArm64);
    registerDownloadHostFromUrl(entry.urlLinuxArm64);
    registerDownloadHostFromUrl(entry.downloadUrl);
    registerDownloadHostFromUrl(entry.overlayUrl);
    registerDownloadHostFromUrl(entry.coverImage);
    if (Array.isArray(entry.addons)) {
      for (const addon of entry.addons) {
        registerDownloadHostFromUrl(addon?.url);
      }
    }
    if (entry.installConfig && typeof entry.installConfig === "object") {
      for (const val of Object.values(entry.installConfig)) {
        if (!val || typeof val !== "object") continue;
        registerDownloadHostFromUrl(val.url);
        registerDownloadHostFromUrl(val.urlWinArm64);
        registerDownloadHostFromUrl(val.urlLinuxArm64);
        registerDownloadHostFromUrl(val.overlayUrl);
        for (const addon of Array.isArray(val.addons) ? val.addons : []) registerDownloadHostFromUrl(addon?.url);
      }
    }
  }

  /**
   * Whether a Vercel preview deployment may be trusted as an origin.
   *
   * "*.vercel.app whose name contains 'playbound'" is not a restriction: any
   * Vercel user can claim a project name carrying our brand. That matters more
   * than it looks, because the API base decides which catalog we trust and
   * catalog entries register their own download hosts — so accepting a
   * stranger's preview deployment ends in the launcher running that stranger's
   * binary. Previews stay available while developing and are refused outright
   * by a shipped build.
   */
  function isTrustedPreviewHost(host) {
    if (isPackaged()) return false;
    return host.endsWith(".vercel.app") && host.includes("playbound");
  }

  function isAllowedApiBase(raw) {
    try {
      const u = new URL(String(raw || "").replace(/\/$/, ""));
      if (!httpsOrLoopback(u)) return false;
      const host = u.hostname.toLowerCase();
      if (ALLOWED_API_BASE_HOSTS.has(host)) return true;
      if (isTrustedPreviewHost(host)) return true;
      return false;
    } catch {
      return false;
    }
  }

  function hostAllowedForDownload(hostname) {
    const host = String(hostname || "").toLowerCase();
    if (!host) return false;
    if (dynamicAllowedDownloadHosts.has(host)) return true;
    // Repository archive URLs redirect to this exact GitHub download host.
    if (host === "codeload.github.com") return true;
    // GitHub itself is pinned to the two apex forms; release asset traffic
    // arrives on githubusercontent and the objects-* hosts instead.
    if (host === "github.com" || host === "www.github.com") return true;
    if (host.endsWith(".github.com") && host.includes("objects")) return true;
    if (DOWNLOAD_DOMAINS.some((d) => exactOrSubdomain(host, d))) return true;
    if (DOWNLOAD_SUFFIXES.some((s) => host.endsWith(s))) return true;
    if (ITCHIO_MIRROR.test(host)) return true;
    try {
      const apiHost = new URL(getApiBase()).hostname.toLowerCase();
      if (host === apiHost) return true;
    } catch {
      /* ignore */
    }
    if (ALLOWED_API_BASE_HOSTS.has(host)) return true;
    if (isTrustedPreviewHost(host)) return true;
    return false;
  }

  function assertDownloadUrl(raw) {
    let u;
    try {
      u = new URL(String(raw || ""));
    } catch {
      throw new Error("Invalid download URL");
    }
    if (!httpsOrLoopback(u)) {
      throw new Error("Download URL must be https");
    }
    if (!hostAllowedForDownload(u.hostname)) {
      throw new Error(`Download host not allowed: ${u.hostname}`);
    }
    return u.toString();
  }

  /**
   * Schemes we will hand to the OS.
   *
   * Deliberately a short allowlist rather than a denylist: shell.openExternal
   * resolves whatever the OS has registered, so file:, and on Windows anything
   * from ms-msdt: to a custom handler installed by another app, would otherwise
   * be reachable from a catalog URL.
   */
  function assertOpenExternalUrl(raw) {
    let u;
    try {
      u = new URL(String(raw || ""));
    } catch {
      throw new Error("Invalid URL");
    }
    const proto = u.protocol.toLowerCase();
    if (proto === "https:") return u.toString();
    if (proto === "http:" && isLoopback(u.hostname)) return u.toString();
    if (proto === "mailto:") return u.toString();
    // Steam install / run deep links from catalog external recipes.
    if (proto === "steam:") return u.toString();
    // Only the reviewed Volleyball Legends experience. No launchData or arbitrary actions.
    if (u.href === "roblox://placeId=73956553001240") return u.href;
    if (/^playnite:\/\/playbound-library\/manage\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(u.href)) return u.href;
    // GOG catalog recipes may open one numeric product page in Galaxy. Keep
    // this narrower than allowing the protocol wholesale: shell.openExternal
    // must not expose arbitrary commands supported by a registered handler.
    if (
      proto === "goggalaxy:" &&
      u.hostname.toLowerCase() === "opengameview" &&
      /^\/\d+\/?$/.test(u.pathname) &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash
    ) {
      return u.toString();
    }
    // Only a complete, encoded Epic artifact with the installer action.
    if (/^com\.epicgames\.launcher:\/\/apps\/[\w-][\w.-]{0,127}%3A[\w-][\w.-]{0,127}%3A[\w-][\w.-]{0,127}\?action=installer$/.test(raw) && raw === u.href) return u.href;
    // Existing store page handoffs.
    if (isEpicLauncherStoreLink(u)) {
      return u.toString();
    }
    throw new Error(`Blocked external URL scheme: ${proto}`);
  }

  return {
    registerDownloadHostFromUrl,
    registerCatalogEntryHosts,
    isTrustedPreviewHost,
    isAllowedApiBase,
    hostAllowedForDownload,
    assertDownloadUrl,
    assertOpenExternalUrl,
    dynamicAllowedDownloadHosts,
  };
}

module.exports = { createSecurity, exactOrSubdomain, ALLOWED_API_BASE_HOSTS };
