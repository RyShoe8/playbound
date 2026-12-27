"use strict";
/**
 * Web pages shown inside the launcher instead of the system browser.
 *
 * Pages run in a <webview> with its own storage, a sandbox and no preload, so
 * a site never reaches the launcher's own bridge. PlayBound's pages are signed
 * in with the launcher's account: the token is added to PlayBound API requests
 * here, and page scripts never see it. Pages the website builds on its server
 * need its own session cookie, which the sign-in window leaves in this storage.
 */
const PARTITION = "persist:playbound-web";

const within = (host, domains) => domains.some((domain) => host === domain || host.endsWith("." + domain));
// Google refuses sign-in inside an app, and Discord belongs to its own app.
const BROWSER_ONLY = ["accounts.google.com", "discord.com", "discord.gg"];
const DOWNLOAD = /\.(?:exe|msi|zip|7z|rar|dmg|pkg|deb|rpm|appimage|flatpakref|pext|jar|apk|iso|tar|gz|xz)$/i;
// The website draws its own menu, search and footer. The launcher already has those.
const PAGE_CSS = `
  .new-site-shell, .shell-footer, .shell-mobilenav { display: none !important; }
  html body .shell-main { padding: 0 !important; margin: 0 !important; }
`;

const parse = (raw) => { try { return new URL(String(raw || "")); } catch { return null; } };

/** Whether an address opens in the launcher. Everything else keeps its own app. */
function staysInside(raw, site) {
  const url = parse(raw);
  if (!url || url.username || url.password) return false;
  if (url.protocol !== "https:" && url.origin !== site) return false;
  if (within(url.hostname, BROWSER_ONLY) || DOWNLOAD.test(url.pathname)) return false;
  return !(url.origin === site && url.pathname.startsWith("/launcher/auth"));
}

// An external link alone may be a store or installer. Only offer instant
// play for a catalog-designated web game with no desktop install route.
function browserPlayUrl(entry) {
  if (entry?.kind !== "external" || entry.multiPassExclusive || entry.accessTier === "VALUE") return null;
  const methods = Array.isArray(entry.launchMethods) ? entry.launchMethods : [];
  if (methods.includes("install") || !(entry.browserPlayable === true || methods.includes("browser"))) return null;
  const url = parse(entry.url);
  return url?.protocol === "https:" && staysInside(url.href) ? url.href : null;
}

/** What a PlayBound page is asking the launcher to do, if anything. */
function siteAction(raw, site) {
  const url = parse(raw);
  if (!url || url.origin !== site) return null;
  if (url.pathname === "/login" || url.pathname === "/signup") {
    const back = parse(new URL(url.searchParams.get("callbackUrl") || "/", site).href);
    return { type: "sign-in", back: back.origin === site ? back.href : site };
  }
  // Hosting is managed in My Servers, so a finished or canceled payment goes there.
  if ((url.pathname === "/hosting" && url.searchParams.has("checkout")) ||
      (url.pathname === "/hosting/servers" && url.searchParams.has("software"))) return { type: "servers" };
  return null;
}

/** The launcher account header, for API calls made by PlayBound's own pages only. */
function accountHeaders(details, site, token) {
  const headers = { ...details.requestHeaders };
  if (token && details.frame?.origin === site && new URL(details.url).origin === site) headers.Authorization = "Bearer " + token;
  return headers;
}

function createWebPages({ session, dialog, getSite, getToken, getWindow, openBrowser, signIn, deepLink }) {
  const site = () => new URL(getSite()).origin;
  const tell = (message) => {
    const win = getWindow();
    if (win && !win.isDestroyed()) win.webContents.send("web-page", message);
  };
  let ready = false;
  function prepare() {
    const web = session.fromPartition(PARTITION);
    if (ready) return web;
    ready = true;
    // Stores and payment pages turn away browsers they do not recognize.
    web.setUserAgent(web.getUserAgent().replace(/ (?:Electron|playbound[\w-]*)\/\S+/gi, ""));
    const allowed = new Set(["fullscreen", "pointerLock", "clipboard-sanitized-write"]);
    web.setPermissionRequestHandler((_contents, permission, done) => done(allowed.has(permission)));
    web.setPermissionCheckHandler((_contents, permission) => allowed.has(permission));
    web.webRequest.onBeforeSendHeaders({ urls: ["https://*/api/*", "http://localhost/api/*", "http://127.0.0.1/api/*"] },
      (details, done) => done({ requestHeaders: accountHeaders(details, site(), getToken()) }));
    return web;
  }

  /** Forget the website's session, so web pages never outlive the launcher's account. */
  async function signOut() {
    try { await prepare().clearStorageData({ origin: site(), storages: ["cookies"] }); }
    catch (error) { console.warn("Could not clear the web session:", error?.message || error); }
  }

  /** Show an address inside the launcher. False means it needs another app. */
  function open(raw) {
    const win = getWindow();
    if (!win || win.isDestroyed() || !staysInside(raw, site())) return false;
    if (!win.isVisible() || win.isMinimized()) win.show();
    win.focus();
    tell({ type: "open", url: String(raw) });
    return true;
  }

  function attach(win) {
    win.webContents.on("will-attach-webview", (event, prefs, params) => {
      prepare();
      if (params.partition !== PARTITION || !staysInside(params.src, site())) return event.preventDefault();
      delete prefs.preload;
      Object.assign(prefs, { nodeIntegration: false, nodeIntegrationInSubFrames: false, contextIsolation: true, sandbox: true, webSecurity: true, webviewTag: false });
    });
    win.webContents.on("did-attach-webview", (_event, contents) => wire(contents));
  }

  function wire(contents) {
    const here = () => parse(contents.getURL())?.origin;
    function act(action) {
      if (action.type === "servers") return tell({ type: "servers" });
      // Go back only once signed in. Loading it now would ask to sign in again.
      const showing = contents.getURL();
      if (!showing || showing === "about:blank") {
        tell({ type: "close" });
        return signIn(() => open(action.back));
      }
      signIn(() => { if (!contents.isDestroyed()) void contents.loadURL(action.back).catch(() => {}); });
    }
    const leave = (event, url) => {
      const action = siteAction(url, site());
      if (action) { event.preventDefault(); return act(action); }
      if (staysInside(url, site())) return;
      event.preventDefault();
      if (/^playbound:/i.test(url)) {
        if (here() === site()) deepLink(url);
        return;
      }
      if (/^https?:/i.test(url)) return void openBrowser(url).catch(() => {});
      void dialog.showMessageBox(getWindow(), {
        type: "question", buttons: ["Open", "Cancel"], defaultId: 0, cancelId: 1, title: "Open another app?",
        message: "This page wants to open another app.", detail: url.slice(0, 200),
      }).then(({ response }) => response === 0 && openBrowser(url)).catch(() => {});
    };
    contents.on("will-navigate", (event) => leave(event, event.url));
    contents.on("will-redirect", (event) => { if (event.isMainFrame) leave(event, event.url); });
    // The website changes pages without loading, so its sign-in link arrives here.
    contents.on("did-navigate-in-page", (_event, url, main) => {
      const action = main && siteAction(url, site());
      if (action) act(action);
    });
    contents.on("did-navigate", () => { if (here() === site()) void contents.insertCSS(PAGE_CSS).catch(() => {}); });
    contents.setWindowOpenHandler(({ url, disposition }) => {
      // Payment and bank checks open a small window and wait for its answer.
      if (disposition === "new-window" && (staysInside(url, site()) || url === "about:blank")) {
        return { action: "allow", overrideBrowserWindowOptions: {
          parent: getWindow(), autoHideMenuBar: true, backgroundColor: "#0c0a12",
          webPreferences: { partition: PARTITION, nodeIntegration: false, contextIsolation: true, sandbox: true, preload: undefined },
        } };
      }
      if (!open(url) && /^https?:/i.test(url)) void openBrowser(url).catch(() => {});
      return { action: "deny" };
    });
    contents.on("did-create-window", (child) => wire(child.webContents));
  }

  return { attach, open, session: prepare, signOut, PAGE_CSS };
}

module.exports = { PARTITION, PAGE_CSS, staysInside, browserPlayUrl, siteAction, accountHeaders, createWebPages };
