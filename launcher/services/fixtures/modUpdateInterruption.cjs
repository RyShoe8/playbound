"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const vm = require("node:vm");
const update = require("../autoUpdate");
const launcher = path.resolve(__dirname, "../..");
const source = fs.readFileSync(path.join(launcher, "main.js"), "utf8");
function extract(text, name) {
  const start = text.search(new RegExp(`(?:async )?function ${name}\\(`));
  if (start < 0) throw new Error(`Missing ${name}`);
  return text.slice(start, text.indexOf("\n}", start) + 2);
}
function contextFor(root, stage) {
  const target = path.join(root, "game");
  const stateFile = path.join(root, "installed.json");
  const localFs = Object.create(fs);
  localFs.renameSync = (from, to) => {
    fs.renameSync(from, to);
    if (stage === "before-publish" && String(from).includes(".snapshot-") && String(from).includes(".staging-")) process.exit(37);
  };
  const context = {
    fs: localFs, fsp: fs.promises, path, crypto, console, Date, STATE_FILE: stateFile,
    require: name => require(path.join(launcher, name)),
    app: { getPath: () => root }, backgroundInstallActive: false,
    loadState: () => JSON.parse(fs.readFileSync(stateFile, "utf8")),
    resolveModDownloadSigningIn: async () => ({ name: "mod.zip", url: "https://example.test/mod", version: "2" }),
    resolveModTargetDir: () => target, fixesForEntry: () => null, catalogEntry: () => null,
    registerDownloadHostFromUrl() {}, sendProgress() {},
    downloadTo: async (_url, file) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, "archive fixture"); },
    extractArchive: async (_file, dir) => {
      fs.writeFileSync(path.join(dir, "a.dll"), "a-v2");
      fs.writeFileSync(path.join(dir, "b.dll"), "b-v2");
      fs.writeFileSync(path.join(dir, "new.dll"), "added-v2");
    },
    mergeModFiles(incoming, dir, stamps) {
      if (stage === "before-merge") process.exit(37);
      if (stage === "partial-merge") {
        fs.copyFileSync(path.join(incoming, "a.dll"), path.join(dir, "a.dll"));
        process.exit(37);
      }
      const result = update.mergeModFiles(incoming, dir, stamps);
      if (stage === "after-merge") process.exit(37);
      return result;
    },
    snapshotModFiles: update.snapshotModFiles, restoreModFiles: update.restoreModFiles,
    removeFileWithRetries: file => fs.promises.unlink(file), findExecutable: () => null,
    reportModInstallTelemetry() {}, syncLibrary: async () => {}, notifyUpdated() {}, entryTitleFor: () => "Game",
  };
  vm.createContext(context);
  vm.runInContext(extract(fs.readFileSync(path.join(launcher, "services/main/core.js"), "utf8"), "saveState"), context);
  vm.runInContext(["modRollbackRoot", "takeModRollback", "settleModRollback", "placeModFilesInner", "playGameInner", "playMod"].map(name => extract(source, name)).join("\n"), context);
  return context;
}
if (require.main === module) {
  const [root, stage] = process.argv.slice(2);
  const target = path.join(root, "game"), old = path.join(root, "old");
  fs.mkdirSync(old);
  fs.writeFileSync(path.join(old, "a.dll"), "a-v1");
  fs.writeFileSync(path.join(old, "b.dll"), "b-v1");
  const stamps = update.mergeModFiles(old, target, null);
  fs.writeFileSync(path.join(target, "player.sav"), "keep-progress");
  const context = contextFor(root, stage);
  context.saveState({ __mods__: { mod: { title: "Fixture mod", baseGameSlug: "base", dir: target, version: "1", fileStamps: stamps } } });
  context.placeModFilesInner("mod", { baseGameSlug: "base" }, null).catch(error => { console.error(error); process.exitCode = 1; });
}
module.exports = { contextFor };
