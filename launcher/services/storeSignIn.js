"use strict";
/**
 * Lets someone sign in to a store in a launcher window, then reads the games
 * they own with that session.
 *
 * The window shows the store's own pages, its session lives in memory and is
 * wiped when the window closes, and only game IDs and titles leave
 * this file. Passwords and store tokens are never saved, logged or sent to PlayBound.
 */
const crypto = require("node:crypto");
const { STORES } = require("./storeLibraries");
const CANCELED = "STORE_SIGN_IN_CANCELED";
// A store can hiccup while someone types a password. Only repeated failures end the sign-in.
const MAX_FAILURES = 4;
const within = (host, domain) => host === domain || host.endsWith("." + domain);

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

module.exports = { CANCELED, allowed, createStoreSignIn };
