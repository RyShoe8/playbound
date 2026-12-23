/**
 * Settings › This PC: the programs PlayBound uses that somebody else made.
 *
 * What is installed and what each button does is decided in
 * services/bundledSoftware.js. This draws it.
 */

import { promptIcon, openOfficialSite } from "./installPrompt.js";
import { escapeHtml, setStatus } from "./shared.js";

const ACTIONS = {
  install: { label: "Install", busy: "Installing…", style: "btn-primary", done: "Installed." },
  reinstall: { label: "Reinstall", busy: "Reinstalling…", style: "btn-secondary", done: "Reinstalled." },
  uninstall: { label: "Uninstall", busy: "Uninstalling…", style: "btn-danger", done: "Uninstalled." },
  check: { label: "Check status", busy: "Checking…", style: "btn-secondary" },
};

/*
 * Kept outside the view: Settings redraws itself on account events, and an
 * install in progress or a result just reported must survive that.
 */
const running = new Map();
const results = new Map();
let groups = null;
let root = null;

function badge(item) {
  if (!item.installed) return `<span class="sw-badge is-missing">Not installed</span>`;
  const label = item.builtin ? "Included" : item.system ? "On this PC" : "Installed";
  return `<span class="sw-badge">${label}${item.version ? ` · ${escapeHtml(item.version)}` : ""}</span>`;
}

function button(item, action) {
  const spec = ACTIONS[action];
  const active = running.get(item.id);
  return `<button type="button" class="${action === "install" && item.installed ? "btn-secondary" : spec.style} btn-sm" data-software="${escapeHtml(item.id)}" data-action="${action}"
    aria-label="${escapeHtml(`${spec.label}: ${item.name}`)}" ${active ? "disabled" : ""}>${active === action ? spec.busy : spec.label}</button>`;
}

function itemHtml(item) {
  const result = results.get(item.id);
  const status = running.has(item.id)
    ? `<p class="sw-result">${ACTIONS[running.get(item.id)].busy}</p>`
    : result
      ? `<p class="sw-result ${result.ok ? "is-ok" : "is-bad"}">${promptIcon(result.ok ? "check" : "alert")}<span>${escapeHtml(result.message)}</span></p>`
      : "";
  return `
    <article class="sw-item" data-software-item="${escapeHtml(item.id)}">
      <div class="sw-icon">${promptIcon(item.icon)}</div>
      <div class="sw-body">
        <div class="sw-head"><h4>${escapeHtml(item.name)}</h4><span class="sw-role">${escapeHtml(item.role)}</span>${badge(item)}</div>
        <p>${escapeHtml(item.about)}</p>
        ${item.note ? `<p class="sw-note">${escapeHtml(item.note)}</p>` : ""}
        <p class="sw-meta">By ${escapeHtml(item.maker)} · ${escapeHtml(item.license)} ·
          <button type="button" class="sw-link" data-software-link="${escapeHtml(item.url)}">${escapeHtml(item.urlLabel)}</button></p>
        <div role="status">${status}</div>
      </div>
      <div class="sw-actions">
        ${item.canCheck ? button(item, "check") : ""}
        ${item.installUrl ? `<button type="button" class="btn-primary btn-sm" data-software-link="${escapeHtml(item.installUrl)}">Get ${escapeHtml(item.name)}</button>` : ""}
        ${item.actions.map((action) => button(item, action)).join("")}
      </div>
    </article>`;
}

function paint() {
  if (!root?.isConnected) return;
  const body = root.querySelector("[data-software-body]");
  if (!groups) {
    body.innerHTML = `<p class="settings-hint">Looking at what's installed…</p>`;
    return;
  }
  const focused = document.activeElement?.closest?.("[data-software][data-action]")?.dataset;
  body.innerHTML = groups
    .filter((group) => group.items.length)
    .map((group) => `<section><h3 class="sw-group">${escapeHtml(group.title)}</h3><div class="sw-list">${group.items.map(itemHtml).join("")}</div></section>`)
    .join("");
  const all = root.querySelector("[data-software-check-all]");
  all.disabled = running.size > 0;
  // Redrawing replaces the button that was pressed; keep the keyboard on it.
  if (focused) body.querySelector(`[data-software="${focused.software}"][data-action="${focused.action}"]:not(:disabled)`)?.focus();
}

async function refresh() {
  try {
    groups = await window.playbound.listBundledSoftware();
  } catch (error) {
    if (!groups && root?.isConnected) {
      root.querySelector("[data-software-body]").innerHTML =
        `<p class="settings-hint">Couldn't read what's installed. ${escapeHtml(error?.message || "")}</p>`;
    }
    return;
  }
  paint();
}

async function act(id, action) {
  if (running.has(id)) return;
  running.set(id, action);
  results.delete(id);
  paint();
  let result;
  try {
    result = await window.playbound.bundledSoftwareAction(id, action);
  } catch (error) {
    result = { ok: false, error: error?.message || "That didn't work. Try again." };
  }
  running.delete(id);
  if (!result.cancelled) {
    results.set(id, { ok: result.ok, message: result.message || result.error || ACTIONS[action].done });
    if (!result.ok && action !== "check") setStatus(result.error, true);
  }
  if (action === "check") paint();
  else await refresh();
}

async function checkAll() {
  const items = (groups || []).flatMap((group) => group.items).filter((item) => item.canCheck);
  await Promise.all(items.map((item) => act(item.id, "check")));
  const bad = items.filter((item) => results.get(item.id)?.ok === false).length;
  setStatus(bad ? `${bad} of ${items.length} programs need attention.` : `All ${items.length} installed programs are working.`, bad > 0);
}

export const SOFTWARE_SECTION_HTML = `
  <div class="settings-group sw-section" data-preference="device" id="set-software">
    <div class="sw-section-head">
      <div>
        <h2 class="settings-label">Software PlayBound uses</h2>
        <p class="settings-hint">These programs come from other projects and help your games run. PlayBound installs most of them only when a game needs one.</p>
      </div>
      <button type="button" class="btn-secondary btn-sm" data-software-check-all disabled>Check everything</button>
    </div>
    <div data-software-body></div>
  </div>`;

export function mountBundledSoftware(element) {
  root = element;
  root.addEventListener("click", (event) => {
    const link = event.target.closest("[data-software-link]");
    if (link) return openOfficialSite(link.dataset.softwareLink);
    if (event.target.closest("[data-software-check-all]")) return void checkAll();
    const pressed = event.target.closest("[data-software][data-action]");
    if (pressed) void act(pressed.dataset.software, pressed.dataset.action);
  });
  paint();
  void refresh();
}
