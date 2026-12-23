export { rankGames } from "./gameSearch.mjs";
import { steamArt } from "./steamArt.mjs";
export { steamArt };
export { installedGameOwner, storeCopyIndex } from "./gameIdentity.mjs";
export function parseLibraryFile(text, filename) {
  const value = JSON.parse(text.replace(/^\uFEFF/, ""));
  if (["playnite", "file", "galaxy"].includes(value?.source) && Array.isArray(value.games)) {
    return { source: value.source, games: value.games.map(({store,id,title,playniteId,coverUrl}) => ({
      store, id: String(id ?? ""), title, ...(coverUrl ? {coverUrl} : {}), ...(playniteId ? {playniteId} : {}),
    })) };
  }
  const store = /gog/i.test(filename) ? "GOG" : /nile|amazon/i.test(filename) ? "Amazon" : /legendary|epic/i.test(filename) ? "Epic" : "";
  const list = value?.library ?? value?.games ?? value;
  if (!store || !Array.isArray(list)) throw new Error("Choose a PlayBound export or a Heroic GOG, Epic or Amazon library JSON file.");
  return { source: "heroic-" + store.toLowerCase(), games: list.map(game => ({
    store, id: String(game.app_name ?? game.id ?? game.product?.id ?? ""), title: game.title ?? game.product?.title,
    coverUrl: game.art_cover || game.art_square || game.product?.productDetail?.iconUrl || undefined,
  })) };
}

/** Same slug the web Library uses (src/lib/ownedStoreGames.ts), so Sources filters match. */
export function storeSlug(game) {
  const store = String(game.store || "");
  const key = /^steam$/i.test(store) ? "steam" : /^gog(?:\.com| galaxy)?$/i.test(store) ? "gog"
    : /^epic(?: games(?: store)?)?$/i.test(store) ? "epic"
    : /^(?:xbox(?: game pass)?|microsoft(?: store)?|windows store)$/i.test(store) ? "xbox"
    : store.toLowerCase().replace(/[^a-z0-9]+/g, "") || "store";
  return "custom-" + key + "-" + String(game.id).replace(/[^A-Za-z0-9_.-]+/g, "_");
}

/** Every imported store game once, A–Z, from the /api/library/owned response. */
export function uniqueStoreGames(libraries) {
  const unique = new Map();
  for (const lib of libraries || []) for (const game of lib.games || []) {
    if (!game?.store || !game.id || !game.title) continue;
    const key = JSON.stringify([game.store.toLowerCase(), game.id]);
    const previous = unique.get(key);
    unique.set(key, { ...game, playniteId: game.playniteId || previous?.playniteId, coverUrl: game.coverUrl || previous?.coverUrl });
  }
  return [...unique.values()].sort((a,b) => a.title.localeCompare(b.title) || a.store.localeCompare(b.store));
}

export function coverSources(game) {
  const origin = location.protocol === "file:" ? "https://playbound.club" : location.origin;
  const base = origin + "/api/library/artwork/";
  const store = /^gog(?:\.com| galaxy)?$/i.test(game.store) ? "gog" : /^steam$/i.test(game.store) ? "steam" : "";
  const microsoft = /^(?:xbox(?: game pass)?|microsoft(?: store)?|windows store)$/i.test(game.store) && /^[a-z0-9]{12}$/i.test(game.id);
  const exact = microsoft ? base + "custom-xbox-" + game.id.toUpperCase() : store && /^[1-9]\d{0,15}$/.test(game.id) ? base + "custom-" + store + "-" + game.id : "";
  if (store === "steam" && exact) return steamArt(storeSlug(game), game.coverUrl, origin);
  return [...new Set([game.coverUrl, exact, base + "custom-title-lookup?title=" + encodeURIComponent(game.title)].filter(Boolean))];
}

export function storeActions(game) {
  const actions = [];
  if (/^steam$/i.test(game.store) && /^\d+$/.test(game.id)) {
    actions.push(["Install via Steam", "steam://install/" + game.id], ["Uninstall via Steam", "steam://uninstall/" + game.id]);
  } else if (/^gog(?:\.com)?$/i.test(game.store) && /^\d+$/.test(game.id)) {
    actions.push(["Open in Galaxy", "goggalaxy://openGameView/" + game.id]);
  }
  if (/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(game.playniteId || "")) {
    actions.push(["Install or uninstall via Playnite", "playnite://playbound-library/manage/" + game.playniteId]);
  }
  return actions;
}

/**
 * importOnly: just the import, sync and remove controls. The Library grid
 * shows the owned games themselves, so the list here is left out.
 */
export async function mountOwned(root, request, openLink, localLibraries, { importOnly = false, onChange } = {}) {
  root.innerHTML = `<div class="pb-owned-import"><details${importOnly ? " open" : ""}><summary>Import store libraries</summary>
    <form><label>Steam profile link or SteamID64 <input name="steamId" maxlength="256" placeholder="steamcommunity.com/id/…" required></label><button>Import Steam games</button></form>
    <p>For other stores, <a href="https://playbound.club/library-owned/PlayBoundLibrary.pext">download the Playnite exporter</a>. Open it in Playnite, then choose Extensions → PlayBound → Export library for PlayBound.</p>
    <label>Import exported games <input type="file" accept=".json,application/json"></label>
    <p>Also accepts Heroic’s GOG, Epic and Amazon library JSON files. Importing replaces the previous list from that source.</p>
    <div data-sources></div></details></div>
    <div data-sync></div><p role="status" aria-live="polite"></p>${importOnly ? "" : `<div class="pb-owned-tools"><input type="search" placeholder="Filter by game name" aria-label="Filter by game name"><select aria-label="Filter by store"></select></div>
    <ul class="pb-owned-list"></ul>`}`;
  const status = root.querySelector('[role=status]');
  const list = root.querySelector("ul"), query = root.querySelector('input[type="search"]');
  const stores = root.querySelector("select");
  let games = [];
  function button(title, action) {
    const el = document.createElement("button");
    el.type = "button"; el.textContent = title; el.onclick = action; return el;
  }
  function paint() {
    if (importOnly) return;
    const name = query.value.trim().toLowerCase();
    const matches = games.filter(game => (!stores.value || game.store === stores.value) && game.title.toLowerCase().includes(name));
    list.replaceChildren();
    for (const game of matches) {
      const li = document.createElement("li"), name = document.createElement("strong"), badge = document.createElement("small");
      name.textContent = game.title; badge.textContent = game.store;
      const tile = document.createElement("span");
      tile.className = "pb-owned-cover";
      tile.setAttribute("aria-hidden", "true");
      tile.textContent = Array.from(game.title)[0] || "";
      const img = document.createElement("img");
      img.alt = ""; img.loading = "lazy"; img.decoding = "async"; img.referrerPolicy = "no-referrer";
      const urls = coverSources(game);
      const nextImage = () => {
        const url = urls.shift();
        if (url) img.src = url;
        else img.remove();
      };
      img.onerror = nextImage;
      tile.append(img);
      nextImage();
      li.append(tile, name, badge);
      for (const [title,url] of storeActions(game)) li.append(button(title, async () => {
        try { await openLink(url); } catch { status.textContent = "Could not open the store client on this device."; }
      }));
      list.append(li);
    }
    if (!matches.length) list.textContent = games.length ? "No matching games." : "Import a store library to see games you own, including games you haven’t installed.";
  }
  async function refresh(changed = true) {
    const result = await request();
    const sources = root.querySelector("[data-sources]");
    sources.replaceChildren();
    const names = { "steam-profile": "linked Steam games", steam: "Steam import", galaxy: "Galaxy import", playnite: "Playnite import", "heroic-gog": "Heroic GOG import", "heroic-epic": "Heroic Epic import", "heroic-amazon": "Heroic Amazon import", file: "file import" };
    for (const lib of result.libraries) sources.append(button("Remove " + (names[lib.source] || "import"), async () => {
      const prompt = lib.source === "steam-profile"
        ? "Stop syncing these games to Owned? Your Steam stats and installed games will stay. Link your profile again to restart the sync."
        : "Remove this imported list from your PlayBound account? Games on your device will stay installed.";
      if (!window.confirm(prompt)) return;
      try { await request({remove: lib.source}); await refresh(); status.textContent = "Removed imported list."; }
      catch (e) { status.textContent = e.message; }
    }));
    games = uniqueStoreGames(result.libraries);
    if (changed) onChange?.(games);
    if (importOnly) { status.textContent = result.warning || (games.length ? games.length + " store entries imported." : ""); return; }
    stores.replaceChildren(new window.Option("All stores",""), ...[...new Set(games.map(g => g.store))].sort().map(s => new window.Option(s,s)));
    paint();
  }
  async function save(body) {
    status.textContent = "Importing library…";
    const result = await request(body);
    await refresh();
    status.textContent = result.count + " store games imported.";
  }
  if (localLibraries) {
    root.querySelector("[data-sync]").append(button("Sync libraries on this device", async () => {
      try {
        const files = await localLibraries();
        if (!files.length) throw new Error("No store libraries were found. In Playnite, choose Extensions → PlayBound → Share library locally, or import a Heroic library file.");
        let count = 0;
        for (const file of files) {
          const result = await request(parseLibraryFile(file.text, file.name));
          count += result.count;
        }
        await refresh(); status.textContent = count + " entries synced from local store libraries.";
      } catch (e) { status.textContent = e.message; }
    }));
  }
  if (!importOnly) { stores.onchange = paint; query.oninput = paint; }
  root.querySelector("form").onsubmit = async event => {
    event.preventDefault();
    try { await save({steamId: root.querySelector("[name=steamId]").value.trim()}); }
    catch (e) { status.textContent = e.message; }
  };
  const file = root.querySelector('[type=file]');
  file.onchange = async () => {
    try {
      const chosen = file.files[0];
      if (!chosen) return;
      if (chosen.size > 12000000) throw new Error("Choose a library file smaller than 12 MB.");
      await save(parseLibraryFile(await chosen.text(), chosen.name));
    } catch (e) { status.textContent = e.message; }
    finally { file.value = ""; }
  };
  const exporter = root.querySelector("a");
  exporter.onclick = event => { event.preventDefault(); void openLink(exporter.href); };
  try { await refresh(false); } catch (e) { status.textContent = e.message; }
}
