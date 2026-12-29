import { fitsGroup, groupSizes } from "../library-owned/discoveryPick.mjs";
import { showDiscoveryPick } from "../discoveryPick.js";
import { itemSupportsController } from "../controllerTag.js";
import { readyInstalledGameSlugs } from "../multiplayerInstalled.js";
import { uiIcon } from "../uiIcons.js";
import { escapeHtml, state } from "../shared.js";
import { priceVisibleIn } from "../discovery.js";

import { attachPerformanceFilter, controls } from "../catalogControls.js";
const titles = controls.catalogTitles;
const fields = {
  games: ["genres", "features", "tags", "price", "players"],
  editions: ["base", "genres", "features", "tags", "price"],
  mods: ["base", "tags", "genres", "download"],
};
const labels = {
  players: "Party size", base: "Base game", genres: "Genre", features: "Features", tags: "Tags",
  price: "Price", download: "Download", sort: "Sort by",
};
const icons = {
  players: "friends", base: "games", genres: "shapes", features: "sliders", tags: "flag",
  price: "coins", download: "download", sort: "arrowUpDown",
};
const downloads = { "github-zip": "GitHub archive", "direct-zip": "Direct archive", external: "External site" };
const sorts = {
  players: "Most players", newest: "Newest on PlayBound", year: "Release year",
  name: "Name A–Z", reverse: "Name Z–A", base: "Base game",
};
// Only the games feed says when a title was added. Mods carry no dates at all.
const sortsFor = {
  games: ["players", "newest", "year", "name", "reverse"],
  editions: ["players", "year", "name", "reverse", "base"],
  mods: ["name", "reverse", "base"],
};
const addedAt = row => Date.parse(row.publishedAt || row.createdAt) || 0;

// Retain choices across detail navigation, even when Games and Editions
// exchange the same grid. Never retain a catalog snapshot in this map.
const sessions = new Map();

export function createCatalogToolbar(container, mode, apply, prices = []) {
  const editions = mode === "editions";
  const mods = mode === "mods";
  const keys = fields[mode];
  const sortKeys = sortsFor[mode];
  const filters = sessions.get(mode) || {
    query: "", sort: sortKeys[0], multiplayer: false, active: false, controller: false, installed: false, owned: editions,
    selected: Object.fromEntries(keys.map(k => [k, new Set()])),
  };
  sessions.set(mode, filters);
  const { selected } = filters;
  const grid = container.querySelector(".game-grid");
  const header = document.createElement("div");
  header.className = editions ? "catalog-tools edition-tools" : "catalog-tools";
  const countId = mods ? "mods-count" : "games-count";
  const trigger = key => `<button class="catalog-trigger" data-filter="${key}" aria-expanded="false">
    ${uiIcon(icons[key])}<span>${labels[key]}</span>${uiIcon("chevronDown", "catalog-arrow")}</button>`;
  header.innerHTML = `
    <div class="catalog-heading">
      <h1 class="view-title">${titles[mode]}</h1>
      <span id="${countId}" class="catalog-total" role="status"></span>
      <input class="catalog-query" id="${mode}-search" type="search" placeholder="Search ${mode}…" aria-label="Search ${mode}">
      ${trigger("sort")}
    </div>
    ${editions ? `<div class="catalog-quick" role="group" aria-label="Edition shortcuts">
      ${controls.editionShortcuts.map(([key, label]) => `<button class="catalog-trigger quick" data-quick="${key}"
        ${key === "owned" ? 'title="I own the base game"' : ""}>${key === "owned" ? uiIcon("library") :
          key === "active" ? '<span class="catalog-dot"></span>' : ""}${label}</button>`).join("")}
    </div>` : ""}
    <div class="catalog-bar">
      ${keys.map(trigger).join("")}
      ${mods || editions ? "" : `<div class="catalog-quick"><button class="catalog-trigger quick" data-quick="multiplayer">${uiIcon("multiplayer")}Multiplayer</button>
        <button class="catalog-trigger quick" data-quick="active"><span class="catalog-dot"></span>Has players</button>
        <button class="catalog-trigger quick" data-quick="controller">Controller</button>
        ${mode === "games" ? '<button class="catalog-trigger quick" data-quick="installed">Installed on this PC</button>' : ""}
      </div>`}
    </div>
    <div class="catalog-selections"></div>
    ${mods ? "" : '<div class="catalog-install-status" role="status"></div><div class="pb-discovery-pick" hidden></div>'}
    <div class="catalog-menu" popover="auto">
      <div class="catalog-menu-head"><strong></strong><button data-clear>Clear</button></div>
      <input type="search" class="catalog-find">
      <div class="catalog-options"></div>
      <button class="btn-primary" data-done></button>
    </div>`;
  grid.before(header);
  const find = selector => header.querySelector(selector);
  const search = find(".catalog-query");
  const menu = find(".catalog-menu");
  const optionSearch = find(".catalog-find");
  const options = find(".catalog-options");
  const chips = find(".catalog-selections");
  const done = find("[data-done]");
  const clear = find("[data-clear]");
  const triggers = Object.fromEntries([...header.querySelectorAll("[data-filter]")].map(b => [b.dataset.filter, b]));
  const content = document.getElementById("content");
  let openKey;
  let rows = [];
  let games = new Map();
  let baseTitles = new Map();
  let resultCount = 0;

  function values(row, key) {
    if (key === "base") return [row.baseGameSlug || row.parentGameSlug].filter(Boolean);
    if (key === "download") return [row.downloadKind].filter(Boolean);
    if (key === "genres" && mods) return games.get(row.baseGameSlug)?.genres || [];
    const entries = Array.isArray(row[key]) ? row[key] : [];
    return key === "tags" && !mods ? entries.filter(controls.isCatalogTag) : entries;
  }

  function label(key, value) {
    if (key === "players") return value + " players";
    if (key === "base") return baseTitles.get(value) || value;
    if (key === "price") return prices.find(p => p.value === value)?.label || value;
    if (key === "download") return downloads[value] || value;
    if (key === "sort") return sorts[value];
    return value;
  }

  function matches(row, skip) {
    return keys.every(key => {
      if (key === skip || !selected[key].size) return true;
      if (key === "players") return fitsGroup(row,Number([...selected.players][0]));
      if (key === "price") return state.discoveryMode === "FREE" ||
        priceVisibleIn(row.fromPriceCents, [...selected.price][0], row.accessTier);
      return values(row, key).some(value => selected[key].has(value));
    });
  }

  // Only compute option counts for the open menu. Each count includes
  // search, activity and all other facets, excluding its own group.
  function renderOptions() {
    const key = openKey;
    const sorting = key === "sort";
    const counts = new Map();
    if (sorting) {
      for (const sort of sortKeys) counts.set(sort, 0);
    } else if (key === "players") {
      const other = rows.filter(row => matches(row,key));
      for (const size of groupSizes) counts.set(String(size), other.filter(row=>fitsGroup(row,size)).length);
    } else if (key === "price") {
      const other = rows.filter(row => matches(row, key));
      for (const {value} of prices) {
        counts.set(value, other.filter(row => priceVisibleIn(row.fromPriceCents, value, row.accessTier)).length);
      }
    } else {
      for (const item of selected[key]) counts.set(item, 0);
      for (const row of rows) {
        const match = matches(row, key);
        for (const item of new Set(values(row, key))) {
          if (item) counts.set(item, (counts.get(item) || 0) + Number(match));
        }
      }
    }
    const entries = [...counts.keys()];
    if (!sorting && key !== "price") entries.sort((a,b) => label(key,a).localeCompare(label(key,b)));
    optionSearch.hidden = sorting || (entries.length <= 7 && !optionSearch.value);
    const q = optionSearch.value.trim().toLowerCase();
    const focused = options.contains(document.activeElement) ? document.activeElement.dataset.value : null;
    const scroll = options.scrollTop;
    options.innerHTML = entries.filter(value => label(key,value).toLowerCase().includes(q)).map(value => {
      const checked = sorting ? filters.sort === value :
        value === "any" && key === "price" ? !selected.price.size : selected[key].has(value);
      return `<button class="catalog-option" data-value="${escapeHtml(value)}" aria-pressed="${checked}">
        <span class="catalog-box">${checked ? uiIcon("check") : ""}</span>
        ${escapeHtml(label(key,value))}${sorting ? "" : `<span class="catalog-option-count">${counts.get(value)}</span>`}
      </button>`;
    }).join("") || '<p class="view-sub">No matches</p>';
    options.scrollTop = scroll;
    if (focused) options.querySelector('[data-value="' + CSS.escape(focused) + '"]')?.focus({preventScroll:true});
    clear.hidden = sorting || !selected[key].size;
    done.hidden = sorting;
    done.textContent = "Show " + resultCount + " " + (resultCount === 1 ? mode.slice(0,-1) : mode);
  }

  function positionMenu() {
    const rect = triggers[openKey].getBoundingClientRect();
    if (!rect.width) return menu.hidePopover();
    menu.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - menu.offsetWidth - 12)) + "px";
    menu.style.top = rect.bottom + 7 + "px";
    menu.style.maxHeight = Math.min(460, window.innerHeight - rect.bottom - 54) + "px";
  }

  menu.addEventListener("beforetoggle", event => {
    if (event.newState === "closed") {
      triggers[openKey].setAttribute("aria-expanded", "false");
      window.removeEventListener("resize", positionMenu);
      content.removeEventListener("scroll", positionMenu);
    }
  });
  for (const [key, button] of Object.entries(triggers)) {
    button.popoverTargetElement = menu;
    button.onclick = event => {
      event.preventDefault();
      if (menu.matches(":popover-open")) {
        menu.hidePopover();
        if (key === openKey) return;
      }
      openKey = key;
      menu.dataset.openFilter = key;
      button.setAttribute("aria-expanded", "true");
      find(".catalog-menu-head strong").textContent = key === "price" && mode === "editions" ? "Base game price" : labels[key];
      optionSearch.value = "";
      optionSearch.placeholder = "Find " + labels[key].toLowerCase() + "…";
      optionSearch.setAttribute("aria-label", optionSearch.placeholder);
      renderOptions();
      menu.showPopover();
      positionMenu();
      window.addEventListener("resize", positionMenu);
      content.addEventListener("scroll", positionMenu);
      options.scrollTop = 0;
      (optionSearch.hidden ? options.querySelector("button") || done : optionSearch).focus({preventScroll:true});
    };
  }
  done.onclick = () => {
    menu.hidePopover();
    triggers[openKey].focus({preventScroll:true});
  };
  menu.onkeydown = event => {
    if (event.key === "Escape") {
      event.stopPropagation();
      event.preventDefault();
      done.click();
    }
    if (event.key === "Enter" && event.target === optionSearch) options.querySelector("button")?.click();
  };
  optionSearch.oninput = renderOptions;

  function change() {
    content.scrollTop = 0;
    apply();
  }
  const performanceFilter = mods ? null : attachPerformanceFilter(find(".catalog-bar"), mode, change);
  search.value = filters.query;
  search.oninput = () => {
    filters.query = search.value;
    change();
  };
  clear.onclick = () => {
    selected[openKey].clear();
    optionSearch.value = "";
    change();
  };
  options.onclick = event => {
    const option = event.target.closest("[data-value]");
    if (!option) return;
    const value = option.dataset.value;
    if (openKey === "sort") {
      filters.sort = value;
      done.click();
    } else if (openKey === "players") {
      const active = selected.players.has(value);
      selected.players.clear();
      if (!active) selected.players.add(value);
      done.click();
    } else if (openKey === "price") {
      selected.price.clear();
      if (value !== "any") selected.price.add(value);
      done.click();
    } else {
      const group = selected[openKey];
      if (!group.delete(value)) group.add(value);
    }
    change();
  };
  let installed, installRequest = 0;
  function refreshInstalled() {
    const status = find(".catalog-install-status");
    if (!status) return;
    const ticket = ++installRequest;
    installed = null;
    status.textContent = "";
    if (filters.owned) {
      const owner = state.accountState?.userId;
      status.textContent = "Checking library…";
      Promise.allSettled([window.playbound.getCloudLibrary("editions"), window.playbound.getInstalled()]).then(([cloud, local]) => {
        if (ticket !== installRequest || !header.isConnected) return;
        if (owner !== state.accountState?.userId) return refreshInstalled();
        const account = cloud.status === "fulfilled" ? cloud.value : null;
        const connected = account && !account.unavailable && account.connected !== false;
        const pc = local.status === "fulfilled" && Array.isArray(local.value) ? local.value : null;
        if (!connected && !pc) {
          status.textContent = "Library unavailable. Toggle to retry.";
          return;
        }
        installed = controls.ownedBaseSlugs(connected ? account.entries : [], pc || []);
        status.textContent = !connected ? "This PC only" : !pc ? "Account only" : "";
        apply();
      });
      return;
    }
    if (!filters.installed) return;
    status.textContent = "Checking this PC…";
    window.playbound.getInstalled().then(list => {
      if (ticket !== installRequest || !header.isConnected) return;
      if (!Array.isArray(list)) throw Error("Install list unavailable");
      installed = readyInstalledGameSlugs(list);
      status.textContent = "";
      apply();
    }).catch(() => {
      if (ticket !== installRequest || !header.isConnected) return;
      status.textContent = "Couldn’t check this PC. Turn the installed filter off and on to retry.";
    });
  }
  refreshInstalled();
  chips.onclick = event => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.quickOff) {
      filters[button.dataset.quickOff] = false;
      if (button.dataset.quickOff === "installed") refreshInstalled();
    } else if (button.dataset.remove) selected[button.dataset.remove].delete(button.dataset.value);
    else {
      for (const group of Object.values(selected)) group.clear();
      performanceFilter?.clear();
      filters.multiplayer = filters.active = filters.controller = filters.installed = filters.owned = false;
      refreshInstalled();
      filters.query = search.value = "";
    }
    change();
  };
  for (const button of header.querySelectorAll("[data-quick]")) {
    button.onclick = () => {
      const key = button.dataset.quick;
      filters[key] = !filters[key];
      if (key === "installed" || key === "owned") refreshInstalled();
      change();
    };
  }

  function sync() {
    grid.toggleAttribute("data-owned-only", filters.owned);
    find(".catalog-total").textContent = controls.formatCount(resultCount);
    const items = [];
    for (const key of keys) {
      const button = triggers[key];
      button.hidden = key === "price" && state.discoveryMode === "FREE";
      if (button.hidden) continue;
      const group = selected[key];
      if (group.size) button.dataset.count = group.size;
      else delete button.dataset.count;
      for (const value of group) {
        const text = escapeHtml(label(key,value));
        items.push(`<button data-remove="${key}" data-value="${escapeHtml(value)}" aria-label="Remove ${text}">${text}${uiIcon("x")}</button>`);
      }
    }
    for (const button of header.querySelectorAll("[data-quick]")) {
      const key = button.dataset.quick;
      button.setAttribute("aria-pressed", filters[key]);
      if (filters[key] && !editions) {
        const name = escapeHtml(button.textContent.trim());
        items.push(`<button data-quick-off="${key}" aria-label="Remove ${name}">${name}${uiIcon("x")}</button>`);
      }
    }
    if (items.length || performanceFilter?.active || filters.active || filters.multiplayer || filters.controller || filters.owned || filters.query) {
      items.push('<button data-reset>Clear all</button>');
    }
    chips.innerHTML = items.join("");
    triggers.sort.querySelector("span").textContent = (editions ? "" : "Sort by: ") + sorts[filters.sort];
    triggers.sort.setAttribute("aria-label", "Sort by " + sorts[filters.sort]);
    if (menu.matches(":popover-open")) {
      renderOptions();
      positionMenu();
    }
  }

  return {
    refreshInstalled,
    get ownedOnly() { return filters.owned; },
    get checkingInstalls() { return (filters.installed || filters.owned) && !installed; },
    get installedOnly() { return filters.installed || filters.owned; },
    get usesActivity() { return filters.active || filters.sort === "players"; },
    filter(catalog, activity) {
      const q = filters.query.trim().toLowerCase();
      if (mods) games = new Map(state.catalogCache.map(game => [game.slug, game]));
      baseTitles = new Map();
      if (keys.includes("base")) {
        for (const row of catalog) {
          const slug = row.baseGameSlug || row.parentGameSlug;
          baseTitles.set(slug, row.baseGameTitle || row.parentGameTitle || games.get(slug)?.title || slug);
        }
      }
      const baseTitle = row => baseTitles.get(row.baseGameSlug || row.parentGameSlug) || "";
      const players = row => activity?.get(row.slug) || 0;
      rows = catalog.filter(row => {
        if (performanceFilter && !performanceFilter.matches(row)) return false;
        if (filters.active && !players(row)) return false;
        if (filters.controller && !itemSupportsController(row)) return false;
        if (filters.owned && !installed?.has(row.parentGameSlug)) return false;
        if (filters.installed && !installed?.has(row.slug)) return false;
        if (filters.multiplayer && !(row.isMultiplayer ?? row.multiplayer)) return false;
        return !q || [row.title, row.slug, row.blurb, row.tagline, baseTitle(row), row.baseGameSlug,
          ...(row.tags || []), ...values(row,"genres")].join(" ").toLowerCase().includes(q);
      });
      const results = rows.filter(row => matches(row));
      results.sort((a, b) => {
        const order = filters.sort === "players" ? players(b) - players(a) :
          filters.sort === "newest" ? addedAt(b) - addedAt(a) :
          filters.sort === "year" ? (b.releaseYear || 0) - (a.releaseYear || 0) :
          filters.sort === "base" ? baseTitle(a).localeCompare(baseTitle(b)) : 0;
        return order || (filters.sort === "reverse" ? -1 : 1) * String(a.title).localeCompare(String(b.title));
      });
      if (!mods) showDiscoveryPick(find(".pb-discovery-pick"), performanceFilter?.loading ? [] : results, {
        scope: [q, filters.sort, filters.active, filters.multiplayer, filters.controller, filters.installed, filters.owned,
          ...keys.map(key => [...selected[key]]), find(".catalog-performance select")?.value],
        groupSize: Number(selected.players?.values().next().value || 0),
        local: filters.installed, playing: activity,
      });
      resultCount = controls.catalogCount(results);
      sync();
      return results;
    },
  };
}
