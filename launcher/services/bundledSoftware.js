"use strict";

/**
 * Everything PlayBound installs or ships that somebody else made, for the
 * software section of Settings › This PC.
 *
 * Each entry knows whether it is present, how to install, reinstall and remove
 * it, and how to prove it works. A check runs the real program (or asks the
 * real driver or service) rather than looking for a file, because a file that
 * exists and will not start is exactly the case a player needs to hear about.
 */

const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { COMPONENTS, promptComponent } = require("./setupComponents");

const JAVA_NEEDED = 17;
const IN_USE_CODES = new Set(["EPERM", "EACCES", "EBUSY"]);
const DGVOODOO_DLLS = ["DDraw.dll", "D3DImm.dll", "D3D8.dll", "D3D9.dll", "dx7vb.dll", "dx8vb.dll", "DirectDraw.AlphaBlend.dll"];

const GROUPS = [
  { id: "play", title: "Controllers and multiplayer", ids: ["vigem", "netbird"] },
  { id: "runtime", title: "Game runtimes", ids: ["java", "dotnet", "dosbox", "retroarch", "steamcmd", "dxvk", "flatpak"] },
  { id: "builtin", title: "Included in PlayBound", ids: ["dgvoodoo", "sevenzip"] },
];
const ONLY_ON = {
  vigem: ["win32"],
  dotnet: ["win32"],
  steamcmd: ["win32"],
  dgvoodoo: ["win32"],
  dxvk: ["linux"],
  flatpak: ["linux"],
};
const NETBIRD_GUIDES = {
  darwin: COMPONENTS.netbird.macInstallUrl,
  linux: "https://docs.netbird.io/get-started/install/linux",
};
const UNINSTALL_NAMES = { vigem: /^(?:Nefarius )?ViGEm ?Bus\b|^Nefarius Virtual Gamepad Emulation Bus/i, netbird: /^NetBird\b/i };

/** Run a program and always resolve, with its exit code and everything it printed. */
function runProgram(file, args, { timeout = 15_000 } = {}) {
  return new Promise((resolve) => {
    execFile(file, args, { timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
      resolve({
        code: error ? (typeof error.code === "number" ? error.code : null) : 0,
        timedOut: Boolean(error?.killed),
        output: `${stdout || ""}\n${stderr || ""}`.trim(),
        error: error ? error.message : null,
      });
    });
  });
}

/** Major version from `java -version`: 17 for "17.0.9", 8 for the old "1.8.0_392". */
function javaMajor(text) {
  const match = /version "(\d+)(?:\.(\d+))?/.exec(String(text || ""));
  if (!match) return null;
  return Number(match[1]) === 1 ? Number(match[2]) : Number(match[1]);
}

/** MSI product code of an installed program, from its Windows uninstall entry. */
function msiProductCode(entry) {
  const guid = /^\{[0-9a-f-]{36}\}$/i;
  if (guid.test(String(entry?.PSChildName || ""))) return entry.PSChildName;
  return /\/[xi]\s*"?(\{[0-9a-f-]{36}\})/i.exec(String(entry?.UninstallString || ""))?.[1] || null;
}

/** True when dotted version a is newer than b. */
function newerVersion(a, b) {
  const left = String(a || "").split(".").map(Number);
  const right = String(b || "").split(".").map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff) return diff > 0;
  }
  return false;
}

/** Run Windows Installer behind one administrator prompt; resolves its exit code. */
async function runMsiexec(args, run = runProgram) {
  const quoted = args.replace(/'/g, "''");
  const result = await run("powershell.exe", [
    "-NoProfile", "-NonInteractive", "-Command",
    `$ErrorActionPreference='Stop'; try { $p = Start-Process -FilePath 'msiexec.exe' -ArgumentList '${quoted}' -Verb RunAs -WindowStyle Hidden -Wait -PassThru } catch { exit 1223 }; exit $p.ExitCode`,
  ], { timeout: 5 * 60_000 });
  return result.code;
}

/** What a Windows Installer exit code means for the player. */
function msiOutcome(code, name, verb) {
  if (code === 0) return { ok: true };
  if (code === 3010 || code === 1641) return { ok: true, message: `Restart your PC to finish ${verb} ${name}.` };
  if (code === 1223 || code === 1602) return { ok: false, cancelled: true, error: "Cancelled at the Windows administrator prompt." };
  if (code === 1618) return { ok: false, error: "Windows is busy with another installation. Let it finish, then try again." };
  return { ok: false, error: `Windows Installer could not finish ${verb} ${name}${code == null ? "" : ` (code ${code})`}.` };
}

function readVersion(file) {
  try {
    return fs.readFileSync(file, "utf8").trim();
  } catch {
    return null;
  }
}

function createBundledSoftware(deps) {
  const {
    platform = process.platform,
    java, resolveSystemJava, dotnet, dosbox, retroarch, steamcmd, virtualLan,
    probeVigem, ensureVigem, releaseControllers, listUninstallEntries,
    sevenZipBinary, resourcesDir, runtimesDir, graphics, hasFlatpak,
    openWindowsApps, busyReason, onProgress,
    run = runProgram,
  } = deps;
  const working = new Set();

  const supported = (id) => !ONLY_ON[id] || ONLY_ON[id].includes(platform);
  const progress = (id) => (message) => onProgress?.({ phase: id, message });

  async function windowsEntry(id, entries) {
    if (platform !== "win32") return null;
    const rows = entries || (await listUninstallEntries());
    return rows.find((row) => UNINSTALL_NAMES[id].test(String(row.DisplayName || ""))) || null;
  }

  /** Remove a program Windows Installer put on this PC, or send the player to where they can. */
  async function uninstallWindowsProgram(id, name) {
    const entry = await windowsEntry(id);
    const code = msiProductCode(entry);
    if (!code) {
      await openWindowsApps();
      return { ok: true, manual: true, message: `Find ${name} in the Windows list that just opened and choose Uninstall.` };
    }
    return msiOutcome(await runMsiexec(`/x ${code} /quiet /norestart`, run), name, "removing");
  }

  /** State for the private runtimes, which are either PlayBound's copy, the PC's own, or absent. */
  function runtimeState({ managed, system = false, version = null, note = null }) {
    if (managed) return { installed: true, version, note, actions: ["reinstall", "uninstall"] };
    if (system) return { installed: true, system: true, version, note, actions: ["install"] };
    return { installed: false, note: "Downloads by itself the first time a game needs it.", actions: ["install"] };
  }

  const software = {
    vigem: {
      async state({ entries }) {
        const entry = await windowsEntry("vigem", entries);
        const installed = Boolean(entry) || Boolean((await probeVigem())?.ok);
        return {
          installed,
          version: entry?.DisplayVersion || null,
          note: installed ? null : "Needed for phone controllers, Couch Mode and remote friends' controllers.",
          actions: installed ? ["reinstall", "uninstall"] : ["install"],
        };
      },
      async check() {
        const probe = await probeVigem();
        return probe?.ok
          ? { ok: true, message: "The driver answered. Virtual controllers will work." }
          : { ok: false, message: probe?.reason || "The driver did not answer. Try Reinstall, then restart your PC." };
      },
      async install() {
        const result = await ensureVigem(progress("vigem"), { confirmed: true });
        return result?.ok ? { ok: true } : { ok: false, error: result?.reason || "The controller driver could not be installed." };
      },
      async reinstall() {
        releaseControllers?.();
        const removed = await uninstallWindowsProgram("vigem", "ViGEmBus");
        if (!removed.ok || removed.manual) return removed;
        const installed = await software.vigem.install();
        if (installed.ok) return { ...installed, message: removed.message };
        // The old driver stays loaded until a restart when Windows asked for one.
        return removed.message ? { ok: false, error: "Restart your PC, then choose Install to finish." } : installed;
      },
      uninstall() {
        releaseControllers?.();
        return uninstallWindowsProgram("vigem", "ViGEmBus");
      },
    },

    netbird: {
      async state({ entries }) {
        const cli = virtualLan.findCli();
        const entry = await windowsEntry("netbird", entries);
        const installed = Boolean(cli || entry);
        if (platform !== "win32") {
          return {
            installed,
            note: installed
              ? `Installed outside PlayBound. Remove it ${platform === "darwin" ? "with NetBird's own uninstaller" : "with your software manager"}.`
              : "Get it from NetBird, then come back and check it here.",
            actions: [],
            installUrl: installed ? null : NETBIRD_GUIDES[platform] || null,
          };
        }
        return {
          installed,
          version: entry?.DisplayVersion || null,
          note: installed ? null : "Needed for parties that play LAN or direct-connect games.",
          actions: installed ? ["reinstall", "uninstall"] : ["install"],
        };
      },
      async check() {
        const cli = virtualLan.findCli();
        if (!cli) return { ok: false, message: "NetBird's program is missing. Reinstall it to repair this." };
        const status = await run(cli, ["status"]);
        // Signed-out is the normal resting state: PlayBound signs in per party.
        return status.code === 0 || /NeedsLogin|Daemon status/i.test(status.output)
          ? { ok: true, message: "The network service is running and ready for a party." }
          : { ok: false, message: "NetBird is installed but its background service is not answering. Restart your PC, or reinstall it." };
      },
      async install() {
        const result = await virtualLan.autoInstallNetBird(progress("netbird"));
        return result?.ok ? { ok: true } : { ok: false, error: result?.error || "NetBird could not be installed." };
      },
      async reinstall() {
        const entry = await windowsEntry("netbird");
        const bundled = readVersion(path.join(resourcesDir, "netbird", "VERSION"));
        if (entry?.DisplayVersion && newerVersion(entry.DisplayVersion, bundled)) {
          return { ok: false, error: `This PC has NetBird ${entry.DisplayVersion}, newer than the ${bundled} PlayBound includes. If it isn't working, uninstall it first, then install.` };
        }
        progress("netbird")("Repairing NetBird. Approve the Windows administrator prompt if it appears…");
        const code = await runMsiexec(`/fvomus "${virtualLan.bundledMsiPath()}" /quiet /norestart`, run);
        // 1605 and 1638: the copy on this PC is a different release, so install over it.
        if (code === 1605 || code === 1638) return software.netbird.install();
        return msiOutcome(code, "NetBird", "repairing");
      },
      uninstall: () => uninstallWindowsProgram("netbird", "NetBird"),
    },

    java: {
      async state() {
        const managed = java.status();
        const system = !managed.installed && Boolean(resolveSystemJava());
        return runtimeState({
          managed: managed.installed, system, version: managed.installed ? managed.version : null,
          note: system ? "Using the Java already on this PC. You can add PlayBound's own copy if a game has trouble with it." : null,
        });
      },
      async check() {
        const bin = java.status().javaBin || resolveSystemJava();
        if (!bin) return { ok: false, message: "Java was not found." };
        // javaw.exe has no console to print to.
        const result = await run(bin.replace(/javaw\.exe$/i, "java.exe"), ["-version"]);
        const major = javaMajor(result.output);
        if (result.code !== 0 || !major) return { ok: false, message: "Java is present but would not start. Reinstall it to repair this." };
        return major >= JAVA_NEEDED
          ? { ok: true, message: `Java ${major} started normally.` }
          : { ok: false, message: `This PC has Java ${major}. Some games need Java ${JAVA_NEEDED} or newer, so install PlayBound's copy.` };
      },
      install: () => java.ensureManagedJava({ force: true }),
      reinstall: () => java.ensureManagedJava({ force: true }),
      uninstall: () => java.uninstall(),
    },

    dotnet: {
      async state() {
        const status = dotnet.status();
        const managed = Boolean(dotnet.findManagedDotNetRoot());
        const system = !managed && status.source === "system";
        return runtimeState({
          managed, system, version: managed ? status.version : null,
          note: system ? `Using the .NET ${status.major} already on this PC.` : null,
        });
      },
      async check() {
        const root = dotnet.status().root;
        if (!root) return { ok: false, message: ".NET was not found." };
        const result = await run(path.join(root, platform === "win32" ? "dotnet.exe" : "dotnet"), ["--list-runtimes"]);
        const found = new RegExp(`Microsoft\\.(?:WindowsDesktop|NETCore)\\.App (${dotnet.DOTNET_MAJOR}\\.\\S+)`).exec(result.output);
        return result.code === 0 && found
          ? { ok: true, message: `.NET ${found[1]} started normally.` }
          : { ok: false, message: ".NET is present but would not start. Reinstall it to repair this." };
      },
      install: () => dotnet.ensureManagedDotNet({ force: true, confirmed: true }),
      reinstall: () => dotnet.ensureManagedDotNet({ force: true, confirmed: true }),
      uninstall: () => dotnet.uninstall(),
    },

    dosbox: {
      state: async () => runtimeState({ managed: dosbox.status().installed }),
      async check() {
        const bin = dosbox.status().dosBoxBin;
        if (!bin) return { ok: false, message: "DOSBox was not found." };
        // Without these, DOSBox writes a settings file into the player's profile first.
        const result = await run(bin, ["-noprimaryconf", "-nolocalconf", "--version"]);
        const version = /version\s+v?(\d[\w.-]*)/i.exec(result.output)?.[1];
        return result.code === 0
          ? { ok: true, message: `DOSBox Staging${version ? ` ${version}` : ""} started normally.` }
          : { ok: false, message: "DOSBox is present but would not start. Reinstall it to repair this." };
      },
      install: () => dosbox.ensureManagedDosBox({ confirmed: true }),
      reinstall: () => dosbox.ensureManagedDosBox({ force: true, confirmed: true }),
      uninstall: () => dosbox.uninstall(),
    },

    retroarch: {
      async state() {
        const managed = fs.existsSync(retroarch.runtimeBinary());
        const cores = managed ? retroarch.installedCores().length : 0;
        return runtimeState({ managed, note: managed ? `${cores} ${cores === 1 ? "core" : "cores"} added so far.` : null });
      },
      async check() {
        const bin = retroarch.runtimeBinary();
        if (!fs.existsSync(bin)) return { ok: false, message: "RetroArch was not found." };
        const result = await run(bin, ["--version"]);
        if (result.code !== 0) return { ok: false, message: "RetroArch is present but would not start. Reinstall it to repair this." };
        const broken = retroarch.installedCores().filter((core) => fs.statSync(retroarch.coreBinary(core)).size === 0);
        return broken.length
          ? { ok: false, message: `RetroArch starts, but these cores are damaged: ${broken.join(", ")}. Reinstall it to repair them.` }
          : { ok: true, message: "RetroArch started normally." };
      },
      install: () => retroarch.ensureRuntime({ confirmed: true }),
      reinstall: () => retroarch.reinstall(),
      uninstall: () => retroarch.uninstall(),
    },

    steamcmd: {
      state: async () => runtimeState({ managed: steamcmd.installed() }),
      async check() {
        if (!steamcmd.installed()) return { ok: false, message: "SteamCMD was not found." };
        // It updates itself on start, which can take a couple of minutes.
        const result = await run(steamcmd.binary(), ["+quit"], { timeout: 3 * 60_000 });
        // 7 is SteamCMD's own "updated and restarted" exit.
        return result.code === 0 || result.code === 7
          ? { ok: true, message: "SteamCMD started and is up to date." }
          : { ok: false, message: result.timedOut
              ? "SteamCMD did not finish starting. Check your connection and try again."
              : "SteamCMD could not start or update. Check your connection, or reinstall it." };
      },
      install: async () => { await steamcmd.ensureInstalled({ confirmed: true }); },
      reinstall: async () => { await steamcmd.ensureInstalled({ confirmed: true, force: true }); },
      uninstall: () => steamcmd.uninstall(),
    },

    dxvk: {
      state: async () => runtimeState({ managed: graphics.dxvkState(runtimesDir) !== "missing", version: graphics.DXVK.version }),
      async check() {
        return graphics.dxvkState(runtimesDir) === "ok"
          ? { ok: true, message: `DXVK ${graphics.DXVK.version} is complete and unmodified.` }
          : { ok: false, message: "The DXVK download is missing or damaged. Reinstall it to repair this." };
      },
      install: async () => { await graphics.ensureDxvk(runtimesDir); },
      reinstall: async () => { await graphics.ensureDxvk(runtimesDir, { force: true }); },
      uninstall: () => fs.promises.rm(path.join(runtimesDir, "dxvk"), { recursive: true, force: true }),
    },

    flatpak: {
      async state() {
        const installed = await hasFlatpak();
        return {
          installed,
          note: installed ? "Part of your Linux system." : null,
          actions: [],
          installUrl: installed ? null : COMPONENTS.flatpak.url,
        };
      },
      async check() {
        const result = await run("flatpak", ["--version"]);
        return result.code === 0
          ? { ok: true, message: `${result.output} started normally.` }
          : { ok: false, message: "Flatpak is not answering. Repair it with your software manager." };
      },
    },

    dgvoodoo: {
      state: async () => ({ installed: true, builtin: true, note: null, actions: [] }),
      async check() {
        const missing = DGVOODOO_DLLS.filter((name) => {
          try {
            return !graphics.peArchitecture(path.join(resourcesDir, "dgvoodoo-ms-x86", name));
          } catch {
            return true;
          }
        });
        return missing.length
          ? { ok: false, message: `Missing or damaged: ${missing.join(", ")}. Security software may have removed them. Reinstall PlayBound to restore them.` }
          : { ok: true, message: "All compatibility files are in place." };
      },
    },

    sevenzip: {
      state: async () => ({ installed: true, builtin: true, note: null, actions: [] }),
      async check() {
        const bin = sevenZipBinary();
        const result = bin ? await run(bin, ["i"]) : null;
        const version = /7-Zip[^\d]*(\d+\.\d+)/.exec(result?.output || "")?.[1];
        return result?.code === 0
          ? { ok: true, message: `7-Zip${version ? ` ${version}` : ""} started normally.` }
          : { ok: false, message: "7-Zip would not start. Reinstall PlayBound to restore it." };
      },
    },
  };

  async function describe(id, context) {
    const component = COMPONENTS[id];
    let state;
    try {
      state = await software[id].state(context);
    } catch (error) {
      state = { installed: false, note: error?.message || "Could not read its status.", actions: [] };
    }
    return { ...promptComponent(id), about: component.about, canCheck: state.installed, ...state };
  }

  /** Everything relevant to this operating system, grouped for display. */
  async function list() {
    const context = { entries: platform === "win32" ? await listUninstallEntries() : [] };
    return Promise.all(GROUPS.map(async (group) => ({
      id: group.id,
      title: group.title,
      items: await Promise.all(group.ids.filter(supported).map((id) => describe(id, context))),
    })));
  }

  /** Run "check", "install", "reinstall" or "uninstall" for one entry. */
  async function perform(id, action) {
    const target = Object.hasOwn(software, id) && supported(id) ? software[id] : null;
    if (!target || !["check", "install", "reinstall", "uninstall"].includes(action) || !target[action]) {
      return { ok: false, error: "That action isn't available on this PC." };
    }
    if (working.has(id)) return { ok: false, error: `PlayBound is already working on ${COMPONENTS[id].name}.` };
    const busy = action === "reinstall" || action === "uninstall" ? busyReason?.() : null;
    if (busy) return { ok: false, error: busy };
    working.add(id);
    try {
      if (action === "check") return await target.check();
      // The runtimes resolve with nothing, or with { ok, error }.
      const result = (await target[action]()) || { ok: true };
      return result.ok === false
        ? { ok: false, cancelled: Boolean(result.cancelled), error: result.error || "That didn't work. Try again." }
        : { ok: true, manual: Boolean(result.manual), message: result.message || null };
    } catch (error) {
      return {
        ok: false,
        error: IN_USE_CODES.has(error?.code)
          ? "It is still in use. Close any game using it, then try again."
          : error?.message || String(error),
      };
    } finally {
      working.delete(id);
    }
  }

  return { list, perform };
}

module.exports = { createBundledSoftware, javaMajor, msiProductCode, newerVersion, runMsiexec, msiOutcome };
