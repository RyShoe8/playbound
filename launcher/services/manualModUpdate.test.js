"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const vm = require("node:vm");
const crypto = require("node:crypto");
const update = require("./autoUpdate");
const source = fs.readFileSync(path.join(__dirname, "../main.js"), "utf8");
function extract(name) {
  const start = source.search(new RegExp(`(?:async )?function ${name}\\(`));
  assert.ok(start >= 0);
  return source.slice(start, source.indexOf("\n}", start) + 2);
}

for (const variant of ["zip", "7z", "source"]) test(`manual ${variant} update keeps rollback and player edits`, async t => {
  const extension = variant === "source" ? "zip" : variant;
  const relative = variant === "source" ? "Mod-main" : ".";
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-manual-update-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const target = path.join(root, "game");
  const old = path.join(root, "old");
  fs.mkdirSync(path.join(old, relative), { recursive: true });
  fs.writeFileSync(path.join(old, relative, "mod.dat"), "old version");
  fs.writeFileSync(path.join(old, relative, "settings.ini"), "default");
  const fileStamps = update.mergeModFiles(old, target, null);
  fs.writeFileSync(path.join(target, relative, "settings.ini"), "player custom settings");
  let state = { __mods__: { mod: { dir: target, version: "1", fileStamps } } };
  const context = {
    registerOpenMwMod: (base,slug,dir) => require("./openMwPacks").register(state[base],slug,dir),
    fs, fsp: fs.promises, path, crypto, console, Date,
    require: name => require(name.replace("./services/", "./")),
    app: { getPath: () => root }, backgroundInstallActive: false,
    resolveModDownloadSigningIn: async () => ({ name: `mod.${extension}`, url: "https://example.test/mod", version: "2",
      ...(variant === "source" ? { sourceArchiveRoot: "Mod-main" } : {}) }),
    resolveModTargetDir: () => target, fixesForEntry: () => null, catalogEntry: () => null,
    registerDownloadHostFromUrl: () => {}, sendProgress: () => {},
    downloadTo: async (_url, file) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, "fixture archive"); },
    extractArchive: async (_file, dir) => {
      const extracted = path.join(dir, variant === "source" ? `Mod-${"a".repeat(40)}` : ".");
      fs.mkdirSync(extracted, { recursive: true });
      fs.writeFileSync(path.join(extracted, "mod.dat"), "new version");
      fs.writeFileSync(path.join(extracted, "settings.ini"), "new defaults");
    },
    removeFileWithRetries: file => fs.promises.unlink(file), findExecutable: () => null,
    loadState: () => structuredClone(state), saveState: next => { state = structuredClone(next); },
    reportModInstallTelemetry: () => {}, syncLibrary: async () => {},
    snapshotModFiles: update.snapshotModFiles, mergeModFiles: update.mergeModFiles, restoreModFiles: update.restoreModFiles,
  };
  vm.createContext(context);
  vm.runInContext(["modRollbackRoot", "takeModRollback", "placeModFilesInner"].map(extract).join("\n"), context);
  await context.placeModFilesInner("mod", { baseGameSlug: "base" }, null);
  assert.equal(state.__mods__.mod.version, "2");
  assert.equal(state.__mods__.mod.rollback.fromVersion, "1");
  assert.equal(fs.readFileSync(path.join(target, relative, "mod.dat"), "utf8"), "new version");
  assert.equal(fs.readFileSync(path.join(target, relative, "settings.ini"), "utf8"), "player custom settings");
  update.restoreModFiles(state.__mods__.mod.rollback, target);
  assert.equal(fs.readFileSync(path.join(target, relative, "mod.dat"), "utf8"), "old version");
  assert.equal(fs.readFileSync(path.join(target, relative, "settings.ini"), "utf8"), "player custom settings");
});

for (const platform of ["darwin", "linux"]) test(`${platform} Windows installer receives the selected edition's compatibility preference`, async () => {
  const fixes = { compatibility: { [platform]: { preferredRunners: ["wine"] } } };
  let received;
  const context = {
    path, process: { platform, env: {} },
    isDarkModSlug: () => false, isTdmInstallerBasename: () => false, isUnknownHorizonsSlug: () => false, isGoldenEyeInstaller: () => false,
    requiresCompatibilityRunner: () => true,
    catalogEntry: () => { throw new Error("Installer must not re-read parent catalog fixes"); },
    buildRunnerLaunchSpec: (_exe, _args, options) => { received = options; return { command: "wine", args: [], env: {} }; },
    spawn: () => ({ on() {}, unref() {} }), setTimeout: callback => callback(),
  };
  vm.createContext(context);
  vm.runInContext(extract("openInstallerPath"), context);
  await context.openInstallerPath("setup.exe", "fixture", { fixes });
  assert.equal(received.fixes, fixes);
  assert.equal(received.gameSlug, "fixture");
  await context.openInstallerPath("setup.exe", "fixture");
  assert.equal(received.fixes, undefined, "missing selected fixes must not inherit stale parent settings");
});
