"use strict";

/**
 * The config writers a catalog fix can name in `configs[].writer`.
 *
 * Each writer is generic: what it writes, and where, comes from the catalog
 * rule. A handful of named writers wrap logic that cannot be expressed as
 * data (reading a game's XML and picking a resolution from the screen, say);
 * the catalog still decides which game uses them.
 *
 * Every writer gets (rule, ctx):
 *   rule.path    a path or list of candidate paths (tokens as in catalogFixes.expandPath)
 *   rule.params  writer-specific settings
 *   ctx          { slug, editionSlug, info, platform, loadSettings, saveSettings,
 *                  resourceRoots, workArea }
 */

const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const { expandPath } = require("./catalogFixes");
const { isFirstRun, markFirstRunDone } = require("./firstRun");
const { applyHardwareDefaults } = require("../hardwareDefaults");

function pathCtx(ctx) {
  const exeDir = ctx.info?.exe ? path.dirname(ctx.info.exe) : null;
  return {
    platform: ctx.platform,
    exeDir,
    installDir: ctx.info?.dir || exeDir,
    roots: ctx.roots,
  };
}

/** First candidate that exists, or null. */
function existingTarget(rule, ctx) {
  const all = (Array.isArray(rule.path) ? rule.path : [rule.path]).flatMap((p) => expandPath(p, pathCtx(ctx)));
  return all.find((p) => fs.existsSync(p)) || null;
}

/** First candidate, existing or not. */
function firstTarget(rule, ctx) {
  const all = (Array.isArray(rule.path) ? rule.path : [rule.path]).flatMap((p) => expandPath(p, pathCtx(ctx)));
  return all.find((p) => fs.existsSync(p)) || all[0] || null;
}

/**
 * Copy a play-tested default file shipped in the launcher's resources when the
 * game has none yet. An existing file is never touched.
 * params: { resource: "game-defaults/<slug>/savegame.sor" }
 */
async function seedFile(rule, ctx) {
  const target = firstTarget(rule, ctx);
  const rel = String(rule.params?.resource || "");
  if (!target || !rel || fs.existsSync(target)) return;
  const template = (ctx.resourceRoots || []).map((root) => path.join(root, rel)).find((p) => fs.existsSync(p));
  if (!template) return;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(template, target);
  console.log(`[catalog-fix] ${ctx.slug}: seeded ${path.basename(target)}`);
}

/**
 * Keep a copy of one file inside the game's own folder.
 * params: { from: "{exeDir}/Stardew Valley.deps.json" }
 *
 * The copy is refreshed whenever the source differs in size or is newer, so a
 * game update that rewrites the source is carried over on the next launch.
 * Both ends must sit inside the install directory; a missing source is a no-op.
 */
async function copyFile(rule, ctx) {
  const target = firstTarget(rule, ctx);
  const sources = (Array.isArray(rule.params?.from) ? rule.params.from : [rule.params?.from])
    .filter((p) => typeof p === "string" && p)
    .flatMap((p) => expandPath(p, pathCtx(ctx)));
  const source = sources.find((p) => fs.existsSync(p));
  const root = pathCtx(ctx).installDir;
  if (!target || !source || !root) return;
  const inside = (p) => {
    const rel = path.relative(path.resolve(root), path.resolve(p));
    return rel && !rel.startsWith("..") && !path.isAbsolute(rel);
  };
  if (!inside(target) || !inside(source) || path.resolve(target) === path.resolve(source)) return;
  const from = fs.statSync(source);
  if (fs.existsSync(target)) {
    const to = fs.statSync(target);
    if (to.size === from.size && to.mtimeMs >= from.mtimeMs) return;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
  console.log(`[catalog-fix] ${ctx.slug}: copied ${path.basename(source)} to ${path.basename(target)}`);
}

/**
 * Merge keys into a JSON settings file, creating it when missing.
 * params: { set: {...}, setWhenCreating?: {...}, indent?: "\t" | number,
 *           onlyIfMissing?: boolean, trailingNewline?: boolean }
 * Keys already equal are left alone, so an unchanged file is not rewritten.
 */
async function jsonMerge(rule, ctx) {
  const file = firstTarget(rule, ctx);
  if (!file) return;
  const p = rule.params || {};
  let data = {};
  const existed = fs.existsSync(file);
  if (existed && p.onlyIfMissing) return;
  if (existed) {
    try {
      const parsed = JSON.parse(await fsp.readFile(file, "utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Existing settings are not a JSON object");
      }
      data = parsed;
    } catch (error) {
      // Never replace unreadable or malformed player settings with defaults.
      throw new Error(`Cannot merge existing settings: ${error.message}`);
    }
  }
  const next = { ...data, ...(p.set || {}) };
  if (!existed && p.setWhenCreating) {
    for (const [k, v] of Object.entries(p.setWhenCreating)) if (!(k in next)) next[k] = v;
  }
  if (existed && JSON.stringify(next) === JSON.stringify(data)) return;
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const indent = p.indent === "\t" ? "\t" : Number(p.indent) || undefined;
  const body = JSON.stringify(next, null, indent) + (p.trailingNewline ? "\n" : "");
  const tmp = `${file}.${process.pid}.tmp`;
  await fsp.writeFile(tmp, body, "utf8");
  await fsp.rename(tmp, file);
}

/**
 * Set keys in an INI file, keeping every other line as it is.
 * params: { section?: "Display", set: { ResX: 1920, Windowed: 0 },
 *           createIfMissing?: boolean }
 * Without a section the keys go before the first section header. Keys match
 * case-insensitively, as most games read them; a key not present is added at
 * the end of its section. An unchanged file is not rewritten.
 */
function setIniKeys(text, section, set) {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.length ? text.split(/\r?\n/) : [];
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  const wanted = section ? String(section).toLowerCase() : null;
  let start = wanted ? -1 : 0;
  let end = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const header = lines[i].match(/^\s*\[([^\]]*)\]\s*$/);
    if (!header) continue;
    if (start === -1 && header[1].trim().toLowerCase() === wanted) { start = i + 1; continue; }
    if (start !== -1 && i >= start) { end = i; break; }
  }
  if (start === -1) {
    if (lines.length) lines.push("");
    lines.push(`[${section}]`);
    start = lines.length;
    end = lines.length;
  }
  const pending = new Map(Object.entries(set || {}).map(([k, v]) => [k.toLowerCase(), [k, v]]));
  for (let i = start; i < end; i++) {
    const m = lines[i].match(/^(\s*)([^=;#\s][^=]*?)(\s*=\s*)(.*)$/);
    if (!m || !pending.has(m[2].trim().toLowerCase())) continue;
    const [, value] = pending.get(m[2].trim().toLowerCase());
    lines[i] = `${m[1]}${m[2]}${m[3]}${value}`;
    pending.delete(m[2].trim().toLowerCase());
  }
  const added = [...pending.values()].map(([k, v]) => `${k}=${v}`);
  lines.splice(end, 0, ...added);
  return lines.join(eol) + eol;
}

async function iniSet(rule, ctx) {
  const file = firstTarget(rule, ctx);
  const p = rule.params || {};
  if (!file || !p.set || typeof p.set !== "object") return;
  const existed = fs.existsSync(file);
  if (!existed && !p.createIfMissing) return;
  const before = existed ? await fsp.readFile(file, "utf8") : "";
  const after = setIniKeys(before, p.section || null, p.set);
  if (existed && after === before) return;
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fsp.writeFile(tmp, after, "utf8");
  await fsp.rename(tmp, file);
}

const UTF16_BOM = Buffer.from([0xff, 0xfe]);

/** Text and encoding of a script file. A file's own byte-order mark wins over the rule. */
function decodeText(buf, fallback) {
  if (buf.subarray(0, 2).equals(UTF16_BOM)) return { text: buf.toString("utf16le", 2), utf16: true };
  return { text: buf.toString("utf8"), utf16: !buf.length && fallback === "utf16le" };
}

/**
 * Make sure a plain text file has one line, or does not.
 * params: { line: "mod my_mod.pack;", encoding?: "utf8" | "utf16le",
 *           remove?: boolean, whilePlaying?: boolean }
 *
 * For games that load mods from a list in the player's profile, which every
 * copy of the game shares. `whilePlaying` takes the line out again when the
 * game closes, so the unmodded copy does not look for a mod it lacks. The line
 * goes first, all other lines stay as they are, `encoding` only applies to a
 * file created here, and a file left with nothing in it is deleted.
 */
async function textLine(rule, ctx) {
  const file = firstTarget(rule, ctx);
  const p = rule.params || {};
  const line = typeof p.line === "string" ? p.line.trim() : "";
  if (!file || !line || /[\r\n]/.test(line)) return;
  const existed = fs.existsSync(file);
  if (!existed && p.remove) return;
  const before = existed ? await fsp.readFile(file) : Buffer.alloc(0);
  const { text, utf16 } = decodeText(before, p.encoding);
  const lines = text.split(/\r?\n/);
  const has = lines.some((l) => l.trim() === line);
  if (has !== Boolean(p.remove)) return;
  if (p.remove) {
    const kept = lines.filter((l) => l.trim() !== line).join("\r\n");
    if (!kept.trim()) return void (await fsp.rm(file, { force: true }));
    await writeText(file, kept, utf16);
    return;
  }
  await fsp.mkdir(path.dirname(file), { recursive: true });
  await writeText(file, `${line}\r\n${text}`, utf16);
}

async function writeText(file, text, utf16) {
  const tmp = `${file}.${process.pid}.tmp`;
  await fsp.writeFile(tmp, utf16 ? Buffer.concat([UTF16_BOM, Buffer.from(text, "utf16le")]) : text);
  await fsp.rename(tmp, file);
}

/**
 * OpenBOR binary save config (Saves/*.cfg).
 * params: {
 *   bindUnboundP1?: number[12]   keys for P1 when the pack ships P1 fully unbound
 *   fullscreen?: boolean         first run turns fullscreen on; later runs only fix stretch
 *   firstRunInt32?: [[offset, value], …]  first run only, for a cfg of `requireLength` bytes
 *   requireLength?: number
 * }
 * First-run state is shared with the earlier per-game code, so a player who
 * already launched keeps their settings.
 */
async function openborCfg(rule, ctx) {
  const cfg = require("../openborCfg");
  const file = existingTarget(rule, ctx);
  if (!file) return;
  const p = rule.params || {};
  const firstRun = isFirstRun(ctx);
  const original = fs.readFileSync(file);
  let buf = original;
  if (Array.isArray(p.bindUnboundP1)) buf = cfg.bindUnboundP1(buf, p.bindUnboundP1) || buf;
  if (p.fullscreen) buf = cfg.applyOpenBorFullscreen(buf, { firstRun }) || buf;
  if (firstRun && Array.isArray(p.firstRunInt32) && (!p.requireLength || buf.length === p.requireLength)) {
    const next = Buffer.from(buf);
    for (const [offset, value] of p.firstRunInt32) {
      if (Number.isInteger(offset) && offset >= 0 && offset + 4 <= next.length) next.writeInt32LE(value | 0, offset);
    }
    buf = next;
  }
  if (!buf.equals(original)) fs.writeFileSync(file, buf);
  if (firstRun) markFirstRunDone(ctx);
}

/**
 * Replace one file inside an OpenBOR .pak, e.g. a boot scene that plays a
 * long ad reel. Idempotent.
 * params: { file: "data/scenes/logo.txt", content: "…" }
 */
async function openborPakReplace(rule, ctx) {
  const pak = require("../openborPak");
  const pakPath = existingTarget(rule, ctx);
  const p = rule.params || {};
  if (!pakPath || !p.file || typeof p.content !== "string") return;
  const buf = Buffer.from(await fsp.readFile(pakPath));
  const result = pak.replacePackFile(buf, p.file, Buffer.from(p.content, "latin1"));
  if (!result.changed) return;
  await fsp.writeFile(pakPath, buf);
  console.log(`[catalog-fix] ${ctx.slug}: replaced ${p.file} in ${path.basename(pakPath)}`);
}

/* Named writers: logic that reads the game's own state, chosen by the catalog. */

async function openciv3Display(_rule, ctx) {
  await require("../../openciv3Display").ensureDefaultDisplaySettings(ctx.info.exe || ctx.info.dir);
}

async function unknownHorizonsDisplay() {
  await require("../unknownHorizonsSettings").ensureUnknownHorizonsSafeDisplay();
}

async function outrunWindowSize(_rule, ctx) {
  const result = await require("../../outrunDisplay").ensureOutrunWindowSize({
    dirs: [ctx.info.dir, ctx.info.exe ? path.dirname(ctx.info.exe) : null],
    workArea: ctx.workArea,
  });
  if (result?.changed) console.log(`[catalog-fix] ${ctx.slug}: window size set to index ${result.index}`);
}

async function renegadeXPrepare(_rule, ctx) {
  // Loaded lazily: gameFixes needs Electron, the registry must not.
  await require("../main/gameFixes").maybePrepareRenegadeX(ctx.info);
}

const WRITERS = new Map([
  ["hardware-defaults", applyHardwareDefaults],
  ["seed-file", seedFile],
  ["copy-file", copyFile],
  ["json-merge", jsonMerge],
  ["ini-set", iniSet],
  ["text-line", textLine],
  ["openbor-cfg", openborCfg],
  ["openbor-pak-replace", openborPakReplace],
  ["openciv3-display", openciv3Display],
  ["unknown-horizons-display", unknownHorizonsDisplay],
  ["outrun-window-size", outrunWindowSize],
  ["renegade-x-prepare", renegadeXPrepare],
]);

module.exports = {
  setIniKeys,
  get: (name) => WRITERS.get(String(name || "")) || null,
  names: () => [...WRITERS.keys()],
};
