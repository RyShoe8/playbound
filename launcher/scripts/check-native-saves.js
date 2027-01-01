"use strict";

// Operator-only. The native game's directory is always a source, never a
// destination. Use a separate evidence folder for each game, build and store.
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { createHash } = require("node:crypto");
const { createSaveData } = require("../services/SaveData");
const { validateFilter } = require("../services/filteredSaves");

const maxSnapshotMb = 100;
const limit = maxSnapshotMb * 1024 * 1024;
const sha = value => createHash("sha256").update(value).digest("hex");
const skip = /\.(?:exe|dll|sys|msi|pak|zip|7z|rom|iso|chd|sfc|smc|neo|srm|fs|memcard|state\d*|log|tmp|bak|dmp|pdb|mp[34]|ogg|wav)$/i;
// Cannot occur in observe(). Separate controls never become restore targets.
const externalControl = ":settings";
const preference = /(?:^|\/)(?:settings|preferences|bindings|keyboard|controller|options|config|controls?)(?:[._-]|$)/i;
const folderHash = root => sha(process.platform === "win32" ? root.toLowerCase() : root);

function checkCleanProfile(baseline, controls, candidates, clean) {
  if (controls.has(externalControl) && (!clean.has(externalControl) || clean.get(externalControl) === controls.get(externalControl)))
    throw Error("Use different controls on the second profile");
  const changed = [...controls].filter(([name,hash])=>baseline.get(name)!==hash);
  if (!changed.some(([name,hash])=>clean.has(name) && clean.get(name)!==hash))
    throw Error("Set a control or preference different from the source on the second profile first");
  // If even one candidate already matches, an incomplete restore could appear
  // successful. Check this again when using a previously recorded clean phase.
  if ([...candidates].some(([name,hash])=>clean.get(name)===hash))
    throw Error("The second profile already has at least one matching progress file");
}

function checkRestored(candidates, clean, restored) {
  if ([...candidates].some(([name,hash]) => restored.get(name)!==hash))
    throw Error("Restored progress is incomplete or differs from the source");
  for (const name of new Set([...clean.keys(), ...restored.keys()])) {
    if (!candidates.has(name) && clean.get(name)!==restored.get(name))
      throw Error("The restore changed a setting or an unrelated file");
  }
}

function checkReopened(baseline, controls, candidates, clean, current) {
  // The game may legitimately update a play clock or slot after loading.
  // Distinguish those writes from missing progress and a controls reset.
  const rewritten = [];
  for (const [name,hash] of candidates) {
    if (!current.has(name) || current.get(name)===sha(""))
      throw Error("Progress disappeared or became empty after relaunch. Keep native sync disabled.");
    if (current.get(name)!==hash) rewritten.push(name);
  }
  for (const name of new Set([...clean.keys(), ...current.keys()])) {
    if ((baseline.get(name)!==controls.get(name) || preference.test(name)) && clean.get(name)!==current.get(name))
      throw Error("The game's controls or preferences changed after relaunch. Review the second profile.");
  }
  return rewritten;
}

async function directory(dir) {
  const stat = await fs.lstat(dir);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error("Choose an existing local directory");
  const root = await fs.realpath(dir);
  if (root === path.parse(root).root || root === os.homedir()) throw Error("Choose only the game's private save folder");
  return root;
}

async function observe(root) {
  const hashes = new Map();
  let entries = 0, bytes = 0;
  async function visit(folder, prefix, depth) {
    if (depth > 5) throw Error("Choose a narrower save folder");
    for (const item of await fs.readdir(folder, { withFileTypes:true })) {
      if (++entries > 512) throw Error("Choose a smaller save folder");
      if (item.isSymbolicLink() || item.name.startsWith(".") || /[\\:*?\x00-\x1f]/.test(item.name)) continue;
      const file = path.join(folder, item.name);
      const relative = prefix + item.name;
      if (item.isDirectory()) await visit(file, relative + "/", depth + 1);
      if (!item.isFile() || skip.test(relative)) continue;
      const stat = await fs.lstat(file);
      if (!stat.isFile() || stat.nlink !== 1) throw Error("Do not use linked files for a save test");
      bytes += stat.size;
      if (bytes > limit) throw Error("Save candidates exceed 100 MB");
      const content = await fs.readFile(file);
      const after = await fs.lstat(file);
      if (!after.isFile() || after.nlink !== 1 || after.dev !== stat.dev || after.ino !== stat.ino ||
          content.length !== stat.size || after.size !== stat.size || after.mtimeMs !== stat.mtimeMs ||
          after.ctimeMs !== stat.ctimeMs) throw Error("Close the game before taking a reading");
      hashes.set(relative, sha(content));
    }
  }
  await visit(root, "", 0);
  return hashes;
}

async function settingsReading(file, root, work) {
  const stat = await fs.lstat(file);
  const resolved = await fs.realpath(file);
  const inside = dir => {
    const rel = path.relative(dir, resolved);
    return !path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + path.sep);
  };
  if (inside(root) || inside(work) || !stat.isFile() || stat.nlink !== 1 ||
      stat.size < 1 || stat.size > 1024 * 1024 || !/\.(?:ini|cfg|json|xml|ctl|conf)$/i.test(resolved))
    throw Error("Select one small, separate game settings file outside the save and evidence folders");
  const content = await fs.readFile(resolved);
  const after = await fs.lstat(file);
  if (!after.isFile() || after.nlink !== 1 || stat.dev !== after.dev || stat.ino !== after.ino ||
      content.length !== stat.size || after.size !== stat.size || stat.ctimeMs !== after.ctimeMs ||
      stat.mtimeMs !== after.mtimeMs) throw Error("Close the game before recording settings");
  return { identity: folderHash(resolved), digest: sha(content) };
}

async function compare(phase, source, workspace, settingsFile) {
  if (!["baseline", "settings", "idle", "first", "progress", "clean", "restored", "reopened"].includes(phase) || !source || !workspace)
    throw Error("Usage: node scripts/check-native-saves.js baseline|settings|idle|first|progress|clean|restored|reopened <private save folder> <separate existing evidence folder> [separate settings file]");
  const root = await directory(source), work = await directory(workspace);
  for (const outside of [work,await fs.realpath(os.tmpdir())]) {
    const relative = path.relative(root, outside);
    if (!relative || (!relative.startsWith(".." + path.sep) && relative !== ".." && !path.isAbsolute(relative)))
      throw Error("Keep evidence and temporary files outside the game's folder");
  }
  const fingerprint = folderHash(root);
  const control = settingsFile ? await settingsReading(settingsFile, root, work) : null;
  async function profileReading() {
    const files = await observe(root);
    if (control) {
      if (files.size >= 512) throw Error("Choose a smaller save folder");
      files.set(externalControl, control.digest);
    }
    return files;
  }
  async function save(files) {
    const reading = JSON.stringify({root:fingerprint,phase,control:control?.identity,files:[...files]});
    await fs.writeFile(path.join(work, phase+".json"), reading, {flag:"wx",mode:0o600});
  }
  async function read(name, expected = fingerprint) {
    const file = path.join(work, name + ".json");
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 1024 * 1024) throw Error("Invalid reading");
    const previous = JSON.parse(await fs.readFile(file, "utf8"));
    if (expected === fingerprint && previous.control !== control?.identity)
      throw Error("Keep the same settings file throughout each profile test");
    if (previous.phase !== name || !/^[a-f0-9]{64}$/.test(previous.root) ||
        (expected && previous.root !== expected)) throw Error("Readings must use the same game folder and order");
    if (!Array.isArray(previous.files) || previous.files.length > 512 ||
        previous.files.some(pair => !Array.isArray(pair) || pair.length !== 2 ||
          typeof pair[0] !== "string" || !/^[a-f0-9]{64}$/.test(pair[1]))) throw Error("Invalid reading");
    const files = new Map(previous.files);
    if (files.size !== previous.files.length) throw Error("Duplicate file in reading");
    return {root:previous.root,files,control:previous.control};
  }
  // The comparison profile belongs to the operator. Only read it, even when
  // the restore is incomplete or settings were inadvertently overwritten.
  if (phase === "clean" || phase === "restored" || phase === "reopened") {
    const progress = await read("progress", null);
    for (let dir=root;dir!==path.dirname(dir);dir=path.dirname(dir)) {
      if (progress.root === folderHash(dir)) throw Error("Use a second disposable profile outside the first one for the restore");
    }
    const candidates = progress.files;
    if (!candidates.size) throw Error("Missing progress evidence");
    const baseline = (await read("baseline",progress.root)).files;
    const controls = (await read("settings",progress.root)).files;
    if (Boolean(progress.control) !== Boolean(control) || (control && progress.control === control.identity))
      throw Error("Use the second profile's separate settings file for the restore test");
    const current = await profileReading();
    if (phase === "clean") {
      checkCleanProfile(baseline,controls,candidates,current);
      await save(current);
      return {phase, files:current.size, verifiedInGame:false};
    }
    const clean = (await read("clean")).files;
    checkCleanProfile(baseline,controls,candidates,clean);
    if (phase === "reopened") {
      checkRestored(candidates,clean,(await read("restored")).files);
      const rewritten = checkReopened(baseline,controls,candidates,clean,current);
      await save(current);
      return {phase, rewritten, verifiedInGame:false,
        next:"Record the checkpoint or score and controls you saw in the game. Review rewritten files before approval."};
    }
    checkRestored(candidates,clean,current);
    await save(current);
    return {phase, restored:candidates.size, verifiedInGame:false,
      next:"Launch the game, check progress and controls, then close it and run reopened on this profile."};
  }
  const before = phase !== "baseline" && (await read("baseline")).files;
  const settings = ["idle","first","progress"].includes(phase) && (await read("settings")).files;
  // Optional repeat trial for score tables and checkpoints. Check the same
  // slot twice, excluding files that also change on an idle launch.
  let idle, first;
  if (phase === "first") await read("idle");
  if (phase === "progress") {
    const names = await fs.readdir(work);
    if (names.includes("idle.json") || names.includes("first.json")) {
      idle = (await read("idle")).files;
      first = (await read("first")).files;
    }
  }
  const current = await profileReading();
  if (phase !== "progress") {
    await save(current);
    return {phase, files:current.size};
  }
  const paths = new Set([...before.keys(), ...settings.keys(), ...current.keys()]);
  const changedSetting = [...paths].filter(file=>before.get(file)!==settings.get(file));
  if (!changedSetting.length || (idle && !changedSetting.some(file => settings.has(file) &&
      settings.get(file)!==sha("") && settings.get(file)===idle.get(file)))) {
    throw Error("No settings change detected. Repeat the control step before testing progress.");
  }
  if (control && (before.get(externalControl) === settings.get(externalControl) ||
      [current, idle, first].some(step => step && step.get(externalControl) !== settings.get(externalControl))))
    throw Error("The separate settings file must change once and stay stable during play");
  const files = [...current.keys()].filter(file => file !== externalControl && !preference.test(file) && !changedSetting.includes(file) &&
    current.get(file)!==settings.get(file) && current.get(file)!==sha("") &&
    (!idle || (idle.get(file)===settings.get(file) && first.has(file) &&
      first.get(file)!==sha("") && first.get(file)!==idle.get(file) && current.get(file)!==first.get(file))));
  if (!files.length) throw Error("No independent progress file found. Keep native sync disabled.");
  const filter = {files};
  validateFilter(filter);
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "pb-save-check-"));
  try {
    const destination = path.join(temp, "clean");
    await fs.mkdir(destination);
    const marker = path.join(destination, ".control");
    await fs.writeFile(marker,"keep");
    const data = createSaveData({snapshotRoot:path.join(temp,"snapshots")});
    const snapshot = await data.snapshot("native-check","official",root,{filter,maxSnapshotMb});
    if (!snapshot.id || snapshot.files!==files.length) throw Error("Unable to capture the reviewed save candidates");
    await data.restore("native-check","official",destination,snapshot.id,{filter});
    const restored = await observe(destination);
    if (await fs.readFile(marker,"utf8")!=="keep" || restored.size!==files.length ||
        files.some(file=>current.get(file)!==restored.get(file))) throw Error("Clean restore did not match");
    await save(restored);
    return {phase, candidates:files, settingsExcluded:changedSetting.length, restored:restored.size,
      verifiedInGame:false, next:"Record clean on a second profile, restore the reviewed files, then run restored before opening the game."};
  } finally {
    await fs.rm(temp, {recursive:true, force:true});
  }
}

module.exports = { compare };
if (require.main === module) compare(...process.argv.slice(2)).then(result=>console.log(JSON.stringify(result,null,2)))
  .catch(error=>{ console.error(error.message); process.exitCode=1; });
