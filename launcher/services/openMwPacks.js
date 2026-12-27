"use strict";

// Manage only the exact block registered by PlayBound. Commenting the lines
// in place preserves load order, archives, and the user's own config bytes.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const config = require("./openMwConfig");
const OFF = "# PlayBound off: ";
const safeId = id => typeof id === "string" && /^[a-z0-9][a-z0-9-]*$/.test(id);
const same = (a, b) => !!a && !!b && !path.relative(a, b);

function engineFor(game, modDir, slug) {
  if (!safeId(slug) || !modDir) return null;
  const builds = Object.values(game?.editions || {});
  if (!builds.length) builds.push(game);
  return builds.find(ed => ed?.dir && !ed.pending &&
    same(path.join(ed.dir, "mods", slug), modDir) &&
    config.isOpenMwInstall(ed.dir, fs.existsSync)) || null;
}

function checkedFile(file) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 8 * 1024 * 1024)
    throw Error("Check the OpenMW configuration file before changing this mod.");
  const bytes = fs.readFileSync(file);
  const text = bytes.toString("utf8");
  if (!bytes.equals(Buffer.from(text))) throw Error("Unsupported OpenMW configuration encoding.");
  return {text, mode: stat.mode};
}

function block(text, slug, dir) {
  if (!safeId(slug)) return null;
  const marker = "# PlayBound mod: " + slug;
  const lines = text.split(/(?<=\n)/);
  const start = lines.findIndex(line => line.trimEnd() === marker + " (begin)");
  if (start < 0 || lines.filter(l => l.startsWith(marker + " (")).length !== 2) return null;
  const end = lines.findIndex(line => line.trimEnd() === marker + " (end)");
  if (end < start + 2) return null;
  const body = lines.slice(start + 1, end);
  const enabled = !body[0].startsWith(OFF);
  if (body.some(l => l.startsWith(OFF) === enabled)) return null;
  const raw = body.map(l => enabled ? l : l.slice(OFF.length));
  const data = /^data="([^"\r\n]+)"$/.exec(raw[0].trimEnd())?.[1];
  if (!data || !path.isAbsolute(data)) return null;
  const relative = path.relative(dir, data);
  if (path.isAbsolute(relative) || relative.split(path.sep).includes("..")) return null;
  if (raw.slice(1).some(l => !/^(?:content|fallback-archive)=[^\\/\r\n]+$/.test(l.trimEnd()))) return null;
  // A duplicate user entry elsewhere would make the switch misleading.
  const outside = new Set([...lines.slice(0,start), ...lines.slice(end+1)].map(s=>s.trim().toLowerCase()));
  if (raw.some(l => outside.has(l.trim().toLowerCase()))) return null;
  return { enabled, data, raw, replace(next) {
    return lines.slice(0,start).join("") + next + lines.slice(end+1).join("");
  }, rewrite(on) {
    return lines.slice(0,start+1).join("") + raw.map(l => on ? l : OFF + l).join("") + lines.slice(end).join("");
  } };
}

function inspect(game, info, slug) {
  if (!info?.openmw?.cfg || info.rollback?.interrupted) return null;
  const ed = engineFor(game, info.openmw.dir, slug);
  if (!ed || !same(info.openmw.cfg, path.join(ed.dir, "openmw.cfg"))) return null;
  const file = info.openmw.cfg;
  const {text,mode} = checkedFile(file);
  const part = block(text,slug,info.openmw.dir);
  if (!part) return null;
  // Refuse third-party edits, missing files and replacement plugins.
  const found = config.modContentFor(info.openmw.dir, d => fs.readdirSync(d,{withFileTypes:true}));
  const expected = [ ...found.archives.map(a=>"fallback-archive="+a), ...found.plugins.map(p=>"content="+p) ];
  if (!same(found.dataDir,part.data) || expected.length !== part.raw.length-1 ||
      expected.some((l,i)=>l !== part.raw[i+1].trimEnd())) return null;
  return { file, mode, text, part, edition:ed.editionSlug || "official" };
}

function describe(game, info, slug) {
  try {
    const entry = inspect(game, info, slug);
    if (entry) return { managedEdition:entry.edition, packEnabled:entry.part.enabled, loadsWithBaseGame:true };
  } catch { /* User has moved or locked the installation. */ }
  return {};
}

function write(file, before, next, mode) {
  const temp = file + "." + crypto.randomUUID() + ".tmp";
  try {
    fs.writeFileSync(temp,next,{flag:"wx",mode});
    if (checkedFile(file).text !== before) throw Error("OpenMW settings changed. Refresh before trying again.");
    fs.renameSync(temp,file);
  } finally {
    try { fs.unlinkSync(temp); } catch { /* renamed or never created */ }
  }
}

function toggle(game, info, slug, edition, on) {
  const entry = inspect(game,info,slug);
  if (typeof on !== "boolean" || !entry || entry.edition !== edition)
    throw Error("Check the mod files and selected edition. No changes made.");
  if (entry.part.enabled !== on)
    write(entry.file,entry.text,entry.part.rewrite(on),entry.mode);
  return {packEnabled:on};
}

function register(game, slug, dir) {
  const ed = engineFor(game,dir,slug);
  if (!ed) return null;
  const found = config.modContentFor(dir,d=>fs.readdirSync(d,{withFileTypes:true}));
  if (!found.dataDir || [found.dataDir,...found.plugins,...found.archives].some(s=>/["\r\n]/.test(s))) return null;
  const cfgPath = path.join(ed.dir,"openmw.cfg");
  const {text,mode} = checkedFile(cfgPath);
  const previous = block(text,slug,dir);
  if (!previous && text.includes("# PlayBound mod: "+slug+" (")) throw Error("OpenMW mod settings were edited outside PlayBound.");
  const fresh = config.withModContent("",slug,found.dataDir,found.plugins,found.archives).trimStart();
  const next = previous
    ? previous.replace(block(fresh,slug,dir).rewrite(previous.enabled))
    : text + (text.endsWith("\n") ? "\n" : "\n\n") + fresh;
  if (!block(next,slug,dir)) throw Error("OpenMW already has conflicting content entries.");
  if (text !== next) write(cfgPath,text,next,mode);
  return {cfgPath, dataDir:found.dataDir, plugins:found.plugins};
}
module.exports = { engineFor, describe, toggle, register, block };
