import { restorePartyArea } from "./partyWorkspace.js";
import { mountCardInfo, sectionInfo } from "./library-owned/cardInfo.mjs";
import { readyAction } from "./readyAction.mjs";
import { mountGameActivity } from "./gameActivity.js";
import { discardTrailers } from "./hlsVideo.js";
import { renderHomeView } from "./home.js";
import { setUpPreview, enabled as previewEnabled } from "./preview.js";
import { wirePcTransfer } from "./transfer.js";
import { wireWebPages } from "./webPages.js";
import { mountSiteShell } from "./siteShell.js";
import { setSystemIdle } from "./pollGate.js";
import { promptDaggerfallBaseChoice } from "./daggerfallBaseChoice.js";
import { wireBrandedPrompts } from "./installPrompt.js";
import { maybeShowFirstRunSetup } from "./firstRunSetup.js";
import { enablePlayBoundControlsBridge, disablePlayBoundControlsBridge } from "./gamepadBridge.js";
import {
  api,
  applyAccountToSidebar,
  applyCompatibilitySetting,
  applyDiscoverySetting,
  bindViews,
  cacheInvalidate,
  DISCORD_INVITE,
  endGameSession,
  hasEditionDetail,
  fmtBytes,
  fmtElapsed,
  fmtEta,
  fmtRate,
  loadCompatibilitySetting,
  refreshAccountStatus,
  runStatusAction,
  selectExecutableLabel,
  isViewReady,
  markViewDirty,
  prefetchGameDetail,
  setCatalogCache,
  setCompatibilityFilter,
  setDiscoveryMode,
  setInstallQueueState,
  setProgress,
  setStatus,
  setStatusAction,
  shouldReturnToFriendsAfterPartyInstall,
  clearPartyInstallReturn,
  state,
  toggleQueuePopover,
  updateGamesFamilyNav,
  updateInstallQueueUI,
  views,
  wireEnhanceSelect,
} from "./shared.js";
import {
  wireNotifications,
  onNotificationsAccountChanged,
  closeNotificationsPanel,
} from "./notifications.js";

// An invite, a click or any real work takes priority over a cold-start restart.
let interactedSinceOpen = false;
let cancelOpeningRestart;
for (const event of ["pointerdown","keydown","wheel","touchstart","pb-controller"]) {
  window.addEventListener(event, () => {
    interactedSinceOpen = true;
    cancelOpeningRestart?.();
  }, {capture:true,passive:true,once:true});
}

async function finishPartyInstallReturn(slug) {
  if (!shouldReturnToFriendsAfterPartyInstall(slug)) return false;
  clearPartyInstallReturn();
  setStatus("Install complete — ready for your party.");
  const areaSlot = document.getElementById("friends-party-area");
  if (areaSlot) areaSlot.dataset.sig = "";
  return true;
}

const KEEP_ALIVE = new Set([
  "home",
  "games",
  "mods",
  "gear",
  "events",
  "multiplayer",
  "servers",
  "friends",
  "settings",
  "couch",
]);

function isSameDeepLinkContext(a, b) {
  if (!a || !b) return false;
  if (a.action !== b.action || String(a.slug || "") !== String(b.slug || "")) return false;
  if (String(a.editionSlug || "") !== String(b.editionSlug || "")) return false;
  if (a.receiptPartyId !== b.receiptPartyId) return false;
  if (a.action === "install-mod") {
    return Boolean(a.mod) === Boolean(b.mod) && String(a.modError || "") === String(b.modError || "");
  }
  if (a.action === "join") {
    return (
      String(a.join?.host || "") === String(b.join?.host || "") &&
      Boolean(a.join?.autoPick) === Boolean(b.join?.autoPick) &&
      String(a.join?.gameMod || "") === String(b.join?.gameMod || "") &&
      Number(a.join?.port || 0) === Number(b.join?.port || 0)
    );
  }
  return true;
}

const viewLoaders = {
  multiPass: () => import("./webPages.js"),
  myServers: () => import("./views/workspace.js"),
  developer: () => import("./views/workspace.js"),
  games: () => import("./views/games.js"),
  search: () => import("./views/search.js"),
  library: () => import("./views/library.js"),
  couch: () => import("./views/couch.js"),
  friends: () => import("./views/friends.js"),
  deals: () => import("./views/deals.js"),
  gear: () => import("./views/gear.js"),
  gearDetail: () => import("./views/gear.js"),
  editions: () => import("./views/editions.js"),
  mods: () => import("./views/mods.js"),
  events: () => import("./views/events.js"),
  eventDetail: () => import("./views/events.js"),
  multiplayer: () => import("./views/multiplayer.js"),
  servers: () => import("./views/servers.js"),
  settings: () => import("./views/settings.js"),
  gameDetail: () => import("./views/detail.js"),
  modDetail: () => import("./views/detail.js"),
  editionDetail: () => import("./views/detail.js"),
  deepLink: () => import("./views/deep-link.js"),
};

const loadedViews = new Set();

async function ensureViewModule(viewName) {
  const key =
    viewName === "gameDetail" || viewName === "modDetail" || viewName === "editionDetail"
      ? "detail"
      : viewName === "eventDetail"
        ? "events"
        : viewName === "gearDetail"
          ? "gear"
          : viewName;
  if (loadedViews.has(key)) return;
  const load = viewLoaders[viewName];
  if (!load) return;
  await load();
  loadedViews.add(key);
}

function applyNavChrome(viewName) {
  const navBtns = document.querySelectorAll(".nav-btn");
  const navKey =
    viewName === "gameDetail" || viewName === "editionDetail"
      ? null
      : viewName === "modDetail"
        ? "mods"
        : viewName === "editions"
        ? "editions"
        : viewName === "eventDetail"
          ? "events"
          : viewName === "gearDetail"
            ? "gear"
            : viewName === "servers"
              ? "multiplayer"
              : viewName;
  navBtns.forEach((btn) => {
    if (btn.dataset.librarySection) {
      const active = viewName === "library" && btn.dataset.librarySection === (state.currentViewParams?.section || "installed");
      btn.hidden = viewName !== "library";
      btn.classList.toggle("active", active);
      if (active) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
      return;
    }
    const isGamesParent = btn.dataset.view === "games" && !btn.classList.contains("sub-nav-btn");
    const isEventsParent = btn.dataset.view === "events";
    const isGearParent = btn.dataset.view === "gear";
    const isMultiplayerParent = btn.dataset.view === "multiplayer";
    const active =
      (Boolean(navKey) && btn.dataset.view === navKey) ||
      (isMultiplayerParent && (viewName === "multiplayer" || viewName === "servers" || viewName === "friends")) ||
      (isEventsParent && (viewName === "events" || viewName === "eventDetail")) ||
      (isGearParent && (viewName === "gear" || viewName === "gearDetail")) ||
      (isGamesParent &&
        (viewName === "games" ||
          viewName === "gameDetail" ||
          viewName === "editionDetail" ||
          viewName === "editions"));
    btn.classList.toggle("active", active);
  });
  Object.keys(views).forEach((k) => {
    views[k]?.classList.toggle("active", k === viewName);
  });
  updateGamesFamilyNav();
}

/** Stable key identifying "the same page" for back-button history and scroll memory. */
function routeKeyFor(viewName, params = {}) {
  if (viewName === "gameDetail") return `gameDetail:${params.slug}` + (params.manage ? ":manage:" + (params.editionSlug || "") : "");
  if (viewName === "modDetail") return `modDetail:${params.slug}`;
  if (viewName === "gearDetail") return `gearDetail:${params.slug}`;
  if (viewName === "editionDetail") return `editionDetail:${params.gameSlug}:${params.editionSlug}`;
  if (viewName === "eventDetail") return `eventDetail:${params.eventId}`;
  if (viewName === "multiplayer") return `multiplayer:${params.tab || "overview"}`;
  if (viewName === "events") return "events:" + (params.filter || "all");
  if (viewName === "library") return "library:" + (params?.section || "installed");
  if (viewName === "editions") return "editions";
  return viewName;
}

function updateBackButtonVisibility() {
  const btn = document.getElementById("topbar-back-btn");
  if (btn) btn.classList.toggle("hidden", state.navStack.length === 0);
}

let cancelBackRestore;
function focusKey(node) {
  if (!node) return;
  if (node.id) return "#" + window.CSS.escape(node.id);
  const card = node.closest("[data-activity-slug],[data-mod-slug],[data-game]");
  if (!card) return;
  const key = ["data-activity-slug","data-mod-slug","data-game"].find(k => card.hasAttribute(k));
  const selector = "[" + key + "='" + window.CSS.escape(card.getAttribute(key)) + "']";
  if (node === card) return selector;
  const controls = card.querySelectorAll("button,a,input,select,[tabindex]");
  const index = Array.from(controls).indexOf(node);
  return {selector,index,label:node.getAttribute("aria-label") || node.textContent};
}
function restoreEntry(entry) {
  const content = document.getElementById("content");
  if (!content || routeKeyFor(state.currentView,state.currentViewParams) !== entry.key) return;
  const ctrl = new AbortController();
  const observer = new MutationObserver(queue);
  let pending = 0;
  const timeout = setTimeout(stop, 3000);
  function stop() {
    observer.disconnect();
    cancelAnimationFrame(pending);
    clearTimeout(timeout);
    ctrl.abort();
    if (cancelBackRestore === stop) cancelBackRestore = null;
  }
  function queue() {
    if (!pending) pending = requestAnimationFrame(adjust);
  }
  function adjust() {
    pending = 0;
    const view = content.querySelector(".view.active");
    if (!view || routeKeyFor(state.currentView,state.currentViewParams) !== entry.key) return stop();
    let target = entry.focus?.deref();
    if (!view.contains(target) && entry.focusKey) {
      const k = entry.focusKey;
      if (typeof k === "string") target = view.querySelector(k);
      else {
        const candidate = view.querySelector(k.selector)?.querySelectorAll("button,a,input,select,[tabindex]")[k.index];
        target = candidate && (candidate.getAttribute("aria-label") || candidate.textContent) === k.label ? candidate : null;
      }
    }
    const found = !!target && view.contains(target) && target.getClientRects().length;
    if (found && target !== document.activeElement) target.focus({preventScroll:true});
    content.scrollTop = entry.scrollTop || 0;
    if ((!entry.focusKey || found) && Math.abs(content.scrollTop-entry.scrollTop)<2) stop();
  }
  // A progressive grid may take several frames to recreate the old row.
  cancelBackRestore = stop;
  for (const event of ["pointerdown","wheel","touchstart","keydown","pb-controller"])
    window.addEventListener(event,stop,{passive:true,capture:true,signal:ctrl.signal});
  observer.observe(content,{childList:true,subtree:true});
  queue();
}

/** Record where we're leaving from — including scroll position — before switching views. */
function pushNavHistory() {
  const content = document.getElementById("content");
  state.navStack.push({
    key: routeKeyFor(state.currentView, state.currentViewParams),
    view: state.currentView,
    params: state.currentViewParams,
    scrollTop: content ? content.scrollTop : 0,
    focusKey: content?.contains(document.activeElement) ? focusKey(document.activeElement) : null,
    focus: content?.contains(document.activeElement) ? new WeakRef(document.activeElement) : null,
  });
  // A back history is only useful a handful of steps deep; cap it so it can't grow forever.
  if (state.navStack.length > 50) state.navStack.shift();
  updateBackButtonVisibility();
}

/** Pop the back-button history and return, restoring scroll position once the view repaints. */
export async function goBack() {
  const entry = state.navStack.pop();
  updateBackButtonVisibility();
  if (!entry) return;
  await navigateTo(entry.view, { ...entry.params, __back: true });
  restoreEntry(entry);
}

/** Put the shared scroll container back at the top of the page. */
function scrollContentToTop() {
  const content = document.getElementById("content");
  if (content) content.scrollTop = 0;
}

/**
 * Every view paints into the one scrolling #content element, so without a
 * reset a newly opened page kept the scroll offset of the page you left and
 * game pages often opened halfway down. A new page starts at the top; Back
 * restores the saved position instead (see goBack), and a re-render of the
 * same page (an install finishing, a forced refresh) leaves it alone.
 */
export async function navigateTo(viewName, params = {}) {
  cancelBackRestore?.();
  const freshPage =
    viewName !== "servers" &&
    !params.__back &&
    routeKeyFor(state.currentView, state.currentViewParams) !== routeKeyFor(viewName, params);
  // Capture the departing view before resetting the shared scroller.
  const result = await navigateToView(viewName, params);
  // The page may have painted over a loading skeleton; pin it to the top again
  // in case anything moved the container while it loaded.
  if (freshPage && routeKeyFor(state.currentView, state.currentViewParams) === routeKeyFor(viewName, params)) {
    scrollContentToTop();
    if (document.body.classList.contains("pb-pad") && !document.querySelector("dialog[open]")) {
      const view=views[viewName];
      const first=Array.from(view?.querySelectorAll(".catalog-query,button:not(:disabled),a[href],[tabindex='0']") || [])
        .find(node=>node.getClientRects().length && !node.closest("[hidden],[inert]"));
      first?.focus({preventScroll:true});
    }
  }
  if (viewName === "friends" && state.currentView === "friends" && params.partyId) {
    const panel = document.getElementById("friends-party-area");
    if (panel?.dataset.party === String(params.partyId)) {
      panel.tabIndex = -1;
      panel.focus({ preventScroll: true });
      const toolbar = document.querySelector(".launcher-topbar");
      panel.style.scrollMarginTop = ((toolbar?.offsetHeight || 0) + 12) + "px";
      panel.scrollIntoView({ block: "start" });
    }
  }
  return result;
}

async function navigateToView(viewName, params = {}) {
  if (viewName === "servers") {
    return navigateTo("multiplayer", { tab: "servers", ...params });
  }


  closeNotificationsPanel();

  const force = Boolean(params.force);
  const isBack = Boolean(params.__back);
  const cameFromView = state.currentView;
  const cameFromParams = state.currentViewParams;
  if (!isBack && !params.replace && cameFromView && routeKeyFor(cameFromView, cameFromParams) !== routeKeyFor(viewName, params)) {
    pushNavHistory();
    scrollContentToTop();
  }

  if (force || routeKeyFor(cameFromView, cameFromParams) !== routeKeyFor(viewName, params)) {
    const previous = views[cameFromView];
    if (["gameDetail", "editionDetail", "modDetail", "gearDetail"].includes(cameFromView)) {
      if (discardTrailers(previous)) markViewDirty(previous);
    }
  }

  if (routeKeyFor(cameFromView, cameFromParams) !== routeKeyFor(viewName, params)) restorePartyArea();
  state.currentView = viewName;
  state.currentViewParams = params;
  applyNavChrome(viewName);
  updateBackButtonVisibility();

  if (viewName === "home") {
    if (!force && isViewReady(views.home)) return;
    return renderHomeView();
  }

  await ensureViewModule(viewName);
  // A later click may have already switched routes while the module loaded.
  if (state.currentView !== viewName || state.currentViewParams !== params) return;

  if (!force && KEEP_ALIVE.has(viewName) && isViewReady(views[viewName])) {
    if (viewName === "friends") {
      if (params.section || params.availability) return api.renderFriendsView?.(params);
      void api.refreshFriendsData?.();
    }
    if (viewName === "events" && (params.filter || "all") !== views.events.dataset.filter) {
      return api.renderEventsView?.();
    }
    if (viewName === "multiplayer") api.showPlaySection?.(params.tab);
    if (viewName === "multiplayer" && params.tab === "servers") {
      views.multiplayer.querySelector("#mp-overview-servers-sec")?.scrollIntoView({block:"start"});
    }
    return;
  }

  if (viewName === "games") return api.renderGamesView?.();
  if (viewName === "search") {
    if (params.q !== undefined) {
      state.searchQuery = params.q;
      state.searchFilters.q = params.q;
    }
    return api.renderSearchView?.();
  }
  if (viewName === "editions") return api.renderEditionsView?.();
  if (viewName === "mods") return api.renderModsView?.();
  if (viewName === "multiplayer") return api.renderMultiplayerView?.(params);
  if (viewName === "servers") return api.renderServersView?.();
  if (viewName === "events") return api.renderEventsView?.();
  if (viewName === "eventDetail") {
    if (!force && isViewReady(views.eventDetail, params.eventId)) return;
    return api.renderEventDetailView?.(params.eventId);
  }
  if (viewName === "library") return api.renderLibraryView?.(params, !force && cameFromView !== "library" && isViewReady(views.library));
  if (viewName === "couch") return api.renderCouchView?.();
  if (viewName === "friends") return api.renderFriendsView?.(params);
  if (viewName === "deals") return api.renderDealsView?.();
  if (viewName === "gear") return api.renderGearView?.();
  if (viewName === "gearDetail") {
    if (!force && isViewReady(views.gearDetail, params.slug)) return;
    return api.renderGearDetailView?.(params.slug);
  }
  if (viewName === "settings") return api.renderSettingsView?.(params.section);
  if (viewName === "multiPass") return api.renderMultiPassView?.();
  if (viewName === "myServers") return api.renderMyServersView?.();
  if (viewName === "developer") return api.renderDeveloperView?.();
  if (viewName === "gameDetail") {
    if (!force && !params.manage && !params.tab && isViewReady(views.gameDetail, params.slug)) return;
    if (params.tab) state.detailActiveTab = params.tab;
    return api.renderGameDetailView?.(params.slug);
  }
  if (viewName === "modDetail") {
    if (!force && isViewReady(views.modDetail, params.slug)) return;
    return api.renderModDetailView?.(params.slug);
  }
  if (viewName === "editionDetail") {
    const token = `${params.gameSlug}:${params.editionSlug}`;
    if (!force && isViewReady(views.editionDetail, token)) return;
    return api.renderEditionDetailView?.(params.gameSlug, params.editionSlug);
  }
  if (viewName === "deepLink") return api.renderDeepLinkView?.(params.ctx ?? state.deepLinkCtx);
}

export async function openGameDetail(slug, fromView, { replace = false } = {}) {
  state.detailReturnView = fromView || "games";
  state.currentDetailSlug = slug;
  return navigateTo("gameDetail", replace ? { slug, replace } : { slug });
}

export async function openModDetail(slug, fromView) {
  state.detailReturnView = fromView || "mods";
  state.currentModDetailSlug = slug;
  return navigateTo("modDetail", { slug });
}

export async function openGearDetail(slug, fromView) {
  state.detailReturnView = fromView || "gear";
  return navigateTo("gearDetail", { slug });
}

export async function openEditionDetail(gameSlug, editionSlug) {
  if (!hasEditionDetail({ editionSlug })) return openGameDetail(gameSlug, state.currentView);
  state.currentEditionDetail = { gameSlug, editionSlug };
  return navigateTo("editionDetail", { gameSlug, editionSlug });
}

export async function openEventDetail(eventId, fromView) {
  state.detailReturnView = fromView || "events";
  state.currentEventDetailId = eventId;
  return navigateTo("eventDetail", { eventId });
}

document.getElementById("friend-size-toggle").onclick = () => window.playbound.setFriendSize(true);
api.navigateTo = navigateTo;
api.goBack = goBack;
api.finishPartyInstallReturn = finishPartyInstallReturn;
api.openGameDetail = openGameDetail;
api.openModDetail = openModDetail;
/*
 * Was missing, so clicking a gear card did nothing at all: gear.js calls
 * api.openGearDetail?.(), and the optional chaining swallowed the absence
 * silently rather than throwing. The view, the route and the function all
 * existed — only this line was absent.
 */
api.openGearDetail = openGearDetail;
api.openEditionDetail = openEditionDetail;
api.openEventDetail = openEventDetail;
api.renderHomeView = renderHomeView;
api.prefetchView = (name) => void ensureViewModule(name);
api.prefetchGameDetail = prefetchGameDetail;

function wireShell() {
  bindViews();
  mountSiteShell();
  setUpPreview();
  mountCardInfo();
  for (const button of document.querySelectorAll("#sidebar [data-view]")) {
    const help = sectionInfo(button.dataset.view);
    if (help) button.dataset.pbInfo = help;
  }
  wireEnhanceSelect();

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!btn.dataset.view) return;

      void navigateTo(btn.dataset.view, btn.dataset.librarySection ? { section: btn.dataset.librarySection } : {});
    });
  });

  updateGamesFamilyNav();

  document.getElementById("topbar-back-btn")?.addEventListener("click", () => {
    void goBack();
  });
  updateBackButtonVisibility();

  document.getElementById("sidebar-discord")?.addEventListener("click", (e) => {
    e.preventDefault();
    window.playbound.openDiscordInvite(DISCORD_INVITE);
  });


  document.querySelectorAll('input[name="compat-filter"]').forEach((input) => {
    input.addEventListener("change", () => {
      if (input.checked) void setCompatibilityFilter(input.value);
    });
  });

  document.querySelectorAll('input[name="discovery-filter"]').forEach((input) => {
    input.addEventListener("change", () => {
      if (input.checked) void setDiscoveryMode(input.value);
    });
  });

  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-discovery-mode]");
    if (!btn) return;
    void setDiscoveryMode(btn.dataset.discoveryMode);
  });

  const statusMsg = document.getElementById("statusbar-msg");
  statusMsg?.addEventListener("click", () => {
    if (state.statusAction) {
      void runStatusAction();
    } else if (state.installQueue?.totalCount > 0) {
      toggleQueuePopover();
    }
  });
  statusMsg?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (state.statusAction) void runStatusAction();
      else if (state.installQueue?.totalCount > 0) toggleQueuePopover();
    }
  });

  document.getElementById("statusbar-queue-toggle")?.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleQueuePopover();
  });

  document.getElementById("queue-popover-close")?.addEventListener("click", (e) => {
    e.stopPropagation();
    document.getElementById("statusbar-queue-popover")?.classList.add("hidden");
  });

  document.getElementById("queue-popover-content")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-queue-cancel-slug]");
    if (!btn || !window.playbound?.cancelInstallQueueItem) return;
    e.stopPropagation();
    const slug = btn.dataset.queueCancelSlug;
    const editionSlug = btn.dataset.queueCancelEdition || null;
    btn.disabled = true;
    void window.playbound.cancelInstallQueueItem(slug, editionSlug).then((res) => {
      if (res?.error) setStatus(res.error, true);
    });
  });

  // Close queue popover when clicking outside
  document.addEventListener("click", (e) => {
    const popover = document.getElementById("statusbar-queue-popover");
    if (!popover || popover.classList.contains("hidden")) return;
    if (e.target.closest("#statusbar-queue-popover") || e.target.closest("#statusbar-queue-toggle")) return;
    popover.classList.add("hidden");
  });

  const searchForm = document.getElementById("global-search-form");
  const searchInput = document.getElementById("global-search-input");
  const searchClear = document.getElementById("global-search-clear");

  const syncSearchClear = () => {
    if (!searchClear || !searchInput) return;
    searchClear.classList.toggle("hidden", !searchInput.value.trim());
  };

  if (searchForm && searchInput) {
    searchForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const val = searchInput.value.trim();
      state.searchQuery = val;
      state.searchFilters.q = val;
      syncSearchClear();
      void navigateTo("search", { q: val, force: true });
    });

    const searchChanged = (event) => {
      syncSearchClear();
      const val = searchInput.value;
      state.searchQuery = val;
      state.searchFilters.q = val;
      if (state.currentView === "search") {
        api.onSearchInput?.(event.isComposing);
      }
    };
    searchInput.addEventListener("input",searchChanged);
    searchInput.addEventListener("compositionend",searchChanged);

    searchInput.addEventListener("keydown", (e) => {
      if(e.isComposing)return;
      if (e.key === "Enter") {
        e.preventDefault();
        const val = searchInput.value.trim();
        state.searchQuery = val;
        state.searchFilters.q = val;
        syncSearchClear();
        void navigateTo("search", { q: val, force: true });
      }
    });
  }

  searchClear?.addEventListener("click", () => {
    if (searchInput) {
      searchInput.value = "";
      searchInput.focus();
    }
    state.searchQuery = "";
    state.searchFilters.q = "";
    syncSearchClear();
    if (state.currentView === "search") {
      api.paintSearchResults?.(state.catalogCache);
    }
  });
}

function refreshGameActivity(slug) {
  for (const view of [views.gameDetail, views.editionDetail]) {
    const game = view?.querySelector("[data-play-stats]")?.dataset.game;
    if (game && (!slug || game === slug)) void mountGameActivity(view, game);
  }
}

let checkingAction = null;
async function openRequestedAction(data) {
  if (state.currentView && state.currentView !== "deepLink" && data.installed === true &&
      (data.action === "play" || data.action === "join")) {
    checkingAction = data;
    const list = await window.playbound.getInstalled().catch(() => null);
    if (checkingAction !== data) return;
    if (readyAction(data, list)) {
      await ensureViewModule("deepLink");
      if (checkingAction !== data) return;
      checkingAction = null;
      api.renderDeepLinkView({...data, installChecked:true}, {compact:true});
      return;
    }
    checkingAction = null;
  }
  await navigateTo("deepLink", {ctx:data});
}

function wireMainEvents() {
  window.addEventListener("beforeunload", () => endGameSession());
  window.playbound.onGameExited?.((data) => {
    const slug = data?.slug;
    if (slug) setTimeout(() => refreshGameActivity(slug), 2000);
    if (!slug || !state._activeGameSession || state._activeGameSession.slug !== slug) {
      setStatus("");
      return;
    }
    endGameSession();
  });

  window.playbound.onAccount((data) => {
    if (data?.message) setStatus(data.message, data.connected === false);
    // Background library sync also emits account events. Keep a profile
    // import form intact on those ticks. Owner changes clear it in shared.js.
    const profileOpen = views.settings?.querySelector(".gp-profile:not([hidden])");
    void refreshAccountStatus().then(() => {
      onNotificationsAccountChanged();
      if (!profileOpen && state.currentView === "settings") api.renderSettingsView?.();
    });
    if (data?.connected) void loadCompatibilitySetting();
    markViewDirty(views.settings);
    /*
     * Remount Friends only on real auth flips / errors — not every library sync
     * status tick (that remount used to call syncLibraryNow again → loop).
     */
    const authFlipped =
      typeof data?.connected === "boolean" && data.connected !== state.accountState?.connected;
    const authError = data?.connected === false || Boolean(data?.error);
    if (authFlipped || authError) {
      refreshGameActivity();
      markViewDirty(views.friends);
      if (state.currentView === "friends") api.renderFriendsView?.();
    }
    if (state.currentView === "library" && /library|located|Locate/i.test(data?.message || "")) {
      markViewDirty(views.library);
      api.renderLibraryView?.();
    }
  });

  if (previewEnabled("navigation")) wirePcTransfer();
  wireWebPages();
  window.playbound.onNavigate?.((data) => {
    if (!data?.view) return;
    window.dispatchEvent(new Event("pb-setup-interrupt"));
    if (data.view === "gameDetail" && data.slug && !data.manage) {
      void openGameDetail(data.slug, data.fromView || "friends");
      return;
    }
    void navigateTo(data.view, data);
  });

  // Main activates/deactivates the actual PlayBound Controls Input Engine
  // (see applyControllerConfig in main.js); this side just needs the
  // renderer's Gamepad API polling loop running so physical frames reach it.
  window.playbound.onPlayBoundControlsActivate?.(() => {
    enablePlayBoundControlsBridge();
  });
  window.playbound.onPlayBoundControlsDeactivate?.(() => {
    disablePlayBoundControlsBridge();
  });

  window.playbound.onUpdateStatus?.((data) => {
    cancelOpeningRestart?.();
    state.updateStatus = data || { phase: "idle" };
    const phase = data?.phase;
    const patchSettingsControls = (hintText, isReady) => {
      const hintEl = document.getElementById("set-update-hint");
      if (hintEl && hintText) hintEl.textContent = hintText;
      const installBtn = document.getElementById("set-btn-install-update");
      if (installBtn) installBtn.disabled = !isReady;
      const checkBtn = document.getElementById("set-btn-check-update");
      if (checkBtn) checkBtn.disabled = false;
    };

    if (phase === "checking") {
      setStatus("Checking for updates…");
      setProgress(null);
    } else if (phase === "available") {
      setStatus(`Downloading update ${data.version}…`);
      setProgress(null);
      patchSettingsControls(`Update ${data.version} available.`, false);
    } else if (phase === "downloading") {
      const pct = Math.max(0, Math.min(100, Number(data.percent) || 0));
      setStatus(`Downloading update… ${pct}%`);
      setProgress(pct);
      patchSettingsControls(`Downloading… ${pct}%`, false);
    } else if (phase === "ready") {
      setProgress(null);
      patchSettingsControls(`Version ${data.version} downloaded.`, true);
      const idle = () => data.automatic && !interactedSinceOpen && !state._activeParty &&
        !document.hidden && !Array.from(document.querySelectorAll("dialog[open], [aria-modal=true]:not([hidden])")).some(el=>el.getClientRects().length);
      const manual = () => {
        if (state.updateStatus !== data) return;
        setStatus(`Update ${data.version} ready — click to install and restart`);
        setStatusAction("install-update");
      };
      if (!idle()) return manual();
      const bar = document.getElementById("statusbar-msg");
      if (!bar) return manual();
      let remaining = 8;
      const notice = () => `Restarting for update ${data.version} in ${remaining}s. Click anywhere or press a key to wait.`;
      setStatus(notice());
      const timer = setInterval(async () => {
        if (!idle() || state.updateStatus !== data || bar.textContent !== notice()) {
          cancelOpeningRestart?.();
          return;
        }
        if (--remaining) return setStatus(notice());
        clearInterval(timer);
        cancelOpeningRestart = undefined;
        setStatus("Restarting PlayBound…");
        try {
          if ((await window.playbound.installOpeningUpdate?.(data.version))?.ok) return;
        } catch { /* Fall back to the existing manual action. */ }
        manual();
      }, 1000);
      cancelOpeningRestart = () => {
        clearInterval(timer);
        cancelOpeningRestart = undefined;
        // Avoid making the very click that deferred the update install it.
        if (bar.textContent === notice()) {
          setStatus("Update ready. Install it from Settings or when you quit.");
        }
      };
    } else if (phase === "manual") {
      setStatus(data.message);
      setProgress(null);
      patchSettingsControls(data.message,false);
    } else if (phase === "none") {
      setStatus(data.version ? `You're up to date (v${data.version}).` : "You're up to date.");
      setProgress(null);
      patchSettingsControls("You're on the latest build (or check to confirm).", false);
    } else if (phase === "error") {
      setStatus(data.message || "Update error", true);
      setProgress(null);
      patchSettingsControls(data.message || "Update error", false);
    }
  });

  // Progress and queue snapshots arrive together several times a second.
  // Keep the model current without rebuilding the hidden queue and its art.
  let quiet = document.body.classList.contains("pulse-quiet");
  let pendingProgress = null;
  function receiveQueue(data) {
    if (quiet) state.installQueue = data;
    else setInstallQueueState(data);
  }
  window.playbound.onInstallQueueUpdated?.(receiveQueue);

  window.playbound.getInstallQueue?.().then((data) => {
    if (data) receiveQueue(data);
  }).catch(() => {});

  /*
   * Read once, so a view can name the overlay chord while it builds its HTML.
   * The default in state is the same one main.js falls back to, so a failed
   * read still leaves something true on screen.
   */
  window.playbound.getOverlayShortcut?.().then((res) => {
    if (res?.accelerator) state.overlayShortcut = res.accelerator;
  }).catch(() => {});

  /*
   * A step with no byte count still needs a number that moves.
   *
   * Extraction is the one that gets reported as a hang: a 4 GB archive is
   * several minutes of a spinner and one unchanging sentence, which is
   * indistinguishable from a stuck install. The elapsed clock is what makes
   * slow read as slow. It ticks in the renderer because the main process has
   * nothing to say during those seconds — that is the entire problem.
   */
  let phaseTicker = null;
  function stopPhaseTicker() {
    if (phaseTicker) clearInterval(phaseTicker);
    phaseTicker = null;
  }
  function tickPhase(startedAt, render) {
    stopPhaseTicker();
    const paint = () => render(startedAt ? fmtElapsed(Date.now() - startedAt) : "");
    paint();
    if (startedAt) phaseTicker = setInterval(() => { if (!quiet) paint(); }, 1000);
  }

  // Main tells us when the machine has been left alone; pollGate reads it.
  window.playbound.onSystemIdle?.((idle) => setSystemIdle(idle));

  window.addEventListener("pb-pulse-quiet", ({ detail }) => {
    quiet = detail;
    if (quiet) return;
    updateInstallQueueUI();
    if (pendingProgress) renderProgress(pendingProgress);
    pendingProgress = null;
  });
  window.playbound.onProgress((data) => {
    if (data.queue) receiveQueue(data.queue);
    // A waiting item's queue update must not interrupt the running install.
    if (data.queue?.active && data.installPercent == null) return;
    pendingProgress = null;
    if (quiet && (data.phase === "downloading" || data.phase === "extracting")) {
      stopPhaseTicker();
      pendingProgress = data;
      return;
    }
    renderProgress(data);
  });
  function renderProgress(data) {
    const {
      phase, received, total, addon, message, title, queueCount,
      bytesPerSecond, etaMs, phaseStartedAt,
    } = data;

    const overall = data.installPercent;
    const bar = overall > 0 ? overall : "indeterminate";
    const progressText = overall > 0 ? ` · ${overall}% installed` : "";
    const titlePrefix = title ? `${title}: ` : "";
    const queuedText = queueCount && queueCount > 1 ? ` · (+${queueCount - 1} queued)` : "";
    const withElapsed = (base) => (elapsed) =>
      setStatus(`${base}${elapsed ? ` · ${elapsed}` : ""}${queuedText}`);

    /*
     * Every phase stops the previous phase's clock, downloading included.
     *
     * It used to be exempt, and the exemption is what made the status bar
     * flash: "Finding the download…" starts a ticker that repaints once a
     * second, downloading sets the real byte count on every progress event,
     * and with the ticker still running the two alternated in the same line.
     * A phase that wants a clock starts its own below — tickPhase clears this
     * one first — so stopping unconditionally costs nothing.
     */
    stopPhaseTicker();

    if (phase === "resolving") {
      // Finding the release, following redirects, sometimes waiting on an
      // upstream that is simply slow. Keep the user informed with animated bar.
      tickPhase(phaseStartedAt, withElapsed(`${titlePrefix}Finding the download…`));
      setProgress(bar);
    } else if (phase === "external-handoff") {
      setStatus(message || `${titlePrefix}Opening the store — waiting for installation…`);
      setProgress(null);
    } else if (phase === "queued") {
      // No bar: this install has not started and has no progress of its own.
      setStatus(message || `${titlePrefix}Queued — waiting for current install to finish…`);
      setProgress(null);
    } else if (phase === "java") {
      setStatus(message || "Preparing Eclipse Temurin Java 17 for this game…");
      setProgress(bar);
    } else if (phase === "dosbox") {
      setStatus(message || "Preparing DOSBox to run this classic game…");
      setProgress(bar);
    } else if (phase === "retroarch") {
      setStatus(message || "Preparing RetroArch to run this game…");
      setProgress(bar);
    } else if (phase === "dotnet") {
      setStatus(message || "Preparing Microsoft's .NET runtime for this game…");
      setProgress(bar);
    } else if (phase === "steamcmd") {
      setStatus(message || "Preparing Valve SteamCMD to download game files…");
      setProgress(bar);
    } else if (phase === "compatibility") {
      setStatus(message || "Preparing this game's compatibility layer…");
      setProgress(bar);
    } else if (phase === "netbird" || phase === "vigem") {
      setStatus(message || (phase === "netbird" ? "Preparing NetBird Virtual LAN…" : "Preparing ViGEmBus controller driver…"));
      setProgress(bar);
    } else if (phase === "prerequisite") {
      setStatus(message || "Waiting for Steam…");
      setProgress(overall == null ? data.percent ?? "indeterminate" : bar);
    } else if (phase === "prerequisite-done") {
      setStatus(message || "PlayBound setup is ready.");
      setProgress(null);
    } else if (phase === "prerequisite-error") {
      setStatus(message || "PlayBound setup failed.", true);
      setProgress(null);
    } else if (phase === "downloading") {
      const filePct = total ? Math.round((received / total) * 100) : null;
      const file = addon || data.queue?.active?.addon;
      const prefix = file ? `Downloading ${file}` : "Downloading";
      const size = received == null ? "" : `${fmtBytes(received)}${total ? ` of ${fmtBytes(total)}` : ""}`;
      const eta = overall == null ? fmtEta(etaMs) : etaMs > 3000 ? fmtEta(etaMs) + " for this file" : "";
      const detail = [size, fmtRate(bytesPerSecond), eta].filter(Boolean).join(" · ");
      const percent = overall == null && filePct != null ? ` (${filePct}%)` : progressText;
      setStatus(`${titlePrefix}${prefix}${detail ? " " + detail : ""}${percent}${queuedText}`);
      setProgress(overall == null ? filePct ?? "indeterminate" : bar);
    } else if (phase === "extracting") {
      const target = addon || data.queue?.active?.addon;
      const actionText = message
        ? message.replace(/[.…]+$/, "").replace(/\s*\d{1,3}%$/, "")
        : `Unpacking ${target ? String(target).replace(/^unpacking\s+/i, "").replace(/[.…]+$/, "") : "game files"}`;
      if (data.pct != null) {
        setStatus(`${titlePrefix}${actionText}…${overall == null ? " " + data.pct + "%" : progressText}${queuedText}`);
        setProgress(overall == null ? data.pct : bar);
      } else {
        tickPhase(
          phaseStartedAt,
          withElapsed(`${titlePrefix}${actionText}… large games take a few minutes${progressText}`)
        );
        setProgress(bar);
      }
    } else if (phase === "installer-ready") {
      // Someone has a setup window open in front of them; the clock says how
      // long PlayBound has been waiting on it.
      tickPhase(phaseStartedAt, withElapsed(addon || `${titlePrefix}Waiting for the installer…`));
      setProgress(bar);
    } else if (phase === "installing-base") {
      tickPhase(phaseStartedAt, withElapsed(`${titlePrefix}Installing the base game first…`));
      setProgress(bar);
    } else if (phase === "finalizing" || phase === "installing") {
      tickPhase(phaseStartedAt, withElapsed(`${titlePrefix}${message || "Installing…"}${progressText}`));
      setProgress(bar);
    } else if (phase === "done") {
      setStatus(`${titlePrefix}Complete!`);
      setProgress(null);
    } else if (phase === "cancelled") {
      setStatus(message || `${titlePrefix}Install cancelled.`);
      setProgress(null);
    } else if (phase === "error") {
      stopPhaseTicker();
      setStatus(message || `${titlePrefix}Install failed.`, true);
      setProgress(null);
    }
  }

  window.playbound.onInstallDetected(async (data) => {
    const installing = state.installQueue?.active;
    if (!installing) setProgress(null);
    // The foreground party action owns its install receipt and error message.
    // A second sync here can finish later and overwrite its retry instructions.
    const foregroundMod = state.partyModUpdate && !data?.uninstalled;
    if (foregroundMod || installing) {
      // Still refresh the cached library and the current view below.
    } else if (data?.uninstalled) {
      setStatus("Removed from this PC.");
    } else if (data?.slug) {
      setStatus("Install detected — added to library.");
    } else if (data?.scanned != null) {
      setStatus(`Library scan found ${data.scanned} install(s).`);
    } else {
      setStatus("Installs updated.");
    }

    const returnToParty =
      !data?.uninstalled && data?.slug && (await finishPartyInstallReturn(data.slug));

    // Party readiness is computed from the server library, not from this local
    // install event. Force a receipt before repainting so the panel cannot keep
    // telling the player to install a game the launcher just found.
    if (!foregroundMod && !data?.uninstalled && data?.slug && (returnToParty || state.currentView === "friends" || state._activeParty)) {
      const synced = await window.playbound.syncLibraryNow?.({ quiet: true, force: true }).catch(() => null);
      if ((!synced?.connected || synced?.error) && !state.partyModUpdate) {
        setStatus("Installed locally, but library sync is incomplete. Sign in or retry library sync before joining.", true);
      }
    }

    if (data?.slug) {
      cacheInvalidate(`game:${data.slug}`);
      cacheInvalidate(`editions:${data.slug}`);
    } else {
      cacheInvalidate("game");
      cacheInvalidate("editions");
    }
    cacheInvalidate("installed");
    api.refreshCatalogInstalls?.();
    cacheInvalidate("installedMods");
    markViewDirty(views.library, views.gameDetail, views.editionDetail);
    if (state.currentView === "editionDetail" && state.currentEditionDetail?.gameSlug === data?.slug) {
      api.renderEditionDetailView?.(
        state.currentEditionDetail.gameSlug,
        state.currentEditionDetail.editionSlug,
        { force: true }
      );
    } else if (state.currentView === "gameDetail" && state.currentDetailSlug === data?.slug) {
      api.renderGameDetailView?.(data.slug, { force: true });
    } else if (state.currentView === "library") api.renderLibraryView?.();
    else if (state.currentView === "home") api.paintHomeGrids?.(state.catalogCache, state.recentCache);
    /* Party config-sync needs a fresh poll after install so “wrong version” clears. */
    if (returnToParty || state.currentView === "friends" || state._activeParty) {
      const areaSlot = document.getElementById("friends-party-area");
      if (areaSlot) areaSlot.dataset.sig = "";
      void api.refreshFriendsData?.();
    }
  });

  window.playbound.onInstallScan?.((data) => {
    const phase = data?.phase;
    if (phase === "queued") {
      if (data.message) setStatus(data.message);
      return;
    }
    if (phase === "scanning" || phase === "waiting") {
      if (data.message) setStatus(data.message);
      else if (data.slug) setStatus(`Searching for ${data.slug}…`);
      return;
    }
    if (phase === "pending") {
      if (data.message) setStatus(data.message);
      else if (data.slug) setStatus(`Waiting for ${data.slug} install…`);
    } else if (phase === "needs-locate") {
      setStatus(
        data.message ||
          (data.slug
            ? `Couldn't find ${data.slug} automatically — ${selectExecutableLabel().toLowerCase()} in Library.`
            : `Couldn't find the install — ${selectExecutableLabel().toLowerCase()} in Library.`),
        true
      );
    } else if (phase === "dismissed") {
      setStatus("Removed from Library.");
    }
    if (data?.slug) {
      cacheInvalidate(`game:${data.slug}`);
      cacheInvalidate(`editions:${data.slug}`);
    }
    cacheInvalidate("installed");
    api.refreshCatalogInstalls?.();
    cacheInvalidate("installedMods");
    markViewDirty(views.library, views.gameDetail);
    if (state.currentView === "library") api.renderLibraryView?.();
    else if (state.currentView === "home") api.paintHomeGrids?.(state.catalogCache, state.recentCache);
    else if (state.currentView === "gameDetail" && data?.slug && state.currentDetailSlug === data.slug) {
      api.renderGameDetailView?.(data.slug, { force: true });
    }
  });

  window.playbound.onInstallDetectFailed?.((data) => {
    const name = data?.slug || "the game";
    setStatus(
      `Couldn't auto-detect ${name}. Open Library and click ${selectExecutableLabel()} to locate it.`,
      true
    );
    if (data?.slug) {
      cacheInvalidate(`game:${data.slug}`);
      cacheInvalidate(`editions:${data.slug}`);
    }
    cacheInvalidate("installed");
    api.refreshCatalogInstalls?.();
    cacheInvalidate("installedMods");
    markViewDirty(views.library, views.gameDetail);
    if (state.currentView === "library") api.renderLibraryView?.();
    else if (state.currentView === "gameDetail" && data?.slug && state.currentDetailSlug === data.slug) {
      api.renderGameDetailView?.(data.slug, { force: true });
    }
  });

  window.playbound.onContext((data) => {
    const compact = views.deepLink.classList.contains("pb-ready-action");
    if ((checkingAction || compact) && data && isSameDeepLinkContext(state.deepLinkCtx, data)) return;
    checkingAction = null;
    if (compact) api.dismissReadyAction?.();
    if (data) {
      window.dispatchEvent(new Event("pb-setup-interrupt"));
      if (data.action === "install" && data.slug) {
        state.deepLinkCtx = data;
        if (data.editionSlug) {
          void api.openEditionDetail?.(data.slug, data.editionSlug);
        } else {
          void api.openGameDetail?.(data.slug);
        }
        void handleContextInstall(data);
        return;
      }
      const same =
        state.currentView === "deepLink" && isSameDeepLinkContext(state.deepLinkCtx, data);
      state.deepLinkCtx = data;
      // Remounting this panel auto-starts install/mod-install. A second
      // identical context event must not start a second download.
      if (same) return;
      void openRequestedAction(data);
    } else if (state.currentView === "deepLink") {
      void navigateTo("home");
    }
  });

  window.playbound.onCatalogUpdated?.((list) => {
    setCatalogCache(list);
    if (state.currentView === "home") api.paintHomeGrids?.(state.catalogCache, state.recentCache);
    else if (state.currentView === "games") api.paintGamesGrid?.(state.catalogCache);
    else if (state.currentView === "editions") api.renderEditionsView?.();
    else if (state.currentView === "search") api.paintSearchResults?.(state.catalogCache);
    else if (state.currentView === "library") api.renderLibraryView?.();
  });
}

/**
 * Tell the main process which controllers are connected.
 *
 * The Gamepad API lives only in this context, and it deliberately reports
 * nothing until a pad has been interacted with — so this reports at startup,
 * on connect/disconnect, and once more after a short delay to catch a pad that
 * was already plugged in before the window existed.
 *
 * Main uses this to write bindings into games that keep them in a config file,
 * so the player does not rebind the same pad in every game.
 */
function wireGamepadReporting() {
  const report = () => {
    try {
      const pads = Array.from(navigator.getGamepads?.() || [])
        .filter(Boolean)
        .map((p) => ({ id: p.id, mapping: p.mapping, connected: p.connected }));
      void window.playbound.reportGamepads?.(pads);
    } catch {
      /* Never block the UI over a controller. */
    }
  };
  window.addEventListener("gamepadconnected", report);
  window.addEventListener("gamepaddisconnected", report);
  report();
  // A pad connected before this window opened stays silent until it is used.
  window.setTimeout(report, 3000);
}

const activeContextInstalls = new Set();

async function handleContextInstall(ctx) {
  if (!ctx || !ctx.slug) return;
  const key = `${ctx.slug}::${ctx.editionSlug || ""}`;
  if (activeContextInstalls.has(key)) {
    const title = ctx.entry?.title || ctx.slug;
    setStatus(`${title} is already installing — see the queue in the status bar.`);
    return;
  }
  activeContextInstalls.add(key);

  const title = ctx.entry?.title || ctx.slug;
  setStatus(`Installing ${title}…`);
  setProgress("indeterminate");

  try {
    const addons = Array.isArray(ctx.addons) ? ctx.addons : [];
    const res = await window.playbound.install(ctx.slug, null, ctx.editionSlug || null, addons);
    try {
      await window.playbound.clearContext();
    } catch {}

    if (res?.status === "cancelled") {
      setStatus(res.note || "Install cancelled.");
      setProgress(null);
      return;
    }

    if (res?.status === "installer-opened") {
      setStatus("Installer opened — waiting for installer to finish…");
      setProgress(null);
      if (ctx.editionSlug) {
        void api.openEditionDetail?.(ctx.slug, ctx.editionSlug);
      } else {
        void api.openGameDetail?.(ctx.slug);
      }
      return;
    }

    if (res?.status === "installed") {
      setStatus(res.note || "Install complete!");
      setProgress(null);
      const mods = Array.isArray(ctx.modSlugs) ? ctx.modSlugs : [];
      if (mods.length > 0) {
        for (let i = 0; i < mods.length; i++) {
          setStatus(`Installing mod ${i + 1} of ${mods.length}…`);
          try {
            await window.playbound.installMod(mods[i], null);
          } catch (err) {
            console.warn(`install-mod ${mods[i]} failed:`, err?.message || err);
          }
        }
        setStatus(`Install complete — ${mods.length} mod${mods.length === 1 ? "" : "s"} added.`);
      }
      if (await api.finishPartyInstallReturn?.(ctx.slug)) {
        // Party return handled
      } else if (ctx.editionSlug) {
        void api.openEditionDetail?.(ctx.slug, ctx.editionSlug);
      } else {
        void api.openGameDetail?.(ctx.slug);
      }
    }
  } catch (err) {
    setStatus(err?.message || String(err), true);
    setProgress(null);
  } finally {
    activeContextInstalls.delete(key);
  }
}

async function boot() {
  // Overlap the catalog IPC round trip with local shell and input binding.
  const bootstrap = window.playbound.getBootstrapState?.().catch(() => null);
  document.querySelectorAll('link[href*="fonts.googleapis.com"]').forEach((el) => {
    el.media = "all";
  });
  wireShell();
  wireMainEvents();
  window.playbound.onDaggerfallBaseChoice?.(({ requestId, name }) => {
    void promptDaggerfallBaseChoice(String(name || "this edition"))
      .then((choice) => window.playbound.replyDaggerfallBaseChoice(requestId, choice))
      .catch(() => window.playbound.replyDaggerfallBaseChoice(requestId, "cancel"));
  });
  wireBrandedPrompts();
  wireGamepadReporting();
  wireNotifications();

  const bootState = await bootstrap;

  if (bootState) {
    setCatalogCache(bootState.catalog);
    state.recentCache = Array.isArray(bootState.recent) ? bootState.recent : [];
    applyCompatibilitySetting(bootState.settings);
    applyDiscoverySetting(bootState.settings);
    applyAccountToSidebar(bootState.account);
    if (bootState.localMachinePilot) {
      await navigateTo('myServers');
    } else if (bootState.context) {
      state.deepLinkCtx = bootState.context;
      if (bootState.context.action === "install" && bootState.context.slug) {
        if (bootState.context.editionSlug) {
          await api.openEditionDetail?.(bootState.context.slug, bootState.context.editionSlug);
        } else {
          await api.openGameDetail?.(bootState.context.slug);
        }
        void handleContextInstall(bootState.context);
      } else {
        await navigateTo("deepLink", { ctx: bootState.context });
      }
    } else {
      await navigateTo("home");
    }
  } else {
    await navigateTo("home");
  }

  /*
   * The notification poll is gated on being signed in, and wireNotifications()
   * runs before the account is known — so on a cold start with an already
   * signed-in session it saw connected:false, skipped starting its timer, and
   * nothing ever started it again. onAccount only fires on an auth *flip*
   * (sign in / sign out), which never happens when you were already signed in
   * from the last session, so the bell badge stayed empty until you clicked it.
   * Kick the poll once the account is actually resolved, same as the
   * onAccount path already does.
   */
  const accountReady = refreshAccountStatus();
  void accountReady.then(() => onNotificationsAccountChanged());

  // Never cover an invite, store handoff or install requested by a deep link.
  if (bootState && !bootState.localMachinePilot && !bootState.context) void maybeShowFirstRunSetup();

  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 400));
  idle(() => {
    // View modules load on demand. Keep the background session listeners.
    /*
     * Couch's WebRTC answerer is meant to run "any launcher view" (see its
     * own docstring) — but it only ever gets wired by an incidental caller
     * (opening the Couch view, phone-controller flow, a friends party).
     * PlayBound Remote Play creates a session straight from the main
     * process with no renderer interaction at all, so nothing wired it —
     * the host's video/audio offer sat unanswered forever. Preload it here
     * so the listener is always registered; with no active session this is
     * a harmless no-op (ensureCouchBackground just confirms nothing to poll).
     */
    void import("./views/couch.js").then((m) => m.ensureCouchBackground());
    // Friends' first open waited on /api/party-sync; warm it while idle.
    void accountReady
      .then(() => import("./views/friends.js"))
      .then((m) => m.prefetchFriendsBundle?.())
      .catch(() => {});

  });
}

void boot().then(()=>{
  document.body.dataset.launchReady=state.deepLinkCtx?"link":"home";
  window.dispatchEvent(new Event("pb-launch-ready"));
});
