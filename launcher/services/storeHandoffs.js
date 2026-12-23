"use strict";

// Store clients retain their own credentials, download settings and installers.
// Persist only product identifiers so restarting PlayBound can resume detection
// without ever reopening a store or replaying a remote command.
const { createHash } = require("node:crypto");
const owner = token => createHash("sha256").update("store-watch:" + token).digest("hex");
const DAY = 24 * 60 * 60 * 1000;
function product(url) {
  const steam = /^steam:\/\/install\/([1-9]\d{0,15})$/.exec(url);
  if (steam) return {store:"steam",id:steam[1]};
  const gog = /^goggalaxy:\/\/openGameView\/([1-9]\d{0,15})$/.exec(url);
  if (gog) return {store:"gog",id:gog[1]};
  const epic = /^com\.epicgames\.launcher:\/\/apps\/([\w.-]{1,128})%3A([\w.-]{1,128})%3A([\w.-]{1,128})\?action=installer$/.exec(url);
  if (epic) return {store:"epic",id:epic[3],namespace:epic[1],item:epic[2]};
  return null;
}
function matches(watch, candidate) {
  if (watch.store === "steam") return candidate.steamId === watch.id;
  if (watch.store === "gog") return candidate.slug === "custom-gog-" + watch.id;
  return watch.store === "epic" && candidate.storeId === watch.id &&
    candidate.storeItemId === watch.item && candidate.storeNamespace === watch.namespace;
}
function createHandoffs({loadSettings, saveSettings, open, scan, accept, now = Date.now}) {
  const inflight = new Map();
  let checking = false;
  function pending(settings, hash) {
    return (settings.storeWatches || []).filter(w => w.owner === hash && w.expires > now());
  }
  async function start(url) {
    const game = product(url);
    const settings = loadSettings();
    const token = settings.launcherToken;
    if (!token || !game) throw Error("Sign in and choose an available store copy.");
    const hash = owner(token);
    const key = hash + ":" + game.store + ":" + game.id;
    if (inflight.has(key)) return inflight.get(key);
    const existing = pending(settings,hash).find(w => w.key === key);
    if (existing && existing.started > now()-30000) return true;
    const task = (async () => {
      const opened = await open(url,{skipUtm:true});
      const current = loadSettings();
      if (!opened || current.launcherToken !== token) return false;
      const others = pending(current,hash).filter(w => w.key !== key);
      saveSettings({...current,storeWatches:[...others.slice(-49),
        {...game,key,owner:hash,started:now(),expires:now()+DAY}]});
      return true;
    })();
    inflight.set(key,task);
    try { return await task; } finally { inflight.delete(key); }
  }
  async function check() {
    if (checking) return;
    const settings = loadSettings();
    if (!settings.storeWatches?.length) return;
    const token = settings.launcherToken;
    const hash = token && owner(token);
    const watches = token ? pending(settings,hash) : [];
    if (watches.length !== settings.storeWatches.length) saveSettings({...settings,storeWatches:watches});
    if (!watches.length) return;
    checking = true;
    try {
      const done = new Set();
      for (const store of new Set(watches.map(w => w.store))) {
        const wanted = watches.filter(w => w.store === store);
        const candidates = await scan(store,wanted.map(w => w.id)).catch(()=>[]);
        for (const watch of wanted) {
          const match = candidates.find(c => matches(watch,c));
          if (!match) continue;
          const current = () => loadSettings().launcherToken === token;
          if (!current()) return;
          if (await accept(match,watch,current)) done.add(watch);
        }
      }
      const latest = loadSettings();
      if (done.size && latest.launcherToken === token) {
        const keep = pending(latest,hash).filter(w=>![...done].some(d=>d.key===w.key&&d.started===w.started));
        saveSettings({...latest,storeWatches:keep});
      }
    } finally { checking = false; }
  }
  // A read-only match against store manifests. Return product IDs only and
  // re-check the manifest on an explicit Add click before saving any path.
  async function find(games, save = false) {
    const token = loadSettings().launcherToken;
    if (!token) return [];
    const current = () => loadSettings().launcherToken === token;
    const found = new Set();
    const groups = new Map();
    for (const url of games) {
      const game = product(url);
      if (!game) continue;
      if (!groups.has(game.store)) groups.set(game.store,new Map());
      groups.get(game.store).set(game.id,game);
    }
    for (const [store,wanted] of groups) {
      const candidates = await scan(store,[...wanted.keys()]).catch(()=>[]);
      if (!current()) return [];
      for (const row of candidates) {
        const id = store==="steam" ? row.steamId : store==="gog" ? row.slug.slice("custom-gog-".length) : row.storeId;
        const game = wanted.get(id);
        if (!game || !matches(game,row)) continue;
        if (save && (!current() || !await accept(row,game,current))) continue;
        found.add("custom-"+store+"-"+id);
      }
    }
    return current() ? [...found] : [];
  }
  return { start, check, find };
}
module.exports = { createHandoffs };
