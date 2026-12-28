/** Customer-owned world data only. Never accepts caller-supplied filesystem
 * paths; the managed server ID and recipe select one isolated directory. */
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";

const MAX_BYTES = 5 * 1024 ** 3;
const MAX_FILES = 50_000;
const BACKUP_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// World data for each game, relative to the shared home. Every path sits
// inside one customer server's own pb-<id> folder — never a shared directory.
const WORLD_SOURCES = {
  // The Steam supervisor names rooms by digest. Never snapshot the room root
  // (status, private configuration and home are siblings of the saved world).
  "aneurism-iv": folder => ["aneurism-iv-servers", "pb-"+createHash("sha256").update(folder.slice(3)).digest("hex").slice(0,24), "data"],
  teeworlds: (folder) => ["customer-sandboxes", folder],
  bzflag: (folder) => ["bzflag-servers", folder],
  hedgewars: (folder) => ["hedgewars-servers", folder],
  openarena: (folder) => ["openarena-servers", folder],
  "battle-for-wesnoth": (folder) => ["wesnoth-servers", folder],
  mindustry: (folder) => ["mindustry", folder],
  supertuxkart: (folder) => ["supertuxkart-servers", folder],
  "0-ad": (folder) => ["0ad-servers", folder],
  ysoccer: (folder) => ["ysoccer-servers", folder],
  flightgear: (folder) => ["flightgear-servers", folder],
  "hurry-curry": (folder) => ["hurry-curry-servers", folder],
  assaultcube: (folder) => ["assaultcube-servers", folder],
  xonotic: (folder) => ["xonotic-servers", folder],
  hypersomnia: (folder) => ["hypersomnia", folder],
  unvanquished: (folder) => ["unvanquished", folder],
  "space-station-14": (folder) => ["space-station-14-servers", folder],
  veloren: (folder) => ["veloren-servers", folder],
  triplea: (folder) => ["triplea-servers", folder],
  openra: (folder) => ["openra-servers", folder],
  openhv: (folder) => ["openhv-servers", folder],
  "earth-2140-trilogy": (folder) => ["earth-2140-servers", folder],
  freedoom: (folder) => ["freedoom-servers", folder],
  "wolfenstein-enemy-territory": (folder) => ["et", folder.slice(-16)],
  "medal-of-honor-allied-assault": (folder) => ["openmohaa", "pb-"+folder.slice(-8)],
  openttd: (folder) => ["openttd-servers", folder],
  luanti: (folder) => ["luanti-servers", folder],
  // Saved games only; the startup script beside them is regenerated each start.
  freeciv: (folder) => ["freeciv-servers", folder, "saves"],
  // Player, cell, world and map data. The scripts around it are copied from
  // the install on every start, so they are not part of a restore point.
  morrowind: (folder) => ["morrowind-servers", folder, "server", "data"],
  // Paid-plan games (dedicatedRecipes.js). Each folder is the one that recipe writes the world to.
  "ark-survival-ascended": (folder) => ["ark-ascended-servers", folder, "ShooterGame", "Saved", "SavedArks"],
  enshrouded: (folder) => ["enshrouded-servers", folder, "savegame"],
  "ark-survival-evolved": (folder) => ["ark-evolved-servers", folder, "ShooterGame", "Saved", "SavedArks"],
  "minecraft-bedrock": (folder) => ["minecraft-bedrock-servers", folder, "worlds", "PlayBound"],
  "minecraft-java": (folder) => ["minecraft-java-servers", folder, "world"],
  "7-days-to-die": (folder) => ["seven-days-servers", folder, "data", "Saves", "Navezgane", "PlayBound"],
  "project-zomboid": (folder) => ["zomboid-servers", folder, "Saves", "Multiplayer", "PlayBound"],
  palworld: (folder) => ["palworld-servers", folder, "Pal", "Saved", "SaveGames"],
  satisfactory: (folder) => ["satisfactory-servers", folder, ".config", "Epic", "FactoryGame", "Saved", "SaveGames", "server"],
  rust: (folder) => ["rust-servers", folder, "server", "playbound"],
  valheim: (folder) => ["valheim-servers", folder, "worlds_local"],
  terraria: (folder) => ["terraria-servers", folder, "Worlds"],
  factorio: (folder) => ["factorio-servers", folder, "saves"],
  "core-keeper": (folder) => ["core-keeper-servers", folder, "data"],
  "vintage-story": (folder) => ["vintage-story-servers", folder, "data"],
  "rimworld-together": (folder) => ["rimworld-together-servers", folder, "Assets"],
  necesse: (folder) => ["necesse-servers", folder, "saves"],
  "dont-starve-together": (folder) => ["dont-starve-together-servers", folder, "PlayBound", "Cluster_1", "Master", "save"],
  barotrauma: (folder) => ["barotrauma-servers", folder, "runtime", "Data", "Multiplayer"],
  trackmania: (folder) => ["trackmania-servers", folder, "runtime", "UserData"],
  unturned: (folder) => ["unturned-servers", folder],
};

/** Games whose customer servers keep world data worth a restore point. */
export const WORLD_BACKUP_GAMES = Object.freeze(Object.keys(WORLD_SOURCES));

export const OFFLINE_BACKUP_GAMES = ["aneurism-iv", "rust", "palworld", "enshrouded", "factorio"];

export function isWorldBackupGame(gameSlug) {
  return Object.hasOwn(WORLD_SOURCES, gameSlug);
}

function paths(serverId, gameSlug, home) {
  if (!/^[0-9a-f]{24}$/i.test(serverId)) throw new Error("Invalid customer server ID");
  const locate = Object.hasOwn(WORLD_SOURCES, gameSlug) ? WORLD_SOURCES[gameSlug] : null;
  if (!locate) throw new Error("This game has no persistent world-data backup");
  const folder = `pb-${serverId}`;
  const source = path.join(home, ...locate(folder));
  const backupRoot = path.join(home, "dedicated-backups", serverId, gameSlug);
  return { source, backupRoot };
}

/** Shared directory contract for customer world backups and file management. */
export function worldDataDirectory(serverId, gameSlug, home = process.env.HOME || "/var/lib/playbound-host") {
  return paths(serverId, gameSlug, home).source;
}

function measure(dir) {
  let bytes = 0;
  let files = 0;
  function walk(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const file = path.join(current, entry.name);
      const stat = fs.lstatSync(file);
      if (stat.isSymbolicLink() || (!stat.isDirectory() && !stat.isFile())) throw new Error("World data contains an unsupported link or device");
      if (stat.isDirectory()) walk(file);
      else { bytes += stat.size; files++; }
      if (bytes > MAX_BYTES || files > MAX_FILES) throw new Error("World data exceeds the backup limit");
    }
  }
  walk(dir);
  return { bytes, files };
}

function snapshotDir(root, id) {
  if (!BACKUP_ID.test(id)) throw new Error("Invalid backup ID");
  return path.join(root, id);
}

export function listWorldBackups(serverId, gameSlug, home = process.env.HOME || "/var/lib/playbound-host") {
  const { backupRoot } = paths(serverId, gameSlug, home);
  if (!fs.existsSync(backupRoot)) return [];
  return fs.readdirSync(backupRoot, { withFileTypes: true }).filter((entry) => entry.isDirectory() && BACKUP_ID.test(entry.name))
    .flatMap((entry) => {
      try {
        const base = snapshotDir(backupRoot, entry.name);
        const info = JSON.parse(fs.readFileSync(path.join(base, "metadata.json"), "utf8"));
        if (info.serverId !== serverId || info.gameSlug !== gameSlug || !fs.statSync(path.join(base, "data")).isDirectory()) return [];
        return [{ id: entry.name, createdAt: info.createdAt, bytes: info.bytes, files: info.files, kind: info.kind }];
      } catch { return []; }
    }).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/** Scheduled backups and the owner's own have separate limits, so one never pushes out the other. */
function prune(serverId, gameSlug, home, retention, automatic) {
  for (const entry of listWorldBackups(serverId, gameSlug, home).filter((row) => (row.kind === "automatic") === automatic).slice(retention)) {
    const { backupRoot } = paths(serverId, gameSlug, home);
    fs.rmSync(snapshotDir(backupRoot, entry.id), { recursive: true, force: false });
  }
}

function requireDiskSpace(folder, bytes) {
  const space = fs.statfsSync(folder);
  const reserve = Math.max(2 * 1024 ** 3, (space.blocks * space.bsize) / 10);
  if (space.bavail * space.bsize - bytes < reserve) throw new Error("The host does not have enough free space for this backup");
}

export function createWorldBackup(serverId, gameSlug, retention = 3, home = process.env.HOME || "/var/lib/playbound-host", kind = "manual") {
  if (kind !== "manual" && kind !== "automatic") throw new Error("Invalid backup kind");
  if (!Number.isInteger(retention) || retention < 1 || retention > 50) throw new Error("Invalid backup retention");
  const { source, backupRoot } = paths(serverId, gameSlug, home);
  if (!fs.existsSync(source) || !fs.statSync(source).isDirectory()) throw new Error("No saved world data exists for this server yet");
  const size = measure(source);
  fs.mkdirSync(backupRoot, { recursive: true, mode: 0o700 });
  // Nobody watches a scheduled backup, so it must never be what fills the disk.
  if (kind === "automatic") requireDiskSpace(backupRoot, size.bytes);
  const id = randomUUID();
  const temp = path.join(backupRoot, `.creating-${id}`);
  const dest = snapshotDir(backupRoot, id);
  try {
    fs.mkdirSync(temp, { mode: 0o700 });
    fs.cpSync(source, path.join(temp, "data"), { recursive: true, errorOnExist: true, force: false, filter: (file) => {
      if (fs.lstatSync(file).isSymbolicLink()) throw new Error("World data contains a symbolic link");
      return true;
    } });
    const copied = measure(path.join(temp, "data"));
    if (copied.bytes !== size.bytes || copied.files !== size.files) throw new Error("World data changed while the backup was being copied");
    const info = { serverId, gameSlug, id, kind, createdAt: new Date().toISOString(), ...size };
    fs.writeFileSync(path.join(temp, "metadata.json"), JSON.stringify(info), { mode: 0o600 });
    fs.renameSync(temp, dest);
    prune(serverId, gameSlug, home, retention, kind === "automatic");
    return info;
  } catch (error) {
    if (fs.existsSync(temp)) fs.rmSync(temp, { recursive: true, force: true });
    throw error;
  }
}

export function restoreWorldBackup(serverId, gameSlug, backupId, retention = 3, home = process.env.HOME || "/var/lib/playbound-host") {
  if (!Number.isInteger(retention) || retention < 1 || retention > 50) throw new Error("Invalid backup retention");
  const { source, backupRoot } = paths(serverId, gameSlug, home);
  const base = snapshotDir(backupRoot, backupId);
  const info = JSON.parse(fs.readFileSync(path.join(base, "metadata.json"), "utf8"));
  if (info.serverId !== serverId || info.gameSlug !== gameSlug) throw new Error("Backup does not belong to this server");
  const saved = path.join(base, "data");
  measure(saved);
  const token = randomUUID();
  const temp = `${source}.restore-${token}`;
  const safety = `${source}.before-restore-${token}`;
  fs.mkdirSync(path.dirname(source), { recursive: true, mode: 0o700 });
  try {
    fs.cpSync(saved, temp, { recursive: true, errorOnExist: true, force: false, filter: (file) => {
      if (fs.lstatSync(file).isSymbolicLink()) throw new Error("Backup contains a symbolic link");
      return true;
    } });
    measure(temp);
    const hadSource = fs.existsSync(source);
    if (hadSource) fs.renameSync(source, safety);
    try { fs.renameSync(temp, source); }
    catch (error) {
      if (hadSource) fs.renameSync(safety, source);
      throw error;
    }
    if (hadSource) {
      const before = measure(safety);
      const beforeId = randomUUID();
      const beforeDir = snapshotDir(backupRoot, beforeId);
      fs.mkdirSync(beforeDir, { recursive: true, mode: 0o700 });
      fs.renameSync(safety, path.join(beforeDir, "data"));
      fs.writeFileSync(path.join(beforeDir, "metadata.json"), JSON.stringify({ serverId, gameSlug, id: beforeId, kind: "before-restore", createdAt: new Date().toISOString(), ...before }), { mode: 0o600 });
    }
    prune(serverId, gameSlug, home, retention, false);
    return { restored: backupId, beforeRestoreSaved: hadSource };
  } finally {
    if (fs.existsSync(temp)) fs.rmSync(temp, { recursive: true, force: true });
  }
}
