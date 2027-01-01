"use strict";
const path = require("node:path");
const fs = require("node:fs");
const buttons = require("./buttons");
const page = path.resolve(__dirname, "../../../renderer/library-owned/voice/index.html");
const base = require("node:url").pathToFileURL(page).href;

function createPartyVoice(
  { app, BrowserWindow, WebContentsView, session, powerMonitor, desktopCapturer, dialog },
  request,
  centerButton = () => 0,
) {
  const helper = path.join(
    app.isPackaged ? process.resourcesPath : path.resolve(__dirname, "../../../resources"),
    "scripts",
    "PlayBound.VoiceButtons.exe",
  );
  let current = null;
  async function open(party, window) {
    if (!window || window.isDestroyed() || !/^[a-f0-9]{24}$/.test(party)) throw Error("Invalid party");
    const previous = current;
    if (previous) {
      if (previous.party === party) return previous.expand();
      const result = await dialog.showMessageBox(window, {
        type: "question",
        message: "Leave the current call and join this one?",
        buttons: ["Stay", "Switch call"],
        cancelId: 0,
      });
      if (current !== previous || result.response !== 1) return;
      previous.close();
    }
    const file = path.join(app.getPath("userData"), "voice-controls.json");
    const isolated = session.fromPartition("party-voice-" + require("node:crypto").randomUUID(), {
      cache: false,
    });
    const view = new WebContentsView({
      webPreferences: {
        additionalArguments: ["--playbound-party=" + party],
        session: isolated,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        preload: path.join(__dirname, "callPreload.js"),
        backgroundThrottling: false,
        webSecurity: true,
        devTools: false,
      },
    });
    const wc = view.webContents;
    const state = (current = { party, connected: false, close, expand });
    let compact = false,
      sessionHandle,
      joining = false,
      disposed = false;
    function layout() {
      if (disposed || window.isDestroyed()) return;
      const [width, height] = window.getContentSize();
      const w = Math.max(1, Math.min(420, width - 24));
      const h = Math.max(1, Math.min(compact ? (w <= 365 ? 156 : 110) : 545, height - 50));
      view.setBounds({
        x: Math.max(0, width - w - 12),
        y: Math.max(0, height - h - 16),
        width: w,
        height: h,
      });
    }
    function expand() {
      compact = false;
      layout();
      wc.send("party-expand");
      wc.focus();
    }
    function call(action, body) {
      return request("/api/parties/" + party + "/media/" + action, {
        method: "POST",
        body,
        timeoutMs: 16000,
      });
    }
    function leave() {
      const session = sessionHandle;
      sessionHandle = null;
      if (session) void call("leave", { session }).catch(() => {});
    }
    function close() {
      if (disposed) return;
      disposed = true;
      if (current === state) current = null;
      leave();
      window.removeListener("resize", layout);
      window.removeListener("closed", close);
      window.webContents.removeListener("render-process-gone", close);
      window.webContents.removeListener("did-start-navigation", navigating);
      if (!window.isDestroyed()) {
        window.contentView.removeChildView(view);
        if (!window.webContents.isDestroyed()) window.webContents.send("party-call-active", false);
      }
      if (!wc.isDestroyed()) wc.close();
    }
    function navigating(_event, _url, inPlace, main) {
      if (main && !inPlace) close();
    }
    window.on("resize", layout);
    window.on("closed", close);
    window.webContents.on("render-process-gone", close);
    window.webContents.on("did-start-navigation", navigating);
    view.setBackgroundColor("#16171e");
    window.contentView.addChildView(view);
    window.webContents.send("party-call-active", true);
    layout();
    const trusted = (frame) =>
      current === state && !wc.isDestroyed() && frame && frame === wc.mainFrame && frame.url === base;
    let settings = buttons.load(file),
      stop = () => {},
      picker = null,
      allowMic = false;
    const suspended = new Set();
    const emit = (kind) => {
      if (state.connected && !wc.isDestroyed()) wc.send("party-button", kind);
    };
    function pause() {
      stop();
      stop = () => {};
      emit("release");
    }
    function resume() {
      pause();
      if (!suspended.size && !picker && state.connected && current === state)
        stop = buttons.monitor(helper, settings, emit);
    }
    const suspend = (reason) => () => {
      suspended.add(reason);
      pause();
      emit("silence");
    };
    const unlock = (reason) => () => {
      suspended.delete(reason);
      resume();
    };
    const hooks = [
      ["suspend", suspend("sleep")],
      ["lock-screen", suspend("lock")],
      ["resume", unlock("sleep")],
      ["unlock-screen", unlock("lock")],
    ];
    for (const [event, fn] of hooks) powerMonitor.on(event, fn);
    function disconnect() {
      pause();
      state.connected = false;
      picker?.destroy();
    }
    wc.once("destroyed", () => {
      close();
      disconnect();
      if (current === state) current = null;
      for (const [event, fn] of hooks) powerMonitor.removeListener(event, fn);
      isolated.setDisplayMediaRequestHandler(null);
      isolated.setPermissionRequestHandler(null);
      isolated.setPermissionCheckHandler(null);
    });
    wc.setWindowOpenHandler(() => ({ action: "deny" }));
    for (const event of ["will-navigate", "will-redirect", "will-attach-webview"])
      wc.on(event, (e) => e.preventDefault());
    wc.on("render-process-gone", close);
    wc.on("unresponsive", () => {
      close();
    });
    wc.on("before-input-event", (e, input) => {
      if (input.key === "F5" || (input.control && input.code === "KeyR")) e.preventDefault();
    });

    // A separate local dialog owns both hardware binding and the display list.
    // The call view never sees other windows, thumbnails or raw key events.
    function pick(model, action) {
      if (picker || !state.connected || (!window.isFocused() && !wc.isFocused()))
        return Promise.resolve(null);
      pause();
      return new Promise((resolve) => {
        const child = (picker = new BrowserWindow({
          parent: window,
          modal: true,
          width: action ? 490 : 680,
          height: action ? 336 : 560,
          resizable: !action,
          show: false,
          backgroundColor: "#101521",
          autoHideMenuBar: true,
          webPreferences: {
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            devTools: false,
            preload: path.join(__dirname, "pickerPreload.js"),
          },
        }));
        child.removeMenu();
        let chosen = null,
          stopPad = () => {},
          timeout;
        const choose = (value) => {
          if (!child.isFocused() || !Number.isInteger(value)) return;
          if (action && value && value === centerButton()) {
            child.webContents.send("voice-picker:conflict", "center");
            return;
          }
          if (action ? !buttons.change(settings, action, value) : !model.sources[value]) return;
          chosen = value;
          child.destroy();
        };
        child.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
        child.webContents.on("will-navigate", (e) => e.preventDefault());
        child.webContents.ipc.handle("voice-picker:init", () => model);
        child.webContents.ipc.on("voice-picker:choose", (_e, value) => choose(value));
        child.on("closed", () => {
          clearTimeout(timeout);
          stopPad();
          picker = null;
          resolve(chosen);
          if (!action) resume();
        });
        child.on("ready-to-show", () => {
          child.show();
          if (action) {
            timeout = setTimeout(() => child.destroy(), 15000);
            child.on("blur", () => {
              if (!child.isDestroyed()) child.close();
            });
            stopPad = buttons.reader(
              helper,
              ["pad"],
              (value) => {
                if (value >= 256 && model.used.includes(value)) {
                  child.webContents.send("voice-picker:conflict");
                } else if (value >= 256) choose(value);
              },
              () => {},
            );
          }
        });
        child.loadFile(path.join(__dirname, "picker.html")).catch(() => child.destroy());
      });
    }

    async function micPermission() {
      if (allowMic) return true;
      const { response } = await dialog.showMessageBox(window, {
        type: "question",
        message: "Use your microphone for PlayBound voice?",
        detail: "Only this call can use it. You can mute or leave at any time.",
        buttons: ["Allow", "Cancel"],
        cancelId: 1,
      });
      return (allowMic = response === 0 && current === state);
    }
    isolated.setPermissionCheckHandler(
      (owner, type, _requestingOrigin, details) =>
        owner === wc &&
        trusted(wc.mainFrame) &&
        (type === "display-capture" || (type === "media" && details.mediaType === "audio" && allowMic)),
    );
    isolated.setPermissionRequestHandler((owner, type, done, details) => {
      if (owner !== wc || !trusted(wc.mainFrame) || !state.connected) return done(false);
      // Electron 33 asks for media with an empty list before the separate display picker.
      if (details.isMainFrame === false) return done(false);
      if (type === "display-capture" || (type === "media" && details.mediaTypes?.length === 0))
        return done(true);
      if (type !== "media" || details.mediaTypes?.length !== 1 || details.mediaTypes[0] !== "audio")
        return done(false);
      void micPermission().then(
        (ok) => done(ok && state.connected),
        () => done(false),
      );
    });
    isolated.setDisplayMediaRequestHandler(async (request, done) => {
      let source;
      try {
        if (trusted(request.frame) && state.connected && request.videoRequested && request.userGesture) {
          const list = (
            await desktopCapturer.getSources({
              types: ["screen", "window"],
              thumbnailSize: { width: 280, height: 156 },
            })
          ).filter((s) => s.id !== window.getMediaSourceId());
          if (!list.length) throw Error("No displays available");
          const index = await pick({
            sources: list.map((s) => ({ name: s.name, image: s.thumbnail.toDataURL() })),
          });
          if (index !== null && state.connected && trusted(request.frame)) source = list[index];
        }
      } catch {
        /* No automatic capture if a picker or source fails. */
      }
      // Electron 33 rejects with a synchronous TypeError on cancelled video requests.
      try {
        done(source ? { video: source } : {});
      } catch (err) {
        if (source) console.warn("Voice capture unavailable", err.name);
      }
    });
    wc.ipc.handle("party-call", async (event, action, enabled) => {
      if (!trusted(event.senderFrame)) throw Error("Invalid call frame");
      try {
        if (action === "connect" && !joining && !sessionHandle) {
          joining = true;
          try {
            const grant = await call("connect", {});
            if (grant.error) return { error: grant.error };
            if (!grant.session) throw Error("Missing call");
            sessionHandle = grant.session;
            if (process.platform !== "win32") state.connected = true;
            if (disposed || current !== state) {
              leave();
              throw Error("Call closed");
            }
            // Never give the child the launcher credential or the control handle.
            return {
              token: grant.token,
              url: grant.url,
              session: "local",
              project: "PlayBound",
              tier: grant.tier,
              camera: false,
            };
          } finally {
            joining = false;
          }
        }
        if (action === "share" && sessionHandle && typeof enabled === "boolean")
          return await call("share", { session: sessionHandle, enabled });
        if (action === "leave") {
          leave();
          return { ok: true };
        }
      } catch {
        return { error: "Could not reach party voice. Try again." };
      }
      return { error: "Call unavailable." };
    });
    wc.ipc.on("party-view", (event, action) => {
      if (!trusted(event.senderFrame)) return;
      if (action === "close") return close();
      if (action === "retry") {
        close();
        void open(party, window).catch(() => {});
      } else if (action === "collapse" || action === "expand") {
        compact = action === "collapse";
        layout();
        if (compact) window.webContents.focus();
      }
    });
    let changing = false;
    wc.ipc.handle("party-controls", async (event, action, value) => {
      if (!trusted(event.senderFrame)) throw Error("Invalid call window");
      if (action === "end") {
        disconnect();
        return;
      }
      if (changing) throw Error("Finish the current change first.");
      changing = true;
      try {
        let next = settings;
        if (action === "start") {
          if (state.connected) throw Error("Already connected");
          state.connected = true;
        } else if (!state.connected) throw Error("Call ended");
        else if (action === "bind" && buttons.actions.includes(value)) {
          const code = await pick(
            {
              title: { talk: "push to talk", mute: "mute", deafen: "deafen" }[value],
              current: buttons.labels[settings[value]],
              labels: buttons.labels,
              used: buttons.actions.filter((a) => a !== value).map((a) => settings[a]),
              clearable: value !== "talk" && !!settings[value],
            },
            value,
          );
          if (code !== null) next = buttons.change(settings, value, code) || settings;
          if (value === "talk" && code !== null) next = { ...next, enabled: true };
        } else if (["enabled", "sounds"].includes(action) && typeof value === "boolean") {
          next = { ...settings, [action]: value };
        } else throw Error("Unknown voice setting");
        // Recheck both when enabling a previously disabled binding and after
        // permission prompts. The launcher may have changed while this view was open.
        const checkBinding = () => {
          if (next !== settings && (action === "bind" || (action === "enabled" && value)) &&
              buttons.conflictsWithCenter(next, centerButton()))
            throw Error("This button opens Control Center. Choose another button in voice controls or launcher settings.");
        };
        checkBinding();
        if (next.enabled && !allowMic && !(await micPermission())) next = { ...next, enabled: false };
        checkBinding();
        if (!state.connected || current !== state) throw Error("Call ended");
        if (next !== settings) {
          fs.writeFileSync(file, JSON.stringify(next));
          settings = next;
        }
        return buttons.describe(settings);
      } finally {
        changing = false;
        resume();
      }
    });
    try {
      await wc.loadURL(base);
    } catch {
      close();
      throw Error("Could not open party voice");
    }
  }
  return {
    open,
    active: () => !!current,
    expand: () => current?.expand(),
    close: () => current?.close(),
    reconcile: (party) => {
      if (current && party !== current.party) current.close();
    },
  };
}
module.exports = { createPartyVoice };
