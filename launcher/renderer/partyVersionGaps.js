/**
 * Party preflight: the versions note under the config-sync card.
 *
 * The server lists, per member, where their game build or a shared mod is a
 * different version from the host's (`versionGaps`). This turns that into one
 * short line per member, with an Update button where the fix is ours to make:
 * a mod the viewer is behind on. Advisory only, like the server's check.
 */

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/** Publish completed installs before asking the server to compare versions again. */
export async function updatePartyMods(mods, bridge, refresh) {
  for (const mod of [...new Set(mods)]) {
    const result = await bridge.installMod(mod, null);
    if (result?.status !== "installed") {
      throw new Error("Finish the mod installation, then check party versions again.");
    }
  }
  const sync = await bridge.syncLibraryNow({ quiet: true, force: true });
  if (!sync?.connected || sync.error || sync.skipped?.length) {
    throw new Error("Mods updated, but library sync is incomplete. Reconnect and sync your library to check party versions.");
  }
  await refresh();
}

function gapLabel(gap, names) {
  const what = gap.kind === "mod" ? names.mod(gap.slug) : "the game";
  return `${what} ${gap.theirs} (host ${gap.host})`;
}

/** HTML for the versions note, or "" when everyone matches. */
export function buildPartyVersionGapsHtml(sync, userId, names = {}) {
  const label = { mod: names.mod || ((slug) => slug) };
  const members = (sync?.members || []).filter((m) => !m.isHost && (m.versionGaps || []).length > 0);
  if (members.length === 0) return "";
  const host = sync.hostUsername || "the host";
  const rows = members
    .map((m) => {
      const isYou = String(m.userId) === String(userId);
      const gaps = m.versionGaps;
      const detail = gaps.map((gap) => gapLabel(gap, label)).join(", ");
      const behindMods = isYou ? gaps.filter((gap) => gap.kind === "mod" && gap.behind === true) : [];
      const behindGame = isYou && gaps.some((gap) => gap.kind === "edition" && gap.behind === true);
      const ahead = isYou && gaps.some((gap) => gap.behind === false);
      const hint = !isYou
        ? ""
        : behindGame
        ? ` Check the available update against ${host}'s build.`
        : ahead && behindMods.length === 0
        ? ` ${host} may need to update.`
        : "";
      const button = behindMods.length
        ? `<button type="button" class="party-sync-install party-version-update" data-mods="${esc(behindMods.map((gap) => gap.slug).join(","))}">Update ${
            behindMods.length === 1 ? esc(label.mod(behindMods[0].slug)) : `${behindMods.length} mods`
          }</button>`
        : "";
      return `<li class="party-sync-row">
        <div class="party-sync-row-main">
          <span class="party-sync-who">${esc(isYou ? "You" : m.username)}</span>
          <span class="party-member-sub">${esc(`${isYou ? "have" : "has"} ${detail}.${hint}`)}</span>
        </div>
        ${behindGame ? '<button type="button" class="party-sync-install party-version-game">View game update</button>' : ""}
        ${button}
      </li>`;
    })
    .join("");
  return `<div class="party-sync-card party-sync-versions">
    <div class="party-sync-versions-head">Different versions</div>
    <p class="party-member-sub">Some games won't connect across versions. Matching ${esc(host)} avoids a failed join.</p>
    <ul class="party-sync-list">${rows}</ul>
  </div>`;
}
