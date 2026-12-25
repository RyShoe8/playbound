"use strict";
const fs = require("node:fs");
const fsp = fs.promises;
const path = require("node:path");

/*
 * Add-ons that several editions install unchanged (FreeSpace 2's MediaVPs are
 * gigabytes, and most of its campaigns need them) are marked `reuse` in the
 * catalog. Each install records what those add-ons put on disk, and a later
 * install hard links the same files instead of downloading them again. Every
 * folder stays complete, so removing one edition never breaks another.
 */
const RECORD = ".playbound-addons.json";
const STAGE = ".playbound-addon";

function canReuse(addon) {
  return Boolean(addon?.reuse && addon.extract && /^[a-f0-9]{64}$/i.test(addon.sha256 || ""));
}

function readRecord(root) {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(root, RECORD), "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function inside(root, relative) {
  if (typeof relative !== "string") return null;
  const base = path.resolve(root);
  const full = path.resolve(base, relative);
  return full === base || full.startsWith(base + path.sep) ? full : null;
}

async function listFiles(root, dir = root) {
  const files = [];
  for (const item of await fsp.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) files.push(...await listFiles(root, full));
    else if (item.isFile()) {
      files.push({ path: path.relative(root, full).split(path.sep).join("/"), size: (await fsp.stat(full)).size });
    }
  }
  return files;
}

async function remember(root, addon, files) {
  const record = readRecord(root);
  record[addon.sha256.toLowerCase()] = { dest: addon.dest || "", files };
  await fsp.writeFile(path.join(root, RECORD), JSON.stringify(record));
}

/** The donor's files for this add-on, or null unless every one is still intact. */
async function intactFiles(donor, addon) {
  const saved = readRecord(donor)[addon.sha256.toLowerCase()];
  if (!saved || !Array.isArray(saved.files) || !saved.files.length) return null;
  const base = inside(donor, saved.dest);
  if (!base) return null;
  const files = [];
  for (const file of saved.files) {
    const source = inside(base, file?.path);
    if (!source) return null;
    const stat = await fsp.lstat(source).catch(() => null);
    if (!stat?.isFile() || stat.size !== file.size) return null;
    files.push({ source, path: file.path, size: file.size });
  }
  return files;
}

/** Fill the add-on from an installed copy. False means it has to be downloaded. */
async function reuseAddon(addon, root, targetDir, donors) {
  if (!canReuse(addon)) return false;
  for (const donor of donors) {
    if (!donor || path.resolve(donor) === path.resolve(root)) continue;
    const files = await intactFiles(donor, addon);
    if (!files) continue;
    for (const file of files) {
      const dest = path.join(targetDir, file.path);
      await fsp.mkdir(path.dirname(dest), { recursive: true });
      await fsp.rm(dest, { force: true });
      // Another drive, or a file system without hard links.
      await fsp.link(file.source, dest).catch(() => fsp.copyFile(file.source, dest));
    }
    await remember(root, addon, files.map(({ path: name, size }) => ({ path: name, size })));
    return true;
  }
  return false;
}

/** Unpack on its own first, so the record lists this add-on's files and no others. */
async function extractReusable(addon, archive, root, targetDir, extract) {
  const stage = path.join(root, STAGE);
  await fsp.rm(stage, { recursive: true, force: true });
  try {
    await extract(archive, stage);
    const files = await listFiles(stage);
    if (!files.length) throw new Error(`Add-on "${addon.name || addon.id}" is empty`);
    for (const file of files) {
      const dest = path.join(targetDir, file.path);
      await fsp.mkdir(path.dirname(dest), { recursive: true });
      await fsp.rm(dest, { force: true });
      await fsp.rename(path.join(stage, file.path), dest);
    }
    await remember(root, addon, files);
  } finally {
    await fsp.rm(stage, { recursive: true, force: true });
  }
}

/** For copying the base game out of an installed edition: true for everything its add-ons did not add. */
function baseFileFilter(root) {
  const added = new Set([path.join(path.resolve(root), RECORD)]);
  for (const saved of Object.values(readRecord(root))) {
    const dir = inside(root, saved?.dest || "");
    if (!dir) continue;
    // A folder of its own goes as a whole, with the caches the game keeps there.
    if (dir !== path.resolve(root)) added.add(dir);
    else for (const file of Array.isArray(saved.files) ? saved.files : []) {
      const full = inside(dir, file?.path);
      if (full && full !== dir) added.add(full);
    }
  }
  return (source) => !added.has(path.resolve(source));
}

/** Move a finished add-on folder into the game folder, replacing files of the same name. */
async function mergeInto(sourceDir, targetDir) {
  await fsp.mkdir(targetDir, { recursive: true });
  for (const item of await fsp.readdir(sourceDir, { withFileTypes: true })) {
    const source = path.join(sourceDir, item.name);
    const dest = path.join(targetDir, item.name);
    const existing = await fsp.lstat(dest).catch(() => null);
    if (item.isDirectory() && existing?.isDirectory()) await mergeInto(source, dest);
    else {
      await fsp.rm(dest, { recursive: true, force: true });
      await fsp.rename(source, dest);
    }
  }
  await fsp.rm(sourceDir, { recursive: true, force: true });
}

module.exports = { canReuse, reuseAddon, extractReusable, baseFileFilter, mergeInto };
