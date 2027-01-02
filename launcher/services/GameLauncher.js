const { execFileSync } = require("child_process");
const { spawn } = require("./crashDiagnostics");
const fs = require("fs");
const path = require("path");
const Platform = require("../platform");
const { shouldLaunchThroughDosBox, dosExecutableMessage } = require("./executableFormat");
const { dosBoxLaunchSpec } = require("./ManagedDosBox");
const { requiresCompatibilityRunner, buildRunnerLaunchSpec } = require("./CompatibilityRunner");
const { assaultCubeWorkingDirectory } = require("./assaultCubeLaunch");
const {
  xrEngineWorkingDirectory,
  isLostAlphaElevatedLaunch,
  xrEngineEnvironment,
  xrEngineDefaultArgs,
  isXrEngineLaunch,
} = require("./xrEngineLaunch");
const { resolveUnknownHorizonsLaunch, isUnknownHorizonsSlug } = require("./unknownHorizonsLaunch");

const JAVA_MISSING_MSG =
  "Java 17+ is required to run this game. PlayBound can install it for you — try Play again, or install Java from Settings.";

const JAVA_EARLY_EXIT_MSG =
  "The game exited immediately after launch. Try updating GPU drivers, updating Java, or open the folder to run manually.";

/**
 * GameLauncher abstraction that handles executing games based on capabilities
 * instead of hardcoded .exe assumptions.
 */
class GameLauncher {
  /** Optional: () => string | null — PlayBound-managed Temurin path. */
  static managedJavaResolver = null;
  /** Optional: () => string | null — PlayBound-managed DOSBox Staging path. */
  static managedDosBoxResolver = null;

  /**
   * Locate a verified javaw (Windows) or java for launching .jar games.
   * Prefers PlayBound-managed JDK, then PATH / JAVA_HOME / common vendors.
   * @returns {string | null}
   */
  static resolveJavaBinary() {
    if (typeof this.managedJavaResolver === "function") {
      try {
        const managed = this.managedJavaResolver();
        if (managed && isUsableJavaBinary(managed)) return preferJavawBeside(managed, process.platform === "win32");
      } catch {
        /* ignore */
      }
    }

    const isWin = process.platform === "win32";
    const names = isWin ? ["javaw.exe", "java.exe"] : ["java"];

    for (const name of names) {
      for (const found of whichBinaryAll(isWin ? name.replace(/\.exe$/i, "") : name)) {
        const preferred = preferJavawBeside(found, isWin);
        if (isUsableJavaBinary(preferred)) return preferred;
      }
    }

    const home = process.env.JAVA_HOME;
    if (home) {
      for (const name of names) {
        const p = path.join(home, "bin", name);
        if (isUsableJavaBinary(p)) return p;
      }
    }

    if (isWin) {
      const fromCommon = findJavaInCommonWindowsPaths();
      if (fromCommon) return fromCommon;
    }

    return null;
  }

  /** @returns {string} Absolute path to a verified Java binary. */
  static assertJavaReady() {
    const bin = this.resolveJavaBinary();
    if (!bin) {
      const err = new Error(JAVA_MISSING_MSG);
      err.code = "JAVA_MISSING";
      throw err;
    }
    return bin;
  }

  /**
   * If exe is play.cmd/bat next to a jar (legacy github-jar installs), prefer the jar.
   * @param {string} exePath
   * @returns {string}
   */
  static preferJarBesideLauncher(exePath) {
    if (!exePath || !/\.(cmd|bat|sh)$/i.test(exePath)) return exePath;
    const dir = path.dirname(exePath);
    const mindustry = path.join(dir, "Mindustry.jar");
    if (fs.existsSync(mindustry)) return mindustry;
    try {
      const jars = fs.readdirSync(dir).filter((f) => /\.jar$/i.test(f));
      if (jars.length === 1) return path.join(dir, jars[0]);
      const preferred = jars.find((f) => /^mindustry/i.test(f));
      if (preferred) return path.join(dir, preferred);
    } catch {
      /* ignore */
    }
    return exePath;
  }

  static resolveDosBoxBinary() {
    if (typeof this.managedDosBoxResolver === "function") {
      try {
        const managed = this.managedDosBoxResolver();
        if (managed && fs.existsSync(managed)) return managed;
      } catch {
        /* ignore */
      }
    }
    return null;
  }

  /**
   * Spawns a game process detached and returns the child process.
   * @param {string} targetPath - Path to the executable, .jar, or .app bundle
   * @param {string[]} args - Additional arguments
   * @param {{ gameSlug?: string, needsDosBox?: boolean, env?: Record<string, string | undefined> }} [opts]
   * @returns {import("child_process").ChildProcess}
   */
  static spawnGame(targetPath, args = [], opts = {}) {
    const launchPath = this.preferJarBesideLauncher(targetPath);
    const env = {
      ...(process.env || {}),
      ...(xrEngineEnvironment(launchPath, opts.gameSlug) || {}),
      ...opts.javaLaunch?.env,
      ...(opts.env && typeof opts.env === "object" ? opts.env : {}),
    };

    // The publisher's own script starts the program (catalog fix startScript).
    // Windows Script Host runs it as its shortcut does, with no console.
    if (opts.startScript) {
      const host = path.win32.join(process.env.SystemRoot || "C:\\Windows", "System32", "wscript.exe");
      return spawn(host, [opts.startScript], {
        cwd: path.dirname(launchPath),
        detached: true,
        stdio: "ignore",
        env,
        windowsHide: false,
        shell: false,
      });
    }

    if (/\.jar$/i.test(launchPath)) {
      const javaBin = opts.javaLaunch?.bin || this.assertJavaReady();
      const command = opts.javaLaunch?.args || ["-jar", launchPath];
      const child = spawn(javaBin, [...command, ...args], {
        cwd: path.dirname(launchPath),
        detached: true,
        stdio: ["ignore", "ignore", "pipe"],
        env,
        /*
         * false, for the same reason the native branch below says so.
         *
         * windowsHide sets STARTF_USESHOWWINDOW with SW_HIDE in the child's
         * STARTUPINFO, and LWJGL/GLFW — which every libGDX game uses — honours
         * nCmdShow when it creates its window. So `true` did not just hide a
         * console, it started the game with its window hidden: the process ran,
         * held a lock on the install folder so uninstall failed with "resource
         * busy or locked", and nothing ever appeared on screen.
         *
         * Nothing is lost by dropping it. resolveJavaBinary already prefers
         * javaw.exe, which has no console to hide; only a java.exe fallback
         * shows one, and a stray console beats an invisible game.
         */
        windowsHide: false,
      });
      return child;
    }

    if (isUnknownHorizonsSlug(opts.gameSlug)) {
      const uh = resolveUnknownHorizonsLaunch(launchPath, opts.cwd || path.dirname(launchPath));
      if (uh && path.resolve(uh.exe) !== path.resolve(launchPath)) {
        return this.spawnGame(uh.exe, [...uh.args, ...args], {
          ...opts,
          cwd: uh.cwd,
          env: { ...(opts.env || {}), ...(uh.env || {}) },
        });
      }
    }

    if (/\.(cmd|bat)$/i.test(launchPath)) {
      const err = new Error(
        process.platform === "darwin"
          ? "This install points at a Windows script. Use Locate to pick the .app or .jar instead."
          : "This install points at a .bat/.cmd launcher. Use Locate to pick the game .exe or .jar instead."
      );
      err.code = "SHELL_LAUNCH_BLOCKED";
      throw err;
    }

    // macOS play.sh is a helper for Terminal; Play launches the jar/binary directly.
    if (/\.sh$/i.test(launchPath)) {
      const preferred = this.preferJarBesideLauncher(launchPath);
      if (preferred !== launchPath) return this.spawnGame(preferred, args, opts);
    }

    /*
     * DOS-era images never start natively: CreateProcess rejects them and
     * libuv reports EACCES. Wrap them in the shared DOSBox Staging runtime
     * instead of failing Play.
     */
    if (shouldLaunchThroughDosBox(launchPath, { needsDosBox: opts.needsDosBox })) {
      const dosBoxBin = this.resolveDosBoxBinary();
      if (!dosBoxBin) {
        const err = new Error(dosExecutableMessage(path.basename(launchPath)));
        err.code = "DOSBOX_MISSING";
        throw err;
      }
      const spec = dosBoxLaunchSpec(launchPath, args);
      return spawn(dosBoxBin, spec.args, {
        cwd: spec.cwd,
        detached: true,
        stdio: "ignore",
        env,
        windowsHide: false,
        shell: false,
      });
    }

    if (requiresCompatibilityRunner(launchPath)) {
      const runnerSpec = buildRunnerLaunchSpec(launchPath, args, {
        gameSlug: opts.gameSlug,
        runner: opts.runner,
        fixes: opts.fixes,
        env,
      });
      return spawn(runnerSpec.command, runnerSpec.args, {
        cwd: isUnknownHorizonsSlug(opts.gameSlug) && opts.cwd ? opts.cwd : runnerSpec.cwd,
        detached: true,
        stdio: "ignore",
        env: runnerSpec.env,
        windowsHide: false,
        shell: false,
      });
    }

    const effectiveArgs = [...args];
    const xrDefaults = xrEngineDefaultArgs(launchPath, opts.gameSlug);
    for (const d of xrDefaults) {
      if (!effectiveArgs.includes(d)) {
        effectiveArgs.push(d);
      }
    }

    const { cmd, finalArgs } = this.buildGameLaunchCommand(launchPath, effectiveArgs);

    // For .app bundles, cwd should be the parent of the bundle, not Contents/.
    // Callers (Unknown Horizons) may pass an explicit cwd when the exe is not
    // the asset root (bundled python beside unknown-horizons/).
    const cwd =
      opts.cwd || this.resolveWorkingDirectory(launchPath, opts.gameSlug);

    /*
     * A game whose executable demands elevation.
     *
     * CreateProcess cannot raise privileges, so spawning one of these directly
     * fails with ERROR_ELEVATION_REQUIRED — which libuv reports as EACCES, the
     * same code it uses for an antivirus block. The launcher cannot tell those
     * apart from the error alone, which is why this is a curated per-game flag
     * rather than something inferred from a failure.
     *
     * ShellExecute is the only API that can elevate, so it goes through
     * PowerShell's Start-Process. `-Wait` matters: without it PowerShell exits
     * immediately and the returned child is dead on arrival, which the early
     * exit watch would report as the game failing to start. With it the
     * PowerShell process lives exactly as long as the game, so it stands in for
     * the child. Process tracking polls by image name as well, so playtime is
     * still attributed to the game itself.
     *
     * The player sees a UAC prompt. Declining it makes Start-Process throw,
     * which surfaces as a launch failure — correct, because the game did not
     * start.
     */
    const shouldElevate =
      Boolean(
        (opts.elevate || (process.platform === "win32" && isLostAlphaElevatedLaunch(launchPath, opts.gameSlug))) &&
        !isXrEngineLaunch(launchPath, opts.gameSlug)
      );

    if (shouldElevate && process.platform === "win32") {
      const psArgs = [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        buildElevatedStartProcess(cmd, finalArgs, cwd),
      ];
      return spawn("powershell.exe", psArgs, {
        cwd,
        detached: true,
        stdio: "ignore",
        env,
        windowsHide: true,
        shell: false,
      });
    }

    return spawn(cmd, finalArgs, {
      cwd,
      detached: true,
      stdio: "ignore",
      env,
      // false so GUI games (Godot/OpenCiv3) can show a window; jars keep console hidden above.
      windowsHide: false,
      shell: false,
    });
  }

  /**
   * Some older portable games keep their executable in a bin directory while
   * resolving assets relative to the package root. AssaultCube is one of them:
   * starting bin_win32/ac_client.exe from bin_win32 makes its core textures
   * disappear even though the install itself is complete. The game's own error
   * says to run from the parent of the bin directory.
   *
   * Detect by game slug *or* the ac_client binary name so a locate/custom
   * install still gets the right cwd. Walk past nested bin folders
   * (bin_win32/x64) and recognise Linux/mac trees (bin_unix).
   */
  static resolveWorkingDirectory(launchPath, gameSlug) {
    return (
      assaultCubeWorkingDirectory(launchPath, gameSlug) ||
      xrEngineWorkingDirectory(launchPath, gameSlug) ||
      path.dirname(launchPath)
    );
  }

  /**
   * Resolves the executable command and arguments for launching a game.
   * On macOS with .app bundles (invoked via `open`), additional arguments
   * must be preceded by `--args` so they are delivered to the app's argv.
   */
  static buildGameLaunchCommand(launchPath, args = []) {
    const launchCommand = Platform.getGameLaunchCommand(launchPath);
    const cmd = launchCommand[0];
    const finalArgs =
      cmd === "open" && args.length > 0
        ? [...launchCommand.slice(1), "--args", ...args]
        : [...launchCommand.slice(1), ...args];
    return { cmd, finalArgs };
  }
}

/** Single-quoted PowerShell literal — the only escape inside one is a doubled quote. */
function psQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

/**
 * The PowerShell command that runs a game elevated.
 *
 * In Windows PowerShell 5.1, the Start-Process cmdlet defaults
 * ProcessStartInfo.ErrorDialog to false (setting SEE_MASK_FLAG_NO_UI), which causes
 * ShellExecuteEx with Verb='RunAs' to fail with Win32 Error 50 ("The request
 * is not supported") when invoked from hidden or background processes.
 * Setting ErrorDialog = $true ensures Windows properly displays the UAC
 * consent prompt without early failure.
 *
 * Built as a string rather than passed as arguments because -Command takes a
 * script, so every path has to be quoted for PowerShell itself. Paths here come
 * from the install directory and have already passed isAllowedExecutablePath,
 * but they routinely contain spaces and apostrophes.
 */
function buildElevatedStartProcess(cmd, args, cwd) {
  const argParts =
    args.length > 0
      ? `$psi.Arguments = ${psQuote(args.join(" "))}; `
      : "";
  return (
    `$psi = New-Object System.Diagnostics.ProcessStartInfo; ` +
    `$psi.FileName = ${psQuote(cmd)}; ` +
    `$psi.WorkingDirectory = ${psQuote(cwd)}; ` +
    argParts +
    `$psi.Verb = 'RunAs'; ` +
    `$psi.UseShellExecute = $true; ` +
    `$psi.ErrorDialog = $true; ` +
    `try { $p = [System.Diagnostics.Process]::Start($psi); if ($p) { $p.WaitForExit(); exit $p.ExitCode } else { exit 1 } } catch { exit 1 }`
  );
}

function isWindowsAppsStub(filePath) {
  const normalized = String(filePath || "").replace(/\//g, "\\").toLowerCase();
  return normalized.includes("\\windowsapps\\");
}

function preferJavawBeside(found, isWin) {
  if (!isWin || !found || !/java\.exe$/i.test(found)) return found;
  const javaw = path.join(path.dirname(found), "javaw.exe");
  return fs.existsSync(javaw) ? javaw : found;
}

function isUsableJavaBinary(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return false;
  if (isWindowsAppsStub(filePath)) return false;
  try {
    // `-version` writes to stderr on most JVMs; accept either stream / ignore content.
    execFileSync(filePath, ["-version"], {
      encoding: "utf8",
      timeout: 8000,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return true;
  } catch {
    return false;
  }
}

/** All PATH hits for a binary name (Windows `where` can return several). */
function whichBinaryAll(name) {
  try {
    const cmd = process.platform === "win32" ? "where" : "which";
    const out = execFileSync(cmd, [name], {
      encoding: "utf8",
      timeout: 5000,
      windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"],
    });
    return String(out || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && fs.existsSync(l));
  } catch {
    return [];
  }
}

function findJavaInCommonWindowsPaths() {
  const roots = [
    process.env.ProgramFiles,
    process.env["ProgramFiles(x86)"],
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "Programs") : null,
  ].filter(Boolean);

  const vendors = [
    "Eclipse Adoptium",
    "Microsoft",
    "Amazon Corretto",
    "Zulu",
    "Java",
    "AdoptOpenJDK",
  ];

  for (const root of roots) {
    for (const vendor of vendors) {
      const base = path.join(root, vendor);
      if (!fs.existsSync(base)) continue;
      let entries = [];
      try {
        entries = fs.readdirSync(base, { withFileTypes: true });
      } catch {
        continue;
      }
      entries = entries
        .filter((d) => d.isDirectory())
        .sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true }));
      for (const d of entries) {
        for (const name of ["javaw.exe", "java.exe"]) {
          const p = path.join(base, d.name, "bin", name);
          if (isUsableJavaBinary(p)) return p;
        }
      }
    }
    const javaRoot = path.join(root, "Java");
    if (fs.existsSync(javaRoot)) {
      try {
        const entries = fs
          .readdirSync(javaRoot, { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true }));
        for (const d of entries) {
          for (const name of ["javaw.exe", "java.exe"]) {
            const p = path.join(javaRoot, d.name, "bin", name);
            if (isUsableJavaBinary(p)) return p;
          }
        }
      } catch {
        /* ignore */
      }
    }
  }
  return null;
}

GameLauncher.JAVA_MISSING_MSG = JAVA_MISSING_MSG;
GameLauncher.JAVA_EARLY_EXIT_MSG = JAVA_EARLY_EXIT_MSG;

module.exports = GameLauncher;
/*
 * Exported for GameLauncher.test.js. This string is handed to
 * `powershell -Command`, so a quoting mistake is arbitrary command execution
 * from an install path — it is worth asserting directly rather than only
 * through a spawn nobody can run in a test.
 */
module.exports.buildElevatedStartProcess = buildElevatedStartProcess;
module.exports.psQuote = psQuote;
