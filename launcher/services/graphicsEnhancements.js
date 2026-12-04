"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");
const { forPlatform } = require("./launchFixes/catalogFixes");

const DXVK = {
  version: "3.2",
  url: "https://github.com/doitsujin/dxvk/releases/download/v3.2/dxvk-3.2.tar.gz",
  sha256: "17449ed21602377971289eb2984750699825ac1bac3bbfa2426b2bba0f355692",
};
const DLLS = {
  dgvoodoo: { directdraw: ["DDraw.dll", "D3DImm.dll"], d3d8: ["D3D8.dll"], d3d9: ["D3D9.dll"] },
  dxvk: { d3d8: ["d3d8.dll", "d3d9.dll"], d3d9: ["d3d9.dll"], d3d10: ["d3d10core.dll", "d3d11.dll", "dxgi.dll"], d3d11: ["d3d11.dll", "dxgi.dll"] },
};
const MANIFEST = ".playbound-graphics.json";
const hash = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");

function isEnabled(settings, slug, editionSlug) {
  const values = settings.graphicsEnhancements || {};
  return (values[`${slug}:${editionSlug}`] ?? values[`${slug}:*`]) === true;
}

function recipe(fixes, platform = process.platform) {
  const value = forPlatform(fixes?.graphics, platform);
  if (!value || !DLLS[value.wrapper]?.[value.api]) return null;
  if (value.wrapper === "dgvoodoo" && (platform !== "win32" || value.arch !== "x86")) return null;
  if (value.wrapper === "dxvk" && platform !== "linux") return null;
  if (!["x86", "x64"].includes(value.arch)) return null;
  return value;
}

function peArchitecture(exe) {
  const fd = fs.openSync(exe, "r");
  try {
    const header = Buffer.alloc(64);
    if (fs.readSync(fd, header, 0, 64, 0) !== 64 || header.toString("ascii", 0, 2) !== "MZ") return null;
    const pe = Buffer.alloc(6);
    if (fs.readSync(fd, pe, 0, 6, header.readUInt32LE(60)) !== 6 || pe.readUInt32LE(0) !== 0x4550) return null;
    return { 332: "x86", 34404: "x64" }[pe.readUInt16LE(4)] || null;
  } finally { fs.closeSync(fd); }
}

function readManifest(dir) {
  const file = path.join(dir, MANIFEST);
  if (!fs.existsSync(file)) return { files: {} };
  if (fs.lstatSync(file).isSymbolicLink()) throw new Error("The graphics record must be a regular file.");
  const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
  const allowed = new Set(Object.values(DLLS).flatMap(v => Object.values(v).flat()));
  if (!manifest.files || typeof manifest.files !== "object" || Array.isArray(manifest.files) ||
      Object.entries(manifest.files).some(([name, digest]) => !allowed.has(name) ||
        !(Array.isArray(digest) ? digest.length > 0 && digest.length <= 2 && digest.every(d => /^[a-f0-9]{64}$/.test(d)) : /^[a-f0-9]{64}$/.test(digest)))) {
    throw new Error("The graphics backup record is invalid. No game files were changed.");
  }
  return manifest;
}
function matches(bytes, digest) {
  return (Array.isArray(digest) ? digest : [digest]).includes(hash(bytes));
}

/** Never replace game-supplied DLLs. Remove only files whose bytes still match our record. */
function reconcile(dir, desired) {
  const previous = readManifest(dir);
  const namesOnDisk = fs.readdirSync(dir);
  for (const [name, bytes] of Object.entries(desired)) {
    const actual = namesOnDisk.find(n => n.toLowerCase() === name.toLowerCase());
    if (!actual) continue;
    const full = path.join(dir, actual);
    const ownedName = Object.keys(previous.files).find(n => n.toLowerCase() === actual.toLowerCase());
    if (!fs.lstatSync(full).isFile() || !ownedName || !matches(fs.readFileSync(full), previous.files[ownedName])) {
      throw new Error(`This game already has ${actual}. PlayBound kept it unchanged; remove your other graphics wrapper before enabling this one.`);
    }
    if (!Buffer.isBuffer(bytes)) throw new Error("Invalid graphics package");
  }
  // Persist ownership before changing files, making an interrupted apply recoverable.
  const files = { ...previous.files };
  for (const [name, bytes] of Object.entries(desired)) {
    const file = path.join(dir, name);
    files[name] = [...new Set([...(fs.existsSync(file) ? [hash(fs.readFileSync(file))] : []), hash(bytes)])];
  }
  fs.writeFileSync(path.join(dir, MANIFEST), JSON.stringify({ files }));
  for (const [name, digest] of Object.entries(previous.files)) {
    if (Object.hasOwn(desired, name)) continue;
    const file = path.join(dir, name);
    if (fs.existsSync(file) && fs.lstatSync(file).isFile() && matches(fs.readFileSync(file), digest)) fs.unlinkSync(file);
  }
  for (const [name, bytes] of Object.entries(desired)) fs.writeFileSync(path.join(dir, name), bytes);
  fs.writeFileSync(path.join(dir, MANIFEST), JSON.stringify({ files: Object.fromEntries(Object.entries(desired).map(([n, b]) => [n, hash(b)])) }));
}

async function packageFiles(value, { resourceRoots, cacheDir }) {
  const names = DLLS[value.wrapper][value.api];
  if (value.wrapper === "dgvoodoo") {
    const root = resourceRoots.map(r => path.join(r, "dgvoodoo-ms-x86")).find(r => names.every(n => fs.existsSync(path.join(r, n))));
    if (!root) throw new Error("The bundled dgVoodoo files are missing. Repair the PlayBound installation.");
    return Object.fromEntries(names.map(n => [n, fs.readFileSync(path.join(root, n))]));
  }
  const root = path.join(cacheDir, "dxvk", DXVK.version);
  fs.mkdirSync(root, { recursive: true });
  const archive = path.join(root, "package.tar.gz");
  let bytes = fs.existsSync(archive) ? fs.readFileSync(archive) : null;
  if (!bytes || hash(bytes) !== DXVK.sha256) {
    const response = await fetch(DXVK.url, { signal: AbortSignal.timeout(120000) });
    if (!response.ok) throw new Error(`DXVK download failed (${response.status}).`);
    bytes = Buffer.from(await response.arrayBuffer());
    if (hash(bytes) !== DXVK.sha256) throw new Error("DXVK package verification failed. No game files were changed.");
    fs.writeFileSync(archive, bytes);
  }
  // Extract only exact known members from a verified archive, never arbitrary paths.
  return Object.fromEntries(names.map(n => [n, execFileSync("tar", ["-xOf", archive, `dxvk-${DXVK.version}/${value.arch === "x86" ? "x32" : "x64"}/${n}`], { maxBuffer: 32 * 1024 * 1024, timeout: 30000, windowsHide: true })]));
}

async function prepare({ fixes, enabled, exe, platform = process.platform, resourceRoots = [], cacheDir, loadPackage = packageFiles }) {
  const dir = path.dirname(exe);
  const value = recipe(fixes, platform);
  if (!enabled || !value) {
    if (fs.existsSync(path.join(dir, MANIFEST))) reconcile(dir, {});
    return {};
  }
  if (peArchitecture(exe) !== value.arch) throw new Error("The catalog graphics preset does not match this game executable. Disable the enhancement to play normally.");
  const files = await loadPackage(value, { resourceRoots, cacheDir });
  reconcile(dir, files);
  return value.wrapper === "dxvk" ? { WINEDLLOVERRIDES: DLLS.dxvk[value.api].map(n => `${n.replace(/\.dll$/, "")}=n,b`).join(";") } : {};
}

module.exports = { recipe, prepare, reconcile, peArchitecture, isEnabled, DXVK };
