"use strict";

// Opt-in located CLI runtime binding. No launcher state, game execution, XML/Lua
// evaluation or directory creation. The caller supplies FINAL launch inputs.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const MAX_FILE = 128 * 1024 * 1024;
const MAX_TREE = 256 * 1024 * 1024;
const MAX_FILES = 5000;
const HASH = /^[a-f0-9]{64}$/;
const KEYS = ["version", "platform", "executableSha256", "runtimeTreeSha256", "questTreeSha256", "questDatSha256", "writeDir"].sort();
function validDescriptor(value) {
  return value && Object.keys(value).sort().join() === KEYS.join() && value.version === 1 && value.platform === "win32"
    && [value.executableSha256, value.runtimeTreeSha256, value.questTreeSha256, value.questDatSha256].every(v => typeof v === "string" && HASH.test(v))
    && typeof value.writeDir === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(value.writeDir);
}
function absolute(value) {
  if (typeof value !== "string" || !path.isAbsolute(value) || /^[\\/]{2}/.test(value)) throw new Error("Non-local Solarus path");
  const parts = value.slice(path.parse(value).root.length).split(/[\\/]/);
  if (parts.some(p => !p || p === "." || p === ".." || /[:*?\[\]{}\0]/.test(p) || /[. ]$/.test(p))) throw new Error("Ambiguous Solarus path");
  return path.resolve(value);
}
function same(a, b) { return a.toLowerCase() === b.toLowerCase(); }
function chain(value, missing = false) {
  const full = absolute(value);
  let cursor = path.parse(full).root;
  const parts = full.slice(cursor.length).split(path.sep);
  for (let i = 0; i < parts.length; i++) {
    cursor = path.join(cursor, parts[i]);
    let st;
    try { st = fs.lstatSync(cursor); } catch (e) { if (missing && e.code === "ENOENT") return; throw e; }
    if (st.isSymbolicLink() || (i < parts.length - 1 && !st.isDirectory())) throw new Error("Linked Solarus path");
  }
}
function stamp(s) { return [s.dev, s.ino, s.size, s.mtimeMs, s.ctimeMs].join(":"); }
function hashFile(filename, limit = MAX_FILE, capture = false) {
  if (capture && limit > 64 * 1024) throw new Error("Capture limit exceeded");
  chain(filename);
  const before = fs.lstatSync(filename);
  if (!before.isFile() || before.size > limit) throw new Error("Solarus file size/type mismatch");
  const fd = fs.openSync(filename, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || stamp(opened) !== stamp(before)) throw new Error("Solarus file replaced");
    const hash = crypto.createHash("sha256");
    const buffer = Buffer.alloc(64 * 1024);
    const chunks = [];
    let size = 0;
    for (;;) {
      const count = fs.readSync(fd, buffer, 0, Math.min(buffer.length, limit + 1 - size), null);
      if (!count) break;
      size += count;
      if (size > limit) throw new Error("Solarus file grew beyond limit");
      hash.update(buffer.subarray(0, count));
      if (capture) chunks.push(Buffer.from(buffer.subarray(0, count)));
    }
    chain(filename);
    if (size !== opened.size || stamp(fs.fstatSync(fd)) !== stamp(opened) || stamp(fs.lstatSync(filename)) !== stamp(opened)) throw new Error("Solarus file changed");
    return { hash: hash.digest("hex"), size, ...(capture ? { bytes: Buffer.concat(chunks) } : {}) };
  } finally { fs.closeSync(fd); }
}
// Canonical digest: sorted UTF-8 relative-name + NUL + file SHA256 + LF.
// Runtime data/ is separately hashed as the quest. Engine-generated error.txt
// is excluded only at runtime root, and must still be a regular nonlinked file.
function strongIdentity(filename, directory = false) {
  const s = fs.lstatSync(filename, { bigint: true });
  if (s.ino === 0n || s.isSymbolicLink() || (directory ? !s.isDirectory() : !s.isFile())) throw new Error("Solarus strong identity unavailable");
  return (directory ? [s.dev, s.ino, s.mode, s.birthtimeNs] : [s.dev, s.ino, s.mode, s.nlink, s.size, s.mtimeNs, s.ctimeNs, s.birthtimeNs]).join(":");
}
function directoryNames(dir) {
  const handle = fs.opendirSync(dir), names = [];
  try {
    let entry;
    while ((entry = handle.readSync())) {
      if (names.length >= MAX_FILES) throw new Error("Solarus directory exceeds entry limit");
      names.push(entry.name);
    }
  } finally { handle.closeSync(); }
  return names.sort();
}
function verifyObserved(observed) {
  for (const item of observed) {
    chain(item.file);
    if (strongIdentity(item.file, item.directory) !== item.identity) throw new Error("Solarus file identity changed");
    if (item.directory) {
      let names = directoryNames(item.file);
      if (item.runtimeRoot) {
        const log = path.join(item.file, "error.txt");
        if (names.includes("error.txt")) strongIdentity(log);
        names = names.filter(n => n !== "error.txt");
      }
      if (names.join("\0") !== item.names) throw new Error("Solarus tree names changed");
    }
  }
}
function treeHash(root, runtime = false, observed = []) {
  chain(root);
  const rows = [];
  let bytes = 0, entries = 0;
  function walk(dir, prefix, depth) {
    if (depth > 32) throw new Error("Solarus tree too deep");
    const before = fs.lstatSync(dir);
    if (!before.isDirectory() || before.isSymbolicLink()) throw new Error("Invalid Solarus directory");
    const names = directoryNames(dir);
    observed.push({ file: dir, directory: true, identity: strongIdentity(dir, true), runtimeRoot: runtime && !prefix,
      names: names.filter(n => !(runtime && !prefix && n === "error.txt")).join("\0") });
    const folded = new Set();
    for (const name of names) {
      if (++entries > MAX_FILES || folded.has(name.toLowerCase()) || /[:*?\[\]{}\0\\]/.test(name) || /[. ]$/.test(name)) throw new Error("Ambiguous Solarus tree");
      folded.add(name.toLowerCase());
      const file = path.join(dir, name), rel = prefix + name;
      const st = fs.lstatSync(file);
      if (st.isSymbolicLink()) throw new Error("Linked Solarus content");
      if (runtime && !prefix && name === "data") {
        if (!st.isDirectory()) throw new Error("Quest is not a directory");
        continue;
      }
      if (runtime && !prefix && name === "error.txt") {
        if (!st.isFile()) throw new Error("Invalid runtime log");
        continue;
      }
      if (st.isDirectory()) walk(file, rel + "/", depth + 1);
      else {
        const identity = strongIdentity(file);
        const result = hashFile(file, Math.min(MAX_FILE, MAX_TREE - bytes));
        if (strongIdentity(file) !== identity) throw new Error("Solarus file changed while hashing");
        observed.push({ file, identity });
        bytes += result.size;
        rows.push(rel + "\0" + result.hash + "\n");
      }
    }
    if (directoryNames(dir).join("\0") !== names.join("\0")) throw new Error("Solarus tree changed");
    chain(dir);
  }
  walk(root, "", 0);
  verifyObserved(observed);
  return crypto.createHash("sha256").update(rows.sort().join("")).digest("hex");
}
function inspect(descriptor, context, cached = null) {
  // Reviewed Win32 PhysFS queries the process token's profile, not environment
  // HOME/USERPROFILE/XDG variables. No invented empty env override is required.
  if (process.platform !== "win32" || context?.platform !== "win32" || context.gameClosed !== true) throw new Error("Solarus must be positively closed on Windows");
  const executable = absolute(context.executable), root = absolute(context.installDir), cwd = absolute(context.cwd);
  const quest = path.join(root, "data");
  if (path.basename(executable) !== "solarus-run.exe" || !same(path.dirname(executable), root) || !same(cwd, root)
    || !Array.isArray(context.args) || context.args.length !== 2 || context.args[0] !== "-suspend-unfocused=no" || context.args[1] !== quest) throw new Error("Unsupported Solarus launch");
  // os.userInfo uses the process account, not caller/environment HOME guesses.
  const profile = absolute(os.userInfo().homedir);
  const directory = path.join(profile, ".solarus", descriptor.writeDir);
  chain(directory, true);
  try { if (!fs.lstatSync(directory).isDirectory()) throw new Error("Solarus save root is not a directory"); }
  catch (e) { if (e.code !== "ENOENT") throw e; }
  const signature = JSON.stringify({ executable, root, cwd, args: context.args, profile });
  if (cached) {
    if (cached.signature !== signature || cached.directory !== directory) throw new Error("Solarus context changed");
    verifyObserved(cached.observed);
    return cached;
  }
  const metadata = hashFile(path.join(quest, "quest.dat"), 64 * 1024, true);
  const declarations = [...metadata.bytes.toString("utf8").matchAll(/^\s*write_dir\s*=\s*"([a-zA-Z0-9_-]+)"\s*,?\s*$/gm)];
  if (declarations.length !== 1 || declarations[0][1] !== descriptor.writeDir) throw new Error("Quest write_dir mismatch");
  const observed = [];
  if (hashFile(executable).hash !== descriptor.executableSha256 || treeHash(root, true, observed) !== descriptor.runtimeTreeSha256
    || treeHash(quest, false, observed) !== descriptor.questTreeSha256 || metadata.hash !== descriptor.questDatSha256) throw new Error("Unreviewed Solarus package");
  verifyObserved(observed);
  // Full tree + metadata hash bind the reviewed write_dir declaration AND Lua
  // scripts which can call sol.main.set_quest_write_dir. Never execute quest.dat.
  return { directory, signature, observed };
}
function bindSolarusSaveRoot(descriptor, contextFor) {
  if (!validDescriptor(descriptor) || typeof contextFor !== "function") return null;
  const rule = Object.freeze({ ...descriptor });
  let initial;
  try {
    initial = inspect(rule, contextFor());
    if (contextFor()?.gameClosed !== true) return null;
  } catch { return null; }
  const filter = Object.freeze({ files: Object.freeze(["save1.dat", "save2.dat", "save3.dat"]) });
  return Object.freeze({ directory: initial.directory, filter, assertCurrent() {
    try {
      const now = inspect(rule, contextFor(), initial);
      if (now.signature !== initial.signature || now.directory !== initial.directory) throw new Error("Solarus context changed");
      if (contextFor()?.gameClosed !== true) throw new Error("Solarus process started during verification");
    } catch {
      throw Object.assign(new Error("Solarus runtime, quest or save root changed"), { code: "SAVE_ROOT_CHANGED" });
    }
  } });
}
module.exports = { bindSolarusSaveRoot, validDescriptor, treeHash, hashFile };
