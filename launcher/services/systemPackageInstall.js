"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const execute = promisify(execFile);
const WRAPPER = "playbound-system-package.sh";

function packageForUrl(raw, platform = process.platform) {
  if (platform !== "linux") return null;
  try {
    const u = new URL(raw);
    if (u.origin !== "https://packages.debian.org" || u.username || u.password || u.search || u.hash) return null;
    return /^\/stable\/([a-z0-9][a-z0-9+.-]{1,79})$/.exec(u.pathname)?.[1] || null;
  } catch { return null; }
}

async function install(url, dir, { platform = process.platform, run = execute, io = fs, ask, signal } = {}) {
  const pkg = packageForUrl(url, platform);
  if (!pkg) throw new Error("Unsupported distribution package route");
  const options = { signal, timeout: 15_000, maxBuffer: 64 * 1024, env: { ...process.env, LC_ALL: "C" } };
  const guard = () => { if (signal?.aborted) throw Object.assign(new Error("Installation cancelled"), { code: "INSTALL_CANCELLED" }); };
  guard();
  try { await io.access("/etc/debian_version"); }
  catch { throw new Error("This install uses Debian/Ubuntu packages. On other Linux distributions, install the game with your software manager and use Locate in PlayBound."); }
  const installed = async () => {
    try { return (await run("/usr/bin/dpkg-query", ["-W", "-f=${db:Status-Status}", pkg], options)).stdout.trim() === "installed"; }
    catch (error) { if (error.code === 1) return false; throw error; }
  };
  if (!(await installed())) {
    let policy;
    try {
      policy = (await run("/usr/bin/apt-cache", ["policy", "--", pkg], options)).stdout;
    } catch (error) {
      guard();
      throw new Error("PlayBound could not check this game's Linux package availability. Refresh your software manager's package lists, then retry.", { cause: error });
    }
    guard();
    const candidate = /^\s*Candidate:\s*(\S+)\s*$/m.exec(policy)?.[1];
    if (!candidate || candidate === "(none)") {
      throw new Error("This game is not available from your configured Linux repositories. Refresh your software manager's package lists or use Locate for an existing installation. PlayBound will not add repositories or change your distribution.");
    }
    const answer = await ask({ title: "PlayBound setup: Linux game packages", eyebrow: "Game setup", icon: "runtime",
      message: "Install the game and its Linux dependencies",
      detail: "Your distribution's package manager will install this game and the engine libraries it needs. Linux may ask for your administrator password. The package manager will keep these files updated.",
      points: [`Package: ${pkg}`, "Uses your configured Debian/Ubuntu repositories.", "Removing the PlayBound entry will keep this system package and your saves."],
      buttons: ["Install game", "Cancel"], defaultId: 0, cancelId: 1 });
    guard();
    if (answer.response !== 0) throw Object.assign(new Error("Installation cancelled"), { code: "INSTALL_CANCELLED" });
    try {
      await run("/usr/bin/pkexec", ["/usr/bin/apt-get", "--assume-yes", "--no-remove", "install", "--", pkg], { ...options, timeout: 30 * 60_000, maxBuffer: 1024 * 1024 });
    } catch (error) {
      if (error.code === 126) throw Object.assign(new Error("Linux package installation cancelled"), { code: "INSTALL_CANCELLED" });
      throw new Error("Linux could not install the game package. Check your software manager for repository or authentication errors, then retry in PlayBound.", { cause: error });
    }
    guard();
    if (!(await installed())) throw new Error("The package manager did not finish installing the game.");
  }
  let binary;
  for (const prefix of ["/usr/games", "/usr/bin"]) {
    const candidate = path.posix.join(prefix, pkg);
    try { await io.access(candidate, 1); binary = candidate; break; } catch { /* try next */ }
  }
  if (!binary) throw new Error("Game package is installed, but its launcher was not found. Use Locate to select it.");
  guard();
  await io.mkdir(dir, { recursive: true });
  const exe = path.join(dir, WRAPPER);
  try { if ((await io.lstat(exe)).isSymbolicLink()) throw new Error("Unsafe package launcher path"); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  await io.writeFile(exe, `#!/bin/sh\nexec '${binary}' "$@"\n`, { mode: 0o755 });
  await io.chmod(exe, 0o755);
  return { exe, dir, version: "distribution-managed", installerManagedExternally: true };
}

module.exports = { packageForUrl, install, WRAPPER };
