"use strict";
/**
 * Reads the games someone owns on Steam or GOG after they sign in to the store
 * in a launcher window.
 *
 * The window shows the store's own pages, its session lives in memory and is
 * wiped when the window closes, and only game IDs and titles leave
 * this file. Passwords and store tokens are never saved, logged or sent to PlayBound.
 */
const crypto = require("node:crypto");
const CANCELED = "STORE_SIGN_IN_CANCELED";
// A store can hiccup while someone types a password. Only repeated failures end the sign-in.
const MAX_FAILURES = 4;
const within = (host, domain) => host === domain || host.endsWith("." + domain);
const accountRef = (store, id) => crypto.createHash("sha256").update(store + "-account:" + id).digest("hex");

async function json(fetch, url) {
  const res = await fetch(url, { credentials: "include", headers: { accept: "application/json" }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error("The store answered " + res.status + ". Try again in a few minutes.");
  // Signed-out requests are redirected to a web page.
  return /json/i.test(res.headers.get("content-type") || "") ? res.json() : null;
}

function steamIdFrom(token) {
  try {
    const { sub } = JSON.parse(Buffer.from(String(token).split(".")[1], "base64url").toString("utf8"));
    return /^7656119\d{10}$/.test(sub) ? sub : null;
  } catch { return null; }
}

/** Null until the player has signed in. */
async function readSteam(fetch, { store = "https://store.steampowered.com", api = "https://api.steampowered.com" } = {}) {
  const config = await json(fetch, store + "/pointssummary/ajaxgetasyncconfig");
  const token = config?.data?.webapi_token ?? config?.webapi_token;
  const steamId = steamIdFrom(token);
  if (!steamId) return null;
  const query = new URLSearchParams({ access_token: token, steamid: steamId, include_appinfo: "1", include_played_free_games: "1" });
  const rows = (await json(fetch, api + "/IPlayerService/GetOwnedGames/v1/?" + query))?.response?.games;
  if (!Array.isArray(rows)) throw new Error("Steam didn’t return any games for this account.");
  const games = rows.filter((g) => Number.isSafeInteger(g?.appid) && g.appid > 0 && typeof g.name === "string" && g.name.trim())
    .map((g) => ({ store: "Steam", id: String(g.appid), title: g.name.trim().slice(0, 256) }));
  return { source: "steam-account", accountRef: accountRef("steam", steamId), games };
}

/** Null until the player has signed in. */
async function readGog(fetch, { site = "https://www.gog.com" } = {}) {
  const user = await json(fetch, site + "/userData.json");
  if (!user?.isLoggedIn || !user.userId) return null;
  const games = [];
  for (let page = 1, total = 1; page <= total && page <= 200; page++) {
    const data = await json(fetch, site + "/account/getFilteredProducts?mediaType=1&page=" + page);
    // A partial list would replace a complete one, so any gap stops the import.
    if (!Array.isArray(data?.products)) throw new Error("GOG didn’t return your whole library. Try again.");
    total = Number(data.totalPages) || 1;
    for (const item of data.products) {
      if (!/^\d+$/.test(String(item?.id)) || typeof item.title !== "string" || !item.title.trim()) continue;
      games.push({ store: "GOG", id: String(item.id), title: item.title.trim().slice(0, 256) });
    }
  }
  return { source: "gog-account", accountRef: accountRef("gog", String(user.userId)), games };
}

const STORES = {
  steam: { name: "Steam", start: "https://store.steampowered.com/login/", read: readSteam, hosts: ["steampowered.com", "steamcommunity.com"] },
  gog: { name: "GOG", start: "https://www.gog.com/en##openlogin", read: readGog, hosts: ["gog.com"] },
};

/** Whether the sign-in window may show an address. Nothing but the store itself. */
function allowed(store, raw) {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && !url.username && !url.password && STORES[store].hosts.some((host) => within(url.hostname, host));
  } catch { return false; }
}

function createStoreSignIn({ BrowserWindow, session, getWindow, stores = STORES, pollMs = 2500, permit = allowed }) {
  let open = null;
  /** Resolves to the library, or rejects with code CANCELED when the window is closed first. */
  return function signIn(store) {
    const spec = stores[store];
    if (!spec) return Promise.reject(new Error("Unknown store."));
    if (open && !open.isDestroyed()) { open.focus(); return Promise.reject(new Error("Finish the sign-in window that is already open.")); }
    // No "persist:" prefix, so the session is never written to disk.
    const web = session.fromPartition("store-sign-in-" + crypto.randomUUID());
    web.setUserAgent(web.getUserAgent().replace(/ (?:Electron|playbound[\w-]*)\/\S+/gi, ""));
    web.setPermissionRequestHandler((_contents, _permission, done) => done(false));
    web.setPermissionCheckHandler(() => false);
    const parent = getWindow();
    const view = open = new BrowserWindow({
      width: 960, height: 760, parent: parent && !parent.isDestroyed() ? parent : undefined,
      title: "Sign in to " + spec.name, autoHideMenuBar: true, minimizable: false, backgroundColor: "#0c0a12",
      webPreferences: { session: web, contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    const contents = view.webContents;
    return new Promise((resolve, reject) => {
      let timer, reading = false, settled = false, failures = 0;
      const finish = (settle, value) => {
        if (settled) return;
        settled = true;
        clearInterval(timer);
        if (!view.isDestroyed()) view.destroy();
        if (open === view) open = null;
        void web.clearStorageData().catch(() => {});
        settle(value);
      };
      const check = async () => {
        if (reading || settled) return;
        reading = true;
        try {
          const library = await spec.read((url, init) => web.fetch(url, init));
          failures = 0;
          if (library?.games.length) finish(resolve, library);
          else if (library) finish(reject, new Error(spec.name + " says this account has no games yet."));
        } catch (error) { if (++failures >= MAX_FAILURES) finish(reject, error); }
        finally { reading = false; }
      };
      // The address stays in the title, so players can see whose page asks for their password.
      const label = () => {
        try { view.setTitle("Sign in to " + spec.name + " · " + new URL(contents.getURL()).hostname); } catch { /* Not loaded yet. */ }
      };
      view.on("page-title-updated", (event) => event.preventDefault());
      view.on("closed", () => finish(reject, Object.assign(new Error("Sign-in was closed. Nothing changed."), { code: CANCELED })));
      const guard = (event, url) => { if (!permit(store, url)) event.preventDefault(); };
      contents.on("will-navigate", (event) => guard(event, event.url));
      contents.on("will-redirect", (event) => { if (event.isMainFrame) guard(event, event.url); });
      contents.on("did-navigate", label);
      contents.on("did-fail-load", (_event, code, _text, _url, main) => {
        if (main && code !== -3) finish(reject, new Error("Couldn’t reach " + spec.name + ". Check your connection and try again."));
      });
      contents.setWindowOpenHandler(() => ({ action: "deny" }));
      timer = setInterval(check, pollMs);
      void contents.loadURL(spec.start).catch(() => {});
    });
  };
}

module.exports = { CANCELED, STORES, allowed, createStoreSignIn, readGog, readSteam, steamIdFrom };
