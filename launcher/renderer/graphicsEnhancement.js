import { escapeHtml } from "./shared.js";

export async function mountGraphicsEnhancement(target, slug, editionSlug = null) {
  if (!target || !window.playbound.getGraphicsEnhancement) return;
  try {
    const current = await window.playbound.getGraphicsEnhancement(slug, editionSlug);
    if (!target.isConnected || (!current.recipe && !current.enabled)) return;
    const dxvk = current.recipe?.wrapper === "dxvk";
    const name = dxvk ? "DXVK" : "dgVoodoo";
    target.innerHTML = `<h2 class="detail-section-title">Graphics compatibility</h2>
      <p class="detail-prose">${escapeHtml(name)} translates older DirectX graphics for modern hardware.${dxvk ? " Requires a Vulkan-compatible graphics driver." : ""} Your existing game settings stay yours.</p>
      <p><a class="detail-sidebar-link-btn" href="${dxvk ? "https://github.com/doitsujin/dxvk" : "https://dege.freeweb.hu/dgVoodoo2/"}" target="_blank" rel="noopener noreferrer">About ${escapeHtml(name)} ↗</a></p>
      <button type="button" class="btn btn-secondary">${current.enabled ? "Disable enhancement" : "Enable enhancement"}</button>
      <p class="view-sub" role="status">${current.enabled ? "Enabled" : "Optional · off"}. Changes take effect the next time you play.</p>`;
    target.hidden = false;
    const button = target.querySelector("button");
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        const next = await window.playbound.setGraphicsEnhancement(slug, editionSlug, !current.enabled);
        current.enabled = next.enabled;
        button.textContent = current.enabled ? "Disable enhancement" : "Enable enhancement";
        target.querySelector('[role="status"]').textContent = `${current.enabled ? "Enabled" : "Disabled"}. Changes take effect the next time you play.`;
      } catch (error) {
        target.querySelector('[role="status"]').textContent = error.message || "Could not save the graphics setting.";
      } finally { button.disabled = false; }
    });
  } catch { /* An unavailable catalog must not block the game page. */ }
}

export async function mountHardwareDefaults(target, slug, editionSlug = null) {
  if (!target || !window.playbound.getHardwareDefaults) return;
  try {
    const data = await window.playbound.getHardwareDefaults(slug, editionSlug);
    if (!target.isConnected || !data?.profiles?.length) return;
    target.innerHTML = `<h2 class="detail-section-title">Settings for your PC</h2>
      <p class="detail-prose">Recommended starting profile: <strong>${data.profiles.map(escapeHtml).join(", ")}</strong>.</p>
      <p class="view-sub">PlayBound uses this game's catalog preset when creating its first settings file. Existing settings stay unchanged, and you can adjust them in the game.</p>`;
    target.hidden = false;
  } catch { /* Detection is optional and must not block the detail page. */ }
}
