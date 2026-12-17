const fs = require("fs/promises");
const { constants } = require("fs");
const path = require("path");
const { MAX_UT99_BYTES, validateUt99Filter, verifiedUt99System, projectUt99Ladder, mergeUt99Ladder } = require("./ut99Ladder");
const { MAX_JSON_BYTES, validateJsonFieldRule, projectJsonFields, mergeJsonFields } = require("./saveJsonFields");
const { projectSauerbratenScores, mergeSauerbratenScores } = require("./sauerbratenScores");
const MAX_QUAKE_BYTES = 1024 * 1024;

function validRelative(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 250 &&
    !/[\\:\0]/.test(value) && value.split("/").every(p => p && p !== "." && p !== "..");
}
// CampaignSaveCvar emits one set statement per milestone. Reject scripts,
// duplicate keys and local customizations before replacing anything.
function campaignProgress(text) {
  const seen = new Set(), lines = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const match = /^set (g_campaign[A-Za-z0-9_-]{0,64}_(index|won)) (0|[1-9][0-9]{0,4})$/.exec(line);
    if (!match || (match[2] === "won" && match[3] !== "1") || seen.has(match[1].toLowerCase())) {
      throw new Error("Unexpected Xonotic campaign data");
    }
    seen.add(match[1].toLowerCase());
    lines.push("set " + match[1] + " " + match[3] + "\n");
  }
  return lines.join("");
}

function validateFilter(filter) {
  if (filter?.directory?.requires === "spring-pairs" &&
      (Object.keys(filter.directory).length !== 2 || !["Zero-K", "Beyond All Reason"].includes(filter.directory.game) ||
       Object.keys(filter).some(k => !["directory", "files", "notice"].includes(k)) ||
       JSON.stringify(filter.files) !== '["*.lua","*.ssf","*.slsf"]')) {
    throw new Error("Invalid Spring save filter");
  }
  if (filter?.directory?.requires === "ut99-ladder") validateUt99Filter(filter);
  if (filter?.directory?.requires === "sauerbraten-scores" &&
      (filter.files?.length !== 1 || filter.files[0] !== "config.cfg" || filter.xml || filter.quakeCvars || filter.jsonFields)) {
    throw new Error("Invalid Sauerbraten score filter");
  }
  if (filter?.directory?.requires === "xonotic-campaign" &&
      (filter.files?.length !== 1 || filter.files[0] !== "campaign.cfg" || filter.xml || filter.quakeCvars || filter.jsonFields)) {
    throw new Error("Invalid Xonotic campaign filter");
  }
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
  if (filter.quakeCvars !== undefined && (!Array.isArray(filter.quakeCvars) || !filter.quakeCvars.length || filter.quakeCvars.length > 10)) throw new Error("Invalid Quake save rules");
  if (filter.quakeCvars?.length && filter.directory?.requires !== "quake-cvars") throw new Error("Quake saves require a capability selector");
  const transformed = new Set((filter.xml || []).map(r => r.file.toLowerCase()));
  for (const rule of filter.quakeCvars || []) {
    if (!rule || !validRelative(rule.file) || /[*?]/.test(rule.file) ||
        !filter.files.some(f => f.toLowerCase() === rule.file.toLowerCase()) ||
        !Array.isArray(rule.names) || !rule.names.length || rule.names.length > 50 ||
        rule.names.some(n => typeof n !== "string" || !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(n)) ||
        new Set(rule.names.map(n => n.toLowerCase())).size !== rule.names.length ||
        transformed.has(rule.file.toLowerCase())) throw new Error("Invalid Quake save allowlist");
    transformed.add(rule.file.toLowerCase());
  }
  if (filter.jsonFields !== undefined && (!Array.isArray(filter.jsonFields) || !filter.jsonFields.length || filter.jsonFields.length > 10)) throw new Error("Invalid save JSON rules");
  if (filter.jsonFields?.length && filter.directory?.requires !== "json-fields") throw new Error("Save JSON fields require a capability selector");
  for (const rule of filter.jsonFields || []) {
    validateJsonFieldRule(rule);
    if (!filter.files.some(f => f.toLowerCase() === rule.file.toLowerCase()) || transformed.has(rule.file.toLowerCase())) throw new Error("Ambiguous save JSON rule");
    transformed.add(rule.file.toLowerCase());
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
  const { DOMParser, XMLSerializer } = require("@xmldom/xmldom");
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

// Parse generated id Tech 3 configs, never execute them. Quotes do not have
// C/JSON escape semantics: backslashes in progress info strings are literal.
// Reject command chains, multiline strings, block comments and custom scripts
// rather than guessing what the engine would execute. Errors never echo data.
function quakeTokens(line) {
  if (/[\x00-\x08\x0b-\x1f\x7f]/.test(line)) throw new Error("Malformed Quake save config");
  const tokens = [];
  let i = 0;
  while (i < line.length) {
    while (/[ \t]/.test(line[i] || "\n")) i++;
    if (i === line.length || line.startsWith("//", i)) break;
    if (line[i] === ";" || line.startsWith("/*", i)) throw new Error("Ambiguous Quake save command");
    let value;
    const quoted = line[i] === '"';
    if (line[i] === '"') {
      const end = line.indexOf('"', ++i);
      if (end < 0) throw new Error("Unterminated Quake save string");
      value = line.slice(i, end);
      i = end + 1;
      if (i < line.length && !/[ \t]/.test(line[i]) && !line.startsWith("//", i)) throw new Error("Ambiguous Quake save token");
    } else {
      const start = i;
      while (i < line.length && !/[ \t]/.test(line[i])) {
        if (/[";]/.test(line[i]) || line.startsWith("/*", i) || line.startsWith("//", i)) throw new Error("Ambiguous Quake save token");
        i++;
      }
      value = line.slice(start, i);
    }
    tokens.push({ value, quoted });
  }
  return tokens;
}

function parseQuakeConfig(text, rule) {
  if (text.length > MAX_QUAKE_BYTES) throw new Error("Quake save config exceeds size limit");
  const allowed = new Set(rule.names.map(n => n.toLowerCase()));
  const values = new Map(), lines = [];
  // Latin-1 preserves arbitrary legacy name/bind bytes in the destination.
  const bom = text.startsWith("\xef\xbb\xbf") ? "\xef\xbb\xbf" : "";
  text = text.slice(bom.length);
  for (const match of text.matchAll(/([^\r\n]*)(\r\n|\n|\r|$)/g)) {
    if (!match[0]) continue;
    const [raw, body, eol] = match;
    const parsed = quakeTokens(body);
    const tokens = parsed.map(t => t.value);
    const command = tokens[0]?.toLowerCase();
    let key = null;
    if (tokens.length) {
      if (command === "unbindall" && tokens.length === 1) { /* generated config */ }
      else if (command === "bind" && tokens.length === 3) { /* preserve locally */ }
      else if (["seta", "set", "sets", "setu"].includes(command) && tokens.length === 3 && /^[A-Za-z_][A-Za-z0-9_]*$/.test(tokens[1])) {
        const name = tokens[1].toLowerCase();
        if (allowed.has(name)) {
          if (command !== "seta" || !parsed[2].quoted || values.has(name) || /[^\x20-\x7e]/.test(tokens[2])) throw new Error("Ambiguous Quake progression assignment");
          key = name;
          values.set(key, tokens[2]);
        }
      } else throw new Error("Unsupported Quake save command");
    }
    lines.push({ raw, eol, key });
  }
  return { bom, lines, values };
}

function projectQuakeCvars(text, rule) {
  const { values } = parseQuakeConfig(text, rule);
  return rule.names.filter(n => values.has(n.toLowerCase()))
    .map(n => `seta ${n} "${values.get(n.toLowerCase())}"\n`).join("");
}

function mergeQuakeCvars(destination, incoming, rule) {
  const source = parseQuakeConfig(incoming, rule);
  if (!source.values.size) throw new Error("Quake config contains no allowlisted progress");
  const target = parseQuakeConfig(destination, rule);
  const names = new Map(rule.names.map(n => [n.toLowerCase(), n]));
  const remaining = new Map(source.values);
  const newline = target.lines.find(l => l.eol)?.eol || "\n";
  let result = target.bom + target.lines.map(line => {
    if (!line.key || !remaining.has(line.key)) return line.raw;
    const value = remaining.get(line.key);
    remaining.delete(line.key);
    return `seta ${names.get(line.key)} "${value}"${line.eol}`;
  }).join("");
  for (const [key, value] of remaining) {
    if (result && !/[\r\n]$/.test(result)) result += newline;
    result += `seta ${names.get(key)} "${value}"${newline}`;
  }
  if (result.length > MAX_QUAKE_BYTES) throw new Error("Merged Quake save config exceeds size limit");
  return result;
}

async function readBoundedSave(file, limit) {
  const entry = await fs.lstat(file);
  if (!entry.isFile() || entry.isSymbolicLink()) throw new Error("Invalid projected save file");
  const handle = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.dev !== entry.dev || before.ino !== entry.ino) throw new Error("Projected save file changed during open");
    if (before.size > limit) throw new Error("Projected save exceeds size limit");
    // Never use readFile after a size probe: a growing file could allocate an
    // unbounded buffer. The extra byte distinguishes exact-limit data from EOF.
    const buffer = Buffer.allocUnsafe(limit + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(buffer, length, buffer.length - length, length);
      if (!bytesRead) break;
      length += bytesRead;
    }
    const after = await handle.stat();
    if (length > limit || after.size > limit) throw new Error("Projected save exceeds size limit");
    if (!after.isFile() || length !== after.size || before.size !== after.size || before.mtimeMs !== after.mtimeMs) throw new Error("Projected save changed during read");
    const current = await fs.lstat(file);
    if (!current.isFile() || current.isSymbolicLink() || current.dev !== after.dev || current.ino !== after.ino) throw new Error("Projected save file changed during read");
    return buffer.subarray(0, length);
  } finally {
    await handle.close();
  }
}

async function readQuakeConfig(file) {
  return (await readBoundedSave(file, MAX_QUAKE_BYTES)).toString("latin1");
}

async function readSaveJson(file) {
  return readBoundedSave(file, MAX_JSON_BYTES);
}

async function measureFiltered(root, filter, limit = Infinity) {
  let bytes = 0;
  for (const rel of await selectedFiles(root, filter)) {
    bytes += (await fs.stat(path.join(root, rel))).size;
    if (bytes > limit) break;
  }
  return bytes;
}

async function readUt99(file) {
  return (await readBoundedSave(file, MAX_UT99_BYTES)).toString("latin1");
}

async function copyFiltered(from, to, filter, restoring = false) {
  const ut99 = filter.directory?.requires === "ut99-ladder";
  if (ut99 && !restoring && !verifiedUt99System(from)) throw new Error("Unverified UT99 save source");
  let bytes = 0, copied = 0;
  const files = await selectedFiles(from, filter);
  const spring = filter.directory?.requires === "spring-pairs" ? require("./springSavePairs") : null;
  if (spring) spring.validatePairs(files);
  const transformedFiles = new Set();
  for (const rel of files) {
    const source = path.join(from, rel), dest = path.join(to, rel);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    const rule = filter.xml?.find(r => r.file.toLowerCase() === rel.toLowerCase());
    const quake = filter.quakeCvars?.find(r => r.file.toLowerCase() === rel.toLowerCase());
    const json = filter.jsonFields?.find(r => r.file.toLowerCase() === rel.toLowerCase());
    if (quake || json) {
      if (transformedFiles.has(rel.toLowerCase())) throw new Error("Ambiguous projected save filenames");
      transformedFiles.add(rel.toLowerCase());
    }
    if (spring && /\.lua$/i.test(rel)) {
      // Engines include this file as code. Copy only the bytes we validated.
      const data = await readBoundedSave(source, 1024 * 1024);
      spring.validateMetadata(data.toString("latin1"), filter.directory.game);
      await fs.writeFile(dest, data, { flag: "wx" });
    } else if (ut99) {
      if (rel !== "User.ini" || files.length !== 1) throw new Error("Ambiguous UT99 config filename");
      const text = await readUt99(source);
      const projected = projectUt99Ladder(text);
      if (restoring && text !== projected) throw new Error("Invalid UT99 snapshot");
      if (!projected) continue;
      await fs.writeFile(dest, projected, { encoding: "latin1", flag: "wx" });
    } else if (filter.directory?.requires === "sauerbraten-scores") {
      if (rel !== "config.cfg") throw new Error("Unexpected Sauerbraten config filename");
      const projected = projectSauerbratenScores(await readQuakeConfig(source));
      if (!projected) continue;
      await fs.writeFile(dest, projected, "latin1");
    } else if (filter.directory?.requires === "xonotic-campaign") {
      if (rel !== "campaign.cfg") throw new Error("Unexpected Xonotic campaign filename");
      const projected = campaignProgress(await readQuakeConfig(source));
      if (!projected) continue;
      await fs.writeFile(dest, projected, "ascii");
    } else if (quake) {
      const projected = projectQuakeCvars(await readQuakeConfig(source), quake);
      if (!projected) continue; // Fresh configs contain only preferences, not a save.
      await fs.writeFile(dest, projected, "latin1");
    } else if (json) {
      const projected = projectJsonFields(await readSaveJson(source), json, { allowEmpty: true });
      if (projected === null) continue; // Explicit no-progress result only.
      await fs.writeFile(dest, projected, "utf8");
    } else if (rule) {
      if ((await fs.stat(source)).size > 16 * 1024 * 1024) throw new Error("Save XML exceeds size limit");
      await fs.writeFile(dest, sanitizeXml(await fs.readFile(source, "utf8"), rule), "utf8");
    } else await fs.copyFile(source, dest);
    bytes += (await fs.stat(dest)).size;
    copied++;
  }
  return { files: copied, bytes };
}

async function restoreFiltered(from, target, filter, assertCurrent = () => {}) {
  const ut99 = filter.directory?.requires === "ut99-ladder";
  if (ut99 && !verifiedUt99System(target)) throw new Error("Unverified UT99 restore destination");
  // A symlink ancestor could otherwise redirect a write outside the save root.
  for (let current = path.resolve(target); ; current = path.dirname(current)) {
    try { if ((await fs.lstat(current)).isSymbolicLink()) throw new Error("Symlink in save destination"); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
    if (path.dirname(current) === current) break;
  }
  await assertCurrent();
  await fs.mkdir(target, { recursive: true });
  const staging = await fs.mkdtemp(path.join(path.dirname(target), ".pb-filter-stage-"));
  const backup = await fs.mkdtemp(path.join(path.dirname(target), ".pb-filter-backup-"));
  const moved = [], installed = [];
  let rollbackFailed = false;
  try {
    const result = await copyFiltered(from, staging, filter, true);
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
    const existing = await selectedFiles(target, filter);
    if (filter.directory?.requires === "spring-pairs") {
      const spring = require("./springSavePairs");
      spring.validatePairs(existing);
      for (const rel of existing) {
        if (/\.lua$/i.test(rel)) spring.validateMetadata(await readQuakeConfig(path.join(target, rel)), filter.directory.game);
      }
    }
    let localUt99;
    if (ut99) {
      if (existing.length !== 1 || existing[0] !== "User.ini") throw new Error("Missing UT99 config");
      localUt99 = await readUt99(path.join(target, "User.ini"));
      const staged = path.join(staging, "User.ini");
      await fs.writeFile(staged, mergeUt99Ladder(localUt99, await readUt99(staged)), "latin1");
    }
    if (filter.directory?.requires === "sauerbraten-scores") {
      if (existing.some(f => f !== "config.cfg")) throw new Error("Ambiguous Sauerbraten config");
      const local = existing.length ? await readQuakeConfig(path.join(target, "config.cfg")) : "";
      const staged = path.join(staging, "config.cfg");
      await fs.writeFile(staged, mergeSauerbratenScores(local, await readQuakeConfig(staged)), "latin1");
    }
    if (filter.directory?.requires === "xonotic-campaign") {
      for (const file of existing) {
        if (file !== "campaign.cfg") throw new Error("Unexpected Xonotic campaign filename");
        campaignProgress(await readQuakeConfig(path.join(target, file)));
      }
    }
    // Merge all projected configs before mutating any destination. An absent
    // incoming config must not delete a settings/credential-bearing local file.
    for (const rel of incoming) {
      const quake = filter.quakeCvars?.find(r => r.file.toLowerCase() === rel.toLowerCase());
      const json = filter.jsonFields?.find(r => r.file.toLowerCase() === rel.toLowerCase());
      if (!quake && !json) continue;
      const matches = existing.filter(f => f.toLowerCase() === rel.toLowerCase());
      if (matches.length > 1 || (matches.length === 1 && matches[0] !== rel)) throw new Error("Ambiguous projected save filenames");
      const staged = path.join(staging, rel);
      if (quake) {
        const destination = matches.length ? await readQuakeConfig(path.join(target, rel)) : "";
        await fs.writeFile(staged, mergeQuakeCvars(destination, await readQuakeConfig(staged), quake), "latin1");
      } else {
        const destination = matches.length ? await readSaveJson(path.join(target, rel)) : null;
        await fs.writeFile(staged, mergeJsonFields(destination, await readSaveJson(staged), json), "utf8");
      }
    }
    for (const rel of existing) {
      if ([...(filter.quakeCvars || []), ...(filter.jsonFields || [])].some(r => r.file.toLowerCase() === rel.toLowerCase()) && !incoming.includes(rel)) continue;
      await fs.mkdir(path.dirname(path.join(backup, rel)), { recursive: true });
      await assertCurrent();
      if (ut99 && (!verifiedUt99System(target) || await readUt99(path.join(target, rel)) !== localUt99)) {
        throw new Error("UT99 config changed during restore");
      }
      await fs.rename(path.join(target, rel), path.join(backup, rel));
      moved.push(rel);
    }
    for (const rel of incoming) {
      await assertCurrent();
      await fs.mkdir(path.dirname(path.join(target, rel)), { recursive: true });
      await assertCurrent();
      await fs.rename(path.join(staging, rel), path.join(target, rel));
      installed.push(rel);
    }
    await assertCurrent();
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

module.exports = { validateFilter, selectedFiles, sanitizeXml, projectQuakeCvars, mergeQuakeCvars, measureFiltered, copyFiltered, restoreFiltered };
