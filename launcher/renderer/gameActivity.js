import { escapeHtml } from "./shared.js";
import { uiIcon } from "./uiIcons.js";
import { ACHIEVEMENT_ICONS } from "./achievementIcons.js";

function rows(values) {
  return `<dl class="play-facts">${values
    .map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`)
    .join("")}</dl>`;
}

const GROUPS = [
  { id: "firsts", label: "First steps", glyph: "rocket" },
  { id: "playtime", label: "Playtime", glyph: "timer" },
  { id: "habits", label: "Habits", glyph: "sparkle" },
  { id: "parties", label: "Parties", glyph: "party" },
];
const TIERS = ["bronze", "silver", "gold", "platinum"];
const TIER_LABEL = { bronze: "Bronze", silver: "Silver", gold: "Gold", platinum: "Platinum" };

function glyphSvg(name, className) {
  const art = ACHIEVEMENT_ICONS[name] || ACHIEVEMENT_ICONS.star;
  return `<svg class="${className}" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">${art}</svg>`;
}

// Older API responses carry only an emoji icon; file them like the new ones.
function normalize(b) {
  return {
    ...b,
    glyph: ACHIEVEMENT_ICONS[b.glyph] ? b.glyph : "star",
    tier: TIERS.includes(b.tier) ? b.tier : "bronze",
    group: GROUPS.some((g) => g.id === b.group) ? b.group : "habits",
  };
}

function medal(b) {
  return `<div class="ach-medal">${glyphSvg(b.glyph, "ach-glyph")}${
    b.unlocked ? "" : glyphSvg("lock", "ach-lock")
  }</div>`;
}

function fraction(b) {
  return Math.max(0, Math.min(1, Number(b.value) / Math.max(1, Number(b.goal))));
}

function bar(b) {
  return `<div class="ach-bar" role="progressbar" aria-label="${escapeHtml(b.name)}" aria-valuemin="0" aria-valuemax="${Number(b.goal)}" aria-valuenow="${Math.min(Number(b.value), Number(b.goal))}"><span style="width:${(fraction(b) * 100).toFixed(1)}%"></span></div>`;
}

function badgeCard(b, personal) {
  const showBar = personal && !b.unlocked && Number(b.goal) > 1;
  return `<li class="ach-card" data-state="${b.unlocked ? "earned" : "locked"}" data-group="${b.group}" data-tier="${b.tier}">
    ${medal(b)}
    <div class="ach-body">
      <div class="ach-name"><h4>${escapeHtml(b.name)}</h4><span class="ach-tier">${TIER_LABEL[b.tier]}</span></div>
      <p>${escapeHtml(b.description)}</p>
      <div class="ach-status"><span>${b.unlocked ? `${uiIcon("check")} Unlocked` : "Locked"}</span><span>${escapeHtml(b.progress || "")}</span></div>
      ${showBar ? bar(b) : ""}
    </div></li>`;
}

/** The closest locked badge, by share of its goal reached. */
export function nextAchievement(badges) {
  let best = null;
  for (const b of badges) {
    if (b.unlocked) continue;
    if (!best || fraction(b) > fraction(best)) best = b;
  }
  return best;
}

export function achievementsHtml(data) {
  const personal = !!data.personal;
  const badges = data.badges.map(normalize);
  const earned = badges.filter((b) => b.unlocked).length;
  const summary = personal ? `${earned} of ${badges.length} unlocked` : "Sign in to track your progress";
  const tiers = TIERS.map((t) => {
    const all = badges.filter((b) => b.tier === t);
    return all.length
      ? `<li data-tier="${t}"><b>${all.filter((b) => b.unlocked).length}/${all.length}</b> ${TIER_LABEL[t]}</li>`
      : "";
  }).join("");
  const next = personal ? nextAchievement(badges) : null;
  const nextHtml = next
    ? `<div class="ach-next" data-group="${next.group}" data-tier="${next.tier}">${medal(next)}<div>
        <span class="ach-next-label">Next up</span>
        <div class="ach-status" style="margin-top:2px"><strong>${escapeHtml(next.name)}</strong><span>${escapeHtml(next.progress || "")}</span></div>
        <p class="ach-sub" style="margin-top:0">${escapeHtml(next.description)}</p>
        ${Number(next.goal) > 1 ? bar(next) : ""}
      </div></div>`
    : "";
  const groups = GROUPS.map((g) => {
    const list = badges.filter((b) => b.group === g.id);
    if (!list.length) return "";
    return `<section class="ach-group" data-group="${g.id}">
      <h3 class="ach-group-title">${glyphSvg(g.glyph, "ach-group-icon")}${g.label}<span>${list.filter((b) => b.unlocked).length} / ${list.length}</span></h3>
      <ul class="ach-grid">${list.map((b) => badgeCard(b, personal)).join("")}</ul>
    </section>`;
  }).join("");
  return `<div class="ach">
    <header class="ach-hero">
      <div class="ach-ring" style="--p:${badges.length ? (earned / badges.length).toFixed(3) : 0}"><div><strong>${personal ? earned : "–"}</strong><span>of ${badges.length}</span></div></div>
      <div>
        <h2>Achievements</h2>
        <p class="ach-sub">${summary} · Across all editions</p>
        <ul class="ach-tiers">${tiers}</ul>
      </div>
      ${nextHtml}
    </header>
    ${groups}
    <p class="ach-foot">Each party counts once when two signed-in members launch this game together. Playtime updates after a session ends.</p>
  </div>`;
}

// Hold the original nodes across the request. Switching games discards them.
import {retroPanel} from "./retro.js";
export async function mountGameActivity(container, slug, title, steamAppId) {
  const slot = container.querySelector("[data-play-stats]");
  const awards = container.querySelector("[data-play-awards]");
  if (!awards || !slot) return;
  const request = Symbol();
  slot.activityRequest = request;
  if (slot.dataset.game === slug) title ||= slot.dataset.gameTitle;
  slot.dataset.gameTitle = title || "";
  slot.dataset.game = slug;
  slot.replaceChildren();
  const time = container.querySelector(".pb-player-time");
  time?.replaceChildren();
  const source = container.querySelector("[data-beat-source]");
  if(source)source.onclick=()=>window.playbound.openExternal(source.dataset.beatSource);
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
    if(time && Array.isArray(personal)){
      const values=Object.fromEntries(personal);
      for(const [label,value] of [["Played",data.total],["Sessions",values.Sessions],["Last played",values["Last played"]]]){
        const button=document.createElement("button");
        button.type="button";
        button.innerHTML=`<strong>${escapeHtml(value || "—")}</strong><small>${label}</small>`;
        button.onclick=()=>slot.querySelector("button")?.click();
        time.append(button);
      }
    }
    slot.innerHTML = `<details class="detail-sidebar-card play-stats pb-activity">
      <summary>Game activity · Last 30 days</summary>${rows(data.community)}
      <p>Completed PlayBound sessions across editions. Busiest start hour in your local time.</p>
      ${
        personal
          ? `<details><summary>Your activity <b>${escapeHtml(data.total)}</b></summary>
        ${rows(personal)}<p>Lifetime runtime includes idle time. Ranking appears from 10 players.</p></details>`
          : ""
      }
      <button type="button">Achievements →<small>${summary}</small></button>${bar}
    </details>`;
    slot.querySelector("button").onclick = () =>
      container.querySelector('[data-tab="achievements"]')?.click();
    awards.innerHTML = achievementsHtml(data);
    if(data.platformGames?.length){
      const {platformAwards}=await import("./library-owned/gamingProfile.mjs").catch(()=>import("../../platform/public/library-owned/gamingProfile.mjs"));
      if(slot.activityRequest!==request || !awards.isConnected)return;
      for(const game of data.platformGames){
        const panel=document.createElement("section");
        panel.className="gp-service";
        const heading=document.createElement("h3");
        heading.textContent=game.store+" · "+game.earned.length+" / "+(game.earned.length+game.locked.length)+" unlocked · Imported";
        panel.append(heading);
        platformAwards(panel,game);
        awards.append(panel);
      }
    }
  } catch {
    if (slot.activityRequest !== request) return;
    awards.textContent = "Achievements are temporarily unavailable. Reopen this game to retry.";
  } finally {
    if(slot.activityRequest===request && awards.isConnected){
      const view = new IntersectionObserver(entries=>{
        if(!awards.isConnected || slot.activityRequest!==request){view.disconnect();return}
        if(entries.some(entry=>entry.isIntersecting)){
          view.disconnect();
          void retroPanel(awards,slug,title);
          if(steamAppId)void import("./experience.js").then(({steamPanel})=>{
            if(slot.activityRequest===request && awards.isConnected)steamPanel(awards,steamAppId);
          });
        }
      });
      view.observe(awards);
    }
  }
}
