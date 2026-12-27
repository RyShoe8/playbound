import {api, state, cacheInvalidate, escapeHtml, setStatus} from "../shared.js";
import {addInstallPicker} from "../transfer.js";
import { mountEditionSetup } from "../editionSetup.js";
import {profile} from "../experience.js";

// Always resolve the edition against this device. Never substitute a different
// installation when a link points to an edition that has since been removed.
export function renderGameManager(container, game, catalog, requested, {playEdition, hasControls, bindRemotePlay}) {
  const {slug, title} = game;
  const installed = (game.installedEditions || []).filter(e => e.exe && !e.pending);
  if (!installed.length && game.installed) {
    installed.push({editionSlug:game.installedEditionSlug || "official", editionName:game.installedEditionName,
      dir:game.installedPath || game.dir, version:game.version});
  }
  const selected = installed.find(e => e.editionSlug === (requested || game.installedEditionSlug)) ||
    (!requested && installed[0]);
  const name = ed => ed.editionSlug === "official" ? "Base game" : ed.editionName || ed.editionSlug;
  const edition = selected?.editionSlug;
  const info = catalog.find(e => e.editionSlug === edition);
  const hasEditionMods = info && game.mods?.some(mod => mod.editionSlug === edition);
  const hasBaseMods = game.mods?.some(mod => !mod.editionSlug);
  const view = tab => {
    if (info && (tab === "install" || tab === "guides" || (tab === "mods" && hasEditionMods))) {
      state.editionDetailActiveTab = tab;
      return api.navigateTo("editionDetail",{gameSlug:slug,editionSlug:edition,force:true});
    }
    return api.navigateTo("gameDetail",{slug,tab,force:true});
  };
  const manage = editionSlug => api.navigateTo("gameDetail",{slug,manage:true,editionSlug,replace:true});
  const esc = s => escapeHtml(String(s || ""));
  const picker = installed.map(ed => `<button class="gm-btn" data-edition="${esc(ed.editionSlug)}"
    aria-current="${ed === selected}">${esc(name(ed))}</button>`).join("");
  container.innerHTML = `<section class="pb-manage" aria-label="Manage game">
    <button class="gm-back">← Game overview</button>
    <div class="gm-title">
      ${game.coverImage ? `<img alt="" src="${esc(game.coverImage)}">` : ""}
      <div><small>Manage game</small><h1 tabindex="-1">${esc(title)}</h1>
      ${selected ? `<p><b>Installed</b>${esc(name(selected))}${selected.version ? " · "+esc(selected.version) : ""}</p>` : ""}</div>
      ${selected ? '<button class="gm-btn gm-play">Play</button>' : ""}
    </div>
    ${selected ? `<div class="gm-grid">
      <div class="gm-stack">
        <section class="gm-card" data-setup hidden></section>
        <section class="gm-card"><h2>Launch &amp; performance</h2>
          <div data-profile><p role="status">Loading settings…</p></div>
        </section>
        <section class="gm-card"><details data-saves><summary>Saves &amp; cloud storage</summary>
          <div class="pb-detail-saves"></div></details></section>
      </div>
      <div class="gm-stack">
        ${installed.length > 1 ? `<section class="gm-card"><h2>Installed editions</h2><div class="gm-list">${picker}</div></section>` : ""}
        <section class="gm-card"><h2>Installation</h2>
          ${selected.dir ? `<p class="gm-path">${esc(selected.dir)}</p>` : ""}
          <div class="gm-actions">
            ${selected.dir ? '<button class="gm-btn" id="act-folder">Open folder</button>' : ""}
            ${state.accountState.connected ? '<button class="gm-btn" id="act-play-remote">Play remotely</button>' : ""}
          </div>
        </section>
        <section class="gm-card"><h2>Game tools</h2><div class="gm-list">
          ${hasControls ? '<button class="gm-btn" data-jump="controls">Controls</button>' : ""}
          ${catalog.length ? '<button class="gm-btn" data-jump="editions">Browse editions</button>' : ""}
          ${hasEditionMods || hasBaseMods ? '<button class="gm-btn" data-jump="mods">Manage mods</button>' : ""}
          <button class="gm-btn" data-jump="install">Installation guide</button>
          <button class="gm-btn" data-jump="guides">Guides</button>
        </div></section>
        <details class="gm-remove"><summary>Uninstall from this device</summary>
          <p>Check your saves before removing ${esc(name(selected))} from this device.</p>
          <button class="gm-btn" id="act-uninstall">Uninstall</button>
        </details>
      </div>
    </div>` : `<div class="gm-card"><h2>This edition isn’t installed here</h2><div class="gm-list">${picker}</div></div>`}
  </section>`;
  const root = container.querySelector(".pb-manage");
  root.querySelector("h1").focus({preventScroll:true});
  root.querySelector(".gm-back").onclick = () => view("overview");
  const art = root.querySelector("img");
  if (art) art.onerror = () => art.remove();
  for (const button of root.querySelectorAll("[data-edition]")) {
    button.onclick = () => { if (button.getAttribute("aria-current") !== "true") manage(button.dataset.edition); };
  }
  if (!selected) return;
  mountEditionSetup(root.querySelector("[data-setup]"),game,catalog,edition);
  root.querySelector(".gm-play").onclick = () => playEdition(slug,edition,{...info,...selected,gameTitle:title},game);
  for (const button of root.querySelectorAll("[data-jump]")) button.onclick = () => view(button.dataset.jump);
  root.querySelector("#act-folder")?.addEventListener("click", () => window.playbound.openFolder(selected.dir));
  bindRemotePlay(game,slug,edition);
  addInstallPicker(root.querySelector(".gm-actions"),slug,edition === "official" ? undefined : edition,title+" · "+name(selected),"gm-btn");
  const host = root.querySelector("[data-profile]");
  void profile({...game,version:selected.version},{installedRecord:selected,catalogRecord:info},host)
    .catch(error => { host.textContent = error.message || "Launch settings unavailable."; });
  const saves = root.querySelector("[data-saves]");
  saves.ontoggle = async () => {
    const panel = saves.querySelector(".pb-detail-saves");
    if (!saves.open || panel.hasChildNodes()) return;
    try {
      const {toggleSavesPanel} = await import("./library.js");
      if (panel.isConnected && !panel.hasChildNodes()) await toggleSavesPanel(panel,game,edition);
    } catch (error) { panel.textContent = error.message || "Save history unavailable."; }
  };
  root.querySelector("#act-uninstall").onclick = async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const result = await window.playbound.uninstall(slug,edition);
      if (result?.status === "cancelled") return;
      for (const key of ["game:"+slug,"editions:"+slug,"installed"]) cacheInvalidate(key);
      if (result?.warning || result?.status === "incomplete") setStatus(result.warning || "Uninstall incomplete.",true);
      else setStatus("Uninstalled "+title+" · "+name(selected));
      if (root.isConnected && state.currentView === "gameDetail") await api.navigateTo("gameDetail",{slug,replace:true,force:true,tab:"overview"});
    } catch (error) { setStatus(error.message || "Could not uninstall.",true); }
    finally { button.disabled = false; }
  };
}
