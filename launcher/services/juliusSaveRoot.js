"use strict";

// Julius 1.8.0 root contract. Pure read-only binding; no environment, registry,
// process launch or catalog access. The caller owns the game-closed operation lock.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { TextDecoder } = require("node:util");
const CAPABILITY = "julius-root";
const fail = () => { throw Object.assign(new Error("Julius save root is unverified or changed"), { code: "SAVE_ROOT_CHANGED" }); };
const identity = s => [s.dev, s.ino, s.size, s.mtimeMs, s.ctimeMs].join(":");
function strongIdentity(s) {
  if (s.ino <= 0n || s.mtimeNs === undefined || s.ctimeNs === undefined || !s.isFile()) fail();
  return [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs, s.birthtimeNs].join(":");
}
function local(value) {
  if (typeof value !== "string" || !path.isAbsolute(value) || /^[\\/]{2}/.test(value) || /[\0\r\n]/.test(value)) fail();
  const result = path.resolve(value);
  if (result === path.parse(result).root) fail();
  return result;
}
function chain(filename, kind) {
  const full = local(filename), parts = full.slice(path.parse(full).root.length).split(path.sep);
  let current = path.parse(full).root; const stamps = [];
  for (let i = 0; i < parts.length; i++) {
    current = path.join(current, parts[i]); const s = fs.lstatSync(current, { bigint: true });
    if (s.ino <= 0n || s.birthtimeNs === undefined || s.isSymbolicLink() || (i < parts.length - 1 || kind === "directory" ? !s.isDirectory() : !s.isFile())) fail();
    // Directory timestamps change during a valid restore; identity must not.
    stamps.push([current, String(s.dev), String(s.ino), String(s.birthtimeNs), s.isDirectory()]);
  }
  return stamps;
}
function checkChain(stamps) {
  for (const [file, dev, ino, birth, directory] of stamps) {
    const s = fs.lstatSync(file, { bigint: true });
    if (s.isSymbolicLink() || String(s.dev) !== dev || String(s.ino) !== ino || String(s.birthtimeNs) !== birth || s.isDirectory() !== directory) fail();
  }
}
function readBounded(filename, maximum, keep = true) {
  const stamps = chain(filename, "file"), before = fs.lstatSync(filename); let fd;
  if (before.size > maximum) fail();
  try {
    fd = fs.openSync(filename, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    const opened = fs.fstatSync(fd);
    const strong = strongIdentity(fs.fstatSync(fd, { bigint: true }));
    if (!opened.isFile() || identity(opened) !== identity(before)) fail();
    const hash = crypto.createHash("sha256"), chunks = [], buffer = Buffer.alloc(65536); let total = 0;
    for (;;) {
      const n = fs.readSync(fd, buffer, 0, Math.min(buffer.length, maximum + 1 - total), null);
      if (!n) break; total += n; if (total > maximum) fail();
      hash.update(buffer.subarray(0, n)); if (keep) chunks.push(Buffer.from(buffer.subarray(0, n)));
    }
    checkChain(stamps);
    if (total !== opened.size || identity(fs.fstatSync(fd)) !== identity(opened) || identity(fs.lstatSync(filename)) !== identity(opened)) fail();
    if (strongIdentity(fs.fstatSync(fd, { bigint: true })) !== strong || strongIdentity(fs.lstatSync(filename, { bigint: true })) !== strong) fail();
    return { bytes: keep ? Buffer.concat(chunks) : null, size: total, sha256: hash.digest("hex"), identity: identity(opened), strong };
  } finally { if (fd !== undefined) fs.closeSync(fd); }
}
function entries(directory) {
  chain(directory, "directory"); const handle = fs.opendirSync(directory), result = [];
  try { for (;;) { const e = handle.readSync(); if (!e) break; if (result.length >= 4096) fail(); result.push(e.name); } }
  finally { handle.closeSync(); }
  return result;
}
function rootProof(directory) {
  const stamps = chain(directory, "directory"), names = entries(directory);
  const find = name => { const matches = names.filter(n => n.toLowerCase() === name); if (matches.length > 1) fail(); return matches[0]; };
  const candidates = ["c3.eng", "c3_mm.eng", "c3.rus", "c3_mm.rus"].map(find);
  const proofs = candidates.map(name => name ? readBounded(path.join(directory, name), 400000, false) : null);
  for (const i of [0, 2]) {
    if (proofs[i] && proofs[i + 1] && proofs[i].size >= 8028 && proofs[i].size <= 208028 && proofs[i + 1].size >= 32024) {
      checkChain(stamps); return { directory, stamps, proofs };
    }
  }
  // Do not skip an ambiguous earlier root: localization/config may make it load.
  if (candidates.some(Boolean) || find("julius.ini")) fail();
  checkChain(stamps); return null;
}
function parseArgs(args) {
  if (!Array.isArray(args) || args.length > 64 || args.some(a => typeof a !== "string" || !a || a.length > 4096 || /[\0\r\n]/.test(a))) fail();
  let directory = null, windowed = false, fullscreen = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("-psn")) continue;
    if (["--display-scale", "--cursor-scale", "--display"].includes(a)) {
      const value = args[++i]; if (!value || !/^\d+(?:[.,]\d+)?$/.test(value)) fail();
      const n = Number(value.replace(",", "."));
      if (a === "--display-scale" && (n < .5 || n > 5) || a === "--cursor-scale" && ![1, 1.5, 2].includes(n) || a === "--display" && !Number.isSafeInteger(n)) fail();
    } else if (a === "--windowed") windowed = true;
    else if (a === "--fullscreen") fullscreen = true;
    else if (a.startsWith("--")) fail();
    else directory = a; // Source uses the last positional argument.
  }
  if (windowed && fullscreen) fail(); return directory;
}
function validateRule(rule) {
  const darwin = rule?.platform === "darwin";
  const keys = ["version", "platform", "executableSha256", ...(darwin ? ["infoPlistSha256", "sdlSha256"] : [])];
  if (!rule || rule.version !== "1.8.0" || !["win32", "linux", "darwin"].includes(rule.platform)
      || Object.keys(rule).some(k => !keys.includes(k))
      || keys.filter(k => k.endsWith("Sha256")).some(k => typeof rule[k] !== "string" || !/^[a-f0-9]{64}$/.test(rule[k]))) fail();
}
function bundleArtifact(filename, maximum, expected, cached) {
  if (cached) {
    if (cached.filename !== filename || cached.record.sha256 !== expected) fail();
    checkChain(cached.stamps);
    if (strongIdentity(fs.lstatSync(filename, { bigint: true })) !== cached.record.strong) fail();
    return cached;
  }
  const record = readBounded(filename, maximum, false);
  if (record.sha256 !== expected) fail();
  const stamps = chain(filename, "file");
  if (strongIdentity(fs.lstatSync(filename, { bigint: true })) !== record.strong) fail();
  return { filename, record, stamps };
}
function darwinBundle(rule, executable, cached) {
  // The pinned executable links SDL directly through Versions/A, not through
  // the framework's Current symlink. Do not infer a bundle from other layouts.
  const macOS = path.dirname(executable), contents = path.dirname(macOS), bundle = path.dirname(contents);
  if (path.basename(executable) !== "julius" || path.basename(macOS) !== "MacOS"
      || path.basename(contents) !== "Contents" || !path.basename(bundle).endsWith(".app")) fail();
  const info = bundleArtifact(path.join(contents, "Info.plist"), 65536, rule.infoPlistSha256, cached?.info);
  const sdl = bundleArtifact(path.join(contents, "Frameworks", "SDL2.framework", "Versions", "A", "SDL2"), 64 * 1024 * 1024, rule.sdlSha256, cached?.sdl);
  const base = path.join(contents, "Resources"), stamps = chain(base, "directory");
  if (cached) checkChain(cached.stamps);
  return { bundle, base, info, sdl, stamps };
}
function resolve(rule, ctx, cached = null) {
  validateRule(rule);
  if (!ctx || ctx.platform !== rule.platform || ctx.gameClosed !== true) fail();
  const executable = local(ctx.executable), cwd = local(ctx.cwd);
  if (ctx.platform === "darwin" && /\.app$/i.test(executable)) fail();
  if (ctx.platform !== "win32" && /\.exe$/i.test(executable)) fail();
  let binary;
  if (cached) {
    if (cached.executable !== executable) fail();
    checkChain(cached.stamps);
    if (strongIdentity(fs.lstatSync(executable, { bigint: true })) !== cached.binary.strong) fail();
    binary = cached.binary;
  } else binary = readBounded(executable, 64 * 1024 * 1024, false);
  if (binary.sha256 !== rule.executableSha256) fail();
  const darwin = ctx.platform === "darwin" ? darwinBundle(rule, executable, cached?.darwin) : null;
  const binaryCache = cached || { executable, stamps: chain(executable, "file"), binary, ...(darwin ? { darwin } : {}) };
  if (strongIdentity(fs.lstatSync(executable, { bigint: true })) !== binary.strong) fail();
  chain(cwd, "directory");
  const selected = parseArgs(ctx.args), base = darwin ? darwin.base : path.dirname(executable);
  let proof, preference = null;
  if (selected !== null) {
    proof = rootProof(local(path.resolve(cwd, selected))); if (!proof) fail();
  } else {
    proof = rootProof(cwd);
    if (!proof && base !== cwd) proof = rootProof(base);
    if (!proof) {
      // The reviewed desktop 1.8.0 builds enable SHOW_FOLDER_SELECT_DIALOG.
      // Inputs are actual launch-environment roots supplied by the caller, not process.env.
      const prefRoot = ctx.platform !== "linux" ? local(ctx.appData) : local(ctx.xdgDataHome || path.join(local(ctx.home), ".local", "share"));
      const file = path.join(prefRoot, "bvschaik", "julius", "data_dir.txt");
      preference = readBounded(file, 999); // Upstream fixed 1000-byte buffer; reject truncation boundary.
      const text = new TextDecoder("utf-8", { fatal: true }).decode(preference.bytes);
      // Relative preferences depend on the preceding chdir sequence; deliberately unsupported.
      const directory = local(text); proof = rootProof(directory); if (!proof) fail();
    }
  }
  return { directory: proof.directory, binaryCache, fingerprint: JSON.stringify({ rule, executable, cwd, args: ctx.args, binary, proof, preference, ...(darwin ? { darwin } : {}) }) };
}
function resolveJuliusSaveRoot(rule, context) { try { return resolve(rule, context).directory; } catch { return null; } }
function bindJuliusSaveRoot(rule, contextFor) {
  // Freeze recipe identity, but fetch fresh authoritative runtime state on every check.
  let reviewed, initial;
  try { reviewed = JSON.parse(JSON.stringify(rule)); initial = resolve(reviewed, contextFor()); } catch { return null; }
  return Object.freeze({ directory: initial.directory, filter: Object.freeze({ files: Object.freeze(["*.sav"]) }), assertCurrent() {
    try { if (resolve(reviewed, contextFor(), initial.binaryCache).fingerprint !== initial.fingerprint) fail(); } catch { fail(); }
  } });
}
module.exports = { CAPABILITY, resolveJuliusSaveRoot, bindJuliusSaveRoot };
