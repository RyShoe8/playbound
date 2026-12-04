import { createGameCard } from "../cards.js";
import {
  api,
  enhanceSelect,
  escapeHtml,
  filterCatalogGames,
  filterGamesByPrice,
  loadPlayingNowBySlug,
  markViewReady,
  parsePriceFilter,
  state,
  views,
} from "../shared.js";

const PRICE_OPTIONS = [
  { label: "Any", value: "any" },
  { label: "Free", value: "free" },
  { label: "Under $5", value: "under5" },
  { label: "Under $10", value: "under10" },
  { label: "Under $15", value: "under15" },
];

let browseMode = "games";
let browseCatalog = [];

const CHECK_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;

function ensureGamesShell() {
  const container = views[browseMode];
  const existing = document.getElementById("games-grid");
  if (existing && !container.contains(existing)) {
    const previous = existing.closest(".view");
    previous.innerHTML = "";
    previous.dataset.ready = "";
  }
  if (document.getElementById("games-grid")) return false;
  container.innerHTML = `
    <div class="section-header" style="margin-top: 0">
      <div>
        <h1 class="view-title" style="margin: 0">${browseMode === "editions" ? "Editions" : "Games"}</h1>
        <p class="view-sub" style="margin: 5px 0 0">${browseMode === "editions" ? "Browse alternate builds, remasters, and community editions from across the catalog." : "Free to play, or worth every cent — deep discounts and deep mod support. Tested by PlayBound, with one memorable reason to play."}</p>
      </div>
      <button class="btn-secondary btn-sm" id="btn-open-web">Open playbound.club</button>
    </div>

    <!--
      Laid out like the website's discover filters: wrapping genre pills with
      counts, then one card holding sort and the secondary toggles with the
      game count on the right.
    -->
    <div class="genre-pills" id="games-genre-pills"></div>

    <!-- Tags, collapsed by default. Populated by syncTagOptions. -->
    <div class="games-tag-section" id="games-tag-section"></div>

    <div class="games-filter-card">
      <div class="games-filter-row">
        <div class="games-filter-group">
          <span class="games-filter-label">Sort:</span>
          <select class="input-text games-filter-select" id="games-sort">
            <option value="name" ${state.gamesFilters.sort === "name" ? "selected" : ""}>Name (A-Z)</option>
            <option value="players" ${state.gamesFilters.sort === "players" ? "selected" : ""}>Most Players</option>
          </select>
        </div>
        <p class="view-sub games-filter-count" id="games-count"></p>
      </div>
      <div class="games-filter-row games-price-row ${state.discoveryMode === "ALL" ? "is-visible" : ""}" id="games-price-row">
        <span class="games-filter-label">Price:</span>
        <div class="search-chips-wrap" id="games-price-chips"></div>
      </div>
      <div class="games-filter-row games-filter-row-secondary">
        <label class="pb-check">
          <input type="checkbox" class="pb-check-input" id="games-mp" ${state.gamesFilters.multiplayerOnly ? "checked" : ""} />
          <span class="pb-check-box" aria-hidden="true">${CHECK_ICON}</span>
          Multiplayer
        </label>
        <label class="pb-check">
          <input type="checkbox" class="pb-check-input" id="games-has-players" ${state.gamesFilters.hasPlayersOnly ? "checked" : ""} />
          <span class="pb-check-box" aria-hidden="true">${CHECK_ICON}</span>
          Has Players
        </label>
      </div>
    </div>
    <div id="games-grid" class="game-grid" style="margin-top: 16px"></div>
  `;

  document.getElementById("btn-open-web").addEventListener("click", () => {
    window.playbound.openExternal(`https://playbound.club/${browseMode === "editions" ? "editions" : "discover"}`);
  });

  const apply = () => paintGamesGrid(browseCatalog);
  document.getElementById("games-sort").addEventListener("change", (e) => {
    state.gamesFilters.sort = e.target.value;
    apply();
  });
  document.getElementById("games-mp").addEventListener("change", (e) => {
    state.gamesFilters.multiplayerOnly = e.target.checked;
    apply();
  });
  document.getElementById("games-has-players").addEventListener("change", (e) => {
    state.gamesFilters.hasPlayersOnly = e.target.checked;
    apply();
  });
  return true;
}

/**
 * Tag and Feature chips beneath the genre pills, each collapsed until asked for.
 *
 * Two facets over the same interaction, so they share one renderer rather than
 * being written twice — the second copy is where they would drift apart in
 * counting, spacing or clear behaviour.
 *
 * Counts come from the same base list the genre pills use, so picking one chip
 * narrows the rest the way faceted filters are expected to. Selected chips are
 * always rendered even at zero — one that filtered everything out would
 * otherwise disappear and leave no way to undo it.
 *
 * Both vocabularies come from the catalog rows themselves, never from a
 * hardcoded list, so a tag renamed in the database renames here too.
 */
function syncTagOptions(catalog) {
  const host = document.getElementById("games-tag-section");
  if (!host) return;

  const filters = state.gamesFilters;

  let base = filterCatalogGames(catalog);
  if (state.discoveryMode === "ALL") base = filterGamesByPrice(base, filters.price);
  if (filters.genre) base = base.filter((g) => (g.genres || []).includes(filters.genre));

  function countsFor(field, selected) {
    const counts = new Map();
    for (const g of base) {
      for (const value of g[field] || []) counts.set(value, (counts.get(value) || 0) + 1);
    }
    for (const v of selected) if (!counts.has(v)) counts.set(v, 0);
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }

  function sectionHtml({ id, label, ordered, selected, open }) {
    if (ordered.length === 0) return "";
    const badge = selected.length ? `<span class="games-tag-badge">${selected.length}</span>` : "";
    const chips = ordered
      .map(([value, count]) => {
        const on = selected.includes(value);
        return `<button type="button" class="games-tag-chip${on ? " selected" : ""}" data-facet="${id}" data-value="${escapeHtml(
          value
        )}" aria-pressed="${on}">${escapeHtml(value)}<span class="games-tag-count">${count}</span></button>`;
      })
      .join("");
    const clear = selected.length
      ? `<button type="button" class="games-tag-clear" data-clear="${id}">Clear</button>`
      : "";
    return `
      <div class="games-tag-group">
        <button type="button" class="games-tag-toggle" data-toggle="${id}" aria-expanded="${open}">
          <span class="games-tag-caret${open ? " open" : ""}" aria-hidden="true">&#9656;</span>
          ${label}${badge}
        </button>
        ${open ? `<div class="games-tag-chips">${chips}${clear}</div>` : ""}
      </div>
    `;
  }

  const selectedTags = Array.isArray(filters.tags) ? filters.tags : [];
  const selectedFeatures = Array.isArray(filters.features) ? filters.features : [];
  const sections = [
    sectionHtml({
      id: "tags",
      label: "Tags",
      ordered: countsFor("tags", selectedTags),
      selected: selectedTags,
      open: Boolean(filters.tagsOpen),
    }),
    sectionHtml({
      id: "features",
      label: "Features",
      ordered: countsFor("features", selectedFeatures),
      selected: selectedFeatures,
      open: Boolean(filters.featuresOpen),
    }),
  ].join("");

  host.innerHTML = sections;

  const openKey = { tags: "tagsOpen", features: "featuresOpen" };

  host.querySelectorAll("[data-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = openKey[btn.dataset.toggle];
      filters[key] = !filters[key];
      syncTagOptions(catalog);
    });
  });
  host.querySelectorAll("[data-facet]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const facet = btn.dataset.facet;
      const value = btn.dataset.value || "";
      const current = Array.isArray(filters[facet]) ? filters[facet] : [];
      filters[facet] = current.includes(value)
        ? current.filter((v) => v !== value)
        : [...current, value];
      paintGamesGrid(catalog);
    });
  });
  host.querySelectorAll("[data-clear]").forEach((btn) => {
    btn.addEventListener("click", () => {
      filters[btn.dataset.clear] = [];
      paintGamesGrid(catalog);
    });
  });
}
/**
 * Genre pills with counts, matching the website's discover filters.
 *
 * Counts come from the compatibility + discovery-filtered catalog so a pill
 * never promises more games than clicking it will show.
 */
function syncGenreOptions(catalog) {
  const host = document.getElementById("games-genre-pills");
  if (!host) return;

  const base = (() => {
    let list = filterCatalogGames(catalog);
    if (state.discoveryMode === "ALL") list = filterGamesByPrice(list, state.gamesFilters.price);
    return list;
  })();
  const counts = new Map();
  for (const g of base) {
    for (const genre of g.genres || []) counts.set(genre, (counts.get(genre) || 0) + 1);
  }
  const ordered = [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));

  const pill = (value, label, count) => {
    const selected = state.gamesFilters.genre === value;
    return `<button type="button" class="genre-pill${selected ? " selected" : ""}" data-genre="${escapeHtml(
      value
    )}"><span>${escapeHtml(label)}</span><span class="genre-pill-count">${count}</span></button>`;
  };

  host.innerHTML = [
    pill("", "All", base.length),
    ...ordered.map(([genre, count]) => pill(genre, genre, count)),
  ].join("");

  host.querySelectorAll("[data-genre]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const value = btn.dataset.genre || "";
      // Clicking the active pill clears it, as the website's does.
      state.gamesFilters.genre = state.gamesFilters.genre === value ? "" : value;
      paintGamesGrid(catalog);
    });
  });
}

function syncPriceChips() {
  const row = document.getElementById("games-price-row");
  const host = document.getElementById("games-price-chips");
  if (!row || !host) return;
  const show = state.discoveryMode === "ALL";
  row.classList.toggle("is-visible", show);
  if (!show) return;
  const current = parsePriceFilter(state.gamesFilters.price);
  host.innerHTML = PRICE_OPTIONS.map(
    (o) =>
      `<button type="button" class="filter-chip ${current === o.value ? "active" : ""}" data-price="${o.value}">${o.label}</button>`
  ).join("");
  host.querySelectorAll("[data-price]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.gamesFilters.price = parsePriceFilter(btn.dataset.price);
      paintGamesGrid(browseCatalog);
    });
  });
}

function parseSizeMB(label) {
  if (!label) return 0;
  const m = String(label).match(/([\d.]+)\s*(GB|MB)/i);
  if (!m) return 0;
  const n = Number(m[1]);
  return /gb/i.test(m[2]) ? n * 1000 : n;
}

export function paintGamesGrid(catalog = browseCatalog) {
  browseCatalog = catalog;
  syncGenreOptions(catalog);
  syncTagOptions(catalog);
  syncPriceChips();
  const q = state.gamesFilters.query.trim().toLowerCase();
  let list = filterCatalogGames(catalog.slice());
  if (state.discoveryMode === "ALL") {
    list = filterGamesByPrice(list, state.gamesFilters.price);
  }

  if (q) {
    list = list.filter((g) => {
      const blob = [g.title, g.blurb, ...(g.tags || []), ...(g.genres || []), g.slug]
        .join(" ")
        .toLowerCase();
      return blob.includes(q);
    });
  }
  if (state.gamesFilters.genre) {
    list = list.filter((g) => (g.genres || []).includes(state.gamesFilters.genre));
  }
  /*
   * Every selected tag must match. Tags describe what a game is, so a second
   * one is meant to narrow — matching any would widen the results instead.
   */
  const selectedTags = Array.isArray(state.gamesFilters.tags) ? state.gamesFilters.tags : [];
  if (selectedTags.length > 0) {
    const wanted = selectedTags.map((t) => t.toLowerCase());
    list = list.filter((game) => {
      const has = new Set((game.tags || []).map((t) => t.toLowerCase()));
      return wanted.every((t) => has.has(t));
    });
  }

  const selectedFeatures = Array.isArray(state.gamesFilters.features)
    ? state.gamesFilters.features
    : [];
  if (selectedFeatures.length > 0) {
    const wanted = selectedFeatures.map((f) => f.toLowerCase());
    list = list.filter((game) => {
      const has = new Set((game.features || []).map((f) => f.toLowerCase()));
      return wanted.every((f) => has.has(f));
    });
  }
  if (state.gamesFilters.multiplayerOnly) {
    list = list.filter((g) => g.isMultiplayer ?? g.multiplayer);
  }
  /*
   * Has Players reads the same shared 15-minute snapshot the cards do, so the
   * filter and the "N playing" on each card can never disagree. A slug absent
   * from the snapshot has nobody in it.
   */
  if (state.gamesFilters.hasPlayersOnly) {
    list = list.filter((g) => (gamesPlayingNow.get(g.slug) || 0) > 0);
  }

  if (state.gamesFilters.sort === "players") {
    list.sort(
      (a, b) =>
        (gamesPlayingNow.get(b.slug) || 0) - (gamesPlayingNow.get(a.slug) || 0) ||
        String(a.title).localeCompare(String(b.title))
    );
  } else {
    list.sort((a, b) => String(a.title).localeCompare(String(b.title)));
  }

  const count = document.getElementById("games-count");
  if (count) count.textContent = `${list.length} ${browseMode === "editions" ? "edition" : "game"}${list.length === 1 ? "" : "s"}`;

  const grid = document.getElementById("games-grid");
  if (!grid) return;
  if (!list.length) {
    grid.innerHTML = `<p class="view-sub" style="grid-column:1/-1">No ${browseMode === "editions" ? "editions" : "games"} match your filters.</p>`;
    return;
  }
  grid.replaceChildren(...list.map((game) => createGameCard(game, gamesPlayingNow.get(game.slug))));
}

/** One shared snapshot for the whole grid, not a request per card. */
let gamesPlayingNow = new Map();

export async function renderGamesView(mode = "games", entries = null) {
  browseMode = mode;
  const created = ensureGamesShell();
  const catalog =
    state.catalogCache.length > 0 ? state.catalogCache : await window.playbound.getCatalog();
  if (state.currentView !== mode) return;
  if (!state.catalogCache.length && Array.isArray(catalog)) state.catalogCache = catalog;
  browseCatalog = entries || catalog;
  syncGenreOptions(browseCatalog);
  syncTagOptions(browseCatalog);
  if (created) {
    // The genre select is a pill row now; sort is the only dropdown left.
    const sortSelect = document.getElementById("games-sort");
    enhanceSelect(sortSelect);
    sortSelect?._syncCustomSelect?.();
  }
  paintGamesGrid(browseCatalog);
  markViewReady(views[browseMode]);

  // Painted without counts first so the grid is not held up by the network,
  // then repainted once the 15-minute snapshot resolves (usually from cache).
  const counts = await loadPlayingNowBySlug();
  if (counts.size > 0) {
    gamesPlayingNow = counts;
    if (state.currentView === mode) paintGamesGrid(browseCatalog);
  }
}

api.renderGamesView = renderGamesView;
api.paintGamesGrid = paintGamesGrid;
