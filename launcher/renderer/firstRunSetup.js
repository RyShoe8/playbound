/**
 * First-run setup: the optional programs PlayBound uses, explained.
 *
 * PlayBound Setup used to ask about these in a Windows message box mid-install
 * with two lines of text. This screen replaces it on Windows and macOS: one
 * card per program saying what it is, who makes it, why PlayBound wants it,
 * what it adds to the PC and where to read more on the project's own site.
 * Nothing installs until the player chooses to, and everything here can be
 * set up later from the party screen when it is first needed.
 */

import { promptIcon, openOfficialSite } from "./installPrompt.js";

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function cardHtml(c, os) {
  const manual = Boolean(c.installUrl);
  const control = c.installed
    ? `<span class="pb-setup-installed">Installed</span>`
    : manual
      ? ""
      : `<label class="pb-setup-toggle" title="Install ${esc(c.name)}"><input type="checkbox" data-pb-pick="${esc(c.id)}" checked aria-label="Install ${esc(c.name)}"><span></span></label>`;
  return `
    <article class="pb-setup-card${!c.installed && !manual ? " is-selected" : ""}" data-pb-card="${esc(c.id)}">
      <div class="pb-setup-card-head">
        <div class="pb-setup-card-icon">${promptIcon(c.icon)}</div>
        <div>
          <div class="pb-setup-card-role">${esc(c.role)}</div>
          <div class="pb-setup-card-name">${esc(c.name)}</div>
          <div class="pb-setup-card-meta" title="${esc(c.license)}">by ${esc(c.maker)} · Open source</div>
        </div>
        ${control}
      </div>
      <p class="pb-setup-card-summary">${esc(c.summary)}</p>
      <ul class="pb-prompt-points">
        ${c.reasons.map((r) => `<li>${promptIcon("check", "pb-prompt-svg is-check")}<span>${esc(r)}</span></li>`).join("")}
      </ul>
      <div class="pb-setup-card-foot">
        <span class="pb-setup-footprint">${esc(c.footprint)}</span>
        <div class="pb-setup-card-links">
          ${manual && !c.installed ? `<button type="button" class="pb-btn pb-btn-primary" data-pb-link="${esc(c.installUrl)}">${promptIcon("download", "pb-prompt-svg is-inline")} Get ${esc(c.name)} for ${os === "macos" ? "Mac" : "this PC"}</button>` : ""}
          <button type="button" class="pb-component-link" data-pb-link="${esc(c.url)}">Learn more at ${esc(c.urlLabel)} ${promptIcon("link", "pb-prompt-svg is-inline")}</button>
        </div>
      </div>
      <div class="pb-setup-status" data-pb-status="${esc(c.id)}" aria-live="polite"></div>
    </article>`;
}

function heroCopy(os, components) {
  if (os === "macos") {
    return "PlayBound uses NetBird, a free, open-source program, to play LAN and direct-connect games with friends over the internet. " +
      "Install it from NetBird's site whenever you like. You can skip this, and PlayBound will remind you the first time a party needs it.";
  }
  const two = components.length > 1;
  return `PlayBound uses ${two ? "two free, open-source programs" : "a free, open-source program"} for playing with friends and using controllers. ` +
    `${two ? "Both are" : "It is"} included with PlayBound, straight from ${two ? "their official releases" : "its official release"}. ` +
    "Choose what to set up now. You can skip this, and PlayBound will offer again the first time a game needs one.";
}

let open = false;

/**
 * Show the setup screen if main says this install has not seen it yet.
 * Resolves once the player continues.
 */
export async function maybeShowFirstRunSetup({ force = false } = {}) {
  if (open || !window.playbound?.getFirstRunSetup) return;
  let info;
  try {
    info = await window.playbound.getFirstRunSetup({ force });
  } catch {
    return;
  }
  if (!info?.show || !Array.isArray(info.components) || !info.components.length) return;
  open = true;
  const os = info.os;
  const previousFocus = document.activeElement;
  const root = document.createElement("div");
  root.className = "pb-setup-overlay";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-labelledby", "pb-setup-title");
  const anyAuto = info.components.some((c) => !c.installed && !c.installUrl);
  root.innerHTML = `
    <div class="pb-setup-grid" aria-hidden="true"></div>
    <div class="pb-setup-inner">
      <div class="pb-setup-top">
        <img class="pb-setup-logo" src="../assets/logo-on-dark.svg" alt="PlayBound">
        <span class="pb-setup-tagline">Discover. Play. Connect.</span>
      </div>
      <section class="pb-setup-hero">
        <div class="pb-setup-kicker">Finish setting up</div>
        <h1 id="pb-setup-title">Get ready to play together</h1>
        <p>${heroCopy(os, info.components)}</p>
      </section>
      <div class="pb-setup-cards">${info.components.map((c) => cardHtml(c, os)).join("")}</div>
      <div class="pb-setup-trust">${promptIcon("shield")}<span>${os === "macos" ? "NetBird's installer comes from NetBird itself, not PlayBound. PlayBound uses it only for party networking, and you can remove it any time from your Applications folder." : "These are the projects' own unmodified releases. PlayBound uses each one only for the feature named on its card, bundles nothing else with it, and you can remove it any time from Windows Settings › Apps."}</span></div>
    </div>
    <div class="pb-setup-bar">
      <div class="pb-setup-actions">
        <span class="pb-setup-later">Everything here is optional and can be removed later.</span>
        <div class="pb-setup-buttons">
          ${anyAuto
            ? `<button type="button" class="pb-btn pb-btn-ghost" data-pb-skip>Skip for now</button>
          <button type="button" class="pb-btn pb-btn-primary" data-pb-go>Install selected and continue</button>`
            : `<button type="button" class="pb-btn pb-btn-primary" data-pb-skip>Continue to PlayBound</button>`}
        </div>
      </div>
    </div>`;
  document.body.appendChild(root);
  requestAnimationFrame(() => root.classList.add("open"));
  root.querySelector(".pb-setup-actions .pb-btn-primary")?.focus({ preventScroll: true });

  return new Promise((resolve) => {
    let busy = false;
    let closed = false;
    const close = (outcome) => {
      if (closed) return;
      closed = true;
      open = false;
      void window.playbound.completeFirstRunSetup?.(outcome);
      root.classList.remove("open");
      root.classList.add("closing");
      setTimeout(() => root.remove(), 260);
      if (previousFocus?.isConnected) previousFocus.focus?.();
      resolve(outcome);
    };
    const setStatus = (id, html, cls = "") => {
      const el = root.querySelector(`[data-pb-status="${id}"]`);
      if (!el) return;
      el.className = `pb-setup-status ${cls}`;
      el.innerHTML = html;
    };
    root.addEventListener("change", (event) => {
      const pick = event.target.closest?.("[data-pb-pick]");
      if (pick) root.querySelector(`[data-pb-card="${pick.dataset.pbPick}"]`)?.classList.toggle("is-selected", pick.checked);
    });
    root.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (!busy) close("skipped");
      } else if (event.key === "Tab") {
        const controls = [...root.querySelectorAll("button:not(:disabled), input:not(:disabled)")];
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    });
    root.addEventListener("click", async (event) => {
      const link = event.target.closest?.("[data-pb-link]");
      if (link) { openOfficialSite(link.dataset.pbLink); return; }
      if (busy) return;
      if (event.target.closest?.("[data-pb-skip]")) { close("skipped"); return; }
      if (!event.target.closest?.("[data-pb-go]")) return;
      const picked = [...root.querySelectorAll("[data-pb-pick]:checked")].map((el) => el.dataset.pbPick);
      if (!picked.length) { close("skipped"); return; }
      busy = true;
      root.querySelectorAll("button, input").forEach((el) => { if (!el.matches("[data-pb-link]")) el.disabled = true; });
      const go = root.querySelector("[data-pb-go]");
      go.textContent = "Setting up…";
      let failed = 0;
      for (const id of picked) {
        setStatus(id, `<span class="pb-spinner"></span> Installing. Approve the ${os === "macos" ? "macOS" : "Windows"} prompt if it appears…`);
        let res;
        try {
          res = id === "vigem" ? await window.playbound.installVigem({ confirmed: true }) : await window.playbound.installNetBird();
        } catch (err) {
          res = { ok: false, error: err?.message };
        }
        if (res?.ok) setStatus(id, `${promptIcon("check", "pb-prompt-svg is-check")} Ready`, "is-ok");
        else { failed++; setStatus(id, esc(res?.error || "Couldn't install. PlayBound will offer again when it's needed."), "is-error"); }
      }
      busy = false;
      go.disabled = false;
      go.textContent = "Continue to PlayBound";
      go.removeAttribute("data-pb-go");
      go.setAttribute("data-pb-skip", "");
      const skip = root.querySelector(".pb-btn-ghost[data-pb-skip]");
      if (skip) skip.remove();
      if (!failed) setTimeout(() => { if (root.isConnected) close("installed"); }, 1400);
    });
  });
}
