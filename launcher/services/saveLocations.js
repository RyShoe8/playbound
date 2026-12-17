/**
 * Where each game keeps its saves.
 *
 * The registry cloud saves depend on. Every entry here has to be right — a
 * wrong path means either backing up nothing, or worse, restoring over the
 * wrong folder — so this starts small and grows only as locations are
 * confirmed on a real install rather than guessed from a wiki.
 *
 * The seed entries below are not guesses: they are the same user-data roots
 * the launcher already writes mods into (resolveModTargetDir in main.js), so
 * they have been exercised by every mod install for those games. Anything not
 * listed simply has no cloud saves yet, which is the safe default.
 *
 * Adding a game: install it, play far enough to produce a save, find the
 * directory that changed, confirm a fresh install picks the save back up after
 * restoring it, then add it to the game's catalog fixes.saves with `verified` set.
 */
const path = require("path");
const fs = require("fs");
const { forPlatform, expandPath } = require("./launchFixes/catalogFixes");
let catalogResolver = () => null;
function setCatalogResolver(resolve) { catalogResolver = resolve; }
function catalogSaveRule(slug, ctx = {}) {
  // Native user-data roots are not Wine/Proton prefix roots. Until the actual
  // runner's Windows folders are resolved, never restore into a native sibling
  // installation just because it shares the same game slug.
  if ((ctx.platform || process.platform) !== "win32" && /\.(exe|com)$/i.test(ctx.executable || "")) return false;
  const fixes = ctx.fixes === undefined ? catalogResolver(slug, ctx) : ctx.fixes;
  if (!fixes || !Object.prototype.hasOwnProperty.call(fixes, "saves")) return require("./arcadeContent").arcadeSaveRule(slug, ctx);
  // A missing platform or false is an explicit opt-out, never a legacy fallback.
  return forPlatform(fixes.saves, ctx.platform || process.platform) || false;
}

/**
 * @typedef {object} SaveLocation
 * @property {(ctx: SaveContext) => string | null} resolve  Absolute save dir, or null when unsupported here.
 * @property {string} verified  How this path was confirmed — kept so an unverified entry is obvious.
 * @property {string} [note]
 */

/**
 * @typedef {object} SaveContext
 * @property {string} home
 * @property {string} appData      %APPDATA% or the platform equivalent.
 * @property {string} documents
 * @property {string} [installDir] Where the game itself lives, when known.
 */

/**
 * Local snapshots are deliberately unlimited.
 *
 * They live on the player's own disk and cost PlayBound nothing, and they are
 * what makes a bad restore recoverable — so capping them would trade away the
 * safety guarantee to save storage that is not ours. A Luanti player with a
 * large world still gets full local history.
 *
 * The limits that matter are on what gets *uploaded*; see CLOUD_POLICY.
 */
const DEFAULT_MAX_SNAPSHOT_MB = Infinity;
const DEFAULT_KEEP_LOCAL = Infinity;

/**
 * What free accounts may store in the cloud.
 *
 * This is the half PlayBound pays for in storage and egress, so it is capped
 * where local history is not: one snapshot per game, and a size ceiling applied
 * by measured bytes rather than by game, because a Mindustry player with
 * hundreds of schematics can outgrow a casual Luanti world.
 *
 * Raised for subscribers once that ships — hence a named policy rather than
 * constants scattered through the sync path.
 */
const CLOUD_POLICY = {
  free: { maxSnapshotMb: 250, keepPerGame: 1 },
};

/** Games whose saves sit under a per-user data directory the launcher already uses. */
const LOCATIONS ={
  luanti: {
    verified: "same user-data root the launcher writes Luanti mods into",
    // Luanti keeps each world in its own directory; the whole tree is the save.
    resolve: (c) => {
      const luanti = path.join(c.appData, "Luanti", "worlds");
      const minetest = path.join(c.appData, "Minetest", "worlds");
      return fs.existsSync(luanti) ? luanti : minetest;
    },
    note: "Whole worlds directory — each world is a folder, and they grow without limit.",
  },
  openlara: {
    verified: "documented — OpenLara native saves directory",
    resolve: (c) => path.join(c.appData, "OpenLara", "saves"),
  },
  "battle-for-wesnoth": {
    verified: "documented — Wesnoth user data directory",
    // Version-stamped: Wesnoth1.18, Wesnoth1.20…
    resolve: (c) => {
      const parent = path.join(c.documents, "My Games");
      const versioned = newestMatchingDir(parent, /^Wesnoth[\d.]+$/i);
      return versioned ? path.join(versioned, "saves") : null;
    },
  },
  "warzone-2100": {
    verified: "documented — Warzone 2100 Project user data directory",
    resolve: (c) => {
      const parent = path.join(c.appData, "Warzone 2100 Project");
      const versioned = newestMatchingDir(parent, /^Warzone 2100/i);
      return versioned ? path.join(versioned, "savegames") : null;
    },
  },
  alephone: {
    verified: "documented — Aleph One user saved games directory",
    resolve: (c) =>
      process.platform === "darwin"
        ? path.join(c.appData, "AlephOne", "Saved Games")
        : path.join(c.localAppData || c.appData, "AlephOne", "Saved Games"),
  },
  keeperfx: {
    verified: "documented — KeeperFX save directory inside install root",
    resolve: (c) => (c.installDir ? path.join(c.installDir, "save") : null),
  },
  opentyrian: {
    verified:
      "observed on a real install — tyrian.sav, opentyrian.cfg and tyrian.cfg " +
      "were all rewritten in the install directory during a play session",
    /*
     * Beside the executable, not under a user-data root.
     *
     * Every other entry here resolves to %APPDATA% or Documents, which is why
     * this game had no location at all: OpenTyrian keeps the save, the engine
     * config and the original game config together in the install folder.
     *
     * The whole directory is not backed up — it holds several megabytes of
     * unchanging game data. Only the three files a session actually writes.
     */
    resolve: (c) => c.installDir || null,
    include: ["tyrian.sav", "opentyrian.cfg", "tyrian.cfg"],
    note: "Save and settings live beside the executable.",
  },
  openmohaa: {
    verified: "documented — OpenMOHAA save directory in Documents",
    resolve: (c) => path.join(c.documents, "My Games", "OpenMOHAA", "save"),
  },
  "cataclysm-dda": {
    verified: "documented — CDDA portable save directory",
    resolve: (c) => (c.installDir ? path.join(c.installDir, "save") : null),
  },
  srb2: {
    verified: "documented — Sonic Robo Blast 2 gamedata and saves",
    resolve: (c) => (c.installDir ? path.join(c.installDir, "luafiles") : null),
  },
  srb2kart: {
    verified: "documented — SRB2Kart gamedata and saves (same layout family as SRB2)",
    resolve: (c) => (c.installDir ? path.join(c.installDir, "luafiles") : null),
  },
  jfsw: {
    verified: "documented — JFSW portable save and config directory",
    resolve: (c) => c.installDir || null,
    include: ["*.sav", "jfsw.cfg"],
  },
  yorg: {
    verified: "documented — YORG settings and profile directory",
    resolve: (c) => path.join(c.appData, "yorg"),
  },
  torcs: {
    verified: "documented — TORCS drivers and championship saves",
    resolve: (c) => path.join(c.userProfile || c.appData, ".torcs"),
  },
  "stunt-rally": {
    verified: "documented — Stunt Rally championship and ghost tracks",
    resolve: (c) => path.join(c.userProfile || c.appData, ".stuntrally"),
  },
  "gradius-remake": {
    verified: "documented — portable save / config in install folder",
    resolve: (c) => (c.installDir ? path.join(c.installDir, "save") : null),
  },
  gradius: {
    verified: "documented — portable save / config in install folder",
    resolve: (c) => (c.installDir ? path.join(c.installDir, "save") : null),
  },
  "baseball-stars-2": {
    verified:
      "documented — FBNeo stores Neo Geo NVRAM in SAVEFILES_DIRECTORY/fbneo as " +
      "bstars2.fs (and occasionally .nv); PlayBound's managed RetroArch uses that layout",
    resolve: (c) => resolveManagedFbneoSaveDir(c),
    include: ["bstars2.fs", "bstars2.nv"],
    note: "Create-a-team / battery progress. Exit the game cleanly so FBNeo flushes NVRAM.",
  }
};

/**
 * FBNeo NVRAM folder under the PlayBound-managed RetroArch runtime.
 *
 * Prefer an existing `fbneo` / `FBNeo` subfolder (case varies by core build).
 * When none exists yet, return the canonical lowercase path beside the binary
 * so the first create-a-team session has a place to land.
 */
function resolveManagedFbneoSaveDir(c) {
  const userData = c.userData;
  if (!userData) return null;
  const current = path.join(userData, "runtimes", "retroarch", "current");
  const binaryParents = [
    path.join(current, "RetroArch-Win64"),
    current,
    path.join(current, "RetroArch.app", "Contents", "Resources"),
  ];
  for (const parent of binaryParents) {
    for (const name of ["fbneo", "FBNeo"]) {
      const dir = path.join(parent, "saves", name);
      if (fs.existsSync(dir)) return dir;
    }
  }
  const preferredParent = binaryParents.find((p) => fs.existsSync(p)) || binaryParents[0];
  return path.join(preferredParent, "saves", "fbneo");
}

/** Explain why a game has no portable save PlayBound can safely back up. */
const NO_LOCAL_SAVES = {
  "grid-leader": "Grid Leader reads the bundled high-score table and updates it in memory. Race results do not produce a save file.",
  "carnage3d": "Carnage3D test_4 starts a fresh scenario. The local configuration and original GTA files are outside save sync.",
  "sven-co-op": "Sven Co-op has no campaign save or quicksave, even when playing solo. Server plugins can manage their own progress.",
  "no-more-room-in-hell": "The base game tracks inventory and conditions during a match. Map transitions do not create a resumable local campaign.",
  "asherons-call": "MMORPG character data and inventory are stored server-side on ACEmulator worlds; local data is launcher configs and Decal plugin settings.",
  "wolfenstein-enemy-territory": "Pure multiplayer objective shooter; local data is configs (etconfig.cfg) and demos rather than persistent save games.",
  "team-fortress-2": "Item inventory, loadouts, and stats are stored server-side on Steam / Valve servers; local data is configs, custom HUDs, and demos.",
  "counter-strike-2": "Ranks, inventory items, and loadouts are stored server-side on Steam / Valve servers; local data is autoexec configs and match demos.",
  valorant: "Agent unlocks, weapon skins, and rank ratings are stored server-side on Riot servers; local data is client logs and cached assets.",
  "war-thunder": "Vehicle tech tree research, Silver Lions, and crew qualifications are stored server-side on Gaijin servers; local data is replays and custom UserSkins/UserSights.",
  "star-wars-galaxies": "Characters, profession skill trees, housing, and inventory are stored server-side on SWG community galaxy databases; local data is UI profiles and keybind macros.",
  "gamebuddies-io": "Browser-based party rooms are transient; no local save files required.",
  pixreveal: "Browser-based daily streak and puzzle stats are stored in LocalStorage; no local save files required.",
  "world-of-sea-battle": "Ships, gold, captain progression, and guild port assets are stored server-side on Neptune Games MMO servers; local data is client graphics configs.",
  "old-school-runescape": "Character stats, bank items, quests, and Grand Exchange offers are stored server-side on Jagex servers; local data is RuneLite plugin settings and screenshots.",
  swtor: "Character progression, inventory, stronghold decorations, and cartel unlocks are stored server-side on EA/BioWare servers; local data is UI profiles and keybind XMLs.",
  mrboom: "Local and network party arcade game; no persistent story save files required.",
  "metal-slug-remake": "Arcade run-and-gun action saves high scores in local INI config; no persistent story save files required.",
  "microsoft-allegiance": "Multiplayer space combat and RTS stats are stored server-side on community servers; local data is pilot profiles and keybind configurations.",
  allegiance: "Multiplayer space combat and RTS stats are stored server-side on community servers; local data is pilot profiles and keybind configurations.",
  "space-station-14": "Character data and game rounds are stored server-side by each station.",
  "space-station-14-multiplayer-disaster-simulator": "Character data and game rounds are stored server-side by each station.",
  everquest: "Character data is stored server-side by Daybreak or the emulator.",
  warframe: "Account progress is server-side.",
  "villagers-and-heroes": "Account progress is server-side.",
  "asphalt-legends": "Live-service account progress is server-side.",
  librecorsa: "LibreCorsa stores progress alongside your driver identity key in its browser profile. PlayBound leaves that profile private. Use the in-game export options for your identity key and best laps.",
  unvanquished: "Keeps configs and demos, not save games.",
};

/**
 * Newest child of `parent` whose name matches `pattern`.
 *
 * Several games stamp the version into their user-data folder — Wesnoth uses
 * "Wesnoth1.18", Warzone "Warzone 2100 4.7" — so a hardcoded path silently
 * stops finding saves the moment the game updates. Picking the newest match
 * follows the player forward instead.
 */
function newestMatchingDir(parent, pattern) {
  try {
    const entries = fs
      .readdirSync(parent, { withFileTypes: true })
      .filter((e) => e.isDirectory() && pattern.test(e.name))
      .map((e) => {
        const full = path.join(parent, e.name);
        let mtime = 0;
        try {
          mtime = fs.statSync(full).mtimeMs;
        } catch {
          /* unreadable: sorts last */
        }
        return { full, name: e.name, mtime };
      });
    if (!entries.length) return null;
    // Prefer the most recently touched, which is the version being played.
    entries.sort((a, b) => b.mtime - a.mtime || b.name.localeCompare(a.name));
    return entries[0].full;
  } catch {
    return null;
  }
}

function defaultContext() {
  const home = require("os").homedir();
  const appData =
    process.env.APPDATA ||
    (process.platform === "darwin"
      ? path.join(home, "Library", "Application Support")
      : path.join(home, ".config"));
  const documents =
    process.platform === "darwin"
      ? path.join(home, "Documents")
      : path.join(process.env.USERPROFILE || home, "Documents");
  const localAppData = process.env.LOCALAPPDATA || appData;
  return { home, appData, documents, localAppData };
}

function isDirectory(dir) {
  try { return fs.statSync(dir).isDirectory(); } catch { return false; }
}

/** Catalog path selectors never scan recursively or create directories. */
function savePathCandidates(value, ctx) {
  if (typeof value === "string") return expandPath(value, ctx);
  if (Array.isArray(value)) return value.flatMap(v => typeof v === "string" ? expandPath(v, ctx) : []);
  if (!value || typeof value !== "object") return [];
  if (value.directory !== undefined) {
    // Luanti's adapter owns the sanitized payload; this is not a file filter.
    if (value.directory?.requires === "picked-world") return [];
    if (value.directory?.requires === "luanti-worlds") {
      if (Object.keys(value).some(key => !["directory", "notice"].includes(key))) return [];
      return savePathCandidates(value.directory, ctx);
    }
    require("./filteredSaves").validateFilter(value);
    if (value.directory?.requires === "spring-pairs") {
      const bar = ctx.slug === "beyond-all-reason";
      if (value.directory.game !== (bar ? "Beyond All Reason" : "Zero-K") || (!bar && ctx.slug !== "zero-k") || ctx.platform !== "win32" ||
          ctx.launchArgs.length || !ctx.exeDir || !path.isAbsolute(ctx.exeDir)) return [];
      const base = path.resolve(ctx.exeDir);
      const exe = path.join(base, bar ? "Beyond-All-Reason.exe" : "Zero-K.exe");
      if (ctx.executable && (!path.isAbsolute(ctx.executable) ||
          path.resolve(ctx.executable).toLowerCase() !== exe.toLowerCase())) return [];
      try {
        for (let p = base; ; p = path.dirname(p)) {
          if (fs.lstatSync(p).isSymbolicLink()) return [];
          if (path.dirname(p) === p) break;
        }
        if (!fs.lstatSync(exe).isFile()) return [];
        const root = bar ? path.join(base, "data") : base;
        if (!fs.lstatSync(root).isDirectory()) return [];
        return [path.join(root, "Saves")];
      } catch { return []; }
    }
    if (value.directory?.requires === "ut99-ladder") {
      if (ctx.slug !== "unreal-tournament" || ctx.platform !== "win32" ||
          typeof ctx.installDir !== "string" || !path.isAbsolute(ctx.installDir) || ctx.launchArgs.some(arg =>
            typeof arg !== "string" || /(?:userini|homedir|ini\s*=|mod\s*=|userdir|configdir|^-ini$)/i.test(arg))) return [];
      const root = path.resolve(ctx.installDir);
      const system = path.basename(root).toLowerCase() === "system" ? root : path.join(root, "System");
      if (ctx.executable && (!path.isAbsolute(ctx.executable) ||
          path.resolve(ctx.executable).toLowerCase() !== path.join(system, "UnrealTournament.exe").toLowerCase())) return [];
      if (ctx.actualExeDir && path.resolve(ctx.actualExeDir).toLowerCase() !== system.toLowerCase()) return [];
      return require("./ut99Ladder").verifiedUt99System(system) ? [system] : [];
    }
    if (value.directory?.requires === "sauerbraten-scores") {
      const roots = {"win32":"%DOCUMENTS%/My Games/Sauerbraten","linux":"%HOME%/.sauerbraten"};
      if (ctx.slug !== "cube-2-sauerbraten" || !roots[ctx.platform] || roots[ctx.platform] !== value.directory.path ||
          (ctx.launchArgs || []).some(arg => /^-[qx]/i.test(arg))) return [];
      return expandPath(value.directory.path, ctx);
    }
    if (value.directory?.requires === "xonotic-campaign") {
      const roots = {
        "win32": "%SAVEDGAMES%/xonotic/data/data",
        "linux": "%HOME%/.xonotic/data/data",
        "darwin": "%HOME%/Library/Application Support/xonotic/data/data"
      };
      if (ctx.slug !== "xonotic" || !roots[ctx.platform] || roots[ctx.platform] !== value.directory.path ||
          (ctx.launchArgs || []).some(arg => /^-(?:userdir|nohome|game|basedir|mygames|savedgames)(?:=|$)/i.test(arg))) return [];
      return expandPath(value.directory.path, ctx);
    }
    return savePathCandidates(value.directory, ctx);
  }
  if (value.steamAccount !== undefined) {
    if (ctx.platform !== "win32" || !ctx.executable || !/\.exe$/i.test(ctx.executable)) return [];
    const result = require("./steamAccountSaves").resolveSteamAccountSave(
      ctx.steamAccountBinding, value.steamAccount, { platform: ctx.platform });
    return result ? [result.directory] : [];
  }
  if (value.requires !== undefined) {
    if (require("./nativeSaveRoots").CAPABILITIES.includes(value.requires)) {
      const binding = ctx.nativeSaveBinding;
      if (!binding) return [];
      binding.assertCurrent();
      return [binding.directory];
    }
    if (value.requires === "steam-account-root") {
      if (ctx.platform !== "win32" || !ctx.executable || !/\.exe$/i.test(ctx.executable)) return [];
      const result = require("./steamAccountSaves").resolveSteamAccountSave(ctx.steamAccountBinding, value.path, ctx);
      return result ? [result.directory] : [];
    }
    if (value.requires === "luanti-worlds") return ctx.luantiSaveBinding ? [ctx.luantiSaveBinding.directory] : [];
    if (value.requires === "effective-retroarch") {
      const binding = ctx.retroArchSaveBinding;
      if (ctx.platform !== "win32" || !binding?.ok || binding.descriptor.core !== value.path?.core ||
          (binding.descriptor.driverName || undefined) !== value.path?.driverName) return [];
      binding.assertCurrent();
      return [binding.directory];
    }
    if (value.requires === "verified-launch-root") {
      const directory = require("./verifiedLaunchRoot").resolveVerifiedLaunchRoot(value.path, ctx);
      return directory ? [directory] : [];
    }
    // Version gate by selector shape: older launchers do not recognize this
    // object and resolve no directory, rather than ignoring a new filter.
    if (!["native-runtime", "quake-cvars", "json-fields"].includes(value.requires) || !value.path || value.path.requires !== undefined) return [];
    if (value.requires === "native-runtime" &&
        (!ctx.executable || (ctx.platform !== "win32" && /\.(exe|com)$/i.test(ctx.executable)))) return [];
    return savePathCandidates(value.path, ctx);
  }
  if (value.ancestor !== undefined) {
    // Start from the actual executable, never a guessed extraction directory.
    if (value.ancestor !== "{exeDir}" || typeof ctx.actualExeDir !== "string" || !path.isAbsolute(ctx.actualExeDir)) return [];
    const { marker, child, maxParents = 2 } = value;
    if (typeof marker !== "string" || !marker || marker.length > 250 || /[:*?\[\]{}\0]/.test(marker)
      || marker.split(/[\\/]/).some(p => !p || p === "." || p === ".." || /[. ]$/.test(p))
      || typeof child !== "string" || !child || child.length > 250 || /[:*?\0]/.test(child)
      || (child !== "." && child.split(/[\\/]/).some(p => !p || p === "." || p === ".."))
      || !Number.isInteger(maxParents) || maxParents < 0 || maxParents > 4) return [];
    const stat = filename => {
      try { return fs.lstatSync(filename); } catch (error) { if (error.code === "ENOENT") return null; throw error; }
    };
    let parent = path.resolve(ctx.actualExeDir);
    for (let depth = 0; depth <= maxParents; depth++) {
      const directory = stat(parent);
      if (!directory?.isDirectory() || directory.isSymbolicLink()) return [];
      // Never follow a nested marker through a junction/symlink. Validate each
      // component before touching the next, including the final marker file.
      const markerParts = marker.split(/[\\/]/);
      let markerPath = parent;
      let found = false;
      for (let i = 0; i < markerParts.length; i++) {
        markerPath = path.join(markerPath, markerParts[i]);
        const entry = stat(markerPath);
        if (!entry) break;
        if (entry.isSymbolicLink()) return [];
        const last = i === markerParts.length - 1;
        if (last ? !entry.isFile() : !entry.isDirectory()) return [];
        if (last) found = true;
      }
      if (found) {
        let target = parent;
        for (const part of child === "." ? [] : child.split(/[\\/]/)) {
          target = path.join(target, part);
          const entry = stat(target);
          if (entry && (!entry.isDirectory() || entry.isSymbolicLink())) return [];
        }
        return [target];
      }
      const next = path.dirname(parent);
      if (next === parent) break;
      parent = next;
    }
    return [];
  }
  if (value.preferExisting !== undefined) {
    if (!Array.isArray(value.preferExisting) || !value.preferExisting.length || value.preferExisting.length > 10
      || value.preferExisting.some(p => typeof p !== "string" || !p)
      || typeof value.defaultRoot !== "string" || !value.defaultRoot
      || typeof value.child !== "string" || !value.child || /[:*?\0]/.test(value.child)
      || value.child.split(/[\\/]/).some(p => !p || p === "." || p === "..")) return [];
    const roots = savePathCandidates(value.preferExisting, ctx);
    const defaults = savePathCandidates(value.defaultRoot, ctx);
    if (defaults.length !== 1 || !path.isAbsolute(defaults[0]) || roots.some(p => !path.isAbsolute(p))) return [];
    let root;
    for (const candidate of roots) {
      try {
        const stat = fs.lstatSync(candidate);
        if (stat.isSymbolicLink()) return [];
        if (stat.isDirectory()) { root = candidate; break; }
      } catch (error) { if (error.code !== "ENOENT") throw error; }
    }
    root ||= defaults[0];
    let target = root;
    for (const part of ["", ...value.child.split(/[\\/]/)]) {
      if (part) target = path.join(target, part);
      try {
        const stat = fs.lstatSync(target);
        if (stat.isSymbolicLink() || !stat.isDirectory()) return [];
      } catch (error) { if (error.code !== "ENOENT") throw error; }
    }
    return [target];
  }
  if (typeof value.parents !== "string" && !Array.isArray(value.parents)) return [];
  const child = value.child;
  if (typeof child !== "string" || !child || /[:\0]/.test(child)
    || child.split(/[\\/]/).some(part => !part || part === "." || part === "..")) return [];
  const parents = savePathCandidates(value.parents, ctx);
  let parent = parents.find(isDirectory) || parents[0];
  if (!parent) return [];
  if (value.newestChildMatching !== undefined) {
    if (typeof value.newestChildMatching !== "string" || !value.newestChildMatching || value.newestChildMatching.length > 200) return [];
    try { parent = newestMatchingDir(parent, new RegExp(value.newestChildMatching, "i")); } catch { return []; }
    if (!parent) return [];
  }
  return [path.join(parent, child)];
}

/**
 * Absolute save directory for a game, or null when we do not know one.
 * Callers should pass `userData` (Electron) and `installDir` when available —
 * several entries need one or both.
 */
function saveDirFor(gameSlug, ctx = defaultContext()) {
  const rule = catalogSaveRule(gameSlug, ctx);
  if (rule !== undefined) {
    if (!rule || !rule.verified) return null;
    const c = { ...defaultContext(), ...ctx };
    if (["spring-pairs", "ut99-ladder"].includes(rule.path?.directory?.requires) &&
        (rule.include || rule.fallbackPath || (c.launchArgs !== undefined && !Array.isArray(c.launchArgs)))) return null;
    const pathContext = {
      slug: gameSlug, launchArgs: Array.isArray(c.launchArgs) ? c.launchArgs : [],
      platform: c.platform || process.platform, installDir: c.installDir, exeDir: c.exeDir || c.installDir,
      actualExeDir: c.exeDir,
      executable: c.executable,
      steamAccountBinding: c.steamAccountBinding,
      verifiedLaunch: c.verifiedLaunch,
      retroArchSaveBinding: c.retroArchSaveBinding,
      luantiSaveBinding: c.luantiSaveBinding,
      nativeSaveBinding: c.nativeSaveBinding,
      roots: { USERPROFILE: c.home, HOME: c.home, APPDATA: c.appData, LOCALAPPDATA: c.localAppData, DOCUMENTS: c.documents, USERDATA: c.userData || null },
    };
    if (JSON.stringify(rule.path).includes("%XDG_DATA_HOME%")) {
      const configured = c.xdgDataHome ?? process.env.XDG_DATA_HOME;
      const dataHome = configured || path.join(c.home, ".local", "share");
      // Never restore relative to the launcher's working directory. A custom
      // root wins even before it exists; old default saves must not override it.
      pathContext.roots.XDG_DATA_HOME = path.isAbsolute(dataHome) ? dataHome : null;
    }
    const usesXdgConfig = JSON.stringify(rule.path).includes("%XDG_CONFIG_HOME%");
    if (usesXdgConfig || JSON.stringify(rule.fallbackPath || "").includes("%XDG_CONFIG_HOME%")) {
      const configured = c.xdgConfigHome ?? process.env.XDG_CONFIG_HOME;
      const configHome = configured === undefined || configured === ""
        ? path.join(c.home, ".config") : configured;
      // An invalid override must not redirect a restore into an old default or fallback.
      if (typeof configHome !== "string" || !path.isAbsolute(configHome) || configHome.includes("\0")) return null;
      pathContext.roots.XDG_CONFIG_HOME = configHome;
    }
    if (JSON.stringify(rule.path).includes("%SAVEDGAMES%")) {
      pathContext.roots.SAVEDGAMES = c.savedGames || require("./windowsSavedGames").windowsSavedGames();
    }
    const paths = savePathCandidates(rule.path, pathContext);
    const existing = paths.find(isDirectory);
    if (rule.path?.directory?.requires === "ut99-ladder") return existing || null;
    if (existing) return existing;
    // XDG configuration chooses the destination before any saves exist. Do not
    // let an existing fallback steal a restore from a configured absolute root.
    if (usesXdgConfig) return paths[0] || null;
    // These selectors identify the destination even before a game's first save.
    const selector = rule.path?.directory || rule.path;
    if (selector?.ancestor || selector?.preferExisting || selector?.steamAccount) return paths[0] || null;
    // A malformed selector must not silently redirect a restore to its fallback.
    if (!paths.length && rule.path && typeof rule.path === "object" && !Array.isArray(rule.path)) return null;
    const fallback = savePathCandidates(rule.fallbackPath, pathContext);
    return fallback.find(isDirectory) || fallback[0] || paths[0] || null;
  }
  const entry = LOCATIONS[gameSlug];
  if (!entry) return null;
  try {
    return entry.resolve({ ...defaultContext(), ...ctx }) || null;
  } catch {
    return null;
  }
}

function supportsCloudSaves(gameSlug, ctx = {}) {
  const rule = catalogSaveRule(gameSlug, ctx);
  if (rule !== undefined) return Boolean(rule && rule.verified && rule.path);
  return Object.prototype.hasOwnProperty.call(LOCATIONS, gameSlug);
}

/**
 * Local retention for a game. Unlimited unless a game opts into a limit,
 * because this storage belongs to the player, not to us.
 */
function policyFor(gameSlug, ctx = {}) {
  const rule = catalogSaveRule(gameSlug, ctx);
  const entry = rule === undefined ? LOCATIONS[gameSlug] : rule || null;
  return {
    notice: entry?.notice || entry?.path?.notice || null,
    maxSnapshotMb: entry?.maxSnapshotMb ?? DEFAULT_MAX_SNAPSHOT_MB,
    keep: entry?.keep ?? DEFAULT_KEEP_LOCAL,
    /*
     * Named files to copy, for games whose save sits in the install directory
     * alongside megabytes of static game data. Null means take the directory,
     * which is right everywhere the save has a folder of its own.
     */
    only: entry?.include ?? null,
      filter: effectiveRetroArchRuleFor(gameSlug, ctx)
        ? (ctx.retroArchSaveBinding?.ok ? { directory: entry.path.directory || entry.path, files: ctx.retroArchSaveBinding.filter.files } : null)
        : entry?.path?.directory ? entry.path : null,
  };
}

function steamAccountRuleFor(gameSlug, ctx = {}) {
  const rule = catalogSaveRule(gameSlug, ctx);
  const selector = rule?.path?.directory || rule?.path;
  return selector?.steamAccount || (selector?.requires === "steam-account-root" ? selector.path : null);
}

function verifiedLaunchRuleFor(gameSlug, ctx = {}) {
  const rule = catalogSaveRule(gameSlug, ctx);
  const directory = rule?.path?.directory || rule?.path;
  return directory?.requires === "verified-launch-root" ? directory.path : null;
}

function juliusRuleFor(gameSlug, ctx = {}) {
  const rule = catalogSaveRule(gameSlug, ctx);
  const directory = rule?.path?.directory || rule?.path;
  return directory?.requires === "julius-root" ? directory.path : null;
}

function nativeSaveRuleFor(gameSlug, ctx = {}) {
  const rule = catalogSaveRule(gameSlug, ctx);
  const directory = rule?.path?.directory || rule?.path;
  return require("./nativeSaveRoots").CAPABILITIES.includes(directory?.requires) ? directory : null;
}

function effectiveRetroArchRuleFor(gameSlug, ctx = {}) {
  const rule = catalogSaveRule(gameSlug, ctx);
  const directory = rule?.path?.directory || rule?.path;
  return directory?.requires === "effective-retroarch" ? directory.path : null;
}

/**
 * Whether a snapshot is small enough to upload on a given plan.
 *
 * Decided on measured bytes rather than on which game produced them: size is
 * the thing that costs money, and no game is reliably small or reliably large.
 */
function cloudPolicyFor(plan = "free") {
  return CLOUD_POLICY[plan] ?? CLOUD_POLICY.free;
}

function canUploadSnapshot(bytes, plan = "free") {
  const { maxSnapshotMb } = cloudPolicyFor(plan);
  return bytes <= maxSnapshotMb * 1024 * 1024;
}

function supportedSlugs() {
  return Object.keys(LOCATIONS);
}

/** Why a game has no save backups, when that is deliberate rather than pending. */
function noLocalSavesReason(gameSlug) {
  return NO_LOCAL_SAVES[gameSlug] || null;
}

module.exports = {
  luantiRuleFor: (slug, ctx) => {
    const rule = catalogSaveRule(slug, ctx);
    const dir = rule?.path?.directory || rule?.path;
    return dir?.requires === "luanti-worlds" ? dir.path : null;
  },
  saveRuleFor: catalogSaveRule,
  usesSavedGamesRoot: (slug, ctx) => /%SAVEDGAMES%/.test(JSON.stringify(catalogSaveRule(slug, ctx)) || ""),
  effectiveRetroArchRuleFor,
  verifiedLaunchRuleFor,
  steamAccountRuleFor,
  juliusRuleFor,
  nativeSaveRuleFor,
  setCatalogResolver,
  LOCATIONS,
  NO_LOCAL_SAVES,
  noLocalSavesReason,
  newestMatchingDir,
  saveDirFor,
  supportsCloudSaves,
  supportedSlugs,
  defaultContext,
  policyFor,
  cloudPolicyFor,
  canUploadSnapshot,
  CLOUD_POLICY,
  DEFAULT_MAX_SNAPSHOT_MB,
};
