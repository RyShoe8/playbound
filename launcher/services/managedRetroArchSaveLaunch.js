"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { RETROARCH_VERSION, coreForSlug, coreForExtension, isRetroImage } = require("./ManagedRetroArch");
const { getNetplayConfig } = require("./retroArchNetplay");
const { currentSaveLaunchArgs } = require("./saveLaunchContext");
const LIBRARIES = { snes9x: "Snes9x", gambatte: "Gambatte", fbneo: "FinalBurn Neo" };

// Consolidates F's binding contract with the actual main launch adapter. The
// catalog and trusted runtime descriptor both use `driverName` (final F4 contract).
async function bindManagedRetroArchSave(rule, launch, options) {
  const managed = require("./ManagedRetroArch");
  const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
  if (!rule || Object.keys(rule).some(key => !["core", "driverName"].includes(key)) ||
      !LIBRARIES[rule.core] || (rule.core === "fbneo" ? !/^[a-z0-9_]+$/.test(rule.driverName || "") : Object.hasOwn(rule, "driverName")) ||
      !launch || launch.platform !== "win32" || process.platform !== "win32" || launch.core !== rule.core ||
      launch.runtimeVersion !== RETROARCH_VERSION || (launch.driverName || null) !== (rule.driverName || null) ||
      ![launch.managedRoot, launch.runtimeBinary, launch.corePath, launch.romPath].every(value => typeof value === "string" && path.isAbsolute(value))) {
    return { ok: false, reason: "UNSUPPORTED_MANAGED_ROUTE" };
  }
  if (!same(managed.runtimeBinary(launch.managedRoot, "win32"), launch.runtimeBinary) ||
      !same(managed.coreBinary(launch.managedRoot, rule.core, "win32"), launch.corePath)) return { ok: false, reason: "UNMANAGED_RUNTIME" };
  const result = await require("./effectiveRetroArchSaveContext").resolveEffectiveRetroArchSaveContext(launch, options);
  if (!result.ok) return result;
  return { ...result, descriptor: launch, filter: { directory: result.directory, files: result.files } };
}

// Windows portable managed runtime only. Bind an existing sibling config in
// argv explicitly; never create a base config or write save-directory defaults.
function prepareManagedRetroArchSaveLaunch({ slug, romPath, core, managedRoot, runtimeBinary, corePath, args, platform = process.platform }) {
  const nextArgs = [...args];
  if (platform !== "win32" || !LIBRARIES[core]) return { args: nextArgs, descriptor: null };
  if (core === "snes9x" && (slug !== "hindstrike-homebrew-retroarch" || !require("./arcadeContent").hindStrikeFile(romPath)))
    return { args: nextArgs, descriptor: null };
  if (!nextArgs.some(arg => ["-c", "--config"].includes(arg))) {
    const config = path.join(path.dirname(runtimeBinary), "retroarch.cfg");
    try {
      const st = fs.lstatSync(config);
      if (st.isFile() && !st.isSymbolicLink()) nextArgs.unshift("--config", config);
    } catch { /* Keep launching; resolver refuses an unbound config. */ }
  }
  const netplay = getNetplayConfig(slug);
  const driverName = core === "fbneo" && netplay?.core === core &&
    path.basename(romPath).toLowerCase() === netplay.romFile?.toLowerCase()
    ? path.parse(netplay.romFile).name : require("./arcadeContent").archiveDriver(slug, romPath) || undefined;
  if (core === "fbneo" && !driverName) return { args: nextArgs, descriptor: null };
  return { args: nextArgs, descriptor: { platform, managedRoot, runtimeVersion: RETROARCH_VERSION, runtimeBinary, corePath,
    romPath, core, coreLibraryName: LIBRARIES[core], ...(driverName ? { driverName } : {}), args: nextArgs } };
}

// Rebuild manual context from CURRENT install and managed runtime. No remembered
// launch descriptor authorizes a different located ROM or a wrapper executable.
function currentManagedRetroArchSaveLaunch({ slug, executable, info, entry, editionSlug, runtime, platform = process.platform }) {
  if (platform !== "win32" || !executable) return null;
  const netplay = getNetplayConfig(slug);
  let romPath = executable;
  if (netplay?.romFile && path.basename(romPath).toLowerCase() !== netplay.romFile.toLowerCase()) {
    const sibling = path.join(path.dirname(romPath), netplay.romFile);
    if (!fs.existsSync(sibling)) return null;
    romPath = sibling;
  }
  if (!isRetroImage(romPath) && !/\.zip$/i.test(romPath)) return null;
  const core = require("./arcadeContent").archiveDriver(slug, romPath) ? "fbneo" : coreForSlug(slug) || coreForExtension(path.extname(romPath));
  if (!LIBRARIES[core]) return null;
  const extra = currentSaveLaunchArgs({ info, entry, editionSlug, platform });
  if (!extra) return null;
  const binary = runtime.runtimeBinary(), corePath = runtime.coreBinary(core);
  if (!binary || !corePath) return null;
  const args = ["--appendconfig", path.join(runtime.root(), "playbound-launch.cfg"), "-L", corePath, romPath, "-f",
    ...(netplay ? ["-H"] : []), ...extra];
  return prepareManagedRetroArchSaveLaunch({ slug, romPath, core, managedRoot: runtime.root(), runtimeBinary: binary, corePath, args, platform }).descriptor;
}

module.exports = { prepareManagedRetroArchSaveLaunch, currentManagedRetroArchSaveLaunch, bindManagedRetroArchSave };
