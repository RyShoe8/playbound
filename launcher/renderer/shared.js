import { uiIcon } from "./uiIcons.js";
import { partyStore } from "./partyStore.js";
/** Shared launcher UI state and helpers. Live bindings via the `state` object. */

import {
  accessPriceLabel,
  filterByDiscovery as filterByDiscoveryMode,
  filterGamesByPrice,
  formatCents,
  fromPriceBySlugFromCatalog,
  parseDiscoveryMode,
  parsePriceFilter,
  requiresGamePriceLine,
  saleBadgeHtml,
  saleSuffixHtml,
  scopeCatalogLiveStats,
  tierBySlugFromCatalog,
} from "./discovery.js";

export {
  accessPriceLabel,
  filterGamesByPrice,
  formatCents,
  parseDiscoveryMode,
  parsePriceFilter,
  requiresGamePriceLine,
  saleBadgeHtml,
  saleSuffixHtml,
};

export const DISCORD_INVITE = "https://discord.gg/yc7WdxATar";
export const PODIUM_MEDALS = ["medal1", "medal2", "medal3"].map((name) => uiIcon(name));
export const OPENCIV3_DATA_HINT =
  "OpenCiv3 runs standalone with placeholder art. Optional: install Civilization III Complete (Steam/GOG) for original graphics — it auto-detects common installs.";

export const GAMES_FAMILY_VIEWS = new Set([
  "games",
  "mods",
  "editions",
  "gameDetail",
  "modDetail",
  "editionDetail",
]);

export const state = {
  // Compatibility read for other views; Friends owns writes through the store.
  get _activeParty() { return partyStore.current; },
  currentView: "home",
  accountState: { connected: false },
  deepLinkCtx: null,
  /** After installing from the party panel, return to Friends when the install finishes. */
  returnToFriendsParty: false,
  /** Slug we expect to finish installing before returning to the party. */
  partyInstallReturnSlug: null,
  currentDetailSlug: null,
  /** Editions on the game in context — drives whether the Editions nav shows. */
  currentDetailEditionCount: 0,
  currentModDetailSlug: null,
  currentEventDetailId: null,
  detailReturnView: "games",
  modDetailActiveTab: "overview",
  detailActiveTab: "overview",
  updateStatus: { phase: "idle" },
  /*
   * The chord that opens the in-game overlay, read once at boot so any view
   * can name it without an await mid-render. Defaults to the same accelerator
   * main.js falls back to, so a failed read still tells the player something
   * true.
   */
  overlayShortcut: "CommandOrControl+P",
  gamesFilters: {
    query: "",
    genre: "",
    /* Selected tag names. Empty means no tag filter. */
    tags: [],
    /* The tag row starts closed — tags are a long tail beside a dozen genres. */
    tagsOpen: false,
    /* Selected feature names, filtered the same way and kept separate from tags. */
    features: [],
    featuresOpen: false,
    multiplayerOnly: false,
    /** Only games with someone in them right now, per the live snapshot. */
    hasPlayersOnly: false,
    sort: "name",
    price: "any",
  },
  searchQuery: "",
  searchFilters: {
    q: "",
    genres: [],
    tags: [],
    platforms: [],
    features: [],
    sort: "relevance",
    sortDir: "asc",
    price: "any",
  },
  liveExtraStats: {
    openParties: 0,
    lookingToParty: 0,
  },
  compatibilityFilter: "compatible",
  discoveryMode: "ALL",
  currentEditionDetail: null,
  catalogCache: [],
  recentCache: [],
  _liveStatsPromise: null,
  _liveStatsTime: 0,
  _liveStatsLastGood: null,
  serversState: {
    selectedSlug: null,
    selectedModSlug: "",
    search: "",
    pingById: {},
    installedOnly: false,
    withPlayersOnly: (() => {
      try {
        const v = localStorage.getItem("playbound_servers_with_players");
        if (v === null) return true;
        return v === "true";
      } catch {
        return true;
      }
    })(),
    sort: "players",
    sortDir: "desc",
  },
  multiplayerState: {
    activeTab: "overview",
    gameSearch: "",
    filterType: "all",
    ltpDrawerOpen: false,
    createPartyOpen: false,
    ltpActive: false,
    ltpSelectedSlugs: [],
    selectedGameForParty: "",
  },
  SERVER_SORT_DEFAULT_DIR: {
    name: "asc",
    players: "desc",
    map: "asc",
    location: "asc",
    ping: "desc",
  },
  _modsCatalog: [],
  _supportedServerGames: [],
  _installedGameSlugs: new Set(),
  _installedModsList: [],
  _activeGameSession: null,
  _addFriendsMode: "username",
  _addFriendsSent: {},
  statusAction: null,
  /** Back-button history. Entries are {key, view, params, scrollTop}, most recent last. */
  navStack: [],
  /** view+params of whatever is on screen right now, for the next push onto navStack. */
  currentViewParams: {},
};

/**
 * What a game calls its add-ons in the UI. Visual Pinball X lists tables, not
 * mods; everything underneath (install, Play, updates) is the same mod system.
 * Mirrors platform/src/lib/modNoun.ts.
 */
const MOD_NOUNS = { "visual-pinball-x": "Tables" };
export function modsLabel(gameSlug) {
  return MOD_NOUNS[gameSlug] || "Mods";
}

export function shouldReturnToFriendsAfterPartyInstall(slug, ctx = state.deepLinkCtx) {
  const wantsReturn = state.returnToFriendsParty || ctx?.returnView === "friends";
  if (!wantsReturn || !slug) return false;
  const waiting = state.partyInstallReturnSlug;
  if (waiting && waiting !== slug) return false;
  return true;
}

export function clearPartyInstallReturn() {
  state.returnToFriendsParty = false;
  state.partyInstallReturnSlug = null;
}

/** Cross-module function registry — assigned from boot / view modules at runtime. */
export const api = {};

export const views = {};

export const CACHE_TTL = {
  mods: 60_000,
  gear: 60_000,
  events: 30_000,
  eventDetail: 60_000,
  friends: 15_000,
  installed: 8_000,
  installedMods: 8_000,
  cloudLibrary: 30_000,
  gameDetail: 90_000,
  modDetail: 90_000,
  editions: 60_000,
  freeOffers: 120_000,
  /*
   * Longer than freeOffers because the payload is bigger and changes less: a
   * store giveaway can appear at any hour, but the discounted half only moves
   * when the offer-prices cron runs. The endpoint itself is cached for 60s at
   * the edge, so this is the second layer, not the only one.
   */
  deals: 180_000,
  liveStatsGame: 30_000,
  liveStatsEdition: 30_000,
  catalogLiveStats: 15 * 60_000,
  multiplayerActivity: 20_000,
};

/*
 * Request memoisation lives in cache.js. Imported and re-exported, not
 * forwarded with `export … from`: this file calls cacheInvoke itself in four
 * places, and a bare re-export forwards the name to importers without binding
 * it locally, so those calls become undefined references.
 */
import { cacheInvalidate, cacheInvoke, cachePeek, cachePut } from "./cache.js";

export { cacheInvalidate, cacheInvoke, cachePeek, cachePut };

export function prefetchGameDetail(slug) {
  if (!slug || !window.playbound?.getGameDetail) return;
  void cacheInvoke(`game:${slug}`, CACHE_TTL.gameDetail, () => window.playbound.getGameDetail(slug));
  if (window.playbound.getEditions) {
    void cacheInvoke(`editions:${slug}`, CACHE_TTL.editions, () =>
      window.playbound.getEditions(slug)
    ).catch(() => null);
  }
}

export function prefetchModDetail(slug) {
  if (!slug || !window.playbound?.getModDetail) return;
  void cacheInvoke(`mod:${slug}`, CACHE_TTL.modDetail, () => window.playbound.getModDetail(slug));
}

export function prefetchEventDetail(id) {
  if (!id || !window.playbound?.getEventDetail) return;
  void cacheInvoke(`event:${id}`, CACHE_TTL.eventDetail, () => window.playbound.getEventDetail(id));
}

export function markViewReady(el, token = "1") {
  if (el) el.dataset.ready = String(token);
}

export function isViewReady(el, token = "1") {
  return Boolean(el) && el.dataset.ready === String(token);
}

export function markViewDirty(...els) {
  for (const el of els) {
    if (el) el.dataset.ready = "";
  }
}

export function bindViews() {
  views.home = document.getElementById("view-home");
  views.games = document.getElementById("view-games");
  views.search = document.getElementById("view-search");
  views.editions = document.getElementById("view-editions");
  views.mods = document.getElementById("view-mods");
  views.multiplayer = document.getElementById("view-multiplayer");
  views.servers = document.getElementById("view-servers");
  views.events = document.getElementById("view-events");
  views.friends = document.getElementById("view-friends");
  views.deals = document.getElementById("view-deals");
  views.gear = document.getElementById("view-gear");
  views.library = document.getElementById("view-library");
  views.couch = document.getElementById("view-couch");
  views.settings = document.getElementById("view-settings");
  views.multiPass = document.getElementById("view-multi-pass");
  views.myServers = document.getElementById("view-my-servers");
  views.developer = document.getElementById("view-developer");
  views.gameDetail = document.getElementById("view-game-detail");
  views.modDetail = document.getElementById("view-mod-detail");
  views.editionDetail = document.getElementById("view-edition-detail");
  views.deepLink = document.getElementById("view-deep-link");
  views.eventDetail = document.getElementById("view-event-detail");
  views.gearDetail = document.getElementById("view-gear-detail");
}

export function setCatalogCache(list) {
  state.catalogCache = Array.isArray(list) ? list : [];
}

export function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function gamePlayHintHtml(slug) {
  if (slug === "openciv3") {
    return `<p class="view-sub" style="margin:8px 0 0;max-width:36rem;flex-basis:100%">${escapeHtml(OPENCIV3_DATA_HINT)}</p>`;
  }
  return "";
}

export function normalizePlatform(value) {
  const t = String(value || "")
    .trim()
    .toLowerCase();
  if (t === "browser" || t === "web") return "web";
  if (t === "mac os" || t === "macos" || t === "osx" || t === "mac") return "macos";
  if (t === "iphone" || t === "ipad") return "ios";
  return t;
}

export function selectExecutableLabel() {
  try {
    return window.playbound.platform.selectExecutableLabel?.() || "Select .exe";
  } catch {
    return "Select .exe";
  }
}

export function executableNoun() {
  try {
    return window.playbound.platform.executableLabel?.() || ".exe";
  } catch {
    return ".exe";
  }
}

export function isMacOS() {
  try {
    return window.playbound.platform.getOS() === "macos";
  } catch {
    return false;
  }
}

export function desktopPlatformAllowedSet() {
  const currentOS = window.playbound.platform.getOS();
  return currentOS === "macos"
    ? new Set(["macos", "web", "browser"])
    : new Set(["windows", "macos", "linux", "web"]);
}

function isMobileOnlyPlatforms(platforms) {
  const normalized = (platforms || []).map(normalizePlatform).filter(Boolean);
  if (normalized.length === 0) return false;
  return normalized.every((p) => p === "android" || p === "ios");
}

export function isGameDesktopCompatible(game) {
  if (game?.browserPlayable) return true;

  const currentOS = window.playbound.platform.getOS();
  const platforms = (game?.platforms || []).map(normalizePlatform).filter(Boolean);
  if (currentOS !== "macos" && game?.steamDeck && !isMobileOnlyPlatforms(game.platforms)) {
    return true;
  }

  if (platforms.length === 0) return true;

  const allowed = desktopPlatformAllowedSet();
  return platforms.some((p) => allowed.has(p));
}

export function isEditionDesktopCompatible(edition, game) {
  if (!edition) return false;
  if (edition.slug === "gemini-gold-unix") return false;
  const parent = game || {
    platforms: edition?.platforms,
    browserPlayable: edition?.browserPlayable,
    steamDeck: edition?.steamDeck,
  };
  if (parent && !isGameDesktopCompatible(parent)) return false;
  let platforms = (edition?.platforms || []).map(normalizePlatform).filter(Boolean);
  if (platforms.length === 0) {
    const text = [
      edition.name || "",
      edition.editionName || "",
      edition.shortDescription || "",
      ...(Array.isArray(edition.tags) ? edition.tags : []),
      ...(Array.isArray(edition.features) ? edition.features : []),
    ].join(" ").toLowerCase();

    const mentionsMac = /macos|mac\b|apple|osx/i.test(text);
    const mentionsLinux = /linux|unix/i.test(text);
    const mentionsWin = /windows|win32|pc\b/i.test(text);

    if ((mentionsMac || mentionsLinux) && !mentionsWin) {
      platforms = [mentionsMac && "macos", mentionsLinux && "linux"].filter(Boolean);
    }
  }
  if (platforms.length === 0) return true;
  const allowed = desktopPlatformAllowedSet();
  return platforms.some((p) => allowed.has(p));
}

/**
 * Strips the synthesized "Official" row a master-copy game gets when it has
 * no real edition data — id "virtual:<slug>" — so it never shows up as a
 * second edition next to a real one (CorsixTH, etc.) in a picker or gates
 * "pick an edition" flows for a game that only actually has one. The
 * website never treats it as a peer edition; it only drives the separate
 * purchase CTA. `getEditions()` callers should filter through this before
 * using length/defaults/rendering a grid.
 */
export function hasEditionDetail(ed) {
  const slug = ed?.editionSlug || ed?.slug;
  return Boolean(slug && !ed.virtual && !String(ed.editionId || ed.id || "").startsWith("virtual:") &&
    slug !== "official" && !(slug === "default" && (ed.editionType || ed.type) === "official"));
}

export function filterRealEditions(editions) {
  return (Array.isArray(editions) ? editions : []).filter(hasEditionDetail);
}

export function sortEditionsByCompatibility(editions, game) {
  return editions
    .map((edition, index) => ({ edition, index }))
    .sort((a, b) => {
      const ac = isEditionDesktopCompatible(a.edition, game) ? 0 : 1;
      const bc = isEditionDesktopCompatible(b.edition, game) ? 0 : 1;
      if (ac !== bc) return ac - bc;
      return a.index - b.index;
    })
    .map((row) => row.edition);
}

export function isModDesktopCompatible(mod) {
  const platforms = (mod?.platforms || []).map(normalizePlatform).filter(Boolean);
  if (platforms.length > 0) {
    const allowed = desktopPlatformAllowedSet();
    if (!platforms.some((p) => allowed.has(p))) return false;
  }
  const catalog = state.catalogCache;
  const games = Array.isArray(catalog) ? catalog : catalog?.games || [];
  const game = games.find((g) => g.slug === mod?.baseGameSlug);
  if (game) return isGameDesktopCompatible(game);
  return true;
}

export function filterByCompatibility(list) {
  if (state.compatibilityFilter !== "compatible") return list;
  return list.filter(isGameDesktopCompatible);
}

export function catalogTierBySlug() {
  return tierBySlugFromCatalog(state.catalogCache);
}

export function catalogPriceBySlug() {
  return fromPriceBySlugFromCatalog(state.catalogCache);
}

/** Games (and anything with accessTier / slug) under the current Discover mode. */
export function filterByDiscovery(list, slugOf = (item) => item?.slug) {
  return filterByDiscoveryMode(list, state.discoveryMode, slugOf, catalogTierBySlug());
}

/** Compatibility, then FREE vs ALL. Library of installed games does not use this. */
export function filterCatalogGames(list) {
  return filterByDiscovery(filterByCompatibility(list));
}

export function filterRelatedByDiscovery(list, slugOf) {
  return filterByDiscovery(list, slugOf);
}

/** slug → playingNow, from the catalog-wide snapshot's byGame rows. */
export function playingNowBySlug(raw) {
  const map = new Map();
  for (const row of Array.isArray(raw?.byGame) ? raw.byGame : []) {
    if (row?.slug && typeof row.playingNow === "number") {
      map.set(row.slug, row.playingNow);
      for (const [edition, count] of Object.entries(row.editionPlayers || {})) {
        if (Number.isSafeInteger(count) && count > 0) map.set(row.slug + "/editions/" + edition, count);
      }
    }
  }
  return map;
}

/**
 * One shared player-count snapshot for a whole view.
 *
 * The site reads these from `getCatalogLiveStats()`, a 15-minute
 * `unstable_cache`, so every viewer sees the same numbers from a single
 * computation. Asking per card would be a request per card for values that are
 * identical anyway, so this fetches the catalog-wide payload once and reuses
 * the existing 15-minute renderer cache — the same key the home view fills.
 */
export async function loadPlayingNowBySlug() {
  try {
    const raw = await cacheInvoke("catalogLiveStats", CACHE_TTL.catalogLiveStats, () =>
      window.playbound.getLiveStats?.() ?? Promise.resolve(null)
    );
    return playingNowBySlug(raw);
  } catch {
    return new Map();
  }
}

export function syncCompatRadios() {
  document.querySelectorAll('input[name="compat-filter"]').forEach((input) => {
    input.checked = input.value === state.compatibilityFilter;
  });
}

export function applyCompatibilitySetting(settings) {
  if (settings?.compatibilityFilter === "all" || settings?.compatibilityFilter === "compatible") {
    state.compatibilityFilter = settings.compatibilityFilter;
  }
  syncCompatRadios();
}

export function syncDiscoveryControls() {
  document.querySelectorAll('input[name="discovery-filter"]').forEach((input) => {
    input.checked = input.value === state.discoveryMode;
  });
  document.querySelectorAll("[data-discovery-mode]").forEach((btn) => {
    const selected = btn.dataset.discoveryMode === state.discoveryMode;
    btn.setAttribute("aria-checked", selected ? "true" : "false");
    btn.classList.toggle("is-selected", selected);
  });
  const caption = document.getElementById("home-discovery-caption");
  if (caption) {
    caption.textContent =
      state.discoveryMode === "FREE"
        ? "Only show me games I can play without spending anything."
        : "Show me every PlayBound-approved game, free and paid.";
  }
}

export function applyDiscoverySetting(settings) {
  state.discoveryMode = parseDiscoveryMode(settings?.discoveryMode);
  syncDiscoveryControls();
}

export async function loadCompatibilitySetting() {
  try {
    const s = await window.playbound.getSettings();
    applyCompatibilitySetting(s);
    applyDiscoverySetting(s);
  } catch {
    /* ignore */
  }
}

function repaintFilteredViews({ includeLibrary = false } = {}) {
  if (state.currentView === "home") api.paintHomeGrids?.(state.catalogCache, state.recentCache);
  else if (["games", "editions"].includes(state.currentView)) api.paintGamesGrid?.();
  else if (state.currentView === "mods") api.paintModsGrid?.();
  else if (state.currentView === "search") api.paintSearchResults?.(state.catalogCache);
  else if (state.currentView === "events") {
    markViewDirty(views.events);
    api.renderEventsView?.();
  } else if (state.currentView === "multiplayer") {
    markViewDirty(views.multiplayer);
    api.renderMultiplayerView?.();
  } else if (state.currentView === "servers") {
    markViewDirty(views.servers);
    api.renderServersView?.();
  } else if (state.currentView === "editions") {
    markViewDirty(views.editions);
    api.renderEditionsView?.();
  } else if (state.currentView === "friends") {
    markViewDirty(views.friends);
    api.renderFriendsView?.();
  } else if (includeLibrary && state.currentView === "library") {
    markViewDirty(views.library);
    api.renderLibraryView?.();
  }
}

export async function setCompatibilityFilter(mode) {
  if (mode !== "compatible" && mode !== "all") return;
  state.compatibilityFilter = mode;
  syncCompatRadios();
  // Repaint first: the filter is local state, and the click should answer
  // immediately rather than after a settings round trip to the main process.
  repaintFilteredViews({ includeLibrary: true });
  try {
    await window.playbound.saveSettings({ compatibilityFilter: mode });
  } catch {
    /* ignore */
  }
}

export async function setDiscoveryMode(mode) {
  const next = parseDiscoveryMode(mode);
  state.discoveryMode = next;
  syncDiscoveryControls();
  repaintFilteredViews();
  try {
    await window.playbound.saveSettings({ discoveryMode: next });
  } catch {
    /* ignore */
  }
}

export function formatStatNumber(n) {
  const v = Number(n) || 0;
  return v.toLocaleString();
}

/**
 * Catalog-wide multiplayer activity, for the top of the home view.
 *
 * Replaces the old catalog stats card, which counted games, mods and editions —
 * facts about the database rather than anything a player can act on. Every
 * figure here is about whether there are people to play with right now, and
 * each one is a link to the place you would go about it.
 *
 * `extra` carries the counts that live outside the catalog snapshot: open
 * parties, players looking, and friends online.
 */
export function buildMultiplayerStatsHtml(live, extra = {}) {
  const usable = live && live.ok !== false && typeof live.gameCount === "number";
  if (!usable) {
    return `<aside class="mp-stats-card"><p class="view-sub" style="margin:0">Live activity unavailable.</p></aside>`;
  }
  const scoped = scopeCatalogLiveStats(live, state.discoveryMode, catalogTierBySlug());
  const byGame = Array.isArray(scoped.byGame) ? scoped.byGame : [];
  const liveGames = byGame.filter((g) => Number(g.playingNow) > 0);
  const busiest = [...liveGames].sort((a, b) => b.playingNow - a.playingNow).slice(0, 3);

  const openParties = extra.openParties ?? state.liveExtraStats?.openParties ?? 0;
  const lookingToParty = extra.lookingToParty ?? state.liveExtraStats?.lookingToParty ?? 0;
  const friendsOnline = extra.friendsOnline ?? 0;

  /* Each stat is a destination, not a readout — the label is the link. */
  const rows = [
    ["servers", "Games live now", liveGames.length],
    ["friends", "Friends online", friendsOnline],
    ["friends", "Open parties", openParties],
    ["friends", "Looking to party", lookingToParty],
  ];

  const busiestHtml =
    busiest.length > 0
      ? `<div class="mp-stats-busiest">
          <h3>Busiest right now</h3>
          <ol>
            ${busiest
              .map(
                (g) =>
                  `<li><button type="button" class="linkish" data-popular-slug="${escapeHtml(g.slug)}">${escapeHtml(g.title || g.slug)}</button><span>${formatStatNumber(g.playingNow)}</span></li>`
              )
              .join("")}
          </ol>
        </div>`
      : "";

  return `
    <aside class="mp-stats-card">
      <div class="mp-stats-hero">
        <strong>${formatStatNumber(scoped.playingNow)}</strong>
        <span>playing right now</span>
      </div>
      <dl class="mp-stats-grid">
        ${rows
          .map(
            ([nav, label, value]) =>
              `<div><dt><button type="button" class="linkish stat-label-btn" data-stats-nav="${nav}">${escapeHtml(label)}</button></dt><dd>${formatStatNumber(value)}</dd></div>`
          )
          .join("")}
      </dl>
      ${busiestHtml}
      <p class="catalog-stats-footer">Across supported games • Updated every 15 min</p>
    </aside>`;
}

export function buildActivityPanelHtml(stats, title = "Activity") {
  if (!stats) {
    return `<aside class="activity-panel"><p class="activity-panel-title">${escapeHtml(title)}</p><p class="view-sub" style="margin:0">Stats unavailable offline.</p></aside>`;
  }
  const rows = [];
  if (typeof stats.playersThisMonth === "number" && stats.playersThisMonth > 0) {
    rows.push(["Players this month", stats.playersThisMonth]);
  }
  if (typeof stats.multiplayerPlayers === "number" && stats.multiplayerPlayers > 0) {
    rows.push(["On multiplayer servers", stats.multiplayerPlayers]);
  }
  if (typeof stats.serverCount === "number" && stats.serverCount > 0) {
    rows.push(["Live servers", stats.serverCount]);
  }
  if (typeof stats.installsAllTime === "number" && stats.installsAllTime > 0) {
    rows.push(["Installs", stats.installsAllTime]);
  }
  if (typeof stats.installsThisMonth === "number" && stats.installsThisMonth > 0) {
    rows.push(["Installs this month", stats.installsThisMonth]);
  }
  const rowsHtml =
    rows.length > 0
      ? `<dl class="activity-rows">${rows
          .map(
            ([label, value]) =>
              `<div><dt>${escapeHtml(label)}</dt><dd>${formatStatNumber(value)}</dd></div>`
          )
          .join("")}</dl>`
      : "";
  return `
    <aside class="activity-panel">
      <p class="activity-panel-title">${escapeHtml(title)}</p>
      <div class="activity-playing">
        <strong>${formatStatNumber(stats.playingNow)}</strong>
        <span>playing now</span>
      </div>
      ${rowsHtml}
      <p class="catalog-stats-footer">Updated every 15 minutes</p>
    </aside>`;
}

export function buildCatalogStatsSkeletonHtml() {
  const cell = (label) =>
    `<div><dt>${label}</dt><dd><span class="stat-skeleton" aria-hidden="true"></span></dd></div>`;
  const popularRow = `<li><span class="stat-skeleton stat-skeleton-line" aria-hidden="true"></span></li>`;
  return `
    <aside class="catalog-stats-card" aria-busy="true">
      <dl class="catalog-stats-grid">
        ${cell("Games")}
        ${cell("Mods")}
        ${cell("Editions")}
        ${cell("Gamers Playing")}
        ${cell("Open Parties")}
        ${cell("Looking to Party")}
      </dl>
      <div class="catalog-stats-popular">
        <h3>Most Popular Right Now</h3>
        <ol>${popularRow.repeat(3)}</ol>
      </div>
      <p class="catalog-stats-footer">Across supported games • Updated every 15 min</p>
    </aside>`;
}

export function buildCatalogStatsCardHtml(live, extra = {}) {
  const usable = live && live.ok !== false && typeof live.gameCount === "number";
  if (!usable) {
    return `<aside class="catalog-stats-card"><p class="view-sub" style="margin:0">Live stats unavailable.</p></aside>`;
  }
  const scoped = scopeCatalogLiveStats(live, state.discoveryMode, catalogTierBySlug());
  const openParties = extra.openParties ?? state.liveExtraStats?.openParties ?? 0;
  const lookingToParty = extra.lookingToParty ?? state.liveExtraStats?.lookingToParty ?? 0;

  const popular = Array.isArray(scoped.mostPopular) ? scoped.mostPopular : [];
  const popularHtml =
    popular.length > 0
      ? `<div class="catalog-stats-popular">
          <h3>Most Popular Right Now</h3>
          <ol>
            ${popular
              .map(
                (g, i) =>
                  `<li><span aria-hidden="true">${PODIUM_MEDALS[i] || `${i + 1}.`}</span> <button type="button" class="linkish" data-popular-slug="${escapeHtml(g.slug)}">${escapeHtml(g.title)}</button></li>`
              )
              .join("")}
          </ol>
        </div>`
      : "";
  return `
    <aside class="catalog-stats-card">
      <dl class="catalog-stats-grid">
        <div><dt>Games</dt><dd>${formatStatNumber(scoped.gameCount)}</dd></div>
        <div><dt>Mods</dt><dd>${formatStatNumber(scoped.modCount)}</dd></div>
        <div><dt>Editions</dt><dd>${formatStatNumber(scoped.editionCount)}</dd></div>
        <div><dt>Gamers Playing</dt><dd>${formatStatNumber(scoped.playingNow)}</dd></div>
        <div><dt><button type="button" class="linkish stat-label-btn" data-stats-nav="events">Open Parties</button></dt><dd>${formatStatNumber(openParties)}</dd></div>
        <div><dt><button type="button" class="linkish stat-label-btn" data-stats-nav="friends">Looking to Party</button></dt><dd>${formatStatNumber(lookingToParty)}</dd></div>
      </dl>
      ${popularHtml}
      <p class="catalog-stats-footer">Across supported games • Updated every 15 min</p>
    </aside>`;
}

export const fmtBytes = (n) =>
  n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(0)} MB` : `${Math.round(n / 1e3)} KB`;

/**
 * An Electron accelerator as something to read on a key.
 *
 * "CommandOrControl+P" is exact and unreadable; a player needs "Ctrl + P".
 * Mac gets the Command symbol, since that is the key it actually maps to
 * there.
 */
export function formatAccelerator(accelerator) {
  const raw = String(accelerator || "").trim();
  if (!raw) return "";
  const mac = isMacOS();
  return raw
    .split("+")
    .map((part) => {
      const key = part.trim();
      const lower = key.toLowerCase();
      if (lower === "commandorcontrol" || lower === "cmdorctrl") return mac ? "⌘" : "Ctrl";
      if (lower === "command" || lower === "cmd" || lower === "super" || lower === "meta") {
        return mac ? "⌘" : "Win";
      }
      if (lower === "control" || lower === "ctrl") return "Ctrl";
      if (lower === "alt" || lower === "option") return mac ? "⌥" : "Alt";
      if (lower === "shift") return mac ? "⇧" : "Shift";
      return key.length === 1 ? key : key.charAt(0).toUpperCase() + key.slice(1);
    })
    .filter(Boolean)
    .join(" + ");
}

/** "8 MB/s". Empty until the meter has enough signal to mean anything. */
export const fmtRate = (bytesPerSecond) =>
  bytesPerSecond ? `${fmtBytes(bytesPerSecond)}/s` : "";

/**
 * How long is left, rounded hard on purpose.
 *
 * "about 4m" is honest about a number derived from the last few seconds of a
 * connection. "4m 12s" reads as a promise, and the moment it slips the whole
 * readout stops being believed — including the parts that were right.
 */
export function fmtEta(ms) {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return "";
  const seconds = Math.round(ms / 1000);
  if (seconds <= 3) return "almost done";
  if (seconds < 60) return `about ${seconds}s left`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `about ${minutes}m left`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `about ${hours}h ${rest}m left` : `about ${hours}h left`;
}

/**
 * Time spent in the current step, as m:ss.
 *
 * This is the whole answer to "it looks like nothing is happening": a phase
 * with no byte count still has a number that visibly moves, so a slow step
 * reads as slow rather than as hung.
 */
export function fmtElapsed(ms) {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return "";
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

export function editionsContextSlug() {
  return state.currentDetailSlug || state.currentEditionDetail?.gameSlug || null;
}

export function updateGamesFamilyNav() {
  const editionsBtn = document.getElementById("nav-editions");
  const detail = state.currentView === "gameDetail" || state.currentView === "editionDetail";
  const showEditions = !detail && (document.documentElement.dataset.pb?.includes("navigation") || GAMES_FAMILY_VIEWS.has(state.currentView));
  const nested = editionsBtn?.closest(".nav-sub");
  if (nested) nested.hidden = detail;
  if (editionsBtn) {
    editionsBtn.hidden = !showEditions;
    editionsBtn.setAttribute("aria-hidden", showEditions ? "false" : "true");
  }

  const gamesGroup = document.querySelector(".nav-group");
  gamesGroup?.classList.toggle("has-active-child", GAMES_FAMILY_VIEWS.has(state.currentView));
}

export function setStatusAction(action) {
  state.statusAction = action;
  const statusMsg = document.getElementById("statusbar-msg");
  statusMsg?.classList.toggle("statusbar-msg--action", Boolean(action));
  if (statusMsg) {
    if (action) statusMsg.setAttribute("role", "button");
    else statusMsg.removeAttribute("role");
    statusMsg.tabIndex = action ? 0 : -1;
  }
}

let statusExpansionTimer = null;
export function setStatus(text, isError = false) {
  setStatusAction(null);
  const statusMsg = document.getElementById("statusbar-msg");
  if (!statusMsg) return;
  const statusbar = document.getElementById("statusbar");
  if (statusExpansionTimer) clearTimeout(statusExpansionTimer);
  if (text) {
    statusbar?.classList.add("statusbar--expanded");
    statusExpansionTimer = setTimeout(() => {
      statusbar?.classList.remove("statusbar--expanded");
      statusExpansionTimer = null;
    }, 5000);
  } else {
    statusbar?.classList.remove("statusbar--expanded");
    statusExpansionTimer = null;
  }
  statusMsg.textContent = text || "";
  statusMsg.style.color = isError ? "var(--danger)" : "var(--text-muted)";
  // Every message, errors above all, can be cleared by hand: some describe a
  // state nothing else will replace, and would otherwise sit there forever.
  const clearBtn = document.getElementById("statusbar-clear");
  if (clearBtn) {
    clearBtn.classList.toggle("hidden", !text);
    clearBtn.onclick = (e) => {
      e.stopPropagation();
      setStatus("");
    };
  }
  if (isError && text) {
    statusMsg.title = "Click to copy error to clipboard";
    statusMsg.style.cursor = "pointer";
    statusMsg.onclick = () => {
      const rawText = String(text || "").trim();
      if (!rawText) return;
      void (window.playbound?.clipboardWrite?.(rawText) || navigator.clipboard?.writeText?.(rawText));
      statusMsg.textContent = `${rawText} (Copied!)`;
      setTimeout(() => {
        if (statusMsg.textContent === `${rawText} (Copied!)`) {
          statusMsg.textContent = rawText;
        }
      }, 2000);
    };
  } else {
    statusMsg.removeAttribute("title");
    statusMsg.style.cursor = "";
    statusMsg.onclick = null;
  }
}

export function setProgress(pct) {
  const statusProgress = document.getElementById("statusbar-progress");
  const statusBar = document.getElementById("statusbar-bar");
  if (!statusProgress || !statusBar) return;
  statusBar.classList.remove("indeterminate");
  if (pct === null) {
    statusProgress.classList.add("hidden");
  } else if (pct === "indeterminate") {
    statusProgress.classList.remove("hidden");
    statusBar.style.width = "35%";
    statusBar.classList.add("indeterminate");
  } else {
    statusProgress.classList.remove("hidden");
    statusBar.style.width = `${pct}%`;
  }
}

export async function runStatusAction() {
  if (!state.statusAction) return;
  if (state.statusAction === "install-update") {
    setStatus("Installing update and restarting…");
    await window.playbound.installUpdate();
    return;
  }
  if (state.statusAction === "check-updates") {
    setStatus("Checking for updates…");
    const res = await window.playbound.checkForUpdates();
    if (!res?.ok) {
      setStatus(res?.message || "Update check failed", true);
    }
  }
}

export function setInstallQueueState(queueData) {
  state.installQueue = queueData || { active: null, queued: [], totalCount: 0 };
  updateInstallQueueUI();
}

export function updateInstallQueueUI() {
  const q = state.installQueue || { active: null, queued: [], totalCount: 0 };
  const toggleBtn = document.getElementById("statusbar-queue-toggle");
  const countBadge = document.getElementById("statusbar-queue-count");
  const popoverCount = document.getElementById("queue-popover-count");

  const total = q.totalCount != null ? q.totalCount : (q.active ? 1 : 0) + (q.queued?.length || 0);

  if (toggleBtn && countBadge) {
    if (total > 0) {
      toggleBtn.classList.remove("hidden");
      countBadge.textContent = total;
    } else {
      toggleBtn.classList.add("hidden");
      document.getElementById("statusbar-queue-popover")?.classList.add("hidden");
    }
  }

  if (popoverCount) {
    popoverCount.textContent = `${total} active`;
  }

  renderQueuePopoverContent();
}

export function renderQueuePopoverContent() {
  const container = document.getElementById("queue-popover-content");
  if (!container) return;

  const q = state.installQueue || { active: null, queued: [], totalCount: 0 };
  const { active, queued } = q;

  if (!active && (!queued || queued.length === 0)) {
    container.innerHTML = `<div class="queue-empty-msg">No active downloads or queued installs.</div>`;
    return;
  }

  let html = "";
  function cover(slug){
    const src=Array.isArray(state.catalogCache)&&state.catalogCache.find(g=>g.slug===slug)?.coverImage;
    return src?'<img alt="" class="pb-queue-cover" src="'+escapeHtml(resizedImageUrl(src,128))+'">':"";
  }
  if (active) {
    const pct = active.pct ?? 0;
    const rateStr = active.phase === "downloading" ? fmtRate(active.bytesPerSecond) : "";
    const etaStr = active.phase === "downloading" && active.etaMs > 3000 ? fmtEta(active.etaMs) + " for this file" : "";
    const sizeStr = [
      active.total
        ? `${fmtBytes(active.received || 0)} / ${fmtBytes(active.total)}`
        : active.received
          ? fmtBytes(active.received)
          : "",
      rateStr,
      etaStr,
      pct ? `${pct}% installed` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const phaseLabel = active.phase === "downloading"
      ? (active.addon ? `Downloading ${active.addon}` : "Downloading files…")
      : active.phase === "extracting"
      ? "Extracting files…"
      : active.phase === "installer-ready"
      ? (active.addon || "Waiting for installer…")
      : active.phase === "resolving"
      ? "Resolving package…"
      : (active.message || "Installing…");

    html += `
      <div class="queue-section-label">Currently Installing</div>
      <div class="queue-active-card">
        <div class="queue-card-header">
          ${cover(active.slug)}<span class="queue-card-title">${escapeHtml(active.title || active.slug)}</span>
          ${active.editionSlug ? `<span class="chip" style="font-size:10px">${escapeHtml(active.editionSlug)}</span>` : ""}
        </div>
        <div class="queue-progress-bar-wrap">
          <div class="queue-progress-bar" style="width: ${pct}%"></div>
        </div>
        <div class="queue-card-meta">
          <span>${escapeHtml(phaseLabel)}</span>
          <span>${escapeHtml(sizeStr)}</span>
        </div>
        <button type="button" class="queue-cancel-btn" data-queue-cancel-slug="${escapeHtml(active.slug)}" data-queue-cancel-edition="${escapeHtml(active.editionSlug || "")}">Cancel</button>
      </div>
    `;
  }

  if (queued && queued.length > 0) {
    html += `
      <div class="queue-section-label" style="margin-top: 8px;">Next in Queue (${queued.length})</div>
      <div style="display: flex; flex-direction: column; gap: 6px;">
    `;
    queued.forEach((item, idx) => {
      html += `
        <div class="queue-item-row">
          <div class="queue-item-left">
            ${cover(item.slug)}<span class="queue-pos-badge">#${idx + 1}</span>
            <span class="queue-item-title">${escapeHtml(item.title || item.slug)}</span>
          </div>
          <div class="queue-item-actions">
            <span class="chip" style="font-size:10.5px;color:var(--text-dim)">Queued</span>
            <button type="button" class="queue-cancel-btn" data-queue-cancel-slug="${escapeHtml(item.slug)}" data-queue-cancel-edition="${escapeHtml(item.editionSlug || "")}">Cancel</button>
          </div>
        </div>
      `;
    });
    html += `</div>`;
  }

  container.innerHTML = html;
}

export function toggleQueuePopover() {
  const popover = document.getElementById("statusbar-queue-popover");
  if (!popover) return;
  const isHidden = popover.classList.contains("hidden");
  if (isHidden) {
    renderQueuePopoverContent();
    popover.classList.remove("hidden");
  } else {
    popover.classList.add("hidden");
  }
}

let passRequest=0;
export async function refreshMultiPass(){
  const version=++passRequest;
  const account=state.accountState;
  if(!account?.connected||!window.playbound.getMultiPass)return;
  const result=await window.playbound.getMultiPass().catch(()=>null);
  if(version!==passRequest||!state.accountState?.connected||account.userId!==state.accountState.userId)return;
  state.accountState.entitlements=result||{error:true};
  const active=result?.multiPassPublic && result.multiPass?.active;
  const label=document.getElementById("site-account-name");
  label?.querySelector(".multi-pass-mark")?.remove();
  if(label&&active){
    const icon=document.createElement("img");
    icon.src="./multi-pass.svg";icon.className="multi-pass-mark";icon.alt="Multi Pass";icon.width=18;icon.height=18;
    icon.style.cssText="display:inline-block;vertical-align:middle;margin-left:4px";
    label.append(icon);
  }
  const description=document.getElementById("site-account-description");
  if(description)description.textContent=active?"Multi Pass · +"+result.multiPass.additionalPartySlots+" slots":"My Profile";
  document.dispatchEvent(new Event("pass-access"));
}
if(typeof window!=="undefined" && window.addEventListener)window.addEventListener("focus",refreshMultiPass);
/** Initials with the player's picture over them, so a failed image still names them. */
export function playerPictureHtml(image, initials) {
  return escapeHtml(initials) + (/^https?:\/\//i.test(image || "")
    ? `<img class="player-picture" alt="" referrerpolicy="no-referrer" src="${escapeHtml(image)}">` : "");
}
// Image errors do not bubble, so listen on the way down.
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("error", event => {
    if (event.target?.classList?.contains("player-picture")) event.target.remove();
  }, true);
}
export function applyAccountToSidebar(acc) {
  const oldAccount=state.accountState?.userId;
  const oldOwner=state.accountState?.connected && (oldAccount || state.accountState.username);
  state.accountState = acc || { connected: false };
  document.dispatchEvent(new Event("pass-access"));
  void refreshMultiPass();
  if(oldAccount!==state.accountState.userId)api.changeShelfOwner?.();
  if((!state.accountState.connected || oldAccount!==state.accountState.userId)
      && views.settings?.querySelector(".gp-profile")){
    // Detach private content immediately, including any pending profile response.
    views.settings.replaceChildren();
    markViewDirty(views.settings);
    if(state.currentView==="settings")void api.renderSettingsView?.();
  }
  api.syncHomeAccount?.();
  const accountName = document.getElementById("site-account-name");
  const accountAvatar = document.getElementById("site-account-avatar");
  const accountDescription = document.getElementById("site-account-description");
  if (accountName) accountName.textContent = acc?.connected ? acc.username || "Your account" : "Sign in to PlayBound";
  if (accountAvatar) {
    accountAvatar.innerHTML = playerPictureHtml(acc?.connected ? acc.image : null,
      acc?.connected ? (acc.username || "PB").slice(0, 2).toUpperCase() : "PB");
  }
  if (accountDescription) accountDescription.textContent = acc?.connected ? "My Profile" : "Your account";
  const guestSettings = document.querySelector(".site-account-menu [data-view=settings]");
  if (guestSettings) guestSettings.hidden = !!acc?.connected;
  const signOut = document.getElementById("site-signout");
  if (signOut) signOut.hidden = !acc?.connected;
  const owner = acc?.connected ? acc.userId || acc.username : null;
  partyStore.setAccount(owner);
  if ((oldOwner || null) !== owner) {
    api.restorePartyArea?.();
    markViewDirty(views.multiplayer);
    api.clearPlayAccount?.();
    if (state.currentView === "editions") api.refreshCatalogInstalls?.();
  }
  const connectionDot = document.getElementById("connection-dot");
  const connectionLabel = document.getElementById("connection-label");
  if (!connectionDot || !connectionLabel) return;
  if (acc?.connected) {
    connectionDot.className = "dot online";
    const who = acc.username || acc.email;
    connectionLabel.textContent = who ? `Signed in · ${who}` : "Signed in";
  } else {
    connectionDot.className = "dot";
    connectionLabel.textContent = acc ? "Not signed in" : "Offline";
  }
}

export async function refreshAccountStatus() {
  try {
    const acc = await window.playbound.getAccount();
    applyAccountToSidebar(acc);
  } catch {
    applyAccountToSidebar(null);
  }
}

function getTelemetryAnonymousId() {
  try {
    let id = localStorage.getItem("pb_telemetry_anonymous_id");
    if (!id) {
      id = `pb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem("pb_telemetry_anonymous_id", id);
    }
    return id;
  } catch {
    return `pb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function postTelemetry(event, properties) {
  const sessionId = `launcher-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  void window.playbound
    .postTelemetry({
      event,
      properties: { ...properties, platform: "launcher" },
      timestamp: new Date().toISOString(),
      sessionId,
      anonymousId: getTelemetryAnonymousId(),
      userId: state.accountState?.username || null,
    })
    .catch(() => {
      /* fail-soft */
    });
}

export function startGameSession(slug, title, editionSlug = null) {
  endGameSession();
  state._activeGameSession = { slug, title, editionSlug, startedAt: Date.now() };
  // Only the main process owns gameplay receipts. Keep local UI cleanup here.
}

export function endGameSession() {
  if (!state._activeGameSession) {
    setStatus("");
    return;
  }
  state._activeGameSession = null;
  try {
    void window.playbound?.stopGamepadBridge?.();
  } catch {
    /* ignore */
  }
  setStatus("");
}

export function enhanceSelect(selectEl) {
  if (!selectEl || selectEl.dataset.premium === "true") return;
  selectEl.dataset.premium = "true";
  selectEl.classList.add("premium-select-native-hidden");
  selectEl.style.display = "none";

  const wrapper = document.createElement("div");
  wrapper.className = "premium-select";
  if (selectEl.id) wrapper.dataset.for = selectEl.id;
  if (selectEl.style.flex) wrapper.style.flex = selectEl.style.flex;
  if (selectEl.style.maxWidth) wrapper.style.maxWidth = selectEl.style.maxWidth;
  if (selectEl.style.minWidth) wrapper.style.minWidth = selectEl.style.minWidth;
  if (selectEl.style.margin) wrapper.style.margin = selectEl.style.margin;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "premium-select-btn";
  btn.setAttribute("aria-haspopup", "listbox");
  btn.setAttribute("aria-expanded", "false");
  if (selectEl.disabled) btn.disabled = true;

  const span = document.createElement("span");
  span.className = "premium-select-label";
  btn.appendChild(span);

  const icon = document.createElement("span");
  icon.className = "premium-select-icon";
  icon.innerHTML =
    uiIcon("chevronDown", "", 18);
  btn.appendChild(icon);

  const dropdown = document.createElement("div");
  dropdown.className = "premium-select-dropdown";
  dropdown.setAttribute("role", "listbox");
  dropdown.tabIndex = -1;

  wrapper.appendChild(btn);
  wrapper.appendChild(dropdown);
  selectEl.parentNode.insertBefore(wrapper, selectEl);
  wrapper.appendChild(selectEl);

  function renderOptions() {
    btn.disabled = !!selectEl.disabled;

    let selectedOpt = selectEl.selectedIndex >= 0 ? selectEl.options[selectEl.selectedIndex] : null;
    if (!selectedOpt && selectEl.options.length > 0) {
      selectedOpt = selectEl.options[0];
    }
    const label = selectedOpt
      ? selectedOpt.textContent || selectedOpt.label || selectedOpt.value
      : "Select…";
    if (span.textContent !== label) span.textContent = label;
    // A closed picker only needs its label. Large catalogs populate selects
    // asynchronously, often hundreds of options in a single turn.
    if (!wrapper.classList.contains("open")) return;
    const entries = document.createDocumentFragment();

    Array.from(selectEl.options).forEach((opt) => {
      const isSelected = opt === selectedOpt || String(opt.value) === String(selectEl.value);
      const item = document.createElement("div");
      item.className =
        "premium-select-item" + (isSelected ? " selected" : "") + (opt.disabled ? " disabled" : "");
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", isSelected ? "true" : "false");
      item.dataset.value = opt.value;

      const itemText = document.createElement("span");
      itemText.className = "premium-select-item-text";
      itemText.textContent = opt.textContent || opt.label || opt.value;
      item.appendChild(itemText);

      if (isSelected) {
        const check = document.createElement("span");
        check.className = "premium-select-check";
        check.innerHTML =
          uiIcon("check", "", 16);
        item.appendChild(check);
      }

      item.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (opt.disabled) return;
        wrapper.classList.remove("open");
        btn.setAttribute("aria-expanded", "false");
        selectEl.value = opt.value;
        selectEl.dispatchEvent(new Event("change", { bubbles: true }));
        selectEl.dispatchEvent(new Event("input", { bubbles: true }));
      });

      entries.appendChild(item);
    });
    dropdown.replaceChildren(entries);
  }

  btn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (btn.disabled || selectEl.disabled) return;
    const isOpen = wrapper.classList.contains("open");
    document.querySelectorAll(".premium-select.open").forEach((p) => {
      p.classList.remove("open");
      p.querySelector(".premium-select-btn")?.setAttribute("aria-expanded", "false");
    });
    if (!isOpen) {
      wrapper.classList.add("open");
      btn.setAttribute("aria-expanded", "true");
      renderOptions();
      const sel = dropdown.querySelector(".premium-select-item.selected");
      if (sel) sel.scrollIntoView({ block: "nearest" });
    }
  });

  selectEl.addEventListener("change", renderOptions);
  selectEl.addEventListener("input", renderOptions);
  selectEl._syncCustomSelect = renderOptions;

  // The observer below coalesces structural changes. Property assignments
  // do not produce mutations, so keep value synchronization synchronous.
  try {
    const protoVal = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
    if (protoVal && protoVal.set) {
      Object.defineProperty(selectEl, "value", {
        get() {
          return protoVal.get.call(this);
        },
        set(v) {
          protoVal.set.call(this, v);
          renderOptions();
        },
        configurable: true,
      });
    }
  } catch {
    /* ignore descriptor errors */
  }

  const observer = new MutationObserver(() => renderOptions());
  observer.observe(selectEl, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["disabled", "value", "label", "selected"],
  });

  renderOptions();
}

export function wireEnhanceSelect() {
  document.addEventListener("click", (e) => {
    document.querySelectorAll(".premium-select.open").forEach((p) => {
      if (!p.contains(e.target)) {
        p.classList.remove("open");
        p.querySelector(".premium-select-btn")?.setAttribute("aria-expanded", "false");
      }
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      document.querySelectorAll(".premium-select.open").forEach((p) => {
        p.classList.remove("open");
        p.querySelector(".premium-select-btn")?.setAttribute("aria-expanded", "false");
      });
    }
  });

  const selectObserver = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (node.nodeType === 1) {
          if (node.tagName === "SELECT") enhanceSelect(node);
          if (node.childElementCount && node.isConnected && node.tagName !== "SELECT") {
            node.querySelectorAll("select").forEach(enhanceSelect);
          }
        }
      });
    });
  });
  selectObserver.observe(document.body, { childList: true, subtree: true });
  document.querySelectorAll("select").forEach(enhanceSelect);
}

/*
 * Hosts the site's image optimizer accepts (platform/next.config remotePatterns).
 * Anything else is loaded as-is: the optimizer refuses unlisted hosts with 400.
 */
const RESIZABLE_IMAGE_HOSTS =
  /(^|\.)(public\.blob\.vercel-storage\.com|cdn\.cloudflare\.steamstatic\.com|shared\.(akamai|fastly)\.steamstatic\.com|images\.gog-statics\.com|steamcdn-a\.akamaihd\.net)$/;

/**
 * A card-sized, CDN-cached WebP of a cover instead of the original upload.
 *
 * The games grid was downloading ~22 MB of full-size covers (one 3 MB PNG for
 * a 200px card); through the site's optimizer a 1 MB cover arrives as ~26 KB.
 * Returns the original URL for hosts the optimizer does not accept.
 */
export function resizedImageUrl(url, width = 640, linkedArt) {
  if (typeof url !== "string" || !/^https:\/\//i.test(url)) return url;
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    return url;
  }
  const approved = linkedArt?.wide === url ? linkedArt.cardThumbnail : undefined;
  if (approved === false) {
    const path = linkedArt.cardPath;
    if (typeof path !== "string" || !/^\/media\/cards\/[0-9a-f]{20}\.webp$/.test(path)) return url;
    return String(state.accountState?.apiBase || "https://playbound.club").replace(/\/$/, "") + path;
  }
  if (approved !== true && !RESIZABLE_IMAGE_HOSTS.test(host) && !/^https:\/\/playbound\.club\/media\/artwork\/[a-f0-9]{64}\.webp$/.test(url)) return url;
  const base = String(state.accountState?.apiBase || "https://playbound.club").replace(/\/$/, "");
  const source = approved && url.startsWith(base + "/") ? url.slice(base.length) : url;
  return `${base}/_next/image?url=${encodeURIComponent(source)}&w=${width}&q=75`;
}
