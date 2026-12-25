"use strict";
/**
 * PlayBound's own sign-in pages, in a window of the launcher.
 *
 * It shares its session with the web pages shown inside the launcher, so
 * signing in here signs those in too. Google refuses to run inside an app
 * (error disallowed_useragent), so only that choice opens the browser.
 */
const HANDOFF = "/launcher/auth?from=app";
const PATHS = {
  "sign-in": "/login?callbackUrl=" + encodeURIComponent(HANDOFF),
  "sign-up": "/signup?from=party&launcher=1",
  discord: "/api/auth/discord/start?from=launcher",
};

const parse = (raw) => { try { return new URL(String(raw || "")); } catch { return null; } };

/** What to do when the window is about to show another address. */
function nextStep(raw, site, handoff) {
  if (handoff(raw)) return "link";
  const url = parse(raw);
  if (!url) return "block";
  if (url.hostname === "accounts.google.com") return "google";
  if (url.origin === site) return url.pathname === "/launcher/discord-linked" ? "discord" : "stay";
  return url.protocol === "https:" && (url.hostname === "discord.com" || url.hostname.endsWith(".discord.com")) ? "stay" : "outside";
}

function createSignInWindow({ BrowserWindow, webPages, getSite, getWindow, openBrowser, handoff, connect, notify }) {
  let current = null;
  let waiting = [];
  const site = () => new URL(getSite()).origin;
  const alive = () => current && !current.isDestroyed();
  const show = (path) => void current.loadURL(site() + path).catch(() => {});
  const close = () => { if (alive()) current.close(); };

  function wire(contents) {
    const step = (event, url) => {
      const action = nextStep(url, site(), handoff);
      if (action === "stay") return;
      if (action === "discord") {
        // Let the page finish the link, then close it for the player.
        const linked = parse(url).searchParams.get("discord") === "linked";
        if (linked) contents.once("did-finish-load", () => setTimeout(close, 1200));
        return;
      }
      event.preventDefault();
      if (action === "link") {
        // Signing in also syncs installed games, which can take a while.
        if (alive()) current.hide();
        void connect(handoff(url)).then((result) => {
          if (result?.connected) return connected();
          // Codes last two minutes and work once. Start over rather than leave a dead page.
          if (!alive()) return;
          show(PATHS["sign-in"]);
          current.show();
        });
      } else if (action === "google") {
        void openBrowser(site() + HANDOFF + "&provider=google").catch(() => {});
        show(PATHS["sign-in"] + "&google=browser");
      } else if (action === "outside" && /^https:/i.test(url)) void openBrowser(url).catch(() => {});
    };
    contents.on("will-navigate", (event) => step(event, event.url));
    contents.on("will-redirect", (event) => { if (event.isMainFrame) step(event, event.url); });
    contents.on("did-navigate", () => {
      if (parse(contents.getURL())?.origin === site()) void contents.insertCSS(webPages.PAGE_CSS).catch(() => {});
    });
    contents.on("did-fail-load", (_event, code, _text, _url, main) => {
      // -3 is a page that was replaced before it finished.
      if (!main || code === -3) return;
      notify("Couldn’t reach PlayBound. Check your connection and try signing in again.");
      close();
    });
    contents.setWindowOpenHandler(({ url }) => {
      if (/^https:/i.test(url)) void openBrowser(url).catch(() => {});
      return { action: "deny" };
    });
  }

  /** Signed in, here or through the browser. */
  function connected() {
    const done = waiting;
    waiting = [];
    close();
    for (const run of done) run();
  }

  async function open(intent = "sign-in", after) {
    const path = PATHS[intent] || PATHS["sign-in"];
    if (after) waiting.push(after);
    // A kept session would sign the same person straight back in on "Switch account".
    if (intent !== "discord") await webPages.signOut();
    if (alive()) { show(path); return current.focus(); }
    const parent = getWindow();
    current = new BrowserWindow({
      width: 480, height: 720, parent: parent && !parent.isDestroyed() ? parent : undefined,
      title: intent === "discord" ? "Connect Discord" : "Sign in to PlayBound",
      autoHideMenuBar: true, minimizable: false, backgroundColor: "#0c0a12",
      webPreferences: { session: webPages.session(), contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    const opened = current;
    opened.on("closed", () => { if (current === opened) { current = null; waiting = []; } });
    wire(opened.webContents);
    show(path);
  }

  return { open, connected, isOpen: () => Boolean(alive()), destroy: () => { if (alive()) current.destroy(); } };
}

module.exports = { PATHS, nextStep, createSignInWindow };
