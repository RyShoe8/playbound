"use strict";

// Only the native picker supplies paths. Keep them off the wire, never enumerate
// the user's save directory, and never deserialize a FreeTrain world here.
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const { createSaveData } = require("./SaveData");
const legacy = "grand-theft-auto-v-legacy";
const shock = "shock-troopers";
const formats = { [shock]: ["xml"], [legacy]: ["story"], freetrain: ["ftgd", "ftgt"], openciv3: ["json"] };
const hash = text => createHash("sha256").update(text).digest("hex").slice(0,24);
const slotId = (edition, slot) => "world-" + hash(edition) + "-" + slot;
const maxBytes = 64 * 1024 * 1024;

async function verifyDirectory(dir) {
  if (!path.isAbsolute(dir)) throw new Error("Select a local folder.");
  for (let p = dir; ; p = path.dirname(p)) {
    const stat = await fs.lstat(p);
    if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("Choose a folder without links.");
    if (p === path.dirname(p)) break;
  }
}

async function readWorld(slug, file, metadataOnly = false, profiles, staged = false) {
  const ext = slug === legacy ? "story" : path.extname(file).slice(1).toLowerCase();
  if (slug === legacy) {
    const profile = path.dirname(file);
    if (staged ? path.basename(file) !== "world.story" :
        !profiles || path.relative(profiles,path.dirname(profile)) !== "" ||
        !/^[a-f0-9]{6,16}$/i.test(path.basename(profile)) ||
        !/^SGTA5(?:000[0-9]|001[0-5])$/i.test(path.basename(file)))
      throw new Error("Select an SGTA50000 to SGTA50015 file in your GTA V Legacy profile.");
  }
  if (slug === shock && (staged ? path.basename(file) !== "world.xml" :
      !profiles || !path.isAbsolute(profiles) || path.relative(profiles,path.dirname(file)) !== "" ||
      path.basename(file).toLowerCase() !== "userdefault.xml"))
    throw new Error("Choose UserDefault.xml in the local shocktro folder.");
  if (!formats[slug].includes(ext)) throw new Error("Choose a save for this game.");
  await verifyDirectory(path.dirname(file));
  const initial = await fs.lstat(file);
  if (!initial.isFile() || initial.isSymbolicLink() || initial.nlink !== 1 || initial.size > (slug === shock ? 512 * 1024 : maxBytes))
    throw new Error("Select a regular save file up to 64 MB.");
  if (slug === legacy && (initial.size < 65536 || initial.size > 8 * 1024 * 1024))
    throw new Error("Unexpected Story Mode save size.");
  if (metadataOnly) return {mtime:initial.mtime};
  const handle = await fs.open(file, "r");
  let bytes;
  try {
    const check = stat => {
      if (["dev","ino","size","mtimeMs","ctimeMs"].some(field => stat[field] !== initial[field]))
        throw new Error("Save changed during backup. Close the game and retry.");
    };
    check(await handle.stat());
    bytes = Buffer.alloc(initial.size);
    for (let offset = 0; offset < bytes.length;) {
      const {bytesRead} = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) throw new Error("Incomplete save file.");
      offset += bytesRead;
    }
    check(await handle.stat());
    check(await fs.lstat(file));
  } finally { await handle.close(); }

  if (slug === shock) {
    // GOG client 49845890570543093 syncs shocktro. Require game progress
    // keys documented at videogames.supertran.net/2019/01/shock-troopers-pc-2016.html.
    const xml = bytes.toString("utf8");
    const invalid = () => { throw new Error("No valid Shock Troopers progress found. Play first and close the game."); };
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) invalid();
    const {DOMParser} = require("@xmldom/xmldom");
    const doc = new DOMParser({onError:invalid}).parseFromString(xml,"application/xml");
    if (!doc.getElementsByTagName("newHighScore").length || !doc.getElementsByTagName("specialWeaponUsed").length) invalid();
  } else if (slug === "freetrain") {
    // MainWindow.saveGame writes UC before a binary or SOAP stream.
    const prefix = bytes.subarray(2, 65538);
    if (bytes.length < 64 || bytes.toString("latin1",0,2) !== "UC" ||
        !/freetrain/i.test(prefix.toString("latin1")) ||
        (ext === "ftgd" ? bytes[2] !== 0 : !prefix.includes("Envelope")))
      throw new Error("Choose a FreeTrain world saved in the current uncompressed format.");
  } else if (slug === "openciv3") {
    let value;
    try { value = JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, "")); } catch { /* invalid */ }
    const map = value?.map;
    if (!Number.isSafeInteger(value?.turnNumber) || value.turnNumber < 0 ||
        ![map?.tilesWide, map?.tilesTall].every(n => Number.isSafeInteger(n) && n > 0) ||
        ![map.tiles, value.players, value.unitPrototypes].every(a => Array.isArray(a) && a.length && a[0] && typeof a[0] === "object"))
      throw new Error("Choose an OpenCiv3 game save, not a rules or settings file.");
  }
  return { ext, bytes, mtime: initial.mtime };
}

function withWorldPicker(base, { contextFor, loadSettings, saveSettings, worldPicker, locations, saveData, cloudSaves, openPath }, createOperations) {
  const launches = new Map();
  const rootFor = slug => slug === shock ? worldPicker.shockDir?.() : slug === legacy ? worldPicker.profiles() : undefined;
  function binding(slug, edition, context) {
    if (((slug === legacy || slug === shock) && edition !== "official") || !Object.hasOwn(formats, slug)) return null;
    const rule = locations.saveRuleFor(slug, context || contextFor(slug, edition));
    if (rule?.path?.directory?.requires !== "picked-world" || rule.path.directory.game !== slug || !rule.verified) return null;
    const settings = loadSettings();
    const account = hash(settings.launcherToken || "offline");
    const key = hash(JSON.stringify([account, slug, edition]));
    const saved = settings.worldPicks?.[key] || {};
    const slot = saved.slot || 1;
    const file = saved.files?.[slot] || null;
    return { key, slot, file, account, notice:rule.path.notice };
  }
  function current(slug, edition, selected) {
    const now = binding(slug, edition);
    if (!now || now.key !== selected.key || now.slot !== selected.slot || now.file !== selected.file)
      throw new Error("Account or world changed. Reopen Cloud Saves.");
  }
  async function choose(slug, edition, action) {
    const selected = binding(slug, edition);
    if (!selected) throw new Error("World selection unavailable.");
    let file;
    if (action === "pick") {
      file = await worldPicker.pick(formats[slug], rootFor(slug));
      if (!file) return {status:"cancelled"};
      await readWorld(slug, file, false, rootFor(slug));
    } else if (action !== "unlink" && ![1,2,3,4,5].includes(action)) {
      throw new Error("Invalid world slot.");
    }
    current(slug, edition, selected);
    const settings = loadSettings();
    const picks = settings.worldPicks ||= {};
    const record = picks[selected.key] ||= {files:{}};
    if (action === "pick") record.files[selected.slot] = file;
    else if (action === "unlink") delete record.files[selected.slot];
    record.slot = Number.isInteger(action) ? action : selected.slot;
    if (!Number.isInteger(action)) {
      // A newly linked world must never auto-replace a previous cloud copy.
      const syncKey = slug + "::" + slotId(edition, selected.slot);
      const identity = createHash("sha256").update(settings.launcherToken || "").digest("hex");
      delete settings.saveCloudBaseline?.[identity + ":" + syncKey];
      delete settings.saveSyncedAt?.[syncKey];
    }
    saveSettings(settings);
    return {status:"selected"};
  }

  async function run(method, slug, edition, selected, args) {
    const { account, slot, file } = selected;
    const scope = slotId(edition, slot);
    const data = createSaveData({snapshotRoot:saveData.gameRoot(slug,"picked-" + account)});
    const assertCurrent = () => current(slug, edition, selected);
    const capture = ["snapshot","upload","afterPlay"].includes(method);
    if (capture && !file) return {status:"no-saves"};
    const stage = await fs.mkdtemp(path.join(worldPicker.tempDir(), "pb-world-"));
    try {
      let localUpdatedAt = null;
      if (file && method === "syncStatus") {
        try { localUpdatedAt = (await readWorld(slug,file,true,rootFor(slug))).mtime.toISOString(); }
        catch { /* Remote recovery remains available for missing files. */ }
      }
      if (capture) {
        const source = await readWorld(slug,file,false,rootFor(slug));
        await fs.writeFile(path.join(stage,"world." + source.ext),source.bytes,{flag:"wx",mode:0o600});
      }
      assertCurrent();
      const context = contextFor(slug,edition);
      const ops = createOperations({
        contextFor:()=>context, loadSettings, saveSettings, locations, openPath,
        saveData:data, cloudSaves:cloudSaves.withSaveData(data),
        stagedWorld:{dir:stage, assertCurrent, localUpdatedAt, files:formats[slug].map(ext=>"world."+ext)},
      });
      if (method === "afterPlay") await ops.captureLaunch(slug,scope,context);
      const result = await ops[method](slug,scope,...args);
      assertCurrent();
      if (method === "list") return {...result, saveDir:null, saveDirExists:Boolean(file),
        world:{slot, name:file ? path.basename(file) : null}, restoreNotice:selected.notice};
      if (method === "syncStatus" && result.signedIn && !localUpdatedAt) {
        result.decision = result.remote ? {action:"download", reason:"A cloud copy is available for this slot."}
          : {action:"noop",reason:"Choose a world file on this device to start syncing."};
      }
      if ((method === "download" || method === "restore") && result.status === "restored") {
        const files = await fs.readdir(stage);
        if (files.length !== 1) throw new Error("Expected one saved world.");
        const restored = await readWorld(slug, path.join(stage,files[0]),false,null,true);
        const folder = await worldPicker.destination();
        if (!folder) return {status:"cancelled"};
        await verifyDirectory(folder);
        assertCurrent();
        const name = slug === shock ? "UserDefault.xml" : slug === legacy ? "SGTA50000" : slug + "-slot-" + slot + "-" + randomUUID().slice(0,8) + "." + restored.ext;
        if (slug === legacy || slug === shock) {
          // Export in a new subdirectory, never directly into a live slot.
          const dir = await fs.mkdtemp(path.join(folder,slug === shock ? "PlayBound-ShockTroopers-" : "PlayBound-GTAV-"));
          assertCurrent();
          await fs.writeFile(path.join(dir,name),restored.bytes,{flag:"wx",mode:0o600});
          return {...result, copyName:path.join(path.basename(dir),name)};
        }
        await fs.writeFile(path.join(folder,name),restored.bytes,{flag:"wx",mode:0o600});
        return {...result, copyName:name};
      }
      return result;
    } finally { await fs.rm(stage,{recursive:true,force:true}); }
  }

  const wrapped = { choose };
  for (const [method,fn] of Object.entries(base)) {
    wrapped[method] = async (slug, edition, ...args) => {
      edition ||= "official";
      const id = JSON.stringify([slug,edition]);
      const selected = binding(slug, edition, method === "captureLaunch" ? args[0] : null);
      if (method === "captureLaunch") launches.delete(id);
      if (method === "captureLaunch" && selected) {
        launches.set(id,selected);
        return;
      }
      if (method === "afterPlay") {
        const prior = launches.get(id);
        launches.delete(id);
        if (prior || selected) {
          if (!prior || !selected) return {status:"no-saves"};
          current(slug,edition,prior);
        }
      }
      if (!selected) return fn(slug, edition, ...args);
      return run(method,slug,edition,selected,args);
    };
  }
  return wrapped;
}
module.exports = {withWorldPicker, readWorld};
