import { uiIcon } from "../uiIcons.js";
import { enabled } from "../preview.js";
import { mountPartySchedule } from "./partySchedule.js";
import { playNavigation } from "../playNavigation.js";
import { partyStore } from "../partyStore.js";
import {
  api,
  escapeHtml,
  markViewReady,
  setStatus,
  state,
  views,
} from "../shared.js";
import {
  buildServersBrowserHtml,
  refreshServersPickersAndList,
  wireServersBrowser,
} from "./servers.js";
import { readyInstalledGameSlugs } from "../multiplayerInstalled.js";

let _cachedActivity = null;
let _cachedParties = [];
let _cachedEvents = [];
let loadGeneration = 0;
let recheckTimer;

function drawerOpen() {
  return state.multiplayerState.createPartyOpen || state.multiplayerState.ltpDrawerOpen || Boolean(document.querySelector("#mp-live-party:not([hidden])"));
}
let _liveLookingCount = null;
let _activeParty = null;
let creatingParty = false;

api.partyClosed = () => {
  _activeParty = null;
  if (state.currentView === "multiplayer") paintMultiplayerView(views.multiplayer);
};

api.clearPlayAccount = () => {
  ++loadGeneration;
  _activeParty = null;
  _cachedParties = [];
  _cachedEvents = [];
  _cachedActivity = null;
  state.multiplayerState.createPartyOpen = false;
  state.multiplayerState.ltpDrawerOpen = false;
  state.multiplayerState.ltpSelectedSlugs = [];
  state.multiplayerState.ltpActive = false;
  views.multiplayer.replaceChildren();
  if (state.currentView === "multiplayer") void renderMultiplayerView(state.currentViewParams);
};

function formatEventDate(isoStr) {
  if (!isoStr) return "";
  try {
    const d = new Date(isoStr);
    return d.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return String(isoStr);
  }
}

async function loadMultiplayerData() {
  clearTimeout(recheckTimer);
  const generation = ++loadGeneration;
  const [firstActivity, lfgRes, partiesRes, eventsRes, installed, lookingCount] = await Promise.all([
    window.playbound.getMultiplayerActivity?.().catch(() => null),
    window.playbound.getLfg?.().catch(() => null),
    window.playbound.getParties?.({ includeDiscoverable: true }).catch(() => null),
    window.playbound.getEvents?.().catch(() => null),
    window.playbound.getInstalled?.().catch(() => []),
    window.playbound.getLookingToPartyCount?.().catch(() => null),
  ]);

  if (generation !== loadGeneration) return false;
  // Retry a cold feed once. A slower response must never replace a newer visit.
  const activity = !firstActivity?.error && firstActivity ? firstActivity
    : !_cachedActivity ? await window.playbound.getMultiplayerActivity?.().catch(() => null) : null;
  if (generation !== loadGeneration) return false;
  if (Number.isFinite(lookingCount?.count)) _liveLookingCount = lookingCount.count;
  state._installedGameSlugs = readyInstalledGameSlugs(installed);
  if (activity && !activity.error) _cachedActivity = activity;
  if (lfgRes && !lfgRes.error) {
    if (lfgRes.myLfg && !state.multiplayerState.ltpDrawerOpen) {
      state.multiplayerState.ltpActive = Boolean(lfgRes.myLfg.active);
      state.multiplayerState.ltpSelectedSlugs = Array.isArray(lfgRes.myLfg.gameSlugs)
        ? lfgRes.myLfg.gameSlugs
        : lfgRes.myLfg.gameSlug
        ? [lfgRes.myLfg.gameSlug]
        : [];
    }
    if (Array.isArray(lfgRes.discoverableParties)) {
      _cachedParties = lfgRes.discoverableParties;
    }
  }
  if (partiesRes && !partiesRes.error) {
    if (Array.isArray(partiesRes.parties)) {
      _cachedParties = partiesRes.parties;
    }
    _activeParty = partiesRes.activeParty || partiesRes.myParties?.[0] || null;
  }
  if (eventsRes && Array.isArray(eventsRes.events)) {
    _cachedEvents = eventsRes.events;
  }
  return true;
}

// The Installed only switch lives in the server browser's header; repaint the hub when it flips.
document.addEventListener("playbound:installed-only", () => {
  if (state.currentView === "multiplayer" && views.multiplayer) paintMultiplayerView(views.multiplayer);
});

export async function renderMultiplayerView(params = {}) {
  const container = views.multiplayer;
  if (!container) return;

  if (params.game) {
    state.serversState.selectedSlug = params.game;
    state.serversState.selectedModSlug = "";
  }

  // Initial paint with shell / cached state
  paintMultiplayerView(container);

  // Fetch live multiplayer data
  if (!await loadMultiplayerData() || state.currentView !== "multiplayer") return;
  const generation = loadGeneration;
  markViewReady(container);
  if (drawerOpen()) return;
  paintMultiplayerView(container);
  if (params.tab === "servers" && state.currentView === "multiplayer") {
    container.querySelector("#mp-overview-servers-sec")?.scrollIntoView({block:"start"});
  }

  /*
   * The first answer can be last time's snapshot (the site recomputes slowly), so look once more
   * after the live one has had time to land, unless the player is in the middle of a drawer.
   */
  let rechecks = 0;
  const recheck = async () => {
    rechecks += 1;
    const stale = () => generation !== loadGeneration || state.currentView !== "multiplayer" || state.currentViewParams?.tab === "schedule" || drawerOpen();
    if (stale()) return;
    const [next, count] = await Promise.all([
      window.playbound.getMultiplayerActivity?.().catch(() => null),
      window.playbound.getLookingToPartyCount?.().catch(() => null),
    ]);
    if (stale()) return;
    const countChanged = Number.isFinite(count?.count) && _liveLookingCount !== count.count;
    if (countChanged) _liveLookingCount = count.count;
    if (next && !next.error && (!_cachedActivity || next.asOf !== _cachedActivity.asOf)) {
      _cachedActivity = next;
      paintMultiplayerView(container);
    } else if (countChanged) {
      // Updating this single number must not restart the embedded server browser.
      const counter = container.querySelector("#mp-looking-count");
      if (counter) counter.textContent = count.count.toLocaleString();
    }
    if (!_cachedActivity && rechecks < 6) recheckTimer = setTimeout(recheck, 10000);
  };
  recheckTimer = setTimeout(recheck, 12000);

  /*
   * No background refresh. Each repaint re-wired the embedded server browser,
   * which refetched the list every 30s; the browser now loads once from the
   * server-side cache and refreshes only on its own Refresh button.
   */
}

function paintMultiplayerView(container) {
  const activityGames = _cachedActivity?.games || [];
  const hasActivity = Boolean(_cachedActivity && (_cachedActivity.summary || activityGames.length));
  // Totals come from the summary; if a response ever lacks it, add up the per-game rows instead of showing zeros.
  const summary = {
    totalServerPlayers: activityGames.reduce((n, g) => n + (g.serverPlayerCount || 0), 0),
    totalServersOnline: activityGames.reduce((n, g) => n + (g.serversOnline || 0), 0),
    totalOpenParties: activityGames.reduce((n, g) => n + (g.openPartyCount || 0), 0),
    totalUsersLooking: activityGames.reduce((n, g) => n + (g.usersLookingCount || 0), 0),
    ..._cachedActivity?.summary,
  };
  const stat = (n) => (hasActivity ? Number(n || 0).toLocaleString() : "—");
  const ltpActive = state.multiplayerState.ltpActive;
  const party = partyStore.current || _activeParty;
  const inParty = Boolean(party?.id);
  const ltpDrawerOpen = !inParty && state.multiplayerState.ltpDrawerOpen;
  const createPartyOpen = !inParty && state.multiplayerState.createPartyOpen;

  container.innerHTML = `
    <div class="mp-hub-container">
      <!-- Header Banner -->
      <div class="mp-hub-banner">
        <div class="mp-hub-banner-top">
          <div class="mp-hub-banner-text">
            <div class="mp-hub-badge">
              ${uiIcon("multiplayer", "", 16)}
              <span>Multiplayer Hub</span>
            </div>
            <h1 class="mp-hub-title">${enabled("party")?"Play together":"Multiplayer"}</h1>
            <p class="mp-hub-desc">
              Join open parties, jump into live community game servers, or raise your hand with Looking to Party to get matched.
            </p>
          </div>

          <div class="mp-hub-actions" ${inParty ? 'style="display:none"' : ""}>
            <button type="button" id="mp-btn-start-party" class="btn-primary mp-action-btn">
              ${uiIcon("plus", "", 17)}
              ${createPartyOpen ? "Close Party Panel" : "Start Party"}
            </button>
            <button type="button" id="mp-btn-ltp" class="btn-secondary mp-action-btn ${ltpActive ? "mp-ltp-active" : ""}">
              ${uiIcon("radio", "", 17)}
              ${ltpActive ? "Looking to Party (Active)" : "Looking to Party"}
            </button>
          </div>
        </div>

        <!-- Real-Time Metrics Bar -->
        <div class="mp-hub-stat-grid" id="mp-hub-stat-grid">
          <div class="mp-hub-stat-card">
            <div class="mp-hub-stat-label">
              ${uiIcon("servers", "", 16)}
              <span>Tracked Server Players</span>
            </div>
            <div class="mp-hub-stat-val text-cyan">${stat(summary.totalServerPlayers)}</div>
          </div>

          <div class="mp-hub-stat-card">
            <div class="mp-hub-stat-label">
              ${uiIcon("friends", "", 16)}
              <span>Open Parties</span>
            </div>
            <div class="mp-hub-stat-val text-primary">${stat(summary.totalOpenParties)}</div>
          </div>

          <div class="mp-hub-stat-card">
            <div class="mp-hub-stat-label">
              ${uiIcon("radio", "", 16)}
              <span>Users Looking to Party</span>
            </div>
            <div class="mp-hub-stat-val text-amber" id="mp-looking-count">${_liveLookingCount?.toLocaleString() ?? stat(summary.totalUsersLooking)}</div>
          </div>

          <div class="mp-hub-stat-card">
            <div class="mp-hub-stat-label">
              ${uiIcon("servers", "", 16)}
              <span>Servers Online</span>
            </div>
            <div class="mp-hub-stat-val">${stat(summary.totalServersOnline)}</div>
          </div>
        </div>
      </div>

      <!-- Active Party Alert Banner -->
      ${
        party
          ? `<div class="mp-active-party-bar">
              <div class="mp-active-party-info">
                <span class="chip chip-accent" style="font-weight: 800;">PARTY</span>
                <div>
                  <strong>You are in an active party for ${escapeHtml(party.gameTitle || party.gameSlug || "Game")}</strong>
                  <span class="mp-party-sub">${party.members?.length || 1} / ${party.maxSize || 8} players · Status: ${escapeHtml(party.status || "ready")}</span>
                </div>
              </div>
              <button type="button" class="btn-primary btn-sm" id="mp-btn-go-party">Open Party View →</button>
            </div>`
          : ""
      }

      <!-- Expandable Start Party Drawer -->
      <div id="mp-create-party-drawer" class="mp-drawer ${createPartyOpen ? "open" : "hidden"}">
        <div class="mp-drawer-head">
          <div>
            <h3>Start a PlayBound Party</h3>
            <p>Parties coordinate players, sync game editions &amp; mods, and launch directly together into servers or host sessions.</p>
          </div>
          <button type="button" class="mp-drawer-close" id="mp-close-party-drawer">${uiIcon("x")}</button>
        </div>
        <div class="mp-drawer-body">
          <div class="mp-form-row">
            <div class="mp-form-field">
              <label>Game</label>
              <select id="mp-party-game-select" class="input-text">
                <option value="">Choose a game (optional)…</option>
                ${(_cachedActivity?.games || []).map((g) => `<option value="${escapeHtml(g.gameSlug)}" ${g.gameSlug === state.multiplayerState.selectedGameForParty ? "selected" : ""}>${escapeHtml(g.gameTitle)}</option>`).join("")}
              </select>
            </div>
            <div class="mp-form-field">
              <label>Visibility</label>
              <select id="mp-party-vis-select" class="input-text">
                <option value="public" selected>Public (Show in Hub &amp; Parties list)</option>
                <option value="friends">Friends Only</option>
                <option value="invite_only">Invite Only</option>
              </select>
            </div>
          </div>
          <div class="mp-drawer-actions">
            <button type="button" id="mp-submit-create-party" class="btn-primary">Create &amp; Open Party</button>
          </div>
        </div>
      </div>

      <!-- Expandable Looking to Party Drawer -->
      <div id="mp-ltp-drawer" class="mp-drawer ${ltpDrawerOpen ? "open" : "hidden"}">
        <div class="mp-drawer-head">
          <div>
            <div class="chip chip-amber" style="display:inline-flex; align-items:center; gap:4px; font-size:11px; margin-bottom:4px;">
              <span class="dot" style="background:#fbbf24;"></span> Looking to Party Matchmaking
            </div>
            <h3>What games do you want to play right now?</h3>
            <p>Your PlayBound username and game picks appear in #find-players on the PlayBound Discord for up to an hour. You can hide your name in Friends → Privacy. Signed-in players can also see your installed games. ${_cachedActivity?.roomOffers ? "Pick games for public room suggestions." : "Pick games to find other players."}</p>
          </div>
          <button type="button" class="mp-drawer-close" id="mp-close-ltp-drawer">${uiIcon("x")}</button>
        </div>

        <div class="mp-drawer-body">
          <div class="mp-ltp-selected-wrap">
            <span class="mp-ltp-selected-label">Selected (${state.multiplayerState.ltpSelectedSlugs.length}):</span>
            <div class="mp-ltp-chips-row" id="mp-ltp-chips-row">
              ${renderLtpSelection()}
            </div>
          </div>

          <div class="mp-ltp-search-wrap">
            <input type="search" id="mp-ltp-search-input" class="input-text" placeholder="Search multiplayer games to add…" />
            <div class="mp-ltp-picker-grid" id="mp-ltp-picker-grid">
              ${renderLtpGameChips("")}
            </div>
          </div>

          <div class="mp-drawer-actions" style="justify-content: space-between;">
            <span class="view-sub" style="margin:0">Expires automatically after 60 minutes.</span>
            <div style="display:flex; gap:8px;">
              ${
                ltpActive
                  ? `<button type="button" id="mp-stop-ltp-btn" class="btn-secondary btn-danger-soft">Stop Looking</button>`
                  : ""
              }
              <button type="button" id="mp-save-ltp-btn" class="btn-primary" style="background: #f59e0b; color: #000; font-weight: 800;">
                ${ltpActive ? "Update Looking Status" : "Start Looking to Party"}
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Live & starting-soon events replace the old All Activity / Games / Server Browser / Events tabs. -->
      ${enabled("party") ? '<div id="mp-schedule" hidden></div>' : renderSoonEventsSection()}

      <!-- Tab Content Area -->
      <div id="mp-tab-content-area" class="mp-tab-content-area"></div>
    </div>
  `;

  bindHeaderListeners();
  bindSoonEvents();
  paintTabContent();
  if(enabled("party")){
    showPlaySection(state.currentViewParams?.tab);
    container.querySelector("#mp-open-friends")?.parentElement.remove();
    const parties=container.querySelector(".site-multiplayer-main .mp-section");
    if(parties){
      parties.querySelector(".view-sub")?.remove();
      const empty=parties.querySelector(".mp-empty-card p");
      if(empty && !state.multiplayerState.installedOnly)empty.textContent="No open parties yet. Start one or join a server below.";
    }
  }
}

function showPlaySection(tab) {
  const container = views.multiplayer;
  const host = container.querySelector("#mp-schedule");
  if (!host) return;
  const scheduled = tab === "schedule";
  const focusTab = container.querySelector(".pb-play-navigation :focus")?.dataset.playView;
  const bar = playNavigation(scheduled ? "schedule" : "parties");
  container.querySelector(".pb-play-navigation")?.remove();
  container.querySelector(".mp-hub-banner-top").after(bar);
  if (focusTab) bar.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
  host.hidden = !scheduled;
  container.querySelector("#mp-tab-content-area").hidden = scheduled;
  host.replaceChildren();
  if (scheduled) {
    const content = document.createElement("div");
    host.append(content);
    mountPartySchedule(content);
  }
}
api.showPlaySection = showPlaySection;

function renderLtpGameChips(query) {
  const q = (query || "").trim().toLowerCase();
  const allGames = _cachedActivity?.games || [];
  const selected = new Set(state.multiplayerState.ltpSelectedSlugs);
  const installed = state._installedGameSlugs || new Set();

  const filtered = allGames.filter((g) => {
    if (!q) return true;
    return (
      (g.gameTitle || "").toLowerCase().includes(q) ||
      (g.genre || "").toLowerCase().includes(q) ||
      (Array.isArray(g.tags) && g.tags.some((t) => t.toLowerCase().includes(q)))
    );
  });

  // Prioritize installed multiplayer games first
  filtered.sort((a, b) => {
    const aInstalled = installed.has(a.gameSlug) ? 1 : 0;
    const bInstalled = installed.has(b.gameSlug) ? 1 : 0;
    if (aInstalled !== bInstalled) {
      return bInstalled - aInstalled;
    }
    return (a.gameTitle || "").localeCompare(b.gameTitle || "");
  });

  return filtered.slice(0, 32).map((g) => {
    const isSel = selected.has(g.gameSlug);
    const isInst = installed.has(g.gameSlug);
    return `
      <button type="button" class="mp-ltp-toggle-btn ${isSel ? "selected" : ""} ${isInst && !isSel ? "installed" : ""}" data-slug="${escapeHtml(g.gameSlug)}" title="${isInst ? "Installed · " + escapeHtml(g.gameTitle) : escapeHtml(g.gameTitle)}">
        ${isInst && !isSel ? `<span class="mp-ltp-inst-dot" title="Installed"></span>` : ""}
        ${escapeHtml(g.gameTitle)}
      </button>
    `;
  }).join("");
}

function bindHeaderListeners() {
  document.getElementById("mp-btn-start-party")?.addEventListener("click", () => {
    state.multiplayerState.createPartyOpen = !state.multiplayerState.createPartyOpen;
    state.multiplayerState.ltpDrawerOpen = false;
    paintMultiplayerView(views.multiplayer);
  });

  document.getElementById("mp-btn-ltp")?.addEventListener("click", () => {
    state.multiplayerState.ltpDrawerOpen = !state.multiplayerState.ltpDrawerOpen;
    state.multiplayerState.createPartyOpen = false;
    paintMultiplayerView(views.multiplayer);
  });

  document.getElementById("mp-close-party-drawer")?.addEventListener("click", () => {
    state.multiplayerState.createPartyOpen = false;
    paintMultiplayerView(views.multiplayer);
  });

  document.getElementById("mp-close-ltp-drawer")?.addEventListener("click", () => {
    state.multiplayerState.ltpDrawerOpen = false;
    paintMultiplayerView(views.multiplayer);
  });

  document.getElementById("mp-btn-go-party")?.addEventListener("click", () => {
    void api.openPartyHere((partyStore.current || _activeParty)?.id);
  });
  // Create party submit
  document.getElementById("mp-submit-create-party")?.addEventListener("click", async () => {
    if (creatingParty || partyStore.current || _activeParty) return;
    creatingParty = true;
    const button = document.getElementById("mp-submit-create-party");
    button.disabled = true;
    const owner = state.accountState.userId;
    const gameSelect = document.getElementById("mp-party-game-select");
    const visSelect = document.getElementById("mp-party-vis-select");
    const gameSlug = gameSelect?.value || null;
    const visibility = visSelect?.value || "public";

    setStatus("Creating party…");
    try {
      const res = await window.playbound.createParty?.({
        gameSlug,
        visibility,
        maxSize: 8,
      });
      if (res?.error || !res?.party?.id) throw new Error(res?.error || "Failed to create party");
      if (owner !== state.accountState.userId) return;
      _activeParty = res.party;
      partyStore.set(res.party);
      setStatus("Party created!");
      state.multiplayerState.createPartyOpen = false;
      if (state.currentView !== "multiplayer") return;
      paintMultiplayerView(views.multiplayer);
      await api.openPartyHere(res.party.id);
    } catch (err) {
      setStatus(err?.message || "Failed to create party", true);
    } finally {
      creatingParty = false;
      button.disabled = false;
    }
  });

  // LTP Search
  const ltpInput = document.getElementById("mp-ltp-search-input");
  if (ltpInput) {
    ltpInput.oninput = (e) => {
      const picker = document.getElementById("mp-ltp-picker-grid");
      if (picker) {
        picker.innerHTML = renderLtpGameChips(e.target.value);
      }
    };
  }

  wireLtpChipListeners();

  // Save LTP
  document.getElementById("mp-save-ltp-btn")?.addEventListener("click", async () => {
    setStatus("Updating looking for players status…");
    try {
      const slugs = state.multiplayerState.ltpSelectedSlugs;
      const res = await window.playbound.setLfg?.(true, slugs);
      if (res?.error) {
        setStatus(res.error, true);
        return;
      }
      state.multiplayerState.ltpActive = true;
      state.multiplayerState.ltpDrawerOpen = false;
      setStatus("Looking to Party active!");
      if (await loadMultiplayerData() && state.currentView === "multiplayer" && !drawerOpen()) {
        paintMultiplayerView(views.multiplayer);
      }
    } catch (err) {
      setStatus(err?.message || "Failed to update Looking to Party", true);
    }
  });

  // Stop LTP
  document.getElementById("mp-stop-ltp-btn")?.addEventListener("click", async () => {
    setStatus("Stopping looking status…");
    try {
      const result = await window.playbound.setLfg?.(false, []);
      if (result?.error) {
        setStatus(result.error, true);
        return;
      }
      state.multiplayerState.ltpActive = false;
      state.multiplayerState.ltpDrawerOpen = false;
      setStatus("Looking to Party disabled.");
      if (await loadMultiplayerData() && state.currentView === "multiplayer" && !drawerOpen()) {
        paintMultiplayerView(views.multiplayer);
      }
    } catch (err) {
      setStatus(err?.message || "Failed to stop Looking to Party", true);
    }
  });

  // Global Installed Only Filter
  const installedFilter = document.getElementById("mp-installed-filter");
  if (installedFilter) {
    installedFilter.onchange = (e) => {
      const checked = Boolean(e.target.checked);
      state.multiplayerState.installedOnly = checked;
      state.serversState.installedOnly = checked;
      state.serversState.pingById = {};
      paintMultiplayerView(views.multiplayer);
      if (typeof refreshServersPickersAndList === "function") {
        void refreshServersPickersAndList();
      }
    };
  }
}

function renderLtpSelection() {
  const selected = state.multiplayerState.ltpSelectedSlugs;
  if (!selected.length) return '<span class="mp-ltp-empty-hint">No games selected</span>';
  const titles = new Map((_cachedActivity?.games || []).map(game => [game.gameSlug, game.gameTitle]));
  return selected.map(slug => {
    const title = escapeHtml(titles.get(slug) || slug);
    return `<span class="mp-ltp-selected-chip">
      ${title}
      <button type="button" class="mp-chip-remove" aria-label="Remove ${title}" data-slug="${escapeHtml(slug)}">${uiIcon("x")}</button>
    </span>`;
  }).join("");
}

function wireLtpChipListeners() {
  // The picker contents change with each search. Bind once to the drawer.
  const drawer = document.getElementById("mp-ltp-drawer");
  if (!drawer) return;
  drawer.addEventListener("click", event => {
    const button = event.target.closest(".mp-ltp-toggle-btn, .mp-chip-remove");
    const slug = button?.dataset.slug;
    if (!slug) return;
    const selected = new Set(state.multiplayerState.ltpSelectedSlugs);
    if (button.classList.contains("mp-chip-remove") || selected.has(slug)) selected.delete(slug);
    else selected.add(slug);
    state.multiplayerState.ltpSelectedSlugs = [...selected];
    drawer.querySelector(".mp-ltp-selected-label").textContent = `Selected (${selected.size}):`;
    drawer.querySelector("#mp-ltp-chips-row").innerHTML = renderLtpSelection();
    const toggle = drawer.querySelector(`.mp-ltp-toggle-btn[data-slug="${CSS.escape(slug)}"]`);
    if (!toggle) return;
    const installed = state._installedGameSlugs?.has(slug) && !selected.has(slug);
    toggle.classList.toggle("selected", selected.has(slug));
    toggle.classList.toggle("installed", !!installed);
    if (installed && !toggle.querySelector(".mp-ltp-inst-dot")) {
      toggle.insertAdjacentHTML("afterbegin", '<span class="mp-ltp-inst-dot" title="Installed"></span>');
    } else if (!installed) {
      toggle.querySelector(".mp-ltp-inst-dot")?.remove();
    }
  });
}

function paintTabContent() {
  const container = document.getElementById("mp-tab-content-area");
  if (container) paintOverviewTab(container);
}

async function paintRooms(panel, cursor = "") {
  if (!panel?.isConnected) return;
  panel.hidden = false;
  panel.textContent = "Loading public rooms…";
  const page = await window.playbound.getRoomDirectory(cursor).catch(() => null);
  if (!panel.isConnected) return;
  const rooms = (page?.items || []).filter(room =>
    !state.multiplayerState.installedOnly || state._installedGameSlugs?.has(room.game));
  panel.innerHTML = '<div class="section-header"><h2>Public rooms</h2><button class="btn-secondary">Refresh</button></div>';
  panel.querySelector("button").onclick = () => paintRooms(panel);
  if (!page?.sources?.fresh || page.sources.stale || page.sources.unavailable) {
    const note = document.createElement("p");
    note.textContent = page?.sources?.fresh ? "Some listings are out of date." : "No fresh listings available. Try the server browser below.";
    panel.append(note);
  } else if (!rooms.length) {
    panel.append("No matching rooms on this page.");
  }
  for (const room of rooms) {
    const row = document.createElement("div");
    row.className = "section-header";
    const counts = room.occupied == null ? "Count unknown" : room.occupied + (room.capacity ? " / " + room.capacity : "") + " players";
    const label = document.createElement("span");
    label.textContent = [room.gameTitle, room.edition, room.title, room.map, counts, room.sourceLabel].filter(Boolean).join(" · ");
    const button = document.createElement("button");
    button.className = "btn-secondary btn-sm";
    button.textContent = (partyStore.current || _activeParty)?.id ? "Open party" : "View in browser";
    button.onclick = async () => {
      const party = partyStore.current || _activeParty;
      if (party?.id) return api.openPartyHere(party.id);
      if (!(Date.parse(room.expiresAt) > Date.now())) return paintRooms(panel);
      state.serversState.search = room.title;
      const search = document.getElementById("servers-search");
      if (search) search.value = room.title;
      await wireServersBrowser(null, room.game);
      document.getElementById("mp-overview-servers-sec")?.scrollIntoView({block:"start"});
      search?.focus({preventScroll:true});
    };
    row.append(label, button);
    panel.append(row);
  }
  if (page?.cursor) {
    const next = document.createElement("button");
    next.className = "btn-secondary";
    next.textContent = "Next rooms";
    next.onclick = () => paintRooms(panel, page.cursor);
    panel.append(next);
  }
}

function paintOverviewTab(container) {
  let openParties = _cachedParties.filter((p) => p.visibility === "public" && p.status !== "closed");
  if (state.multiplayerState.installedOnly && state._installedGameSlugs) {
    openParties = openParties.filter((p) => state._installedGameSlugs.has(p.gameSlug));
  }

  container.innerHTML = `
    <!-- Open Parties Section -->
    <section class="site-multiplayer-main">
    <section hidden id="mp-rooms" class="site-panel site-pad mp-section"></section>
    <section class="site-panel site-pad"><h2>Play with friends</h2><p>See who’s online, invite your people, and pick up your party.</p><button class="btn-secondary" id="mp-open-friends">Friends →</button></section>
    <div class="mp-section site-panel site-pad">
      <div class="section-header">
        <div>
          <h2 class="view-title" style="font-size: 1.25rem; margin:0">Open Parties (${openParties.length})</h2>
          <p class="view-sub" style="margin: 2px 0 0">Join players coordinating together with automatic game and mod launching.</p>
        </div>

      </div>

      ${
        openParties.length === 0
          ? `<div class="mp-empty-card">
              <p>${state.multiplayerState.installedOnly ? "No open parties for your installed games. Try turning off 'Installed only' or start a party!" : "No open parties right now. Start the first one and invite players!"}</p>
            </div>`
          : `<div class="mp-parties-grid">${openParties.map(renderPartyCard).join("")}</div>`
      }
    </div>

    </section>
    <!-- Live Server Browser Teaser / Embed -->
    <div class="mp-section" style="margin-top: 32px;" id="mp-overview-servers-sec">
      ${buildServersBrowserHtml("Pick a game to see who&apos;s playing.")}
    </div>
  `;

  if (_cachedActivity?.roomsEnabled && window.playbound.getRoomDirectory) {
    void paintRooms(container.querySelector("#mp-rooms"));
  }
  bindPartyCardActions(container);
  document.getElementById("mp-open-friends")?.addEventListener("click", () => api.navigateTo("friends"));



  state.serversState.partyId = (partyStore.current || _activeParty)?.id;
  state.serversState.roomOffers = Boolean(_cachedActivity?.roomOffers);
  // Wire embedded server browser
  void wireServersBrowser(null, state.serversState.selectedSlug);
}

/** How far ahead an event counts as "starting soon". */
const EVENT_SOON_WINDOW_MS = 15 * 60_000;
/** Events without an end time are treated as running this long. */
const DEFAULT_EVENT_LENGTH_MS = 2 * 3600_000;

/** Live now, or starting within EVENT_SOON_WINDOW_MS. Mirrors isLiveOrStartingSoon on the site. */
function isLiveOrStartingSoon(ev, now = Date.now()) {
  if (ev.status === "cancelled" || ev.status === "completed") return false;
  const starts = new Date(ev.startsAt).getTime();
  if (!Number.isFinite(starts)) return false;
  const ends = ev.endsAt ? new Date(ev.endsAt).getTime() : starts + DEFAULT_EVENT_LENGTH_MS;
  if (ev.status === "live") return now <= ends;
  return starts - now <= EVENT_SOON_WINDOW_MS && now <= ends;
}

function renderSoonEventsSection() {
  const events = (_cachedEvents || []).filter((ev) => isLiveOrStartingSoon(ev));
  if (events.length === 0) return "";
  return `
    <div class="mp-section">
      <div class="section-header" style="margin-top:0">
        <div>
          <h2 class="view-title" style="font-size:1.25rem; margin:0">Live &amp; Starting Soon</h2>
        </div>
        <button type="button" class="btn-secondary btn-sm" id="mp-browse-all-events">All Events →</button>
      </div>
      <div class="mp-events-grid">${events.map(renderEventCard).join("")}</div>
    </div>
  `;
}

function bindSoonEvents() {
  document.getElementById("mp-browse-all-events")?.addEventListener("click", () => {
    api.navigateTo?.("events");
  });
  document.querySelectorAll(".mp-btn-view-ev").forEach((btn) => {
    btn.onclick = () => api.navigateTo?.("eventDetail", { eventId: btn.dataset.id });
  });
}

function renderPartyCard(p) {
  const leaderName = p.leader?.username || "Player";
  const gameTitle = p.gameTitle || p.gameSlug || "Custom Game";
  const memberCount = p.members?.length || 1;
  const maxSize = p.maxSize || 8;

  return `
    <div class="mp-party-card">
      <div class="mp-party-card-head">
        <span class="mp-party-game-title">${escapeHtml(gameTitle)}</span>
        <span class="chip chip-accent" style="font-size:10px;">${memberCount}/${maxSize}</span>
      </div>
      <p class="mp-party-leader">Hosted by <strong>${escapeHtml(leaderName)}</strong></p>
      ${p.name ? `<p class="mp-party-custom-name">${escapeHtml(p.name)}</p>` : ""}
      <div class="mp-party-card-foot">
        <span class="mp-party-status-dot">● ${escapeHtml(p.status || "Open")}</span>
        <button type="button" class="btn-primary btn-sm mp-btn-join-party" data-id="${escapeHtml(p.id)}">Join Party</button>
      </div>
    </div>
  `;
}

function bindPartyCardActions(container) {
  container.querySelectorAll(".mp-btn-join-party").forEach((btn) => {
    btn.onclick = async () => {
      const existing = partyStore.current || _activeParty;
      if (existing?.id) return api.openPartyHere(existing.id);
      if (btn.disabled) return;
      btn.disabled = true;
      const owner = state.accountState.userId;
      const partyId = btn.dataset.id;
      setStatus("Joining party…");
      try {
        const res = await window.playbound.joinParty?.(partyId);
        if (res?.error) {
          setStatus(res.error, true);
          return;
        }
        if (!res || owner !== state.accountState.userId) return;
        if (res.party?.id) {
          partyStore.set(res.party);
          _activeParty = res.party;
        }
        setStatus("Joined party!");
        if (state.currentView === "multiplayer") {
          paintMultiplayerView(views.multiplayer);
          await api.openPartyHere(res.party?.id || partyId);
        }
      } catch (err) {
        setStatus(err?.message || "Failed to join party", true);
      } finally {
        btn.disabled = false;
      }
    };
  });
}

function renderEventCard(ev) {
  const startsMs = new Date(ev.startsAt).getTime();
  const isLive = ev.status === "live" || startsMs <= Date.now();
  const going = ev.counts?.going ?? 0;
  const whenStr = isLive
    ? formatEventDate(ev.startsAt)
    : `Starts in ${Math.max(1, Math.ceil((startsMs - Date.now()) / 60_000))} min`;

  return `
    <div class="mp-event-card">
      ${
        ev.coverImage
          ? `<div class="mp-event-cover-wrap"><img src="${escapeHtml(ev.coverImage)}" class="mp-event-cover" alt="" /></div>`
          : ""
      }
      <div class="mp-event-body">
        <div style="display:flex; gap:6px; margin-bottom:6px;">
          ${isLive ? `<span class="chip chip-danger" style="font-size:10px;">Live Now</span>` : ""}
          <span class="chip" style="font-size:10px;">${escapeHtml(ev.eventType || "Event")}</span>
        </div>
        <h4 class="mp-event-title">${escapeHtml(ev.title)}</h4>
        <p class="mp-event-date">${escapeHtml(whenStr)}</p>
        <div class="mp-event-foot">
          <span class="view-sub" style="margin:0">${going} attending</span>
          <button type="button" class="btn-secondary btn-sm mp-btn-view-ev" data-id="${escapeHtml(ev.id)}">View Event</button>
        </div>
      </div>
    </div>
  `;
}

api.renderMultiplayerView = renderMultiplayerView;
