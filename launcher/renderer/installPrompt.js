/**
 * PlayBound-styled prompts for install, setup and launch questions.
 *
 * The main process asks through services/brandedPrompt.js; renderer code can
 * call brandedConfirm() directly in place of window.confirm(). Both draw the
 * same sheet: brand eyebrow, title, explanation, an optional component card
 * that names who makes a third-party program and links to its official site,
 * and the action buttons.
 *
 * Questions queue rather than stack, so two installs needing a runtime at
 * once ask one after the other instead of hiding each other.
 */

import { uiIcon } from "./uiIcons.js";

/** Names the main process uses for an icon, mapped to the shared artwork. */
const ICONS = {
  controller: "games", runtime: "terminal", shield: "shieldCheck", disk: "hardDrive",
  alert: "triangleAlert", link: "externalLink", phone: "smartphone", party: "friends",
  network: "network", trash: "trash", download: "download", check: "check",
  keyboard: "keyboard", plane: "plane", wheel: "wheel", touch: "touch",
};

export function promptIcon(name, cls = "pb-prompt-svg") {
  return uiIcon(ICONS[name] || ICONS.shield, cls);
}

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Paragraphs from plain text: blank lines split, single newlines break. */
function paragraphs(text) {
  return String(text || "")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

export function openOfficialSite(url) {
  if (!/^https:\/\//i.test(String(url || ""))) return;
  void window.playbound?.openExternal?.(url, { skipUtm: true });
}

/** The card that says what a third-party program is and where it comes from. */
export function componentCardHtml(c, { compact = false } = {}) {
  if (!c || !c.name) return "";
  const license = c.license ? (/open source/i.test(c.license) ? "Open source" : c.license) : "";
  const meta = [c.maker && `by ${esc(c.maker)}`, esc(license)].filter(Boolean).join(" · ");
  return `
    <div class="pb-component${compact ? " is-compact" : ""}">
      <div class="pb-component-icon">${promptIcon(c.icon || "shield")}</div>
      <div class="pb-component-text">
        <div class="pb-component-name">${esc(c.name)}${c.role ? `<span class="pb-component-role">${esc(c.role)}</span>` : ""}</div>
        ${meta ? `<div class="pb-component-meta" title="${esc(c.license || "")}">${meta}</div>` : ""}
      </div>
      ${c.url ? `<button type="button" class="pb-component-link" data-pb-link="${esc(c.url)}" title="Open ${esc(c.urlLabel || c.url)} in your browser">
        ${esc(c.urlLabel || "Official site")} ${promptIcon("link", "pb-prompt-svg is-inline")}
      </button>` : ""}
    </div>`;
}

let queue = Promise.resolve();

function render(spec) {
  return new Promise((resolve) => {
    const previousFocus = document.activeElement;
    const root = document.createElement("div");
    root.className = `pb-prompt-overlay tone-${esc(spec.tone || "info")}`;
    root.setAttribute("role", spec.tone === "danger" || spec.tone === "warning" ? "alertdialog" : "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-labelledby", "pb-prompt-title");
    root.setAttribute("aria-describedby", "pb-prompt-body");
    const icon = spec.icon || (spec.component ? "download" : null) || (spec.tone === "danger" ? "trash" : spec.tone === "warning" ? "alert" : "shield");
    const points = (spec.points || []).length
      ? `<ul class="pb-prompt-points">${spec.points
          .map((p) => `<li>${promptIcon("check", "pb-prompt-svg is-check")}<span>${esc(p)}</span></li>`)
          .join("")}</ul>`
      : "";
    root.innerHTML = `
      <div class="pb-prompt-sheet">
        <div class="pb-prompt-glow" aria-hidden="true"></div>
        <img class="pb-prompt-wordmark" src="../assets/logo-on-dark.svg" alt="PlayBound">
        <header class="pb-prompt-head">
          <div class="pb-prompt-badge">${promptIcon(icon)}</div>
          <div>
            <div class="pb-prompt-eyebrow">${esc(spec.eyebrow || "PlayBound")}</div>
            <h2 id="pb-prompt-title" class="pb-prompt-title">${esc(spec.title)}</h2>
          </div>
        </header>
        <div id="pb-prompt-body" class="pb-prompt-body">${paragraphs(spec.body)}${points}</div>
        ${componentCardHtml(spec.component)}
        ${spec.checkbox ? `<label class="pb-prompt-check"><input type="checkbox" ${spec.checkbox.checked ? "checked" : ""}><span class="pb-prompt-check-box">${promptIcon("check", "pb-prompt-svg is-tick")}</span><span>${esc(spec.checkbox.label)}</span></label>` : ""}
        <footer class="pb-prompt-actions">
          ${spec.buttons
            .map((b, i) => ({ b, i }))
            // Cancel sits first (left) and the default action last, matching the
            // launcher's other forms and the reading order of the question.
            .sort((x, y) => (x.i === spec.cancelId ? -1 : y.i === spec.cancelId ? 1 : x.i === spec.defaultId ? 1 : y.i === spec.defaultId ? -1 : x.i - y.i))
            .map(({ b, i }) => `<button type="button" class="pb-btn pb-btn-${esc(b.style)}" data-pb-response="${i}">${esc(b.label)}</button>`)
            .join("")}
        </footer>
      </div>`;
    document.body.appendChild(root);
    requestAnimationFrame(() => root.classList.add("open"));

    const finish = (response) => {
      document.removeEventListener("keydown", onKey, true);
      const checkbox = root.querySelector(".pb-prompt-check input");
      root.classList.remove("open");
      root.classList.add("closing");
      setTimeout(() => root.remove(), 160);
      if (previousFocus?.isConnected) previousFocus.focus?.();
      resolve({ response, checkboxChecked: Boolean(checkbox?.checked) });
    };
    const onKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        finish(spec.cancelId);
      } else if (event.key === "Tab") {
        const focusable = [...root.querySelectorAll("button, input")];
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey, true);
    root.addEventListener("click", (event) => {
      const link = event.target.closest?.("[data-pb-link]");
      if (link) { openOfficialSite(link.dataset.pbLink); return; }
      const btn = event.target.closest?.("[data-pb-response]");
      if (btn) finish(Number(btn.dataset.pbResponse));
    });
    root.querySelector(`[data-pb-response="${spec.defaultId}"]`)?.focus();
  });
}

/**
 * The choice sheet: same brand frame as a prompt, with option cards instead of
 * a row of buttons. Use it for any "which way?" question (how to play, what to
 * install) so every chooser in the launcher looks and behaves the same.
 *
 * spec: { eyebrow, icon, tone, title, body, choices: [{ id, title, sub, tag,
 * tagBrand, icon, featured }], defaultChoice, footnote, cancelLabel, overlayId }
 * Resolves to the chosen id, or "cancel" (Cancel, Escape or a backdrop click).
 */
function renderChoice(spec) {
  return new Promise((resolve) => {
    const previousFocus = document.activeElement;
    const root = document.createElement("div");
    root.className = `pb-prompt-overlay pb-choice-overlay tone-${esc(spec.tone || "info")}`;
    if (spec.overlayId) root.id = spec.overlayId;
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-labelledby", "pb-choice-title");
    const choices = (spec.choices || []).filter((c) => c && c.id);
    root.innerHTML = `
      <div class="pb-prompt-sheet pb-choice-sheet">
        <div class="pb-prompt-glow" aria-hidden="true"></div>
        <img class="pb-prompt-wordmark" src="../assets/logo-on-dark.svg" alt="PlayBound">
        <header class="pb-prompt-head">
          <div class="pb-prompt-badge">${promptIcon(spec.icon || "controller")}</div>
          <div>
            <div class="pb-prompt-eyebrow">${esc(spec.eyebrow || "PlayBound")}</div>
            <h2 id="pb-choice-title" class="pb-prompt-title">${esc(spec.title)}</h2>
          </div>
        </header>
        ${spec.body ? `<div class="pb-prompt-body">${paragraphs(spec.body)}</div>` : ""}
        <div class="pb-choice-list" role="group" aria-labelledby="pb-choice-title">
          ${choices.map((c) => `
            <button type="button" class="pb-choice${c.featured ? " is-featured" : ""}" data-choice="${esc(c.id)}">
              <span class="pb-choice-icon">${promptIcon(c.icon || "controller")}</span>
              <span class="pb-choice-text">
                <span class="pb-choice-head">
                  <span class="pb-choice-title">${esc(c.title)}</span>
                  ${c.tag ? `<span class="pb-choice-tag${c.tagBrand ? " is-brand" : ""}">${esc(c.tag)}</span>` : ""}
                </span>
                ${c.sub ? `<span class="pb-choice-sub">${esc(c.sub)}</span>` : ""}
              </span>
              ${uiIcon("chevronRight", "pb-choice-chevron")}
            </button>`).join("")}
        </div>
        ${spec.footnote ? `<p class="pb-choice-footnote">${esc(spec.footnote)}</p>` : ""}
        <footer class="pb-prompt-actions">
          <button type="button" class="pb-btn pb-btn-ghost" data-choice="cancel">${esc(spec.cancelLabel || "Cancel")}</button>
        </footer>
      </div>`;
    document.body.appendChild(root);
    (globalThis.requestAnimationFrame || setTimeout)(() => root.classList.add("open"));

    const finish = (choice) => {
      document.removeEventListener("keydown", onKey, true);
      root.classList.remove("open");
      root.classList.add("closing");
      setTimeout(() => root.remove(), 160);
      if (previousFocus?.isConnected) previousFocus.focus?.();
      resolve(choice);
    };
    const onKey = (event) => {
      const cards = [...root.querySelectorAll(".pb-choice")];
      const at = cards.indexOf(document.activeElement);
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        finish("cancel");
      } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && cards.length) {
        // Arrow keys (and a pad's d-pad through the launcher's nav) move between options.
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        cards[(at + step + cards.length) % cards.length].focus();
      } else if (event.key === "Tab") {
        const focusable = [...root.querySelectorAll("button")];
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey, true);
    root.addEventListener("click", (event) => {
      if (event.target === root) { finish("cancel"); return; }
      const btn = event.target.closest?.("[data-choice]");
      if (btn) finish(btn.dataset.choice);
    });
    const preferred = choices.find((c) => c.id === spec.defaultChoice) ? spec.defaultChoice : choices[0]?.id;
    [...root.querySelectorAll(".pb-choice")].find((b) => b.dataset.choice === preferred)?.focus();
  });
}

/** Show a choice sheet; resolves to the chosen id or "cancel". Queued with prompts. */
export function showBrandedChoice(spec) {
  const next = queue.then(() => renderChoice(spec));
  queue = next.then(() => undefined, () => undefined);
  return next;
}

/** Show a prompt; resolves to { response, checkboxChecked }. */
export function showBrandedPrompt(spec) {
  const next = queue.then(() => render(spec));
  queue = next.then(() => undefined, () => undefined);
  return next;
}

/**
 * Drop-in for window.confirm() with PlayBound's styling.
 * @returns {Promise<boolean>}
 */
export async function brandedConfirm({
  title, body = "", confirmLabel = "Continue", cancelLabel = "Cancel",
  tone = "question", icon, eyebrow = "PlayBound",
}) {
  const { response } = await showBrandedPrompt({
    eyebrow, tone, icon, title, body, points: [], component: null, checkbox: null,
    buttons: [
      { label: confirmLabel, style: tone === "danger" ? "danger" : "primary" },
      { label: cancelLabel, style: "ghost" },
    ],
    defaultId: tone === "danger" ? 1 : 0,
    cancelId: 1,
  });
  return response === 0;
}

/** Answer prompts the main process asks. */
export function wireBrandedPrompts() {
  window.playbound?.onBrandedPrompt?.(async (spec) => {
    const result = await showBrandedPrompt(spec);
    void window.playbound.replyBrandedPrompt(spec.requestId, result);
  });
}
