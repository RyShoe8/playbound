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
 * restoring it, then add it here with `verified` set.
 */
const path = require("path");
const fs = require("fs");
const { forPlatform, expandPath } = require("./launchFixes/catalogFixes");
let catalogResolver = () => null;
function setCatalogResolver(resolve) { catalogResolver = resolve; }
function catalogSaveRule(slug, ctx = {}) {
  const fixes = ctx.fixes === undefined ? catalogResolver(slug, ctx) : ctx.fixes;
  if (!fixes || !Object.prototype.hasOwnProperty.call(fixes, "saves")) return undefined;
  // A missing platform or false is an explicit opt-out, never a legacy fallback.
  return forPlatform(fixes.saves, ctx.platform || process.platform) || false;
}

/** The first of `rels` under `root` that exists, else the first one (it will be created on first save). */
function firstExistingDir(root, rels) {
  if (!root) return null;
  for (const rel of rels) {
    const dir = path.join(root, rel);
    try {
      if (fs.statSync(dir).isDirectory()) return dir;
    } catch {
      /* try the next layout */
    }
  }
  return path.join(root, rels[0]);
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
const LOCATIONS = {
  "0ad": {
    verified: "same user-data root the launcher writes 0 A.D. mods into",
    resolve: (c) =>
      process.platform === "darwin"
        ? path.join(c.appData, "0ad", "saves")
        : path.join(c.documents, "My Games", "0ad", "saves"),
  },
  mindustry: {
    verified: "same user-data root the launcher writes Mindustry mods into",
    resolve: (c) => path.join(c.appData, "Mindustry", "saves"),
  },
  openttd: {
    verified: "same user-data root the launcher writes OpenTTD content into",
    resolve: (c) => path.join(c.appData, "OpenTTD", "save"),
  },
  "endless-sky": {
    verified: "same user-data root the launcher writes Endless Sky plugins into",
    resolve: (c) => path.join(c.appData, "endless-sky", "saves"),
  },
  naev: {
    verified: "same user-data root the launcher writes Naev plugins into",
    resolve: (c) => path.join(c.appData, "naev", "saves"),
  },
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

  /* ── Documented from upstream, not yet exercised on a real install ──────
   * The entries above are proven: they are the same user-data roots the
   * launcher already writes mods into. The ones below come from upstream
   * documentation instead, so they are marked as such — a wrong path here
   * mostly yields "no-saves", and SaveData refuses anything resolving to a
   * home or system root, but they are worth confirming as each game is played.
   */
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
  openra: {
    verified: "documented — OpenRA support directory",
    resolve: (c) => path.join(c.documents, "OpenRA", "Saves"),
  },
  freeciv: {
    verified: "documented — Freeciv save directory",
    resolve: (c) => path.join(c.appData, "freeciv", "saves"),
  },
  hedgewars: {
    verified: "documented — Hedgewars user data directory",
    resolve: (c) => path.join(c.documents, "Hedgewars", "Saves"),
  },
  supertux: {
    verified: "documented — SuperTux profile directory",
    resolve: (c) => path.join(c.appData, "SuperTux2"),
  },
  "shattered-pixel-dungeon": {
    verified: "documented — libGDX user directory used by the desktop build",
    resolve: (c) => path.join(c.home, ".shatteredpixel", "shattered-pixel-dungeon"),
  },
  /*
   * Games that keep settings (window mode, pad bindings) inside their own
   * install folder, so a reinstall wiped them. Folders located on real
   * installs on 2026-10-04; nested under the archive's own top folder.
   */
  "streets-of-rage-remake": {
    verified: "located on a real install 2026-10-04 — savegame.sor holds settings and progress",
    resolve: (c) => firstExistingDir(c.installDir, ["StreetOfRageRemakev5/SORRv5/savegame", "SORRv5/savegame", "savegame"]),
  },
  "tmnt-rescue-palooza": {
    verified: "located on a real install 2026-10-04 — OpenBOR Saves/*.cfg (display, pad bindings) and progress",
    resolve: (c) => firstExistingDir(c.installDir, ["TMNT Rescue-Palooza 1.15/Saves", "Saves"]),
  },
  "x-men-arcade-remake": {
    verified: "located on a real install 2026-10-04 — OpenBOR Saves/*.cfg and *.hi",
    resolve: (c) => firstExistingDir(c.installDir, ["XMArcade/Saves", "Saves"]),
  },
  holocure: {
    verified: "documented — GameMaker local app data directory",
    resolve: (c) => path.join(c.localAppData || c.appData, "HoloCure"),
  },
  alephone: {
    verified: "documented — Aleph One user saved games directory",
    resolve: (c) =>
      process.platform === "darwin"
        ? path.join(c.appData, "AlephOne", "Saved Games")
        : path.join(c.localAppData || c.appData, "AlephOne", "Saved Games"),
  },
  "marathon-2": {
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
  "opentyrian-2000": {
    verified: "OpenTyrian 2000 save and config location",
    resolve: (c) => c.installDir || null,
    include: ["tyrian.sav", "opentyrian.cfg", "tyrian.cfg"],
    note: "Save and settings live beside the executable.",
  },
  "tes-arena": {
    verified: "documented — Arena save games directory",
    resolve: (c) => (c.installDir ? path.join(c.installDir, "SAVE") : null),
  },
  starcraft: {
    verified: "documented — StarCraft user saves directory in Documents",
    resolve: (c) => path.join(c.documents, "StarCraft", "Save"),
  },
  daggerfall: {
    verified: "documented — Daggerfall Unity saves directory in AppData",
    resolve: (c) => path.join(c.appData, "Daggerfall Unity", "Saves"),
  },
  freedoom: {
    verified: "documented — Doom source port saves directory",
    resolve: (c) => path.join(c.documents, "My Games", "Doom", "saves"),
  },
  "dune-legacy": {
    verified: "documented — Dune Legacy saves in appData",
    resolve: (c) => path.join(c.appData, "dunelegacy", "save"),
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
  /*
   * Neo Geo create-a-team progress is battery NVRAM written by FBNeo under
   * RetroArch's savefiles directory. The managed runtime is shared, so only
   * this set's files are included — never the whole fbneo folder.
   */
  "baseball-stars-2": {
    verified:
      "documented — FBNeo stores Neo Geo NVRAM in SAVEFILES_DIRECTORY/fbneo as " +
      "bstars2.fs (and occasionally .nv); PlayBound's managed RetroArch uses that layout",
    resolve: (c) => resolveManagedFbneoSaveDir(c),
    include: ["bstars2.fs", "bstars2.nv"],
    note: "Create-a-team / battery progress. Exit the game cleanly so FBNeo flushes NVRAM.",
  },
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

/**
 * Games with no local saves to protect.
 *
 * Recorded rather than left absent so nobody adds them later assuming an
 * oversight. In each of these, progress lives on someone else's server: there
 * is nothing on disk that restoring could bring back, and pretending otherwise
 * would be a worse promise than saying nothing.
 */
const NO_LOCAL_SAVES = {
  "asherons-call": "MMORPG character data and inventory are stored server-side on ACEmulator worlds; local data is launcher configs and Decal plugin settings.",
  "wolfenstein-enemy-territory": "Pure multiplayer objective shooter; local data is configs (etconfig.cfg) and demos rather than persistent save games.",
  wolfenstein: "Pure multiplayer objective shooter; local data is configs (etconfig.cfg) and demos rather than persistent save games.",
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
  xonotic: "Keeps configs and demos, not save games.",
  unvanquished: "Keeps configs and demos, not save games.",
  "beyond-all-reason": "Matches are server-side; local data is replays and settings.",
  "zero-k": "Matches are server-side; local data is replays and settings.",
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
    const paths = (Array.isArray(rule.path) ? rule.path : [rule.path]).flatMap(raw => expandPath(raw, {
      platform: c.platform || process.platform, installDir: c.installDir, exeDir: c.exeDir || c.installDir,
      roots: { USERPROFILE: c.home, HOME: c.home, APPDATA: c.appData, LOCALAPPDATA: c.localAppData, DOCUMENTS: c.documents },
    }));
    return paths.find(p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } }) || paths[0] || null;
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
    maxSnapshotMb: entry?.maxSnapshotMb ?? DEFAULT_MAX_SNAPSHOT_MB,
    keep: entry?.keep ?? DEFAULT_KEEP_LOCAL,
    /*
     * Named files to copy, for games whose save sits in the install directory
     * alongside megabytes of static game data. Null means take the directory,
     * which is right everywhere the save has a folder of its own.
     */
    only: entry?.include ?? null,
  };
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
