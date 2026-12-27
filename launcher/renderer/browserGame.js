import {quietTrailers} from "./hlsVideo.js";
import {api, state, views, markViewDirty, setStatus} from "./shared.js";
import {uiIcon} from "./uiIcons.js";

export function bindBrowserPlay(button, slug) {
  button.onclick = async event => {
    event.stopPropagation();
    // A disabled button loses focus before we can save the return target.
    if (button.hasAttribute("aria-busy")) return;
    button.setAttribute("aria-busy", "true");
    try {
      await window.playbound.browserGame("start", slug);
    } catch (error) {
      setStatus(error.message || String(error), true);
    } finally {
      button.removeAttribute("aria-busy");
    }
  };
}

// The game lives in a separate, untrusted WebContentsView. Only the
// launcher draws this bar, including the title and close confirmation.
export function wireBrowserGames() {
  let active;
  window.playbound.onBrowserGame?.(message => {
    if (message.state === "closed") {
      if (active?.id !== message.id) return;
      active.dispose();
      active = null;
      void window.playbound.getRecentlyPlayed().then(rows => {
        state.recentCache = rows;
        if (state.currentView === "home") api.paintHomeGrids?.(state.catalogCache, rows);
        else markViewDirty(views.home);
      }).catch(() => {});
      return;
    }
    if (active && active.id !== message.id) active.dispose();
    if (active?.id !== message.id) active = createFrame(message);
    active.render(message);
  });
}

function createFrame({id, title, pad, gameMenuButton, gameMenuHold}) {
  const dialog = document.createElement("dialog");
  dialog.className = "browser-game";
  dialog.setAttribute("aria-label", "Game controls");
  const bar = document.createElement("div");
  bar.className = "browser-game-bar";
  const notice = document.createElement("div");
  notice.className = "browser-game-notice";
  notice.setAttribute("role", "status");
  dialog.append(bar, notice);
  const origin = document.activeElement;
  const content = document.getElementById("content");
  const top = content.scrollTop;
  let current, layer;
  const command = name => void window.playbound.browserGame(name, id).catch(() => {
    notice.textContent = "Couldn’t complete that action. Try again or close the game.";
    notice.hidden = false;
  });
  function action(key, text, run, style = "btn-secondary") {
    const b = document.createElement("button");
    b.type = "button";
    b.className = style;
    b.dataset.gameAction = key;
    b.textContent = text;
    b.onclick = run || (() => command(key));
    bar.append(b);
    return b;
  }
  function heading(text) {
    bar.replaceChildren();
    const label = document.createElement("strong");
    label.textContent = text;
    bar.append(label);
  }
  function confirm(key, message, label) {
    layer = "confirm";
    heading(message);
    action("cancel", current.ready ? "Keep playing" : "Cancel", current.ready ? () => command("resume") : controls).focus();
    action(key, label, null, "btn-danger");
  }
  function more() {
    layer = "more";
    heading(title);
    action("back","Back", controls).focus();
    action("fullscreen", current.fullscreen ? "Windowed" : "Fullscreen");
    action("escape","Send Esc", null).disabled = !current.ready;
    action("retry", "Reload", () => confirm("retry","Reload and lose unsaved progress?", "Reload"));
    openBrowser();
  }
  function openBrowser() {
    action("browser","Open in browser", () => confirm("browser",
      "Leave this session? Saves and sign-in may not transfer.", "Open in browser"));
  }
  function signIn() {
    layer = "frame";
    heading("Google sign-in stays in your browser");
    const help = document.createElement("small");
    help.textContent = "To stay in PlayBound, choose email sign-in in the game if available.";
    bar.firstChild.append(help);
    action("resume", "Back to game", null, "btn-primary").focus();
    openBrowser();
  }
  function controls() {
    layer = "frame";
    heading(title);
    if (current.state === "error") {
      action("retry","Try again", null, "btn-primary").focus();
      openBrowser();
      action("close","Close game");
    } else {
      action("resume","Resume", null, "btn-primary").focus();
      action("more","More", more);
      action("leave","Close game", () => confirm("close","Leave this game? Unsaved progress may be lost.", "Close game"));
    }
  }
  function back() {
    if (layer === "more" || layer === "confirm") controls();
    else if (layer !== "frame") command("frame");
    else if (current.state !== "error") command("resume");
  }
  const stop = new AbortController();
  window.addEventListener("keydown", event => {
    if (!["Escape","F9","F10"].includes(event.key)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat && event.key === "Escape") back();
  }, {capture:true,signal:stop.signal});
  dialog.oncancel = event => { event.preventDefault(); back(); };
  dialog.addEventListener("pb-back", back);
  document.body.append(dialog);
  quietTrailers(true, dialog);
  dialog.showModal();
  document.body.classList.add("pb-browser-playing");
  return {
    id,
    dispose() {
      stop.abort();
      document.body.classList.remove("pb-browser-playing");
      dialog.close();
      dialog.remove();
      quietTrailers(false, dialog);
      if (origin?.isConnected) origin.focus({preventScroll:true});
      content.scrollTop = top;
    },
    render(message) {
      current = message;
      const mode = message.state;
      dialog.dataset.state = mode;
      bar.hidden = mode === "playing";
      notice.hidden = message.ready;
      notice.textContent = mode === "error" ? "The game couldn’t load. Check your connection or try your browser." : "Opening " + title + "…";
      if (["hint","playing","loading"].includes(mode)) {
        layer = "game";
        heading(title);
        const tip = document.createElement("span");
        tip.innerHTML = uiIcon("controllers");
        const shortcut = gameMenuButton === 8 ? "View / Create" : "Menu / Options";
        tip.append(pad ? `Esc or hold ${shortcut} for ${gameMenuHold/1000}s` : "Esc for game controls");
        bar.append(tip);
        action("frame","Game controls");
      } else if (mode === "signin") signIn();
      else if (mode === "confirm") confirm("close","Close this game and return to PlayBound?", "Close game");
      else if (layer !== "confirm" || mode === "error") controls();
    },
  };
}
