import { escapeHtml } from "./shared.js";

function rows(values) {
  return `<dl class="play-facts">${values
    .map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`)
    .join("")}</dl>`;
}

function badgeCard(b) {
  const progress =
    b.progress && !b.unlocked
      ? `<progress aria-label="${escapeHtml(b.name)}" value="${Number(b.value)}" max="${Number(b.goal)}"></progress>`
      : "";
  return `<li class="play-badge ${b.unlocked ? "earned" : ""}">
    <span aria-hidden="true">${escapeHtml(b.icon)}</span>
    <div><strong>${escapeHtml(b.name)}</strong><p>${escapeHtml(b.description)}</p>
    <small>${b.unlocked ? "✓ Unlocked" : "Locked"}${b.progress ? " · " + escapeHtml(b.progress) : ""}</small>
    ${progress}</div></li>`;
}

// Hold the original nodes across the request. Switching games discards them.
export async function mountGameActivity(container, slug) {
  const slot = container.querySelector("[data-play-stats]");
  const awards = container.querySelector("[data-play-awards]");
  if (!awards || !slot) return;
  const request = Symbol();
  slot.activityRequest = request;
  slot.dataset.game = slug;
  slot.replaceChildren();
  awards.textContent = "Loading achievements…";
  try {
    const data = await window.playbound.getGameActivity(slug);
    if (slot.activityRequest !== request || !awards.isConnected) return;
    if (!data?.badges) throw new Error("Unavailable");
    const { personal, earned, badges } = data;
    const summary = personal
      ? `${Number(earned)} / ${badges.length} unlocked`
      : "Sign in to track your progress";
    const bar = personal
      ? `<progress aria-label="Achievements unlocked" value="${Number(earned)}" max="${badges.length}"></progress>`
      : "";
    slot.innerHTML = `<section class="detail-sidebar-card play-stats">
      <h3 class="activity-panel-title">Last 30 days</h3>${rows(data.community)}
      <p>Completed PlayBound sessions across editions. Busiest start hour in your local time.</p>
      ${
        personal
          ? `<details><summary>Your activity <b>${escapeHtml(data.total)}</b></summary>
        ${rows(personal)}<p>Lifetime runtime includes idle time. Ranking appears from 10 players.</p></details>`
          : ""
      }
      <button type="button">Achievements →<small>${summary}</small></button>${bar}
    </section>`;
    slot.querySelector("button").onclick = () =>
      container.querySelector('[data-tab="achievements"]')?.click();
    awards.innerHTML = `<div class="play-awards"><strong>${summary} · Across all editions</strong>${bar}
      <ul>${badges.map(badgeCard).join("")}</ul>
      <p>Each party counts once when two signed-in members launch this game together. Playtime updates after a session ends.</p></div>`;
  } catch {
    if (slot.activityRequest !== request) return;
    awards.textContent = "Achievements are temporarily unavailable. Reopen this game to retry.";
  }
}
