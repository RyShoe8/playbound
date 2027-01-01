import {streamSetup,readyHost} from "./streamSetup.js";
import { mountGuides } from "../guideReader.js";
import { catalogStoryHtml } from "../catalogStory.js";
const { pcListing, pcCheckHtml } = await import("../library-owned/pcCheck.mjs")
  .catch(() => import("../../../platform/public/library-owned/pcCheck.mjs"));
import { uiIcon } from "../uiIcons.js";
import { enabled } from "../preview.js";
import {partyAllowed,watchPartyAccess,bindExclusiveAccess} from "../passAccess.mjs";
import { downloadSize } from "../downloadSize.mjs";
import { mountEditionSetup } from "../editionSetup.js";
import { bindPackSwitch } from "../packSwitch.js";
import {uniqueServers,serverInfo} from "./serverTools.js";
import { mountGameActivity } from "../gameActivity.js";
import { brandedConfirm, showBrandedPrompt } from "../installPrompt.js";
import { bindBrowserPlay } from "../browserGame.js";
import { mountModRollback } from "../modRollback.js";
import { mountGraphicsEnhancement, mountHardwareDefaults, mountLaunchOptions } from "../graphicsEnhancement.js";
import { bindGamePartyButton } from "../gamePartyAction.js";
import { bindAddToLibraryButton, bindLibraryButton, libraryButtonHtml } from "../libraryButton.js";
import { inLibrary, refreshLibraryMembership } from "../libraryMembership.js";
import { createFreeOfferCard, createGameCard, createModCard } from "../cards.js";
import { mountCircle, shelf, wireParty } from "../gameCircle.js";
import { addInstallPicker } from "../transfer.js";
import { mountGamePage } from "../gamePage.js";
import { mountHeroMedia } from "../heroMedia.js";
import { discardTrailers } from "../hlsVideo.js";
import { editionCard, editionVerificationLabel } from "../editionCard.js";
import { bindSoundtrack, soundtrackHtml } from "../soundtrack.js";
import { bindRatingsPanel, ratingChipsHtml, ratingsPanelHtml } from "../ratings.js";
import { maybeShowLaunchGuidance } from "../guidanceModal.js";
import {
  api,
  buildActivityPanelHtml,
  CACHE_TTL,
  cacheInvalidate,
  cacheInvoke,
  cachePeek,
  editionsContextSlug,
  enhanceSelect,
  escapeHtml,
  executableNoun,
  filterRealEditions,
  formatCents,
  formatStatNumber,
  saleBadgeHtml,
  saleSuffixHtml,
  gamePlayHintHtml,
  isGameDesktopCompatible,
  isMacOS,
  isModDesktopCompatible,
  markViewReady,
  selectExecutableLabel,
  setStatus,
  startGameSession,
  state,
  updateGamesFamilyNav,
  views,
  setProgress,
  toggleQueuePopover,
  modsLabel,
  refreshMultiPass,
  resizedImageUrl,
} from "../shared.js";
import { maybeOfferPhoneControllerThenPlay, playModWithInputChoice } from "../phoneController.js";

/** Sort state for game-detail servers table */
const detailServersSort = { sort: "players", sortDir: "desc" };

/**
 * The single "Add to Library" button on game and edition pages: scans this
 * PC, then offers the game folder picker (or an account-only add).
 * `rerender` repaints the page once the game was found on this PC.
 */
function bindAccountLibraryButton(button, { slug, editionSlug = null, name, rerender, webOnly = false }) {
  // Browser games can be saved to the account without looking for a local executable.
  const bind = webOnly ? bindLibraryButton : bindAddToLibraryButton;
  bind(button, {
    slug,
    editionSlug,
    name,
    connected: Boolean(state.accountState?.connected),
    bridge: window.playbound,
    prompt: showBrandedPrompt,
    loadCloudLibrary: () =>
      cacheInvoke("cloudLibrary", CACHE_TTL.cloudLibrary, () =>
        window.playbound.getCloudLibrary?.() || Promise.resolve(null)
      ),
    invalidate: () => cacheInvalidate("cloudLibrary"),
    report: setStatus,
    onLocated: () => {
      cacheInvalidate(`game:${slug}`);
      cacheInvalidate(`editions:${slug}`);
      cacheInvalidate("cloudLibrary");
      setProgress(null);
      void refreshLibraryMembership({ force: true, connected: Boolean(state.accountState?.connected) }).catch(() => {});
      rerender?.();
      if (state.currentView === "library") api.renderLibraryView();
    },
    onChanged: () => {
      void refreshLibraryMembership({ force: true, connected: Boolean(state.accountState?.connected) }).catch(() => {});
      if (state.currentView === "library") api.renderLibraryView();
    },
  });
}

/** Prevents a second Install click (or a re-render) from starting another download of the same edition. */
const installingKeys = new Set();

/**
 * "Play Remotely" host picker — same modal-overlay/modal-card shape used
 * elsewhere on this page (see #modal-edition-pick), built on demand since
 * the device list is only known after the button is clicked.
 */
function showRemoteDevicePickerModal(devices, onSelect) {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML = `
    <div class="modal-card">
      <div class="modal-header">
        <h2 class="modal-title">Play Remotely</h2>
        <button type="button" class="modal-close" id="btn-close-remote-pick">${uiIcon("x")}</button>
      </div>
      <div class="modal-body">
        <p class="view-sub" style="margin:0 0 14px">Select a PlayBound PC on your account to stream this game from:</p>
        <div class="edition-choice-list">
          ${devices
            .map(
              (d) => `
            <div class="edition-choice" data-device="${escapeHtml(d.deviceId)}">
              <div class="edition-choice-main">
                <div class="edition-choice-head">
                  <span class="edition-choice-title">${escapeHtml(d.name)}</span>
                </div>
              </div>
              <div class="edition-choice-actions">
                <button type="button" class="btn-primary btn-sm" data-device-select="${escapeHtml(d.deviceId)}">Stream</button>
              </div>
            </div>`
            )
            .join("")}
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) close();
  });
  overlay.querySelector("#btn-close-remote-pick")?.addEventListener("click", close);
  overlay.querySelectorAll("[data-device-select]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const device = devices.find((d) => d.deviceId === btn.dataset.deviceSelect);
      close();
      if (device) void onSelect(device);
    });
  });
}

const HW_VERDICT_LABEL = {
  excellent: "Runs Great",
  good: "Runs Well",
  playable: "Playable",
  limited: "Limited",
  unsupported: "Unsupported",
  unknown: "Unknown",
};

/*
 * Default controls, rendered from the same block the web controls page uses.
 *
 * A tab here rather than a page: someone in the launcher has already decided
 * to play and wants to know what to press. The web version is the one built
 * to be found by search.
 *
 * Kept close to the web markup — real tables, grouped, source shown — so the
 * two cannot drift into telling different stories.
 */
const CONTROL_SCHEME_LABELS = {
  keyboard: "Mouse & keyboard",
  controller: "Controller",
  wheel: "Wheel & pedals",
  flightstick: "Flightstick",
  touch: "Touch",
  vr: "VR motion controllers",
};
const CONTROL_SCHEME_ORDER = ["keyboard", "controller", "wheel", "flightstick", "touch", "vr"];
const CONTROL_GROUP_ORDER = [
  "Movement", "Camera", "Combat", "Interaction", "Inventory",
  "Interface", "Multiplayer", "Vehicle", "Flight", "Building", "Other",
];

/** Schemes worth showing, in presentation order. */
function documentedControlSchemes(detail) {
  return (detail?.controls?.schemes || [])
    .filter((s) => s && ((s.bindings && s.bindings.length > 0) || s.notes || s.supported === false))
    .sort((a, b) => CONTROL_SCHEME_ORDER.indexOf(a.scheme) - CONTROL_SCHEME_ORDER.indexOf(b.scheme));
}

/** True when there are actual bindings, which is what earns the tab. */
function hasControlBindings(detail) {
  return documentedControlSchemes(detail).some((s) => s.bindings && s.bindings.length > 0);
}

function controlsPanelHtml(detail) {
  const schemes = documentedControlSchemes(detail);
  if (schemes.length === 0) return "";

  const sections = schemes
    .map((block) => {
      const buckets = new Map();
      for (const b of block.bindings || []) {
        const g = b.group || "Other";
        if (!buckets.has(g)) buckets.set(g, []);
        buckets.get(g).push(b);
      }
      const tables = CONTROL_GROUP_ORDER.filter((g) => buckets.has(g))
        .map((g) => {
          const rows = buckets
            .get(g)
            .map(
              (b) =>
                `<tr><th scope="row">${escapeHtml(b.action)}${
                  b.note ? `<span class="control-note">${escapeHtml(b.note)}</span>` : ""
                }</th><td><kbd>${escapeHtml(b.input)}</kbd></td></tr>`
            )
            .join("");
          return `<table class="controls-table"><caption>${escapeHtml(g)}</caption><thead><tr><th scope="col">Action</th><th scope="col">${block.layout === "Manual layout" ? "Suggested input" : "Default input"}</th></tr></thead><tbody>${rows}</tbody></table>`;
        })
        .join("");

      const label = CONTROL_SCHEME_LABELS[block.scheme] || block.scheme;
      const unsupported =
        block.supported === false
          ? `<p class="view-sub">${escapeHtml(detail.title || "This game")} does not support this input method.</p>`
          : "";
      const notes = block.notes ? `<p class="controls-note">${escapeHtml(block.notes)}</p>` : "";
      const source = block.sourceUrl
        ? `<p class="view-sub controls-source">Source: <a href="${escapeHtml(block.sourceUrl)}" data-ext="${escapeHtml(block.sourceUrl)}">${escapeHtml(block.sourceLabel || "official documentation")}</a></p>`
        : block.verified
          ? `<p class="view-sub controls-source">Verified against the game by PlayBound.</p>`
          : "";

      return `<section class="detail-section"><h2 class="detail-section-title">${escapeHtml(label)}</h2>${unsupported}${notes}${tables}${source}</section>`;
    })
    .join("");

  const overall = detail.controls && detail.controls.notes
    ? `<p class="controls-note">${escapeHtml(detail.controls.notes)}</p>`
    : "";
  return `${overall}${sections}<p class="view-sub">These are the game's own defaults — anything you have remapped will differ.</p>`;
}

function ratingStars(rating) {
  const full = Math.round(Number(rating) || 0);
  return [1, 2, 3, 4, 5].map((n) => uiIcon("ratingStar", n <= full ? "" : "is-empty")).join("");
}

function getFeatureIcon(featureText) {
  const text = String(featureText || "").toLowerCase();
  // Singleplayer / Campaign / Solo / Story
  if (text.includes("singleplayer") || text.includes("single player") || text.includes("single-player") || text.includes("solo") || text.includes("campaign") || text.includes("story")) {
    return uiIcon("user");
  }
  // Multiplayer / Co-op / Online / PvP / Teams
  if (text.includes("multiplayer") || text.includes("multi-player") || text.includes("co-op") || text.includes("coop") || text.includes("online") || text.includes("pvp")) {
    return uiIcon("friends");
  }
  // Dedicated Servers / Server Browser / Server / Hosting / Network / LAN
  if (text.includes("server") || text.includes("host") || text.includes("lan") || text.includes("network") || text.includes("lobby")) {
    return uiIcon("servers");
  }
  // 64-bit Engine / Engine / CPU / Architecture / Performance / Framerate / 60fps / 120fps
  if (text.includes("64-bit") || text.includes("32-bit") || text.includes("engine") || text.includes("cpu") || text.includes("fps") || text.includes("performance") || text.includes("speed") || text.includes("optimized") || text.includes("fast")) {
    return uiIcon("cpu");
  }
  // Widescreen Support / Resolution / 4K / HD / Display / Graphics / Visuals / Ultrawide / FOV
  if (text.includes("widescreen") || text.includes("resolution") || text.includes("display") || text.includes("graphics") || text.includes("visual") || text.includes("ultrawide") || text.includes("4k") || text.includes("hd") || text.includes("fov") || text.includes("monitor") || text.includes("texture")) {
    return uiIcon("monitor");
  }
  // Cross-Platform / Linux / macOS / Windows / Steam Deck / Platform / Port
  if (text.includes("cross-platform") || text.includes("crossplatform") || text.includes("platform") || text.includes("linux") || text.includes("mac") || text.includes("windows") || text.includes("deck") || text.includes("steam deck") || text.includes("portable")) {
    return uiIcon("globe");
  }
  // Controller Support / Gamepad / Keyboard / Mouse / Controls
  if (text.includes("controller") || text.includes("gamepad") || text.includes("input") || text.includes("keyboard") || text.includes("mouse") || text.includes("control")) {
    return uiIcon("games");
  }
  // Audio / Sound / Music / Soundtrack / Voice / Speech
  if (text.includes("audio") || text.includes("sound") || text.includes("music") || text.includes("ost") || text.includes("voice") || text.includes("speech") || text.includes("stereo")) {
    return uiIcon("volume");
  }
  // Mods / Modding / Addon / Add-on / Community / Workshop / Custom Content
  if (text.includes("mod") || text.includes("addon") || text.includes("pack") || text.includes("workshop") || text.includes("custom") || text.includes("editor") || text.includes("tool")) {
    return uiIcon("mods");
  }
  // Save / Cloud / Cloud Saves / Backup / Checkpoint
  if (text.includes("save") || text.includes("cloud") || text.includes("backup") || text.includes("sync")) {
    return uiIcon("cloud");
  }
  // Bugfixes / QoL / Patch / Fixes / Stability / Quality
  if (text.includes("fix") || text.includes("patch") || text.includes("qol") || text.includes("stability") || text.includes("quality")) {
    return uiIcon("shieldCheck");
  }
  // Default: Sparkles
  return uiIcon("sparkles");
}

function addThreadActions(area,feed) {
  const link = (host,label,url) => {
    if (!host || !url) return;
    const b=document.createElement("button");
    b.type="button";
    b.className="btn-secondary btn-sm";
    b.textContent=label;
    b.onclick=()=>window.playbound.openExternal(url,{skipUtm:true});
    host.append(b);
  };
  link(area.querySelector(".tab-panel-header"),"Start a discussion",feed?.boardUrl);
  area.querySelectorAll(".community-body").forEach((body,i)=>link(body,"Read replies & comment",feed?.topics?.[i]?.url));
}

function mountDetailSaves(id, game, edition) {
  const parent=document.getElementById(id)?.parentElement;
  if(!parent)return;
  const block=document.createElement("div"),button=document.createElement("button");
  block.className="pb-detail-saves";
  button.className="btn-secondary";
  const editionName=game.installedEditions?.find(e=>e.editionSlug===edition)?.editionName;
  button.textContent="Saves & cloud storage"+(edition!=="official"&&editionName?" · "+editionName:"");
  button.onclick=async()=>{
    button.disabled=true;
    try{const library=await import("./library.js");await library.toggleSavesPanel(block,game,edition)}
    catch(err){setStatus(err.message,true)}
    finally{button.disabled=false}
  };
  block.appendChild(button);
  const facts = parent.parentElement.querySelector(":scope > .detail-sidebar-card:not(.game-completion)");
  const saves = parent.parentElement.querySelector("[data-saves-place]");
  if(saves)saves.append(block);
  else (facts || parent).after(block);
}
async function fillGameHardwareCompat(slug, targetId = "detail-hw-compat-body", editionSlug, listing, modSlugs) {
  const body = document.getElementById(targetId);
  if (!body) return;
  if (!state.accountState.connected) {
    body.innerHTML = `
      <div class="hardware-compat-empty">
        <span class="hardware-compat-empty-icon" aria-hidden="true">${uiIcon("activity")}</span>
        <div><strong>Sign in to check your PC</strong><p>Sync hardware from Settings after signing in to see how this game will run.</p></div>
      </div>`;
    return;
  }
  try {
    const data = await window.playbound.getHardwareCompatibility?.(slug, { editionSlug, modSlugs });
    if (!data || data.error) {
      body.textContent = data?.error || "Couldn’t check compatibility.";
      return;
    }
    if (!data.hasProfile || !data.result) {
      body.innerHTML = `
        <div class="hardware-compat-empty">
          <span class="hardware-compat-empty-icon" aria-hidden="true">${uiIcon("activity")}</span>
          <div><strong>Set up your hardware profile</strong><p>${escapeHtml(
            data.result?.summary ||
              "Sync your hardware from Settings (Your Gaming PC) to see whether this game will run well."
          )}</p></div>
          <button type="button" class="btn-secondary btn-sm" data-hw-sync>Sync now</button>
        </div>`;
      body.querySelector("[data-hw-sync]")?.addEventListener("click", async () => {
        body.textContent = "Syncing…";
        await window.playbound.syncHardwareProfile?.();
        if (body.isConnected) api.fillGameHardwareCompat(slug, targetId, editionSlug, listing, modSlugs);
      });
      return;
    }
    const r = data.result;
    const display = r.display;
    if (display) {
      body.innerHTML = pcCheckHtml(listing, display);
      if(!modSlugs?.length){
        const slugKey=editionSlug==="__base__"?"official":editionSlug;
        const card=body.firstElementChild;
        void window.playbound.experience?.("last-metrics",{slug,edition:slugKey}).then(m=>{
          if(!m || !card?.isConnected || card!==body.firstElementChild)return;
          const result=document.createElement("p");
          result.className="pc-measured";
          result.textContent="Last measured on this PC · "+m.fps+" FPS average over "+Math.round(m.measuredMs/1000)+" seconds · "+new Date(m.at).toLocaleTimeString();
          body.append(result);
        }).catch(()=>{});
      }
      body.parentElement?.querySelector(".pc-fallback")?.remove();
    } else {
      body.textContent = r.summary || HW_VERDICT_LABEL[r.verdict] || "Couldn’t check compatibility.";
    }
  } catch (err) {
    body.textContent = err?.message || "Couldn’t check compatibility.";
  }
}

function youtubeId(url) {
  try {
    const raw = String(url || "").trim();
    if (!raw) return null;
    const match = raw.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))([\w-]{11})/i);
    if (match?.[1]) return match[1];
    const u = new URL(raw);
    if (u.hostname.includes("youtu.be")) {
      return u.pathname.replace(/^\//, "").split("/")[0] || null;
    }
    if (u.hostname.includes("youtube.com")) {
      return u.searchParams.get("v") || u.pathname.split("/")[2] || null;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function vimeoId(url) {
  try {
    const u = new URL(url);
    if (!u.hostname.includes("vimeo.com")) return null;
    const parts = u.pathname.split("/").filter(Boolean);
    const id = parts.find((p) => /^\d+$/.test(p));
    return id || null;
  } catch {
    return null;
  }
}

function isPlayableVideo(url) {
  if (!url) return false;
  const s = String(url).trim();
  if (youtubeId(s) || vimeoId(s)) return true;
  return /\.(mp4|webm|m3u8)(\?|$)/i.test(s) || (s.includes("steamstatic.com") && (s.includes("movie") || s.includes(".webm") || s.includes(".mp4")));
}

function classifyMediaUrl(src) {
  const url = String(src || "").trim();
  const yt = youtubeId(url);
  if (yt) {
    return {
      kind: "youtube",
      src: url,
      embedUrl: `https://www.youtube.com/embed/${yt}?rel=0&widget_referrer=${encodeURIComponent("https://playbound.club/launcher/")}`,
    };
  }
  const vim = vimeoId(url);
  if (vim) {
    return { kind: "vimeo", src: url, embedUrl: `https://player.vimeo.com/video/${vim}` };
  }
  return { kind: "direct", src: url };
}

export function buildCompletionTimesHtml(times) {
  if (!Array.isArray(times?.rows) || !times.rows.length) return "";
  const hours = row => Number(row.hours) || parseFloat(row.duration) / (String(row.duration).includes("min") ? 60 : 1) || 0;
  const longest = Math.max(1/60, ...times.rows.map(hours));
  const first = times.rows[0];
  const source = /^https:\/\/howlongtobeat\.com\/game\/\d+$/.test(times.sourceUrl) ? times.sourceUrl : "";
  return `<details class="pb-beat">
    <summary><span>How long to beat</span><em>${escapeHtml(first.duration)} ${escapeHtml(first.label === "Main story" ? "story" : String(first.label).toLowerCase())}</em>${uiIcon("chevronDown")}</summary>
    ${times.scope ? `<p>${escapeHtml(times.scope)}</p>` : ""}
    ${times.rows.map(row => `<div class="pb-duration"><b>${escapeHtml(row.label)}</b>
      <small>${escapeHtml(row.sample || row.reports + " player reports")}</small>
      <strong>${escapeHtml(row.duration)}</strong>
      <div><i style="width:${100 * hours(row) / longest}%"></i></div></div>`).join("")}
    ${source ? `<button type="button" data-beat-source="${source}">Player estimates from HowLongToBeat</button>` : "Player estimates from HowLongToBeat"}
  </details>`;
}

function playtimeHtml(times) {
  return `<section class="detail-sidebar-card game-completion pb-journey">
    <h2 class="detail-sidebar-title">Playtime</h2>
    <div class="pb-player-time"></div>
    ${buildCompletionTimesHtml(times)}
  </section>`;
}

function serverCapacityRow(capacity) {
  if (!capacity?.label) return "";
  return `<div class="detail-sidebar-row detail-server-capacity">
    <span class="detail-sidebar-label">Max players per server</span>
    <span class="detail-sidebar-val">${escapeHtml(capacity.label)}</span>
  </div>`;
}

function multiplayerActivityHtml(activity, slug) {
  if (!activity || activity.gameSlug !== slug) return "";
  const rows = [
    ["On multiplayer servers", activity.serverPlayerCount],
    ["Servers online", activity.serversOnline],
    ["Open parties", activity.openPartyCount],
    ["Looking to party", activity.usersLookingCount],
  ].filter(([, count]) => count > 0);
  if (!rows.length) return "";
  return `<section class="activity-panel">
    <h2 class="activity-panel-title">Multiplayer Activity</h2>
    <dl class="activity-rows">${rows.map(([label, count]) =>
      `<div><dt>${label}</dt><dd>${formatStatNumber(count)}</dd></div>`).join("")}</dl>
  </section>`;
}

function questionsHtml(items) {
  if (!items?.length) return "";
  return `<section class="detail-section pb-questions">
    <h2 class="detail-section-title">Frequently asked questions</h2>
    ${items.map(item => `<details>
      <summary>${escapeHtml(item.q || item.question || "FAQ")}${uiIcon("chevronDown")}</summary>
      <p>${escapeHtml(item.a || item.answer || "")}</p>
    </details>`).join("")}
  </section>`;
}

function audienceHtml(detail) {
  const bestForItems = (detail.bestFor || [])
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join("");
  const notForItems = (detail.notFor || [])
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join("");
  return (
    bestForItems || notForItems
      ? `<section class="detail-section detail-about-card game-fit">
          <h2 class="detail-section-title">Who it's for</h2>
          <div class="fit-grid">
            ${
              bestForItems
                ? `<div class="fit-card great"><div class="fit-card-label">${uiIcon("check")} Great if you want</div><ul>${bestForItems}</ul></div>`
                : ""
            }
            ${
              notForItems
                ? `<div class="fit-card skip"><div class="fit-card-label">${uiIcon("x")} Look elsewhere if</div><ul>${notForItems}</ul></div>`
                : ""
            }
          </div>
        </section>`
      : "");
}

function hardwareHtml(prefix, listing, scope) {
  return `<section class="detail-section detail-about-card game-specs" id="${prefix}-hw-compat">
    <h2 class="detail-section-title">Will this game run?</h2>
    ${scope ? `<p class="pc-scope">${escapeHtml(scope)}</p>` : ""}
    <div class="pc-check" id="${prefix}-hw-compat-body">Checking your PC…</div>
    <div class="pc-check pc-fallback">${pcCheckHtml(listing)}</div>
  </section>`;
}

function detailSummary(icon,label,value) {
  return `<summary>${uiIcon(icon)}<span>${label}</span><em>${escapeHtml(String(value ?? ""))}</em>${uiIcon("chevronDown")}</summary>`;
}
function detailFact(icon,label,value,body){
  return `<details class="pb-fact">${detailSummary(icon,label,value)}<div>${escapeHtml(body)}</div></details>`;
}
function savesFact(){
  return `<details class="pb-fact">${detailSummary("folder","Save files","By edition")}<div data-saves-place>Keep the same edition and player profile when you resume a save.</div></details>`;
}

function buildOverviewSidebarHtml(detail, slug, activity, listing, commerceHtml = "", editions = []) {
  const dev = detail.developer || detail.developerName || "Independent";
  const pub = detail.publisher || "—";
  const release = detail.releaseYear || "Unknown";
  const published = detail.publishedAt && Number.isFinite(Date.parse(detail.publishedAt))
    ? new Date(detail.publishedAt).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" }) : "";
  const license = detail.license || "Free";
  const platforms = Array.isArray(detail.platforms)
    ? detail.platforms.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(", ")
    : "Windows";
  const mp = (detail.isMultiplayer ?? detail.multiplayer) ? "Yes" : "Singleplayer";
  const pad = detail.controls?.schemes?.find(s => s.scheme === "controller");
  const supported = detail.hasControllerSupport ?? pad?.supported ?? (detail.controllerListed || undefined);
  const mpEditions = editions.filter(e => e.multiplayer || e.editionParty).map(e => e.editionName);
  const padEditions = editions.filter(e => e.hasControllerSupport).map(e => e.editionName);
  const options = (names) => names.length ? " · " + names.join(", ") : "";
  const controller = supported == null ? detail.controllerSupport : supported ? "Supported" : "No native support";
  /*
   * Moved out of the hero line, which now ends on the download size.
   * detectedVersion is what the daily catalog probe writes, so it is the
   * freshest of the three; versionLabel is the curated fallback.
   */
  const version = detail.version || detail.versionLabel || detail.detectedVersion || "";

  return `
    <aside class="detail-overview-sidebar">
      ${playtimeHtml(detail.completionTimes)}
      <div id="detail-activity-slot">${multiplayerActivityHtml(activity, slug)}</div>
      <div data-play-stats></div>
      ${hardwareHtml("detail", listing)}
      ${soundtrackHtml(detail.title, detail.soundtrack)}
      <div class="detail-sidebar-card pb-facts">
        <h2>Game details</h2>
        <details class="pb-fact">${detailSummary("book","About this release",release)}<div>
        <div class="detail-sidebar-row">
          <span class="detail-sidebar-label">Developer</span>
          <span class="detail-sidebar-val">${escapeHtml(dev)}</span>
        </div>
        ${pub !== "—" ? `
        <div class="detail-sidebar-row">
          <span class="detail-sidebar-label">Publisher</span>
          <span class="detail-sidebar-val">${escapeHtml(pub)}</span>
        </div>` : ""}
        <div class="detail-sidebar-row">
          <span class="detail-sidebar-label">Release year</span>
          <span class="detail-sidebar-val">${escapeHtml(String(release))}</span>
        </div>
        ${published ? `<div class="detail-sidebar-row">
          <span class="detail-sidebar-label">Released on PlayBound</span>
          <span class="detail-sidebar-val">${escapeHtml(published)}</span>
        </div>` : ""}
        ${version ? `
        <div class="detail-sidebar-row">
          <span class="detail-sidebar-label">Version</span>
          <span class="detail-sidebar-val">${escapeHtml(String(version))}</span>
        </div>` : ""}
        <div class="detail-sidebar-row">
          <span class="detail-sidebar-label">License</span>
          <span class="detail-sidebar-val">${escapeHtml(license)}</span>
        </div>
        ${detail.engine ? `<div class="detail-sidebar-row">Engine <b>${escapeHtml(detail.engine)}</b></div>` : ""}
        ${detail.steamDeck ? '<div class="detail-sidebar-row">Steam Deck <b>Compatible</b></div>' : ""}
        </div></details>
        <details class="pb-fact">${detailSummary("friends","Multiplayer",detail.serverCapacity?.label || (mp==="Yes"?"Multiplayer":mpEditions[0] || "Single-player"))}
          <div>${serverCapacityRow(detail.serverCapacity) || (mp==="Yes"?"This game supports multiplayer.":"The base game is for one player.")}${escapeHtml(options(mpEditions))}</div>
        </details>
        ${controller || padEditions.length ? detailFact("games","Controller",supported ? controller : padEditions[0] || controller,(pad?.notes || "See Controls for the available input layouts.") + options(padEditions)) : ""}
        ${platforms ? detailFact("monitor","Platforms",platforms,"Base game · "+platforms+options(editions.filter(e=>e.platforms?.length).map(e=>e.editionName+" ("+e.platforms.join(", ")+")"))) : ""}
        ${detail.approxSize ? detailFact("hardDrive","Storage",detail.approxSize,"Base download size. Installed files, saves and mods may need extra space.") : ""}
        ${savesFact()}
      </div>

      ${commerceHtml}
      ${detail.website || detail.discord || detail.discordInvite || detail.githubRepo ? `
      <div class="detail-sidebar-card">
        <div class="detail-sidebar-title">
          ${uiIcon("link", "", 18)}
          <span>Project links</span>
        </div>
        <div class="detail-sidebar-links">
          ${detail.website ? `
          <button class="detail-sidebar-link-btn" type="button" id="sidebar-link-website">
            <span>${uiIcon("globe")} Official Website</span>
          </button>` : ""}
          ${detail.discord || detail.discordInvite ? `
          <button class="detail-sidebar-link-btn" type="button" id="sidebar-link-discord">
            <span>${uiIcon("discord")} Discord Community</span>
          </button>` : ""}
          ${detail.githubRepo ? `
          <button class="detail-sidebar-link-btn" type="button" id="sidebar-link-github">
            <span>${uiIcon("developer")} GitHub Repository</span>
          </button>` : ""}
        </div>
      </div>` : ""}
    </aside>
  `;
}

function buildInstallStepsHtml(detail) {
  let steps = Array.isArray(detail.installSteps) && detail.installSteps.length > 0 ? detail.installSteps : null;
  if (!steps) {
    steps = [
      {
        platform: "all",
        text: `Click "Install Game" in the PlayBound Launcher to automatically download and verify all required packages for ${detail.title || "this title"}.`,
      },
      {
        platform: "all",
        text: `PlayBound will safely extract and configure the installation folder in your chosen games directory.`,
      },
      {
        platform: "all",
        text: `Once setup finishes, the button switches to "Play Now" so you can jump straight into the game.`,
      },
    ];
  }
  return `
    <div class="install-steps-list">
      ${steps.map((step, i) => `
        <div class="install-step-card">
          <div class="install-step-num">${i + 1}</div>
          <div class="install-step-content">
            ${step.platform && step.platform !== "all" ? `<div class="install-step-platform">${escapeHtml(step.platform)}</div>` : ""}
            <div class="install-step-text">${escapeHtml(step.text || "")}</div>
            ${step.command ? `<pre class="install-step-cmd"><code>${escapeHtml(step.command)}</code></pre>` : ""}
          </div>
        </div>
      `).join("")}
    </div>
  `;
}

function paintMasterCopyUnlocks(detail) {
  const root = document.getElementById("detail-unlocks-body");
  if (!root) return;
  const unlocks = detail.unlocks || {};
  const games = Array.isArray(unlocks.games) ? unlocks.games : [];
  const editions = Array.isArray(unlocks.editions) ? unlocks.editions : [];
  const standaloneGames = Array.isArray(unlocks.standaloneGames) ? unlocks.standaloneGames : [];
  const standaloneEditions = Array.isArray(unlocks.standaloneEditions) ? unlocks.standaloneEditions : [];
  const mods = Array.isArray(unlocks.mods) ? unlocks.mods : [];
  root.replaceChildren();

  const hasUnlocks = games.length > 0 || editions.length > 0 || mods.length > 0;
  const hasStandalones = standaloneGames.length > 0 || standaloneEditions.length > 0;

  if (!hasUnlocks && !hasStandalones) {
    // Nothing wired to this copy: drop the whole section instead of
    // showing an empty state.
    document.getElementById("detail-unlocks-sec")?.remove();
    return;
  }

  const sectionTitle = document.querySelector("#detail-unlocks-sec .detail-section-title");
  if (sectionTitle) {
    if (hasUnlocks) {
      const unlockCount = games.length + editions.length + mods.length;
      sectionTitle.textContent = `What this copy unlocks${unlockCount > 0 ? ` (${unlockCount})` : ""}`;
    } else if (hasStandalones) {
      const standaloneCount = standaloneGames.length + standaloneEditions.length;
      sectionTitle.textContent = `Standalone games from this series (${standaloneCount})`;
    }
  }

  function renderGamesGrid(list) {
    const grid = document.createElement("div");
    grid.className = "unlocks-game-grid";
    grid.style.marginTop = "12px";
    grid.style.marginBottom = "18px";
    for (const game of list) {
      const wrap = document.createElement("div");
      wrap.className = "unlock-game-wrap";
      wrap.appendChild(createGameCard(game));
      if(game.multiPassExclusive){grid.appendChild(wrap);continue;}
      const buy = game.commerce?.buy;
      const paid = Boolean(game.commerce?.requiresPurchase);
      if (buy?.url) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn-primary btn-sm";
        btn.innerHTML = `Get Game — ${escapeHtml(formatCents(buy.priceCents))}${saleSuffixHtml(buy.listPriceCents, buy.percentOff)}`;
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          window.playbound.openExternal(buy.url, { skipUtm: true, campaign: "game_get" });
        });
        wrap.appendChild(btn);
      } else if (!paid) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn-primary btn-sm";
        btn.textContent = "Get It Free";
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          api.openGameDetail?.(game.slug, state.currentView);
        });
        wrap.appendChild(btn);
      }
      grid.appendChild(wrap);
    }
    return grid;
  }

  function renderEditionsGrid(list) {
    const grid = document.createElement("div");
    grid.className = "edition-list";
    grid.style.marginBottom = "18px";
    grid.append(...list.map(ed => editionCard(
      ed, { gameTitle: ed.gameTitle || (ed.gameSlug === detail.slug && detail.title) }, () => api.openEditionDetail(ed.gameSlug, ed.editionSlug)
    )));
    return grid;
  }

  if (hasUnlocks) {
    if (games.length) {
      root.appendChild(renderGamesGrid(games));
    }
    if (editions.length) {
      root.appendChild(renderEditionsGrid(editions));
    }
    if (mods.length) {
      const heading = document.createElement("h3");
      heading.className = "detail-section-title";
      heading.textContent = `${modsLabel(detail.slug)} (${mods.length})`;
      const grid = document.createElement("div");
      grid.className = "game-grid";
      grid.style.marginTop = "12px";
      grid.style.marginBottom = "18px";
      for (const mod of mods) grid.appendChild(createModCard(mod));
      root.appendChild(heading);
      root.appendChild(grid);
    }
  }

  if (hasStandalones) {
    const standaloneCount = standaloneGames.length + standaloneEditions.length;
    const block = document.createElement("div");
    block.style.marginTop = hasUnlocks ? "24px" : "0px";

    const heading = document.createElement("h3");
    heading.className = "detail-section-title";
    heading.textContent = `Standalone games from this series (${standaloneCount})`;

    const sub = document.createElement("p");
    sub.className = "view-sub";
    sub.style.marginTop = "4px";
    sub.style.marginBottom = "12px";
    sub.textContent = "These standalone releases run independently — no purchase or base game required.";

    block.appendChild(heading);
    block.appendChild(sub);

    if (standaloneGames.length) {
      block.appendChild(renderGamesGrid(standaloneGames));
    }
    if (standaloneEditions.length) {
      block.appendChild(renderEditionsGrid(standaloneEditions));
    }
    root.appendChild(block);
  }
}

function openStoreUrl(url) {
  if (!url) return;
  window.playbound.openExternal(url, { skipUtm: true, campaign: "game_get" });
}

function needsPcDisc(slug) {
  return slug==="crimson-skies" || slug==="mechwarrior-3" || slug==="mechwarrior-2-mercenaries" || slug==="freelancer";
}
function gameRequiresPurchase(detail) {
  return needsPcDisc(detail?.slug) || Boolean(detail?.commerce?.requiresPurchase);
}

/**
 * The overview's buy box. `owned` (installed here, or in the account library)
 * swaps the price and store links for "In Library": someone who already has
 * the game should not be shown what it costs.
 */
export function buildGameCommerceHtml(detail, { owned = false } = {}) {
  const c = detail?.commerce;
  // Mac players see Mac (and hybrid) releases; Windows and Linux see PC ones.
  // Older servers send only physicalCopies.
  const mac = !needsPcDisc(detail?.slug) && window.playbound?.platform?.getOS?.() === "macos";
  const list = mac && Array.isArray(c?.physicalCopiesMac) ? c.physicalCopiesMac : c?.physicalCopies;
  const copies = Array.isArray(list) ? list.slice(0, 2) : [];
  const search = c?.ebaySearch?.[mac ? "mac" : "pc"];
  if (!c?.requiresPurchase && !copies.length && !search?.url) return "";
  const copiesHtml = copies.length
    ? `<h3>Physical copies · eBay</h3>${copies.map(copy =>
      `<button type="button" class="detail-commerce-source physical-copy" data-commerce-url="${escapeHtml(copy.url)}"><span>${escapeHtml(copy.title)}</span><strong>${escapeHtml(formatCents(copy.priceCents))}</strong></button>`
    ).join("")}<p class="detail-commerce-note">Includes listed US shipping. Check condition, edition and activation before buying.${!c.requiresPurchase ? " This game is available to play free. A marketplace purchase is optional." : ""}${copies.some(c => c.affiliate) ? " PlayBound may earn a commission from qualifying purchases." : ""}</p>`
    : search?.url
      ? `<button type="button" class="detail-commerce-source physical-copy" data-commerce-url="${escapeHtml(search.url)}">Search eBay for ${mac ? "Mac" : "PC"} copies</button>
        <p class="detail-commerce-note">${c.requiresPurchase ? "" : "This game is free to play. Buying a copy is optional. "}Check availability, edition and activation on eBay.${search.affiliate ? " PlayBound may earn a commission from qualifying purchases." : ""}</p>`
      : "";
  if (owned) {
    // Like the website's marketplace-only box: no store price for a game you
    // already have, but the eBay physical copies stay (collectors, gifts).
    return `
    <section class="detail-section detail-commerce" id="detail-commerce">
      <h2 class="detail-section-title">${escapeHtml(detail.title || "This game")}</h2>
      <p class="detail-commerce-amount detail-commerce-owned">In Library</p>
      ${copiesHtml}
    </section>
  `;
  }
  const buy = c.buy;
  // The server sends listPriceCents/percentOff on an offer only while the
  // store has it on sale, judged against that store's own list price.
  const onSale = Boolean(buy && saleBadgeHtml(buy.percentOff));
  const priceHtml = buy
    ? `<div class="detail-commerce-price">
         <p class="detail-commerce-amount${onSale ? " sale-now" : ""}">${escapeHtml(formatCents(buy.priceCents))}</p>
         ${
           onSale
             ? `<p class="detail-commerce-usual"><s>${escapeHtml(formatCents(buy.listPriceCents))}</s></p>${saleBadgeHtml(buy.percentOff, "sale-badge-lg")}`
             : ""
         }
       </div>`
    : needsPcDisc(detail.slug) && copies.length ? `<p class="detail-commerce-amount">eBay · ${escapeHtml(formatCents(Math.min(...copies.map(copy=>copy.priceCents))))}</p>`
    : c.qualifyingPriceCents > 0
      ? `<p class="detail-commerce-amount">${escapeHtml(formatCents(c.qualifyingPriceCents))}</p>`
      : "";
  const required = Array.isArray(c.requires) ? c.requires : [];
  const requiresHtml = required.length
    ? `<ul class="detail-commerce-requires">${required
        .map(
          (dep) =>
            `<li>Requires ${
              dep.slug
                ? `<button type="button" data-require-slug="${escapeHtml(dep.slug)}">${escapeHtml(dep.label)}</button>`
                : escapeHtml(dep.label)
            }${
              dep.currentPriceCents != null ? ` — ${escapeHtml(formatCents(dep.currentPriceCents))}` : ""
            }</li>`
        )
        .join("")}</ul>`
    : "";
  const ctaHtml = buy?.url
    ? `<div class="detail-commerce-cta"><button type="button" class="btn-primary" id="detail-commerce-buy">Get Game — ${escapeHtml(
        formatCents(buy.priceCents)
      )}${saleSuffixHtml(buy.listPriceCents, buy.percentOff)}</button></div>`
    : "";
  const sources = Array.isArray(c.sources) ? c.sources : [];
  const sourcesHtml = sources.length
    ? `<ul class="detail-commerce-sources">${sources
        .map(
          (source) =>
            `<li><button type="button" class="detail-commerce-source" data-commerce-url="${escapeHtml(
              source.url
            )}"><span>${escapeHtml(source.retailer)}${
              source.affiliate
                ? `<span class="detail-commerce-partner">Partner</span>`
                : ""
            }</span><span>${saleSuffixHtml(source.listPriceCents, source.percentOff)} <span class="${
              saleBadgeHtml(source.percentOff) ? "sale-now" : ""
            }">${escapeHtml(formatCents(source.priceCents))}</span></span></button></li>`
        )
        .join("")}</ul>`
    : "";
  return `
    <section class="detail-section detail-commerce${onSale ? " on-sale" : ""}" id="detail-commerce">
      ${onSale ? `<p class="detail-commerce-sale-strip">On sale at ${escapeHtml(buy.retailer || "the store")} · ${Math.round(buy.percentOff)}% off</p>` : ""}
      <h2 class="detail-section-title">${buy ? `Get ${escapeHtml(detail.title)}` : c.requiresPurchase ? `To play ${escapeHtml(detail.title)}` : "Marketplace"}</h2>
      ${priceHtml}
      ${requiresHtml}
      ${ctaHtml}
      ${sourcesHtml}
      ${copiesHtml}
      ${c.requiresPurchase ? '<p class="detail-commerce-note">Buy this game from the store above. Already own it? Click Add to Library and PlayBound will find it on your PC.</p>' : ""}
    </section>
  `;
}

function bindGameCommerce(detail) {
  const buyUrl = detail?.commerce?.buy?.url;
  document.getElementById("detail-commerce-buy")?.addEventListener("click", () => openStoreUrl(buyUrl));
  document.querySelectorAll("[data-commerce-url]").forEach((btn) => {
    btn.addEventListener("click", () => openStoreUrl(btn.dataset.commerceUrl));
  });
  document.querySelectorAll("[data-require-slug]").forEach((btn) => {
    btn.addEventListener("click", () => api.openGameDetail?.(btn.dataset.requireSlug, state.currentView));
  });
}

/**
 * Guards against a superseded render painting last.
 *
 * Finishing an install fires two forced re-renders — one from the
 * install-detected event, one when the install call returns — and they race.
 * Whichever resolves last writes the DOM, so without this the older render
 * could repaint the pre-install hero over the correct one.
 */
let detailRenderToken = 0;

function moveShelf(container,tab,node,title) {
  if(!node || !node.children.length)return;
  const original=node.parentElement;
  const overview=container.querySelector('[data-panel="overview"] .detail-overview-main');
  if (!overview) return;
  const wrapper=shelf(overview.querySelector("[data-game-shelves]") || overview,title,node);
  if (tab === "mods") wrapper.classList.add("pb-mod-shelf");
  const heading=wrapper.querySelector("h2");
  const controls=heading.querySelector(".pb-row-nav");
  const tabHeading=original.querySelector(".tab-panel-header");
  const swap=()=>{
    const dedicated=container.querySelector('.detail-tab.active')?.dataset.tab===tab;
    wrapper.hidden=dedicated;
    const target=dedicated?original:wrapper;
    if(node.parentNode!==target) {
      (dedicated ? tabHeading || original : heading).append(controls);
      target.append(node);
    }
  };
  swap();
  container.querySelector(".detail-tabs")?.addEventListener("click",()=>queueMicrotask(swap));
}
function populateMods(modsSec,detail,slug,refresh,editionId=null){

  const mods = (Array.isArray(detail.mods) ? detail.mods : []).filter((m) =>
    state.compatibilityFilter === "compatible" ? isModDesktopCompatible(m) : true
  );
  modsSec.classList.toggle("pb-mod-shelf", mods.length > 0);
  if (mods.length) {
    modsSec.innerHTML = `
      <div class="tab-panel-header">
        <h2>Available Mods &amp; Addons</h2>
        <span class="tab-panel-meta">${mods.length} ${mods.length === 1 ? "mod" : "mods"}</span>
      </div>
      <div class="mod-cards-grid pb-slide"></div>
    `;
    const modsList = modsSec.querySelector(".mod-cards-grid");
    for (const mod of mods) {
      const card = document.createElement("div");
      card.className = "mod-full-card";
      const external = mod.downloadKind === "external";
      const modCover = mod.coverImage || detail.coverImage || "";
      const modBanner = modCover
        ? `<img src="${escapeHtml(modCover)}" alt="" loading="lazy" />`
        : `<span style="font-size:32px;font-weight:900;color:rgba(255,255,255,0.8)">${escapeHtml((mod.title || "?").charAt(0))}</span>`;

      const meta = [
        mod.approxSize || (mod.sizeMB ? `~${mod.sizeMB} MB` : null),
        mod.version ? `v${mod.version}` : null,
      ].filter(Boolean).join(" · ");

      card.innerHTML = `
        <div class="mod-card-banner">${modBanner}</div>
        <div class="mod-card-body">
          <div class="mod-card-title">${escapeHtml(mod.title)}</div>
          <div class="mod-card-tagline">${escapeHtml(mod.tagline || mod.description || "")}</div>
          <div class="card-tags">
            ${mod.category ? `<span class="chip">${escapeHtml(mod.category)}</span>` : ""}
            ${mod.tags?.slice(0, 2).map((t) => `<span class="chip">${escapeHtml(t)}</span>`).join("") || ""}
            ${meta ? `<span class="chip chip-accent">${escapeHtml(meta)}</span>` : ""}
          </div>
        </div>
        <div class="mod-card-actions">
          ${
            mod.installUnavailableReason && !mod.installed
              ? `<span class="view-sub">Download unavailable</span>`
              : mod.installed && !external
              ? `
                <div style="display:flex;gap:6px;width:100%;align-items:center;justify-content:space-between">
                  <div style="display:flex;gap:6px">
                    ${mod.loadsWithBaseGame ? '<button class="btn-sm pack-toggle"></button>' : '<button class="btn-primary btn-sm btn-mod-play" type="button">Play</button>'}
                    ${mod.installedPath ? `<button class="btn-secondary btn-sm btn-mod-folder" type="button">Folder</button>` : ""}
                  </div>
                  <div style="display:flex;gap:6px">
                    <button class="btn-secondary btn-sm btn-mod-details" type="button">Details</button>
                    <button class="btn-danger btn-sm btn-mod-uninstall" type="button">Remove</button>
                  </div>
                </div>
              `
              : mod.installed && mod.installedPath
              ? `
                <div style="display:flex;gap:6px;width:100%;align-items:center;justify-content:space-between">
                  <div style="display:flex;gap:6px">
                    <button class="btn-secondary btn-sm btn-mod-folder" type="button">Folder</button>
                    <button class="btn-danger btn-sm btn-mod-uninstall" type="button">Remove</button>
                  </div>
                  <button class="btn-secondary btn-sm btn-mod-details" type="button">Details</button>
                </div>
              `
              : `
                <div style="display:flex;gap:6px;width:100%;align-items:center;justify-content:space-between">
                  <button class="btn-primary btn-sm btn-mod-install" type="button">${external ? "Download" : "Install"}</button>
                  <button class="btn-secondary btn-sm btn-mod-details" type="button">Details</button>
                </div>
              `
          }
        </div>
      `;

      card.querySelector(".mod-card-title")?.addEventListener("click", () => api.openModDetail(mod.slug, "gameDetail"));
      card.querySelector(".btn-mod-details")?.addEventListener("click", () => api.openModDetail(mod.slug, "gameDetail"));
      bindPackSwitch(card.querySelector(".pack-toggle"), {...mod,baseGameSlug:slug});
      card.querySelector(".btn-mod-play")?.addEventListener("click", async () => {
        try {
          setStatus(`Launching ${mod.title}…`);
          const res = await playModWithInputChoice(mod.slug, slug);
          if (!res) return;
          maybeShowLaunchGuidance(res, {
            title: mod.title || mod.slug,
            slug: mod.slug,
          });
          setStatus(`Launched ${mod.title}`);
        } catch (err) {
          setStatus(err.message || String(err), true);
        }
      });
      card.querySelector(".btn-mod-folder")?.addEventListener("click", () => {
        window.playbound.openFolder(mod.installedPath);
      });
      card.querySelector(".btn-mod-uninstall")?.addEventListener("click", async () => {
        if (!(await brandedConfirm({ title: `Uninstall ${mod.title}?`, body: "This removes the mod's files from this PC. The base game stays installed.", confirmLabel: "Uninstall mod", tone: "danger", eyebrow: "Uninstall" }))) return;
        try {
          setStatus(`Removing ${mod.title}…`);
          await window.playbound.uninstallMod(mod.slug);
          setStatus(`Removed ${mod.title}`);
          refresh();
        } catch (err) {
          setStatus(err.message || String(err), true);
        }
      });
      card.querySelector(".btn-mod-install")?.addEventListener("click", async () => {
        setStatus(external ? `Opening download page for ${mod.title}…` : `Installing ${mod.title}…`);
        try {
          const res = await window.playbound.installMod(mod.slug,null,editionId);
          if (res?.status === "external") {
            setStatus("Opened download page in browser.");
            setProgress(null);
          } else if (res?.status === "waiting-base") {
            setStatus(res.external
              ? "Install the base game from the page that just opened. This mod installs automatically once it's detected."
              : "Installing base game first — finish the setup wizard…");
            setProgress(null);
          } else {
            setStatus("Mod install complete");
            setProgress(null);
            refresh();
          }
        } catch (err) {
          setStatus(err.message || String(err), true);
          setProgress(null);
        }
      });

      void window.playbound.getLiveStats?.({ mod: mod.slug }).then((stats) => {
        if (!stats || !card.isConnected) return;
        const titleNode = card.querySelector(".mod-card-title");
        if (!titleNode) return;
        const chip = document.createElement("span");
        chip.className = "playing-now-chip";
        chip.style.marginLeft = "8px";
        chip.textContent = `${formatStatNumber(stats.playingNow)} playing now`;
        titleNode.appendChild(chip);
      });

      modsList.appendChild(card);
    }
  } else {
    modsSec.innerHTML = `
      <div class="tab-panel-header"><h2>Available Mods &amp; Addons</h2></div>
      <div class="tab-empty">
        <div class="tab-empty-icon">${uiIcon("wrench")}</div>
        <h3>No mods listed yet</h3>
        <p>Community mods, maps, and texture packs for ${escapeHtml(detail.title || "this game")} will appear here.</p>
      </div>
    `;
  }
}

  async function playEdition(gameSlug,editionSlug,edition,gameDetail,destination=null){
    try {
      const pickList = (...cands) => {
        for (const c of cands) {
          if (Array.isArray(c) && c.length > 0) return c;
        }
        return [];
      };
      const launched = await maybeOfferPhoneControllerThenPlay(
        {
          title: edition.gameTitle || edition.editionName,
          slug: gameSlug,
          gameSlug,
          editionSlug,
          editionName: edition.editionName,
          features: pickList(edition.features, gameDetail?.features),
          tags: pickList(edition.tags, gameDetail?.tags),
          gameFeatures: pickList(gameDetail?.features),
          gameTags: pickList(gameDetail?.tags),
          controllerSupport: edition.controllerSupport || gameDetail?.controllerSupport,
          hasControllerSupport: edition.hasControllerSupport ?? gameDetail?.hasControllerSupport,
          editionHasControllerSupport: edition.hasControllerSupport,
        },
        async (launchOpts) => {
          setStatus("Checking Java / launching…");
          const res = await window.playbound.play(gameSlug, destination, editionSlug, launchOpts);
          startGameSession(gameSlug, edition.gameTitle || gameSlug, res?.editionSlug || editionSlug);
          maybeShowLaunchGuidance(res, {
            title: edition.editionName || edition.gameTitle || gameSlug,
            slug: gameSlug,
          });
          setStatus(`Launched ${edition.editionName || edition.gameTitle || gameSlug}`);
        },
        gameSlug
      );
      if (!launched) return;
    } catch (err) {
      setStatus(err.message || String(err), true);
    }
}

function addRemotePlay(actions, detail, slug, editionSlug) {
  if (!actions || !state.accountState.connected) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn-secondary";
  button.id = "act-play-remote";
  button.title = "Stream from another PlayBound PC on your account";
  button.textContent = "Play remotely";
  actions.append(button);
  bindRemotePlay(detail, slug, editionSlug, button);
}

function bindRemotePlay(detail, slug, editionSlug = null, button = document.getElementById("act-play-remote")) {
  button?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const originalLabel = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Checking devices…";
    try {
      const res = await window.playbound.remotePlayListDevices();
      if (!res?.ok) throw new Error(res?.error || "Could not load your devices.");
      if (!res.nativeStreamingAvailable) throw Error("Remote Play is unavailable. Check for PlayBound updates.");
      const streaming = await window.playbound.nativeStreaming("clientStatus");
      if (!streaming.supported) throw Error(streaming.error || "Sign in on a Windows PC to play remotely.");
      let devices = (res.devices || []).filter(readyHost);
      if (!devices.length) {
        devices = await streamSetup("waitForHost", {}, btn, detail.title || slug);
        if (!devices || !btn.isConnected) return;
      }
      const startOn = async (device) => {
        if (!btn.isConnected) return;
        btn.disabled = true;
        try {
          if (!streaming.client.includes(device.deviceId) || !streaming.clientInstalled) {
            const linked = await streamSetup("connect", { deviceId: device.deviceId }, btn, detail.title || slug);
            if (!linked || !btn.isConnected) return;
          }
          setStatus(`Asking ${device.name} to start ${detail.title || slug}…`);
          const cancel = document.createElement("button");
          cancel.type = "button";
          cancel.className = btn.className;
          cancel.textContent = "Cancel";
          cancel.onclick = () => {
            cancel.disabled = true;
            void window.playbound.remotePlayCancel();
          };
          btn.after(cancel);
          btn.disabled = true;
          const off = window.playbound.onRemotePlayProgress((text) => setStatus(text));
          const removed = new MutationObserver(() => {
            if (!btn.isConnected) {
              removed.disconnect();
              void window.playbound.remotePlayCancel();
            }
          });
          removed.observe(document.body, { subtree: true, childList: true });
          const started = await window.playbound
            .remotePlayRequest({
              hostDeviceId: device.deviceId,
              gameSlug: slug,
              editionSlug,
            })
            .finally(() => {
              removed.disconnect();
              off();
              cancel.remove();
              btn.disabled = false;
            });
          if (started?.cancelled) {
            setStatus("Connection cancelled.");
            return;
          }
          if (!started?.ok) {
            setStatus(started?.error || "Remote Play failed to start.", true);
            return;
          }
          setStatus("Playing from " + device.name + ".");
        } catch (err) {
          setStatus(err.message || "Could not start Remote Play.", true);
        } finally {
          btn.disabled = false;
        }
      };
      const preferred = localStorage.getItem(
        "pb.streamFrom." + (state.accountState.userId || state.accountState.username || "guest"),
      );
      const target = devices.find((pc) => pc.deviceId === preferred);
      if (target || (devices.length === 1 && !preferred)) {
        await startOn(target || devices[0]);
        return;
      }
      showRemoteDevicePickerModal(devices, startOn);
    } catch (err) {
      setStatus(err.message || String(err), true);
    } finally {
      btn.disabled = false;
      btn.textContent = originalLabel;
    }
  });
}

async function renderGameDetailView(slug, opts = {}) {
  const renderToken = ++detailRenderToken;
  // Clear the previous game's count first: carrying it over flashes an
  // Editions nav entry on a game that turns out to have none.
  if (state.currentDetailSlug !== slug) state.currentDetailEditionCount = 0;
  state.currentDetailSlug = slug;
  const container = views.gameDetail;
  const force = Boolean(opts?.force);
  if (force) {
    cacheInvalidate(`game:${slug}`);
    cacheInvalidate(`editions:${slug}`);
  }
  if (!cachePeek(`game:${slug}`, CACHE_TTL.gameDetail)) {
    discardTrailers(container);
    container.innerHTML = `<p class="view-sub">Loading game details...</p>`;
  }
  const [received, editionsRes] = await Promise.all([
    cacheInvoke(`game:${slug}`, CACHE_TTL.gameDetail, () =>
      window.playbound.getGameDetail(slug)
    ),
    cacheInvoke(`editions:${slug}`, CACHE_TTL.editions, () =>
      window.playbound.getEditions?.(slug)
    ).catch(() => null),
  ]);
  if (renderToken !== detailRenderToken || state.currentView !== "gameDetail") return;
  const detail = received && {...received,mods:received.mods?.filter(m=>!m.editionSlug)};
  if (!detail) {
    container.innerHTML = `<p class="view-sub">Game not found.</p>`;
    return;
  }

  const route = state.currentViewParams;
  if (route?.manage && route.slug === slug && detail.installed) {
    discardTrailers(container);
    const { renderGameManager } = await import("./gameManager.js");
    if (renderToken !== detailRenderToken || state.currentView !== "gameDetail") return;
    renderGameManager(container, received, filterRealEditions(editionsRes?.editions), route.editionSlug, {
      playEdition, hasControls:hasControlBindings(detail), bindRemotePlay
    });
    markViewReady(container, "manage:" + slug);
    return;
  }
  const bgGrad =
    Array.isArray(detail.art) && detail.art.length >= 2
      ? `linear-gradient(135deg, ${detail.art[0]}, ${detail.art[1]})`
      : `linear-gradient(135deg, #312e81, #a78bfa)`;
  const coverUrl = detail.coverImage || "";
  const genreChips = (detail.genres || [])
    .map((g) => `<span class="chip">${escapeHtml(g)}</span>`)
    .join("");
  /*
   * No screenshot strip and no Media tab: the hero holds every trailer and
   * screenshot, so either one would be the same content twice.
   */

  const multiplayer = detail.isMultiplayer ?? detail.multiplayer;
  const activityKey = "game-activity:" + slug;
  const activity = multiplayer ? cachePeek(activityKey, CACHE_TTL.multiplayerActivity)?.data : null;
  const livePromise = multiplayer && cacheInvoke(activityKey, CACHE_TTL.multiplayerActivity, async () =>
    (await window.playbound.getMultiplayerActivity?.({ slug }))?.activity
  ).catch(() => null);

  const editions = filterRealEditions(editionsRes?.editions);
  // The base install stays available without a duplicate Official card.
  const discOnly = needsPcDisc(slug);
  const blockedEdition = ed => ed?.requiresBaseGame && !ed.baseInstalled;
  const hasBase = !discOnly && (editions.length < (editionsRes?.editions?.length || 0) ||
    (editions.some(blockedEdition) && !editions.some(e => e.editionType === "official")));
  const installChoices = hasBase && editions.length
    ? [{editionSlug:"official",editionName:"Base game",isDefault:true,shortDescription:detail.title},...editions]
    : editions;
  // The last game's tab may not exist on this one.
  if (state.detailActiveTab === "editions" && !editions.length) state.detailActiveTab = "overview";
  // Drives whether the Editions nav entry appears for this game.
  state.currentDetailEditionCount = editions.length;
  updateGamesFamilyNav();

  const faqHtml = questionsHtml(detail.faq);

  // The website shows the same notes, each once (platform GameEditorial.tsx).
  const verdict = [detail.qualityBar?.verdict, detail.verdictHighlight]
    .map((text) => (text || "").trim())
    .filter((text, i, all) => text && all.indexOf(text) === i && detail.thatOneThing?.trim() !== text);
  const verdictHtml = verdict.length
    ? `<section class="detail-section detail-about-card" id="detail-verdict">
        <h2 class="detail-section-title">Our Verdict</h2>
        ${verdict.map((text) => `<p class="detail-prose">${escapeHtml(text)}</p>`).join("")}
      </section>`
    : "";

  const thatOneThingHtml = detail.thatOneThing
    ? `<section class="detail-section">
        <div class="detail-one-thing-card">
          <h2 class="game-kicker">${uiIcon("sparkles")} That One Thing</h2>
          <p>${escapeHtml(detail.thatOneThing)}</p>
        </div>
      </section>`
    : "";

  const editionPickerOptions = [
    `<option value="" selected>Choose an edition…</option>`,
    ...installChoices.map(
      (ed) =>
        `<option value="${escapeHtml(ed.editionSlug)}" ${blockedEdition(ed) ? "disabled" : ""}>${escapeHtml(ed.editionName)}${blockedEdition(ed) ? " — Base game required" : ""}${
          ed.isDefault ? " (recommended)" : ""
        }</option>`
    ),
  ].join("");

  const genreFirst = (detail.genres || ["game"])[0]?.toLowerCase() || "game";
  const paid = gameRequiresPurchase(detail);
  const playUrl = !paid && !detail.multiPassExclusive && !detail.installed && !installChoices.length
    ? detail.browserPlayUrl : null;
  const commerceHtml = detail.multiPassExclusive || detail.installed || inLibrary(slug) ? "" : buildGameCommerceHtml(detail, {
    owned: Boolean(detail.installed || detail.pendingInstaller) || inLibrary(slug),
  });
  const listing = pcListing(detail.systemRequirements, null, detail.hardwareFacts);
  const featureChips = (detail.features || [])
    .map((f) => `<li><span aria-hidden="true">${getFeatureIcon(f)}</span>${escapeHtml(f)}</li>`)
    .join("");
  const longRead = detail.longDescription?.trim() || detail.description;

  // A newer render started while this one was fetching — let it win rather
  // than painting stale state over it.
  if (renderToken !== detailRenderToken) return;

  discardTrailers(container);
  container.innerHTML = `

    <!--
      The same framed page as the website: title and tabs on top, then media
      beside a summary card. Change the two together (platform/src/app/game-page.css).
    -->
    <div class="game-studio">
    <header class="game-heading">
      <div>
        <p class="game-kicker">${["Games", ...(detail.genres || []).slice(0, 1)].map(escapeHtml).join(" / ")}</p>
        <h1 class="detail-hero-title">${escapeHtml(detail.title)}</h1>
      </div>
      <div class="game-heading-tools"><button class="btn-secondary" type="button" id="detail-browse-games">Browse games</button></div>
    </header>

    <nav class="detail-tabs" id="detail-tabs">
      <button type="button" class="detail-tab ${state.detailActiveTab === "overview" ? "active" : ""}" data-tab="overview">Overview</button>
      ${editions.length > 0 ? `<button type="button" class="detail-tab ${state.detailActiveTab === "editions" ? "active" : ""}" data-tab="editions">Editions <span class="pb-tab-count">${editions.length}</span></button>` : ""}
      ${detail.mods && detail.mods.length > 0 ? `<button type="button" class="detail-tab ${state.detailActiveTab === "mods" ? "active" : ""}" data-tab="mods">${modsLabel(detail.slug)} <span class="pb-tab-count">${detail.mods.length}</span></button>` : ""}
      ${hasControlBindings(detail) ? `<button type="button" class="detail-tab ${state.detailActiveTab === "controls" ? "active" : ""}" data-tab="controls">Controls</button>` : ""}
      <button type="button" class="detail-tab ${state.detailActiveTab === "install" ? "active" : ""}" data-tab="install">${playUrl ? "How to play" : "Install"}</button>
      <button type="button" class="detail-tab ${state.detailActiveTab === "reviews" ? "active" : ""}" data-tab="reviews">Reviews</button>
      <button type="button" class="detail-tab ${state.detailActiveTab === "achievements" ? "active" : ""}" data-tab="achievements">Achievements</button>
      ${(detail.hasServerBrowser ?? detail.multiplayer) ? `<button type="button" class="detail-tab ${state.detailActiveTab === "servers" ? "active" : ""}" data-tab="servers">Play Online</button>` : ""}
      <button type="button" class="detail-tab ${state.detailActiveTab === "guides" ? "active" : ""}" data-tab="guides">Guides</button>
      <button type="button" class="detail-tab ${state.detailActiveTab === "news" ? "active" : ""}" data-tab="news">News</button>
      <button type="button" class="detail-tab ${state.detailActiveTab === "discussion" ? "active" : ""}" data-tab="discussion">Discussion</button>
    </nav>

    <section class="detail-hero" style="${
      coverUrl ? `background-image:url('${escapeHtml(coverUrl)}')` : `background:${bgGrad}`
    }">
      <div class="detail-hero-inner">
        <p class="game-kicker">${[detail.developer || detail.developerName, detail.releaseYear].filter(Boolean).map((v) => escapeHtml(String(v))).join(" / ")}</p>
        <p class="detail-hero-sub">${escapeHtml(detail.blurb || "")}</p>
        <div class="chip-row">${genreChips}${multiplayer && !detail.features?.some(f => f.trim().toLowerCase() === "multiplayer") ? '<span class="chip chip-accent">Multiplayer</span>' : ""}${detail.testing ? '<span class="chip chip-accent">Testing</span>' : ""}${detail.approxSize ? `<span class="chip">${escapeHtml(detail.approxSize)}</span>` : ""}<span id="detail-ratings-chip"></span></div>
        <div class="detail-hero-actions" id="detail-actions"></div>
        ${featureChips ? `<ul class="game-features" aria-label="Game features">${featureChips}</ul>` : ""}
      </div>
    </section>

    <div class="detail-tab-panels">
      <!-- ── Overview Tab ────────────────────────────────────── -->
      <div class="detail-tab-panel ${state.detailActiveTab === "overview" ? "active" : ""}" data-panel="overview">
        <div class="detail-overview-grid">
          <div class="detail-overview-main">
            ${thatOneThingHtml}
            ${audienceHtml(detail)}
            <div data-game-shelves></div>
            ${catalogStoryHtml(detail.title, longRead, [detail.blurb, detail.tagline, detail.thatOneThing, ...verdict])}
            ${verdictHtml}
            ${faqHtml}
            ${
              detail.masterCopy
                ? `<details class="detail-section game-unlocks" id="detail-unlocks-sec">
                     <summary class="detail-section-title">What this copy unlocks</summary>
                     <div id="detail-unlocks-body"></div>
                   </details>`
                : ""
            }

            <section class="detail-section detail-about-card" id="detail-setup" hidden></section>
            <section class="detail-section detail-about-card" id="detail-graphics" hidden></section>
            <section class="detail-section detail-about-card" id="detail-tuning" hidden></section>
            <section class="detail-section detail-about-card" id="detail-launch-options" hidden></section>
          </div>

          ${buildOverviewSidebarHtml(detail, slug, activity, listing, commerceHtml, editions)}
        </div>
      </div>

      <!-- ── Install Tab ─────────────────────────────────────── -->
      <div class="detail-tab-panel ${state.detailActiveTab === "install" ? "active" : ""}" data-panel="install">
        ${playUrl ? `<section class="detail-section">
          <h2 class="detail-section-title">Play ${escapeHtml(detail.title)} in PlayBound</h2>
          <p class="view-sub">Play Now opens the game fullscreen. Press Esc, hold your game controls button or move the pointer to the top edge. Choose Close game to return to PlayBound.</p>
          <button class="btn-secondary" id="play-previous">Open previous web player</button>
          <p class="view-sub">Use the previous player for saves made there. It uses the original shared web storage on this device.</p>
        </section>` : `
        <div class="tab-panel-header"><h2>How to install ${escapeHtml(detail.title)}${paid || detail.multiPassExclusive ? "" : " for free"}</h2></div>
        <div class="install-header-card">
          <p class="install-header-prose">
            ${
              detail.multiPassExclusive ? "Sign in with the PlayBound account that has access to this exclusive to install it." : discOnly ? "You need an original PC disc. Install the game from your own copy and use Add to Library to locate it. PlayBound downloads only the separate edition." : paid
                ? `PlayBound does not sell ${escapeHtml(detail.title)}. After you buy it, add your existing install to Library or install the PlayBound edition below.`
                : `${escapeHtml(detail.title)} is a free ${escapeHtml(genreFirst)} game released under ${escapeHtml(detail.license || "an open license")}. It runs on ${escapeHtml((detail.platforms || ["Windows"]).join(", "))}, needs about ${escapeHtml(detail.approxSize || "disk space")}, and requires no account or payment.`
            }
          </p>
        </div>

        <div class="detail-sidebar-card" style="margin-bottom:24px">
          ${
            installChoices.length > 1
              ? `<label class="view-sub" for="detail-edition-pick" style="font-weight:700;color:var(--text-main);display:block;margin-bottom:6px">Select Edition to Install</label>
                 <select class="input-text" id="detail-edition-pick" style="max-width:360px;margin-bottom:8px">${editionPickerOptions}</select>
                 <p class="view-sub edition-gate-hint" id="detail-edition-hint" style="margin:0 0 14px">Choose which version to install.</p>`
              : ""
          }
          ${
            detail.addons && detail.addons.length > 0
              ? `<div class="detail-addons-picker" style="margin: 12px 0 16px;">
                 <p style="font-weight:700; margin-bottom:0.5rem; font-size:13px; color:var(--text-main);">Included Downloads & Addons</p>
                 ${detail.addons
                   .map(
                     (a) =>
                       `<label style="display:block; font-size:13px; margin-bottom:0.35rem; color:#e2e8f0; display:flex; align-items:flex-start; gap:0.6rem; cursor:pointer;">
                          <input type="checkbox" class="addon-checkbox" value="${escapeHtml(a.id)}" checked${a.required ? " disabled" : ""} style="margin-top:3px;" />
                          <div>
                            <div style="font-weight:600">${escapeHtml(a.name)}</div>
                            <div style="font-size:11px; color:#a1a1aa;">${escapeHtml(a.description || "")}</div>
                          </div>
                        </label>`
                   )
                   .join("")}
               </div>`
              : ""
          }
          <div class="detail-hero-actions" style="margin:0">
            ${discOnly ? "" : `<button class="btn-primary" type="button" id="install-tab-install">${installChoices.length > 1 ? "Install Selected Edition" : "Install Game"}</button>`}
            <button class="btn-secondary" type="button" id="install-tab-locate">Already installed? Add to Library</button>
            ${detail.website ? `<button class="btn-secondary" type="button" id="install-tab-website">Official website</button>` : ""}
          </div>
          ${gamePlayHintHtml(slug)}
        </div>

        <section class="detail-section">
          <h3 class="detail-section-title">Installation Steps</h3>
          ${buildInstallStepsHtml(detail)}
        </section>`}

      </div>

      <!-- ── Dynamic Subnav Tabs ─────────────────────────────── -->
      <div class="detail-tab-panel ${state.detailActiveTab === "controls" ? "active" : ""}" data-panel="controls" id="detail-controls-sec">${controlsPanelHtml(detail)}</div>
      <div class="detail-tab-panel ${state.detailActiveTab === "servers" ? "active" : ""}" data-panel="servers" id="detail-servers-sec"></div>
      ${editions.length > 0 ? `<div class="detail-tab-panel ${state.detailActiveTab === "editions" ? "active" : ""}" data-panel="editions">
        <section class="detail-section" id="detail-editions-sec">
          <h2 class="detail-section-title">Editions</h2>
          <p class="view-sub">${editions.length === 1 ? "One edition" : `${editions.length} editions`} of ${escapeHtml(detail.title)}. Open ${editions.length === 1 ? "it" : "one"} to see what it changes and how to install it.</p>
          <div class="edition-list" id="detail-editions-list"></div>
        </section>
      </div>` : ""}
      <div class="detail-tab-panel ${state.detailActiveTab === "mods" ? "active" : ""}" data-panel="mods" id="detail-mods-sec"></div>
      <div class="detail-tab-panel ${state.detailActiveTab === "guides" ? "active" : ""}" data-panel="guides" id="detail-guides-sec"><p class="view-sub">Loading guides…</p></div>
      <div class="detail-tab-panel ${state.detailActiveTab === "achievements" ? "active" : ""}" data-panel="achievements" id="detail-achievements-sec">
        <div data-play-awards>Loading achievements…</div>
      </div>
      <div class="detail-tab-panel ${state.detailActiveTab === "news" ? "active" : ""}" data-panel="news" id="detail-news-sec"><p class="view-sub">Loading releases…</p></div>
      <div class="detail-tab-panel ${state.detailActiveTab === "discussion" ? "active" : ""}" data-panel="discussion" id="detail-discussion-sec"><p class="view-sub">Loading discussion…</p></div>
      <div class="detail-tab-panel ${state.detailActiveTab === "reviews" ? "active" : ""}" data-panel="reviews" id="detail-reviews-sec"><p class="view-sub">Loading reviews…</p></div>
    </div>

    </div>

    ${
      installChoices.length > 1
        ? `<!--
             Edition chooser. The hero's install button opens this rather than
             bouncing the player to the Install tab with an error, which is
             what it used to do: the button says install, so it should lead to
             installing something.
           -->
           <div class="modal-overlay" id="modal-edition-pick">
             <div class="modal-card">
               <div class="modal-header">
                 <h2 class="modal-title">Choose an edition</h2>
                 <button type="button" class="modal-close" id="btn-close-edition-pick">${uiIcon("x")}</button>
               </div>
               <div class="modal-body">
                 <p class="view-sub" style="margin:0 0 14px">
                   ${installChoices.length} ways to play ${escapeHtml(detail.title)}. Each installs separately, so you can keep more than one.
                 </p>
                 <div class="edition-choice-list">
                   ${installChoices
                     .map(
                       (ed) => `
                     <div class="edition-choice" data-edition="${escapeHtml(ed.editionSlug)}">
                       <div class="edition-choice-main">
                         <div class="edition-choice-head">
                           <span class="edition-choice-title">${escapeHtml(ed.editionName)}</span>
                           ${ed.isDefault ? `<span class="chip chip-accent edition-choice-chip">Recommended</span>` : ""}
                         </div>
                         ${
                           ed.shortDescription || ed.description
                             ? `<p class="edition-choice-desc">${escapeHtml(ed.shortDescription || ed.description)}</p>`
                             : ""
                         }
                       </div>
                       <div class="edition-choice-actions">
                         <button type="button" class="btn-secondary btn-sm" data-edition-details="${escapeHtml(ed.editionSlug)}">${ed.editionSlug==="official"?"Back to game":"Details"}</button>
                         ${blockedEdition(ed) ? '<span class="view-sub">Base game required</span>' : `<button type="button" class="btn-primary btn-sm" data-edition-install="${escapeHtml(ed.editionSlug)}">Install</button>`}
                       </div>
                     </div>`
                     )
                     .join("")}
                 </div>
               </div>
             </div>
           </div>`
        : ""
    }
  `;

  const editionsList = document.getElementById("detail-editions-list");
  mountHeroMedia(container, detail, classifyMediaUrl, isPlayableVideo, src => resizedImageUrl(src, 128));
  mountGamePage(container, detail);
  document.getElementById("detail-browse-games")?.addEventListener("click", () => api.navigateTo("games"));
  if (editionsList && editions.length > 0) {
    for(const ed of editions) {
      const card=editionCard(ed,{game:detail,needsBase:blockedEdition(ed)},()=>api.openEditionDetail(slug,ed.editionSlug));
      const row=card.querySelector(".edition-actions");
      const installed=detail.installedEditions?.some(i=>i.editionSlug===ed.editionSlug&&i.exe&&!i.pending);
      const button=row.querySelector("button");
      button.textContent=installed?"Play":"Install";
      button.onclick=async e=>{
        e.stopPropagation();
        button.disabled=true;
        try{
          if(installed)await playEdition(slug,ed.editionSlug,ed,detail);
          else if(detail.multiPassExclusive||blockedEdition(ed))api.openEditionDetail(slug,ed.editionSlug);
          else await runInstallGated(ed.editionSlug);
        }finally{button.disabled=false}
      };
      const open=document.createElement("button");
      open.className="edition-link";open.textContent=ed.editionName;
      card.querySelector("h3").replaceChildren(open);
      if(installed){
        if(ed.editionParty&&state.accountState.connected){
          const party=document.createElement("button");party.className="btn-secondary btn-sm";row.append(party);
          wireParty(party,slug,ed.editionSlug,ed.editionName,api,setStatus);
        }
        const remove=document.createElement("button");remove.className="btn-danger btn-sm";remove.textContent="Uninstall";
        remove.onclick=async e=>{
          e.stopPropagation();
          if(!await brandedConfirm({title:"Uninstall "+ed.editionName+"?",body:"This removes the selected edition from this PC.",confirmLabel:"Uninstall"}))return;
          remove.disabled=true;
          try{
            const result=await window.playbound.uninstall(slug,ed.editionSlug);
            if(result?.status==="incomplete")setStatus(result.warning||"Uninstall incomplete.",true);
            if(state.currentDetailSlug===slug&&state.currentView==="gameDetail")await api.renderGameDetailView(slug,{force:true});
          }catch(err){setStatus(err.message,true)}finally{remove.disabled=false}
        };
        row.append(remove);
      }
      editionsList.append(card);
    }
    moveShelf(container,"editions",editionsList,"Editions");
  }
  mountCircle(container,{slug,title:detail.title,online:Boolean((detail.partyLaunchable??multiplayer)&&state.accountState.connected&&partyAllowed(detail,state.accountState)),servers:!!(detail.hasServerBrowser??detail.multiplayer),api,report:setStatus,
    join:async r=>{try{await maybeOfferPhoneControllerThenPlay(detail,async opts=>{
      const res=await window.playbound.play(slug,{host:r.host,port:r.port,mod:r.mod||undefined},r.editionSlug||null,opts);
      startGameSession(slug,detail.title,res?.editionSlug||null);
      maybeShowLaunchGuidance(res,{title:detail.title,slug,address:r.host+":"+r.port});
    },slug)}catch(err){setStatus(err.message,true)}}});

  paintMasterCopyUnlocks(detail);
  bindGameCommerce(detail);

  // Sidebar link handlers
  document.getElementById("sidebar-link-website")?.addEventListener("click", () => {
    if (detail.website) window.playbound.openExternal(detail.website, { campaign: "launcher_sidebar", content: slug });
  });
  document.getElementById("sidebar-link-discord")?.addEventListener("click", () => {
    const d = detail.discord || detail.discordInvite;
    if (d) window.playbound.openDiscordInvite(d);
  });
  document.getElementById("sidebar-link-github")?.addEventListener("click", () => {
    if (detail.githubRepo) window.playbound.openExternal(`https://github.com/${detail.githubRepo}`, { campaign: "launcher_sidebar", content: slug });
  });

  /**
   * Which edition to install, or null when the player has not chosen yet.
   */
  function selectedEditionSlug() {
    const pick = document.getElementById("detail-edition-pick");
    if (pick) return pick.value || null;
    const def = installChoices.find((e) => e.isDefault && !blockedEdition(e)) || installChoices.find(e => !blockedEdition(e));
    return def?.editionSlug || null;
  }

  /** Keep Install inert until an edition is picked, and say why. */
  function syncInstallGate() {
    const pick = document.getElementById("detail-edition-pick");
    const btn = document.getElementById("install-tab-install");
    if (!pick || !btn) return;
    const chosen = Boolean(pick.value);
    btn.disabled = !chosen;
    btn.title = chosen ? "" : "Choose an edition first";
    const hint = document.getElementById("detail-edition-hint");
    if (hint) hint.hidden = chosen;
  }

  function selectedAddons() {
    const checkboxes = document.querySelectorAll(".addon-checkbox");
    return Array.from(checkboxes).filter(cb => cb.checked).map(cb => cb.value);
  }

  async function runInstall(editionSlug) {
    if (blockedEdition(editions.find(e => e.editionSlug === editionSlug))) return api.openEditionDetail(slug, editionSlug);
    const lockKey = `${slug}::${editionSlug || ""}`;
    if (installingKeys.has(lockKey)) return;
    installingKeys.add(lockKey);
    const btn = document.getElementById("install-tab-install");
    if (btn) btn.disabled = true;
    setStatus("Starting install…");
    setProgress("indeterminate");
    try {
      cacheInvalidate(`game:${slug}`);
      cacheInvalidate(`editions:${slug}`);
      const addons = selectedAddons();
      const res = await window.playbound.install(slug, null, hasBase && editionSlug === "official" ? null : editionSlug || null, addons);
      cacheInvalidate(`game:${slug}`);
      cacheInvalidate(`editions:${slug}`);
      if (res.status === "installed") {
        setStatus("Install complete!");
        setProgress(null);
        api.renderGameDetailView(slug, { force: true });
      } else if (res.status === "installer-opened") {
        setStatus(slug === "firestorm" ? "Select Firestorm in Totem Arts Game Centre and choose Install. If needed, use Locate in Library when it finishes." : "Installer opened — waiting for installer to finish…");
        setProgress(null);
        api.renderGameDetailView(slug, { force: true });
      } else if (res.status === "external") {
        setStatus("Opened download page.");
        setProgress(null);
      } else if (res.status === "cancelled") {
        setStatus(res.note || "Install cancelled.");
        setProgress(null);
        if (btn) btn.disabled = false;
      }
    } catch (err) {
      setStatus(err.message || String(err), true);
      setProgress(null);
      if (btn) btn.disabled = false;
    } finally {
      installingKeys.delete(lockKey);
    }
  }

  function openEditionPicker() {
    document.getElementById("modal-edition-pick")?.classList.add("open");
  }

  function closeEditionPicker() {
    document.getElementById("modal-edition-pick")?.classList.remove("open");
  }

  /**
   * Install, asking which edition first when there is a real choice.
   *
   * `fromPicker` is how the modal's own buttons skip the prompt they just
   * answered — without it, choosing an edition would reopen the chooser.
   */
  async function runInstallGated(editionSlug = null, fromPicker = false) {
    if (editionSlug) {
      await runInstall(editionSlug);
      return;
    }
    const ed = selectedEditionSlug();
    if (installChoices.length > 1 && !ed && !fromPicker) {
      openEditionPicker();
      return;
    }
    await runInstall(ed);
  }

  document.getElementById("detail-edition-pick")?.addEventListener("change", syncInstallGate);
  syncInstallGate();

  // ── Edition chooser ──────────────────────────────────────────────────────
  document.getElementById("btn-close-edition-pick")?.addEventListener("click", closeEditionPicker);
  document.getElementById("modal-edition-pick")?.addEventListener("click", (e) => {
    // Backdrop only — a click inside the card must not dismiss it.
    if (e.target.id === "modal-edition-pick") closeEditionPicker();
  });
  document.querySelectorAll("[data-edition-install]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const ed = btn.dataset.editionInstall;
      closeEditionPicker();
      // Keep the Install tab's picker in step, so the two never disagree
      // about which edition the player chose.
      const pick = document.getElementById("detail-edition-pick");
      if (pick) {
        pick.value = ed;
        syncInstallGate();
      }
      await runInstallGated(ed, true);
    });
  });
  document.querySelectorAll("[data-edition-details]").forEach((btn) => {
    btn.addEventListener("click", () => {
      closeEditionPicker();
      if(hasBase && btn.dataset.editionDetails==="official")return;
      api.openEditionDetail(slug, btn.dataset.editionDetails);
    });
  });

  document.getElementById("install-tab-install")?.addEventListener("click", () => {
    void runInstallGated();
  });
  document.getElementById("install-tab-locate")?.addEventListener("click", () => {
    (document.getElementById("act-library") || document.getElementById("act-locate"))?.click();
  });
  document.getElementById("install-tab-website")?.addEventListener("click", () => {
    if (detail.website) {
      window.playbound.openExternal(detail.website, {
        campaign: "launcher_game_website",
        content: slug,
      });
    }
  });
  void mountGameActivity(container, slug, detail.title, detail.steamAppId || detail.launcherInstall?.steamAppId || state.catalogCache?.find?.(g=>g.slug===slug)?.steamAppId);

  /*
   * Live stats, folded in whenever they land. The page has already painted by
   * now, so a slow counting query costs a late-appearing number rather than a
   * page that never arrives.
   */
  if (livePromise) void livePromise.then((stats) => {
    if (!stats || renderToken !== detailRenderToken) return;
    const slot = document.getElementById("detail-activity-slot");
    if (slot) slot.innerHTML = multiplayerActivityHtml(stats, slug);
  });

  // Guides / news / discussion / reviews (lazy fill)
  void (async () => {
    const guidesSec = document.getElementById("detail-guides-sec");
    const newsSec = document.getElementById("detail-news-sec");
    const discussionSec = document.getElementById("detail-discussion-sec");
    const reviewsSec = document.getElementById("detail-reviews-sec");
    const [guidesRes, releasesRes, discussionsRes, reviewsRes, ratingsRes] = await Promise.all([
      window.playbound.getGameGuides?.(slug) || Promise.resolve({ guides: [] }),
      window.playbound.getGameReleases?.(slug) || Promise.resolve({ releases: [] }),
      window.playbound.getGameDiscussions?.(slug) || Promise.resolve({ topics: [] }),
      window.playbound.getGameReviews?.(slug) || Promise.resolve({ reviews: [] }),
      window.playbound.getGameRatings?.(slug) || Promise.resolve(null),
    ]);
    if (renderToken !== detailRenderToken) return;
    const ratingsChip = document.getElementById("detail-ratings-chip");
    if (ratingsChip) {
      ratingsChip.innerHTML = ratingChipsHtml(ratingsRes);
      ratingsChip.querySelector("[data-ratings-jump]")?.addEventListener("click", () => {
        document.querySelector('[data-tab="reviews"]')?.click();
      });
    }
    if (guidesSec) mountGuides(guidesSec, guidesRes?.guides || [], "/games/"+encodeURIComponent(slug));
    const releases = releasesRes?.releases || [];
    if (newsSec) {
      if (!releases.length) {
        newsSec.innerHTML = `
          <div class="tab-panel-header"><h2>Updates &amp; Changelogs</h2></div>
          <div class="tab-empty">
            <div class="tab-empty-icon">${uiIcon("newspaper")}</div>
            <h3>No GitHub release notes found</h3>
            <p>Check the official project website for development news and update history.</p>
            ${
              detail.website
                ? `<button class="btn-secondary btn-sm" id="news-website">Visit official site ↗</button>`
                : ""
            }
          </div>
        `;
        document.getElementById("news-website")?.addEventListener("click", (e) => {
          e.preventDefault();
          window.playbound.openExternal(detail.website, {
            campaign: "launcher_game_website",
            content: slug,
          });
        });
      } else {
        newsSec.innerHTML = `
          <div class="tab-panel-header">
            <h2>Updates &amp; Changelogs</h2>
            ${detail.website ? `<button class="btn-secondary btn-sm" id="news-website">Official Site ↗</button>` : ""}
          </div>
          <div class="releases-feed">${releases
            .map(
              (r) =>
                `<div class="release-full-card">
                  <div class="release-header">
                    <div style="display:flex;align-items:center;gap:8px">
                      <span class="chip chip-accent">${escapeHtml(r.tagName || "update")}</span>
                      <span class="release-title">${escapeHtml(r.name || r.tagName)}</span>
                    </div>
                    <span class="release-date">${
                      r.publishedAt ? escapeHtml(new Date(r.publishedAt).toLocaleDateString()) : ""
                    }</span>
                  </div>
                  <div class="release-body">${escapeHtml(r.body || "No changelog text provided.")}</div>
                  <div style="margin-top:auto;padding-top:10px">
                    <button class="btn-secondary btn-sm" data-ext="${escapeHtml(r.url)}" type="button">View Release on GitHub ↗</button>
                  </div>
                </div>`
            )
            .join("")}</div>`;
        newsSec.querySelectorAll("[data-ext]").forEach((a) => {
          a.addEventListener("click", (e) => {
            e.preventDefault();
            window.playbound.openExternal(a.dataset.ext, {
              campaign: "launcher_github",
              content: slug,
            });
          });
        });
        document.getElementById("news-website")?.addEventListener("click", (e) => {
          e.preventDefault();
          window.playbound.openExternal(detail.website, {
            campaign: "launcher_game_website",
            content: slug,
          });
        });
      }
    }
    if (discussionSec) {
      const topics = discussionsRes?.topics || [];
      if (!topics.length) {
        discussionSec.innerHTML = `
          <div class="tab-panel-header"><h2>Community Discussion</h2></div>
          <div class="tab-empty">
            <div class="tab-empty-icon">${uiIcon("feedback")}</div>
            <h3>No discussions yet</h3>
          </div>
        `;
      } else {
        discussionSec.innerHTML = `
          <div class="tab-panel-header">
            <h2>Community Discussion</h2>
          </div>
          <div class="discussions-list">${topics
            .map(
              (t) =>
                `<details class="discussion-full-card"><summary>
                  <div class="discussion-main">
                    <div style="display:flex;align-items:center;gap:8px">
                      ${t.isPinned ? uiIcon("pin") : ""}
                      ${t.category ? `<span class="chip" style="font-size:10px;padding:2px 6px">${escapeHtml(t.category)}</span>` : ""}
                      <span class="discussion-title">${escapeHtml(t.title)}</span>
                    </div>
                    <div class="discussion-meta">
                      <span>${escapeHtml(t.username || "Player")}</span>
                      ${t.isSolved ? `<span style="color:#34d27b;font-weight:700">· Solved</span>` : ""}
                    </div>
                  </div>
                  <div class="chip">${Number(t.replyCount) || 0} replies</div>
                </summary><div class="community-body">${escapeHtml(t.body || "No post text available.")}</div></details>`
            )
            .join(
              ""
            )}</div>`;
      }
      addThreadActions(discussionSec,discussionsRes);
    }
    if (reviewsSec) {
      const reviews = reviewsRes?.reviews || [];
      if (!reviews.length) {
        reviewsSec.innerHTML = `
          ${ratingsPanelHtml(ratingsRes, { artwork: detail.screenshots?.[0] || detail.coverImage, subject: detail.title || "this game" })}
          <div class="tab-panel-header"><h2>Player Reviews</h2></div>
          <div class="tab-empty">
            <div class="tab-empty-icon">${uiIcon("favorites")}</div>
            <h3>No reviews written yet</h3>
          </div>
        `;
      } else {
        const avgScore = (reviews.reduce((acc, r) => acc + (Number(r.rating) || 5), 0) / reviews.length).toFixed(1);
        reviewsSec.innerHTML = `
          ${ratingsPanelHtml(ratingsRes, { artwork: detail.screenshots?.[0] || detail.coverImage, subject: detail.title || "this game" })}
          <div class="tab-panel-header">
            <h2>Player Reviews</h2>
          </div>
          <div class="reviews-summary-card">
            <div class="reviews-summary-score">
              <span>${uiIcon("favorites")} ${avgScore}</span>
              <span class="reviews-summary-outof">/ 5.0 (${reviews.length} ${reviews.length === 1 ? "review" : "reviews"})</span>
            </div>
          </div>
          <div class="reviews-list">${reviews
            .map(
              (r) =>
                `<div class="review-full-card">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
                    <div style="display:flex;align-items:center;gap:8px">
                      <span class="review-rating-stars">${ratingStars(r.rating)}</span>
                      <strong style="font-size:15px">${escapeHtml(r.title || "Review")}</strong>
                    </div>
                    <span style="font-size:11.5px;color:var(--text-dim)">${
                      r.createdAt ? escapeHtml(new Date(r.createdAt).toLocaleDateString()) : ""
                    }</span>
                  </div>
                  <p class="detail-prose" style="font-size:13.5px">${escapeHtml(r.body || "")}</p>
                  <div style="display:flex;align-items:center;justify-content:space-between;margin-top:auto;font-size:12px;color:var(--text-muted)">
                    <span>${escapeHtml(r.username || "Verified Player")}</span>
                  </div>
                </div>`
            )
            .join(
              ""
            )}</div>`;
      }
      bindRatingsPanel(reviewsSec, window.playbound.openExternal);
    }
  })();

  void api.fillGameHardwareCompat(slug, "detail-hw-compat-body", null, listing);
  if(detail.installed) {
    const base=detail.installedEditions?.find(e=>e.editionSlug==="official"&&!e.pending);
    const selected=base?.editionSlug||detail.installedEditionSlug||"official";
    mountDetailSaves("detail-hw-compat-body",detail,selected);
  }
  mountEditionSetup(container.querySelector("#detail-setup"),received,editions,detail.installedEditionSlug || "official");
  void mountGraphicsEnhancement(document.getElementById("detail-graphics"), slug);
  void mountHardwareDefaults(document.getElementById("detail-tuning"), slug);
  void mountLaunchOptions(document.getElementById("detail-launch-options"), slug);
  bindSoundtrack(container, window.playbound.openExternal, { campaign: "launcher_soundtrack", content: slug });
  document.getElementById("detail-tabs")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-tab]");
    if (!btn) return;
    state.detailActiveTab = btn.dataset.tab;
    container.querySelectorAll(".detail-tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.tab === state.detailActiveTab);
    });
    container.querySelectorAll(".detail-tab-panel").forEach((p) => {
      p.classList.toggle("active", p.dataset.panel === state.detailActiveTab);
    });
  });

  const actions = document.getElementById("detail-actions");
  const canParty=state.accountState.connected && Boolean(detail.partyLaunchable ?? multiplayer);
  if (playUrl) {
    actions.innerHTML = `
      <button type="button" class="btn-success" id="act-play">Play Now</button>
      ${libraryButtonHtml("act-library")}
      ${canParty ? '<button class="btn-secondary" id="act-create-party">Create Party</button>' : ""}
    `;
    bindAccountLibraryButton(document.getElementById("act-library"), {
      slug, name: detail.title, webOnly: true,
    });
    document.getElementById("play-previous").onclick = () => window.playbound.openExternal(playUrl, {skipUtm:true});
    bindBrowserPlay(document.getElementById("act-play"), slug);
  } else if (detail.installed) {
    const outcast = slug === "star-wars-jedi-knight-ii" && window.playbound.platform.getOS() === "windows" &&
      ["official", "base"].includes(detail.installedEditionSlug || "official");
    if (editions.length) {
      const selected = detail.installedEditionSlug || "official";
      const edition = editions.find(ed => ed.editionSlug === selected);
      const choice = document.createElement("button");
      choice.type = "button";
      choice.className = "desk-choice";
      const count = new Set((detail.installedEditions || []).filter(i => i.exe && !i.pending).map(i => i.editionSlug)).size;
      choice.innerHTML = `<span><small>${count > 1 ? count + " installed editions" : "Installed"}</small>${escapeHtml(edition?.editionName || (selected === "official" ? "Base game" : selected))}</span><strong>Switch edition</strong>`;
      const art = edition?.heroImage || edition?.coverImage || detail.coverImage;
      if (art) {
        const thumb = document.createElement("img");
        thumb.src = art;
        thumb.alt = "";
        thumb.onerror = () => thumb.remove();
        choice.prepend(thumb);
      }
      choice.onclick = () => container.querySelector('#detail-tabs [data-tab="editions"]')?.click();
      container.querySelector(".detail-hero-inner .detail-hero-sub").after(choice);
    }
    actions.insertAdjacentHTML("beforebegin", `<div class="desk-installed"><strong>Installed</strong><span data-time-for="${escapeHtml(detail.installedEditionSlug || "official")}"></span></div>`);
    actions.innerHTML = `
      <button class="btn-success" id="act-play">${outcast ? "Single Player" : "Play Now"}</button>
      ${outcast ? '<button class="btn-secondary" id="act-jk2-mp">Multiplayer</button>' : ""}
      ${canParty ? `<button class="btn-secondary" id="act-create-party">Start Party</button>` : ""}
      <button class="btn-secondary desk-manage" id="act-manage">Manage</button>
      ${gamePlayHintHtml(slug)}
    `;
    const launchInstalled = async (multiplayer) => {
      try {
        const launched = await maybeOfferPhoneControllerThenPlay(
          detail,
          async (launchOpts) => {
            setStatus("Checking Java / launching…");
            const res = await window.playbound.play(slug, null, outcast ? detail.installedEditionSlug : null, multiplayer ? { ...launchOpts, jk2Multiplayer: true } : launchOpts);
            startGameSession(slug, detail.title || slug, res?.editionSlug || null);
            maybeShowLaunchGuidance(res, {
              title: detail.title || slug,
              slug,
            });
            setStatus(`Launched ${detail.title || slug}`);
          },
          slug
        );
        if (!launched) return;
      } catch (err) {
        setStatus(err.message || String(err), true);
      }
    };
    document.getElementById("act-play").addEventListener("click", () => launchInstalled(false));
    document.getElementById("act-jk2-mp")?.addEventListener("click", () => launchInstalled(true));
    document.getElementById("act-manage").onclick = () =>
      api.navigateTo("gameDetail",{slug,manage:true,editionSlug:detail.installedEditionSlug});
  } else if (detail.pendingInstaller && !needsPcDisc(slug)) {
    const locateLabel = selectExecutableLabel();
    actions.innerHTML = `
      <button class="btn-primary" id="act-locate">${locateLabel}</button>
      <button class="btn-secondary" id="act-dismiss-pending">Dismiss</button>
      <button class="btn-secondary" id="act-install">Re-run installer</button>
      ${canParty ? `<button class="btn-secondary" id="act-create-party">Create Party</button>` : ""}
    `;
    setStatus(
      detail.scanning
        ? `Looking for ${detail.title}…`
        : `${detail.title} is in Library — ${selectExecutableLabel().toLowerCase()} if the scan missed it.`
    );
    document.getElementById("act-locate").addEventListener("click", async () => {
      setStatus("Looking for install…");
      try {
        cacheInvalidate(`game:${slug}`);
        cacheInvalidate(`editions:${slug}`);
        const res = await window.playbound.locateExe(slug);
        cacheInvalidate(`game:${slug}`);
        cacheInvalidate(`editions:${slug}`);
        if (res?.status === "cancelled") {
          setStatus("Locate cancelled.");
          return;
        }
        setStatus("Install located — added to library.");
        setProgress(null);
        api.renderGameDetailView(slug, { force: true });
        if (state.currentView === "library") api.renderLibraryView();
      } catch (err) {
        setStatus(err.message || String(err), true);
        setProgress(null);
      }
    });
    document.getElementById("act-dismiss-pending").addEventListener("click", async () => {
      if (!(await brandedConfirm({ title: `Remove ${detail.title} from Library?`, body: "PlayBound stops tracking this game. The game's files stay where they are on this PC.", confirmLabel: "Remove from Library", icon: "disk" }))) return;
      cacheInvalidate(`game:${slug}`);
      cacheInvalidate(`editions:${slug}`);
      await window.playbound.dismissPendingInstall?.(slug);
      cacheInvalidate(`game:${slug}`);
      cacheInvalidate(`editions:${slug}`);
      api.renderGameDetailView(slug, { force: true });
      if (state.currentView === "library") api.renderLibraryView();
    });
    document.getElementById("act-install").addEventListener("click", async () => {
      await runInstallGated();
    });
  } else {
    /*
     * Paid titles send the player to a store. Engines that need a paid
     * original still require purchase, so they do not get Install here either
     * — the overview buy box points at that original. Free titles install.
     * Add to Library stays in every case so a copy they own can still be
     * found on this PC (scan first, then the game folder picker).
     */
    const choosable = installChoices.length > 1;
    const physical=needsPcDisc(slug);
    const copy=physical ? detail.commerce?.physicalCopies?.[0] : null;
    const buy = physical ? copy || detail.commerce?.ebaySearch?.pc : detail.commerce?.buy;
    const paidHero = !detail.multiPassExclusive && gameRequiresPurchase(detail);
    const getGameBtn = physical && buy?.url
      ? `<button class="btn-primary" id="act-get-game">PC disc on eBay${copy ? " · "+escapeHtml(formatCents(copy.priceCents)) : ""}</button>`
      : buy?.url
        ? `<button class="btn-primary" id="act-get-game">Get Game — ${escapeHtml(formatCents(buy.priceCents))}${saleSuffixHtml(buy.listPriceCents, buy.percentOff)}</button>`
        : "";
    
    const activeInstall = state.installQueue?.active?.slug === slug ? state.installQueue.active : null;
    const queuedInstall = state.installQueue?.queued?.find((q) => q.slug === slug);
    const inQueue = activeInstall || queuedInstall;
    let installBtnLabel = choosable ? (enabled("catalog") ? "Install options" : "Choose an edition") : "Install Game";
    let installBtnClass = "btn-primary";
    if (activeInstall) {
      const verb =
        activeInstall.phase === "extracting"
          ? "Unpacking"
          : activeInstall.phase === "downloading"
          ? "Downloading"
          : activeInstall.phase === "resolving"
          ? "Preparing"
          : "Installing";
      installBtnLabel = `${uiIcon("zap")} ${verb}${activeInstall.pct ? ` (${activeInstall.pct}%)` : "…"}`;
      installBtnClass = "btn-primary btn-install-active";
    } else if (queuedInstall) {
      installBtnLabel = `${uiIcon("zap")} Queued (#${queuedInstall.queuePosition || 1} in queue)`;
      installBtnClass = "btn-secondary btn-install-queued";
    }

    /*
     * A game can require purchase and still have nowhere to buy it.
     *
     * getGameBtn is empty without a store URL, and Install is suppressed for
     * anything requiring purchase — so such an entry rendered with no primary
     * action and no reason for its absence, which reads as a broken page.
     * Wolfenstein 3D via ECWolf sits in exactly that state: tier VALUE, no
     * price, no buy link.
     *
     * Name what is needed instead of showing nothing. The requirement is
     * already resolved server-side, so say which game it is when we know.
     */
    const requiredTitles = (detail?.commerce?.requires || [])
      .map((dep) => String(dep?.label || "").trim())
      .filter((label) => label && label !== (detail.title || ""));
    const noStoreNoteHtml = physical ? '<p class="detail-commerce-note">Original PC disc required. Already have it? Locate your installed copy.</p>' :
      paidHero && !buy?.url
        ? `<p class="detail-commerce-note">${escapeHtml(
            requiredTitles.length
              ? `This needs ${requiredTitles.join(" and ")}, which PlayBound does not sell. Own it already? Add it to your library below.`
              : "This one needs to be bought elsewhere and PlayBound has no store link for it yet. Own it already? Add it to your library below."
          )}</p>`
        : "";

    actions.innerHTML = paidHero
      ? `
      ${getGameBtn}
      ${noStoreNoteHtml}
      ${libraryButtonHtml("act-library")}
      ${canParty ? `<button class="btn-secondary" id="act-create-party">Create Party</button>` : ""}
    `
      : `
      <button class="${installBtnClass}" id="act-install" title="${inQueue ? "Click to view queue" : ""}">${installBtnLabel}</button>
      ${libraryButtonHtml("act-library")}
      ${canParty ? `<button class="btn-secondary" id="act-create-party">Create Party</button>` : ""}
    `;
    const storeButton=document.getElementById("act-get-game");
    storeButton?.addEventListener("click", () => openStoreUrl(buy?.url));
    if(storeButton&&paidHero&&!physical&&!requiredTitles.length&&state.accountState?.connected){
      const userId=state.accountState.userId;
      void cacheInvoke("ownedStore",CACHE_TTL.cloudLibrary,()=>window.playbound.ownedStoreLibrary()).then(result=>{
        if(!storeButton.isConnected||userId!==state.accountState?.userId||!result?.libraries?.some(lib=>lib.games.some(g=>g.catalogSlug===slug)))return;
        const view=document.createElement("button");
        view.className="btn-primary";view.textContent="View your store copies";
        view.onclick=()=>api.navigateTo("library",{section:"owned",focusGame:slug,force:true});
        storeButton.replaceWith(view);
      }).catch(()=>{});
    }
    bindAccountLibraryButton(document.getElementById("act-library"), {
      slug,
      name: detail.title,
      rerender: () => api.renderGameDetailView(slug, { force: true }),
    });
    document.getElementById("act-install")?.addEventListener("click", async () => {
      if (inQueue) {
        toggleQueuePopover();
        return;
      }
      await runInstallGated();
    });
  }

  if (!playUrl) addRemotePlay(actions, detail, slug, detail.installedEditionSlug || null);
  if(detail.multiPassExclusive)bindExclusiveAccess(container,actions,slug,()=>state.accountState,refreshMultiPass);
  watchPartyAccess(document.getElementById("act-create-party"),()=>state.accountState.connected && partyAllowed(detail,state.accountState));
  const selectedPartyEdition = detail.installed && editions.find(e => e.editionSlug === detail.installedEditionSlug && e.editionParty);
  bindGamePartyButton(document.getElementById("act-create-party"), {
    gameSlug: slug, editionSlug: selectedPartyEdition?.editionSlug,
    title: selectedPartyEdition?.editionName || detail.title, bridge: window.playbound,
    navigate: (_view, params) => api.openPartyHere(params.partyId), report: setStatus,
    refresh: () => api.refreshFriendsData?.(),
  });

  if (!playUrl) addInstallPicker(actions,slug,undefined,detail.title);

  const modsSec=document.getElementById("detail-mods-sec");
  populateMods(modsSec,detail,slug,()=>api.renderGameDetailView(slug,{force:true}));
  moveShelf(container,"mods",modsSec.querySelector(".mod-cards-grid"),modsLabel(slug));

  async function loadDetailServers() {
    const sSec = document.getElementById("detail-servers-sec");
    if (!sSec) return;
    sSec.innerHTML = `<p class="view-sub">Loading live servers…</p>`;
    const serversRes = await window.playbound.getServers(slug);
    if (serversRes.supported && serversRes.servers?.length > 0) {
      const allServers = uniqueServers(serversRes.servers).filter(s=>s.host&&s.port>0&&s.gameType!=="steam-concurrent").slice(0,40);
      const latency=new Map();
      if(window.playbound.pingHosts) void window.playbound.pingHosts(allServers.map(s=>({host:s.host,port:s.port,id:serverInfo(s).endpoint}))).then(results=>{
        for(const r of results||[])if(Number.isFinite(r.ms))latency.set(r.id,r.ms);
        for(const node of sSec.querySelectorAll("[data-latency]")){
          const ms=latency.get(node.dataset.latency);
          node.textContent=ms==null?"Ping unavailable":ms+" ms";
        }
      }).catch(()=>{});

      function paintDetailServers() {
        const { sort, sortDir } = detailServersSort;
        const dir = sortDir === "asc" ? 1 : -1;
        const sorted = allServers.slice().sort((a, b) => {
          if (sort === "players") {
            return dir * ((Number(a.players) || 0) - (Number(b.players) || 0));
          }
          const av = sort === "map" ? a.map || "" : a.name || "";
          const bv = sort === "map" ? b.map || "" : b.name || "";
          return dir * String(av).localeCompare(String(bv), undefined, { sensitivity: "base" });
        });
        const totalPlayers = sorted.reduce((n, s) => n + (Number(s.players) || 0), 0);
        const header = (key, label) => {
          const active = detailServersSort.sort === key;
          const arrow = active ? (detailServersSort.sortDir === "asc" ? " ↑" : " ↓") : "";
          return `<th class="sortable${active ? " sorted" : ""}" data-sort="${key}">${escapeHtml(label)}${arrow}</th>`;
        };
        sSec.innerHTML = `
          <div class="tab-panel-header">
            <h2>Live Servers</h2>
            <span class="tab-panel-meta">${totalPlayers} player${totalPlayers === 1 ? "" : "s"} · ${sorted.length} server${sorted.length === 1 ? "" : "s"}</span>
          </div>
          <div class="detail-servers-header">
            <button class="btn-secondary btn-sm" id="detail-servers-refresh" type="button">Refresh</button>
          </div>
          <table class="server-table">
            <thead>
              <tr>
                ${header("name", "Server Name")}
                ${header("players", "Players")}
                ${header("map", "Map")}<th>Ping</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${sorted
                .map(
                  (s) => `
                <tr>
                  <td style="overflow-wrap:anywhere;white-space:normal"><strong>${escapeHtml(serverInfo(s).title)}</strong><br><small>${escapeHtml(serverInfo(s).endpoint)}</small></td>
                  <td>${s.players == null ? "—" : `${s.players}/${s.maxPlayers ?? "—"}`}</td>
                  <td>${escapeHtml(s.map || "Standard")}</td><td data-latency="${escapeHtml(serverInfo(s).endpoint)}">${latency.has(serverInfo(s).endpoint)?latency.get(serverInfo(s).endpoint)+" ms":"Ping unavailable"}</td>
                  <td>
                    <button class="btn-primary btn-sm btn-join-s" data-host="${escapeHtml(s.host)}" data-port="${Number(s.port) || 0}" data-mod="${escapeHtml(s.mod || "")}">Join</button>
                  </td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
        `;
        document.getElementById("detail-servers-refresh")?.addEventListener("click", () => {
          loadDetailServers();
        });
        sSec.querySelectorAll("th.sortable").forEach((th) => {
          th.addEventListener("click", () => {
            const key = th.dataset.sort;
            if (detailServersSort.sort === key) {
              detailServersSort.sortDir = detailServersSort.sortDir === "asc" ? "desc" : "asc";
            } else {
              detailServersSort.sort = key;
              detailServersSort.sortDir = state.SERVER_SORT_DEFAULT_DIR[key] || "asc";
            }
            paintDetailServers();
          });
        });
        sSec.querySelectorAll(".btn-join-s").forEach((b) => {
          b.addEventListener("click", async () => {
            const host = b.dataset.host;
            const port = Number(b.dataset.port);
            await maybeOfferPhoneControllerThenPlay(detail, async (launchOpts) => {
              const res = await window.playbound.play(slug, {
                host,
                port,
                mod: b.dataset.mod || undefined,
              }, null, launchOpts);
              startGameSession(slug, detail.title || slug, res?.editionSlug || null);
              maybeShowLaunchGuidance(res, {
                title: detail.title || slug,
                slug,
                address: host && port ? `${host}:${port}` : host || null,
              });
            }, slug);
          });
        });
      }

      paintDetailServers();
    } else if (detail.hasServerBrowser ?? detail.multiplayer) {
      sSec.innerHTML = `
        <div class="tab-panel-header">
          <h2>Live Servers</h2>
          <button class="btn-secondary btn-sm" id="detail-servers-refresh" type="button">Refresh</button>
        </div>
        <div class="tab-empty">
          <div class="tab-empty-icon">${uiIcon("radar")}</div>
          <h3>No live servers listed right now</h3>
          <p>Community servers come and go. Refresh in a moment, or start a party and let PlayBound host one.</p>
        </div>
      `;
      document.getElementById("detail-servers-refresh")?.addEventListener("click", () => {
        loadDetailServers();
      });
    } else {
      sSec.innerHTML = `<p class="view-sub">This title doesn't list dedicated servers.</p>`;
    }
  }

  void loadDetailServers();
  markViewReady(container, slug);
}

async function renderModDetailView(slug) {
  state.currentModDetailSlug = slug;
  const container = views.modDetail;
  if (!container) return;
  if (!cachePeek(`mod:${slug}`, CACHE_TTL.modDetail)) {
    discardTrailers(container);
    container.innerHTML = `<p class="view-sub">Loading mod details...</p>`;
  }

  const detail = await cacheInvoke(`mod:${slug}`, CACHE_TTL.modDetail, () =>
    window.playbound.getModDetail?.(slug)
  );
  if (state.currentView !== "modDetail" || state.currentModDetailSlug !== slug) return;
  if (!detail) {
    container.innerHTML = `<p class="view-sub">Mod not found.</p>`;
    return;
  }

  const bgGrad =
    Array.isArray(detail.art) && detail.art.length >= 2
      ? `linear-gradient(135deg, ${detail.art[0]}, ${detail.art[1]})`
      : `linear-gradient(135deg, #312e81, #a78bfa)`;
  const coverUrl = detail.coverImage || detail.baseGame?.coverImage || "";

  const faqHtml = questionsHtml(detail.faq);

  const installSteps = (detail.installSteps || [])
    .map(
      (step, i) =>
        `<div class="faq-card"><h3>Step ${i + 1}</h3><p>${escapeHtml(step.text || "")}${
          step.command ? `<br/><code>${escapeHtml(step.command)}</code>` : ""
        }</p></div>`
    )
    .join("");

  const shots = (detail.screenshots || [])
    .slice(0, 12)
    .map(
      (src) =>
        `<a class="shot-thumb" href="${escapeHtml(src)}" data-ext="${escapeHtml(src)}"><img src="${escapeHtml(src)}" alt="" loading="lazy" /></a>`
    )
    .join("");

  const external = detail.downloadKind === "external";
  const sourceNotice = detail.installUnavailableReason;
  const overview = detail.overview;
  const score = overview?.soundtrack;
  const baseTitle = detail.baseGame?.title || detail.baseGame?.slug || "";

  discardTrailers(container);
  container.innerHTML = `
    <div class="game-studio">
    <header class="game-heading">
      <div><p class="game-kicker">Mods</p>
      <h1 class="detail-hero-title">${escapeHtml(detail.title)}</h1></div>
      <div class="game-heading-tools"><button type="button" class="btn-secondary" id="mod-back-game">Back to game</button></div>
    </header>
    <section class="detail-hero" style="${
      coverUrl ? `background-image:url('${escapeHtml(coverUrl)}')` : `background:${bgGrad}`
    }">
      <div class="detail-hero-inner">
        <p class="game-kicker">${escapeHtml(baseTitle)} mod</p>
        <p class="detail-hero-sub">${escapeHtml(detail.tagline || "")}</p>
        <div class="detail-hero-actions" id="mod-detail-actions"></div>
      </div>
    </section>

    <nav class="detail-tabs" id="mod-detail-tabs">
      <button type="button" class="detail-tab ${state.modDetailActiveTab === "overview" ? "active" : ""}" data-tab="overview">Overview</button>
      <button type="button" class="detail-tab ${state.modDetailActiveTab === "install" ? "active" : ""}" data-tab="install">Install</button>
      <button type="button" class="detail-tab ${state.modDetailActiveTab === "media" ? "active" : ""}" data-tab="media">Media</button>
      <button type="button" class="detail-tab ${state.modDetailActiveTab === "faq" ? "active" : ""}" data-tab="faq">FAQ</button>
      <button type="button" class="detail-tab ${state.modDetailActiveTab === "guides" ? "active" : ""}" data-tab="guides">Guides</button>
    </nav>

    <div class="detail-tab-panels">
      <div class="detail-tab-panel ${state.modDetailActiveTab === "overview" ? "active" : ""}" data-panel="overview">
        <div class="detail-overview-grid"><div class="detail-overview-main">
        ${
          detail.whatItChanges
            ? `<section class="detail-section"><h2 class="detail-section-title">What it changes</h2><p>${escapeHtml(
                detail.whatItChanges
              )}</p></section>`
            : ""
        }
          ${catalogStoryHtml(detail.title, detail.longDescription || detail.description, [detail.tagline, detail.whatItChanges])}
        ${
          detail.compatibility
            ? `<section class="detail-section"><h2 class="detail-section-title">Compatibility</h2><p>${escapeHtml(
                detail.compatibility
              )}</p></section>`
            : ""
        }
          </div>
          <aside class="detail-overview-sidebar">
            ${overview ? hardwareHtml("mod", overview.listing, overview.scope) : ""}
            ${score ? soundtrackHtml(score.title, score.soundtrack, score.source) : ""}
            <section class="detail-section"><h2 class="detail-section-title">Mod details</h2>
              <p>${escapeHtml([detail.developerName, detail.releaseYear, detail.approxSize].filter(Boolean).join(" · "))}</p>
              <p>${escapeHtml(baseTitle ? "For "+baseTitle : "See installation requirements")}</p>
            </section>
          </aside>
        </div>
      </div>
      <div class="detail-tab-panel ${state.modDetailActiveTab === "install" ? "active" : ""}" data-panel="install">
        <section class="detail-section">
          <h2 class="detail-section-title">${external ? "Download" : "Install"}</h2>
          <p class="view-sub">${
            sourceNotice ? escapeHtml(sourceNotice) : external
              ? "Follow the author’s installation instructions. This project may use its own installer or an in-game content manager."
              : `Installs into ${escapeHtml(detail.installRelativePath || "mods")} for ${escapeHtml(
                  baseTitle || "the base game"
                )}.`
          }</p>
          ${sourceNotice ? "" : installSteps || "<p class=\"view-sub\">No extra install steps listed.</p>"}
        </section>
      </div>
      <div class="detail-tab-panel ${state.modDetailActiveTab === "media" ? "active" : ""}" data-panel="media">
        ${
          shots
            ? `<section class="detail-section"><h2 class="detail-section-title">Screenshots</h2><div class="shot-row">${shots}</div></section>`
            : `<p class="view-sub">No media yet.</p>`
        }
      </div>
      <div class="detail-tab-panel ${state.modDetailActiveTab === "faq" ? "active" : ""}" data-panel="faq">
        ${faqHtml || `<p class="view-sub">No FAQ yet.</p>`}
      </div>
      <div class="detail-tab-panel ${state.modDetailActiveTab === "guides" ? "active" : ""}" data-panel="guides" id="mod-detail-guides-sec"><p class="view-sub">Loading guides…</p></div>
    </div>
    </div>
  `;

  const guidesSec = document.getElementById("mod-detail-guides-sec");
  mountHeroMedia(container, {...detail,coverImage:coverUrl}, classifyMediaUrl, isPlayableVideo, src => resizedImageUrl(src, 128));
  mountGamePage(container, detail, detail.baseGame);
  const back = document.getElementById("mod-back-game");
  const parentSlug = detail.baseGameSlug || detail.baseGame?.slug;
  if (overview && parentSlug) {
    void fillGameHardwareCompat(parentSlug, "mod-hw-compat-body", overview.editionSlug, overview.listing, overview.modSlugs);
    bindSoundtrack(container, window.playbound.openExternal, { campaign: "launcher_soundtrack", content: slug });
  }
  if (back && parentSlug) back.onclick=()=>api.openGameDetail(parentSlug, "modDetail");
  else back?.remove();
  void (async () => {
    const guidesRes =
      (await window.playbound.getModGuides?.(slug)) || { guides: [] };
    if (guidesSec) mountGuides(guidesSec, guidesRes?.guides || [], "/mods/"+encodeURIComponent(slug));
  })();

  container.querySelectorAll("a.shot-thumb").forEach((a) => {
    a.addEventListener("click", (e) => {
      e.preventDefault();
      window.playbound.openExternal(a.dataset.ext);
    });
  });
  document.getElementById("mod-detail-tabs")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-tab]");
    if (!btn) return;
    state.modDetailActiveTab = btn.dataset.tab;
    container.querySelectorAll(".detail-tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.tab === state.modDetailActiveTab);
    });
    container.querySelectorAll(".detail-tab-panel").forEach((p) => {
      p.classList.toggle("active", p.dataset.panel === state.modDetailActiveTab);
    });
  });

  const actions = document.getElementById("mod-detail-actions");
  if (!actions) return;

  if (sourceNotice && !detail.installed) {
    actions.innerHTML = `<p class="view-sub" role="status">${escapeHtml(sourceNotice)}</p>`;
    return;
  }

  if (detail.installed && (!external || sourceNotice)) {
    actions.innerHTML = `
      ${detail.loadsWithBaseGame ? '<button id="mod-pack-toggle"></button>' : '<button class="btn-success" id="mod-act-play">Play</button>'}
      ${
        detail.installedPath
          ? `<button class="btn-secondary" id="mod-act-folder">${
              window.playbound.platform.getOS() === "macos" ? "Open in Finder" : "Open Folder"
            }</button>`
          : ""
      }
      <button class="btn-danger" id="mod-act-uninstall">Uninstall</button>
      ${detail.loadsWithBaseGame ? `<p class="view-sub">Switch this pack on or off while the game is closed. Play the base game to use your selection.</p>` : ""}
    `;
    bindPackSwitch(document.getElementById("mod-pack-toggle"), detail);
    document.getElementById("mod-act-play")?.addEventListener("click", async () => {
      try {
        setStatus(`Launching ${detail.title}…`);
        const res = await playModWithInputChoice(slug, detail.baseGame?.slug || detail.baseGameSlug);
        if (!res) return;
        maybeShowLaunchGuidance(res, {
          title: detail.title || slug,
          slug,
        });
        setStatus(`Launched ${detail.title}`);
      } catch (err) {
        setStatus(err.message || String(err), true);
      }
    });
    document.getElementById("mod-act-folder")?.addEventListener("click", () => {
      if (detail.installedPath) window.playbound.openFolder(detail.installedPath);
    });
    document.getElementById("mod-act-uninstall")?.addEventListener("click", async () => {
      if (!(await brandedConfirm({ title: `Uninstall ${detail.title}?`, body: "This removes the mod's files from this PC. The base game stays installed.", confirmLabel: "Uninstall mod", tone: "danger", eyebrow: "Uninstall" }))) return;
      try {
        setStatus(`Removing ${detail.title}…`);
        await window.playbound.uninstallMod(slug);
        setStatus(`Removed ${detail.title}`);
        api.renderModDetailView(slug);
      } catch (err) {
        setStatus(err.message || String(err), true);
      }
    });
    document.getElementById("mod-act-reinstall")?.addEventListener("click", async () => {
      try {
        setStatus(`Installing ${detail.title}…`);
        await window.playbound.installMod(slug);
        setStatus(`Installed ${detail.title}`);
        setProgress(null);
        api.renderModDetailView(slug);
      } catch (err) {
        setStatus(err.message || String(err), true);
        setProgress(null);
      }
    });
  } else {
    actions.innerHTML = `
      <button class="btn-primary" id="mod-act-install">${
        external ? "Open download page" : "Install"
      }</button>
      ${
        detail.baseGame?.slug
          ? `<button class="btn-secondary" id="mod-act-base">View base game</button>`
          : ""
      }
    `;
    document.getElementById("mod-act-install")?.addEventListener("click", async () => {
      try {
        setStatus(external ? `Opening download page for ${detail.title}…` : `Installing ${detail.title}…`);
        const result = await window.playbound.installMod(slug);
        if (result?.status === "external") {
          setStatus("Opened download page in browser.");
          setProgress(null);
        } else if (result?.status === "waiting-base") {
          setStatus(result.external
            ? "Install the base game from the page that just opened. This mod installs automatically once it's detected."
            : "Installing base game first — finish the setup wizard…");
          setProgress(null);
        } else {
          setStatus(`Installed ${detail.title}`);
          setProgress(null);
          api.renderModDetailView(slug);
        }
      } catch (err) {
        setStatus(err.message || String(err), true);
        setProgress(null);
      }
    });
    document.getElementById("mod-act-base")?.addEventListener("click", () => {
      if (detail.baseGame?.slug) api.openGameDetail(detail.baseGame.slug, "modDetail");
    });
  }
  if (detail.installed) {
    const recovery = document.createElement("div");
    recovery.id = "mod-rollback-controls";
    recovery.className = "detail-section";
    // The actions move to the header on other tabs. Keep recovery with the install summary.
    container.querySelector(".detail-overview-sidebar .detail-hero-inner").after(recovery);
    mountModRollback(recovery, slug, {
      api: window.playbound,
      confirm: brandedConfirm,
      notify: setStatus,
      onRestored: () => {
        cacheInvalidate(`mod:${slug}`);
        cacheInvalidate("installedMods");
        if (state.currentView === "modDetail" && state.currentModDetailSlug === slug) {
          void api.renderModDetailView(slug);
        }
      },
    });
  }
  markViewReady(container, slug);
}

let editionDetailRenderToken = 0;

async function renderEditionDetailView(gameSlug, editionSlug, opts = {}) {
  const container = views.editionDetail;
  if (!container) return;
  const renderToken = ++editionDetailRenderToken;
  const force = Boolean(opts?.force);
  if (force) {
    cacheInvalidate(`game:${gameSlug}`);
    cacheInvalidate(`editions:${gameSlug}`);
  }
  discardTrailers(container);
  container.innerHTML = `<p class="view-sub">Loading edition…</p>`;

  state.editionDetailActiveTab = state.editionDetailActiveTab || "overview";

  const liveKey = `live:${gameSlug}:${editionSlug}`;
  const livePromise = cacheInvoke(liveKey, CACHE_TTL.liveStatsEdition, () =>
    window.playbound.getLiveStats?.({ game: gameSlug, edition: editionSlug })
  ).catch(() => null);
  const [editionsRes, gameDetail] = await Promise.all([
    Promise.resolve(window.playbound.getEditions?.(gameSlug)).catch(() => null),
    cacheInvoke(`game:${gameSlug}`, CACHE_TTL.gameDetail, () => window.playbound.getGameDetail(gameSlug)).catch(() => null),
  ]);
  if (renderToken !== editionDetailRenderToken || state.currentView !== "editionDetail") return;
  const liveStats = cachePeek(liveKey, CACHE_TTL.liveStatsEdition)?.data || null;
  const allEditions = filterRealEditions(editionsRes?.editions);
  const edition = allEditions.find((e) => e.editionSlug === editionSlug);
  if (!edition) {
    // A cached card or deep link may outlive an edition. Replace the dead
    // route so Back returns to the list. Never install a different edition.
    state.currentEditionDetail = null;
    const previous = state.navStack.at(-1);
    if (previous?.view === "gameDetail" && previous.params.slug === gameSlug) return api.goBack();
    return api.openGameDetail(gameSlug, previous?.view, { replace: true });
  }

  const siblings = allEditions.filter((e) => e.editionSlug !== editionSlug);

  const coverUrl =
    edition.heroImage || edition.coverImage || gameDetail?.heroImage || gameDetail?.coverImage || "";
  const art = Array.isArray(gameDetail?.art) ? gameDetail.art : null;
  const bgGrad =
    art && art.length >= 2
      ? `linear-gradient(135deg, ${art[0]}, ${art[1]})`
      : `linear-gradient(135deg, #312e81, #a78bfa)`;

  const links = edition.links || gameDetail?.links || {};
  const linkButtons = [
    ["Website", links.website || gameDetail?.website],
    ["Discord", links.discord || gameDetail?.discord || gameDetail?.discordInvite],
    ["Wiki", links.wiki],
    ["GitHub", links.github || (gameDetail?.githubRepo ? `https://github.com/${gameDetail.githubRepo}` : null)],
    ["Forum", links.forum],
  ]
    .filter(([, url]) => url)
    .map(
      ([label, url]) =>
        `<button type="button" class="btn-secondary btn-sm" data-ext="${escapeHtml(url)}">${escapeHtml(label)}</button>`
    )
    .join("");

  const editionInstalled = Boolean(
    (gameDetail?.installedEditions || []).some(
      (e) => e.editionSlug === editionSlug && e.exe
    )
  );
  /*
   * Editions themselves are free; the game they build on may not be. Point
   * at where to buy it, unless the player already has it.
   */
  const missingBase = edition.requiresBaseGame && !edition.baseInstalled;
  const externalInstaller = edition.installMethod === "external_installer" ||
    (edition.installMethod === "manual" && edition.installAction?.method === "external_installer");
  const otherBase = externalInstaller && edition.installConfig?.external_installer?.requiredGameSlug;
  const installer = edition.installConfig?.playbound_installer;
  const ownMediaOnly = otherBase || (installer?.verifiesOwnership && installer.kind === "direct-installer" && !installer.requiresBaseDir);
  const baseSlug = otherBase || gameSlug;
  const baseTitle = otherBase ? edition.requiredGameTitle || otherBase : gameDetail?.title || edition.gameTitle || gameSlug;
  const requiredTitle = escapeHtml(baseTitle);
  const baseAction = '<button type="button" class="btn-secondary" data-add-base>Add base game</button>';
  const prerequisiteHtml = `<div class="edition-prerequisite">
    <strong>${requiredTitle} is required</strong>
    <p>Install the base game first. Already have it? PlayBound can find it on this PC.</p>
    ${baseAction}
    <button type="button" class="btn-primary" data-open-required-base>Go to ${requiredTitle}</button>
  </div>`;
  const baseBuy = gameDetail?.commerce?.buy;
  const baseOwned = Boolean(gameDetail?.installed || gameDetail?.pendingInstaller) || inLibrary(gameSlug);
  const buyBaseGameBtn =
    missingBase && gameRequiresPurchase(gameDetail) && baseBuy?.url && !baseOwned
      ? `<button class="btn-secondary" id="edition-buy-base" title="${escapeHtml(
          `${gameDetail?.title || "The base game"} is sold separately`
        )}">Buy Base Game — ${escapeHtml(formatCents(baseBuy.priceCents))}</button>`
      : "";

  const playSteps = Array.isArray(edition.installAction?.steps)
    ? edition.installAction.steps
    : Array.isArray(edition.installConfig?.playbound_installer?.steps)
      ? edition.installConfig.playbound_installer.steps
      : [];
  const playStepsHtml = playSteps.length
    ? `<ol class="edition-play-steps">${playSteps
        .map(
          (step, i) =>
            `<li><span class="edition-step-n">${i + 1}</span><div><p>${escapeHtml(
              step.text || ""
            )}</p>${
              step.command
                ? `<code class="edition-step-cmd">${escapeHtml(step.command)}</code>`
                : ""
            }</div></li>`
        )
        .join("")}</ol>`
    : "";
  const installNote =
    edition.installAction?.note || edition.installConfig?.playbound_installer?.note || "";
  const reqNotes = edition.requirements?.notes || "";
  const size = downloadSize(edition.sizeMB || (otherBase ? null : gameDetail?.approxSize));
  const verification = editionVerificationLabel(edition);
  const sizeText = size ? "~" + size : "—";

  const featureItems = (edition.features || [])
    .map(
      (f) => `<li class="edition-feature-card">
        <span class="edition-feature-icon" aria-hidden="true">${getFeatureIcon(f)}</span>
        <span class="edition-feature-text">${escapeHtml(f)}</span>
      </li>`
    )
    .join("");

  const listing = pcListing(edition.requirements, otherBase ? null : gameDetail?.systemRequirements, edition.hardwareFacts, gameDetail?.title);

  const hasMultiplayer=Boolean(edition.editionParty||edition.hasServerBrowser);
  const editionMods=(gameDetail?.mods||[]).filter(m=>m.editionSlug===editionSlug);
  const hasMods=editionMods.length>0;
  const editionControls = hasControlBindings(edition) ? controlsPanelHtml(edition) : "";
  if ((!hasMods && state.editionDetailActiveTab === "mods") ||
      (!hasMultiplayer && state.editionDetailActiveTab === "servers") ||
      (!editionControls && state.editionDetailActiveTab === "controls")) state.editionDetailActiveTab = "overview";

  discardTrailers(container);
  container.innerHTML = `
    <div class="game-studio">
    <header class="game-heading">
      <div>
        <p class="game-kicker">${["Games", gameDetail?.title || edition.gameTitle].filter(Boolean).map(escapeHtml).join(" / ")}</p>
        <h1 class="detail-hero-title">${escapeHtml(edition.editionName)}</h1>
      </div>
      <div class="game-heading-tools"><button class="btn-secondary" type="button" id="edition-back-game">Back to ${escapeHtml(gameDetail?.title || "game")}</button></div>
    </header>

    <nav class="detail-tabs" id="edition-detail-tabs">
      <button type="button" class="detail-tab ${state.editionDetailActiveTab === "overview" ? "active" : ""}" data-tab="overview">Overview</button>
      ${hasMods ? `<button type="button" class="detail-tab ${state.editionDetailActiveTab === "mods" ? "active" : ""}" data-tab="mods">${modsLabel(gameSlug)}</button>` : ""}
      ${editionControls ? `<button type="button" class="detail-tab ${state.editionDetailActiveTab === "controls" ? "active" : ""}" data-tab="controls">Controls</button>` : ""}
      <button type="button" class="detail-tab ${state.editionDetailActiveTab === "install" ? "active" : ""}" data-tab="install">Install</button>
      <button type="button" class="detail-tab ${state.editionDetailActiveTab === "reviews" ? "active" : ""}" data-tab="reviews">Reviews</button>
      <button type="button" class="detail-tab ${state.editionDetailActiveTab === "achievements" ? "active" : ""}" data-tab="achievements">Achievements</button>
      ${hasMultiplayer ? `<button type="button" class="detail-tab ${state.editionDetailActiveTab === "servers" ? "active" : ""}" data-tab="servers">Play Online</button>` : ""}
      <button type="button" class="detail-tab ${state.editionDetailActiveTab === "guides" ? "active" : ""}" data-tab="guides">Guides</button>
      <button type="button" class="detail-tab ${state.editionDetailActiveTab === "news" ? "active" : ""}" data-tab="news">News</button>
      <button type="button" class="detail-tab ${state.editionDetailActiveTab === "discussion" ? "active" : ""}" data-tab="discussion">Discussion</button>
    </nav>

    <section class="detail-hero" style="${
      coverUrl ? `background-image:url('${escapeHtml(coverUrl)}')` : `background:${bgGrad}`
    }">
      <div class="detail-hero-inner">
        <p class="game-kicker">${[edition.developerName, edition.releaseYear].filter(Boolean).map((v) => escapeHtml(String(v))).join(" / ")}</p>
        <p class="detail-hero-sub">${escapeHtml(edition.shortDescription || "")}</p>
        <div class="chip-row">
          <span class="chip">${escapeHtml(edition.editionType || "edition")}</span>
          ${
            verification
              ? `<span class="chip">${escapeHtml(verification)}</span>`
              : ""
          }
          ${sizeText !== "—" ? `<span class="chip">${escapeHtml(sizeText)}</span>` : ""}
          <span id="edition-ratings-chip"></span>
        </div>
        ${editionInstalled && !missingBase ? `<div class="desk-installed"><strong>Installed</strong><span data-time-for="${escapeHtml(editionSlug)}"></span></div>` : ""}
        ${otherBase ? `<p class="edition-prerequisite">The installer needs a copy of ${escapeHtml(edition.requiredGameTitle || otherBase)}.</p>` : ""}
        <div class="detail-hero-actions">
          ${
            missingBase ? prerequisiteHtml + buyBaseGameBtn : editionInstalled
              ? `<button class="btn-success" id="edition-play">Play Now</button>`
              : `<button class="btn-primary" id="edition-install">Install this edition</button>
                 ${libraryButtonHtml("edition-library")}
                 ${buyBaseGameBtn}`
          }
          ${editionInstalled ? `<button class="btn-secondary desk-manage" id="edition-manage">Manage</button>` : ""}
        </div>
      </div>
    </section>

    <!-- ── Tab Panels ───────────────────────────────────────── -->
    <div class="detail-tab-panels">
      <!-- Overview Panel -->
      <div class="detail-tab-panel ${state.editionDetailActiveTab === "overview" ? "active" : ""}" data-panel="overview">
        <div class="detail-overview-grid">
          <div class="detail-overview-main">
            ${
              featureItems
                ? `<section class="detail-section detail-about-card detail-features-section">
                     <div class="detail-section-heading">
                       <div>
                         <h2 class="detail-section-title">What makes it different</h2>
                       </div>
                       <span class="detail-section-count">${(edition.features || []).length}</span>
                     </div>
                     <ul class="feature-list">${featureItems}</ul>
                   </section>`
                : ""
            }

            ${
              playStepsHtml
                ? `<section class="detail-section"><h2 class="detail-section-title">How to get playing</h2>${playStepsHtml}${
                    installNote ? `<p class="view-sub" style="margin-top:10px">${escapeHtml(installNote)}</p>` : ""
                  }${
                    reqNotes ? `<p class="edition-req-note">${escapeHtml(reqNotes)}</p>` : ""
                  }</section>`
                : ""
            }

            ${audienceHtml(edition)}

            ${catalogStoryHtml(edition.editionName, edition.longDescription || edition.description, [edition.shortDescription])}
            ${questionsHtml(edition.faq)}

          </div>

          <aside class="detail-overview-sidebar">
            ${playtimeHtml(edition.completionTimes)}
            <div id="edition-activity-slot">${liveStats ? buildActivityPanelHtml(liveStats, "Edition Activity") : ""}</div>
            <div data-play-stats></div>
            ${hardwareHtml("edition", listing)}
            ${edition.soundtrack ? soundtrackHtml(edition.editionName, edition.soundtrack)
              : ownMediaOnly ? "" : soundtrackHtml(gameDetail?.title, gameDetail?.soundtrack, "Base game")}

            <div class="detail-sidebar-card pb-facts">
              <h2>Edition details</h2>
              <details class="pb-fact">${detailSummary("book","About this release",edition.releaseYear || edition.version)}<div>
              <div class="detail-sidebar-row">
                <span class="detail-sidebar-label">Base Game</span>
                <span class="detail-sidebar-val"><a href="#" id="sidebar-base-game-link" style="color:var(--accent-light);text-decoration:none;font-weight:600">${escapeHtml(otherBase ? edition.requiredGameTitle || otherBase : gameDetail?.title || gameSlug)}</a></span>
              </div>
              ${!missingBase && (!edition.baseInstalled || otherBase) ? baseAction : ""}
              <div class="detail-sidebar-row">
                <span class="detail-sidebar-label">Install Method</span>
                <span class="detail-sidebar-val">${escapeHtml(edition.installMethod || "Direct Download")}</span>
              </div>
              <div class="detail-sidebar-row">
                <span class="detail-sidebar-label">Size</span>
                <span class="detail-sidebar-val">${escapeHtml(sizeText)}</span>
              </div>
              ${serverCapacityRow(edition.serverCapacity)}
              ${edition.developerName ? `<div class="detail-sidebar-row">
                <span class="detail-sidebar-label">Developer</span>
                <span class="detail-sidebar-val">${escapeHtml(edition.developerName)}</span>
              </div>` : ""}
              <div class="detail-sidebar-row">
                <span class="detail-sidebar-label">Edition release year</span>
                <span class="detail-sidebar-val">${escapeHtml(String(edition.releaseYear || "Unknown"))}</span>
              </div>
              <div class="detail-sidebar-row">
                <span class="detail-sidebar-label">License</span>
                <span class="detail-sidebar-val">${escapeHtml(edition.license || gameDetail?.license || "Free")}</span>
              </div>
              ${edition.version ? `<div class="detail-sidebar-row">
                <span class="detail-sidebar-label">Version</span>
                <span class="detail-sidebar-val">${escapeHtml(String(edition.version))}</span>
              </div>` : ""}
              </div></details>
              ${savesFact()}
            </div>
            <section class="detail-section">
              <h2 class="detail-section-title">PlayBound Certification</h2>
              <div class="detail-sidebar-card" style="padding:16px;">
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">
                  <span class="chip">${escapeHtml(verification || "Unverified")}</span>
                  ${edition.verified !== false && edition.verifiedAt ? `<span class="view-sub" style="font-size:12px">Last checked ${escapeHtml(edition.verifiedAt.slice(0, 10))}</span>` : ""}
                </div>
                ${edition.verificationNote ? `<p class="detail-prose" style="margin-top:6px">${escapeHtml(edition.verificationNote)}</p>` : ""}
              </div>
            </section>

            ${
              Array.isArray(edition.credits) && edition.credits.length > 0
                ? `<div class="detail-sidebar-card">
                     <div class="detail-sidebar-title"><span>Credits</span></div>
                     <div style="display:flex;flex-direction:column;gap:8px;margin-top:10px">
                       ${edition.credits
                         .map(
                           (c) =>
                             `<div><div style="font-weight:600;font-size:13px;color:var(--text-main);">${escapeHtml(c.name)}</div>${
                               c.role ? `<div style="font-size:11px;color:var(--text-muted);">${escapeHtml(c.role)}</div>` : ""
                             }</div>`
                         )
                         .join("")}
                     </div>
                   </div>`
                : ""
            }

            ${
              siblings.length > 0
                ? `<div class="detail-sidebar-card">
                     <div class="detail-sidebar-title">
                       ${uiIcon("grid", "", 18)}
                       <span>Other Editions (${siblings.length})</span>
                     </div>
                     <div style="display:flex;flex-direction:column;gap:8px;margin-top:10px">
                       ${siblings
                         .slice(0, 4)
                         .map(
                           (sib) =>
                             `<div class="edition-sidebar-item" data-sibling-slug="${escapeHtml(sib.editionSlug)}" style="padding:8px 10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);border-radius:8px;cursor:pointer;">
                               <div style="font-weight:600;font-size:13px;color:var(--text-main);">${escapeHtml(sib.editionName)}</div>
                               <div style="font-size:11px;color:var(--text-muted);">${escapeHtml(sib.editionType || "edition")}</div>
                             </div>`
                         )
                         .join("")}
                     </div>
                   </div>`
                : ""
            }

            ${
              linkButtons
                ? `<div class="detail-sidebar-card">
                     <div class="detail-sidebar-title">
                       ${uiIcon("link", "", 18)}
                       <span>Links & Community</span>
                     </div>
                     <div class="detail-web-tabs" style="margin-top:10px">${linkButtons}</div>
                   </div>`
                : ""
            }
          </aside>
        </div>
      </div>

      <!-- Install Panel -->
      ${editionControls ? `<div class="detail-tab-panel ${state.editionDetailActiveTab === "controls" ? "active" : ""}" data-panel="controls">${editionControls}</div>` : ""}
      <div class="detail-tab-panel ${state.editionDetailActiveTab === "install" ? "active" : ""}" data-panel="install">
        <div class="tab-panel-header"><h2>Installation &amp; Setup for ${escapeHtml(edition.editionName)}</h2></div>
        <div class="install-header-card">
          <p class="install-header-prose">
            ${escapeHtml(edition.editionName)} is a ${escapeHtml(edition.editionType || "community")} edition for ${escapeHtml(gameDetail?.title || gameSlug)}.
            ${edition.installMethod ? `It uses ${escapeHtml(edition.installMethod)}.` : ""}
          </p>
          <div style="display:flex;gap:10px;margin-top:16px;">
            ${
              missingBase ? prerequisiteHtml : editionInstalled
                ? `<button class="btn-success" id="install-tab-play">Play Now</button>
                   <button class="btn-secondary" id="install-tab-manage">Manage</button>`
                : `<button class="btn-primary" id="install-tab-install-btn">Install Edition</button>
                   <button class="btn-secondary" id="install-tab-locate-btn">Already installed? Add to Library</button>`
            }
          </div>
        </div>
        ${
          playStepsHtml
            ? `<div class="detail-sidebar-card" style="margin-top:20px;padding:20px;">
                 <h3 style="font-size:16px;font-weight:700;margin-bottom:12px;">Step-by-Step Instructions</h3>
                 ${playStepsHtml}
                 ${installNote ? `<p class="view-sub" style="margin-top:12px">${escapeHtml(installNote)}</p>` : ""}
               </div>`
            : ""
        }
      </div>

      <!-- Other Panels -->
      <div class="detail-tab-panel ${state.editionDetailActiveTab === "servers" ? "active" : ""}" data-panel="servers" id="edition-servers-sec">
        <div class="tab-panel-header"><h2>${escapeHtml(edition.editionName)} Servers</h2></div>
        <p class="view-sub">Looking for dedicated servers for this edition...</p>
      </div>

      <div class="detail-tab-panel ${state.editionDetailActiveTab === "mods" ? "active" : ""}" data-panel="mods" id="edition-mods-sec">
        <div class="tab-panel-header"><h2>Compatible Mods &amp; Addons</h2></div>
        <p class="view-sub">Loading mods for this edition…</p>
      </div>

      <div class="detail-tab-panel ${state.editionDetailActiveTab === "guides" ? "active" : ""}" data-panel="guides" id="edition-guides-sec">
        <p class="view-sub">Loading guides…</p>
      </div>

      <div class="detail-tab-panel ${state.editionDetailActiveTab === "achievements" ? "active" : ""}" data-panel="achievements" id="edition-achievements-sec">
        <div data-play-awards>Loading achievements…</div>
      </div>

      <div class="detail-tab-panel ${state.editionDetailActiveTab === "news" ? "active" : ""}" data-panel="news" id="edition-news-sec">
        <p class="view-sub">Loading updates…</p>
      </div>

      <div class="detail-tab-panel ${state.editionDetailActiveTab === "discussion" ? "active" : ""}" data-panel="discussion" id="edition-discussion-sec">
        <p class="view-sub">Loading discussions…</p>
      </div>

      <div class="detail-tab-panel ${state.editionDetailActiveTab === "reviews" ? "active" : ""}" data-panel="reviews" id="edition-reviews-sec">
        <p class="view-sub">Loading reviews…</p>
      </div>
    </div>
    </div>
  `;

  // ── Tab Switching ────────────────────────────────────────────────────────
  void mountGameActivity(container, gameSlug, edition.gameTitle, edition.steamAppId || edition.launcherInstall?.steamAppId);
  mountHeroMedia(container, {
    ...edition,
    title: edition.editionName,
    // Same fallback as the website: the edition's own media, the game's otherwise.
    videos: edition.videos?.length ? edition.videos : ownMediaOnly ? [] : gameDetail?.videos,
    screenshots: edition.screenshots?.length ? edition.screenshots : ownMediaOnly ? [] : gameDetail?.screenshots,
    coverImage: coverUrl,
  }, classifyMediaUrl, isPlayableVideo, src => resizedImageUrl(src, 128));
  mountGamePage(container, edition, gameDetail);
  const partyEnabled=!!(edition.editionParty&&state.accountState.connected&&partyAllowed(gameDetail||edition,state.accountState));
  if(partyEnabled&&editionInstalled){
    const button=document.createElement("button");button.className="btn-secondary";
    button.id="act-create-party";
    document.getElementById("edition-play")?.after(button);
    wireParty(button,gameSlug,editionSlug,edition.editionName,api,setStatus);
  }
  const modsSec=document.getElementById("edition-mods-sec");
  populateMods(modsSec,{...gameDetail,mods:editionMods},gameSlug,()=>api.renderEditionDetailView(gameSlug,editionSlug,{force:true}),editionSlug);
  moveShelf(container,"mods",modsSec.querySelector(".mod-cards-grid"),modsLabel(gameSlug));
  mountCircle(container,{slug:gameSlug,edition:editionSlug,title:edition.editionName,online:partyEnabled,servers:hasMultiplayer,api,report:setStatus,
    join:r=>playEdition(gameSlug,editionSlug,edition,gameDetail,{host:r.host,port:r.port,mod:r.mod||undefined})});
  document.getElementById("edition-detail-tabs")?.addEventListener("click", (e) => {
    const btn = e.target.closest(".detail-tab");
    if (!btn) return;
    const tabName = btn.dataset.tab;
    if (!tabName) return;
    state.editionDetailActiveTab = tabName;
    container.querySelectorAll("#edition-detail-tabs .detail-tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.tab === tabName);
    });
    container.querySelectorAll(".detail-tab-panel").forEach((p) => {
      p.classList.toggle("active", p.dataset.panel === tabName);
    });
  });

  // ── Hardware Compatibility ────────────────────────────────────────────────
  void fillGameHardwareCompat(gameSlug, "edition-hw-compat-body", editionSlug, listing);
  if(editionInstalled) mountDetailSaves("edition-hw-compat-body",{...gameDetail,slug:gameSlug,title:edition.editionName},editionSlug);
  const setupPanel = document.createElement("section");
  setupPanel.className = "detail-section detail-about-card";
  setupPanel.hidden = true;
  container.querySelector('[data-panel="overview"] .detail-overview-main')?.prepend(setupPanel);
  mountEditionSetup(setupPanel,gameDetail,allEditions,editionSlug);
  const graphicsPanel = document.createElement("section");
  graphicsPanel.className = "detail-section detail-about-card";
  graphicsPanel.hidden = true;
  document.getElementById("edition-hw-compat-body")?.parentElement?.after(graphicsPanel);
  void mountGraphicsEnhancement(graphicsPanel, gameSlug, editionSlug);
  const tuningPanel = document.createElement("section");
  tuningPanel.className = "detail-section detail-about-card";
  tuningPanel.hidden = true;
  graphicsPanel.after(tuningPanel);
  void mountHardwareDefaults(tuningPanel, gameSlug, editionSlug);
  const optionsPanel = document.createElement("section");
  optionsPanel.className = "detail-section detail-about-card";
  optionsPanel.hidden = true;
  tuningPanel.after(optionsPanel);
  void mountLaunchOptions(optionsPanel, gameSlug, editionSlug);

  // ── Sibling Edition Navigation ────────────────────────────────────────────
  container.querySelectorAll("[data-sibling-slug]").forEach((el) => {
    el.addEventListener("click", () => {
      api.openEditionDetail(gameSlug, el.dataset.siblingSlug);
    });
  });

  // ── Back Button & Base Game Links ────────────────────────────────────────
  container.querySelectorAll("[data-open-required-base]").forEach(button => button.addEventListener("click", () => api.openGameDetail(baseSlug)));
  container.querySelectorAll("[data-add-base]").forEach(button => bindAccountLibraryButton(button, {
    slug: baseSlug, name: baseTitle,
    rerender: () => api.renderEditionDetailView(gameSlug, editionSlug, { force: true }),
  }));
  document.getElementById("edition-back-game")?.addEventListener("click", (e) => {
    e.preventDefault();
    api.openGameDetail(gameSlug);
  });
  document.getElementById("sidebar-base-game-link")?.addEventListener("click", (e) => {
    e.preventDefault();
    api.openGameDetail(otherBase || gameSlug);
  });

  // ── Install Handlers ─────────────────────────────────────────────────────
  const triggerInstall = async () => {
    if (missingBase) return api.openGameDetail(baseSlug);
    const lockKey = `${gameSlug}::${editionSlug || ""}`;
    if (installingKeys.has(lockKey)) return;
    installingKeys.add(lockKey);
    const btn = document.getElementById("edition-install") || document.getElementById("install-tab-install-btn");
    if (btn) btn.disabled = true;
    setStatus("Starting install…");
    setProgress("indeterminate");
    try {
      cacheInvalidate(`game:${gameSlug}`);
      cacheInvalidate(`editions:${gameSlug}`);
      const res = await window.playbound.install(gameSlug, null, editionSlug);
      cacheInvalidate(`game:${gameSlug}`);
      cacheInvalidate(`editions:${gameSlug}`);
      if (res.status === "installed") {
        setStatus(res.note || "Install complete!");
        setProgress(null);
        api.renderEditionDetailView(gameSlug, editionSlug, { force: true });
      } else if (res.status === "installer-opened") {
        setStatus("Installer opened — waiting for the install to finish…");
        setProgress(null);
      } else if (res.status === "external") {
        setStatus("Opened download page.");
        setProgress(null);
      } else if (res.status === "cancelled") {
        setStatus(res.note || "Install cancelled.");
        setProgress(null);
      }
    } catch (err) {
      setStatus(err.message || String(err), true);
      setProgress(null);
      if (btn) btn.disabled = false;
    } finally {
      installingKeys.delete(lockKey);
    }
  };

  const triggerPlay = () => playEdition(gameSlug,editionSlug,edition,gameDetail);

  if (edition.installMethod !== "browser") addRemotePlay(container.querySelector(".detail-hero-actions"), {title:edition.editionName},gameSlug,editionSlug);
  if(edition.multiPassExclusive||gameDetail?.multiPassExclusive)bindExclusiveAccess(container,container.querySelector(".detail-hero-actions"),gameSlug,()=>state.accountState,refreshMultiPass);
  if (edition.installMethod !== "browser") addInstallPicker(container.querySelector(".detail-hero-actions"),gameSlug,editionSlug,edition.editionName);
  document.getElementById("edition-install")?.addEventListener("click", triggerInstall);
  document.getElementById("edition-buy-base")?.addEventListener("click", () => openStoreUrl(baseBuy?.url));
  document.getElementById("install-tab-install-btn")?.addEventListener("click", triggerInstall);
  bindAccountLibraryButton(document.getElementById("edition-library"), {
    slug: gameSlug,
    editionSlug,
    name: edition.editionName,
    rerender: () => api.renderEditionDetailView(gameSlug, editionSlug, { force: true }),
  });
  document.getElementById("install-tab-locate-btn")?.addEventListener("click", () => {
    document.getElementById("edition-library")?.click();
  });
  document.getElementById("edition-play")?.addEventListener("click", triggerPlay);
  document.getElementById("install-tab-play")?.addEventListener("click", triggerPlay);
  document.getElementById("edition-manage")?.addEventListener("click", () =>
    api.navigateTo("gameDetail",{slug:gameSlug,manage:true,editionSlug}));
  document.getElementById("install-tab-manage")?.addEventListener("click", () => document.getElementById("edition-manage")?.click());

  container.querySelectorAll("[data-ext]").forEach((btn) => {
    btn.addEventListener("click", () =>
      window.playbound.openExternal(btn.dataset.ext, {
        campaign: "launcher_edition_link",
        content: `${gameSlug}:${editionSlug}`,
      })
    );
  });
  bindSoundtrack(container, window.playbound.openExternal, {
    campaign: "launcher_soundtrack",
    content: `${gameSlug}:${editionSlug}`,
  });

  // ── Lazy Load Tabs (Guides, News, Discussions, Reviews) ──────────────────
  void (async () => {
    const guidesSec = document.getElementById("edition-guides-sec");
    const newsSec = document.getElementById("edition-news-sec");
    const discussionSec = document.getElementById("edition-discussion-sec");
    const reviewsSec = document.getElementById("edition-reviews-sec");
    const [guidesRes, releasesRes, discussionsRes, reviewsRes, ratingsRes] = await Promise.all([
      window.playbound.getGameGuides?.(gameSlug, editionSlug) || Promise.resolve({ guides: [] }),
      window.playbound.getGameReleases?.(gameSlug, editionSlug) || Promise.resolve({ releases: [] }),
      window.playbound.getGameDiscussions?.(gameSlug, editionSlug) || Promise.resolve({ topics: [] }),
      window.playbound.getGameReviews?.(gameSlug, editionSlug) || Promise.resolve({ reviews: [] }),
      window.playbound.getGameRatings?.(gameSlug, editionSlug) || Promise.resolve(null),
    ]);
    const editionRatingsChip = container.querySelector("#edition-ratings-chip");
    if (editionRatingsChip) {
      editionRatingsChip.innerHTML = ratingChipsHtml(ratingsRes);
      editionRatingsChip.querySelector("[data-ratings-jump]")?.addEventListener("click", () => {
        container.querySelector('[data-tab="reviews"]')?.click();
      });
    }

    if (guidesSec) mountGuides(guidesSec, guidesRes?.guides || [], "/games/"+encodeURIComponent(gameSlug)+"/editions/"+encodeURIComponent(editionSlug));

    if (newsSec) {
      const releases = releasesRes?.releases || [];
      if (!releases.length) {
        newsSec.innerHTML = `
          <div class="tab-panel-header"><h2>Updates &amp; Changelogs</h2></div>
          <div class="tab-empty">
            <div class="tab-empty-icon">${uiIcon("newspaper")}</div>
            <h3>No release notes found</h3>
            <p>Check the project website or repository for development updates.</p>
          </div>
        `;
      } else {
        newsSec.innerHTML = `
          <div class="tab-panel-header"><h2>Updates &amp; Changelogs</h2></div>
          <div class="release-cards-list">${releases
            .map(
              (r) =>
                `<div class="release-full-card">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
                    <strong style="font-size:15px;color:var(--text-main)">${escapeHtml(r.name || r.tag || "Release")}</strong>
                    <span style="font-size:12px;color:var(--text-dim)">${escapeHtml(r.publishedAt ? new Date(r.publishedAt).toLocaleDateString() : "")}</span>
                  </div>
                  <p class="detail-prose" style="margin-top:8px">${escapeHtml((r.body || "").slice(0, 300))}${(r.body || "").length > 300 ? "…" : ""}</p>
                </div>`
            )
            .join("")}</div>`;
      }
    }

    if (discussionSec) {
      const topics = discussionsRes?.topics || [];
      if (!topics.length) {
        discussionSec.innerHTML = `
          <div class="tab-panel-header"><h2>Community Discussion</h2></div>
          <div class="tab-empty">
            <div class="tab-empty-icon">${uiIcon("feedback")}</div>
            <h3>No topics yet</h3>
          </div>
        `;
      } else {
        discussionSec.innerHTML = `
          <div class="tab-panel-header"><h2>Community Topics</h2></div>
          <div class="discussion-topics-list">${topics
            .map(
              (t) =>
                `<details class="topic-row-card"><summary>
                  <div style="font-weight:600;font-size:14px;color:var(--text-main);">${escapeHtml(t.title)}</div>
                  <div style="font-size:12px;color:var(--text-muted);margin-top:3px">${escapeHtml(t.username || "Community")} · ${escapeHtml(t.replyCount || 0)} replies</div>
                </summary><div class="community-body">${escapeHtml(t.body || "No post text available.")}</div></details>`
            )
            .join("")}</div>`;
      }
      addThreadActions(discussionSec,discussionsRes);
    }
    if (reviewsSec) {
      const reviews = reviewsRes?.reviews || [];
      if (!reviews.length) {
        reviewsSec.innerHTML = `
          ${ratingsPanelHtml(ratingsRes, { artwork: edition.screenshots?.[0] || edition.heroImage || (ownMediaOnly ? null : gameDetail?.screenshots?.[0]), subject: `the ${edition.editionName} edition` })}
          <div class="tab-panel-header"><h2>Reviews for ${escapeHtml(edition.editionName)}</h2></div>
          <div class="tab-empty">
            <div class="tab-empty-icon">${uiIcon("favorites")}</div>
            <h3>No reviews yet</h3>
          </div>
        `;
      } else {
        reviewsSec.innerHTML = `
          ${ratingsPanelHtml(ratingsRes, { artwork: edition.screenshots?.[0] || edition.heroImage || (ownMediaOnly ? null : gameDetail?.screenshots?.[0]), subject: `the ${edition.editionName} edition` })}
          <div class="tab-panel-header"><h2>Community Reviews</h2></div>
          <div class="reviews-list">${reviews
            .map(
              (r) =>
                `<div class="review-full-card">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
                    <div style="display:flex;align-items:center;gap:8px">
                      <span class="review-rating-stars">${ratingStars(r.rating)}</span>
                      <strong style="font-size:15px">${escapeHtml(r.title || "Review")}</strong>
                    </div>
                    <span style="font-size:11.5px;color:var(--text-dim)">${r.createdAt ? escapeHtml(new Date(r.createdAt).toLocaleDateString()) : ""}</span>
                  </div>
                  <p class="detail-prose" style="font-size:13.5px">${escapeHtml(r.body || "")}</p>
                </div>`
            )
            .join("")}</div>`;
      }
      bindRatingsPanel(reviewsSec, window.playbound.openExternal);
    }
  })();

  void livePromise.then((stats) => {
    if (!stats || renderToken !== editionDetailRenderToken) return;
    const slot = container.querySelector("#edition-activity-slot");
    if (slot) slot.innerHTML = buildActivityPanelHtml(stats, "Edition Activity");
  });

  markViewReady(container, `${gameSlug}:${editionSlug}`);
}

api.renderGameDetailView = renderGameDetailView;
api.renderModDetailView = renderModDetailView;
api.renderEditionDetailView = renderEditionDetailView;
api.fillGameHardwareCompat = fillGameHardwareCompat;
