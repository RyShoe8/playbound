import { preparationOnDevice, reviewPreparation } from "../partyPreparation.js";
import { uiIcon } from "../uiIcons.js";
import { showCampaign, showMissionDesk } from "../campaign.js";
import { enabled } from "../preview.js";
import {
  api,
  CACHE_TTL,
  cacheInvalidate,
  cacheInvoke,
  cachePeek,
  enhanceSelect,
  escapeHtml,
  filterRelatedByDiscovery,
  markViewDirty,
  markViewReady,
  prefetchEventDetail,
  prefetchGameDetail,
  setStatus,
  state,
  views,
} from "../shared.js";

async function showTournamentDesk(host,create) {
  const {mountBracketDemo,tournamentGuide} = await import("../library-owned/tournamentPreview.mjs")
    .catch(()=>import("../../../platform/public/library-owned/tournamentPreview.mjs"));
  if (!host.isConnected) return;
  host.innerHTML=`<div class="pb-tourney-stage">
    <div class="pb-tourney-pitch">
      <strong>Single elimination</strong>
      <h2>${escapeHtml(tournamentGuide.title)}</h2>
      <p>${escapeHtml(tournamentGuide.intro)}</p>
      <div class="pb-tourney-sizes" role="group" aria-label="Team size">
        ${tournamentGuide.sizes.map(n=>`<button type="button" data-size="${n}" aria-pressed="${n===1}">${n}v${n}</button>`).join("")}
      </div>
      <button type="button" class="pb-tourney-create">Create 1v1 tournament →</button>
    </div>
    <div class="pb-demo"></div>
  </div>
  <ol>${tournamentGuide.steps.map(([title,body])=>`<li><h3>${escapeHtml(title)}</h3><p>${escapeHtml(body)}</p></li>`).join("")}</ol>`;
  const update=mountBracketDemo(host.querySelector(".pb-demo"));
  const action=host.querySelector(".pb-tourney-create");
  const sizes=host.querySelectorAll("[data-size]");
  let size=1;
  for(const choice of sizes)choice.onclick=()=>{
    size=Number(choice.dataset.size);
    for(const button of sizes)button.setAttribute("aria-pressed",String(button===choice));
    update(size);
    action.textContent=`Create ${size}v${size} tournament →`;
  };
  action.onclick=()=>create(size);
}

function formatEventDate(isoStr) {
  if (!isoStr) return "";
  try {
    const d = new Date(isoStr);
    return d.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return String(isoStr);
  }
}

function eventTypeDisplay(type) {
  const map = {
    tournament: "Tournament",
    campaign: "Campaign",
    party: "Party",
    release: "Showcase / Release",
    meetup: "Community Meetup",
  };
  return map[type] || String(type || "Event").replace(/_/g, " ");
}

/**
 * One event card, shared by each section. The catalog map supplies the human
 * game title because event records intentionally store only the stable slug.
 */
function createEventRow(ev, gameCatalogMap) {
  const row = document.createElement('button');
  row.type = 'button'; row.className = 'site-event-row';
  const game = gameCatalogMap.get(ev.gameSlug);
  const artwork = ev.coverImage || game?.coverImage;
  row.innerHTML = `<span class="site-event-time">${escapeHtml(formatEventDate(ev.startsAt))}</span>
    ${artwork ? `<img class="site-event-thumb" src="${escapeHtml(artwork)}" alt="" loading="lazy">` : `<span class="site-event-thumb site-event-placeholder">${uiIcon("events")}</span>`}
    <span class="site-event-summary"><span class="site-eyebrow">${ev.status === 'live' ? '● Live now · ' : ''}${escapeHtml(eventTypeDisplay(ev.eventType))}</span><strong>${escapeHtml(ev.title)}</strong><span>${escapeHtml(game?.title || ev.gameTitle || 'PlayBound community')}</span>${ev.description ? `<span class="site-event-description">${escapeHtml(ev.description)}</span>` : ''}</span>
    <span class="site-event-attendance"><span>${Number(ev.counts?.going || 0)} going</span><strong>View event →</strong></span>`;
  row.addEventListener('click', () => api.openEventDetail(ev.id, 'events'));
  row.addEventListener('pointerenter', () => prefetchEventDetail(ev.id), {once:true});
  return row;
}

/* ═══════════════════════════════════════════════════════════════
 * 1. EVENTS LIST / OVERVIEW VIEW
 * ═══════════════════════════════════════════════════════════════ */

/** Which campaign games this player has, from this PC, their account and connected stores. */
async function campaignLibrary(cards) {
  const slugs = [...new Set(cards.map(card => card.slug))];
  const bridge = window.playbound;
  const quiet = work => Promise.resolve(work).catch(() => null);
  const [catalog, installs, cloud, stores] = await Promise.all([
    quiet(bridge.getCatalog()),
    quiet(bridge.getInstalled?.()),
    quiet(cacheInvoke("cloudLibrary", CACHE_TTL.cloudLibrary, () => bridge.getCloudLibrary?.() || Promise.resolve(null))),
    quiet(cacheInvoke("ownedStore", CACHE_TTL.cloudLibrary, () => bridge.ownedStoreLibrary?.() || Promise.resolve(null))),
  ]);
  const games = new Map((catalog || []).map(game => [game.slug, game]));
  const here = new Set((installs || []).map(game => game.slug));
  const kept = new Set([
    ...(cloud?.entries || []).map(entry => entry.gameSlug),
    ...Object.keys(cloud?.savedEditionsByGame || {}),
    ...(stores?.libraries || []).flatMap(library => (library.games || []).map(game => game.catalogSlug)),
  ]);
  return {
    installed: slugs.filter(slug => here.has(slug)),
    owned: slugs.filter(slug => kept.has(slug) && !here.has(slug)),
    paid: slugs.filter(slug => games.get(slug)?.accessTier === "VALUE"),
    covers: Object.fromEntries(slugs.map(slug => [slug, games.get(slug)?.coverImage])),
    visible: filterRelatedByDiscovery(slugs.map(slug => games.get(slug) || { slug })).map(game => game.slug),
  };
}

async function renderEventsView() {
  const container = views.events;
  if (!container) return;

  container.innerHTML = `
    <div class="events-header-row" style="margin-top: 0">
      <div>
        <p class="site-eyebrow">Competition</p><h1 class="view-title" style="margin: 0">Events</h1>
        <p class="view-sub" style="margin: 4px 0 0 0">A week of reasons to get the group together.</p>
      </div>
      <div style="display:flex; gap:8px; align-items:center;">
        <button class="btn-primary btn-sm" id="btn-create-event" type="button">+ Create Event</button>
        <button class="btn-secondary btn-sm" id="btn-tournament-schedule" type="button" hidden>View schedule ↓</button>
      </div>
    </div>

    <!--
      Sections rather than one flat grid, matching the website's events page.
      The old single-event banner is gone with it: the site expresses the same
      thing as a "Happening soon" section plus the live badge already on each
      card, so a banner would be a third place saying it.
    -->
    <div class="site-events-layout"><section aria-label="Event schedule"><div class="site-events-filters" role="group" aria-label="Filter events">
      <button type="button" data-event-filter="all" aria-pressed="true">All events</button><button type="button" data-event-filter="tournament" aria-pressed="false">Tournaments</button>
    </div><section class="pb-tourney" aria-label="Tournament guide" hidden></section>
    <h2 class="pb-tourney-schedule" hidden>Tournament schedule</h2>
    <div id="events-sections" class="site-panel"></div></section>
    <aside class="site-events-rail"><div id="campaign-desk" hidden></div><section class="site-panel site-pad"><p class="site-eyebrow">Your week</p><h2>Your calendar</h2><p>Times are shown in your local timezone. Open an event to see its edition, RSVP, and available Join options.</p><button class="btn-primary" id="events-play-now">Play now</button></section><section class="site-panel site-pad"><h2>Play with friends</h2><p>Pick up your party or invite your people.</p><button class="btn-secondary" id="events-friends">Friends →</button></section></aside></div>

    <!-- Create Event Modal -->
    <div class="modal-overlay" id="modal-create-event">
      <div class="modal-card" role="dialog" aria-labelledby="create-event-heading">
        <div class="modal-header">
          <h2 class="modal-title" id="create-event-heading">Create Event</h2>
          <button type="button" class="modal-close" aria-label="Close event form" id="btn-close-create-event">${uiIcon("x")}</button>
        </div>
        <form id="form-create-event" class="modal-body">
          <div class="form-group">
            <label for="event-title">Event Title *</label>
            <input type="text" class="input-text" id="event-title" required placeholder="e.g. OpenRA Saturday Night Battle" />
          </div>
          <div class="form-row-2">
            <div class="form-group">
              <label for="event-type">Event Type</label>
              <select class="input-text" id="event-type">
                <option value="tournament">Tournament</option>
                <option value="party">Scheduled party</option>
              </select>
            </div>
            <div class="form-group">
              <label for="event-game">Game</label>
              <select class="input-text" id="event-game">
                <option value="">No specific game</option>
              </select>
            </div>
          </div>
          <div class="form-row-2">
            <div class="form-group">
              <label for="event-starts-at">Starts At *</label>
              <input type="datetime-local" class="input-text" id="event-starts-at" required />
            </div>
            <div class="form-group">
              <label for="event-ends-at">Ends At (optional)</label>
              <input type="datetime-local" class="input-text" id="event-ends-at" />
            </div>
          </div>
          <div class="form-group">
            <label for="event-description">Description *</label>
            <textarea class="input-text" id="event-description" rows="3" required placeholder="Details about this match, rules, voice chat channels, or schedule…"></textarea>
          </div>

          <!-- Cover Photo Picker & Preview -->
          <div class="form-group">
            <label>Cover Photo (optional)</label>
            <div id="event-cover-preview-wrap" style="display:none; position:relative; width:100%; height:130px; border-radius:10px; overflow:hidden; margin-bottom:8px; border:1px solid var(--border); background:var(--bg-surface);">
              <img id="event-cover-preview-img" style="width:100%; height:100%; object-fit:cover;" />
              <div style="position:absolute; inset:0; background:linear-gradient(to top, rgba(0,0,0,0.7) 0%, transparent 60%);"></div>
              <span id="event-cover-preview-label" style="position:absolute; bottom:6px; left:8px; font-size:11px; font-weight:700; color:#fff;"></span>
              <button type="button" id="btn-remove-event-cover" style="position:absolute; top:6px; right:6px; background:rgba(239,68,68,0.85); color:#fff; border:none; border-radius:5px; padding:3px 8px; font-size:11px; cursor:pointer; font-weight:700;">${uiIcon("x")} Remove</button>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <input type="file" id="event-cover-file" accept="image/*" style="display:none;" />
              <button type="button" class="btn-secondary btn-sm" id="btn-choose-event-cover">Upload Cover Photo</button>
              <span id="event-cover-hint" class="view-sub" style="font-size:11px; margin:0;">Defaults to game cover if not provided</span>
            </div>
          </div>

          <div class="form-group">
            <label for="event-discord">Discord Invite / Voice Link (optional)</label>
            <input type="url" class="input-text" id="event-discord" placeholder="https://discord.gg/..." />
          </div>

          <div id="tournament-fields" style="display: none;" class="form-row-2">
            <div class="form-group">
              <label for="event-tournament-format">Tournament Format</label>
              <select class="input-text" id="event-tournament-format">
                <option value="single_elim">Single Elimination</option>
                <option value="double_elim">Double Elimination</option>
                <option value="round_robin">Round Robin</option>
                <option value="ffa">Free For All</option>
              </select>
            </div>
            <div class="form-group">
              <label for="event-team-size">Team Size</label>
              <select class="input-text" id="event-team-size">
                <option value="1">1v1 (Solo)</option>
                <option value="2">2v2 (Duos)</option>
                <option value="3">3v3 (Trios)</option>
                <option value="4">4v4 (Squads)</option>
                <option value="5">5v5</option>
              </select>
            </div>
            <div class="form-group" id="event-valorant-size" style="display:none">
              <strong>5v5</strong>
              <span>VALORANT requires at least 4 full teams of 5 (20 players) checked in.</span>
            </div>
          </div>

          <p id="create-event-error" class="view-sub" style="color:var(--danger); display:none; margin:0"></p>

          <div class="modal-actions">
            <button type="button" class="btn-secondary" id="btn-cancel-create-event">Cancel</button>
            <button type="submit" class="btn-primary" id="btn-submit-create-event">Create Event</button>
          </div>
        </form>
      </div>
    </div>
  `;


  // Modal controls
  if(enabled("party"))void showMissionDesk(container.querySelector("#campaign-desk"),
    eventId=>api.navigateTo("eventDetail",{eventId,force:true}),enhanceSelect,slug=>api.openGameDetail(slug,"events"),state.accountState?.username,campaignLibrary,
    ()=>container.querySelector('[data-event-filter="campaign"]').click(),
    partyId=>api.navigateTo("friends",{partyId,force:true}));
  if(enabled("party")){
    const header=container.querySelector(".events-header-row");
    header.querySelector(".site-eyebrow").remove();
    header.querySelector(".view-title").textContent="Events";
    const layout=container.querySelector(".site-events-layout");
    const desk=container.querySelector("#campaign-desk");
    layout.querySelector("#events-sections").before(desk);
    const filters=layout.querySelector(".site-events-filters");
    filters.classList.add("pb-tablist");
    filters.querySelector('[data-event-filter="tournament"]').insertAdjacentHTML("afterend",'<button data-event-filter="campaign" type="button">Campaigns</button>');
    const rail=layout.querySelector(".site-events-rail");
    const now=rail.querySelector("#events-play-now");
    const friends=rail.querySelector("#events-friends");
    now.textContent="Play now";friends.textContent="Find a time";
    rail.innerHTML="<div><strong>Playing with friends?</strong><p>Open a party now or find a time with friends.</p></div>";
    rail.append(now,friends);
  }
  const modal = document.getElementById("modal-create-event");
  const openBtn = document.getElementById("btn-create-event");
  const closeBtn = document.getElementById("btn-close-create-event");
  const cancelBtn = document.getElementById("btn-cancel-create-event");
  const typeSelect = document.getElementById("event-type");
  const gameSelect = document.getElementById("event-game");
  const tournamentFields = document.getElementById("tournament-fields");
  const form = document.getElementById("form-create-event");
  const errorMsg = document.getElementById("create-event-error");

  const coverFileInput = document.getElementById("event-cover-file");
  const chooseCoverBtn = document.getElementById("btn-choose-event-cover");
  const removeCoverBtn = document.getElementById("btn-remove-event-cover");
  const coverPreviewWrap = document.getElementById("event-cover-preview-wrap");
  const coverPreviewImg = document.getElementById("event-cover-preview-img");
  const coverPreviewLabel = document.getElementById("event-cover-preview-label");

  let uploadedCustomCoverUrl = null;
  const gameCatalogMap = new Map();

  function updateCoverPreview() {
    if (uploadedCustomCoverUrl) {
      if (coverPreviewWrap && coverPreviewImg && coverPreviewLabel) {
        coverPreviewWrap.style.display = "block";
        coverPreviewImg.src = uploadedCustomCoverUrl;
        coverPreviewLabel.textContent = "Custom cover photo uploaded";
        if (removeCoverBtn) removeCoverBtn.style.display = "block";
      }
      return;
    }
    const selectedSlug = gameSelect?.value;
    const game = selectedSlug ? gameCatalogMap.get(selectedSlug) : null;
    if (game?.coverImage) {
      if (coverPreviewWrap && coverPreviewImg && coverPreviewLabel) {
        coverPreviewWrap.style.display = "block";
        coverPreviewImg.src = game.coverImage;
        coverPreviewLabel.textContent = `Using ${game.title || "game"} cover photo`;
        if (removeCoverBtn) removeCoverBtn.style.display = "none";
      }
    } else {
      if (coverPreviewWrap) coverPreviewWrap.style.display = "none";
    }
  }

  chooseCoverBtn?.addEventListener("click", () => {
    coverFileInput?.click();
  });

  coverFileInput?.addEventListener("change", async () => {
    const file = coverFileInput.files?.[0];
    if (!file) return;
    if (chooseCoverBtn) {
      chooseCoverBtn.disabled = true;
      chooseCoverBtn.textContent = "Uploading…";
    }
    if (errorMsg) errorMsg.style.display = "none";

    try {
      const buffer = await file.arrayBuffer();
      const res = await window.playbound.uploadEventCover(buffer, file.name, file.type);
      if (res && res.ok && res.url) {
        uploadedCustomCoverUrl = res.url;
        updateCoverPreview();
      } else {
        if (errorMsg) {
          errorMsg.textContent = res?.error || "Failed to upload cover photo.";
          errorMsg.style.display = "block";
        }
      }
    } catch {
      if (errorMsg) {
        errorMsg.textContent = "Failed to upload cover photo.";
        errorMsg.style.display = "block";
      }
    } finally {
      if (chooseCoverBtn) {
        chooseCoverBtn.disabled = false;
        chooseCoverBtn.textContent = uploadedCustomCoverUrl ? "Change Cover Photo" : "Upload Cover Photo";
      }
      coverFileInput.value = "";
    }
  });

  removeCoverBtn?.addEventListener("click", () => {
    uploadedCustomCoverUrl = null;
    if (chooseCoverBtn) chooseCoverBtn.textContent = "Upload Cover Photo";
    updateCoverPreview();
  });

  const sectionsHost = container.querySelector("#events-sections");

  const requested = state.currentViewParams?.filter;
  let selected = enabled("party") && ["party","campaign","tournament"].includes(requested) ? requested : "all";
  const tourney=container.querySelector(".pb-tourney");
  const schedule=container.querySelector(".pb-tourney-schedule");
  const jump=container.querySelector("#btn-tournament-schedule");
  jump.onclick=()=>schedule.scrollIntoView({block:"start"});
  let guide;
  function createTournament(size) {
    const field=document.getElementById("event-team-size");
    const format=document.getElementById("event-tournament-format");
    field.value=String(size);
    format.value="single_elim";
    field._syncCustomSelect?.();
    format._syncCustomSelect?.();
    openModal();
  }
  let sorted;
  const paintSchedule = filter => {
    container.dataset.filter=filter;
    const scheduled=filter==="party";
    const tournaments=filter==="tournament";
    const campaigns=filter==="campaign";
    const desk=container.querySelector("#campaign-desk");
    desk.hidden=!enabled("party") || scheduled || filter==="tournament";
    if(("compact" in desk.dataset)===campaigns){
      if(campaigns)delete desk.dataset.compact;
      else desk.dataset.compact="";
      desk.dispatchEvent(new Event("campaigncompact"));
    }
    const layout=container.querySelector(".site-events-layout");
    if(enabled("party")){
      layout.classList.add("pb-event-index");
      tourney.hidden=schedule.hidden=!tournaments;
      layout.querySelector(".site-events-rail").hidden=true;
      layout.querySelector(".site-events-filters").hidden=scheduled;
      container.querySelector(".view-title").textContent=scheduled?"Scheduled parties":tournaments?"Tournaments":campaigns?"Campaigns":"Events";
      jump.hidden=!tournaments || !sorted?.some(event=>event.eventType==="tournament");
      if(tournaments && !guide) {
        guide=showTournamentDesk(tourney,createTournament).then(()=>{
          if(selected==="tournament")openBtn.hidden=true;
        }).catch(()=>{
          guide=null;
          if(selected==="tournament")openBtn.hidden=false;
        });
      }
      openBtn.hidden=campaigns || (tournaments && !!guide);
      openBtn.textContent=tournaments?"+ Create tournament":"+ Create Event";
      container.querySelector(".events-header-row .view-sub").textContent=scheduled?"Your next chance to play together.":
        tournaments?"Enter a tournament or host one for your community.":campaigns?"Stories you finish together, one mission at a time. Games you already have come first.":
        "Want to settle a rivalry tonight? Enter a tournament. For a longer run, bring your team back for each campaign mission and see how the story ends.";
    }
    container.querySelectorAll('[data-event-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.eventFilter === filter)));
    if (!sorted) return;
    const visible = sorted.filter(event => scheduled
      ? event.eventType === "party"
      : ["campaign","tournament"].includes(event.eventType) && (filter==="all" || event.eventType===filter));
    const rows=visible.map(event=>createEventRow(event,gameCatalogMap));
    if(enabled("party") && rows.length){
      const i=Math.max(0,visible.findIndex(event=>event.status==="live" || event.eventType==="campaign"));
      const [lead]=rows.splice(i,1);
      lead.classList.add("pb-next-event");
      const game=gameCatalogMap.get(visible[i].gameSlug);
      const art=visible[i].coverImage||game?.screenshots?.[0]||game?.coverImage;
      if(art){
        const image=new Image(); image.alt="";image.className="pb-event-art";image.src=art;
        image.onerror=()=>image.remove();lead.prepend(image);
      }
      rows.unshift(lead);
    }
    sectionsHost.replaceChildren(...rows);
    sectionsHost.hidden = campaigns && !visible.length;
    if (!visible.length && !campaigns) {
      const kind = tournaments ? "tournaments" : scheduled ? "parties" : "events";
      sectionsHost.innerHTML = '<div class="site-pad"><h2>No '+kind+' scheduled yet</h2></div>';
    }
  };
  container.querySelectorAll('[data-event-filter]').forEach(button => button.addEventListener('click', () => {
    selected = button.dataset.eventFilter;
    state.currentViewParams = {...state.currentViewParams, filter:selected};
    paintSchedule(selected);
  }));
  paintSchedule(selected);

  enhanceSelect(typeSelect);
  enhanceSelect(document.getElementById("event-tournament-format"));
  const teamSizeSelect = document.getElementById("event-team-size");
  enhanceSelect(teamSizeSelect);
  const valorantSize = document.getElementById("event-valorant-size");
  function syncTeamSize() {
    const valorant = gameSelect.value === "valorant";
    teamSizeSelect.closest(".form-group").style.display = valorant ? "none" : "";
    valorantSize.style.display = valorant ? "" : "none";
  }
  syncTeamSize();
  gameSelect.addEventListener("change", () => {
    syncTeamSize();
    updateCoverPreview();
  });

  const closeModal = () => {
    modal.classList.remove("open");
    if (state.currentView === "events") openBtn?.focus({preventScroll:true});
    if (errorMsg) errorMsg.style.display = "none";
  };

  function openModal() {
    if (selected === "tournament" || selected === "party") {
      typeSelect.value = selected;
      typeSelect.dispatchEvent(new Event("change"));
      typeSelect._syncCustomSelect?.();
    }
    const now = new Date();
    now.setHours(now.getHours() + 1, 0, 0, 0);
    const localIso = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    const startsInput = document.getElementById("event-starts-at");
    if (startsInput && !startsInput.value) startsInput.value = localIso;
    updateCoverPreview();
    syncTeamSize();
    modal.classList.add("open");
    document.getElementById("event-title")?.focus();
  }
  openBtn?.addEventListener("click",openModal);

  closeBtn?.addEventListener("click", closeModal);
  cancelBtn?.addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });

  typeSelect?.addEventListener("change", () => {
    if (tournamentFields) {
      tournamentFields.style.display = typeSelect.value === "tournament" ? "grid" : "none";
    }
  });

  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (document.getElementById("btn-submit-create-event")?.disabled) return;
    const title = document.getElementById("event-title").value.trim();
    const description = document.getElementById("event-description").value.trim();
    const eventType = typeSelect.value;
    const gameSlug = gameSelect.value || null;
    const startsAtVal = document.getElementById("event-starts-at").value;
    const endsAtVal = document.getElementById("event-ends-at").value;
    const discord = document.getElementById("event-discord").value.trim();

    if (!title || !description || !startsAtVal) {
      if (errorMsg) {
        errorMsg.textContent = "Please fill in all required fields.";
        errorMsg.style.display = "block";
      }
      return;
    }

    const startsAtIso = new Date(startsAtVal).toISOString();
    const endsAtIso = endsAtVal ? new Date(endsAtVal).toISOString() : null;
    const submitBtn = document.getElementById("btn-submit-create-event");
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Creating…";
    }
    if (errorMsg) errorMsg.style.display = "none";

    const payload = {
      title,
      description,
      eventType,
      gameSlug,
      coverImage: uploadedCustomCoverUrl || null,
      startsAt: startsAtIso,
      endsAt: endsAtIso,
      discordInviteUrl: discord || null,
      status: "registration_open",
      ...(eventType === "tournament"
        ? {
            tournamentFormat: document.getElementById("event-tournament-format")?.value || "single_elim",
            teamSize: gameSlug === "valorant" ? 5 : Number(teamSizeSelect.value) || 1,
            checkInRequired: true,
          }
        : {}),
    };

    const res = await window.playbound.createEvent(payload).catch(() => ({error:"Could not confirm publication. Check Events before retrying."}));
    if (!form.isConnected) return;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Create Event";
    }

    if (res && res.ok) {
      closeModal();
      setStatus(`Event "${title}" created!`);
      cacheInvalidate("events");
      markViewDirty(views.events);
      if (state.currentView !== "events") return;
      if (res.event?.id) await api.openEventDetail(res.event.id, "events");
      else await api.renderEventsView();
    } else {
      if (errorMsg) {
        errorMsg.textContent = res?.error || "Failed to create event. Make sure you are signed in from Settings.";
        errorMsg.style.display = "block";
      }
    }
  });

  // Bind creation and cancellation before the catalog request can yield.
  try {
    const catalog = filterRelatedByDiscovery(await window.playbound.getCatalog() || []);
    if (!sectionsHost.isConnected) return;
    (catalog || []).forEach((g) => {
      gameCatalogMap.set(g.slug, g);
      const opt = document.createElement("option");
      opt.value = g.slug;
      opt.textContent = g.title;
      gameSelect.appendChild(opt);
    });
    enhanceSelect(gameSelect);
    gameSelect._syncCustomSelect?.();
  } catch {}

  const res =
    (await cacheInvoke("events", CACHE_TTL.events, () => window.playbound.getEvents?.())) || {
      events: [],
    };
  const events = filterRelatedByDiscovery(res.events || [], (ev) => ev.gameSlug);
  if (!sectionsHost.isConnected) return;
  sorted = [...events].sort((a,b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  paintSchedule(selected);
  document.getElementById('events-play-now').addEventListener('click', () => api.navigateTo('multiplayer'));
  document.getElementById('events-friends').addEventListener('click', () => api.navigateTo('friends',{availability:enabled("party")}));

  markViewReady(container);
}

/* ═══════════════════════════════════════════════════════════════
 * 2. EVENT DETAIL VIEW (IN-LAUNCHER)
 * ═══════════════════════════════════════════════════════════════ */

async function renderEventDetailView(eventId) {
  state.currentEventDetailId = eventId;
  const back = () => {
    const previous = state.navStack.at(-1);
    if (previous?.view === state.detailReturnView) return api.goBack();
    return state.detailReturnView === "multiplayer"
      ? api.navigateTo("multiplayer", {tab:"schedule"})
      : api.navigateTo(state.detailReturnView || "events");
  };
  const container = views.eventDetail;
  if (!container) return;

  container.innerHTML = `<p class="view-sub">Loading event details…</p>`;

  if (enabled("party")) cacheInvalidate("event:"+eventId);
  const data = await cacheInvoke(`event:${eventId}`, CACHE_TTL.eventDetail, () =>
    window.playbound.getEventDetail(eventId)
  );

  if(state.currentEventDetailId!==eventId)return;
  const campaign = enabled("party") && data?.campaign;
  if (!data || !data.event) {
    container.innerHTML = `
      <div style="padding: 24px;">
        <button class="btn-secondary btn-sm" id="btn-event-detail-back" style="margin-bottom: 16px">← Back to Events</button>
        <p class="view-sub">Event not found or removed.</p>
      </div>
    `;
    container.querySelector("#btn-event-detail-back")?.addEventListener("click", () => {
      back();
    });
    return;
  }

  const { event, counts = { going: 0, maybe: 0 }, presence = { online: 0, playing: 0 }, game, myRsvp, organizer, tournament, hostedServer } = data;
  const isLive = event.status === "live";
  const whenStr = event.when?.dateLine
    ? `${event.when.dateLine} · ${event.when.timeLine || ""}`
    : formatEventDate(event.startsAt);
  const coverUrl = event.coverImage || game?.coverImage || null;

  const currentUser = state.accountState?.user;
  const isOrganizer = Boolean(
    currentUser && (organizer?.id === currentUser.id || event.organizerId === currentUser.id)
  );
  const isAdmin = currentUser?.role === "admin";
  const canManage = isOrganizer || isAdmin;
  const os = window.playbound.platform?.getOS?.();
  const preparation = preparationOnDevice(data, os);
  const rosterLocked = enabled("party") && Boolean(tournament?.board?.rounds?.length || data.campaign);

  container.innerHTML = `
    <div class="event-detail-wrap">
      <button class="btn-secondary btn-sm" id="btn-event-detail-back" style="align-self: flex-start;">
        ← Back to ${state.detailReturnView === "multiplayer" ? "Scheduled parties" : state.detailReturnView === "games" ? "Games" : "Events"}
      </button>

      ${
        campaign ? '<section class="pb-campaign" aria-label="Campaign progress"></section>' : coverUrl
          ? `
        <div class="event-detail-cover-wrap">
          <img src="${escapeHtml(coverUrl)}" class="event-detail-cover-img" alt="${escapeHtml(event.title)}" />
          <div class="event-detail-cover-overlay"></div>
        </div>`
          : ""
      }

      <!-- Hero Header -->
      <section class="event-detail-hero">
        <div class="pb-event-badges">
          ${isLive ? `<span class="pb-badge-live">● Live now</span>` : ""}
          <span class="pb-badge-type">${escapeHtml(eventTypeDisplay(event.eventType))}</span>
          ${event.hostType === "playbound" ? `<span class="pb-badge-type">PlayBound Event</span>` : ""}
          ${event.featured ? `<span class="pb-badge-featured">Featured</span>` : ""}
          ${event.status === "cancelled" ? `<span class="pb-badge-live" style="color:#f87171">Cancelled</span>` : ""}
        </div>

        ${campaign ? "" : '<h1 class="event-detail-title">'+escapeHtml(event.title)+'</h1>'}

        ${
          game
            ? `
          <div class="event-detail-game-row">
            <span style="color:var(--text-dim);">Game:</span>
            <a class="event-detail-game-link" id="link-event-game" data-slug="${escapeHtml(game.slug)}">
              ${escapeHtml(preparation?.title || game.title)}
            </a>
            ${event.editionSlug && !preparation ? `<span style="color:var(--text-dim); font-size:13px;">· ${escapeHtml(event.editionSlug)}</span>` : ""}
          </div>`
            : event.gameSlug
              ? `<div class="event-detail-game-row"><span style="color:var(--text-dim);">Game:</span> <span>${escapeHtml(event.gameSlug)}</span></div>`
              : ""
        }

        <p class="pb-event-time" style="font-size: 13px;">
          ${uiIcon("events", "", 16)}
          ${escapeHtml(whenStr)}
        </p>

        <div class="event-detail-stats">
          <span class="event-stat-pill">
            ${uiIcon("friends", "", 14)}
            ${counts.going || 0} going${event.maxParticipants ? ` / ${event.maxParticipants}` : ""}
          </span>
          <span class="event-stat-pill online">● ${presence.online || 0} online</span>
          <span class="event-stat-pill playing">● ${presence.playing || 0} playing</span>
          ${counts.maybe > 0 ? `<span class="event-stat-pill">${counts.maybe} maybe</span>` : ""}
        </div>
      </section>

      <!-- Action Toolbar -->
      <div class="event-detail-toolbar">
        <div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center;">
          ${
            data.partyVoice
              ? '<small>Join voice and share screens inside your party.</small>'
              : event.discordInviteUrl
              ? `<button class="btn-primary btn-sm" id="btn-event-detail-discord" type="button">
                  ${uiIcon("discord", "", 16)}
                  Join Discord
                </button>`
              : ""
          }
          ${
            game
              ? `<button class="btn-secondary btn-sm" id="btn-event-detail-play" type="button">
                  ${preparation ? "Prepare on this PC" : isLive ? `${uiIcon("play")} Play Now` : "View Game"}
                </button>`
              : ""
          }
          ${hostedServer && event.gameSlug
            ? `<button class="btn-primary btn-sm" id="btn-event-detail-join-hosted" type="button">Join PlayBound Server${isLive ? "" : " Early"}</button>`
            : ""}
        </div>

        ${enabled("party") && !rosterLocked && (data.lobby?.roomId || data.lobby?.canOpen) ?
          '<button class="btn-primary" id="event-party-open" type="button">'+ (data.lobby.roomId ? "Enter party" : "Open party lobby")+'</button>' : ""}
        <!-- RSVP Buttons -->
        ${rosterLocked ? '<span class="view-sub">Registration closed</span>' : `
        <div class="event-rsvp-container" id="event-rsvp-group">
          <button type="button" class="event-rsvp-btn ${myRsvp === "going" ? "active-going" : ""}" data-rsvp="going">${uiIcon("check")} Going</button>
          <button type="button" class="event-rsvp-btn ${myRsvp === "maybe" ? "active-maybe" : ""}" data-rsvp="maybe">? Maybe</button>
          <button type="button" class="event-rsvp-btn ${myRsvp === "not_going" ? "active-not_going" : ""}" data-rsvp="not_going">${uiIcon("x")} Can't Go</button>
        </div>`}

        ${
          canManage
            ? `
          <div style="display: flex; gap: 6px; align-items: center;">
            ${
              event.status !== "cancelled"
                ? `<button class="btn-secondary btn-sm" id="btn-event-cancel" style="color:var(--danger);" type="button">Cancel Event</button>`
                : ""
            }
            <button class="btn-secondary btn-sm" id="btn-event-delete" style="color:var(--danger);" type="button">Delete</button>
          </div>`
            : ""
        }
      </div>

      <!-- Description / About -->
      ${
        !campaign && event.description
          ? `
        <section class="event-section-card">
          <h2 class="event-section-title">About Event</h2>
          <p style="margin: 0; line-height: 1.6; color: var(--text-dim); font-size: 14px; white-space: pre-line;">
            ${escapeHtml(event.description)}
          </p>
        </section>`
          : ""
      }

      <!-- Tournament Bracket / Matches Section (if tournament) -->
      ${
        tournament
          ? `
        <section class="event-section-card">
          <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
            <h2 class="event-section-title">Tournament Bracket (${escapeHtml(tournament.format || "Single Elim")})</h2>
            <button class="btn-primary btn-sm" id="btn-tournament-checkin" type="button">Check In for Tournament</button>
          </div>
          <div id="tournament-bracket-slot" style="margin-top: 12px;">
            ${
              (tournament.matches || []).length > 0
                ? `<div class="tournament-bracket-wrap">
                    <div class="tournament-round-col">
                      <div class="tournament-round-header">Matches</div>
                      ${tournament.matches
                        .map(
                          (m) => `
                        <div class="tournament-match-box">
                          <div class="tournament-slot ${m.winnerParticipantId === m.participantAId && m.winnerParticipantId ? "winner" : ""}">
                            <span>${escapeHtml(m.participantAId || "TBD")}</span>
                            <span>${m.scoreA != null ? m.scoreA : "-"}</span>
                          </div>
                          <div class="tournament-slot ${m.winnerParticipantId === m.participantBId && m.winnerParticipantId ? "winner" : ""}">
                            <span>${escapeHtml(m.participantBId || "TBD")}</span>
                            <span>${m.scoreB != null ? m.scoreB : "-"}</span>
                          </div>
                        </div>`
                        )
                        .join("")}
                    </div>
                  </div>`
                : `<p class="view-sub" style="margin: 0;">Bracket will be generated when registration closes.</p>`
            }
          </div>
        </section>`
          : ""
      }
    </div>
  `;

  if(enabled("party") && tournament?.board){
    const target=container.querySelector("#tournament-bracket-slot")?.closest("section");
    if(target){
      const {mountCompetition}=await import("../library-owned/competition.mjs").catch(()=>import("../../../platform/public/library-owned/competition.mjs"));
      if(!target.isConnected)return;
      if(rosterLocked)container.querySelector(".event-detail-toolbar")?.before(target);
      mountCompetition(target,tournament.board,async ({action,...payload})=>{
        const result=await window.playbound.tournamentAction(eventId,action,payload);
        if(!result?.ok)throw Error(result?.error||"Could not update the match.");
        if(result.roomId)return api.navigateTo("friends",{partyId:result.roomId});
        cacheInvalidate("event:"+eventId);
        if(target.isConnected)await renderEventDetailView(eventId);
      });
    }
  }
  const campaignHost=container.querySelector(".pb-campaign");
  if (campaignHost) showCampaign(campaignHost,data,()=>cacheInvalidate("event:"+eventId),
    game?.slug ? ()=>api.openGameDetail(game.slug,"eventDetail") : undefined,()=>renderEventDetailView(eventId));
  container.querySelector("#event-party-open")?.addEventListener("click",async e=>{
    const button=e.currentTarget;
    if(button.disabled)return;
    button.disabled=true;
    try {
      const response=data.lobby.roomId ? await window.playbound.joinParty(data.lobby.roomId) :
        await window.playbound.createParty({visibility:"event",eventId:event.id,gameSlug:event.gameSlug || null,editionSlug:event.editionSlug||null});
      if(response?.error)throw Error(response.error);
      if(!response?.party?.id || response.party.eventId!==event.id)throw Error("Leave your current party before joining this event.");
      await api.navigateTo("friends",{partyId:response.party.id});
    } catch(error){setStatus(error.message || "Could not enter this party.",true)}
    finally{button.disabled=false}
  });
  container.querySelector("#btn-event-detail-back")?.addEventListener("click", () => {
    back();
  });

  // Wire game link & play button
  if (game) {
    const showGame = () => preparation?.target.editionSlug
      ? api.openEditionDetail(game.slug, preparation.target.editionSlug)
      : api.openGameDetail(game.slug, "eventDetail");
    container.querySelector("#link-event-game")?.addEventListener("click", showGame);
    container.querySelector("#btn-event-detail-play")?.addEventListener("click", e => {
      if (!preparation) return showGame();
      return reviewPreparation(e.currentTarget, preparation.target, {
        os, open: showGame,
        load: () => window.playbound.getEventDetail(eventId),
        refresh: () => {
          cacheInvalidate("event:" + eventId);
          return renderEventDetailView(eventId);
        },
      });
    });
  }
  container.querySelector("#btn-event-detail-join-hosted")?.addEventListener("click", () => {
    const query = new URLSearchParams({ host: hostedServer.host, port: String(hostedServer.port) });
    if (hostedServer.name) query.set("name", hostedServer.name.slice(0, 80));
    if (hostedServer.mod) query.set("gameMod", hostedServer.mod);
    void window.playbound.openDeepLink(`playbound://join/${encodeURIComponent(event.gameSlug)}?${query}`);
  });

  // Wire Discord button
  container.querySelector("#btn-event-detail-discord")?.addEventListener("click", () => {
    if (event.discordInviteUrl) {
      window.playbound.openDiscordInvite(event.discordInviteUrl);
    }
  });

  // Wire RSVP buttons
  container.querySelectorAll(".event-rsvp-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const status = btn.dataset.rsvp;
      if (!status) return;
      try {
        setStatus(`Setting RSVP to ${status}…`);
        const res = await window.playbound.rsvpEvent(eventId, status);
        if (res && res.ok) {
          setStatus(`RSVP updated!`);
          cacheInvalidate(`event:${eventId}`);
          cacheInvalidate("events");
          markViewDirty(views.events);
          await renderEventDetailView(eventId);
        } else {
          setStatus(res?.error || "Failed to update RSVP. Please sign in first.", true);
        }
      } catch (err) {
        setStatus(err.message || String(err), true);
      }
    });
  });

  // Wire Tournament Check-In
  container.querySelector("#btn-tournament-checkin")?.addEventListener("click", async () => {
    try {
      setStatus("Checking in for tournament…");
      const res = await window.playbound.tournamentAction(eventId, "check_in");
      if (res && res.ok) {
        setStatus("Checked in successfully!");
        cacheInvalidate(`event:${eventId}`);
        await renderEventDetailView(eventId);
      } else {
        setStatus(res?.error || "Check-in failed.", true);
      }
    } catch (err) {
      setStatus(err.message || String(err), true);
    }
  });

  // Wire Cancel Event
  container.querySelector("#btn-event-cancel")?.addEventListener("click", async () => {
    if (!confirm("Are you sure you want to cancel this event?")) return;
    try {
      setStatus("Cancelling event…");
      const res = await window.playbound.cancelEvent(eventId);
      if (res && res.ok) {
        setStatus("Event cancelled.");
        cacheInvalidate(`event:${eventId}`);
        cacheInvalidate("events");
        markViewDirty(views.events);
        await renderEventDetailView(eventId);
      } else {
        setStatus(res?.error || "Failed to cancel event.", true);
      }
    } catch (err) {
      setStatus(err.message || String(err), true);
    }
  });

  // Wire Delete Event
  container.querySelector("#btn-event-delete")?.addEventListener("click", async () => {
    if (!confirm("Are you sure you want to permanently delete this event? This cannot be undone.")) return;
    try {
      setStatus("Deleting event…");
      const res = await window.playbound.deleteEvent(eventId);
      if (res && res.ok) {
        setStatus("Event deleted.");
        cacheInvalidate(`event:${eventId}`);
        cacheInvalidate("events");
        markViewDirty(views.events);
        api.navigateTo("events");
      } else {
        setStatus(res?.error || "Failed to delete event.", true);
      }
    } catch (err) {
      setStatus(err.message || String(err), true);
    }
  });

  markViewReady(container, eventId);
}

api.renderEventsView = renderEventsView;
api.renderEventDetailView = renderEventDetailView;
