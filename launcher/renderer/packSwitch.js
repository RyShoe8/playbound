import { cacheInvalidate, setStatus } from "./shared.js";

export function bindPackSwitch(button, mod) {
  if (!button) return;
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
  button.addEventListener("click", async event => {
    event.stopPropagation();
    button.disabled = true;
    button.textContent = "Checking…";
    try {
      const next = await window.playbound.setPackEnabled(mod.slug, !mod.packEnabled);
      Object.assign(mod, next);
      cacheInvalidate("installedMods");
      cacheInvalidate("game:star-wars-jedi-knight-ii");
      cacheInvalidate("mod:" + mod.slug);
      setStatus((mod.title || mod.slug) + (next.packEnabled ? " enabled" : " disabled") + " for the next launch.");
    } catch (error) {
      setStatus(error.message || String(error), true);
    } finally {
      button.disabled = false;
      render();
    }
  });
}
