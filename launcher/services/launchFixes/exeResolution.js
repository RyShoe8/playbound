"use strict";

const fs = require("fs");
const path = require("path");

const tesArena = {
  slugs: ["tes-arena"],
  resolve(state, h) {
    const { launchPath, info, edSlug, slug } = state;
    if (edSlug === "opentesarena") return state;
    if (path.basename(launchPath || "").toUpperCase() === "A.EXE") return state;
    const roots = [info?.dir, info?.dir && path.join(info.dir, "ARENA"), launchPath && path.dirname(launchPath)].filter(Boolean);
    const dosExe = roots.map((root) => path.join(root, "A.EXE")).find((candidate) => {
      try { return fs.statSync(candidate).isFile(); } catch { return false; }
    });
    if (!dosExe) {
      const err = new Error("Arena's A.EXE is missing from this install. Reinstall The Elder Scrolls: Arena in PlayBound to restore its DOS game files.");
      err.code = "ARENA_FILES_MISSING";
      throw err;
    }
    h.persistEditionExe(slug, edSlug, launchPath, dosExe);
    return { ...state, launchPath: dosExe, info: { ...info, exe: dosExe } };
  },
};

/*
 * Launch-path fixes: games whose installer leaves a starter/updater exe that
 * drops join arguments, so the real engine binary is chosen here. Moved
 * verbatim from playGameInner. Each `resolve` receives the launch state and
 * returns it (possibly changed); helpers that need Electron are injected.
 *
 * @param {{ launchPath: string, args: string[], info: object, edSlug: string, join: object|null }} state
 * @param {{ findNamedPortableExe: Function, findExecutable: Function, persistEditionExe: Function,
 *           firstRunnableOnPlatform: Function, ensureUnixExecutable: Function }} h
 */

/*
 * Unvanquished ships a Qt updater (UnvanquishedUpdater.exe) that downloads
 * the game engine. When the engine is installed, the catalog's preferExe
 * fix has already switched to it. When only the updater exists, pass
 * `-connect <host:port>` instead of idTech's `+connect <host:port>` so the
 * updater's CLI parser does not error with "too many command line arguments".
 */
const unvanquished = {
  slugs: ["unvanquished"],
  resolve(state) {
    let { args } = state;
    const { join, launchPath } = state;
    if (/updater/i.test(path.basename(launchPath || "")) && join?.host && join?.port) {
      const hostPort = `${join.host}:${join.port}`;
      args = args.filter((a) => a !== "+connect" && a !== hostPort);
      if (!args.includes("-connect")) args.push("-connect", hostPort);
    }
    return { ...state, args };
  },
};

/*
 * Freedoom party joins need Zandronum rather than GZDoom; the catalog's
 * preferExe fix switches to it. This picks the edition's IWAD.
 */
const freedoomZandronum = {
  slugs: ["freedoom","zandronum"],
  resolve(state, h) {
    let { args } = state;
    const { edSlug, info, launchPath } = state;

    const ed = String(edSlug || info.editionSlug || "").toLowerCase();
    const isPhase1 = ed.includes("phase-1") || ed.includes("phase1") || ed === "1";
    const isFreeDm = ed.includes("freedm") || ed.includes("dm");
    const iwadName = isPhase1 ? "freedoom1.wad" : isFreeDm ? "freedm.wad" : "freedoom2.wad";

    if (!args.includes("-iwad")) {
      const iwadCandidate = info.dir
        ? [
            path.join(info.dir, iwadName),
            path.join(path.dirname(launchPath), iwadName),
            h.findNamedPortableExe(info.dir, iwadName),
          ].find((p) => p && fs.existsSync(p))
        : null;
      if (iwadCandidate) {
        args.unshift("-iwad", iwadCandidate);
      } else {
        args.unshift("-iwad", iwadName);
      }
    }

    return { ...state, launchPath, args, info };
  },
};

/*
 * YSoccer. Joining a hosted match needs the PlayBound online jar — the
 * portable ysoccer.exe ignores --connect — so a join without it fails the
 * launch with a clear message. Otherwise, copies installed before the native
 * launcher was preferred are repaired to launch ysoccer.exe.
 */
const ysoccer = {
  slugs: ["ysoccer"],
  resolve(state, h) {
    let { launchPath, info } = state;
    const { args, join, edSlug, slug } = state;
    const joiningHostedYs = Boolean(join?.host && join?.port) || args.some((a) => /--connect/i.test(a));
    if (joiningHostedYs) {
      const onlineJar = h.findYSoccerOnlineJar(info.dir);
      if (!onlineJar) {
        const message =
          "YSoccer needs the PlayBound online client for Windows to join this server. Local play still works. If you have an older Windows install, back up your competitions before reinstalling through PlayBound.";
        h.reportLaunchFailed("YSOCCER_OFFLINE_BUILD", message, "resolve-install");
        const offlineErr = new Error(message);
        offlineErr.__launchFailedReported = true;
        throw offlineErr;
      }
      if (launchPath !== onlineJar) {
        h.persistEditionExe(slug, edSlug, launchPath, onlineJar);
        launchPath = onlineJar;
        info = { ...info, exe: onlineJar };
      }
    } else if (/\.jar$/i.test(launchPath)) {
      const nativeLauncher = h.findNamedPortableExe(info.dir, "ysoccer.exe");
      if (nativeLauncher) {
        launchPath = nativeLauncher;
        try {
          const st = h.loadState();
          const installed = h.ensureGameInstallRecord(st[slug]);
          if (installed.editions?.[edSlug]) installed.editions[edSlug].exe = nativeLauncher;
          installed.exe = nativeLauncher;
          installed.dir = info.dir;
          h.syncGameInstallSummary(installed);
          st[slug] = installed;
          h.saveState(st);
        } catch {
          /* The current launch is still valid if the optional local repair fails. */
        }
      }
    }
    return { ...state, launchPath, info };
  },
};

// The upstream package contains the engine; the recipe installs the quest in
// data/. Pass its absolute path so .app/AppImage launches do not depend on cwd.
const solarusDx = {
  slugs: ["the-legend-of-zelda-mystery-of-solarus-dx", "the-legend-of-zelda-return-of-the-hylian"],
  resolve(state) {
    const root = state.info?.dir;
    const quest = root && path.join(root, "data");
    if (!quest || !fs.existsSync(path.join(quest, "quest.dat"))) {
      const error = new Error("This game's Solarus quest files are missing. Reinstall the game in PlayBound to restore them.");
      error.code = "SOLARUS_QUEST_MISSING";
      throw error;
    }
    const args = (state.args || []).filter((arg) => !/^-suspend-unfocused=/.test(arg) && arg !== quest);
    return { ...state, args: ["-suspend-unfocused=no", ...args, quest] };
  },
};

module.exports = [tesArena, unvanquished, freedoomZandronum, ysoccer, solarusDx];
