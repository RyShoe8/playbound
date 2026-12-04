const fs = require("fs/promises");
const path = require("path");
const { DOMParser, XMLSerializer } = require("@xmldom/xmldom");

function validRelative(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 250 &&
    !/[\\:\0]/.test(value) && value.split("/").every(p => p && p !== "." && p !== "..");
}
function validateFilter(filter) {
  if (!filter || !Array.isArray(filter.files) || !filter.files.length || filter.files.length > 50 ||
      filter.files.some(p => !validRelative(p))) throw new Error("Invalid filtered save paths");
  if (filter.xml !== undefined && (!Array.isArray(filter.xml) || filter.xml.length > 10)) throw new Error("Invalid save XML rules");
  for (const rule of filter.xml || []) {
    if (!validRelative(rule.file) || /[*?]/.test(rule.file) || !/^[A-Za-z_][\w.-]*$/.test(rule.element) ||
        !Array.isArray(rule.attributes) || !rule.attributes.length || rule.attributes.length > 30 ||
        rule.attributes.some(a => !/^[A-Za-z_][\w.-]*$/.test(a.name) || typeof a.value !== "string" || a.value.length > 100)) {
      throw new Error("Invalid save XML attributes");
    }
  }
}
function matches(pattern, file) {
  const pieces = pattern.split("/").map(p => p === "**" ? "(?:[^/]+/)*" :
    p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]") + "/");
  return new RegExp("^" + pieces.join("").replace(/\/$/, "") + "$", "i").test(file);
}

// A directory is worth visiting only if its full prefix can still lead to a
// matching file. A recursive wildcard does not erase earlier path components.
function canContainMatch(pattern, directory) {
  const parts = pattern.split("/"), dirs = directory.split("/");
  const memo = new Map();
  function visit(p, d) {
    const key = `${p}:${d}`;
    if (memo.has(key)) return memo.get(key);
    let result;
    if (d === dirs.length) result = p < parts.length;
    else if (p === parts.length) result = false;
    else if (parts[p] === "**") result = visit(p + 1, d) || visit(p, d + 1);
    else result = matches(parts[p], dirs[d]) && visit(p + 1, d + 1);
    memo.set(key, result);
    return result;
  }
  return visit(0, 0);
}

// Never follow a symlink, including one at the root. Missing roots are normal
// before the first save; unreadable roots and nested entries are real failures.
async function selectedFiles(root, filter) {
  validateFilter(filter);
  let stat;
  try { stat = await fs.lstat(root); } catch (error) { if (error.code === "ENOENT") return []; throw error; }
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Invalid filtered save root");
  const files = [];
  async function walk(dir, prefix = "") {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const rel = prefix + entry.name;
      if (!validRelative(rel) || entry.isSymbolicLink()) continue;
      if (entry.isDirectory() && filter.files.some(pattern => canContainMatch(pattern, rel))) {
        await walk(path.join(dir, entry.name), rel + "/");
      }
      else if (entry.isFile() && filter.files.some(p => matches(p, rel))) files.push(rel);
    }
  }
  await walk(root);
  return files;
}

function sanitizeXml(text, rule) {
  // No custom entities, external subsets, or recovery from malformed XML.
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error("Unsupported save XML declarations");
  const doc = new DOMParser({ onError: () => { throw new Error("Invalid save XML"); } }).parseFromString(text, "text/xml");
  const elements = doc.getElementsByTagName(rule.element);
  if (!elements.length) throw new Error("Save XML does not match the catalog rule");
  for (let i = 0; i < elements.length; i++) {
    for (const attr of rule.attributes) elements[i].setAttribute(attr.name, attr.value);
  }
  return new XMLSerializer().serializeToString(doc);
}

async function measureFiltered(root, filter, limit = Infinity) {
  let bytes = 0;
  for (const rel of await selectedFiles(root, filter)) {
    bytes += (await fs.stat(path.join(root, rel))).size;
    if (bytes > limit) break;
  }
  return bytes;
}

async function copyFiltered(from, to, filter) {
  let bytes = 0;
  const files = await selectedFiles(from, filter);
  for (const rel of files) {
    const source = path.join(from, rel), dest = path.join(to, rel);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    const rule = filter.xml?.find(r => r.file.toLowerCase() === rel.toLowerCase());
    if (rule) {
      if ((await fs.stat(source)).size > 16 * 1024 * 1024) throw new Error("Save XML exceeds size limit");
      await fs.writeFile(dest, sanitizeXml(await fs.readFile(source, "utf8"), rule), "utf8");
    } else await fs.copyFile(source, dest);
    bytes += (await fs.stat(dest)).size;
  }
  return { files: files.length, bytes };
}

async function restoreFiltered(from, target, filter) {
  // A symlink ancestor could otherwise redirect a write outside the save root.
  for (let current = path.resolve(target); ; current = path.dirname(current)) {
    try { if ((await fs.lstat(current)).isSymbolicLink()) throw new Error("Symlink in save destination"); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
    if (path.dirname(current) === current) break;
  }
  await fs.mkdir(target, { recursive: true });
  const staging = await fs.mkdtemp(path.join(path.dirname(target), ".pb-filter-stage-"));
  const backup = await fs.mkdtemp(path.join(path.dirname(target), ".pb-filter-backup-"));
  const moved = [], installed = [];
  let rollbackFailed = false;
  try {
    const result = await copyFiltered(from, staging, filter);
    if (!result.files) throw new Error("Snapshot contains no matching save files");
    const incoming = await selectedFiles(staging, filter);
    // Validate every existing destination ancestor before moving any saves.
    for (const rel of incoming) {
      let current = target;
      for (const part of rel.split("/")) {
        current = path.join(current, part);
        try { if ((await fs.lstat(current)).isSymbolicLink()) throw new Error("Symlink in save destination"); }
        catch (error) { if (error.code !== "ENOENT") throw error; }
      }
    }
    for (const rel of await selectedFiles(target, filter)) {
      await fs.mkdir(path.dirname(path.join(backup, rel)), { recursive: true });
      await fs.rename(path.join(target, rel), path.join(backup, rel));
      moved.push(rel);
    }
    for (const rel of incoming) {
      await fs.mkdir(path.dirname(path.join(target, rel)), { recursive: true });
      await fs.rename(path.join(staging, rel), path.join(target, rel));
      installed.push(rel);
    }
    return result.files;
  } catch (error) {
    try {
      for (const rel of installed) await fs.rm(path.join(target, rel), { force: true });
      for (const rel of moved) await fs.rename(path.join(backup, rel), path.join(target, rel));
    } catch { rollbackFailed = true; throw new Error("Save rollback failed; recovery backup retained"); }
    throw error;
  } finally {
    await fs.rm(staging, { recursive: true, force: true }).catch(() => {});
    if (!rollbackFailed) await fs.rm(backup, { recursive: true, force: true }).catch(() => {});
  }
}

module.exports = { validateFilter, selectedFiles, sanitizeXml, measureFiltered, copyFiltered, restoreFiltered };
