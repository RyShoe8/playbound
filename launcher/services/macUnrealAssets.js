"use strict";
// OldUnreal's native app and original data are separate distributions. Keep
// both stages private until complete; never run the interactive setup app.
const fs = require("node:fs/promises");
const { createReadStream } = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { createHash } = require("node:crypto");
const { executeWithInput } = require("./nativeSetup");
const component = value => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,120}$/.test(value) && !value.endsWith(".");
function setupFor(entry, platform = process.platform) {
  const spec = entry?.fixes?.macUnrealAssets;
  if (!spec || platform !== "darwin") return null;
  if (![spec.appName, spec.binaryName].every(component) || !spec.appName.endsWith(".app") ||
      ![spec.appSha256, spec.dataSha256].every(v => /^[a-f0-9]{64}$/.test(v || "")) ||
      ![spec.dataUrl, spec.termsUrl].every(v => /^https:\/\/[^\s]+$/.test(v || ""))) throw new Error("Invalid native Mac asset recipe");
  return spec;
}
async function checksum(file, expected) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  if (hash.digest("hex") !== expected) throw new Error("Game download checksum does not match the reviewed release.");
}
async function inside(root, relative) {
  const realRoot = await fs.realpath(root), real = await fs.realpath(path.join(root, relative));
  const rel = path.relative(realRoot, real);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) throw new Error("Game asset escapes its installation folder");
  return real;
}
// Reject symlinks in data, including existing user data, rather than copying
// links to arbitrary locations into a replacement installation.
async function copyTree(source, target) {
  const stat = await fs.lstat(source);
  if (stat.isSymbolicLink()) throw new Error("A linked game-data folder requires manual review; existing files were kept.");
  if (stat.isDirectory()) {
    await fs.mkdir(target, { recursive: true });
    for (const name of await fs.readdir(source)) await copyTree(path.join(source, name), path.join(target, name));
  } else if (stat.isFile()) await fs.copyFile(source, target);
  else throw new Error("Unsupported game-data file");
}
async function install(spec, appDownload, staging, { download, extractApp, ask, openExternal, signal, existingDir, run = executeWithInput, progress = () => {} }) {
  if (/["\r\n]/.test(staging)) throw new Error("This engine requires an install folder without quotation marks or line breaks. Choose another install directory in Settings.");
  const cancelled = () => { if (signal?.aborted) throw Object.assign(new Error("Installation cancelled"), { code: "INSTALL_CANCELLED" }); };
  let response;
  do {
    cancelled();
    response = (await ask({ title: "PlayBound setup: publisher terms", message: "Install the native game and original game content", detail: `PlayBound downloads both from upstream sources. Your existing files stay untouched until setup succeeds. Review: ${spec.termsUrl}`, buttons: ["Agree and install", "Read terms", "Cancel"], defaultId: 2, cancelId: 2 })).response;
    if (response === 1) await openExternal(spec.termsUrl, { skipUtm: true });
  } while (response === 1);
  if (response !== 0) throw Object.assign(new Error("Installation cancelled"), { code: "INSTALL_CANCELLED" });
  cancelled();
  await checksum(appDownload, spec.appSha256);
  await extractApp(appDownload, staging);
  const binary = await inside(staging, `${spec.appName}/Contents/MacOS/${spec.binaryName}`);
  const ucc = await inside(staging, `${spec.appName}/Contents/MacOS/UCC`);
  await fs.access(binary, 1);
  await fs.access(ucc, 1);
  const data = path.join(staging, "GameData"), system = path.join(data, "System");
  await fs.mkdir(system, { recursive: true });
  const image = path.join(staging, ".original-data.iso"), mount = path.join(staging, ".data-mount");
  progress("Downloading original game content…");
  await download(spec.dataUrl, image);
  cancelled();
  await checksum(image, spec.dataSha256);
  await fs.mkdir(mount);
  let attached = false;
  const execute = (cmd, args) => { cancelled(); return run(cmd, args, { cwd: staging, signal, timeout: 120_000 }); };
  try {
    await execute("/usr/bin/hdiutil", ["attach", image, "-readonly", "-nobrowse", "-mountpoint", mount]);
    attached = true;
    for (const folder of ["Maps", "Sounds", "Music", "Textures"]) {
      await copyTree(await inside(mount, folder), path.join(data, folder));
    }
  } finally {
    if (attached) await run("/usr/bin/hdiutil", ["detach", mount, "-force"], { cwd: staging, timeout: 30_000 });
  }
  await fs.rm(mount, { recursive: true });
  await fs.unlink(image);
  // The native bundle supplies corrected fonts; original CD fonts must not win.
  for (const name of ["LadderFonts.utx", "UWindowFonts.utx"]) await fs.rm(path.join(data, "Textures", name), { force: true });
  progress("Preparing playable maps…");
  const maps = path.join(data, "Maps");
  // UE1's commandlet reparses argv and cannot reliably handle whitespace in
  // source filenames. A private temporary alias keeps arguments unambiguous.
  const aliasRoot = await fs.mkdtemp(path.join(os.tmpdir(), "pb-ue-"));
  try {
  const alias = path.join(aliasRoot, "game");
  await fs.symlink(staging, alias, "junction");
  for (const name of await fs.readdir(maps)) {
    if (!name.toLowerCase().endsWith(".unr.uz")) continue;
    cancelled();
    const output = await run(ucc, ["decompress", path.join(alias, "GameData/Maps", name), `-sethomedir=${path.join(alias, "GameData/System")}`], { cwd: maps, signal, timeout: 120_000 });
    let unpacked;
    try { unpacked = await inside(system, name.slice(0, -3)); }
    catch (error) { throw new Error(`Map decompression produced no file: ${name}. ${output?.stdout || ""} ${output?.stderr || ""}`, { cause: error }); }
    if (!(await fs.stat(unpacked)).size) throw new Error(`Map decompression failed: ${name}`);
    await fs.rename(unpacked, path.join(maps, name.slice(0, -3)));
    await fs.unlink(path.join(maps, name));
  }
  } finally { await fs.rm(aliasRoot, { recursive: true, force: true }); }
  if (!(await fs.readdir(maps)).some(name => /\.unr$/i.test(name))) throw new Error("No playable maps were installed");
  // Preserve saves/settings and user-added content on reinstall, not just an
  // auto-update. This only reads the previous managed install.
  if (existingDir) {
    const oldData = path.join(existingDir, "GameData");
    let exists = false;
    try { await fs.lstat(oldData); exists = true; }
    catch (error) { if (error.code !== "ENOENT") throw error; }
    if (exists) await copyTree(oldData, data);
  }
  cancelled();
  const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";
  await fs.writeFile(path.join(staging, "play.command"), '#!/bin/sh\nROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd) || exit 1\nexec "$ROOT"/' + quote(`${spec.appName}/Contents/MacOS/${spec.binaryName}`) + ' "-sethomedir=\\"$ROOT/GameData/System\\"" "$@"\n', { mode: 0o755 });
  return "play.command";
}
module.exports = { setupFor, install, copyTree, checksum };
