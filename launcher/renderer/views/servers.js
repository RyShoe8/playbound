import { partyStore } from "../partyStore.js";
import { uiIcon } from "../uiIcons.js";
import { createFreeOfferCard, createGameCard } from "../cards.js";
import { maybeShowLaunchGuidance } from "../guidanceModal.js";
import { maybeOfferPhoneControllerThenPlay } from "../phoneController.js";
import {
  api,
  buildActivityPanelHtml,
  editionsContextSlug,
  enhanceSelect,
  escapeHtml,
  executableNoun,
  filterCatalogGames,
  gamePlayHintHtml,
  isGameDesktopCompatible,
  isMacOS,
  isModDesktopCompatible,
  selectExecutableLabel,
  setProgress,
  markViewReady,
  setStatus,
  startGameSession,
  state,
  views,
} from "../shared.js";

const MMO_SLUGS = new Set([
  "everquest",
  "asherons-call",
  "old-school-runescape",
  "star-wars-galaxies",
  "city-of-heroes",
  "entropia-universe",
  "eve-online",
  "tibia",
  "runescape",
  "albion-online",
  "guild-wars-2",
  "lotro",
  "dc-universe-online",
  "star-trek-online",
  "palia",
]);

function getDedicatedServerPlayerCount(liveStats, supportedGames) {
  if (!liveStats || !Array.isArray(liveStats.byGame)) return 0;
  const supportedSlugs = new Set((supportedGames || []).map((g) => g.slug));
  let total = 0;
  for (const entry of liveStats.byGame) {
    if (supportedSlugs.has(entry.slug) && !MMO_SLUGS.has(entry.slug)) {
      total += Number(entry.playingNow) || 0;
    }
  }
  return total;
}

export function buildServersBrowserHtml(hintText = "Pick a game to see who&apos;s playing.") {
  return `
    <div class="servers-browser-embedded">
      <div class="section-header" style="margin-top: 0">
        <div>
          <h2 class="view-title" style="font-size: 1.35rem; margin: 0">Live Community &amp; Dedicated Servers <span class="servers-title-hint">${hintText}</span></h2>
        </div>
        <div class="servers-header-actions">
          <button class="btn-secondary btn-sm" id="servers-refresh">
            ${uiIcon("refresh", "refresh-icon", 16)}
            Refresh Servers
          </button>
          <label class="mp-global-filter-toggle" title="Only show games you have installed">
            <input type="checkbox" id="servers-installed-only" ${state.serversState.installedOnly ? "checked" : ""} />
            <span>Installed only</span>
          </label>
        </div>
      </div>

      <div class="servers-toolbar">
        <div class="servers-field">
          <span class="servers-field-label">Game</span>
          <select class="input-text" id="servers-game" aria-label="Base game"></select>
        </div>
        <div class="servers-field">
          <span class="servers-field-label">Mod</span>
          <select class="input-text" id="servers-mod" aria-label="Mod"></select>
        </div>
        <div class="servers-field servers-field-grow">
          <span class="servers-field-label">Search</span>
          <input type="search" class="input-text" id="servers-search" placeholder="Name, map, players…" value="${escapeHtml(state.serversState.search)}" />
        </div>
        <div class="servers-filter-options" aria-label="Server filters">
          <label class="servers-filter-toggle"><input type="checkbox" id="servers-with-players" ${state.serversState.withPlayersOnly ? "checked" : ""} /><span>Servers with players</span></label>
        </div>
      </div>
      <p class="view-sub" id="servers-note" style="margin-top: 8px"></p>
      <div id="room-watch"></div>
      <p class="servers-stats" id="servers-stats"></p>
      <div id="servers-table-wrap" role="region" aria-label="Server list" tabindex="0"></div>
    </div>
  `;
}

export async function wireServersBrowser(container, selectedGameSlug = null) {
  if (selectedGameSlug) {
    state.serversState.selectedSlug = selectedGameSlug;
    state.serversState.selectedModSlug = "";
  }
  const refreshBtn = document.getElementById("servers-refresh");
  if (refreshBtn) {
    refreshBtn.onclick = () => {
      state.serversState.pingById = {};
      void loadServersBrowser();
    };
  }
  const searchInput = document.getElementById("servers-search");
  if (searchInput) {
    searchInput.oninput = (e) => {
      state.serversState.search = e.target.value;
      paintServersTable();
    };
  }
  const installedOnlyBox = document.getElementById("servers-installed-only");
  if (installedOnlyBox) {
    installedOnlyBox.onchange = (e) => {
      state.serversState.installedOnly = e.target.checked;
      state.multiplayerState.installedOnly = e.target.checked;
      state.serversState.pingById = {};
      // The Multiplayer hub filters its open parties by the same switch, so it repaints itself.
      document.dispatchEvent(new CustomEvent("playbound:installed-only"));
      if (state.currentView !== "multiplayer") void refreshServersPickersAndList();
    };
  }
  const withPlayersBox = document.getElementById("servers-with-players");
  if (withPlayersBox) {
    withPlayersBox.onchange = (e) => {
      state.serversState.withPlayersOnly = e.target.checked;
      try {
        localStorage.setItem("playbound_servers_with_players", String(e.target.checked));
      } catch {
        /* ignore */
      }
      paintServersTable();
    };
  }

  if (state._supportedServerGames && state._supportedServerGames.length > 0) {
    void refreshServersPickersAndList();
  }
  await loadServersBrowser();
  if (container) markViewReady(container);
}

export async function renderServersView(opts = {}) {
  if (api.renderMultiplayerView) {
    return api.renderMultiplayerView({ tab: "servers", ...opts });
  }
  const container = views.servers;
  if (!container) return;
  container.innerHTML = buildServersBrowserHtml();
  await wireServersBrowser(container, opts.game);
}

import { uniqueServers, serverInfo } from "./serverTools.js";
let _serversCache = { slug: null, servers: [], title: "", note: "", error: "" };

function fillModDropdown(baseSlug) {
  const modSelect = document.getElementById("servers-mod");
  if (!modSelect) return;
  let modsForGame = (state._modsCatalog || []).filter(
    (m) =>
      m.baseGameSlug === baseSlug &&
      (m.baseSupported || m.baseHasServers) &&
      (state.compatibilityFilter !== "compatible" || isModDesktopCompatible(m))
  );
  if (state.serversState.installedOnly) {
    const installedModSlugs = new Set(
      (state._installedModsList || []).filter((m) => m.baseGameSlug === baseSlug).map((m) => m.slug)
    );
    modsForGame = modsForGame.filter((m) => installedModSlugs.has(m.slug));
  }
  if (
    state.serversState.selectedModSlug &&
    !modsForGame.some((m) => m.slug === state.serversState.selectedModSlug)
  ) {
    state.serversState.selectedModSlug = "";
  }
  const options = [`<option value="">Base game</option>`].concat(
    modsForGame.map(
      (m) =>
        `<option value="${escapeHtml(m.slug)}" ${m.slug === state.serversState.selectedModSlug ? "selected" : ""}>${escapeHtml(m.title)}</option>`
    )
  );
  modSelect.innerHTML = options.join("");
  modSelect.value = state.serversState.selectedModSlug || "";
  enhanceSelect(modSelect);
  modSelect._syncCustomSelect?.();
}

function selectedModOrNull() {
  if (!state.serversState.selectedModSlug) return null;
  return (state._modsCatalog || []).find((m) => m.slug === state.serversState.selectedModSlug) || null;
}

function gamesForServerPicker() {
  let list = filterCatalogGames(state._supportedServerGames.slice());
  if (state.serversState.installedOnly) {
    list = list.filter((g) => state._installedGameSlugs.has(g.slug));
  }
  return list;
}

export async function refreshServersPickersAndList() {
  const gameSelect = document.getElementById("servers-game");
  const note = document.getElementById("servers-note");
  const supported = gamesForServerPicker();

  if (!supported.length) {
    document.getElementById("servers-table-wrap").innerHTML = state.serversState.installedOnly
      ? `<p class="view-sub">No installed games have live server browsers. Install a multiplayer title, or turn off Installed only.</p>`
      : `<p class="view-sub">No server providers available right now.</p>`;
    if (gameSelect) {
      gameSelect.innerHTML = "";
      enhanceSelect(gameSelect);
      gameSelect._syncCustomSelect?.();
    }
    fillModDropdown("");
    if (note) {
      note.textContent = "";
      note.dataset.baseNote = "";
    }
    return;
  }

  if (!state.serversState.selectedSlug || !supported.some((g) => g.slug === state.serversState.selectedSlug)) {
    state.serversState.selectedSlug = "";
    state.serversState.selectedModSlug = "";
  }

  gameSelect.innerHTML =
    `<option value="" ${!state.serversState.selectedSlug ? "selected" : ""}>PlayBound Community Servers</option>` +
    supported
      .map(
        (g) =>
          `<option value="${escapeHtml(g.slug)}" ${g.slug === state.serversState.selectedSlug ? "selected" : ""}>${escapeHtml(g.title)}${g.testing ? " · Testing" : ""}</option>`
      )
      .join("");

  enhanceSelect(gameSelect);
  gameSelect._syncCustomSelect?.();

  fillModDropdown(state.serversState.selectedSlug);

  const totalSupported = state._supportedServerGames.length;
  const totalNonMmoPlayers = getDedicatedServerPlayerCount(
    state._liveStats,
    // Games without a public server list report Steam totals, not server players.
    state._supportedServerGames.filter((g) => g.publicList !== false)
  );
  const playerText = totalNonMmoPlayers > 0 ? ` · ${totalNonMmoPlayers.toLocaleString()} players on dedicated or hosted servers` : "";

  note.textContent = state.serversState.installedOnly
    ? `Showing ${supported.length} installed Games${playerText}`
    : `${totalSupported} Games${playerText}`;
  note.dataset.baseNote = note.textContent;

  await fetchAndShowServers(state.serversState.selectedSlug, selectedModOrNull());
}

export async function loadServersBrowser() {
  const [index, modsRes, installed, installedMods, liveStats] = await Promise.all([
    window.playbound.getServerIndex(),
    window.playbound.getModsCatalog(),
    window.playbound.getInstalled(),
    window.playbound.getInstalledMods?.() || Promise.resolve([]),
    window.playbound.getLiveStats?.().catch(() => null),
  ]);
  state._liveStats = liveStats;
  state._modsCatalog = Array.isArray(modsRes.mods) ? modsRes.mods : [];
  state._supportedServerGames = (Array.isArray(index.games) ? index.games : []).filter((g) => g.supported);
  state._installedGameSlugs = new Set((installed || []).map((g) => g.slug));
  state._installedModsList = installedMods || [];

  const gameSelect = document.getElementById("servers-game");
  gameSelect.onchange = () => {
    state.serversState.selectedSlug = gameSelect.value;
    state.serversState.selectedModSlug = "";
    state.serversState.pingById = {};
    fillModDropdown(state.serversState.selectedSlug);
    void fetchAndShowServers(state.serversState.selectedSlug, null);
  };

  document.getElementById("servers-mod").onchange = (e) => {
    state.serversState.selectedModSlug = e.target.value || "";
    state.serversState.pingById = {};
    void fetchAndShowServers(state.serversState.selectedSlug, selectedModOrNull());
  };

  await refreshServersPickersAndList();
}

function updateRoomWatch(slug) {
  const host = document.getElementById("room-watch");
  if (!host) return;
  host.replaceChildren();
  if (!state.serversState.roomOffers || !window.playbound.roomWatch || !slug || slug==="community") return;
  const button = document.createElement("button");
  button.hidden = true;
  button.className = "btn-secondary btn-sm";
  host.append(button);
  async function update(method) {
    button.disabled = true;
    const result = await window.playbound.roomWatch(slug,method).catch(()=>null);
    if (!button.isConnected) return;
    button.disabled = false;
    if (typeof result?.watching!=="boolean") {
      if (method!=="GET") setStatus("Could not update this alert. Try again.");
      return;
    }
    button.textContent = result.watching ? "Stop alerts for this game" : "Alert me about rooms in this game";
    button.title = "Private. One notification per day across games.";
    button.setAttribute("aria-pressed",String(result.watching));
    button.onclick = () => update(result.watching ? "DELETE" : "PUT");
    button.hidden = false;
  }
  void update("GET");
}

async function fetchAndShowServers(baseSlug, mod) {
  updateRoomWatch(baseSlug);
  const wrap = document.getElementById("servers-table-wrap");
  if (!wrap) return;

  const isCommunity = !baseSlug || baseSlug === "community";

  wrap.innerHTML = `<p class="view-sub">Fetching servers…</p>`;

  const data = isCommunity
    ? await (window.playbound.getCommunityServers?.() || window.playbound.getServers?.("community"))
    : await window.playbound.getServers(baseSlug);
  let servers = uniqueServers(Array.isArray(data?.servers) ? data.servers : []);
  const indexGame = (state._supportedServerGames || []).find((g) => g.slug === baseSlug);
  if (indexGame?.publicList === false) servers = servers.filter((s) => s.gameType !== "steam-concurrent");
  let noteExtra = isCommunity ? "Showing PlayBound community servers." : "";

  if (mod && !isCommunity) {
    const filtered = filterServersForMod(servers, mod);
    if (filtered.matched) {
      servers = filtered.servers;
      noteExtra = `Showing ${servers.length} server(s) matching ${mod.title}.`;
    } else {
      noteExtra = `No gameType match for ${mod.title} — showing all ${baseSlug} servers.`;
    }
  }

  if (!data?.supported && !isCommunity) {
    wrap.innerHTML = `<p class="view-sub">Server lists are not available for this title yet.</p>`;
    return;
  }

  _serversCache = {
    slug: isCommunity ? "community" : baseSlug,
    servers,
    title: isCommunity ? "PlayBound Community Servers" : (mod?.title || baseSlug),
    note: noteExtra,
    error: data?.error || "",
  };

  const noteEl = document.getElementById("servers-note");
  if (noteEl) {
    const prev = (noteEl.dataset.baseNote || noteEl.textContent || "").trim();
    if (!noteEl.dataset.baseNote) noteEl.dataset.baseNote = prev;
    const errNote = data.error ? `Couldn’t refresh live list: ${data.error}` : "";
    const natNote =
      baseSlug === "openra"
        ? "Joining a listed server never needs port forwarding. Hosting from your PC does — PlayBound turns on OpenRA’s UPnP so most home routers open UDP 1234 automatically."
        : "";
    noteEl.textContent = [noteEl.dataset.baseNote, servers.some(row => row.id?.startsWith("mohaa:")) ? "Directory provided by 333networks." : "", noteExtra, errNote, natNote].filter(Boolean).join(" ").trim();
  }

  paintServersTable();
  void pingVisibleServers();
}

function filterServersForMod(servers, mod) {
  const needles = [mod.slug, mod.title]
    .map((s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, ""))
    .filter(Boolean);
  const matched = servers.filter((s) => {
    const gt = String(s.gameType || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
    if (!gt) return false;
    return needles.some((n) => gt.includes(n) || n.includes(gt));
  });
  if (matched.length > 0) return { matched: true, servers: matched };
  return { matched: false, servers };
}

function filteredServerRows() {
  const q = state.serversState.search.trim().toLowerCase();
  let rows = _serversCache.servers || [];
  /*
   * Most master lists are mostly idle boxes that still answer a query, so an
   * unfiltered browser buries the few worth joining. A null count is dropped
   * too: a server that does not report its population is not evidence that
   * anyone is on it.
   */
  if (state.serversState.withPlayersOnly && _serversCache.slug !== "community") {
    rows = rows.filter((s) => Number(s.players) > 0);
  }
  if (q) {
    rows = rows.filter((s) => {
      const blob = `${s.name || ""} ${s.map || ""} ${s.players ?? ""}/${s.maxPlayers ?? ""} ${s.gameType || ""}`.toLowerCase();
      return blob.includes(q);
    });
  }

  const { sort, sortDir } = state.serversState;
  const dir = sortDir === "asc" ? 1 : -1;
  return rows.slice().sort((a, b) => {
    if (sort === "players") {
      return dir * ((Number(a.players) || 0) - (Number(b.players) || 0));
    }
    if (sort === "ping") {
      const idA = `${a.host}:${a.port}`;
      const idB = `${b.host}:${b.port}`;
      const pa = state.serversState.pingById[idA];
      const pb = state.serversState.pingById[idB];
      const aMissing = pa === undefined || pa == null;
      const bMissing = pb === undefined || pb == null;
      if (aMissing && bMissing) return 0;
      if (aMissing) return 1;
      if (bMissing) return -1;
      return dir * (pa - pb);
    }
    let av = "";
    let bv = "";
    if (sort === "name") {
      av = a.name || "";
      bv = b.name || "";
    } else if (sort === "map") {
      av = a.map || a.gameType || "";
      bv = b.map || b.gameType || "";
    } else {
      av = formatServerLocation(a);
      bv = formatServerLocation(b);
    }
    return dir * String(av).localeCompare(String(bv), undefined, { sensitivity: "base" });
  });
}

function setServersSort(key) {
  if (state.serversState.sort === key) {
    state.serversState.sortDir = state.serversState.sortDir === "asc" ? "desc" : "asc";
  } else {
    state.serversState.sort = key;
    state.serversState.sortDir = state.SERVER_SORT_DEFAULT_DIR[key] || "asc";
  }
  paintServersTable();
}

function serverSortHeader(key, label, title) {
  const active = state.serversState.sort === key;
  const arrow = active ? (state.serversState.sortDir === "asc" ? " ↑" : " ↓") : "";
  const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
  return `<th class="sortable${active ? " sorted" : ""}" data-sort="${key}"${titleAttr}>${escapeHtml(label)}${arrow}</th>`;
}

function updateServersStats(rows) {
  const el = document.getElementById("servers-stats");
  if (!el) return;
  if (!_serversCache.slug) {
    el.textContent = "";
    return;
  }
  const totalPlayers = rows.reduce((sum, s) => sum + (Number(s.players) || 0), 0);
  el.textContent = `${totalPlayers} player${totalPlayers === 1 ? "" : "s"} · ${rows.length} server${rows.length === 1 ? "" : "s"}`;
}

function formatServerLocation(server) {
  const loc = server?.location;
  if (!loc) return "—";
  const code = String(loc.countryCode || "").toUpperCase();
  if (loc.region && String(loc.region).length > 2) return String(loc.region);
  if (code && code !== "ZZ" && code !== "XX") return code;
  return "—";
}

function paintServersTable() {
  const wrap = document.getElementById("servers-table-wrap");
  if (!wrap || !_serversCache.slug) return;

  const rows = filteredServerRows();
  updateServersStats(rows);

  if (!rows.length) {
    const err = _serversCache.error
      ? `<p class="view-sub" style="color: var(--danger, #f87171)">${escapeHtml(_serversCache.error)}</p>`
      : "";
    wrap.innerHTML = `${err}<p class="view-sub">No servers match.</p>`;
    return;
  }

  const table = document.createElement("table");
  table.className = "server-table";
  table.innerHTML = `
    <thead>
      <tr>
        ${serverSortHeader("name", "Server Name")}
        ${serverSortHeader("players", "Players")}
        ${serverSortHeader("map", "Map / Mode")}
        ${serverSortHeader("location", "Location")}
        ${serverSortHeader("ping", "Ping", "Host ping from this PC (ICMP, or TCP 443/80 fallback)")}
        <th>Action</th>
      </tr>
    </thead>
    <tbody></tbody>
  `;
  const tbody = table.querySelector("tbody");

  for (const s of rows) {
    const {endpoint:id,title} = serverInfo(s);
    const ping = state.serversState.pingById[id];
    const pingLabel =
      ping === undefined ? "…" : ping == null ? "—" : `${ping} ms`;
    const slug = s.gameSlug || _serversCache.slug;
    const isInstalled = Boolean(state._installedGameSlugs?.has(slug));
    const actionLabel = (partyStore.current?.id || state.serversState.partyId) ? "Open party" : isInstalled ? "Join" : "Install";
    const actionClass = isInstalled ? "btn-primary" : "btn-secondary";
    const gameBadge = s.gameTitle ? `<span style="display: inline-block; font-size: 0.72rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; background: rgba(56, 189, 248, 0.15); color: var(--accent-light); padding: 2px 6px; border-radius: 4px; margin-right: 6px;">${escapeHtml(s.gameTitle)}</span>` : "";
    // Bots sit directly under the player count, not in the name column.
    const botsLine = s.bots ? `<div class="server-bots-line">${s.bots} bot${s.bots === 1 ? "" : "s"}</div>` : "";
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>
        <div style="display: flex; align-items: center; gap: 4px; flex-wrap: wrap;">
          ${gameBadge}<strong>${escapeHtml(title)}</strong>
        </div>
        <div class="server-meta">
          <button type="button" class="server-ip-copy-btn" data-action="copy-server-ip" data-addr="${escapeHtml(id)}" title="Click to copy IP:port">
            <span class="server-ip-text">${escapeHtml(id)}</span>
            <span class="server-ip-copy-badge">Copy</span>
          </button>
          ${[...new Set([s.gameType, s.editionSlug].filter(Boolean))].map(label => `<span class="server-gametype-tag">· ${escapeHtml(label)}</span>`).join("")}
        </div>
      </td>
      <td>${s.players == null ? "—" : `${s.players}/${s.maxPlayers ?? "—"}`}${botsLine}</td>
      <td>${escapeHtml(s.map || "—")}</td>
      <td>${escapeHtml(formatServerLocation(s))}</td>
      <td class="ping-cell" data-ping-id="${escapeHtml(id)}">${pingLabel}</td>
      <td>
        <button class="${actionClass} btn-sm btn-join" data-slug="${escapeHtml(slug)}" data-host="${escapeHtml(s.host)}" data-port="${Number(s.port) || 0}" data-edition="${escapeHtml(s.editionSlug || "")}" data-mod="${escapeHtml(s.mod || "")}" data-installed="${isInstalled ? "1" : "0"}">${escapeHtml(actionLabel)}</button>
      </td>
    `;
    tbody.appendChild(tr);
  }

  wrap.replaceChildren(table);

  wrap.querySelectorAll('[data-action="copy-server-ip"]').forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const addr = btn.dataset.addr;
      if (addr) {
        await (window.playbound?.clipboardWrite?.(addr) || navigator.clipboard?.writeText?.(addr));
        const badge = btn.querySelector(".server-ip-copy-badge");
        btn.classList.add("copied");
        if (badge) badge.textContent = "Copied!";
        setStatus(`Copied server address ${addr}`);
        setTimeout(() => {
          btn.classList.remove("copied");
          if (badge) badge.textContent = "Copy";
        }, 2000);
      }
    });
  });

  wrap.querySelectorAll("th.sortable").forEach((th) => {
    th.addEventListener("click", () => setServersSort(th.dataset.sort));
  });

  wrap.querySelectorAll(".btn-join").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const partyId = partyStore.current?.id || state.serversState.partyId;
      if (partyId) return api.navigateTo?.("friends", { partyId });
      const slug = btn.dataset.slug;
      const host = btn.dataset.host;
      const port = Number(btn.dataset.port);
      const mod = btn.dataset.mod || undefined;
      const alreadyInstalled = btn.dataset.installed === "1";
      let has = alreadyInstalled;
      if (!has) {
        const installed = await window.playbound.getInstalled();
        has = (installed || []).some((g) => g.slug === slug);
      }
      if (!has) {
        setStatus(`Installing ${slug}…`);
        setProgress("indeterminate");
        try {
          const res = await window.playbound.install(slug);
          if (res.status === "installer-opened") {
            setStatus("Installer opened — waiting for installer to finish…");
            setProgress(null);
            api.openGameDetail(slug, state.currentView);
            return;
          }
          // Refresh installed set so the next paint shows Join.
          const refreshed = await window.playbound.getInstalled();
          state._installedGameSlugs = new Set((refreshed || []).map((g) => g.slug));
          if (!state._installedGameSlugs.has(slug)) {
            setStatus("Install started — open the game page if you need to finish setup.");
            api.openGameDetail(slug, state.currentView);
            return;
          }
        } catch (err) {
          setStatus(err.message || String(err), true);
          return;
        }
      }
      setStatus(`Joining ${host}:${port}…`);
      try {
        await maybeOfferPhoneControllerThenPlay({ slug, gameSlug: slug }, async (launchOpts) => {
          if (partyStore.current?.id) return api.navigateTo?.("friends", { partyId:partyStore.current.id });
          const res = await window.playbound.play(slug, { host, port, mod }, btn.dataset.edition || null, launchOpts);
          startGameSession(slug, slug, res?.editionSlug || null);
          maybeShowLaunchGuidance(res, {
            title: slug,
            slug,
            address: `${host}:${port}`,
          });
        }, slug);
      } catch (err) {
        setStatus(err.message || String(err), true);
      }
    });
  });
}

async function pingVisibleServers() {
  const servers = _serversCache.servers || [];
  if (!servers.length || !window.playbound.pingHosts) return;
  const hosts = servers.map((s) => ({
    id: serverInfo(s).endpoint,
    host: s.host,
    port: s.port,
  }));
  try {
    const results = await window.playbound.pingHosts(hosts);
    for (const r of results || []) {
      if (r?.id != null) state.serversState.pingById[r.id] = r.ms;
    }
    paintServersTable();
  } catch {
    /* ignore */
  }
}

api.renderServersView = renderServersView;
api.buildServersBrowserHtml = buildServersBrowserHtml;
api.wireServersBrowser = wireServersBrowser;
