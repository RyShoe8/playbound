import { cardInfo } from "../library-owned/cardInfo.mjs";
import { uiIcon } from "../uiIcons.js";
import { bindBrowserPlay } from "../browserGame.js";
import { discovery, reviewScan, imported } from "../libraryDiscovery.js";
import {partyAllowed,watchPartyAccess,bindExclusiveAccess} from "../passAccess.mjs";
import { partyStore } from "../partyStore.js";
import { bindCoverFallback, resetCoverLoader } from "../libraryArt.js";
export { recentArt } from "../libraryArt.js";
import {covers} from "../artCache.mjs";
import {itemSupportsController} from "../controllerTag.js";
import { bindPackSwitch } from "../packSwitch.js";
import { brandedConfirm } from "../installPrompt.js";
import { createFreeOfferCard, createGameCard } from "../cards.js";
import { maybeShowLaunchGuidance } from "../guidanceModal.js";
import {
  api,
  buildActivityPanelHtml,
  cacheInvoke,
  cachePeek,
  cacheInvalidate,
  CACHE_TTL,
  editionsContextSlug,
  enhanceSelect,
  escapeHtml,
  executableNoun,
  filterByCompatibility,
  gamePlayHintHtml,
  isEditionDesktopCompatible,
  isGameDesktopCompatible,
  isMacOS,
  isModDesktopCompatible,
  selectExecutableLabel,
  setStatus,
  markViewReady,
  startGameSession,
  state,
  views,
  resizedImageUrl,
  modsLabel,
  refreshMultiPass,
} from "../shared.js";
import { maybeOfferPhoneControllerThenPlay, playModWithInputChoice } from "../phoneController.js";

const favoriteLabel = (on) => `${uiIcon("favorites", on ? "" : "is-off")} Favorite`;
function paintTitle(el, starred, title) {
  el.textContent = title;
  if (starred) el.insertAdjacentHTML("afterbegin", `${uiIcon("favorites")} `);
}

let librarySnapshot;
let libraryRevision = 0;
let scanGeneration = 0;

document.addEventListener("pb-accounts-changed",()=>{
  cacheInvalidate("ownedStore");
  warmShelf=null;
});
window.playbound.onStoreLibraryChanged?.(()=>{
  document.dispatchEvent(new Event("pb-accounts-changed"));
  if(state.currentView==="library")void renderLibraryList();
});
let ownedModule;
/** The shared Owned module (platform/public/library-owned), bundled or from the repo in dev. */
async function loadOwnedModule() {
  if (ownedModule) return ownedModule;
  let base = new URL("../library-owned/", import.meta.url);
  let view;
  try {
    view = await import(new URL("owned.mjs", base).href);
    if (!view.installedGameOwner || !view.steamArt || !view.rankGames || !view.storeProductIds) throw new Error("Outdated library assets");
  }
  catch {
    base = new URL("../../../platform/public/library-owned/", import.meta.url);
    view = await import(new URL("owned.mjs", base).href);
  }
  const sheet=document.createElement("link");sheet.rel="stylesheet";sheet.onerror=()=>{sheet.onerror=null;sheet.href=new URL("../../../platform/public/library-owned/shelf.css",import.meta.url).href;};sheet.href=new URL("shelf.css",base).href;document.head.append(sheet);
  const {createShelf}=await import(new URL("sync.mjs",base).href).catch(()=>import(new URL("../../../platform/public/library-owned/sync.mjs",import.meta.url).href));
  ownedModule = { view, base, createShelf };
  return ownedModule;
}

/** Owned keeps the Installed layout; only the list it shows differs. */
function showLibrarySection(container, showOwned) {
  const wasOwned = container.classList.contains("library-show-owned");
  if (wasOwned !== showOwned) {activeSlug="";for(const id of ["pb-group","pb-name"]){const el=container.querySelector("#"+id);el.value="";el._syncCustomSelect?.();}}
  container.classList.toggle("library-show-owned", showOwned);
  container.querySelector("#library-section-name").textContent=showOwned?"Owned":"Library";
  container.querySelector("#pb-ownership").hidden=!showOwned;
  const group=container.querySelector("#pb-group");
  const prior=group.value;
  group.querySelector("[value=uninstalled]")?.remove();
  group.querySelector("[value=saved]")?.remove();
  group.querySelector("[value=otherPC]")?.remove();
  group.options[0].textContent=showOwned?"All owned":"All games";
  if(showOwned) group.add(new Option("On another device","otherPC"),1);
  if(showOwned) group.add(new Option("Saved & included","saved"),1);
  if(showOwned) group.add(new Option("Not installed here","uninstalled"),1);
  group.value=showOwned && !wasOwned ? "uninstalled" : prior;
  group._syncCustomSelect?.();
  container.querySelector(".pb-add-menu").open = false;
  closeLibraryScan();
  void toggleOwnedImportPanel(false);
}

const isConnected = () => Boolean(state.accountState?.connected);

function closeLibraryScan() {
  ++scanGeneration;
  const panel = document.getElementById("library-add-panel");
  panel?.classList.add("hidden");
  panel?.removeAttribute("aria-busy");
  panel?.replaceChildren();
}

async function showConnectedAccounts() {
  closeLibraryScan();
  if (state.currentView === "library") await toggleOwnedImportPanel(true);
}

function focusAddGames() {
  if (state.currentView === "library") views.library.querySelector(".pb-add-menu summary")?.focus({preventScroll:true});
}

function offerImportedGames() {
  const button = document.getElementById("library-view-imported");
  if (button) button.hidden = false;
}

/** Store connections and scanning share a single space above the current shelf. */
async function toggleOwnedImportPanel(forceOpen) {
  const panel = document.getElementById("library-owned");
  if (!panel) return;
  panel.hidden = !(forceOpen ?? panel.hidden);
  if (panel.hidden) { panel.replaceChildren(); return; }
  closeLibraryScan();
  const close = document.createElement("button");
  close.type = "button"; close.className = "btn-secondary btn-sm"; close.textContent = "Close";
  close.onclick = () => { void toggleOwnedImportPanel(false); focusAddGames(); };
  const host = document.createElement("div");
  host.textContent = "Loading…";
  panel.replaceChildren(close, host);
  close.focus({preventScroll:true});
  try {
    const { view, base } = await loadOwnedModule();
    if (!host.isConnected) return;
    const css = document.createElement("link");
    css.rel = "stylesheet"; css.href = new URL("owned.css", base).href;
    panel.prepend(css);
    await view.mountOwned(host, body => window.playbound.ownedStoreLibrary(body), url => window.playbound.openExternal(url),
      () => window.playbound.localStoreLibraries(), {
        connected: isConnected,
        importOnly: true,
        reload: () => cacheInvoke("ownedStore", CACHE_TTL.cloudLibrary, () => window.playbound.ownedStoreLibrary()),
        onChange: () => { if (host.isConnected) { offerImportedGames(); void renderLibraryList(); } },
      });
    if (!isConnected()) document.addEventListener("pass-access", function changed() {
      if (panel.contains(host) && !isConnected()) return;
      document.removeEventListener("pass-access", changed);
      if (panel.contains(host)) void toggleOwnedImportPanel(true);
    });
  } catch {
    host.textContent = "Could not load store accounts. ";
    const retry = document.createElement("button");
    retry.type = "button"; retry.className = "btn-secondary btn-sm"; retry.textContent = "Try again";
    retry.onclick = () => void toggleOwnedImportPanel(true);
    host.append(retry);
  }
}

function ensureLibraryShell() {
  const container = views.library;
  if (container.querySelector("#library-list")) return false;

  container.classList.add("pb-shelf");
  container.innerHTML = `
    <div class="section-header" style="margin-top: 0">
      <div>
        <h1 class="view-title" style="margin: 0"><span id="library-section-name">Library</span> <small id="library-count" class="library-count"></small></h1>
        </div>
      <button hidden type="button" class="btn-secondary btn-sm" id="library-view-imported">View imported games</button>
      <details class="pb-add-menu">
        <summary>${uiIcon("plus")}Add games${uiIcon("chevronDown")}</summary>
        <div>
          <button type="button" data-add="scan">${uiIcon("search")}Import your games</button>
          <button type="button" data-add="import">${uiIcon("installed")}Store accounts</button>
          <button type="button" data-add="folder">${uiIcon("folderSearch")}Scan a folder</button>
          <button type="button" data-add="manual">${uiIcon("pencil")}Add manually</button>
        </div>
      </details>
    </div>
    <div id="pb-ownership" hidden>
      <span role="status"></span>
      <button type="button" class="btn-secondary btn-sm" data-refresh>Refresh</button>
      <button type="button" class="btn-secondary btn-sm" data-import>Store accounts</button>
    </div>
    <section hidden id="library-owned" class="pb-owned library-add-panel"></section>
    <div id="library-add-panel" class="library-add-panel hidden"></div>
    <div class="section-header library-toolbar pb-tools">
      <select id="pb-group" aria-label="Show games"><option value="">All games</option><option value="party">Play together</option><option value="star">Favorites</option><option value="mods">With mods</option><option value="pad">Controller</option><option value="recent">Recently played</option><option value="friends">Friends playing</option><option value="editions">With editions</option><option value="saves">Cloud saves</option><option value="server">Server browser</option><option value="ready">Ready to play</option></select>
      <input id="pb-name" class="pb-name" type="search" aria-label="Filter by game name" placeholder="Filter by game name">
      <select id="pb-density" aria-label="Library layout"><option value="covers">Covers</option><option value="compact">Compact</option><option value="list">List</option></select>
      <select id="library-source" aria-label="Library source"><option value="">All sources</option><option value="catalog">PlayBound catalog</option><option value="custom-">All imports</option>${["Steam","GOG","Epic","Xbox","Flatpak"].map(store => `<option value="custom-${store.toLowerCase()}-">${store}</option>`).join("")}</select>
      <select id="library-genre" aria-label="Filter by genre"><option value="">All genres</option></select>
      <button id="pb-sort" type="button" aria-label="Reverse alphabetical order" title="Reverse alphabetical order">A–Z</button>
    </div>
    <div id="library-list" class="library-grid" style="margin-top: 20px"></div>
  `;

  const importedButton = container.querySelector("#library-view-imported");
  importedButton.onclick = async () => {
    importedButton.hidden = true;
    closeLibraryScan();
    await toggleOwnedImportPanel(false);
    await api.navigateTo("library", {section:"owned", force:true});
    for (const id of ["pb-name","pb-group","library-source","library-genre"]) {
      const field = container.querySelector("#"+id);
      field.value = ""; field._syncCustomSelect?.();
    }
    activeSlug = "";
    await renderLibraryList();
  };
  container.querySelector("#pb-ownership [data-import]").onclick=()=>toggleOwnedImportPanel();
  container.querySelector("#pb-ownership [data-refresh]").onclick=()=>{
    for(const key of ["ownedStore","cloudLibrary","installed"]) cacheInvalidate(key);
    void renderLibraryList();
  };
  localStorage.removeItem("pb-library-order");
  const genre = container.querySelector("#library-genre");
  enhanceSelect(genre);
  genre.addEventListener("change", filterChanged);
  const source = container.querySelector("#library-source");
  enhanceSelect(source);
  source.addEventListener("change", filterChanged);
  container.querySelector("#pb-name").addEventListener("input", filterChanged);
  function filterChanged() {
    activeSlug="";
    if (librarySnapshot) paintLibraryList(container.querySelector("#library-list"), librarySnapshot);
  }
  const sort=container.querySelector("#pb-sort");
  const paintSort=()=>{const reverse=localStorage.getItem("pb-sort")==="reverse";sort.textContent=reverse?"Z–A":"A–Z";sort.setAttribute("aria-pressed",String(reverse));};
  paintSort();
  sort.onclick=()=>{localStorage.setItem("pb-sort",sort.textContent==="A–Z"?"reverse":"forward");paintSort();filterChanged();};
  const density=container.querySelector("#pb-density");
  density.value=localStorage.getItem("pb-density")||"covers";
  for(const select of container.querySelectorAll("#pb-group,#pb-density")){
    enhanceSelect(select);select.addEventListener("change",async()=>{
      if(select.id==="pb-group"&&select.value==="friends")await friendsPlaying().catch(()=>setStatus("Friends unavailable",true));
      activeSlug="";localStorage.setItem("pb-density",density.value);filterChanged();
    });
  }
  document.addEventListener("keydown",e=>{
    if(container.classList.contains("active")&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="f"){
      e.preventDefault();document.querySelector("#global-search-input")?.focus();
    }
  });
  const menu=container.querySelector(".pb-add-menu");
  const trigger = menu.querySelector("summary");
  const choices = [...menu.querySelectorAll("button[data-add]")];
  menu.addEventListener("keydown", event => {
    if (event.key === "Escape" && menu.open) {
      event.stopPropagation();
      menu.open = false;
      trigger.focus();
    }
    if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
    event.preventDefault();
    menu.open = true;
    const index = choices.indexOf(document.activeElement);
    const next = event.key === "ArrowDown" ? index + 1 : index <= 0 ? choices.length - 1 : index - 1;
    choices[next % choices.length].focus();
  });
  menu.addEventListener("focusout", event => {
    if (!menu.contains(event.relatedTarget)) menu.open = false;
  });
  menu.addEventListener("click", async event => {
    const mode = event.target.closest("button[data-add]")?.dataset.add;
    if (!mode) return;
    menu.open = false;
    trigger.focus();
    if (mode === "manual") return addManual();
    if (mode === "import") return showConnectedAccounts();
    await toggleLibraryAddPanel(true, mode === "folder");
  });

  document.getElementById("btn-sync-lib-settings")?.addEventListener("click", () => {
    void window.playbound.syncLibraryNow?.();
  });

  return true;
}

/** Genres present in these rows, A–Z, for the genre filter. */
export function libraryGenres(rows) {
  return [...new Set(rows.flatMap(row => row.genres || []))].sort((a, b) => a.localeCompare(b));
}

/** Lowercase letters and digits only, so "half life" finds "Half-Life". */
export function librarySearchKey(text) {
  return String(text || "").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "");
}

/** Search, source and genre narrow the list; it always reads A–Z by title. */
export function filterLibraryRows(rows, { query = "", source = "", genre = "" } = {}) {
  const key = librarySearchKey(query);
  return rows.filter(row => (!key || librarySearchKey(row.title).includes(key)) &&
    (source === "catalog" ? !row.slug.startsWith("custom-") : row.slug.startsWith(source) || row.sources?.some(s=>s.startsWith(source))) &&
    (!genre || (row.genres || []).includes(genre)))
    .sort((a, b) => a.title.localeCompare(b.title));
}

function syncGenreOptions(select, rows) {
  if (!select) return "";
  const genres = libraryGenres(rows);
  const current = genres.includes(select.value) ? select.value : "";
  const wanted = ["", ...genres];
  const counts = new Map();
  for (const row of rows) for (const value of new Set(row.genres || [])) counts.set(value,(counts.get(value)||0)+1);
  const labels = wanted.map(value => (value || "All genres")+" ("+(value ? counts.get(value) : rows.length)+")");
  if (wanted.length!==select.options.length || wanted.some((value,i)=>select.options[i].value!==value || select.options[i].textContent!==labels[i])) {
    const options = wanted.map((value,i)=>Object.assign(document.createElement("option"),{value,textContent:labels[i]}));
    HTMLSelectElement.prototype.replaceChildren.call(select, ...options);
  }
  select.value = current;
  select._syncCustomSelect?.();
  return current;
}

function catalogListFrom(raw) {
  return Array.isArray(raw) ? raw : raw?.games || [];
}

async function loadLibraryLocalData() {
  // onCatalogUpdated replaces this array on sync. Avoid copying the entire
  // catalog over Electron IPC each time someone returns from another view.
  const catalog = state.catalogCache?.length ? state.catalogCache : (await window.playbound.getCatalog?.()) || [];
  if (Array.isArray(catalog) && catalog.length > 0) {
    state.catalogCache = catalog;
  }

  const [installed, installedMods] = await Promise.all([
    cacheInvoke("installed", CACHE_TTL.installed, () => window.playbound.getInstalled()),
    cacheInvoke("installedMods", CACHE_TTL.installedMods, () =>
      window.playbound.getInstalledMods?.() || Promise.resolve([])
    ),
  ]);

  const local = installed || [];
  const entries = new Map(catalogListFrom(catalog).map(game => [game.slug, game]));
  const { view } = await loadOwnedModule();
  const owner = view.installedGameOwner(local
    .filter(game => !game.custom && !game.slug.startsWith("custom-") &&
      (game.exe || game.installedEditions?.some(edition => edition.exe)))
    .map(game => ({ ...entries.get(game.slug), slug: game.slug, title: game.title })));
  const aliases = new Map();
  const visible = local.filter(game => {
    const slug = owner(game.slug, game.title);
    if (slug === game.slug) return true;
    if (!aliases.has(slug)) aliases.set(slug, []);
    aliases.get(slug).push(game.slug, ...(game.libraryAliases || []));
    return false;
  });
  return {
    catalog, owner,
    installed: visible.map(game => aliases.has(game.slug)
      ? { ...game, libraryAliases: [...(game.libraryAliases || []), ...aliases.get(game.slug)] }
      : game),
    installedMods: installedMods || [],
  };
}

function paintLibraryLoading(list) {
  resetCoverLoader();
  // No columns while loading; the redistribute listener keys off this being
  // empty, so it must not hold cards that are no longer on the page.

  clearTimeout(shelfTimers.get(list));
  list.innerHTML = `<p class="view-sub" style="text-align:center;padding:40px 0">Loading library…</p>`;
}

function paintLibraryList(list, snapshot) {
  resetCoverLoader();
  clearTimeout(shelfTimers.get(list));
  librarySnapshot = snapshot;
  shelfSettings();
  const { installed, installedMods, modTitles, catalog, cloudLib, ownedStore = [] } = snapshot;
  const hasLocalGames = installed.length > 0;
  const hasMods = installedMods.length > 0;

  const catalogList = catalogListFrom(catalog);
  const catalogBySlug = new Map(catalogList.map((g) => [g.slug, g]));

  const storeCovers = new Map(ownedStore.map(game => [game.slug, game.covers]));
  const catalogByTitle = new Map(catalogList.map(game => [game.title?.trim().toLowerCase(), game]));
  function withImportedArt(game) {
    if (!game.slug.startsWith("custom-")) return game;
    const match = catalogByTitle.get(game.title?.trim().toLowerCase());
    const art = game.coverImage || match?.coverImage;
    const fallback = `https://playbound.club/api/library/artwork/${encodeURIComponent(game.slug)}?title=${encodeURIComponent(game.title || "")}`;
    const covers = storeCovers.get(game.slug) || ownedModule.view.steamArt(game.slug, null, "https://playbound.club");
    return { ...game, description:match?.description||match?.blurb, coverImage: art || covers[0] || fallback,
      covers: covers.length ? covers : [fallback],
      genres: game.genres?.some(g=>g!=="Custom") ? game.genres : match?.genres||game.genres };
  }
  const installedSlugs = new Set(installed.flatMap(game => [game.slug, ...(game.libraryAliases || [])]));
  const cloudEntries = Array.isArray(cloudLib?.entries) ? cloudLib.entries : [];
  const cloudTitles = new Map(cloudEntries.map(entry => [entry.gameSlug, entry.title]));
  const modOwner = mod => snapshot.owner(mod.baseGameSlug, cloudTitles.get(mod.baseGameSlug));
  const otherDeviceSlugs = [...new Set(cloudEntries
    .map(e => snapshot.owner(e.gameSlug, e.title))
    .filter(slug => !installedSlugs.has(slug)))];

  const localGames = new Set();
  const localEditions = new Set();
  for (const game of installed) {
    const editions = (game.installedEditions || []).filter(edition => edition.exe || edition.dir);
    if (game.pending && !game.exe && !editions.length) continue;
    localGames.add(game.slug);
    for (const edition of editions) {
      if (namedEdition(edition.editionSlug)) localEditions.add(game.slug + "/" + edition.editionSlug);
    }
    if (game.exe && namedEdition(game.editionSlug)) localEditions.add(game.slug + "/" + game.editionSlug);
  }
  const showingOwned = list.closest(".library-show-owned") !== null;
  const count = document.getElementById("library-count");
  if (!showingOwned) count.textContent =
    `${localGames.size} ${localGames.size === 1 ? "game" : "games"} · ${localEditions.size} ${localEditions.size === 1 ? "edition" : "editions"} · ${installedMods.length} ${installedMods.length === 1 ? "mod" : "mods"} installed here`;

  if (showingOwned) {
    count.textContent = "";
    const summary=document.querySelector("#pb-ownership span");
    summary.textContent=snapshot.storeWarning || (ownedStore.length ?
      "Games from your local and connected libraries. Find installed games in Installed." :
      "Import Steam, GOG, Epic and other libraries to see games you haven’t installed.");
  }
  const hasAnyGames = hasLocalGames || hasMods || otherDeviceSlugs.length > 0 || ownedStore.length > 0;

  if (!hasAnyGames && !showingOwned) {
    document.querySelector("#xp-shelf")?.remove();
    list.innerHTML = `
      <div class="library-empty" style="text-align: center; padding: 40px 0;">
        <p class="view-sub">No games yet. Browse the catalog or add one you already installed.</p>
        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:12px">
          <button class="btn-primary" id="btn-go-games" type="button">Browse Games</button>
          <button class="btn-secondary" id="btn-empty-add" type="button">Add existing game</button>
        </div>
      </div>
    `;
    document.getElementById("btn-go-games")?.addEventListener("click", () => api.navigateTo("games"));
    document.getElementById("btn-empty-add")?.addEventListener("click", () => {
      void toggleLibraryAddPanel(true);
    });
    return;
  }

  const rows = [];
  const addRow = (title, local, build, slug = "", _lastPlayed = "", genres = catalogBySlug.get(slug)?.genres) => rows.push({ title, local, build, slug, lastPlayed: Date.parse(_lastPlayed)||0, genres: [...new Set((genres || []).map(value => String(value).trim()).filter(Boolean))] });

  for (const item of installed) {
    const game = withImportedArt(item);
    addRow(game.title || game.slug, true, () =>
      buildLibraryGameBlock(game, installedMods.filter(m => modOwner(m) === game.slug || game.libraryAliases?.includes(m.baseGameSlug)), modTitles, {
        installedHere: !game.pending, catalogEntry: catalogBySlug.get(game.slug),
      }), game.slug, game.lastPlayed || "", game.genres?.length ? game.genres : catalogBySlug.get(game.slug)?.genres
    );
  }

  // Games installed on other devices or saved in account library
  for (const slug of otherDeviceSlugs) {
    const catEntry = catalogBySlug.get(slug);
    const title =
      catEntry?.title || cloudTitles.get(slug) ||
      slug.replace(/^custom-/, "").replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    const cloudGame = withImportedArt({
      slug,
      title,
      blurb: catEntry?.blurb || "",
      art: catEntry?.art || ["#1e1b4b", "#6366f1"],
      coverImage: catEntry?.coverImage || null,
      genres: catEntry?.genres || [],
      approxSize: catEntry?.approxSize || "",
      testing: Boolean(catEntry?.testing || catEntry?.status === "testing"),
    });
    addRow(title, false, () => buildLibraryGameBlock(cloudGame, installedMods.filter(m => m.baseGameSlug === slug), modTitles, { ownedElsewhere: true, catalogEntry: catEntry }), slug, "", cloudGame.genres);
  }

  const orphanMods = installedMods.filter(
    (m) =>
      m.baseGameSlug &&
      !installedSlugs.has(modOwner(m)) &&
      !otherDeviceSlugs.includes(m.baseGameSlug)
  );
  const orphansByBase = new Map();
  for (const mod of orphanMods) {
    const key = mod.baseGameSlug;
    if (!orphansByBase.has(key)) orphansByBase.set(key, []);
    orphansByBase.get(key).push(mod);
  }
  for (const [baseSlug, mods] of orphansByBase) {
    const title = baseSlug
      .split("-")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
    const fakeGame = {
      slug: baseSlug,
      title,
      blurb: "",
      art: ["#312e81", "#a78bfa"],
      coverImage: null,
      dir: null,
      exe: null,
    };
    if (!showingOwned) addRow(title, true, () => buildLibraryGameBlock(fakeGame, mods, modTitles, { orphan: true }), baseSlug);
  }

  const bySlug=new Map(rows.map(r=>[r.slug,r]));
  const aliasesBySlug=new Map(installed.map(game=>[game.slug,game.libraryAliases||[]]));
  const stores=new Map();
  const savedOnly = new Set();
  for (const game of cloudEntries) {
    const owner = snapshot.owner(game.gameSlug,game.title);
    if(game.owned===false || game.multiPassExclusive || (game.owned===undefined && game.saved && !game.installed && !game.ownedElsewhere))
      savedOnly.add(owner);
  }
  for(const row of rows) row.sources=aliasesBySlug.get(row.slug)?.slice() || [];
  const copy = ownedModule.view.connectedStoreIndex(rows.map(row=>({
    slug:row.slug,title:row.title,sources:row.sources,steamAppId:catalogBySlug.get(row.slug)?.steamAppId,
  })));
  for(const game of ownedStore){
    const source=game.slug.slice(0,game.slug.indexOf("-",7)+1);
    if(source)stores.set(source,game.store);
    const slug = copy(game);
    if(activeSlug && (activeSlug===game.slug||activeSlug===game.catalogSlug))activeSlug=slug;
    savedOnly.delete(slug);
    let row=bySlug.get(slug);
    if(!row){
      const match=catalogBySlug.get(game.catalogSlug)||catalogByTitle.get(game.title.trim().toLowerCase());
      const storeGame={slug:game.slug,title:game.title,coverImage:game.coverUrl||match?.coverImage||game.covers?.[0]||null,covers:game.covers,genres:match?.genres||[],art:["#1e1b4b","#6366f1"]};
      addRow(game.title,false,()=>buildLibraryGameBlock(storeGame,[],modTitles,{store:{...game,store:row.stores.join(" · ") + (row.cached ? " · Check access in store" : ""),actions:row.actions}}),game.slug,"",storeGame.genres);
      row=rows.at(-1);row.sources=[];row.actions=[];
      bySlug.set(slug,row);
    }
    bySlug.set(game.slug,row);
    row.sources.push(game.slug);
    if(game.detected){row.detected=true;localGames.add(row.slug);}
    row.cached = !row.local && (row.cached ?? true) && !!game.cached;
    row.stores ||= [];
    if(!row.stores.includes(game.store))row.stores.push(game.store);
    if(!row.actions && !row.local){
      const existing=row.build;
      row.actions=[];
      row.build=()=>{
        const block=existing();
        const actions=block.querySelector(".library-card-actions");
        if(actions)appendStoreActions(actions,row.actions);
        return block;
      };
    }
    for(const action of game.actions) if(!row.actions?.some(a=>a[1]===action[1]))row.actions?.push(action);
  }
  const sourcePicker=document.getElementById("library-source");
  const wanted=new Map([["","All sources"],["catalog","PlayBound catalog"],["custom-","All imports"]]);
  for(const name of ["Steam","GOG","Epic","Xbox","Flatpak"])wanted.set("custom-"+name.toLowerCase()+"-",name);
  if(showingOwned)for(const [value,name] of stores)if(!wanted.has(value))wanted.set(value,name);
  if (sourcePicker.length!==wanted.size || [...sourcePicker.options].some(o=>wanted.get(o.value)!==o.text)) {
    const current=sourcePicker.value;
    sourcePicker.replaceChildren(...Array.from(wanted,([value,name])=>new Option(name,value)));
    sourcePicker.value=wanted.has(current)?current:"";
    sourcePicker._syncCustomSelect?.();
  }
  const source = sourcePicker.value;
  const scope=state.currentViewParams?.section;
  const group=document.querySelector("#pb-group").value;
  const savedView=showingOwned && group==="saved";
  const otherPC=showingOwned && group==="otherPC";
  document.getElementById("library-section-name").textContent=otherPC?"On another device":savedView?"Saved & included":showingOwned?"Owned":scope==="favorites"?"Favorites":"Library";
  const remoteOnly = new Set(otherDeviceSlugs.filter(slug=>!savedOnly.has(slug)));
  const sectionRows=rows.filter(row=>{
    if(scope==="favorites")return !!marks[row.slug]?.star;
    if(scope==="collections")return !!marks[row.slug]?.folder;
    if(!showingOwned)return row.local;
    if(savedView)return savedOnly.has(row.slug) && !row.local;
    if(otherPC)return remoteOnly.has(row.slug);
    return !!row.stores?.length;
  });
  const genreSelect = document.querySelector("#library-genre");
  const genre = syncGenreOptions(genreSelect, sectionRows);
  const nameFilter=document.querySelector("#pb-name").value.trim().toLowerCase();
  const localBySlug=new Map(installed.map(g=>[g.slug,g]));
  const modGames=new Set(installedMods.map(modOwner));
  const filtered = filterLibraryRows(sectionRows, { source, genre });
  const ranked = nameFilter ? ownedModule.view.rankGames(filtered.map(row => ({
    ...row, searchAliases: catalogBySlug.get(row.slug)?.searchAliases,
  })), nameFilter, { titlesOnly: true }) : filtered;
  const matches=ranked.filter(row=>{
    const cat=catalogBySlug.get(row.slug), game=localBySlug.get(row.slug)||cat;
    if(group==="friends")return playingFriends.has(row.slug);
    if(group==="uninstalled")return !localGames.has(row.slug);
    if(group==="ready")return cat?.instantPlay || row.local&&game&&!game.pending&&(game.exe||game.installedEditions?.some(e=>e.exe));
    if(group==="server")return game?.hasServerBrowser||cat?.hasServerBrowser;
    if(group==="editions")return namedEdition(game?.editionSlug) ||
      game?.installedEditions?.some(e=>namedEdition(e.editionSlug)) ||
      cat?.editions?.some(e=>namedEdition(e.slug) && !e.virtual && e.status!=="archived" &&
        !["hidden","unlisted"].includes(e.visibility) && isEditionDesktopCompatible(e,cat));
    if(group==="saves")return game?.cloudSavesSupported||game?.installedEditions?.some(e=>e.cloudSavesSupported);
    if(group==="star")return !!marks[row.slug]?.star;
    if(group==="recent")return row.lastPlayed>0;
    if(group==="mods")return modGames.has(row.slug);
    if(group==="pad")return itemSupportsController(cat||game);
    if(group==="party")return game?.custom||gameSupportsParty(game,{catalogEntry:cat});
    return true;
  });
  if(group==="recent"||document.body.classList.contains("xp-tv")&&!showingOwned)matches.sort((a,b)=>b.lastPlayed-a.lastPlayed);
  else if(localStorage.getItem("pb-sort")==="reverse")matches.reverse();
  document.getElementById("pb-sort").hidden=group==="recent"||document.body.classList.contains("xp-tv")&&!showingOwned;
  if (showingOwned) {
    const n=sectionRows.length;
    const here=sectionRows.filter(row=>localGames.has(row.slug)).length;
    count.textContent=(matches.length===n ? "" : matches.length+" of ")+n+(n===1?" game":" games")+(savedView?" saved for later or included with a subscription":" · "+here+" installed here · "+(n-here)+" not installed");
  }
  paintShelf(list,matches,catalogBySlug);
  if (!matches.length) {
    const message=document.createElement("div");message.className="pb-empty";message.textContent="No matching games. ";
    const clear=document.createElement("button");clear.className="btn-secondary";clear.textContent="Clear filters";
    clear.onclick=()=>{for(const id of ["pb-group","pb-name","library-genre","library-source"]){const sel=document.getElementById(id);sel.value="";sel._syncCustomSelect?.();}activeSlug="";paintLibraryList(list,snapshot);};
    if(showingOwned&&!sectionRows.length&&!savedView&&!otherPC)message.textContent="Connect a store or import a library to see your games here.";
    else if(group||nameFilter||genre||source)message.append(clear);
    else if(scope==="favorites"||scope==="collections")message.textContent=scope==="favorites"?"Open a game and choose Favorite to pin it here.":"No games in your saved collections.";
    list.append(message);
  }
}

const playingFriends=new Map();
let friendFetch=0;
async function friendsPlaying(){
  const version=++friendFetch;
  const data=await window.playbound.getPlayAvailability();
  if(version!==friendFetch)return;
  playingFriends.clear();
  for(const f of data?.friends||[])if(f.online&&f.playing?.slug)playingFriends.set(f.playing.slug,f.username);
  if(data?.error) setStatus(data.error,true);
}
let shelfOwner="",marks={},activeSlug="",returnY=0,shelf;
function shelfSettings(){
  const account=state.accountState;
  const owner=account?.connected&&account.userId?String(account.userId):"device";
  if(owner===shelfOwner&&shelf)return;
  if(!ownedModule?.createShelf)return;
  shelf?.stop();
  shelfOwner=owner;activeSlug="";playingFriends.clear();friendFetch++;
  const local=owner==="device";
  shelf=ownedModule.createShelf({
    owner,storage:localStorage,
    legacyKey:!local&&account.username&&account.username!=="device"?"pb-shelf-"+account.username:"pb-shelf-"+owner,
    request:local?null:body=>window.playbound.libraryShelf(body),
    notify(next,status){
      if(owner!==shelfOwner)return;
      const changed=JSON.stringify(next)!==JSON.stringify(marks);
      marks=next;
      if(state.currentView!=="library")return;
      if(status)setStatus(status);
      const list=document.getElementById("library-list");
      if(changed&&list&&librarySnapshot&&!activeSlug)paintLibraryList(list,librarySnapshot);
      else if(changed&&list){
        const cell=list.querySelector(".pb-current");
        const favorite=cell?.querySelector(".pb-hubbar [aria-pressed]");
        if(favorite){
          const star=!!marks[activeSlug]?.star;
          favorite.innerHTML=favoriteLabel(star);favorite.setAttribute("aria-pressed",String(star));
          const face=cell.querySelector(".pb-face");
          paintTitle(face.querySelector("strong"),star,face.title);
        }
      }
    }
  });
  marks=shelf.items;
  void shelf.refresh();
}
api.changeShelfOwner=()=>{
  const importedButton = document.getElementById("library-view-imported");
  if (importedButton) importedButton.hidden = true;
  discovery.clear();
  closeLibraryScan();
  ++libraryRevision;
  resetCoverLoader();
  warmShelf=null;shelf?.stop();shelf=null;marks={};activeSlug="";librarySnapshot=null;
  cacheInvalidate("cloudLibrary");cacheInvalidate("ownedStore");
  void toggleOwnedImportPanel(false);
  document.getElementById("library-list")?.replaceChildren();
  document.querySelectorAll(".pb-connections").forEach(el=>el.remove());
  if(state.currentView==="library")void renderLibraryView();
};
function refreshShelf(){
  if(state.currentView==="library"){shelfSettings();void shelf?.refresh(false);}
}
if(typeof window!=="undefined"){
  window.addEventListener("online",refreshShelf);
  window.addEventListener("focus",refreshShelf);
}
const baseEditionKeys = new Set(["__base__", "default", "official", "base"]);
function namedEdition(slug) {
  return !!slug && !baseEditionKeys.has(slug);
}

function quickPlayButton(card) {
  return card.querySelector(".library-card-head .btn-lib-play,.library-card-head .xp-import-play")
    || card.querySelector(".library-edition-row .btn-lib-play[data-preferred]")
    || card.querySelector(".library-edition-row .btn-lib-play:not(:disabled)");
}

// Keep input responsive on large imports. A newer filter or enrichment
// supersedes any remaining work from the prior render.
const shelfTimers = new WeakMap();
function renderShelfBatches(list, rows, buildCell, complete) {
  clearTimeout(shelfTimers.get(list));
  list.replaceChildren();
  let index = 0;
  function next() {
    const deadline = performance.now() + 8;
    const nodes = [];
    while (index < rows.length && nodes.length < 32) {
      nodes.push(buildCell(rows[index++]));
      if (performance.now() >= deadline) break;
    }
    list.append(...nodes);
    if (index < rows.length) shelfTimers.set(list, setTimeout(next, 0));
    else {
      shelfTimers.delete(list);
      complete?.();
    }
  }
  next();
}

function paintShelf(list,rows,catalogBySlug){
  list.classList.add("pb-covers");
  list.dataset.density=document.querySelector("#pb-density").value;
  const buildCell = row => {
    const block=row.build();
    block.classList.add("pb-cell");
    block.dataset.game=row.slug;
    const face=document.createElement("button");
    face.className="pb-face";face.type="button";
    const thumb=block.querySelector(".library-thumb").cloneNode(true);
    const img=thumb.querySelector("img");
    if(img){
      img.decoding="async";
      const cached=covers.get(img.src);
      img.loading=cached?"eager":"lazy";
      img.addEventListener("load",()=>covers.remember(img),{once:true});
      bindCoverFallback(img, thumb);
    }
    const title=document.createElement("strong"),status=document.createElement("small");
    const star=marks[row.slug]?.star;
    paintTitle(title,star,row.title);
    const editionCount=Number(block.dataset.editionCount || 0);
    status.textContent=block.classList.contains("is-pending") ? "Check installation"
      : editionCount ? editionCount + (editionCount===1 ? " edition" : " editions") : "";
    if (list.closest(".library-show-owned")) {
      const storeKey=/^custom-([^-]+)-/.exec(row.slug)?.[1];
      const storeName=({steam:"Steam",gog:"GOG",epic:"Epic",xbox:"Xbox",flatpak:"Flatpak",ea:"EA",ubisoft:"Ubisoft",amazon:"Amazon",battlenet:"Battle.net",humble:"Humble",itchio:"itch.io",playstation:"PlayStation"})[storeKey];
      const sources = row.stores?.join(" · ") || storeName || (storeKey ? "Imported" : "PlayBound");
      status.textContent=[sources,row.local || row.detected ? "Installed" : row.cached ? "Check access in store" : "",status.textContent].filter(Boolean).join(" · ");
      status.title=status.textContent;
    }
    face.dataset.pbInfo = cardInfo({ title: row.title, kind: "Library", details: [status.textContent,
      row.local || row.detected ? "Installed on this PC" : "", ...(row.stores || [])] });
    face.append(thumb,title,status);
    const fast=document.createElement("div");fast.className="pb-fast";
    const bar=document.createElement("div");bar.className="pb-hubbar";
    const action=(host,text,fn)=>{
      const b=document.createElement("button");b.type="button";b.textContent=text;b.onclick=fn;host.append(b);return b;
    };
    const scroll=list.closest(".view");
    const back=action(bar,list.closest(".library-show-owned")?"← Owned":"← Library",()=>{
      activeSlug="";block.classList.remove("pb-current");
      if(["favorites","collections"].includes(state.currentViewParams?.section)||document.querySelector("#pb-group").value==="star"){paintLibraryList(list,librarySnapshot);list.querySelector(".pb-face")?.focus();return;}
      if(scroll)scroll.scrollTop=returnY;
      face.focus({preventScroll:true});face.scrollIntoView({block:"nearest"});
    });
    const favorite=action(bar,"Favorite",()=>{
      void shelf.edit(row.slug,{star:!marks[row.slug]?.star});
      const on=marks[row.slug]?.star;
      favorite.innerHTML=favoriteLabel(on);favorite.setAttribute("aria-pressed",String(on));
      paintTitle(title,on,row.title);
    });
    favorite.innerHTML=favoriteLabel(star);favorite.setAttribute("aria-pressed",String(!!star));
    const art=thumb.querySelector("img");
    if(art){
      const backdrop=art.cloneNode();backdrop.loading='lazy';backdrop.className="pb-backdrop";bindCoverFallback(backdrop, thumb);block.append(backdrop);
    }
    if(!row.slug.startsWith("custom-")&&!block.classList.contains("is-orphan")){
      const blurb = catalogBySlug.get(row.slug)?.blurb;
      if (blurb) {
        const summary = document.createElement("p");
        summary.className = "view-sub pb-library-blurb";
        summary.textContent = blurb;
        block.querySelector(".library-card-copy")?.append(summary);
      }
      const links=document.createElement("nav");links.className="pb-hub-links";
      action(links,"Game overview",()=>api.openGameDetail(row.slug,"library"));
      if(row.lastPlayed){
        const time=document.createElement("span");time.textContent="Last played "+new Date(row.lastPlayed).toLocaleDateString();links.append(time);
      }
      block.querySelector(".library-card-copy")?.append(links);
    }
    face.onclick=()=>{
      activeSlug=row.slug;returnY=scroll?.scrollTop||0;block.classList.add("pb-current");
      block.scrollIntoView({block:"start"});back.focus({preventScroll:true});
    };
    block.addEventListener("keydown",e=>{
      if(e.key==="Escape"&&!e.defaultPrevented&&!block.querySelector(".action-menu-panel:not(.hidden)"))back.click();
    });
    if(activeSlug===row.slug)block.classList.add("pb-current");
    for(const [label,target] of [["Play",quickPlayButton(block)],["Party",block.querySelector(".library-card-head .btn-lib-party")]]){
      if(target&&!target.disabled)action(fast,label,()=>target.click()).setAttribute("aria-label",label+" · "+row.title);
    }
    block.prepend(face,fast,bar);return block;
  };
  // TV's Jump back in shelf needs the played dates from every card.
  renderShelfBatches(list, rows, buildCell, () => {
    window.dispatchEvent(new CustomEvent("pb-library", { detail: list }));
  });
  if(!list.dataset.prefetch){
    list.dataset.prefetch="true";
    const warm=e=>{
      const cell=e.target.closest(".pb-cell");if(!cell||activeSlug)return;
      const next=[];
      for(let n=cell.nextElementSibling;n&&next.length<5;n=n.nextElementSibling){
        const img=n.querySelector(".pb-face img");if(img)next.push(img);
      }
      covers.warm(next);
    };
    list.addEventListener("focusin",warm);
    list.addEventListener("pointerover",warm);
    window.addEventListener("blur",()=>covers.clear());
  }
}
async function enrichLibraryList(list, local, revision) {
  const needsMods = local.installedMods.length > 0;
  // Keep offline installs and other stores accessible if the account service is down.
  let cloudUnavailable = false;
  const [modsCat, cloudLib, stores] = await Promise.all([
    needsMods
      ? cacheInvoke("mods", CACHE_TTL.mods, () => window.playbound.getModsCatalog()).catch(() => ({ mods: [] }))
      : Promise.resolve({ mods: [] }),
    cacheInvoke("cloudLibrary", CACHE_TTL.cloudLibrary, () =>
      window.playbound.getCloudLibrary?.() || Promise.resolve(null)
    ).catch(() => { cloudUnavailable = true; return null; }),
    loadOwnedStoreGames(),
  ]);
  const {ownedStore,storeWarning}=stores;

  if (revision !== libraryRevision || state.currentView !== "library" ||
      list !== document.getElementById("library-list")) return;
  // Keep the first paint and scroll position when nothing was added.
  if (!list.closest(".library-show-owned") && local.installed.length && !needsMods && !cloudLib?.entries?.length && !ownedStore.length) return;

  const modTitles = new Map((modsCat?.mods || []).map((m) => [m.slug, m.title]));
  paintLibraryList(list, {
    ...local,
    modTitles,
    cloudLib,
    ownedStore,
    storeWarning: cloudUnavailable || cloudLib?.unavailable ? "Your account library couldn’t load. Refresh to try again." : storeWarning,
  });
}

/** Imported store games (Steam, GOG, Epic…) for the Owned grid; none when signed out. */
async function loadOwnedStoreGames(){
  const {view}=await loadOwnedModule();
  try{
    const [local, cloud] = await Promise.all([
      window.playbound.localLibrary?.().catch(() => null),
      cacheInvoke("ownedStore", CACHE_TTL.cloudLibrary, () => window.playbound.ownedStoreLibrary?.() || null).catch(() => null),
    ]);
    const online = view.uniqueStoreGames(cloud?.libraries || []);
    const known = new Set(online.flatMap(view.storeProductIds));
    const offline = (local?.games || []).filter(game => !view.storeProductIds(game).some(alias => known.has(alias)));
    const detected=new Set(cloud?.installedProducts||[]);
    const ownedStore=view.uniqueStoreGames([{games:offline},{games:online}]).map(game=>({
      ...game,slug:view.storeSlug(game),products:view.storeProductIds(game),covers:view.coverSources(game),actions:view.storeActions(game).map(([name,url])=>{
        const found=detected.has(view.storeSlug(game))&&!url.startsWith("playnite:");
        return [found?"Add installed copy":name,url,found];
      }),
      detected:detected.has(view.storeSlug(game))
    }));
    return {ownedStore,storeWarning:cloud?.warning || (!cloud && isConnected() ? "Showing local games. Couldn’t refresh connected stores." : "")};
  }catch{
    return {ownedStore:[],storeWarning:state.accountState?.connected?"Couldn’t load your connected stores. Refresh to try again.":"Sign in to see your imported libraries."};
  }
}

async function renderLibraryList() {
  const revision = ++libraryRevision;
  const list = document.getElementById("library-list");
  if (!list) return;

  const local = await loadLibraryLocalData();
  if (revision !== libraryRevision) return;
  const hasLocal = local.installed.length > 0 || local.installedMods.length > 0;

  if (list.closest(".library-show-owned")) {
    document.querySelector("#pb-ownership span").textContent="Checking your store libraries…";
    document.getElementById("library-count").textContent="";
    paintLibraryLoading(list);
  } else if (hasLocal) {
    paintLibraryList(list, {
      ...local,
      modTitles: new Map(),
      cloudLib: null,
    });
  } else {
    paintLibraryLoading(list);
  }

  await enrichLibraryList(list, local, revision);
}

// Only reuse a shelf after its cloud enrichment settled. Compare the actual
// cache entries so installs, sign-outs and invalidations immediately win.
let warmShelf;
function currentShelfInputs(section) {
  const sources = ["installed", "installedMods", "cloudLibrary", "ownedStore"];

  if (librarySnapshot?.installedMods?.length) sources.push("mods");
  const data = [];
  for (const key of sources) {
    const hit = cachePeek(key, key === "ownedStore" ? CACHE_TTL.cloudLibrary : CACHE_TTL[key]);
    if (!hit?.fresh) return null;
    data.push(hit.data);
  }
  return [section, shelf, marks, librarySnapshot, state.catalogCache, state.compatibilityFilter,
    state.discoveryMode, document.body.classList.contains("xp-tv"), ...data];
}
async function renderLibraryView(options = {}, returning = false) {
  const revision = ++libraryRevision;
  const container = views.library;
  ensureLibraryShell();
  await loadOwnedModule();
  if (revision !== libraryRevision) return;
  const before=shelf;
  shelfSettings();
  if(before===shelf)void shelf.refresh(false);
  const section=state.currentViewParams?.section||"installed";
  if (returning && warmShelf && !options.focusGame && !options.importLibrary && !activeSlug &&
      container.dataset.section === section && !container.querySelector("#library-add-panel:not(.hidden)") &&
      container.querySelector("#library-list .pb-cell")) {
    const inputs = currentShelfInputs(section);
    if (inputs && inputs.length === warmShelf.length && inputs.every((item, i) => item === warmShelf[i])) return;
  }
  warmShelf = null;
  // Background inventory updates must preserve an open import panel or keyboard menu.
  if(container.dataset.section!==section){
    showLibrarySection(container, section === "owned");
    container.dataset.section=section;
    activeSlug="";
    for(const id of ["pb-name","library-genre","library-source"]){
      const select=document.getElementById(id);select.value="";select._syncCustomSelect?.();
    }
  }
  if(options.focusGame){activeSlug=options.focusGame;for(const id of ["pb-group","pb-name","library-genre","library-source"]){const sel=document.getElementById(id);sel.value="";sel._syncCustomSelect?.();}}
  const list = document.getElementById("library-list");
  const local = await loadLibraryLocalData();
  if (revision !== libraryRevision) return;
  const hasLocal = local.installed.length > 0 || local.installedMods.length > 0;

  // Before painting: the menu item's label depends on this, and it cannot wait
  // on IPC while the menu is opening.
  await loadRunAsAdminState(local.installed.map((g) => g.slug).filter(Boolean), revision);
  if (revision !== libraryRevision) return;

  if (list.closest(".library-show-owned")) {
    document.querySelector("#pb-ownership span").textContent="Checking your store libraries…";
    document.getElementById("library-count").textContent="";
    paintLibraryLoading(list);
  } else if (hasLocal) {
    paintLibraryList(list, {
      ...local,
      modTitles: new Map(),
      cloudLib: null,
    });
  } else {
    paintLibraryLoading(list);
  }

  markViewReady(container);
  if (options.importLibrary) void toggleLibraryAddPanel(true);
  void enrichLibraryList(list, local, revision).then(() => {
    if (revision === libraryRevision && state.currentView === "library" && list.isConnected) {
      warmShelf = currentShelfInputs(section);
    }
  });
}

async function toggleLibraryAddPanel(forceOpen = false, folder = false, refresh = false) {
  const panel = document.getElementById("library-add-panel");
  if (!panel) return;
  if (!forceOpen && !panel.classList.contains("hidden")) return closeLibraryScan();
  if (panel.getAttribute("aria-busy") === "true" && !panel.classList.contains("hidden") && !folder) return;
  void toggleOwnedImportPanel(false);
  const generation = ++scanGeneration;
  const device = isMacOS() ? "Mac" : "PC";
  panel.classList.remove("hidden");
  panel.setAttribute("aria-busy", "true");
  panel.innerHTML = `
    <div class="library-add-header">
      <strong>Import your games</strong>
      <button type="button" class="btn-secondary btn-sm" id="library-add-close">Close</button>
    </div>
    <div class="library-scan-progress" role="status">
      <progress aria-label="Scanning game libraries"></progress>
      <div><strong>Checking games on this ${device}…</strong>
      <p class="view-sub">Looking for installed games and saved store libraries. No sign-in needed.</p></div>
    </div>`;
  panel.querySelector("#library-add-close").onclick = () => { closeLibraryScan(); focusAddGames(); };

  let installed, scanned, settings;
  try {
    [installed, scanned, settings] = await Promise.all([
      window.playbound.getInstalled(), discovery.read(folder, refresh), window.playbound.getSettings(),
    ]);
  } catch {
    scanned = { error: "Couldn’t read your library. Try scanning again." };
    settings = {};
  }
  if (generation !== scanGeneration || !panel.isConnected) return;
  panel.removeAttribute("aria-busy");
  const {candidates, hasGames} = reviewScan(scanned, installed, librarySnapshot?.ownedStore);
  const total = candidates.length;
  const needsReview = candidates.filter(g => g.review).length;
  const uninstalled = candidates.filter(g => g.uninstalled && !g.review).length;
  const here = total - needsReview - uninstalled;
  const sources = new Set(candidates.map(g => g.autoSource));
  const updates = [sources.has("steam-local") && "Steam", sources.has("galaxy") && "GOG Galaxy"].filter(Boolean).join(" and ");
  const suggested = needsReview && needsReview === total;
  const heading = scanned?.error ? "Scan incomplete" : suggested
    ? "Only possible matches left" : total
    ? `Found ${total} game${total === 1 ? "" : "s"}`
    : scanned?.truncated ? "No new games in the folders checked"
    : hasGames ? "Your library is up to date" : "No games found";
  const description = total
    ? [here && `${here} installed`, uninstalled && `${uninstalled} not installed`, needsReview && `${needsReview} to review`].filter(Boolean).join(" · ")
    : hasGames ? "No new games found." : "Choose a game folder or add a game manually.";
  panel.querySelector(".library-scan-progress").remove();
  panel.insertAdjacentHTML("beforeend", `
    <div id="library-scan-block">
      <div class="library-add-header">
        <div role="status">
          <strong>${heading}</strong>
          ${scanned?.error ? `<p role="alert">${escapeHtml(scanned.error)}</p>` : `<p class="view-sub">${description}</p>`}
          ${scanned?.truncated ? "<p>Folder scan limit reached. Choose a narrower folder to see more games.</p>" : ""}
        </div>
        ${total ? '<button type="button" class="btn-primary btn-sm" id="btn-add-scanned" aria-live="polite">Add selected</button>' : ""}
      </div>
      ${uninstalled ? '<p class="view-sub">Uninstalled games go to Owned. Nothing will download.</p>' : ""}
      ${candidates.some(g => g.cached && !g.review) ? '<p class="view-sub">Steam may include shared games. Access is checked when you install.</p>' : ""}
      ${updates && !scanned.syncing ? `<label class="filter-check library-auto"><input id="library-auto" type="checkbox" checked> Keep ${updates} up to date on this device</label>` : ""}
      ${total ? `<details class="library-scan-review">
        <summary>Review games (${total})</summary>
        ${needsReview ? '<p class="view-sub">Possible matches start unchecked. Select only games you recognize.</p>' : ""}
        ${total > 100 ? '<input type="search" id="scan-filter" placeholder="Find a detected game" aria-label="Find a detected game">' : ""}
        <div id="library-scan-list"></div>
        <button type="button" class="btn-secondary btn-sm" id="library-ignore">Hide unchecked</button>
      </details>` : ""}
      <div class="library-scan-actions">
        <button type="button" class="btn-secondary btn-sm" id="library-rescan">Scan again</button>
        ${settings.canUndoLibraryImport ? '<button type="button" class="btn-secondary btn-sm" id="library-undo">Undo last import</button>' : ""}
      </div>
    </div>
    <div class="library-add-header library-scan-accounts">
      <span class="view-sub">Missing a store library?</span>
      <button type="button" class="btn-secondary btn-sm" id="library-connect">Store accounts</button>
    </div>
    <details class="library-scan-options"><summary>More options</summary>
    <div class="library-scan-actions">
      <button type="button" class="btn-secondary btn-sm" id="library-folder">Scan a folder</button>
      <button type="button" class="btn-secondary btn-sm" id="btn-add-custom-exe">Add manually</button>
      ${scanned?.syncing ? '<button type="button" class="btn-secondary btn-sm" id="library-stop-sync">Stop local library updates</button>' : ""}
      ${scanned?.rootCount ? '<button type="button" class="btn-secondary btn-sm" id="library-forget">Forget scan folders</button>' : ""}
      ${settings.ignoredLibraryCount ? '<button type="button" class="btn-secondary btn-sm" id="library-reset">Restore hidden</button>' : ""}
    </div></details>
    <details id="import-sharing"><summary>Choose imported games for Play Together</summary>
      <p class="view-sub">Select multiplayer games you want to play with others. Players who select the same store version can find you during your shared play windows.</p>
      <input type="search" id="import-sharing-search" placeholder="Search imported games" aria-label="Search imported games for Play Together" />
      <div id="import-sharing-options"></div>
    </details>
  `);
  panel.querySelector("#library-rescan").onclick = () => toggleLibraryAddPanel(true, false, true);
  panel.querySelector("#library-connect").onclick = showConnectedAccounts;

  const sharing = panel.querySelector("#import-sharing");
  const shareable = (installed || []).filter(game => /^custom-(steam|gog|epic|flatpak|xbox)-/.test(game.slug));
  sharing.hidden = !shareable.length;
  const sharedSlugs = new Set(settings.matchableImports || []);
  const shareSearch = sharing.querySelector("input");
  function showSharingChoices() {
    if (!sharing.open) return;
    const matches = shareable.filter(game => game.title.toLowerCase().includes(shareSearch.value.toLowerCase()));
    sharing.querySelector("#import-sharing-options").innerHTML = matches.slice(0,50).map(game =>
      `<label class="filter-check"><input type="checkbox" value="${escapeHtml(game.slug)}" ${sharedSlugs.has(game.slug) ? "checked" : ""} /> ${escapeHtml(game.title)}</label>`
    ).join("") + (matches.length > 50 ? "<p>Search to narrow the list.</p>" : "") || "No matching imported games.";
  }
  sharing.addEventListener("toggle", showSharingChoices);
  shareSearch.addEventListener("input", showSharingChoices);
  sharing.addEventListener("change", async event => {
    const box = event.target;
    if (box.type !== "checkbox") return;
    if (box.checked) sharedSlugs.add(box.value);
    else sharedSlugs.delete(box.value);
    try { await window.playbound.saveSettings({ matchableImports:[...sharedSlugs] }); }
    catch (error) { setStatus(error.message || "Could not save sharing choices.", true); }
  });
  const scanList = document.getElementById("library-scan-list");
  const selected = new Set(candidates.filter(game => !game.review).map(game => game.slug));
  let scanPage = 0;
  let adding = false;
  let importStatus = "Adding games…";
  function refreshSelection() {
    const button = panel.querySelector("#btn-add-scanned");
    if (!button) return;
    button.disabled = adding;
    panel.querySelector("#library-ignore").disabled = adding || selected.size === total;
    panel.querySelectorAll(".library-scan-pick, .library-scan-actions button, #library-connect, #library-auto, #library-add-close").forEach(el => { el.disabled = adding; });
    if (adding) { button.textContent = importStatus; return; }
    button.textContent = !selected.size ? "Choose games" : selected.size === 1 ? "Add 1 game" : selected.size === total ? `Add all ${total} games` : `Add ${selected.size} games`;
  }
  function paintScan() {
    const query = panel.querySelector("#scan-filter")?.value.toLowerCase() || "";
    const matches = candidates.filter(game => (game.title + " " + (game.provider || "")).toLowerCase().includes(query))
      .sort((a,b) => Number(!!b.review) - Number(!!a.review));
    const offset = scanPage * 100;
    scanList.innerHTML = matches.slice(offset, offset + 100).map(game =>
      `<label class="filter-check"><input type="checkbox" class="library-scan-pick" value="${escapeHtml(game.slug)}" ${selected.has(game.slug) ? "checked" : ""} />
      <span>${escapeHtml(game.title)}${game.provider ? " · " + escapeHtml(game.provider) : ""}${game.review ? " · Possible match" : game.uninstalled ? game.cached ? " · From history" : " · Not installed" : " · Installed"}${game.reviewPath ? `<small style="display:block;overflow-wrap:anywhere">${escapeHtml(game.reviewPath)}</small>` : ""}</span></label>`
    ).join("") || '<p class="view-sub">No matching games. Try another folder or add a missing game below.</p>';
    if (matches.length > 100) {
      const nav = document.createElement("nav");
      for (const [label,step] of [["Previous", -1],["Next", 1]]) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;
        button.disabled = step < 0 ? !scanPage : offset + 100 >= matches.length;
        button.onclick = () => { scanPage += step; paintScan(); scanList.scrollTop = 0; };
        nav.append(button);
      }
      scanList.append(nav);
    }
    refreshSelection();
  }
  if (scanList) scanList.onchange = event => {
    const box = event.target;
    if (box.checked) selected.add(box.value);
    else selected.delete(box.value);
    refreshSelection();
  };
  panel.querySelector("#scan-filter")?.addEventListener("input", () => { scanPage = 0; paintScan(); });
  if (scanList) paintScan();
  panel.querySelector("#library-folder")?.addEventListener("click", () => toggleLibraryAddPanel(true, true));
  for (const action of ["undo", "reset", "ignore", "forget", "stop-sync"]) {
    panel.querySelector("#library-" + action)?.addEventListener("click", async () => {
      const hidden = candidates.filter(game => !selected.has(game.slug)).map(game => game.slug);
      const result = await window.playbound.manageLibraryImport(action, hidden);
      discovery.clear();
      if (generation !== scanGeneration) return;
      if (action === "undo") {
        cacheInvalidate("installed");
        cacheInvalidate("ownedStore");
        await toggleLibraryAddPanel(false);
        await api.renderLibraryView();
        setStatus(result ? "Last import undone. Your game files are still on disk." : "No unchanged entries to undo.");
      } else await toggleLibraryAddPanel(true);
    });
  }
  document.getElementById("btn-add-scanned")?.addEventListener("click", async () => {
    if (adding) return;
    const slugs = [...selected];
    if (!slugs.length) {
      panel.querySelector(".library-scan-review").open = true;
      return;
    }
    try {
      adding = true;
      importStatus = `Checking 0 of ${slugs.length}…`;
      refreshSelection();
      setStatus(`Adding ${slugs.length} game${slugs.length === 1 ? "" : "s"}…`);
      const auto = panel.querySelector("#library-auto")?.checked ?? scanned?.syncing;
      const res = await window.playbound.addScannedGames(slugs, (checked, total) => {
        if (generation !== scanGeneration || !panel.querySelector("#btn-add-scanned")) return;
        importStatus = checked === total ? "Saving library…" : `Checking ${checked} of ${total}…`;
        refreshSelection();
      }, scanned?.localScan, auto);
      cacheInvalidate("installed");
      cacheInvalidate("ownedStore");
      imported(scanned, res);
      const added = res?.added?.length || 0;
      setStatus(res?.warning || `Added ${added} of ${slugs.length} selected game${slugs.length === 1 ? "" : "s"}.${res?.localCount ? " Find games you haven’t installed in Owned." : ""}${added < slugs.length ? " Scan again to check missing games." : ""}`);
      if (generation === scanGeneration) {
        closeLibraryScan();
        if (res?.localCount) offerImportedGames();
        if (state.currentView === "library") await api.renderLibraryView();
      }
    } catch (err) {
      adding = false;
      if (generation === scanGeneration) refreshSelection();
      discovery.clear();
      setStatus(err.message || String(err), true);
    }
  });

  document.getElementById("btn-add-custom-exe")?.addEventListener("click", addManual);
}

async function addManual(){
    try {
      setStatus("Selecting game executable…");
      const res = await window.playbound.addCustomGame();
      if (res?.status === "cancelled") {
        setStatus("Locate cancelled.");
        return;
      }
      setStatus(`${res?.title || "Game"} added to library.`);
      closeLibraryScan();
      api.renderLibraryView();
    } catch (err) {
      setStatus(err.message || String(err), true);
    }
}

/**
 * A "⋯" button that reveals secondary actions.
 *
 * Library cards had every action as a peer button — Play, Folder, Saves,
 * Display, Remove — so a game with three editions showed sixteen buttons of
 * identical weight, and Remove sat directly beside Play. Collapsing everything
 * except the primary action leaves one obvious thing to click and puts the
 * destructive one behind a deliberate second step.
 *
 * @param {{label: string, onClick: function, danger?: boolean}[]} items
 */
/**
 * Visible one-click Uninstall for an installed game or edition. The main
 * process shows the branded confirmation, then removes PlayBound's files or
 * hands off to Steam or the game's own uninstaller.
 */
function buildUninstallButton(game, ed = null, { compact = false } = {}) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `btn-danger ${compact ? "btn-xs" : "btn-sm"} btn-lib-uninstall`;
  btn.textContent = "Uninstall";
  const label = ed && compact ? `${game.title} — ${ed.name}` : game.title;
  btn.title = `Uninstall ${label}`;
  btn.addEventListener("click", async (e) => {
    e.stopPropagation();
    btn.disabled = true;
    try {
      const res = await window.playbound.uninstall(game.slug, ed?.slug || null);
      if (res?.status === "cancelled") return;
      if (res?.status === "handed-off") {
        setStatus(res.handler === "steam"
          ? `Finish uninstalling ${label} in Steam. PlayBound removes it from your library when Steam is done.`
          : `Finish uninstalling ${label} in its uninstaller. PlayBound removes it from your library when it's done.`);
        return;
      }
      if (res?.status === "incomplete") {
        setStatus(res.warning || `Could not finish uninstalling ${label}.`, true);
      } else if (res?.warning) {
        setStatus(`Removed ${label} from your library. ${res.warning}`, true);
      } else {
        setStatus(`Uninstalled ${label}`);
      }
      cacheInvalidate("installed");
      api.renderLibraryView();
    } catch (err) {
      setStatus(err?.message || String(err), true);
    } finally {
      btn.disabled = false;
    }
  });
  return btn;
}

function uninstallAction(game,edition){
  const control=buildUninstallButton(game,edition);
  return {label:"Uninstall",danger:true,onClick:()=>control.click()};
}
function buildOverflowMenu(items) {
  const wrap = document.createElement("div");
  wrap.className = "action-menu";

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "btn-secondary btn-sm action-menu-trigger";
  trigger.setAttribute("aria-haspopup", "true");
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-label", "More actions");
  trigger.textContent = "⋯";

  const menu = document.createElement("div");
  menu.className = "action-menu-panel hidden";
  menu.setAttribute("role", "menu");

  for (const item of items) {
    if (!item) continue;
    const entry = document.createElement("button");
    entry.type = "button";
    entry.className = `action-menu-item${item.danger ? " danger" : ""}`;
    entry.setAttribute("role", "menuitem");
    entry.textContent = item.label;
    entry.addEventListener("click", (e) => {
      e.stopPropagation();
      close();
      item.onClick(e);
    });
    menu.appendChild(entry);
  }

  function close() {
    menu.classList.add("hidden");
    trigger.setAttribute("aria-expanded", "false");
    document.removeEventListener("click", onOutside, true);
    document.removeEventListener("keydown", onKey, true);
  }
  function onOutside(e) {
    if (!wrap.contains(e.target)) close();
  }
  function onKey(e) {
    if (e.key === "Escape") close();
  }

  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    const opening = menu.classList.contains("hidden");
    // Only one menu open at a time, or stale popovers stack up over cards.
    document
      .querySelectorAll(".action-menu-panel:not(.hidden)")
      .forEach((p) => p.classList.add("hidden"));
    if (!opening) {
      close();
      return;
    }
    menu.classList.remove("hidden");
    trigger.setAttribute("aria-expanded", "true");
    document.addEventListener("click", onOutside, true);
    document.addEventListener("keydown", onKey, true);
  });

  wrap.appendChild(trigger);
  wrap.appendChild(menu);
  return wrap;
}

/**
 * The artwork thumbnail for a library row.
 *
 * Falls back to the game's gradient and initial, and does the same if the
 * image fails to load, so a dead cover never leaves an empty rectangle.
 */
/**
 * Whether an edition name tells the player anything.
 *
 * "Official", "Official Vanilla Edition" and friends are what almost every
 * game reports, so showing them adds a line of text to every row that carries
 * no information. Anything else — Project Quarm, Rat King Adventure — is
 * precisely what someone needs to see.
 */
/*
 * Which games have their editions expanded.
 *
 * Kept outside the render because the library re-renders itself after every
 * install, uninstall and edition action — without this, expanding a game's
 * editions and then removing one would collapse the panel under the player
 * mid-task. Persisted so it also survives a restart, and read through a
 * try/catch because a renderer with storage disabled must still work.
 */
const EXPANDED_EDITIONS_KEY = "playbound_library_expanded_editions";

function loadExpandedEditions() {
  try {
    const raw = localStorage.getItem(EXPANDED_EDITIONS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

const expandedEditions = loadExpandedEditions();

function setEditionsExpanded(slug, open) {
  if (!slug) return;
  if (open) expandedEditions.add(slug);
  else expandedEditions.delete(slug);
  try {
    localStorage.setItem(EXPANDED_EDITIONS_KEY, JSON.stringify([...expandedEditions]));
  } catch {
    /* storage unavailable — the panel still toggles for this session */
  }
}

function isMeaningfulEditionName(name) {
  const trimmed = String(name || "").trim();
  if (!trimmed) return false;
  return !/^(official|default|standard|base|vanilla)\b/i.test(trimmed);
}

function buildLibraryThumb(game, catalogEntry) {
  const thumb = document.createElement("div");
  thumb.className = "library-thumb";
  const grad =
    Array.isArray(game.art) && game.art.length >= 2
      ? `linear-gradient(135deg, ${game.art[0]}, ${game.art[1]})`
      : `linear-gradient(135deg, #312e81, #a78bfa)`;
  thumb.style.background = grad;
  thumb.textContent = (game.title || "?").charAt(0);

  const linked = game.editionSlug && !["official", "default", "__base__"].includes(game.editionSlug)
    ? catalogEntry?.editions?.find(e => e.slug === game.editionSlug)?.linkedArt
    : catalogEntry?.linkedArt;
  const poster = linked?.poster;
  if (game.coverImage || poster) {
    const img = document.createElement("img");
    const original = game.coverImage;
    const sources = [...new Set([poster && resizedImageUrl(poster, 256), resizedImageUrl(original, 256), original, ...(game.covers || [])].filter(Boolean))];
    thumb.dataset.sources = JSON.stringify(sources);
    const steamId = /^custom-steam-([1-9]\d{0,9})$/.exec(game.slug)?.[1];
    if (steamId) thumb.dataset.steamAppId = steamId;
    img.alt = "";
    img.loading = "lazy";
    bindCoverFallback(img, thumb);
    thumb.appendChild(img);
  }
  return thumb;
}

/**
 * Make an edition's name open that edition's page.
 *
 * Only stored catalog editions have a page of their own. A synthesized
 * (virtual) edition, or an install the catalog no longer lists, would land on
 * "Edition not found", so those open the game's page instead.
 */
function bindEditionLink(el, game, ed) {
  if (!el) return;
  const rec = ed?.catalogRecord;
  const hasOwnPage =
    Boolean(rec) && !rec.virtual && !String(rec.id || "").startsWith("virtual:");
  const open = (e) => {
    e.stopPropagation();
    if (hasOwnPage) api.openEditionDetail(game.slug, ed.slug);
    else api.openGameDetail(game.slug, "library");
  };
  el.addEventListener("click", open);
  el.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      open(e);
    }
  });
}

/**
 * One installed game, as a single horizontal card.
 *
 * Previously this was a 192px-wide column holding a vertical cover card, then
 * a strip of buttons, then a mods disclosure — three separate boxes that read
 * as unrelated, with no width left for a row of controls. Everything now lives
 * inside one bordered card: art and title on the left, the action for that
 * game on the right, and editions and mods nested beneath a divider so they
 * clearly belong to the game above them rather than floating alongside it.
 */
function buildLibraryGameBlock(game, gameMods, modTitles, opts = {}) {
  const block = document.createElement("div");
  block.className = "library-game-block";
  if(!game.pending&&!opts.ownedElsewhere&&Date.parse(game.lastPlayed))block.dataset.played=String(Date.parse(game.lastPlayed));
  const profileItem = ed => ({
    label: game.slug.startsWith("custom-") || opts.orphan ? "Launch profile & milestones" : "Manage game",
    onClick: () => game.slug.startsWith("custom-") || opts.orphan
      ? window.dispatchEvent(new CustomEvent("pb-profile",{detail:{game,ed}}))
      : api.navigateTo("gameDetail",{slug:game.slug,manage:true,editionSlug:ed?.installedRecord?.editionSlug || ed?.slug || game.editionSlug}),
  });
  // State drives the dimming and cursor that used to live on the old card
  // classes, which this layout no longer emits.
  if (opts.orphan) block.classList.add("is-orphan");
  if (game.pending) block.classList.add("is-pending");

  const head = document.createElement("div");
  head.className = "library-card-head";
  head.appendChild(buildLibraryThumb(game, opts.catalogEntry));

  const copy = document.createElement("div");
  copy.className = "library-card-copy";

  const installedEditions = game.installedEditions || [];
  const soleEdition = installedEditions.length === 1 ? installedEditions[0] : null;
  const editionLabel = soleEdition && namedEdition(soleEdition.editionSlug)
    ? soleEdition.editionName : "";
  const instant = opts.catalogEntry?.instantPlay && !game.exe && !installedEditions.length;
  const subtitle = instant ? "Play in PlayBound · No install needed" : opts.store
    ? [game.genres?.[0], opts.store.store].filter(Boolean).join(" · ")
    : opts.orphan
    ? "Installed mods only"
    : opts.ownedElsewhere
      ? [game.genres?.[0], `In your Library · Not on this ${isMacOS() ? "Mac" : "PC"}`].filter(Boolean).join(" · ")
      : game.pending
        ? game.scanning
          ? "Scanning for install…"
          : `Install not found yet — ${selectExecutableLabel().toLowerCase()}`
        : [editionLabel, game.genres?.[0], game.approxSize].filter(Boolean).join(" · ");

  const isTesting = Boolean(game.testing || game.status === "testing");
  const testingBadge = isTesting
    ? `<span class="badge card-testing-badge" style="margin-left: 6px; font-size: 10px; vertical-align: middle;">Testing</span>`
    : "";

  copy.innerHTML = `
    <div class="library-card-title">${escapeHtml(game.title)}${testingBadge}</div>
    <div class="library-card-sub">${escapeHtml(subtitle || "")}</div>
  `;
  const description=game.blurb||opts.catalogEntry?.tagline||game.description;
  if(description&&description!=="Custom Game"){
    const text=document.createElement("p");text.className="pb-description";text.textContent=description.slice(0,240);copy.append(text);
  }
  head.appendChild(copy);
  block.appendChild(head);

  if (!opts.orphan && !game.slug.startsWith("custom-")) {
    copy.querySelector(".library-card-title")?.addEventListener("click", () =>
      api.openGameDetail(game.slug, "library")
    );
    copy.querySelector(".library-card-title")?.classList.add("linkish");
  }

  const actions = document.createElement("div");
  actions.className = "library-card-actions";

  if (opts.store) {
    appendStoreActions(actions,opts.store.actions);
    head.appendChild(actions);
    return block;
  }

  if (game.slug.startsWith("custom-")) {
    const play = document.createElement("button");
    play.type = "button";
    play.className = "btn-primary btn-sm xp-import-play";
    play.textContent = opts.ownedElsewhere ? "Find my copy" : "Play";
    play.onclick = async () => {
      if (opts.ownedElsewhere) return toggleLibraryAddPanel(true);
      play.disabled = true;
      try {
        // Imported store copies ask how to play too (their store's controller data counts).
        await maybeOfferPhoneControllerThenPlay(game, async (launchOpts) => {
          const result = await window.playbound.play(game.slug, null, null, launchOpts);
          startGameSession(game.slug, game.title, result?.editionSlug || game.editionSlug);
        }, game.slug);
      } catch (error) { setStatus(error.message || "Could not launch the game.", true); }
      finally { play.disabled = false; }
    };
    actions.append(play);
    if (!opts.ownedElsewhere) {
      const imported = copy.querySelector(".library-card-title");
      imported.classList.add("linkish");
      imported.tabIndex=0;
      imported.setAttribute("role","button");
      imported.onclick=profileItem().onClick;
      imported.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();imported.click();}};
      actions.append(buildOverflowMenu([profileItem(),...(game.canUninstall?[uninstallAction(game)]:[])]));
    }
    const party = buildStartPartyButton(game,opts);
    if (party) actions.append(party);

    if (!opts.ownedElsewhere) {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn-secondary btn-sm";
      remove.textContent = "Remove";
      remove.onclick = async () => {
        if (!await brandedConfirm({title:`Remove ${game.title} from your library?`,body:"Your game files stay on this device.",confirmLabel:"Remove from library",icon:"disk"})) return;
        try {
          await window.playbound.manageLibraryImport("remove",[game.slug]);
          cacheInvalidate("installed");
          cacheInvalidate("cloudLibrary");
          await api.renderLibraryView();
        } catch (error) { setStatus(error.message || "Could not remove the library entry.",true); }
      };
      actions.append(remove);
    }
    head.appendChild(actions);
    return block;
  }
  function addBrowserPlay(container, ed) {
    const play = document.createElement("button");
    play.type = "button";
    play.className = "btn-success btn-sm btn-lib-play";
    play.textContent = "Play Now";
    bindBrowserPlay(play, game.slug);
    container.append(play);
    const party = buildStartPartyButton(game, opts, ed);
    if (party) container.append(party);
  }
  if (game.pending && !instant && !(game.exe || (game.installedEditions || []).some((e) => e.exe))) {
    actions.innerHTML = `
      <button class="btn-primary btn-sm btn-lib-locate" type="button">${selectExecutableLabel()}</button>
      <button class="btn-secondary btn-sm btn-lib-dismiss" type="button">Dismiss</button>
    `;
    actions.querySelector(".btn-lib-locate")?.addEventListener("click", async (e) => {
      e.stopPropagation();
      try {
        setStatus(`Searching this PC for ${game.title}…`);
        const res = await window.playbound.locateExe(game.slug);
        if (res?.status === "cancelled") {
          setStatus("Locate cancelled.");
          return;
        }
        setStatus(`${game.title} added to library.`);
        api.renderLibraryView();
      } catch (err) {
        setStatus(err.message || String(err), true);
      }
    });
    actions.querySelector(".btn-lib-dismiss")?.addEventListener("click", async (e) => {
      e.stopPropagation();
      if (!(await brandedConfirm({ title: `Remove ${game.title} from Library?`, body: "PlayBound stops tracking this game. The game's files stay where they are on this PC.", confirmLabel: "Remove from Library", icon: "disk" }))) return;
      await window.playbound.dismissPendingInstall?.(game.slug);
      api.renderLibraryView();
    });
    head.appendChild(actions);
  } else if (!opts.orphan) {
    const catalogEntry = opts.catalogEntry;
    const catalogEditions = Array.isArray(catalogEntry?.editions) ? catalogEntry.editions : [];

    const editions = Array.isArray(game.installedEditions)
      ? game.installedEditions.filter((e) => e.exe || e.dir)
      : [];

    const installedMap = new Map();
    for (const ed of editions) {
      if (ed.editionSlug && (ed.exe || ed.dir)) {
        installedMap.set(ed.editionSlug, ed);
      }
    }
    if (installedMap.size === 0 && (game.exe || game.dir)) {
      const s = game.editionSlug || "official";
      installedMap.set(s, {
        editionSlug: s,
        editionName: game.editionName || "Official",
        exe: game.exe,
        dir: game.dir,
      });
    }

    const allEditions = [];
    const seenSlugs = new Set();

    if (catalogEditions.length > 0) {
      for (const catEd of catalogEditions) {
        const inst = installedMap.get(catEd.slug);
        const isRetired =
          (game.slug === "privateer-gemini-gold" && catEd.slug === "gemini-gold-unix") ||
          (game.slug === "wolfenstein-enemy-territory" && catEd.slug === "steam") ||
          (game.slug === "wipeout-rewrite" && catEd.slug === "phantom-edition") ||
          catEd.status === "archived" ||
          catEd.visibility === "unlisted" ||
          catEd.visibility === "hidden";

        if (!inst && (isRetired || !isEditionDesktopCompatible(catEd, catalogEntry))) {
          continue;
        }

        allEditions.push({
          slug: catEd.slug,
          name: catEd.name || catEd.slug,
          type: catEd.type || "official",
          isDefault: Boolean(catEd.isDefault),
          isInstalled: Boolean(inst),
          installedRecord: inst || null,
          catalogRecord: catEd,
        });
        seenSlugs.add(catEd.slug);
      }
    }

    /*
     * An install whose slug does not match the catalog is still that edition.
     *
     * Matching on slug alone produced two rows with the same label whenever the
     * two sides disagreed on the slug — which is exactly what the synthesised
     * fallback above does when a game has no per-edition install records: it
     * invents "official" and names it after `game.editionName`. YSoccer showed
     * as two editions both called "Ysoccer" that way, one from the catalog and
     * one invented, with no way for a player to tell them apart.
     *
     * So fall back to the display name before deciding an install is a
     * separate edition, and when it matches, mark the catalog row installed
     * rather than adding a second one.
     */
    const canonicalName = (value) => String(value || "").trim().toLowerCase();
    /*
     * The name without its parenthetical, which is what an older install
     * record holds.
     *
     * Edition names used to be shortened one at a time, so an install of
     * "YSoccer (Portable)" was recorded as plain "YSoccer". Now that the
     * catalog keeps the longer name where it is the only thing telling two
     * editions apart, an exact-name match would miss and the install would be
     * listed a second time under the game's own name.
     */
    const shortName = (value) => canonicalName(String(value || "").replace(/\s*\([^)]*\)/g, ""));
    const catalogByName = new Map();
    const catalogByShortName = new Map();
    for (const row of allEditions) {
      const key = canonicalName(row.name);
      if (key && !catalogByName.has(key)) catalogByName.set(key, row);
      const short = shortName(row.name);
      // Several editions can share a short name; the default is the one an
      // install that never recorded a slug most likely is.
      if (short && (!catalogByShortName.has(short) || row.isDefault)) {
        catalogByShortName.set(short, row);
      }
    }

    for (const [s, inst] of installedMap.entries()) {
      if (seenSlugs.has(s)) continue;

      const sameName =
        catalogByName.get(canonicalName(inst.editionName)) ||
        catalogByShortName.get(shortName(inst.editionName));
      if (sameName) {
        // Same edition, recorded under a different slug. Adopt the install so
        // Play and the folder actions work, and do not add a duplicate row.
        if (!sameName.isInstalled) {
          sameName.isInstalled = true;
          sameName.installedRecord = inst;
        }
        seenSlugs.add(s);
        continue;
      }

      allEditions.push({
        slug: s,
        name: inst.editionName || s,
        type: inst.editionType || "custom",
        isDefault: false,
        isInstalled: true,
        installedRecord: inst,
        catalogRecord: null,
      });
      seenSlugs.add(s);
    }

    if (allEditions.length === 0) {
      const isInstalled = Boolean(game.exe || game.dir);
      allEditions.push({
        slug: game.editionSlug || "official",
        name: game.editionName || "Official",
        type: "official",
        isDefault: true,
        isInstalled,
        installedRecord: isInstalled ? game : null,
        catalogRecord: null,
      });
    }

    const upgrade=allEditions.find(ed=>!ed.isInstalled && /openmw|openrct2|openjk|devilutionx|gzdoom|scummvm|openloco|dxx.rebirth|dhewm3|yamagi/i.test(ed.name));
    if(upgrade && !opts.ownedElsewhere && allEditions.some(ed=>ed.isInstalled)){
      const hint=document.createElement("button");
      hint.className="library-edition-label linkish";
      hint.type="button";hint.textContent="Explore "+upgrade.name;
      hint.title="See compatibility features and installation requirements for this edition.";
      hint.onclick=()=>api.openEditionDetail(game.slug,upgrade.slug);
      copy.appendChild(hint);
    }
    const outcastBase = ed => game.slug === "star-wars-jedi-knight-ii" &&
      window.playbound.platform.getOS() === "windows" && ["base", "official"].includes(ed.slug);
    const launchEdition = async (ed, multiplayer = false) => {
      const curEd = ed.installedRecord;
      const catEd = ed.catalogRecord;
      const pickList = (...cands) => {
        for (const c of cands) {
          if (Array.isArray(c) && c.length > 0) return c;
        }
        return [];
      };
      const detail = {
        title: game.title,
        slug: game.slug,
        gameSlug: game.slug,
        editionSlug: ed.slug,
        // Live catalog before the install-day snapshot (see main.js library list).
        editionHasControllerSupport: catEd?.hasControllerSupport ?? curEd?.hasControllerSupport,
        editionName: curEd?.editionName || catEd?.name || game.editionName || null,
        features: pickList(curEd?.features, catEd?.features, catalogEntry?.features, game.features),
        tags: pickList(curEd?.tags, catEd?.tags, catalogEntry?.tags, game.tags),
        gameFeatures: pickList(catalogEntry?.features, game.features),
        gameTags: pickList(catalogEntry?.tags, game.tags),
        controllerSupport: curEd?.controllerSupport || catEd?.controllerSupport || catalogEntry?.controllerSupport || game.controllerSupport,
        hasControllerSupport: catEd?.hasControllerSupport ?? curEd?.hasControllerSupport ?? catalogEntry?.hasControllerSupport ?? game.hasControllerSupport,
      };
      try {
        const launched = await maybeOfferPhoneControllerThenPlay(
          detail,
          async (launchOpts) => {
            setStatus(`Checking Java / launching ${game.title} (${ed.name})…`);
            const res = await window.playbound.play(game.slug, null, ed.slug, multiplayer ? { ...launchOpts, jk2Multiplayer: true } : launchOpts);
            startGameSession(game.slug, game.title, res?.editionSlug || ed.slug);
            maybeShowLaunchGuidance(res, {
              title: game.title,
              slug: game.slug,
            });
            setStatus(`Launched ${game.title} (${ed.name})`);
          },
          game.slug
        );
        if (!launched) return;
      } catch (err) {
        setStatus(err.message || String(err), true);
      }
    };

    const editionCount = allEditions.filter(ed => namedEdition(ed.slug) && !ed.catalogRecord?.virtual).length;
    block.dataset.editionCount = String(editionCount);
    if (allEditions.length > 1 || editionCount) {
      const playable = allEditions.filter(ed => ed.installedRecord?.exe);
      const preferred = playable.find(ed => !namedEdition(ed.slug))
        || playable.find(ed => ed.slug === game.editionSlug)
        || playable.find(ed => ed.isDefault) || playable[0];
      const partyBtn = buildStartPartyButton(game, { ...opts, editions: allEditions });
      if (partyBtn) {
        const group = document.createElement("div");
        group.className = "library-action-group";
        group.appendChild(partyBtn);
        actions.appendChild(group);
        head.appendChild(actions);
      }

      const editionsPanel = document.createElement("div");
      editionsPanel.className = "library-card-extra library-card-editions";

      /*
       * Collapsed by default, and independently per game.
       *
       * A library of games each listing every edition is mostly rows nobody
       * asked for, and in the two-column layout a long list used to decide how
       * tall the whole row was. The count stays visible while collapsed so the
       * panel is still worth opening.
       */
      const installedCount = allEditions.filter((e) => e.isInstalled).length;
      const open = expandedEditions.has(game.slug) || allEditions.length === 1;

      const editionsToggle = document.createElement("button");
      editionsToggle.type = "button";
      editionsToggle.className = "library-editions-toggle";
      editionsToggle.setAttribute("aria-expanded", String(open));
      editionsToggle.innerHTML = `
        <span class="library-editions-title">Editions (${allEditions.length})</span>
        <span class="library-editions-toggle-right">
          <span class="library-editions-summary">${installedCount} installed</span>
          <span class="chevron${open ? " open" : ""}">${uiIcon("chevronDown")}</span>
        </span>
      `;
      editionsPanel.appendChild(editionsToggle);

      const editionsList = document.createElement("div");
      editionsList.className = `library-editions-list${open ? "" : " hidden"}`;

      editionsToggle.addEventListener("click", (e) => {
        e.stopPropagation();
        const nowHidden = editionsList.classList.toggle("hidden");
        const isOpen = !nowHidden;
        editionsToggle.setAttribute("aria-expanded", String(isOpen));
        editionsToggle.querySelector(".chevron")?.classList.toggle("open", isOpen);
        setEditionsExpanded(game.slug, isOpen);
      });

      for (const ed of allEditions) {
        const row = document.createElement("div");
        row.className = "library-edition-row";

        const infoDiv = document.createElement("div");
        infoDiv.className = "library-edition-row-info";
        infoDiv.innerHTML = `
          <span class="library-edition-row-name linkish" role="link" tabindex="0" title="View ${escapeHtml(ed.name)}">${escapeHtml(ed.name)}</span>
          ${ed.isDefault ? `<span class="library-edition-status-badge official">Default</span>` : ""}
          ${
            ed.isInstalled
              ? `<span class="library-edition-status-badge installed">Installed</span>`
              : `<span class="library-edition-status-badge not-installed">Not Installed</span>`
          }
        `;
        bindEditionLink(infoDiv.querySelector(".library-edition-row-name"), game, ed);
        row.appendChild(infoDiv);

        const rowActions = document.createElement("div");
        rowActions.className = "library-edition-row-actions";

        if (ed.isInstalled) {
          const playBtn = document.createElement("button");
          playBtn.type = "button";
          playBtn.className = "btn-success btn-xs btn-lib-play";
          if (ed === preferred) playBtn.dataset.preferred = "true";
          if (!ed.installedRecord?.exe) playBtn.disabled = true;
          playBtn.textContent = "Play";
          playBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            launchEdition(ed);
          });
          rowActions.appendChild(playBtn);
          const cloudButton = buildCloudSavesButton(block, game, ed, true);
          if (cloudButton) rowActions.appendChild(cloudButton);

          const edPartyBtn = buildStartPartyButton(game, { ...opts, editions: allEditions }, ed);
          if (edPartyBtn) rowActions.appendChild(edPartyBtn);

          const edOnlineBtn = buildPlayOnlineButton(game, ed, { ...opts, compact: true });
          if (edOnlineBtn) rowActions.appendChild(edOnlineBtn);

          const rowMenuItems = [profileItem(ed)];
          if (outcastBase(ed)) rowMenuItems.push({ label: "Multiplayer", onClick: () => launchEdition(ed, true) });
          rowMenuItems.push({
            label: "Open folder",
            onClick: () => {
              const dir = ed.installedRecord?.dir || game.dir;
              if (dir) window.playbound.openFolder(dir);
              else setStatus("No folder recorded for this install.", true);
            },
          });
          if (!cloudButton) rowMenuItems.push(localBackupAction(block, game, ed));
          if (game.slug === "openciv3") {
            rowMenuItems.push({
              label: "Display settings",
              onClick: () => toggleOpenCiv3DisplayPanel(block, game),
            });
          }
          rowMenuItems.push(uninstallAction(game,ed));
          rowActions.appendChild(buildOverflowMenu(rowMenuItems));
        } else if (instant && ed.slug === "official") {
          addBrowserPlay(rowActions, ed);
        } else {
          const installBtn = document.createElement("button");
          installBtn.type = "button";
          installBtn.className = "btn-primary btn-xs btn-lib-install";
          installBtn.textContent = "Install";
          installBtn.addEventListener("click", async (e) => {
            e.stopPropagation();
            installBtn.disabled = true;
            installBtn.textContent = "Installing…";
            setStatus(`Installing ${game.title} — ${ed.name}…`);
            try {
              const res = await window.playbound.install(game.slug, null, ed.slug);
              if (res?.status === "cancelled") {
                setStatus(res.note || "Install cancelled.");
              } else if (res?.status === "external" || res?.status === "installer-opened") {
                setStatus(res.status === "external" ? "Opened download page." : "Installer opened.");
              } else {
                setStatus(`Installed ${game.title} — ${ed.name}.`);
              }
              await api.renderLibraryView();
            } catch (err) {
              setStatus(err?.message || String(err), true);
              installBtn.disabled = false;
              installBtn.textContent = "Install";
            }
          });
          rowActions.appendChild(installBtn);

          const edPartyBtn = buildStartPartyButton(game, { ...opts, editions: allEditions }, ed);
          if (edPartyBtn) rowActions.appendChild(edPartyBtn);
        }

        row.appendChild(rowActions);
        editionsList.appendChild(row);
      }

      editionsPanel.appendChild(editionsList);
      block.appendChild(editionsPanel);
    } else {
      const ed = allEditions[0];
      if (isMeaningfulEditionName(ed.name)) {
        const label = document.createElement("span");
        label.className = "library-edition-label";
        label.title = `View ${ed.name}`;
        label.textContent = ed.name;
        label.setAttribute("role", "link");
        label.tabIndex = 0;
        label.classList.add("linkish");
        bindEditionLink(label, game, ed);
        copy.appendChild(label);
      }

      const group = document.createElement("div");
      group.className = "library-action-group";

      if (ed.isInstalled) {
        const play = document.createElement("button");
        play.type = "button";
        play.className = "btn-success btn-sm btn-lib-play";
        play.textContent = "Play";
        play.addEventListener("click", (e) => {
          e.stopPropagation();
          launchEdition(ed);
        });
        group.appendChild(play);
        const cloudButton = buildCloudSavesButton(block, game, ed);
        if (cloudButton) group.appendChild(cloudButton);

        const partyBtn = buildStartPartyButton(game, { ...opts, editions: allEditions }, ed);
        if (partyBtn) group.appendChild(partyBtn);

        const joinBtn = buildPlayOnlineButton(game, ed, opts);
        if (joinBtn) group.appendChild(joinBtn);

        const menuItems = [
          profileItem(ed),
          {
            label: "Open folder",
            onClick: () => {
              const dir = ed.installedRecord?.dir || game.dir;
              if (dir) window.playbound.openFolder(dir);
              else setStatus("No folder recorded for this install.", true);
            },
          },
        ];
        if (outcastBase(ed)) menuItems.unshift({ label: "Multiplayer", onClick: () => launchEdition(ed, true) });
        if (!cloudButton) menuItems.push(localBackupAction(block, game, ed));
        if (game.slug === "openciv3") {
          menuItems.push({
            label: "Display settings",
            onClick: () => toggleOpenCiv3DisplayPanel(block, game),
          });
        }
        const adminItem = buildRunAsAdminMenuItem(game);
        if (adminItem) menuItems.push(adminItem);
        menuItems.push(uninstallAction(game,ed));
        group.appendChild(buildOverflowMenu(menuItems));
      } else if (instant && ed.slug === "official") {
        addBrowserPlay(group, ed);
      } else {
        const install = document.createElement("button");
        install.type = "button";
        install.className = "btn-primary btn-sm btn-lib-install";
        install.textContent = "Install";
        install.addEventListener("click", async (e) => {
          e.stopPropagation();
          if (ed.catalogRecord) {
            install.disabled = true;
            install.textContent = "Installing…";
            setStatus(`Installing ${game.title} — ${ed.name}…`);
            try {
              const res = await window.playbound.install(game.slug, null, ed.slug);
              if (res?.status === "cancelled") setStatus(res.note || "Install cancelled.");
              else if (res?.status === "external" || res?.status === "installer-opened") {
                setStatus(res.status === "external" ? "Opened download page." : "Installer opened.");
              } else setStatus(`Installed ${game.title} — ${ed.name}.`);
              await api.renderLibraryView();
            } catch (err) {
              setStatus(err?.message || String(err), true);
              install.disabled = false;
              install.textContent = "Install";
            }
          } else {
            api.openGameDetail(game.slug, "library");
          }
        });
        group.appendChild(install);

        const partyBtn = buildStartPartyButton(game, { ...opts, editions: allEditions });
        if (partyBtn) group.appendChild(partyBtn);
      }
      actions.appendChild(group);
      head.appendChild(actions);
    }
  }

  if (gameMods.length || game.dir) {
    // Nested inside the card, under a divider, so mods read as belonging to
    // the game above them rather than as a separate floating panel.
    const extra = document.createElement("div");
    extra.className = "library-card-extra";
    if (gameMods.length) extra.appendChild(buildModsDisclosure(gameMods, modTitles));
    if (game.dir) {
      const link = document.createElement("button");
      link.className = "btn-secondary btn-sm";
      link.type = "button";
      link.textContent = "Link installed mod folder";
      link.onclick = async () => {
        try {
          if (await window.playbound.linkInstalledMod(game.slug)) {
            cacheInvalidate("installedMods");
            await api.renderLibraryView();
          }
        } catch (err) { setStatus(err.message, true); }
      };
      extra.appendChild(link);
    }
    block.appendChild(extra);
  }
  if(game.multiPassExclusive||opts.catalogEntry?.multiPassExclusive){
    if(!actions.parentElement)head.appendChild(actions);
    bindExclusiveAccess(block,actions,game.slug,()=>state.accountState,refreshMultiPass);
  }
  return block;
}

/* ── save backups ──────────────────────────────────────────── */

function formatSaveBytes(bytes) {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

function formatSaveWhen(iso) {
  if (!iso) return "unknown time";
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return "unknown time";
  const mins = Math.floor((Date.now() - then.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? "" : "s"} ago`;
  return then.toLocaleDateString();
}

/**
 * Why a snapshot was taken, in words a player recognises.
 *
 * "pre-restore" matters most: it is the copy taken automatically before a
 * restore replaced things, and it is what makes a wrong restore undoable — so
 * it should read as a safety net rather than as noise in the list.
 */
function describeSaveReason(reason) {
  if (!reason) return "";
  if (reason === "after-play") return "after playing";
  if (reason === "manual") return "backed up manually";
  if (reason === "cloud-upload") return "before syncing";
  if (String(reason).startsWith("pre-restore")) return "before a restore";
  return String(reason);
}

/**
 * The cloud row inside the saves panel.
 *
 * Sync is presented as a decision the player makes, never one taken for them.
 * When both this machine and another have moved on since the last sync there is
 * no correct automatic answer — picking the newer one would throw away someone's
 * session on the other device — so that case offers both directions and says
 * what each will do.
 */
async function renderCloudRow(panel, game, editionSlug, refresh, world, requestedSnapshot) {
  const row = panel.querySelector(".saves-cloud");
  if (!row) return;

  let status;
  try {
    status = await window.playbound.savesSyncStatus(game.slug, editionSlug);
  } catch (err) {
    row.dataset.state = "error";
    row.textContent = `Cloud saves unavailable: ${err.message || err}`;
    return;
  }

  if (!status?.supported) {
    row.remove();
    return;
  }
  if (!status.signedIn) {
    row.dataset.state = "signed-out";
    row.textContent = "Sign in to sync your saves across devices. Free accounts include 100 MB.";
    return;
  }
  if (status.error) {
    row.dataset.state = "error";
    row.textContent = `Cloud saves unavailable: ${status.error}`;
    return;
  }

  const title = document.createElement("div");
  title.className = "pb-sync";
  panel.querySelector(".pb-sync")?.remove();
  row.before(title);
  const max = Number(status.maxBytes), used = Number(status.usedBytes);
  title.innerHTML = '<label><input type="checkbox" role="switch" '+(status.enabled !== false ? 'checked' : '')+'> Cloud saves</label>'+
    (max>0 && Number.isFinite(used) ? '<span>'+formatSaveBytes(used)+' of '+formatSaveBytes(max)+' used across your account</span><progress aria-label="Cloud storage" max="'+max+'" value="'+used+'"></progress>':'');
  const toggle=title.querySelector('input');
  toggle.onchange=async()=>{
    toggle.disabled=true;
    try {
      await window.playbound.savesSetEnabled(game.slug,editionSlug,toggle.checked);
      await refresh();
    }catch(err){toggle.checked=!toggle.checked;setStatus(err.message,true)}
    finally{toggle.disabled=false}
  };
  if (status.enabled===false) {
    row.textContent="Automatic uploads are off. Existing cloud saves and local backups are kept.";
    return;
  }
  if(max>0 && used>=max){
    const warning=document.createElement("span");
    warning.textContent="Storage full. Larger backups stay on this PC.";
    title.append(warning);
  }
  const action = status.decision?.action || "noop";
  const reason = status.remote
    ? "Latest cloud backup · "+formatSaveWhen(status.remote.uploadedAt)+" · "+formatSaveBytes(status.remote.bytes)
    : "No cloud backup yet. Save in the game and exit to sync supported files.";

  const buttons =
    action === "conflict"
      ? `<button class="btn-secondary btn-sm btn-cloud-up" type="button">Upload this PC's</button>
         <button class="btn-secondary btn-sm btn-cloud-down" type="button">Use the cloud copy</button>`
      : action === "upload"
        ? `<button class="btn-secondary btn-sm btn-cloud-up" type="button">Upload</button>`
        : action === "download"
          ? `<button class="btn-secondary btn-sm btn-cloud-down" type="button">Download</button>`
          : world?.manual ? '<button class="btn-secondary btn-sm btn-cloud-up" type="button">Upload</button>' : "";

  const extraDownload = world && status.remote && !["download","conflict"].includes(action)
    ? '<button class="btn-secondary btn-sm btn-cloud-down" type="button">Save cloud copy</button>' : "";
  row.dataset.state = action;
  row.innerHTML = `
    <div class="saves-cloud-main">
      <span class="saves-cloud-title">${
        action === "conflict" ? "Saves differ between devices" :
          action === "upload" ? "This PC has new saves" :
          action === "download" ? "Cloud backup available" : status.remote ? "Up to date" : "Ready to sync"
      }</span>
      <span class="saves-cloud-sub">${escapeHtml(reason)}</span>
    </div>
    <div class="library-action-group">${world && !world.name && action === "noop" ? "" : buttons}${extraDownload}</div>`;
  if (world) {
    const down = row.querySelector(".btn-cloud-down");
    if (down) down.textContent = "Save cloud copy";
    if (!world.name) row.querySelector(".btn-cloud-up")?.remove();
  }

  row.querySelector(".btn-cloud-up")?.addEventListener("click", async (e) => {
    e.stopPropagation();
    try {
      setStatus(`Uploading ${game.title} saves…`);
      const res = await window.playbound.savesUpload(game.slug, editionSlug);
      if (res?.status === "too-large") {
        setStatus(res.message || "Saves are too large to sync.", true);
      } else if (res?.status === "no-saves") {
        setStatus("No save files found to upload yet.", true);
      } else if(res?.status==="conflict"){
        setStatus("The cloud copy changed. Review your saves before uploading.",true);
      } else {
        setStatus("Saves uploaded.");
      }
      refresh();
    } catch (err) {
      setStatus(err.message || String(err), true);
    }
  });

  if(!world && status.remote)row.querySelector(".library-action-group")?.insertAdjacentHTML("beforeend",'<button class="btn-primary btn-sm btn-cloud-down" data-play>Restore &amp; play</button>');
  async function requestRestore(button) {
    if (!panel.isConnected || !row.isConnected || !status.remote) return;
    if (
      !(await brandedConfirm({
        title: world ? "Save a separate copy of slot " + world.slot + "?" : `Replace this PC's ${game.title} saves with the cloud copy?`,
        body: world && ["resident-evil-containment","marble-blast","wings-of-dawn","norco-act-one"].includes(game.slug) ? world.notice : world?.folder ? "Choose a location for the recovered folder. Keep your original and use the same game version and mods." : world && ["castlevania-revamped", "unfortunate-spacemen"].includes(game.slug) ? (game.slug === "castlevania-revamped" ? "Export a copy for the original PC only. Your current save stays in place." : "Export a separate copy for the current Steam account. Close the game and keep your original before replacing it.") : world && game.slug === "shock-troopers" ? "Export UserDefault.xml into a new folder. It includes preferences. Keep your original file before restoring it with the game and Galaxy closed." : world && game.slug === "grand-theft-auto-v-legacy" ? "Export SGTA50000 in a new folder. Copy it to an unused manual slot in the original profile with GTA and Rockstar closed." : world ? "Choose a folder for a new file. Open it in the game and link it if you want to continue from this copy." : "Your current saves will be backed up first, so you can undo this.",
        confirmLabel: world ? "Choose folder" : button.hasAttribute("data-play") ? "Restore & play" : "Use cloud saves", eyebrow: "Cloud saves", icon: "download",
      }))
    ) {
      return;
    }
    try {
      setStatus(`Downloading ${game.title} saves…`);
      const res = await window.playbound.savesDownload(game.slug, editionSlug, status.remote?.snapshotId || null);
      setStatus(
        res?.copyName ? "Saved " + res.copyName + ". Your linked file is unchanged."
          : res?.status === "cancelled" ? "No copy saved."
          : res?.status === "none"
          ? "No cloud saves stored for this game yet."
          : "Cloud saves restored. Your previous saves are still in the list."
      );
      const current = await refresh();
      if (!world && res?.status==="restored" && button.hasAttribute("data-play")) await playRestored(game,editionSlug,current);
    } catch (err) {
      setStatus(err.message || String(err), true);
    }
  }
  row.querySelectorAll(".btn-cloud-down").forEach(button=>button.addEventListener("click", e=>{
    e.stopPropagation();
    void requestRestore(button);
  }));
  if(requestedSnapshot && !world) {
    const play = row.querySelector(".btn-cloud-down[data-play]");
    if (play && status.remote?.snapshotId===requestedSnapshot) await requestRestore(play);
    else setStatus("The requested save is no longer current. Choose a backup in PlayBound.",true);
  }
}

/**
 * Show a game's save history, and let the player put one back.
 *
 * Saves are the one thing PlayBound touches that a player cannot replace, so
 * this deliberately explains what will happen before it happens, and says
 * plainly that the current saves are kept.
 */
async function playRestored(game,editionSlug,data) {
  const choices=data?.playable||[];
  if(choices.length>1) {
    setStatus("Backup restored. Pick a save to play.");
    return;
  }
  return playFromSaves(game,editionSlug,choices[0]?.id);
}

async function playFromSaves(game,editionSlug,resumeFile) {
  return maybeOfferPhoneControllerThenPlay(game,async opts=>{
    const result=await window.playbound.play(game.slug,null,editionSlug,resumeFile?{...opts,resumeFile}:opts);
    startGameSession(game.slug,game.title,result?.editionSlug||editionSlug);
    maybeShowLaunchGuidance(result,{title:game.title,slug:game.slug});
    setStatus(resumeFile?"Opening your save…":"Backup restored. Choose your save in the game.");
    return result;
  },game.slug);
}

export async function toggleSavesPanel(block, game, editionSlug, requestedSnapshot = null) {
  const existing = block.querySelector(".library-saves-panel");
  if (existing) {
    existing.remove();
    return;
  }

  const panel = document.createElement("div");
  panel.className = "library-saves-panel";
  panel.innerHTML = `<div class="saves-empty">Loading save history…</div>`;
  block.appendChild(panel);

  let data;
  try {
    data = await window.playbound.savesList(game.slug, editionSlug);
  } catch (err) {
    panel.innerHTML = `<div class="saves-empty">Couldn't read save history: ${escapeHtml(
      err.message || String(err)
    )}</div>`;
    return;
  }

  if (!data?.supported) {
    panel.innerHTML = data?.noLocalSaves
      ? `<div class="saves-empty">
           ${escapeHtml(game.title)} has nothing to back up on this PC. ${escapeHtml(
             data.noLocalSaves
           )}
         </div>`
      : `<div class="saves-empty">
           PlayBound doesn't back up saves for ${escapeHtml(game.title)} yet — we only do it for
           games whose save location we've confirmed, so we never copy or overwrite the wrong folder.
         </div>`;
    return;
  }

  const render = (snapshots) => {
    const world = data.world;
    const rows = snapshots.length
      ? snapshots
          .map(
            (s) => `
        <div class="saves-row">
          <div class="saves-row-main">
            <span class="saves-when">${escapeHtml(formatSaveWhen(s.createdAt))}</span>
            <span class="saves-meta">${escapeHtml(
              [
                s.files ? `${s.files} file${s.files === 1 ? "" : "s"}` : "",
                formatSaveBytes(s.bytes),
                describeSaveReason(s.reason),
              ]
                .filter(Boolean)
                .join(" · ")
            )}</span>
          </div>
          <div class="library-action-group"><button class="btn-secondary btn-sm btn-saves-restore" type="button" data-id="${escapeHtml(
            s.id
          )}">Restore</button>
          ${world?"":'<button class="btn-primary btn-sm btn-saves-restore" data-play data-id="'+escapeHtml(s.id)+'">Restore &amp; play</button>'}</div>
        </div>`
          )
          .join("")
      : `<div class="saves-empty">No backups yet. PlayBound takes one automatically each time you finish playing.</div>`;

    panel.innerHTML = `
      <div class="saves-header">
        <div>
          <div class="saves-title">Save backups</div>
          <div class="saves-sub">${world?.manual ? "Manual backups only. Check that the slot still belongs to Act One." : world ? "Use the same slot on each device. Only the active slot backs up after play." : "Kept on this PC. Restoring always keeps a copy of your current saves first."}</div>
        </div>
        <div class="library-action-group">
          <button class="btn-secondary btn-sm btn-saves-now" type="button" ${world && !world.name ? "disabled" : ""}>Back up now</button>
          <button class="btn-secondary btn-sm btn-saves-folder" type="button">Folder</button>
        </div>
      </div>
      ${world ? `<section class="picked-world">
        <div class="library-action-group" role="group" aria-label="Backup slot">
          ${[1,2,3,4,5].map(slot => `<button type="button" class="${slot === world.slot ? "btn-primary" : "btn-secondary"} btn-sm" aria-pressed="${slot === world.slot}" data-world="${slot}">Slot ${slot}</button>`).join("")}
        </div>
        <div class="saves-row">
          <div class="saves-row-main" style="overflow-wrap:anywhere">
            <strong>${world.name ? escapeHtml(world.name) : world.folder ? "No folder linked on this device" : "No file linked on this device"}</strong>
            <div class="saves-sub">${world.manual ? "Select your demo slot. Back up now keeps a local copy. Upload separately to save it online." : world.name ? "Unlink to stop automatic backups. Your files stay where they are." : world.folder ? "Close the game and choose one save folder. Recovery creates a new folder and leaves the original alone." : "Save in the game first, then choose that file here. You can also recover a backup below."}</div>
          </div>
          <button type="button" class="btn-secondary btn-sm" data-world="${world.name ? "unlink" : "pick"}">${world.name ? "Unlink" : world.manual ? "Choose slot" : world.folder ? "Choose folder" : "Choose file"}</button>
        </div>
      </section>` : ""}
      <div class="saves-cloud" data-state="loading">Checking cloud saves…</div>
      ${data.restoreNotice ? `<div class="saves-sub">${escapeHtml(data.restoreNotice)}</div>` : ""}
      ${data.saveDirUnknown ? `<div class="saves-sub">Windows didn't report where your Saved Games folder is, so backups and restores are paused. Restart PlayBound and try again.</div>` : ""}
      <div class="pb-resume"></div>
      <details class="pb-history"><summary>Local backups (${snapshots.length})</summary><div class="saves-list">${rows}</div></details>`;
    const resume = panel.querySelector(".pb-resume");
    if(data.playable?.length) {
      const header=document.createElement("strong");
      header.textContent="Continue from a save";
      resume.appendChild(header);
    }
    const more=document.createElement("details");
    more.className="pb-history";
    if(data.playable?.length>3) {
      const summary=document.createElement("summary");
      summary.textContent="More saves ("+(data.playable.length-3)+")";
      more.append(summary);
    }
    for (const [i,file] of (data.playable || []).entries()) {
      const button=document.createElement("button");
      button.className="btn-secondary";
      button.type="button";
      button.innerHTML='<span><strong>'+escapeHtml(file.name)+'</strong><small>'+escapeHtml(formatSaveWhen(file.updated))+'</small></span><b>Play</b>';
      button.onclick=async e=>{
        e.stopPropagation(); button.disabled=true;
        try{await playFromSaves(game,editionSlug,file.id)}catch(err){setStatus(err.message,true)}
        finally{button.disabled=false}
      };
      (i<3?resume:more).appendChild(button);
    }
    if(data.playable?.length>3)resume.append(more);

    if (world) {
      if (!snapshots.length) panel.querySelector(".saves-list").textContent = "No local backups for this slot yet.";
      panel.querySelectorAll("[data-world]").forEach(button => button.addEventListener("click", async e => {
        e.stopPropagation();
        const action = button.dataset.world;
        panel.inert = true;
        try {
          const result = await window.playbound.savesChooseWorld(game.slug, editionSlug, Number(action) || action);
          if (result?.status === "cancelled") return;
          data = await window.playbound.savesList(game.slug, editionSlug);
          render(data.snapshots || []);
        } catch (err) { setStatus(err.message || String(err), true); }
        finally { panel.inert = false; }
      }));
    }
    const hint = requestedSnapshot;
    requestedSnapshot = null;
    void renderCloudRow(panel, game, editionSlug, async () => {
      data=await window.playbound.savesList(game.slug,editionSlug);
      render(data.snapshots||[]);
      return data;
    }, world, hint);

    panel.querySelector(".btn-saves-now")?.addEventListener("click", async (e) => {
      e.stopPropagation();
      try {
        setStatus(`Backing up ${game.title} saves…`);
        const res = await window.playbound.savesSnapshot(game.slug, editionSlug);
        if (res?.status === "no-saves") {
          setStatus("No save files found to back up yet.", true);
        } else if (res?.status === "too-large") {
          setStatus(
            `Saves are ${formatSaveBytes(res.bytes)} — too large to back up automatically.`,
            true
          );
        } else {
          setStatus(`Backed up ${res.files} save file${res.files === 1 ? "" : "s"}.`);
        }
        const fresh = await window.playbound.savesList(game.slug, editionSlug);
        render(fresh.snapshots || []);
      } catch (err) {
        setStatus(err.message || String(err), true);
      }
    });

    panel.querySelector(".btn-saves-folder")?.addEventListener("click", async (e) => {
      e.stopPropagation();
      // Backups are plain copied files, so a player can always recover by hand.
      await window.playbound.savesOpenFolder(game.slug, editionSlug);
    });

    panel.querySelectorAll(".btn-saves-restore").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const id = btn.dataset.id;
        const when = snapshots.find((s) => s.id === id)?.createdAt;
        if (
          !(await brandedConfirm({
            title: `Restore ${game.title} saves from ${formatSaveWhen(when)}?`,
            body: world && ["resident-evil-containment","marble-blast","wings-of-dawn","norco-act-one"].includes(game.slug) ? world.notice : world?.folder ? "Export a new folder. Your current world stays in place." : world ? "Choose a folder for a new copy. Your original file and link will stay unchanged." : "Your current saves will be backed up first, so you can undo this.",
            confirmLabel: "Restore saves", eyebrow: "Cloud saves", icon: "download",
          }))
        ) {
          return;
        }
        try {
          setStatus(`Restoring ${game.title} saves…`);
          const res = await window.playbound.savesRestore(game.slug, editionSlug, id);
          setStatus(
            res?.copyName ? "Saved " + res.copyName + ". Your linked file is unchanged."
              : res?.status === "cancelled" ? "No copy saved."
              : res?.safetySnapshot
              ? `Restored ${res.files} file${res.files === 1 ? "" : "s"}. Your previous saves are still in the list.`
              : `Restored ${res?.files ?? 0} file(s).`
          );
          data = await window.playbound.savesList(game.slug, editionSlug);
          render(data.snapshots || []);
          if(!world && btn.hasAttribute("data-play") && res?.status==="restored")await playRestored(game,editionSlug,data);
        } catch (err) {
          setStatus(err.message || String(err), true);
        }
      });
    });
  };

  render(data.snapshots || []);
}

async function toggleOpenCiv3DisplayPanel(block, game) {
  const existing = block.querySelector(".openciv3-display-panel");
  if (existing) {
    existing.remove();
    return;
  }

  const panel = document.createElement("div");
  panel.className = "openciv3-display-panel";
  panel.innerHTML = `<p class="view-sub" style="margin:0">Loading display settings…</p>`;
  block.appendChild(panel);

  let settings;
  try {
    settings = await window.playbound.getOpenCiv3Display();
  } catch (err) {
    panel.innerHTML = `<p class="view-sub" style="margin:0;color:var(--danger,#f87171)">${escapeHtml(err.message || String(err))}</p>`;
    return;
  }

  const presets = Array.isArray(settings?.presets) ? settings.presets : [];
  const width = Number(settings?.width) || 1920;
  const height = Number(settings?.height) || 1080;
  const presetMatch = presets.find((p) => p.width === width && p.height === height);
  const presetOptions = [
    ...presets.map(
      (p) =>
        `<option value="${p.width}x${p.height}" ${
          presetMatch && p.width === width && p.height === height ? "selected" : ""
        }>${escapeHtml(p.label)}</option>`
    ),
    `<option value="custom" ${presetMatch ? "" : "selected"}>Custom…</option>`,
  ].join("");

  panel.innerHTML = `
    <div class="openciv3-display-title">Window resolution</div>
    <p class="view-sub openciv3-display-hint">OpenCiv3 starts small by default. Pick a size — applied on next launch.</p>
    <div class="openciv3-display-label">Preset
      <select id="openciv3-preset" class="openciv3-display-select">${presetOptions}</select>
    </div>
    <div class="openciv3-display-custom">
      <label class="openciv3-display-label">Width
        <input type="number" id="openciv3-width" class="openciv3-display-input" min="640" max="7680" step="1" value="${width}" />
      </label>
      <label class="openciv3-display-label">Height
        <input type="number" id="openciv3-height" class="openciv3-display-input" min="640" max="7680" step="1" value="${height}" />
      </label>
    </div>
    <div class="openciv3-display-actions">
      <button type="button" class="btn-primary btn-sm" id="openciv3-apply">Apply</button>
      <button type="button" class="btn-secondary btn-sm" id="openciv3-close">Close</button>
    </div>
  `;

  const presetEl = panel.querySelector("#openciv3-preset");
  const widthEl = panel.querySelector("#openciv3-width");
  const heightEl = panel.querySelector("#openciv3-height");

  function syncCustomFromPreset() {
    const v = presetEl?.value || "";
    if (v === "custom") return;
    const [w, h] = v.split("x").map(Number);
    if (widthEl && Number.isFinite(w)) widthEl.value = String(w);
    if (heightEl && Number.isFinite(h)) heightEl.value = String(h);
  }

  presetEl?.addEventListener("change", () => {
    syncCustomFromPreset();
  });
  widthEl?.addEventListener("input", () => {
    if (presetEl) presetEl.value = "custom";
  });
  heightEl?.addEventListener("input", () => {
    if (presetEl) presetEl.value = "custom";
  });

  panel.querySelector("#openciv3-close")?.addEventListener("click", (e) => {
    e.stopPropagation();
    panel.remove();
  });

  panel.querySelector("#openciv3-apply")?.addEventListener("click", async (e) => {
    e.stopPropagation();
    const w = Number(widthEl?.value);
    const h = Number(heightEl?.value);
    try {
      await window.playbound.setOpenCiv3Display({ width: w, height: h });
      setStatus(`OpenCiv3 display set to ${w}×${h} — restart the game if it’s running.`);
      panel.remove();
    } catch (err) {
      setStatus(err.message || String(err), true);
    }
  });
}

/**
 * Elevation state, read once per render so the menu label is right.
 *
 * Populated by the same pass that builds the cards, because a menu item cannot
 * wait on IPC to decide its own label without the menu opening blank.
 */
const runAsAdminState = new Map();

async function loadRunAsAdminState(slugs, revision) {
  const {fixed, enabled} = await window.playbound.getLibraryElevation();
  if (revision !== libraryRevision) return;
  runAsAdminState.clear();
  const catalog = new Set(fixed);
  const player = new Set(enabled);
  for (const slug of slugs) runAsAdminState.set(slug, {enabled:catalog.has(slug) || player.has(slug),fromCatalog:catalog.has(slug)});
}

/**
 * "Always run as administrator", per game.
 *
 * Some games ship a loader that Windows will not start without elevation.
 * The launcher offers this after a launch fails, but that means failing once
 * to configure it — and a game added by hand has no catalog row to carry the
 * `needsAdmin` flag, so a failure was the *only* way to set it. This is the
 * way to say so up front.
 *
 * Windows-only: elevation is a Windows concept, and ShellExecute's runas verb
 * is what implements it.
 */
function buildRunAsAdminMenuItem(game) {
  if (!/win/i.test(navigator.platform || "") && navigator.userAgent.indexOf("Windows") === -1) {
    return null;
  }
  const state = runAsAdminState.get(game.slug);
  if (!state) return null;

  // Set by the catalog rather than by this player — showing a toggle that
  // cannot turn it off would just look broken.
  if (state.fromCatalog && state.enabled) {
    return {
      label: "Runs as administrator (required)",
      onClick: () =>
        setStatus(`${game.title} is set to run as administrator because it needs it.`),
    };
  }

  return {
    label: state.enabled ? "Don't run as administrator" : "Always run as administrator",
    onClick: async () => {
      const next = !state.enabled;
      try {
        await window.playbound.setRunAsAdmin(game.slug, next);
        setStatus(
          next
            ? `${game.title} will run as administrator. Windows will ask you to confirm each launch.`
            : `${game.title} will run normally.`
        );
        api.renderLibraryView();
      } catch (err) {
        setStatus(err?.message || String(err), true);
      }
    },
  };
}

const MULTIPLAYER_PATTERNS = [
  /multi[-\s]?player/i,
  /\bco[-\s]?op/i,
  /\bmmo/i,
  /\bpvp/i,
  /hot[-\s]?seat/i,
  /\blan\b/i,
  /split[-\s]?screen/i,
  /\bteam play/i,
  /cross[-\s]?play/i,
  /dedicated server/i,
  /deathmatch|battle royale/i,
  /\bnetcode\b/i,
  /\branked ladder\b/i,
  /\bmatchmaking\b/i,
];

function localBackupAction(block, game, edition) {
  return { label: "Local backups", onClick: () => toggleSavesPanel(block, game, edition.slug) };
}

function buildCloudSavesButton(block, game, edition, compact = false) {
  const supported = edition?.installedRecord?.cloudSavesSupported ?? game.cloudSavesSupported;
  if (!supported) return null;
  const button = document.createElement("button");
  button.type = "button";
  button.className = `btn-secondary ${compact ? "btn-xs" : "btn-sm"} btn-lib-cloud-saves`;
  button.textContent = "Cloud Saves";
  button.title = "Manage cloud sync and local save backups";
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    void toggleSavesPanel(block, game, edition?.slug || game.editionSlug);
  });
  return button;
}

function explicitPartySupport(...records) {
  // A canonical multiplayer answer takes precedence over legacy browser flags.
  for (const key of ["isMultiplayer", "multiplayer"]) {
    for (const record of records) {
      if (typeof record?.[key] === "boolean") return record[key];
    }
  }
  return null;
}

function editionSupportsParty(ed, game, opts = {}) {
  if (!ed || (opts.catalogEntry?.partyLaunchable ?? game?.partyLaunchable) === false) return false;
  const explicit = explicitPartySupport(ed.catalogRecord, ed.installedRecord, ed);
  if (explicit !== null) return explicit;
  const catEd = ed.catalogRecord || ed.installedRecord || ed;
  const feat = (catEd.partyFeatures || catEd.features || []).map((f) => String(f).toLowerCase());
  const tags = (catEd.tags || []).map((t) => String(t).toLowerCase());
  const haystack = [...feat, ...tags].join(" | ");
  if (MULTIPLAYER_PATTERNS.some((p) => p.test(haystack))) return true;
  if (catEd.type === "private" || ed.type === "private") return true;
  if (feat.length > 0 && feat.some((f) => f.includes("singleplayer"))) return false;
  const desc = `${catEd.name || ed.name || ""} ${catEd.shortDescription || ""} ${catEd.description || ""}`;
  if (MULTIPLAYER_PATTERNS.some((p) => p.test(desc))) return true;

  const cat = opts?.catalogEntry;
  const gameMp = explicitPartySupport(cat, game);
  if (gameMp !== null) return gameMp;
  const gameFeatures = [...(cat?.features || []), ...(game?.features || []), ...(cat?.tags || []), ...(game?.tags || [])].join(" | ");
  return Boolean(game?.hasServerBrowser || cat?.hasServerBrowser) || MULTIPLAYER_PATTERNS.some((p) => p.test(gameFeatures));
}

function gameSupportsParty(game, opts = {}) {
  const slug = game?.slug;
  if (!slug) return false;
  const cat = opts?.catalogEntry;
  const launchable = cat?.partyLaunchable ?? game?.partyLaunchable;
  if (typeof launchable === "boolean") return launchable;
  const allEds = opts?.editions || game?.editions || [];

  let isMp = false;
  const explicit = explicitPartySupport(cat, game);
  if (explicit !== null) isMp = explicit;
  else if (Boolean(game?.hasServerBrowser || cat?.hasServerBrowser)) isMp = true;
  else {
    const feat = [...(game?.features || []), ...(cat?.features || [])];
    const tags = [...(game?.tags || []), ...(cat?.tags || [])];
    const haystack = [...feat, ...tags].join(" | ");
    isMp = MULTIPLAYER_PATTERNS.some((p) => p.test(haystack));
  }

  if (!isMp && allEds.length > 0) {
    isMp = allEds.some((ed) => editionSupportsParty(ed, game, opts));
  }

  return isMp;
}

/**
 * Start or view a party for a multiplayer game or edition from the library card.
 */
function buildStartPartyButton(game, opts = {}, edition = null) {
  const imported = game.custom || game.slug?.startsWith("custom-");
  if (edition && imported) return null;
  const accessGame=game.multiPassExclusive?game:opts.catalogEntry||game;

  if (edition) {
    if (!editionSupportsParty(edition, game, opts)) return null;
  } else {
    if (!imported && !gameSupportsParty(game, opts)) return null;
  }

  const inParty = Boolean(state._activeParty && state._activeParty.status !== "ended");
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = edition
    ? "btn-secondary btn-xs btn-lib-party"
    : "btn-secondary btn-sm btn-lib-party";
  watchPartyAccess(btn,()=>partyAllowed(accessGame,state.accountState,opts.installedHere||!!opts.store,edition));
  btn.textContent = inParty ? "View Party" : "Start Party";
  const targetTitle = edition
    ? `${game?.title || game?.slug} (${edition.name})`
    : (game?.title || game?.slug);
  btn.title = inParty
    ? "You're already in a party — open the party screen"
    : `Start a party for ${targetTitle}`;

  btn.addEventListener("click", async (e) => {
    e.stopPropagation();
    if (Boolean(state._activeParty && state._activeParty.status !== "ended")) {
      api.openPartyHere(state._activeParty.id);
      return;
    }

    if (!state.accountState?.connected) {
      setStatus("Sign in to PlayBound to start a party with friends.");
      api.navigateTo("friends");
      return;
    }

    if (btn.disabled) return;
    btn.disabled = true;
    const original = btn.textContent;
    btn.textContent = "Starting…";
    const action = partyStore.beginAction();
    try {
      const payload = {
        ...(imported ? { name: targetTitle.slice(0,60), importedSlug: /^custom-(steam|epic|gog|flatpak|xbox)-/.test(game.slug) ? game.slug : undefined } : { gameSlug: game.slug }),
        visibility: "friends",
        maxSize: 8,
      };
      if (edition?.slug) {
        payload.editionSlug = edition.slug;
      }
      const res = await window.playbound.createParty?.(payload);
      if (res?.error || !res?.party?.id) throw new Error(res?.error || "Couldn't create party.");
      if (!partyStore.finishAction(action, { party: res.party })) return;
      void api.openPartyHere(res.party.id);
      setStatus(`Party created for ${targetTitle}`);
      if (res.needsDiscordLink) {
        window.playbound.linkDiscord?.();
      } else if (res.inPartyVoice || res.moved) {
        // Already placed in voice channel
      } else if (res.inviteUrl || res.party?.discord?.inviteUrl) {
        window.playbound.openDiscordInvite(res.inviteUrl || res.party.discord.inviteUrl);
      }
    } catch (err) {
      partyStore.finishAction(action, { failed: true });
      setStatus(err?.message || String(err), true);
    } finally {
      btn.disabled = false;
      btn.textContent = original;
    }
  });

  return btn;
}

/**
 * "Play Online" — one click into a server worth playing on.
 *
 * Only rendered for games the launcher can actually join from the command
 * line. A button that launches the game and leaves the player to find the
 * server themselves is not the thing being offered, so games that join from an
 * in-game menu do not get one.
 *
 * The server is chosen when the button is pressed, not when the library is
 * rendered: deciding it up front would mean polling every provider in the
 * catalog on every visit to this page, and the answer goes stale in seconds
 * anyway. The button therefore starts optimistic and reports honestly when
 * nothing good is available, which is the same shape as Play failing.
 */
function buildPlayOnlineButton(game, ed, opts = {}) {
  const slug = game?.slug;
  if (!slug) return null;
  // Command-line connection support is also used by peer-to-peer parties.
  // OpenTyrian and ECWolf (Wolfenstein 3D) have that capability but no public servers to search, so the
  // library's server-finder action must additionally require a real server browser.
  const hasBrowser = Boolean(
    game.hasServerBrowser ?? opts?.catalogEntry?.hasServerBrowser ?? false
  );
  const entry = opts.catalogEntry;
  const edition = !ed?.slug || ["base","__base__"].includes(ed.slug) ? entry?.pulseDefault : ed.slug;
  if (Array.isArray(entry?.pulseEditions)) {
    if (!entry.pulseEditions.includes(edition)) return null;
  } else if (!hasBrowser || !entry?.canCommandLineJoin) return null;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `btn-secondary ${opts.compact ? "btn-xs" : "btn-sm"} btn-lib-join`;
  btn.textContent = "Play Online";
  btn.title = "Find a server with players on it and join";

  btn.addEventListener("click", async (e) => {
    e.stopPropagation();
    if (btn.disabled) return;
    btn.disabled = true;
    const original = btn.textContent;
    btn.textContent = "Finding…";
    try {
      const best = await window.playbound.findBestServer(slug, ed?.slug);
      if (!best?.server) {
        // Each reason needs different words: "nobody is on" and "we could not
        // judge these servers" are not the same problem for the player.
        const message =
          best?.reason === "no-servers"
            ? `No ${game.title} servers are listed right now.`
            : best?.reason === "unsupported"
              ? `PlayBound does not track ${game.title} servers.`
              : `No ${game.title} server has people on it and a good connection right now.`;
        setStatus(message, true);
        return;
      }
      const s = best.server;
      setStatus(`Joining ${s.name || `${s.host}:${s.port}`} — ${s.players}/${s.maxPlayers} players`);
      await maybeOfferPhoneControllerThenPlay(
        { ...game, slug, gameSlug: slug, editionSlug: ed?.slug || null },
        async (launchOpts) => {
          const res = await window.playbound.play(
            slug,
            { host: s.host, port: s.port, name: s.name, mod: s.mod || undefined },
            ed?.slug || undefined,
            launchOpts
          );
          startGameSession(slug, game?.title || slug, res?.editionSlug || ed?.slug);
          maybeShowLaunchGuidance(res, {
            title: game?.title || slug,
            slug,
            address: `${s.host}:${s.port}`,
          });
        },
        slug
      );
    } catch (err) {
      setStatus(err?.message || String(err), true);
    } finally {
      btn.disabled = false;
      btn.textContent = original;
    }
  });

  return btn;
}

function buildModsDisclosure(gameMods, modTitles) {
  const wrap = document.createElement("div");
  wrap.className = "library-mods-disclosure";
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "library-mods-toggle";
  toggle.setAttribute("aria-expanded", "false");
  toggle.innerHTML = `<span>${modsLabel(gameMods[0]?.baseGameSlug)} (${gameMods.length})</span><span class="chevron">${uiIcon("chevronDown")}</span>`;

  const panel = document.createElement("div");
  panel.className = "library-mods-panel hidden";

  for (const mod of gameMods) {
    const title = modTitles.get(mod.slug) || mod.title || mod.slug;
    const row = document.createElement("div");
    row.className = "library-mod-row";
    // Same shape as the game row above it: name, one action, then a menu.
    row.innerHTML = `
      <button type="button" class="library-mod-title linkish" title="${escapeHtml(title)}">${escapeHtml(title)}</button>
      <div class="library-action-group library-mod-actions"></div>
    `;
    if (mod.external) {
      const label = document.createElement("span");
      label.textContent = title;
      row.querySelector(".library-mod-title").replaceWith(label);
      const actions = row.querySelector(".library-mod-actions");
      const folder = document.createElement("button");
      folder.type = "button";
      folder.className = "btn-secondary btn-sm";
      folder.textContent = "Open mod folder";
      folder.onclick = () => window.playbound.openFolder(mod.dir).catch(err => setStatus(err.message, true));
      actions.appendChild(folder);
      if (mod.manual) {
        const unlink = document.createElement("button");
        unlink.type = "button";
        unlink.className = "btn-secondary btn-sm";
        unlink.textContent = "Unlink folder";
        unlink.onclick = async () => {
          await window.playbound.unlinkInstalledMod(mod.slug);
          cacheInvalidate("installedMods");
          await api.renderLibraryView();
        };
        actions.appendChild(unlink);
      }
      if (mod.workshopId) {
        const workshop = document.createElement("button");
        workshop.type = "button";
        workshop.className = "btn-primary btn-sm";
        workshop.textContent = "Manage in Workshop";
        workshop.onclick = () => window.playbound.openExternal("https://steamcommunity.com/sharedfiles/filedetails/?id=" + mod.workshopId).catch(err => setStatus(err.message, true));
        actions.appendChild(workshop);
      }
      panel.appendChild(row);
      continue;
    }
    row.querySelector(".library-mod-title")?.addEventListener("click", (e) => {
      e.stopPropagation();
      api.openModDetail(mod.slug, "library");
    });

    const modActions = row.querySelector(".library-mod-actions");
    const modPlay = document.createElement("button");
    modPlay.type = "button";
    if (mod.loadsWithBaseGame) {
      modPlay.className = "btn-sm";
      bindPackSwitch(modPlay, mod);
    } else {
      modPlay.className = "btn-primary btn-sm btn-mod-play";
      modPlay.textContent = "Play";
      modPlay.addEventListener("click", async (e) => {
        e.stopPropagation();
        try {
          setStatus(`Launching ${title}…`);
          const res = await playModWithInputChoice(mod.slug, mod.baseGameSlug);
          if (!res) return;
          maybeShowLaunchGuidance(res, {
            title: title || mod.title || mod.slug,
            slug: mod.slug,
          });
          setStatus(`Launched ${title}`);
        } catch (err) {
          setStatus(err.message || String(err), true);
        }
      });
    }
    modActions.appendChild(modPlay);

    modActions.appendChild(
      buildOverflowMenu([
        mod.dir
          ? { label: "Open folder", onClick: () => window.playbound.openFolder(mod.dir) }
          : null,
        {
          label: "Remove",
          danger: true,
          onClick: async () => {
            if (!(await brandedConfirm({ title: `Uninstall ${title}?`, body: "This removes the mod's files from this PC. The base game stays installed.", confirmLabel: "Uninstall mod", tone: "danger", eyebrow: "Uninstall" }))) return;
            await window.playbound.uninstallMod(mod.slug);
            api.renderLibraryView();
          },
        },
      ])
    );
    panel.appendChild(row);
  }

  toggle.addEventListener("click", () => {
    const nowHidden = panel.classList.toggle("hidden");
    const open = !nowHidden;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.querySelector(".chevron")?.classList.toggle("open", open);
  });

  wrap.appendChild(toggle);
  wrap.appendChild(panel);
  return wrap;
}

api.renderLibraryView = renderLibraryView;

export function libraryShortcuts(game,entry){
  const actions=document.createElement("div");actions.className="pb-shortcuts";
  const open=document.createElement("button");open.className="btn-secondary";open.textContent="Manage";
  open.onclick=()=>{
    if(!play) return api.navigateTo("library",{focusGame:game.slug,force:true});
    if(game.slug.startsWith("custom-") || !entry)
      return window.dispatchEvent(new CustomEvent("pb-profile",{detail:{game}}));
    return api.navigateTo("gameDetail",{slug:game.slug,manage:true,editionSlug:game.editionSlug});
  };
  const card=buildLibraryGameBlock(game,[],new Map(),{catalogEntry:entry});
  const play=quickPlayButton(card);
  if(play)actions.append(play);
  else open.textContent="Choose edition";
  const party=card.querySelector(".library-card-head .btn-lib-party");
  if(party)actions.append(party);
  actions.append(open);
  return actions;
}

export {loadOwnedStoreGames};

function appendStoreActions(actions,links) {
    for (const [label, url, detected] of links || []) {
      const link = document.createElement("button");
      link.type = "button";
      link.className = "btn-secondary btn-sm";
      link.textContent = label;
      link.onclick = async () => {
        link.disabled = true;
        try {
          if(detected){
            const added=await window.playbound.addStoreCopy(url);
            cacheInvalidate("ownedStore");
            cacheInvalidate("installed");
            setStatus(added?"Added to Installed.":"That installation changed. Refresh your library.",!added);
            await renderLibraryList();
            return;
          }
          const manage = url.startsWith("playnite://") || !window.playbound.openStoreCopy;
          const opened = await (manage ? window.playbound.openExternal(url) : window.playbound.openStoreCopy(url));
          if (opened === false) throw Error("Store unavailable");
          setStatus("Check the store for any prompts. PlayBound will look for the installation.");
        } catch { setStatus("Could not open the store client on this device.", true); }
        finally { link.disabled = false; }
      };
      actions.append(link);
    }
}
