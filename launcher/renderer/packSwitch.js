import { cacheInvalidate, setStatus } from "./shared.js";

export function bindPackSwitch(button, mod) {
  if (!button) return;
  // Mod detail has a nested base game. Catalog cards carry its slug directly.
  const baseGameSlug = mod.baseGameSlug || mod.baseGame?.slug;
  button.type = "button";
  button.setAttribute("role", "switch");
  button.classList.add("pb-pack-switch");
  function render() {
    button.classList.toggle("btn-primary", !!mod.packEnabled);
    button.classList.toggle("btn-secondary", !mod.packEnabled);
    button.textContent = mod.packMixed ? "Repair" : mod.packEnabled ? "On" : "Off";
    button.setAttribute("aria-checked", String(!!mod.packEnabled));
    button.setAttribute("aria-label", mod.title || mod.slug);
    button.title = "Turn " + (mod.packEnabled ? "off" : "on") + " for the next game launch";
  }
  render();
  button.dataset.packSlug = mod.slug;
  button.addEventListener("pack-state", event => {
    Object.assign(mod, event.detail);
    render();
  });
  button.addEventListener("click", async event => {
    event.stopPropagation();
    if (mod.managedEdition && mod.packEnabled && !window.confirm(
      "Turn off " + (mod.title || mod.slug) + "? Saves that use this content may stop loading. " +
      "Back up your saves and follow the author's in-game removal steps first. The download will stay installed."
    )) return;
    const peers = Array.from(document.querySelectorAll(".pb-pack-switch")).filter(
      el => el.dataset.packSlug === mod.slug);
    peers.forEach(el => { el.disabled = true; });
    button.textContent = "Checking…";
    try {
      const next = mod.managedEdition
        ? await window.playbound.setOpenMwPack(baseGameSlug,mod.managedEdition,mod.slug,!mod.packEnabled)
        : await window.playbound.setPackEnabled(mod.slug, !mod.packEnabled);
      peers.forEach(el => el.dispatchEvent(new CustomEvent("pack-state", { detail: next })));
      cacheInvalidate("installedMods");
      cacheInvalidate("game:" + baseGameSlug);
      cacheInvalidate("mod:" + mod.slug);
      setStatus((mod.title || mod.slug) + (next.packEnabled ? " enabled" : " disabled") + " for the next launch.");
    } catch (error) {
      setStatus(error.message || String(error), true);
    } finally {
      peers.forEach(el => { el.disabled = false; });
      render();
    }
  });
}
