"use strict";
const { createHash } = require("node:crypto");
const path = require("node:path");
const { browserPlayUrl, staysInside } = require("./webPages");
const { preferences } = require("./playExperience");

function partitionFor(slug, settings) {
  // Never switch a signed-in player to the guest save if identity hasn't resolved.
  const owner = settings.launcherToken ? settings.localLibraryUser : "guest";
  if (!owner) return null;
  const id = createHash("sha256").update(JSON.stringify([owner, slug])).digest("hex");
  return "persist:pb-game-" + id;
}

function allowedDestination(raw, origin) {
  try {
    const url = new URL(raw);
    return url.origin === origin && url.protocol === "https:" && staysInside(raw);
  } catch { return false; }
}

function googleSignIn(raw) {
  try { return new URL(raw).origin === "https://accounts.google.com"; }
  catch { return false; }
}

function createBrowserGames({ WebContentsView, session, getWindow, entry, settings, external,
  started, ended, presence, quitting }) {
  let current = null;
  let generation = 0;
  const prepared = new WeakSet();
  function prepare(partition) {
    const store = session.fromPartition(partition);
    if (prepared.has(store)) return store;
    prepared.add(store);
    const allowed = permission => permission === "pointerLock";
    store.setPermissionRequestHandler((_guest, permission, done) => done(allowed(permission)));
    store.setPermissionCheckHandler((_guest, permission) => allowed(permission));
    store.on("will-download", event => event.preventDefault());
    return store;
  }

  function start(slug) {
    const win = getWindow();
    if (!win || win.isDestroyed()) throw Error("Open the launcher to play.");
    const game = entry(slug);
    const url = browserPlayUrl(game);
    if (!url) throw Error("This game has no browser launch available.");
    if (current) {
      if (current.slug !== slug) throw Error("Close the current browser game first.");
      current.show();
      return;
    }
    const prefs = settings();
    const partition = partitionFor(slug, prefs);
    if (!partition) throw Error("Reconnect your PlayBound account to load your game saves.");
    const origin = new URL(url).origin;
    const {pad,gameMenuButton,gameMenuHold} = preferences(prefs.playExperience);
    const view = new WebContentsView({webPreferences:{
      session:prepare(partition), sandbox:true, contextIsolation:true, webSecurity:true,
      nodeIntegration:false, nodeIntegrationInSubFrames:false, webviewTag:false,
      preload:path.join(__dirname, "../renderer/browserGameInput.cjs"),
      additionalArguments:[`--pb-menu=${pad ? gameMenuButton : 0}`, `--pb-hold=${gameMenuHold}`],
    }});
    const guest = view.webContents;
    const host = win.webContents;
    const id = ++generation;
    const previous = {fullscreen:win.isFullScreen(), maximized:win.isMaximized(), bounds:win.getNormalBounds()};
    let frame = false, ready = false, failed = false, tracking = false;
    let lastBounds;
    let runningSince = null, elapsed = 0, timeout, hint, forwarding = false;
    const cleanups = [];
    const live = () => current?.id === id;
    function listen(target, event, fn) {
      target.on(event, fn);
      cleanups.push(() => target.off(event, fn));
    }
    function send(state) {
      if (!host.isDestroyed()) host.send("browser-game-state", {id, slug, title:game.title, state,
        ready, fullscreen:win.isFullScreen(), pad, gameMenuButton, gameMenuHold});
    }
    function accountTime() {
      const now = performance.now();
      if (runningSince !== null) elapsed += now - runningSince;
      runningSince = ready && !frame && win.isVisible() && win.isFocused() ? now : null;
    }
    function resize() {
      if (!live() || win.isDestroyed()) return;
      const [width, height] = win.getContentSize();
      const top = frame || hint ? 76 : 0;
      if (lastBounds?.top === top && lastBounds.width === width && lastBounds.height === height) return;
      lastBounds = {top,width,height};
      view.setBounds({x:0, y:top, width, height:Math.max(1,height-top)});
    }
    function show(closeRequest = false, signIn = false) {
      if (!live()) return;
      clearTimeout(hint);
      hint = null;
      frame = true;
      accountTime();
      // Keep the guest mounted. The trusted header sits outside its bounds.
      resize();
      host.focus();
      send(failed ? "error" : closeRequest ? "confirm" : signIn ? "signin" : "frame");
    }
    function explainSignIn() {
      // Cancelling an OAuth redirect leaves the existing document alive. Undo
      // the provisional loading state without forwarding an authorization URL.
      if (!tracking || failed || !live()) return;
      clearTimeout(timeout);
      ready = true;
      show(false, true);
    }
    function resume() {
      if (!live() || failed || guest.isDestroyed()) return;
      frame = false;
      resize();
      accountTime();
      send(ready ? "playing" : "loading");
      if (ready) guest.focus();
    }
    function failure() {
      if (!live()) return;
      clearTimeout(timeout);
      ready = false;
      failed = true;
      view.setVisible(false);
      show();
      presence();
    }
    function finish() {
      if (!live()) return;
      current = null;
      clearTimeout(timeout);
      clearTimeout(hint);
      for (const remove of cleanups) remove();
      if (runningSince !== null) elapsed += performance.now() - runningSince;
      if (!win.isDestroyed()) win.contentView.removeChildView(view);
      if (!guest.isDestroyed()) guest.close({waitForBeforeUnload:false});
      if (!win.isDestroyed() && !host.isDestroyed() && !quitting()) {
        if (win.isFullScreen() !== previous.fullscreen) win.setFullScreen(previous.fullscreen);
        if (!previous.fullscreen) {
          if (previous.maximized) win.maximize();
          else {
            if (win.isMaximized()) win.unmaximize();
            win.setBounds(previous.bounds);
          }
        }
        host.focus();
        send("closed");
      }
      if (tracking) ended(slug, Math.round(elapsed));
      if (!quitting()) presence();
    }
    function loading() {
      ready = false;
      failed = false;
      accountTime();
      clearTimeout(timeout);
      timeout = setTimeout(failure, 30000);
      if (!frame) send("loading");
    }
    function loaded() {
      if (!live() || ready || failed || !allowedDestination(guest.getURL(), origin)) return;
      clearTimeout(timeout);
      ready = true;
      view.setVisible(true);
      if (!tracking) {
        tracking = true;
        started(slug);
        if (!frame) hint = setTimeout(() => {
          hint = null;
          if (live() && !frame) { resize(); send("playing"); }
        }, 3500);
      }
      accountTime();
      resize();
      send(frame ? "frame" : hint ? "hint" : "playing");
      if (!frame) guest.focus();
      presence();
    }

    async function command(action) {
      if (action === "frame") return show();
      if (action === "close" && frame) return finish();
      if (!frame) return;
      if (action === "resume") return resume();
      if (action === "fullscreen") {
        win.setFullScreen(!win.isFullScreen());
        return;
      }
      if (action === "browser" || action === "previous") {
        // Never forward the guest's current URL, which may contain private room data.
        if (action === "previous") finish();
        const opened = await external(url, {browser:action === "browser", skipUtm:true});
        if (opened && live()) finish();
        return;
      }
      if (action === "retry") {
        if (guest.isDestroyed() || guest.isCrashed()) { finish(); return start(slug); }
        guest.stop();
        loading();
        frame = false;
        send("loading");
        void guest.loadURL(url).catch(e => { if (e.code !== "ERR_ABORTED") failure(); });
        return;
      }
      if (action === "escape" && ready) {
        resume();
        forwarding = true;
        guest.sendInputEvent({type:"keyDown", keyCode:"Escape"});
        guest.sendInputEvent({type:"keyUp", keyCode:"Escape"});
        setTimeout(() => { forwarding = false; }, 120);
      }
    }
    current = {id, slug, show, finish, command, playing:() => ready};
    try {
      win.contentView.addChildView(view);
      view.setVisible(false);
      view.setBackgroundColor("#0b121d");
      guest.setWindowOpenHandler(({url:target}={}) => {
        if (googleSignIn(target) && ready && !frame) explainSignIn();
        return {action:"deny"};
      });
      const guard = (event, target) => {
        const destination = event.url || target;
        if (!allowedDestination(destination, origin)) {
          event.preventDefault();
          if (tracking && googleSignIn(destination)) return explainSignIn();
          if (!ready) failure();
        }
      };
      listen(guest, "will-navigate", guard);
      listen(guest, "will-redirect", (event, target, _inPage, main) => {
        if (event.isMainFrame ?? main) guard(event, target);
      });
      listen(guest, "before-input-event", (event, input) => {
        if (input.key !== "Escape" || forwarding) return;
        event.preventDefault();
        if (input.type === "keyDown" && !input.isAutoRepeat) show();
      });
      listen(guest.ipc, "reveal-game-frame", (event, source) => {
        if (event.senderFrame !== guest.mainFrame || !win.isFocused() || frame) return;
        if (source === "edge" || (source === "pad" && pad)) show();
      });
      listen(guest, "did-start-navigation", (_event, _url, inPlace, main) => {
        if (main && !inPlace) loading();
      });
      listen(guest, "dom-ready", loaded);
      listen(guest, "did-fail-load", (_event, code, _why, _url, main) => {
        if (main && code !== -3) failure();
      });
      listen(guest, "render-process-gone", failure);
      listen(guest, "unresponsive", show.bind(null, false));
      listen(guest, "destroyed", finish);
      // A page requesting focus must never dismiss the close confirmation.
      listen(guest, "focus", () => { if (frame && !host.isDestroyed()) host.focus(); });
      listen(host, "render-process-gone", finish);
      listen(host, "did-start-navigation", (_event, _url, inPlace, main) => { if (main && !inPlace) finish(); });
      listen(win, "resize", resize);
      for (const event of ["enter-full-screen", "leave-full-screen"]) {
        listen(win, event, () => { resize(); if (frame) send(failed ? "error" : "frame"); });
      }
      for (const event of ["blur","focus","hide","show"]) listen(win, event, accountTime);
      listen(win, "closed", finish);
      if (!win.isVisible()) win.show();
      win.focus();
      resize();
      loading();
      if (!previous.fullscreen) {
        try { win.setFullScreen(true); }
        catch { show(); }
      }
      void guest.loadURL(url).catch(e => { if (e.code !== "ERR_ABORTED") failure(); });
    } catch (error) {
      finish();
      throw error;
    }
  }
  return {
    start,
    action(id, command) {
      if (current && id === current.id) return current.command(command);
    },
    close:() => current?.finish(),
    interceptClose() {
      if (!current || quitting()) return false;
      current.show(true);
      return true;
    },
    playing:() => current?.playing() ? current.slug : null,
  };
}

module.exports = { createBrowserGames, partitionFor, allowedDestination };
