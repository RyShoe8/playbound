import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { linkedVolume } from "./volumeLinks.js";
import { INSTALLATION_TARGETS, installationDependencies } from "./installationTargets.js";

const DAY = 24 * 3600_000;
const SLUG = /^[a-z0-9][a-z0-9-]{0,127}$/;
/** Game starts in the last two weeks that make a game popular. */
const POPULAR_STARTS = 3;
const POPULAR_WINDOW = 14 * DAY;
/** An event hold can cover a whole campaign, but never outlives a missed cancellation by long. */
const MAX_HOLD = 180 * DAY;
/** The website resends its list every ten minutes. Stop trusting one it no longer refreshes. */
const SCHEDULE_STALE = 2 * DAY;
const dataFile = /\.(vpk|pak|assets|resource|resources|bank|bundle|bsp|pck|ksh|wem|ogg|bik|usm|dds|upk|dat)$/i;

export const CACHE_TIER = Object.freeze({ ordinary: 0, popular: 1, subscriber: 2, protected: 3 });

// Published volumes use short names. Everything else is named after its game.
const VOLUME_GAMES = Object.freeze({
  aniv: "aneurism-iv", battlefield: "battlefield-1942-anthology", corekeeper: "core-keeper", cs2: "counter-strike-2",
  css: "counter-strike-source", cwr: "arma-cold-war-assault-remastered", deusex: "deus-ex", dst: "dont-starve-together",
  etlegacy: "wolfenstein-enemy-territory", goldeneye: "goldeneye-source", hurry: "hurry-curry",
  jk2: "star-wars-jedi-knight-ii", openfortress: "open-fortress", rimworld: "rimworld-together", rvgl: "re-volt-rvgl",
  ss14: "space-station-14", stk: "supertuxkart", tf2: "team-fortress-2", warzone: "warzone-2100",
});

/** The game a published volume belongs to, or null for engines and other parts. */
export function volumeGame(name) {
  const stem = name.match(/^playbound-isolated-([a-z0-9-]+?)-(?:data|python)(?:-[a-z0-9]+)?$/)?.[1];
  return stem ? (Object.hasOwn(VOLUME_GAMES, stem) ? VOLUME_GAMES[stem] : stem) : null;
}

/** Every name a game's shared files can be recorded under. */
function demandKeys(slug) {
  return new Set([slug, ...installationDependencies(slug)]);
}

/**
 * Decides which game files stay on this machine.
 *
 * It records real demand (room starts, subscriber servers, events) and ranks
 * installations by it. pb-rogly-master-cache does the releasing, because it
 * can see the disk and both kinds of cached files.
 */
export function createInstallationCache({ stateDir, runningSlugs = () => [], now = Date.now,
  campaignRooms = process.env.PLAYBOUND_CAMPAIGN_ROOMS === "1" }) {
  const filename = path.join(stateDir, "cache-demand.json");
  const needs = new Map();
  let state = { version: 1, games: {}, holds: [], subscribers: [], scheduleAt: 0 };
  try {
    const saved = JSON.parse(fs.readFileSync(filename, "utf8"));
    if (saved.version === 1 && saved.games && Array.isArray(saved.holds) && Array.isArray(saved.subscribers)) state = { ...state, ...saved };
  } catch (error) {
    // Demand is a hint. Losing it must never stop servers from starting.
    if (error.code !== "ENOENT") console.warn("Game file demand history was unreadable and has been reset");
  }

  function save() {
    const temp = `${filename}.${process.pid}.${randomUUID()}.tmp`;
    try {
      fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(temp, JSON.stringify(state), { mode: 0o600 });
      fs.renameSync(temp, filename);
    } catch {
      console.warn("Game file demand history could not be saved");
      fs.rmSync(temp, { force: true });
    }
  }

  function touch(slug, started) {
    let changed = false;
    for (const key of demandKeys(slug)) {
      const game = Object.hasOwn(state.games, key) ? state.games[key] : (state.games[key] = { lastUsedAt: 0, starts: [] });
      if (started) {
        game.starts = [...game.starts, now()].filter(at => at > now() - POPULAR_WINDOW).slice(-50);
        changed = true;
      }
      // Running rooms refresh this every minute; write it at most every ten.
      if (started || now() - game.lastUsedAt > 10 * 60_000) { game.lastUsedAt = now(); changed = true; }
    }
    return changed;
  }

  function used(slug) {
    if (SLUG.test(slug || "") && touch(slug, true)) save();
  }

  function activeHolds() {
    return state.holds.filter(hold => hold.until > now() &&
      (hold.source !== "schedule" || now() - state.scheduleAt < SCHEDULE_STALE));
  }

  function cleanHold(row, source) {
    const until = Number(row?.until);
    if (!SLUG.test(row?.slug || "") || !Number.isFinite(until) || until <= now()) return null;
    return { slug: row.slug, until: Math.min(until, now() + MAX_HOLD), source };
  }

  /** Replace everything the website scheduled. A cancelled event simply stops being listed. */
  function setSchedule({ holds = [], subscribers = [] }) {
    if (!Array.isArray(holds) || !Array.isArray(subscribers)) throw Error("Invalid cache schedule");
    const scheduled = holds.slice(0, 500).map(row => cleanHold(row, "schedule")).filter(Boolean);
    state.holds = [...state.holds.filter(hold => hold.source === "party" && hold.until > now()), ...scheduled];
    state.subscribers = [...new Set(subscribers.filter(slug => typeof slug === "string" && SLUG.test(slug)))].slice(0, 500);
    state.scheduleAt = now();
    save();
    return [...new Set(scheduled.map(hold => hold.slug))];
  }

  /** A party holds one game. Picking another lets go of the first. */
  function hold(slug, partyId, minutes) {
    const row = cleanHold({ slug, until: now() + minutes * 60_000 }, "party");
    if (!row || !/^[a-zA-Z0-9_-]{1,80}$/.test(partyId || "")) throw Error("Invalid party game");
    state.holds = [...state.holds.filter(old => old.until > now() && old.partyId !== partyId), { ...row, partyId }];
    save();
  }

  function ranking() {
    const expand = slugs => new Set([...slugs].flatMap(slug => [...demandKeys(slug)]));
    const busy = expand(runningSlugs());
    const held = expand(activeHolds().map(row => row.slug));
    const subscribers = expand(now() - state.scheduleAt < SCHEDULE_STALE ? state.subscribers : []);
    return key => {
      const game = Object.hasOwn(state.games, key) ? state.games[key] : { lastUsedAt: 0, starts: [] };
      const starts = game.starts.filter(at => at > now() - POPULAR_WINDOW).length;
      const tier = busy.has(key) || held.has(key) ? CACHE_TIER.protected
        : subscribers.has(key) ? CACHE_TIER.subscriber
        : starts >= POPULAR_STARTS ? CACHE_TIER.popular : CACHE_TIER.ordinary;
      return { tier, lastUsedAt: game.lastUsedAt };
    };
  }

  /** Everything the root cleaner needs to choose what to release. */
  function report(items) {
    let changed = false;
    for (const slug of new Set(runningSlugs())) changed = touch(slug, false) || changed;
    if (changed) save();
    const rank = ranking();
    const keys = new Set([...Object.keys(state.games), ...state.subscribers, ...activeHolds().map(row => row.slug)]
      .flatMap(slug => [...demandKeys(slug)]));
    return {
      needBytes: Math.max(0, ...needs.values()),
      volumeGames: VOLUME_GAMES,
      games: Object.fromEntries([...keys].map(key => [key, rank(key)])),
      items: items.map(item => {
        const { tier, lastUsedAt } = rank(item.key);
        // Campaign readiness checks the installed build before a party can
        // request a restore. Mindustry is a single cached JAR. The other
        // games have separate layouts and can still release duplicate masters.
        const required = campaignRooms && (item.key === "mindustry"
          ? item.request.action === "evict-cached-master"
          : item.request.action === "evict-layout-assets" &&
            ["openra", "wolfenstein-enemy-territory", "factorio"].includes(item.key));
        // Files that arrived before demand was recorded still have an age.
        return { ...item, tier: required ? CACHE_TIER.protected : tier, lastUsedAt: Math.max(lastUsedAt, item.changedAt) };
      }),
    };
  }

  /**
   * Wait for the cleaner when an incoming restore does not fit. If it cannot
   * free enough, return anyway: the restore reports the shortage itself.
   */
  async function makeRoom(bytes, { free, timeout = 10 * 60_000, wait = ms => new Promise(done => setTimeout(done, ms)) }) {
    const needed = bytes + 1024 ** 3;
    if (!bytes || free() >= needed) return;
    const id = randomUUID(), deadline = now() + timeout;
    needs.set(id, needed);
    try { while (free() < needed && now() < deadline) await wait(3000); }
    finally { needs.delete(id); }
  }

  return { used, setSchedule, hold, report, makeRoom, holds: activeHolds };
}

/** Local installations that hold files the archive can give back. Reads names and dates only. */
export function releasableInstallations(games, {
  registry = "/etc/playbound-server-masters", receipts = "/var/lib/playbound-steam-master-files", layouts = "/etc/playbound-master-layouts",
} = {}) {
  const items = [];
  const records = directory => fs.existsSync(directory) ? fs.readdirSync(directory).filter(name => name.endsWith(".json")) : [];
  const read = (directory, name) => { try { return JSON.parse(fs.readFileSync(path.join(directory, name), "utf8")); } catch { return null; } };
  for (const name of records(registry)) {
    const record = read(registry, name);
    if (!Object.hasOwn(INSTALLATION_TARGETS, record?.slug || "") || typeof record.relative !== "string" || linkedVolume(games, record.slug)) continue;
    const stat = fs.lstatSync(path.join(games, record.slug, record.relative), { throwIfNoEntry: false });
    if (stat?.isFile()) items.push({ key: record.slug, changedAt: stat.ctimeMs, request: { action: "evict-cached-master", key: record.slug } });
  }
  for (const name of records(receipts)) {
    const folder = name.slice(0, -5);
    const backup = folder.match(/^\.pb-rollback-([a-z0-9-]+)-([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/);
    const key = backup?.[1] || folder;
    const dir = path.join(games, folder);
    if (!Object.hasOwn(INSTALLATION_TARGETS, key) || linkedVolume(games, folder) || !fs.existsSync(dir) || fs.existsSync(path.join(dir, ".pb-rogly-depot.json"))) continue;
    const assets = read(receipts, name)?.files?.filter(row => dataFile.test(row.path));
    const stat = assets?.length ? fs.lstatSync(path.join(dir, assets[0].path), { throwIfNoEntry: false }) : null;
    if (stat?.isFile()) items.push({ key, changedAt: stat.ctimeMs, request: { action: "evict-depot-assets", key, rollbackId: backup?.[2] } });
  }
  for (const name of records(layouts)) {
    const key = name.slice(0, -5), dir = path.join(games, key);
    if (!/^[a-z0-9-]+$/.test(key) || linkedVolume(games, key) || !fs.existsSync(dir) || fs.existsSync(path.join(dir, ".pb-rogly-layout.json"))) continue;
    const first = read(layouts, name)?.files?.[0];
    const stat = first && fs.lstatSync(path.join(dir, first.path), { throwIfNoEntry: false });
    if (stat?.isFile()) items.push({ key, changedAt: stat.ctimeMs, request: { action: "evict-layout-assets", key } });
  }
  return items;
}

/** One background restore at a time, so preloading never competes with itself or a player's start. */
export function createPreloader({ warm, isCold, isWanted = () => true }) {
  const queued = new Set();
  const results = new Map();
  let chain = Promise.resolve();
  function add(slugs) {
    for (const slug of slugs) {
      if (queued.has(slug) || !isCold(slug)) continue;
      queued.add(slug);
      results.set(slug, { status: "waiting", at: Date.now() });
      chain = chain.then(async () => {
        // The party may have picked something else while this was waiting.
        if (!isWanted(slug)) { queued.delete(slug); results.delete(slug); return; }
        results.set(slug, { status: "restoring", at: Date.now() });
        try {
          await warm(slug);
          results.set(slug, { status: "ready", at: Date.now() });
        } catch (error) {
          console.warn(`[cache] preload ${slug} failed: ${error instanceof Error ? error.message : "unknown error"}`);
          results.set(slug, { status: "failed", at: Date.now() });
        } finally { queued.delete(slug); }
      });
    }
    return chain;
  }
  return { add, status: () => Object.fromEntries(results) };
}
