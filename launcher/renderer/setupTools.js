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
      : `<label class="pb-setup-toggle" title="Install ${esc(c.name)}"><input type="checkbox" data-pb-pick="${esc(c.id)}" aria-label="Install ${esc(c.name)}"><span></span></label>`;
  return `
    <article class="pb-setup-card" data-pb-card="${esc(c.id)}">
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
      <details class="pb-setup-more">
        <summary>How ${esc(c.name)} works</summary>
        <ul class="pb-prompt-points">
          ${c.reasons.map((r) => `<li>${promptIcon("check", "pb-prompt-svg is-check")}<span>${esc(r)}</span></li>`).join("")}
        </ul>
      </details>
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


export function setupTools(container, info, busy, notify) {
  const pb = window.playbound;
  const go = container.querySelector("[data-pb-go]");
  const list = container.querySelector(".pb-setup-cards");
  let started = false;
  const selected = () => [...list.querySelectorAll("[data-pb-pick]:checked")];
  function update() {
    go.disabled = !selected().length;
    for (const el of list.querySelectorAll("[data-pb-card]")) {
      el.classList.toggle("is-selected", Boolean(el.querySelector(":checked")));
    }
  }
  list.addEventListener("change",update);
  list.addEventListener("click", event => {
    const link = event.target.closest("[data-pb-link]");
    if (link) openOfficialSite(link.dataset.pbLink);
  });
  go.onclick = async () => {
    const picks = selected();
    if (!picks.length || go.disabled) return;
    busy(true);
    for (const pick of picks) {
      const id = pick.dataset.pbPick;
      const status = list.querySelector('[data-pb-status="'+id+'"]');
      status.className = "pb-setup-status";
      status.innerHTML = '<span class="pb-spinner"></span> Installing… Approve the system prompt if asked.';
      let result;
      try {
        result = id==="vigem" ? await pb.installVigem({confirmed:true}) : await pb.installNetBird();
      } catch (err) { result = {error:err.message}; }
      if (result?.ok) {
        const badge=document.createElement("span");
        badge.className="pb-setup-installed";
        badge.textContent="Installed";
        pick.closest("label").replaceWith(badge);
        status.textContent="Ready";
        status.classList.add("is-ok");
      } else {
        status.textContent=result?.error || "Setup didn’t finish. Try again here or when you need it.";
        status.classList.add("is-error");
      }
    }
    busy(false);
    update();
    notify();
    container.querySelector("[data-tools-back]").focus();
  };
  return async () => {
    if (started) return;
    started = true;
    const rows = await Promise.all(info.components.map(async c => {
      try {
        const probe=await (c.id==="vigem" ? pb.getVigemStatus() : pb.getNetBirdStatus());
        return {...c,installed:!!probe?.installed};
      } catch { return c; }
    }));
    if (!container.isConnected) return;
    list.innerHTML=rows.map(c=>cardHtml(c,info.os)).join("");
    go.hidden=!list.querySelector("[data-pb-pick]");
    update();
  };
}
