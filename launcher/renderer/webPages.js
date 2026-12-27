import { api, refreshMultiPass, setStatus, state, views } from "./shared.js";
import { uiIcon } from "./uiIcons.js";
import { quietTrailers } from "./hlsVideo.js";
import { wireBrowserGames } from "./browserGame.js";

// Must match services/webPages.js, which refuses any other partition.
const PARTITION = "persist:playbound-web";
const site = () => state.accountState?.apiBase || "https://playbound.club";
const passUrl = () => site() + "/multi-pass";
const isPass = (url) => { try { const at = new URL(url); return at.origin === new URL(site()).origin && at.pathname === "/multi-pass"; } catch { return false; } };

/** A web page with its own loading and offline states. */
function mountPage(host, url, onChange = () => {}) {
  const page = document.createElement("webview");
  page.setAttribute("partition", PARTITION);
  page.setAttribute("allowpopups", "");
  page.setAttribute("src", url);
  const note = document.createElement("div");
  note.className = "web-page-note";
  note.setAttribute("role", "status");
  note.textContent = "Loading…";
  host.replaceChildren(page, note);
  page.addEventListener("dom-ready", () => { note.hidden = true; });
  page.addEventListener("did-start-loading", () => onChange(page));
  page.addEventListener("did-stop-loading", () => onChange(page));
  page.addEventListener("did-navigate", () => onChange(page));
  page.addEventListener("did-navigate-in-page", () => onChange(page));
  page.addEventListener("page-title-updated", () => onChange(page));
  page.addEventListener("did-fail-load", (event) => {
    // -3 is a page that was replaced by another one before it finished.
    if (!event.isMainFrame || event.errorCode === -3) return;
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "btn-secondary";
    retry.textContent = "Try again";
    retry.onclick = () => { note.hidden = true; void page.loadURL(event.validatedURL || url).catch(() => {}); };
    note.replaceChildren("This page couldn’t load. Check your connection and try again.", retry);
    note.hidden = false;
  });
  return page;
}

let passPage, passOwner;
export function renderMultiPassView() {
  const host = views.multiPass;
  passOwner = state.accountState?.userId;
  // Coming back keeps the plan someone was putting together.
  if (passPage?.isConnected) return;
  passPage = mountPage(host, passUrl(), (page) => {
    if (/[?&]checkout=success/.test(page.getURL())) setTimeout(refreshMultiPass, 4000);
  });
}
// Signing in or out changes whose pass the page shows.
document.addEventListener("pass-access", () => {
  if (!passPage?.isConnected || passOwner === state.accountState?.userId) return;
  passOwner = state.accountState?.userId;
  try { passPage.reload(); } catch { /* It has not loaded yet, so it will read the new account. */ }
});

let panel;
/** Any other page sits over the launcher, so closing it returns to the same place. */
export function openWebPage(url) {
  if (panel) return void panel.page.loadURL(url).catch(() => {});
  const dialog = document.createElement("dialog");
  dialog.className = "web-panel";
  dialog.setAttribute("aria-label", "Web page");
  dialog.innerHTML = `<header>
    <button type="button" data-web="back" aria-label="Back">${uiIcon("arrowLeft")}</button>
    <button type="button" data-web="reload" aria-label="Reload">${uiIcon("refresh")}</button>
    <p><strong></strong><span></span></p>
    <button type="button" class="btn-secondary btn-sm" data-web="browser">Open in browser</button>
    <button type="button" data-web="close" aria-label="Close">${uiIcon("x")}</button>
  </header><div class="web-panel-page"></div>`;
  document.body.append(dialog);
  const [title, address] = dialog.querySelectorAll("header p > *");
  const button = (name) => dialog.querySelector(`[data-web="${name}"]`);
  const page = mountPage(dialog.querySelector(".web-panel-page"), url, () => {
    let at;
    try { at = new URL(page.getURL()); } catch { return; }
    title.textContent = page.getTitle() || at.hostname;
    address.textContent = at.hostname;
    button("back").disabled = !page.canGoBack();
  });
  title.textContent = address.textContent = new URL(url).hostname;
  button("back").disabled = true;
  button("back").onclick = () => page.goBack();
  button("reload").onclick = () => page.reload();
  button("browser").onclick = () => void window.playbound.openExternal(page.getURL() || url, { skipUtm: true, browser: true });
  button("close").onclick = () => dialog.close();
  // The page is thrown away on close, which also ends any sound it was playing.
  dialog.addEventListener("close", () => {
    dialog.remove();
    panel = null;
    quietTrailers(false, dialog);
    void refreshMultiPass();
  });
  panel = { dialog, page };
  dialog.showModal();
  quietTrailers(true, dialog);
}

export function wireWebPages() {
  wireBrowserGames();
  window.playbound.onWebPage?.((message) => {
    if (message.type === "open") {
      if (!isPass(message.url)) return openWebPage(message.url);
      panel?.dialog.close();
      return void api.navigateTo("multiPass");
    }
    // The page needs an account first. It opens again after signing in.
    if (message.type === "close") return void panel?.dialog.close();
    if (message.type === "servers") {
      panel?.dialog.close();
      setStatus("Checking your plan. A new payment can take a minute to show.");
      return void api.navigateTo("myServers", { force: true });
    }
  });
}
api.renderMultiPassView = renderMultiPassView;
