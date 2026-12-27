"use strict";

// Local library snapshots have their own storage. They must never turn into
// install records, account entitlements or a replacement for a connected list.
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const stores = require("./connectedStores");
const { steamCache } = require("./steamLibraryCache");
const hash = value => crypto.createHash("sha256").update(value).digest("hex");

async function readSources(app, only) {
  const wants = name => !only || only.has(name);
  const sources = [];
  if (wants("steam-local")) sources.push(steamCache(app.getPath("home")).catch(() => null));
  if (wants("amazon-account") && process.platform === "win32") sources.push(stores.amazon(app).catch(() => null));
  // Background refresh only revisits explicitly enabled, account-bound sources.
  const files = only ? (wants("galaxy") ? [await stores.galaxy(app)] : [])
    : await stores.readLocal(app).catch(() => []);
  for (const file of files) if (file?.text) sources.push(stores.parseLibrary(file.text, file.name));
  const results = await Promise.allSettled(sources);
  return results.flatMap(r => r.status === "fulfilled" && r.value ? [r.value] : []);
}

function safeGame(raw, source) {
  if (typeof raw?.store !== "string" || !/^[\w .+-]{1,50}$/.test(raw.store) ||
      !/^[\w.-]{1,128}$/.test(raw.id || "") || typeof raw.title !== "string" || !raw.title.trim()) return;
  const game = { store:raw.store.trim(), id:String(raw.id), title:raw.title.trim().slice(0, 300) };
  if (!game.store) return;
  if (source === "playnite" && /^[\da-f-]{36}$/i.test(raw.playniteId || "")) game.playniteId = raw.playniteId;
  if (typeof raw.epicArtifact === "string" && raw.epicArtifact.length <= 386) game.epicArtifact = raw.epicArtifact;
  if (source === "steam-local" || source === "epic-reviewed") game.cached = true;
  return game;
}

// A library can be imported by several apps. Only merge store identifiers,
// never two similarly named games or a DLC and its base game.
function indexSources(libraries, model) {
  const entries = new Map(), byProduct = new Map();
  for (const { source, games, accountRef } of libraries) {
    if (!Array.isArray(games)) continue;
    const sync = accountRef && ["steam-local","galaxy"].includes(source) ? hash(source + ":" + accountRef) : null;
    for (const raw of games.slice(0, 10000)) {
      const game = safeGame(raw, source);
      if (!game) continue;
      const aliases = model.storeProductIds(game);
      const key = aliases.map(id => byProduct.get(id)).find(Boolean) || aliases[0];
      const previous = entries.get(key);
      if (!previous && entries.size >= 10000) break;
      const review = source === "epic-reviewed" || !!raw.review;
      const score = review ? 0 : game.cached ? 1 : sync ? 3 : 2;
      if (!previous || previous.score < score) entries.set(key, {key,game, review, sync, source, score});
      for (const alias of aliases) byProduct.set(alias, key);
    }
  }
  return { entries, byProduct };
}

function createLocalLibrary({ app, scope, model, discover = readSources, checkInstalls, ignoredIds = () => [] }) {
  let preview, sequence = 0, refreshing;
  const file = () => path.join(app.getPath("userData"), "library-" + hash(scope() || "guest") + ".json");
  function read(target) {
    try {
      if (fs.statSync(target).size > 16000000) throw Error();
      const data = JSON.parse(fs.readFileSync(target, "utf8"));
      if (Array.isArray(data.games) && Array.isArray(data.sync)) return data;
    } catch (error) {
      if (error.code === "ENOENT") return { games:[], sync:[] };
    }
    throw Error("Couldn’t read the local game list. Your previous list was kept.");
  }
  function write(target, data) {
    const text = JSON.stringify(data);
    if (Buffer.byteLength(text) > 16000000) throw Error("Local library is too large.");
    const temp = target + ".tmp";
    fs.writeFileSync(temp, text, {mode:0o600});
    fs.renameSync(temp, target);
  }
  const list = () => {
    const data = read(file());
    return { games:data.games, syncing:!!data.sync.length };
  };
  async function scan(installs, folder, ignored, keepStoreList=false) {
    const id = ++sequence, target = file();
    const prior = folder && keepStoreList && preview?.target===target ? preview.index : null;
    preview = null;
    const [result, libraries, api] = await Promise.all([installs, folder ? [] : discover(app), model()]);
    if (id !== sequence || target !== file()) throw Error("Scan changed. Scan again.");
    const data = read(target);
    const index = prior || indexSources(libraries, api);
    const {entries, byProduct} = index;
    const saved = new Set(data.games.flatMap(api.storeProductIds));
    const choices = new Map(), used = new Set(), sync = new Map();
    for (const [key, row] of entries) {
      if (row.sync && !row.review) sync.set(row.sync, row.source);
      if (api.storeProductIds(row.game).some(alias => saved.has(alias))) used.add(key);
    }
    for (const row of result.games) {
      const products = [row.slug,...(row.products || [])];
      const key = products.map(alias => byProduct.get(alias)).find(Boolean);
      if (key && !used.has(key)) {
        choices.set(row.slug, entries.get(key));
        row.autoSource = entries.get(key).review ? null : sync.get(entries.get(key).sync);
        used.add(key);
      } else if (!key) {
        // An installed manifest is still useful when the client has not yet
        // cached artwork. Keep its identity after uninstall, without a license claim.
        const product = products.find(p => /^custom-(steam|gog)-[1-9]\d{0,15}$/.test(p));
        if (product && !saved.has(product)) {
          const [,store,id] = product.split("-");
          const game = safeGame({store:store === "steam" ? "Steam" : "GOG", id, title:row.title}, "installed");
          if (game) choices.set(row.slug, {key:product, game:{...game,cached:true}});
        }
      }
    }
    for (const [key, row] of entries) {
      const slug = "local:" + key;
      if (used.has(key) || ignored.has(slug)) continue;
      choices.set(slug, row);
      result.games.push({slug,title:row.game.title,provider:row.game.store,uninstalled:true,
        products:api.storeProductIds(row.game),review:row.review,cached:!!row.game.cached,
        autoSource:row.review ? null : sync.get(row.sync)});
    }
    preview = {id, target, choices, sync, entries, index};
    return {...result, hasSaved:!!data.games.length, localScan:id, syncing:!!data.sync.length, canSync:!!sync.size};
  }
  function current(id) {
    return preview && preview.id === id && preview.target === file();
  }
  function save(id, selected, installed, auto) {
    if (!current(id)) throw Error("Your library changed. Scan again.");
    const { choices, target, entries, sync } = preview;
    const added = [], data = read(target), batch = crypto.randomUUID();
    const before = data.sync;
    const known = new Set(data.games.map(g => g.localKey));
    const enabled = new Map(data.sync.map(s => [s.ref,{...s}]));
    for (const slug of new Set(selected)) {
      const row = choices.get(slug);
      if (!row || (!slug.startsWith("local:") && !installed.has(slug))) continue;
      const key = row.key;
      if (!key || known.has(key)) continue;
      known.add(key);
      data.games.push({...row.game, localKey:key, batch, syncRef:auto && !row.review ? row.sync : null});
      if (slug.startsWith("local:")) added.push({slug,title:row.game.title});
      if (auto && row.sync && !row.review && !enabled.has(row.sync)) {
        enabled.set(row.sync, {ref:row.sync, source:sync.get(row.sync), seen:[]});
      }
    }
    if (data.games.at(-1)?.batch !== batch) return {added};
    // Never silently add an unchecked suggestion in a later hourly refresh.
    for (const watch of enabled.values()) {
      const seen = new Set(watch.seen);
      for (const [key,row] of entries) if (row.sync === watch.ref) seen.add(key);
      watch.seen = [...seen];
    }
    data.undo = {batch, before};
    data.sync = [...enabled.values()];
    write(target,data);
    return {added,batch};
  }
  function undo(batch) {
    const target = file(), data = read(target);
    if (!batch || data.undo?.batch !== batch) return 0;
    const count = data.games.length;
    data.games = data.games.filter(g => g.batch !== batch);
    data.sync = data.undo.before;
    delete data.undo;
    write(target,data);
    return count - data.games.length;
  }
  function stopSync() {
    const target = file(), data = read(target);
    data.sync = [];
    if (data.undo) data.undo.before = [];
    write(target,data);
  }
  async function refreshNow() {
    const target = file(), sync = read(target).sync;
    if (!sync.length) return false;
    const api = await model();
    const libraries = await discover(app,new Set(sync.map(s => s.source)));
    if (target !== file()) return false;
    const data = read(target), known = new Set(data.games.flatMap(api.storeProductIds));
    const watches = new Map(data.sync.map(s => [s.ref,new Set(s.seen)]));
    const hidden = new Set(ignoredIds());
    const active = new Set();
    let changed = false;
    for (const [key,row] of indexSources(libraries,api).entries) {
      const seen = watches.get(row.sync);
      if (!seen || row.review) continue;
      active.add(row.sync);
      if (seen.has(key) || known.has(key) || hidden.has("local:" + key) || hidden.has(key)) continue;
      data.games.push({...row.game,localKey:key,syncRef:row.sync});
      known.add(key);
      changed = true;
    }
    if (changed) write(target,data);
    if (checkInstalls && active.size) {
      const games = data.games.filter(game => active.has(game.syncRef));
      const urls = games.flatMap(game => api.ownedStoreActions(game).map(([,url]) => url));
      if (urls.length) await checkInstalls(urls);
    }
    return changed;
  }
  const refresh = () => refreshing ||= refreshNow().finally(() => { refreshing = null; });
  return {list, scan, save, undo, current, refresh, stopSync,
    offered:slug => preview?.target === file() && preview.choices.has(slug)};
}
module.exports = {createLocalLibrary, readSources, indexSources};
