"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { resolveModdbDownload } = require("./moddbDownload");

const page = "https://www.moddb.com/mods/stalker-anomaly/addons/xrrazom-stalker-anomaly-co-op-slim";
const filename = "xrRazom-1.5-Slim.zip";
const sha256 = "f57d8173d45c32dc9dd4808cde5b3c75e8af90e69b669c694ab879453804fb21";

async function requireFile(root, file) {
  const item = await fs.lstat(path.join(root, file)).catch(() => null);
  if (!item?.isFile() || !item.size) throw new Error("Missing or empty Anomaly file: " + file);
}

async function copyTree(source, destination) {
  await fs.cp(source, destination, {
    recursive: true, force: true,
    filter: async file => {
      if ((await fs.lstat(file)).isSymbolicLink()) throw new Error("Use an Anomaly folder without linked files.");
      return true;
    },
  });
}

async function install(base, dir, io) {
  if (!base) throw new Error("Install or locate standalone Anomaly 1.5.3 first.");
  const root = path.resolve(path.basename(base).toLowerCase() === "bin" ? path.dirname(base) : base);
  await requireFile(root, "AnomalyLauncher.exe");
  await requireFile(root, "fsgame.ltx");
  await requireFile(root, "bin/AnomalyDX11.exe");
  const db = await fs.lstat(path.join(root, "db")).catch(() => null);
  if (!db?.isDirectory() || !(await fs.readdir(path.join(root, "db"))).length)
    throw new Error("Locate a complete standalone Anomaly 1.5.3 installation.");
  if (await fs.lstat(path.join(root, "xrRazom-release.txt")).catch(() => null))
    throw new Error("Select clean Anomaly 1.5.3 as the base, not an existing co-op installation.");
  await fs.mkdir(path.dirname(dir), { recursive: true });
  const work = await fs.mkdtemp(dir + "-install-");
  try {
    const staged = path.join(work, "game");
    const unpacked = path.join(work, "slim");
    const zip = path.join(work, filename);
    const release = await (io.resolve || resolveModdbDownload)(page);
    if (release.filename !== filename) throw new Error("The xrRazom release changed. Update PlayBound before installing.");
    io.progress("downloading");
    await io.download(release.url, zip);
    await io.verify(zip, sha256);
    io.progress("extracting");
    await io.extract(zip, unpacked);
    await requireFile(unpacked, "Anomaly/bin/AnomalyDX11.exe");
    await requireFile(unpacked, "Anomaly/gamedata/configs/mod_script_dxml.ltx");
    await requireFile(unpacked, "gamedata/configs/mod_system_xrr_map_marks.ltx");

    // Only copy game data. The parent may itself contain several editions.
    await fs.mkdir(staged);
    for (const item of await fs.readdir(root, { withFileTypes: true })) {
      if (/^(bin|db|gamedata|tools)$/i.test(item.name) ||
          (item.isFile() && /\.(exe|dll|ltx|ini|txt|ico|xml|config)$/i.test(item.name))) {
        await copyTree(path.join(root, item.name), path.join(staged, item.name));
      }
    }
    for (const folder of ["bin", "gamedata"])
      await copyTree(path.join(unpacked, "Anomaly", folder), path.join(staged, folder));
    await copyTree(path.join(unpacked, "gamedata"), path.join(staged, "gamedata"));
    await copyTree(path.join(unpacked, "xrRazom-release.txt"), path.join(staged, "xrRazom-release.txt"));
    // Preserve only this edition's player data during repairs.
    const saves = path.join(dir, "appdata");
    if (await fs.lstat(saves).catch(err => { if (err.code !== "ENOENT") throw err; }))
      await copyTree(saves, path.join(staged, "appdata"));
    await io.promote(staged, dir);
    return { dir, exe: path.join(dir, "AnomalyLauncher.exe"), version: "1.5" };
  } finally {
    await fs.rm(work, { recursive: true, force: true });
  }
}

function standalone(game) {
  return game?.editions?.official || game?.editions?.base ||
    (game && (!game.editionSlug || game.editionSlug === "official") && (game.dir || game.exe) ? game : null);
}

module.exports = { install, standalone, page, filename, sha256 };
