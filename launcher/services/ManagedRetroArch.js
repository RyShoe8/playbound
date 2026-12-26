/** One PlayBound-managed RetroArch runtime shared by all libretro games. */
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");

const RETROARCH_VERSION = "1.19.1";

/**
 * libretro's build path and core suffix for this platform.
 *
 * Everything here was hardcoded to windows/x86_64 and .dll, so a Mac or Linux
 * player got a Windows RetroArch and Windows cores — silently, since nothing
 * checked. Every DOS-style ROM install and mrboom's RetroArch edition depend
 * on this, and libretro publish all three platforms under the same layout.
 */
const CORES = ["mrboom", "puae", "gambatte", "sameboy", "mgba", "snes9x", "genesis_plus_gx", "fceumm", "fbneo", "geolith"];

function retroPlatform(platform = process.platform) {
  if (platform === "darwin") return { path: "apple/osx/x86_64", coreExt: "dylib" };
  if (platform === "linux") return { path: "linux/x86_64", coreExt: "so" };
  return { path: "windows/x86_64", coreExt: "dll" };
}

/** RetroArch itself. macOS ships a disk image; the others ship a 7z. */
function retroArchUrl(platform = process.platform) {
  const { path: p } = retroPlatform(platform);
  const file = platform === "darwin" ? "RetroArch.dmg" : "RetroArch.7z";
  return `https://buildbot.libretro.com/stable/${RETROARCH_VERSION}/${p}/${file}`;
}

function coreUrl(core, platform = process.platform) {
  if (!CORES.includes(core)) return null;
  const { path: p, coreExt } = retroPlatform(platform);
  return `https://buildbot.libretro.com/nightly/${p}/latest/${core}_libretro.${coreExt}.zip`;
}

/*
 * Kept as an object because callers and tests read it as a map of every
 * supported core, and now resolved for the running platform rather than fixed
 * to Windows.
 */
const CORE_URLS = Object.fromEntries(CORES.map((c) => [c, coreUrl(c)]));
const RETROARCH_URL = retroArchUrl();

function coreForExtension(ext) {
  const clean = String(ext || "").toLowerCase().replace(/^\./, "");
  if (clean === "gb" || clean === "gbc") return "gambatte";
  if (clean === "gba") return "mgba";
  if (clean === "sfc" || clean === "smc") return "snes9x";
  if (clean === "md" || clean === "gen") return "genesis_plus_gx";
  if (clean === "nes") return "fceumm";
  if (clean === "neo") return "geolith";
  // Amiga floppy images. PUAE boots them with its built-in AROS Kickstart
  // replacement, so no Kickstart ROM has to be supplied or shipped.
  if (clean === "adf") return "puae";
  return null;
}

/**
 * Single-file images RetroArch plays directly: cartridge ROMs and Amiga
 * floppies. Shared by install (a download that is one of these is kept as is,
 * not extracted), the executable finder and Play, so the three agree.
 * `.zip` is deliberately absent — Neo Geo sets are zips, but so is almost
 * every game archive, so those are resolved by slug instead.
 */
const RETRO_IMAGE_RE = /\.(gb|gbc|gba|nes|sfc|smc|z64|n64|gen|neo|adf)$/i;

function isRetroImage(name) {
  return RETRO_IMAGE_RE.test(String(name || ""));
}

/**
 * Explicit core override keyed by game slug.
 *
 * Some ROM formats are ambiguous by extension alone — Neo Geo games ship as
 * .zip ROM sets, which could be anything. When the launcher knows the game
 * slug it can resolve the correct core here rather than guessing from the
 * file extension.  Adding a game is one line.
 */
const SLUG_CORE_OVERRIDES = {
  "baseball-stars": "fbneo",
  "baseball-stars-2": "fbneo",
  "super-sidekicks": "fbneo",
  "soccer-brawl": "fbneo",
  "skylance": "geolith",
};

function coreForSlug(slug) {
  return SLUG_CORE_OVERRIDES[String(slug || "").toLowerCase()] || null;
}

function managedRetroArchRoot(userDataPath) {
  return path.join(userDataPath, "runtimes", "retroarch");
}

/** Where each platform's package leaves the executable. */
function runtimeBinaryCandidates(current, platform = process.platform) {
  if (platform === "darwin") {
    return [
      path.join(current, "RetroArch.app", "Contents", "MacOS", "RetroArch"),
      path.join(current, "RetroArch"),
    ];
  }
  if (platform === "linux") {
    return [
      path.join(current, "RetroArch"),
      path.join(current, "retroarch"),
      path.join(current, "RetroArch-Linux-x86_64", "RetroArch-Linux-x86_64.AppImage"),
      path.join(current, "RetroArch-Linux-x86_64.AppImage"),
    ];
  }
  return [
    path.join(current, "retroarch.exe"),
    path.join(current, "RetroArch-Win64", "retroarch.exe"),
  ];
}

function runtimeBinary(root, platform = process.platform) {
  const current = path.join(root, "current");
  const candidates = runtimeBinaryCandidates(current, platform);
  return candidates.find((c) => fs.statSync(c, { throwIfNoEntry: false })?.isFile()) || candidates[0];
}

function coreBinary(root, core, platform = process.platform) {
  if (!CORES.includes(core)) return null;
  const { coreExt } = retroPlatform(platform);
  return path.join(
    // Keep downloaded cores outside the signed macOS app bundle.
    platform === "darwin" ? path.join(root, "current") : path.dirname(runtimeBinary(root, platform)),
    "cores",
    `${core}_libretro.${coreExt}`
  );
}

/** Player data, at each place a platform's RetroArch keeps it. */
const PLAYER_DATA_RE =
  /^(?:RetroArch-Win64\/|RetroArch\.app\/Contents\/(?:MacOS|Resources)\/|RetroArch-Linux-x86_64\/(?:RetroArch-Linux-x86_64\.AppImage\.home\/\.config\/retroarch\/)?)?(?:saves|states|system|config|screenshots|playlists|recordings|logs|retroarch[^/]*\.cfg)$/i;

/** Delete everything under dir except player data; returns whether dir is now empty. */
async function removeProgramFiles(dir, prefix) {
  let empty = true;
  for (const entry of await fsp.readdir(dir, { withFileTypes: true })) {
    const relative = `${prefix}${entry.name}`;
    const full = path.join(dir, entry.name);
    // The portable Linux home may contain custom saves outside the default paths.
    if (PLAYER_DATA_RE.test(relative) ||
        /^(?:RetroArch-Linux-x86_64\/)?RetroArch-Linux-x86_64\.AppImage\.home$/.test(relative)) {
      empty = false;
    } else if (entry.isDirectory()) {
      if (await removeProgramFiles(full, `${relative}/`)) await fsp.rmdir(full);
      else empty = false;
    } else {
      await fsp.rm(full, { force: true });
    }
  }
  return empty;
}

function createManagedRetroArch({ userDataPath, downloadTo, extractArchive, onProgress, onBeforeInstall }) {
  const root = managedRetroArchRoot(userDataPath);
  let runtimeJob = null;
  const coreJobs = new Map();

  async function prepareBinary(binary) {
    // An older extraction may already be present without the execute bit.
    if (process.platform !== "linux" || !binary.endsWith(".AppImage")) return;
    const file = await fsp.lstat(binary);
    if (!file.isFile()) throw new Error("Expected a regular RetroArch AppImage.");
    if (!(file.mode & 0o100)) await fsp.chmod(binary, (file.mode & 0o777) | 0o100);
  }

  /** @param {{ force?: boolean, confirmed?: boolean }} [opts] */
  async function ensureRuntime(opts = {}) {
    if (runtimeJob) return runtimeJob;
    let binary = runtimeBinary(root);
    if (!opts.force && fs.existsSync(binary)) {
      await prepareBinary(binary);
      return { ok: true, binary, shared: true, alreadyPresent: true };
    }
    runtimeJob = (async () => {
      /*
       * Named from the URL, not fixed to .7z: extractArchive dispatches on the
       * extension, and macOS serves a .dmg. A disk image saved as RetroArch.7z
       * would be handed to the 7z branch and fail.
       */
      const ext = RETROARCH_URL.toLowerCase().endsWith(".dmg") ? "dmg" : "7z";
      const temp = path.join(root, ".downloads", `RetroArch-${RETROARCH_VERSION}.${ext}`);
      try {
        if (!opts.confirmed && onBeforeInstall && !(await onBeforeInstall())) {
          return { ok: false, error: "RetroArch setup was cancelled." };
        }
        onProgress?.({ phase: "retroarch", message: "Preparing RetroArch to run this classic game…" });
        await fsp.mkdir(path.dirname(temp), { recursive: true });
        await downloadTo(RETROARCH_URL, temp);
        const current = path.join(root, "current");
        await fsp.mkdir(current, { recursive: true });
        await extractArchive(temp, current);
        binary = runtimeBinary(root);
        if (!fs.existsSync(binary)) {
          throw new Error(`RetroArch installed but its executable was not found at ${binary}`);
        }
        await prepareBinary(binary);
        return { ok: true, binary, shared: true };
      } catch (error) {
        return { ok: false, error: error?.message || String(error) };
      } finally {
        await fsp.rm(temp, { force: true }).catch(() => {});
        runtimeJob = null;
      }
    })();
    return runtimeJob;
  }

  async function ensureCore(core, opts = {}) {
    let target = coreBinary(root, core);
    const url = CORE_URLS[core];
    if (!target || !url) return { ok: false, error: `Unsupported RetroArch core: ${core}` };
    if (coreJobs.has(core)) return coreJobs.get(core);
    const job = (async () => {
      let temp;
      try {
        const runtime = await ensureRuntime();
        if (!runtime.ok) return runtime;
        target = coreBinary(root, core);
        if (!opts.force && fs.existsSync(target)) return { ok: true, corePath: target, binary: runtime.binary, alreadyPresent: true };
        const { coreExt } = retroPlatform();
        temp = path.join(root, ".downloads", `${core}_libretro.${coreExt}.zip`);
        onProgress?.({ phase: "retroarch", message: `Installing ${core.toUpperCase()} core…` });
        await fsp.mkdir(path.dirname(temp), { recursive: true });
        await downloadTo(url, temp);
        await fsp.mkdir(path.dirname(target), { recursive: true });
        await extractArchive(temp, path.dirname(target));
        if (!fs.existsSync(target)) throw new Error(`${core} core archive did not contain ${path.basename(target)}`);
        return { ok: true, corePath: target, binary: runtime.binary, shared: true };
      } catch (error) {
        return { ok: false, error: error?.message || String(error) };
      } finally {
        if (temp) await fsp.rm(temp, { force: true }).catch(() => {});
        coreJobs.delete(core);
      }
    })();
    coreJobs.set(core, job);
    return job;
  }

  /** Cores that have been downloaded so far, by name. */
  function installedCores() {
    return CORES.filter((core) => fs.existsSync(coreBinary(root, core)));
  }

  /** Download RetroArch and its cores again over the current copy. Saves stay. */
  async function reinstall() {
    const cores = installedCores();
    const runtime = await ensureRuntime({ force: true, confirmed: true });
    if (!runtime.ok) return runtime;
    for (const core of cores) {
      const result = await ensureCore(core, { force: true });
      if (!result.ok) return result;
    }
    return runtime;
  }

  /**
   * Remove RetroArch and its cores. Saves, save states, system ROMs and the
   * player's configuration live inside the same folder, so those are kept and
   * are picked up again by the next install.
   */
  async function uninstall() {
    const current = path.join(root, "current");
    if (!fs.existsSync(current)) return;
    // A running RetroArch locks its executable on Windows. Take that first, so
    // a refused uninstall leaves everything as it was.
    await fsp.rm(runtimeBinary(root), { force: true });
    await removeProgramFiles(current, "");
    await fsp.rm(path.join(root, ".downloads"), { recursive: true, force: true });
  }

  return { root: () => root, runtimeBinary: () => runtimeBinary(root), coreBinary: (core) => coreBinary(root, core), ensureRuntime, ensureCore, installedCores, reinstall, uninstall };
}

module.exports = {
  CORES,
  CORE_URLS,
  RETROARCH_URL,
  RETROARCH_VERSION,
  SLUG_CORE_OVERRIDES,
  coreBinary,
  coreForExtension,
  coreForSlug,
  coreUrl,
  createManagedRetroArch,
  isRetroImage,
  RETRO_IMAGE_RE,
  managedRetroArchRoot,
  retroArchUrl,
  retroPlatform,
  runtimeBinary,
  runtimeBinaryCandidates,
};
