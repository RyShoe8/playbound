import { controls as catalogControls } from "../catalogControls.js";
import { playNavigation } from "../playNavigation.js";
import { attachPartyScorecard } from "../campaign.js";
import { uiIcon } from "../uiIcons.js";
import { enabled as previewEnabled } from "../preview.js";
import {joinIntent,joinKey} from "../joinIntent.mjs";
const nextJoin=joinIntent();
import { componentCardHtml, openOfficialSite } from "../installPrompt.js";

/** Third-party programs the party requirement banners explain and link to. */
const PARTY_COMPONENTS = {
  vigem: { icon: "controller", name: "ViGEmBus", role: "Controller support", maker: "Nefarius Software Solutions", license: "Open source", url: "https://github.com/nefarius/ViGEmBus", urlLabel: "ViGEmBus on GitHub" },
  netbird: { icon: "network", name: "NetBird", role: "Virtual LAN", maker: "NetBird GmbH", license: "Open source", url: "https://netbird.io", urlLabel: "netbird.io" },
};
const isMac = window.playbound?.platform?.getOS?.() === "macos";
import { partyStore } from "../partyStore.js";
import { partyPulseClient, publicIPv4 } from "../partyPulse.mjs";
const partyPulse = partyPulseClient(window.playbound, () => partyStore.current, currentUserId);
window.addEventListener("offline", partyPulse.cancel);
window.addEventListener("online", partyPulse.cancel);
window.navigator?.connection?.addEventListener("change", partyPulse.cancel);
import { createFreeOfferCard, createGameCard } from "../cards.js";
import { CADENCE } from "../cadence.js";
import { pollSuspended } from "../pollGate.js";
import { maybeOfferPhoneControllerThenPlay } from "../phoneController.js";
import { ensureCouchBackground, startCouchSessionQuiet, pushHostDisplayToPeers } from "./couch.js";
import { ensureHostDisplayStream } from "../hostDisplayStream.js";
import { maybeShowLaunchGuidance } from "../guidanceModal.js";
import { browserEditionPartyUrl, browserPartyUrl, catalogGameSupportsParty, partyEditionChoices } from "../partyGameEligibility.js";
import { friendDirectory } from "../friendDirectory.js";
import { mountPlayAvailability } from "../playAvailability.js";
import { buildPartyVersionGapsHtml, updatePartyMods } from "../partyVersionGaps.js";
import { partyConnectFailed, partyConnectReady } from "../partyConnectState.js";
import {
  api,
  buildActivityPanelHtml,
  editionsContextSlug,
  enhanceSelect,
  escapeHtml,
  playerPictureHtml,
  executableNoun,
  filterByCompatibility,
  filterCatalogGames,
  filterRealEditions,
  formatAccelerator,
  gamePlayHintHtml,
  isGameDesktopCompatible,
  isMacOS,
  isModDesktopCompatible,
  selectExecutableLabel,
  markViewReady,
  postTelemetry,
  setStatus,
  startGameSession,
  state,
  views,
} from "../shared.js";

/*
 * What "Join Game" means when the server is not up yet.
 *
 * It used to mean nothing. Provisioning a room takes seconds to a minute, and
 * every click during that window came back with "Server not ready yet — wait a
 * moment" and re-enabled the button, so the way to join a party was to keep
 * clicking until one of the clicks happened to land after the room came up.
 * Players read that as a broken button, and clicked faster.
 *
 * The click is now remembered. The party panel already re-renders on every
 * poll, so it finishes the join itself the moment connect is ready — and until
 * then the button says so, and cancels if pressed again.
 */
let pendingJoin = null;
/** Guards the poll firing a second join while the first is still going. */
let joinInFlight = false;
let autoLanPartyId = null;
let autoLanConnected = false;
let autoLanInFlight = null;
let autoLanLastAttempt = 0;

async function syncVirtualLanConnection(party) {
  const shouldConnect = party?.id && party.status !== "ended" && party.hostMode === "self" &&
    party.lan?.enabled && party.lan.status === "ready";
  if (!shouldConnect) {
    if (autoLanInFlight) await autoLanInFlight;
    if (autoLanPartyId) await window.playbound.releaseVirtualLan?.(autoLanPartyId);
    autoLanPartyId = null;
    autoLanConnected = false;
    autoLanLastAttempt = 0;
    return;
  }
  if (autoLanPartyId !== party.id) {
    if (autoLanInFlight) await autoLanInFlight;
    if (autoLanPartyId) await window.playbound.releaseVirtualLan?.(autoLanPartyId);
    autoLanPartyId = party.id;
    autoLanConnected = false;
    autoLanLastAttempt = 0;
  }
  if (autoLanConnected || autoLanInFlight || Date.now() - autoLanLastAttempt < 30_000 ||
      !window.playbound.prepareVirtualLan) return;
  autoLanLastAttempt = Date.now();
  autoLanInFlight = (async () => {
    setStatus("Connecting your PC to the party network…");
    try {
      // Enrol now. Join Game runs the same preparation again later to write
      // any game-specific adapter file, once the game is installed.
      const result = await window.playbound.prepareVirtualLan({
        partyId: party.id, slug: party.gameSlug,
        editionSlug: party.editionSlug || null, adapterFile: null,
        isLeader: String(party.leaderId) === String(currentUserId(party)),
      });
      if (result?.error) setStatus(result.error, true);
      else {
        autoLanConnected = true;
        setStatus("Connected to the private party network.");
      }
    } catch (error) {
      setStatus(error?.message || "Could not join the party network.", true);
    }
  })().finally(() => { autoLanInFlight = null; });
  await autoLanInFlight;
}
/*
 * Long enough for a cold room on a busy box — Veloren generates a world before
 * it listens — and short enough that a party is not left believing a join is
 * still coming an hour later.
 */
const PENDING_JOIN_TIMEOUT_MS = 4 * 60 * 1000;

/**
 * Whether this member could connect right now.
 *
 * The same three conditions memberWaitingForConnect is built from, asked of a
 * fresh payload rather than of the render's local variables — the auto-join
 * needs the answer for the party the server just sent back.
 */
let friendsPollInterval = null;
let friendsPollMs = 5000;
let localPlaying = false;
let playPollWired = false;

// Shared with the website — platform/src/lib/realtime/cadence.json.
const FRIENDS_POLL_MS = CADENCE.friendsPollMs;
const LIVE_PARTY_POLL_MS = CADENCE.livePartyPollMs;
const PARTY_VERSION_POLL_MS = CADENCE.partyVersionPollMs;
const LIVE_PARTY_POLL_WITH_VERSION_MS = CADENCE.livePartyPollWithVersionMs;

/*
 * Party change stamps. While a live party is open the launcher asks for the
 * party's stamp every PARTY_VERSION_POLL_MS (one cache read on the server) and
 * runs the full sync only when it moves — so another member readying up shows
 * here in about a second instead of on the next 3s full poll. While stamps are
 * arriving the full poll is just a safety net and slows down; if the server has
 * no stamp (cache unavailable) we fall back to the normal live cadence.
 */
let partyVersionTimer = null;
let partyVersionFor = null;
let lastPartyVersion = null;
let partyVersionsWorking = false;

function syncPartyVersionPoll() {
  const party = partyStore.current;
  const live = Boolean(party?.id && party.status !== "ended" && !localPlaying && window.playbound.getPartyVersion);
  if (!live) {
    if (partyVersionTimer) clearInterval(partyVersionTimer);
    partyVersionTimer = null;
    partyVersionFor = null;
    lastPartyVersion = null;
    if (partyVersionsWorking) {
      partyVersionsWorking = false;
      syncFriendsPoll();
    }
    return;
  }
  if (partyVersionTimer && partyVersionFor === party.id) return;
  if (partyVersionTimer) clearInterval(partyVersionTimer);
  partyVersionFor = party.id;
  lastPartyVersion = null;
  partyVersionTimer = setInterval(() => void checkPartyVersion(), PARTY_VERSION_POLL_MS);
}

let partyVersionInFlight = false;
async function checkPartyVersion() {
  const partyId = partyVersionFor;
  if (!partyId || partyVersionInFlight || !state.accountState?.connected) return;
  if (pollSuspended({ liveParty: true, playing: localPlaying })) return;
  partyVersionInFlight = true;
  try {
    const res = await window.playbound.getPartyVersion(partyId);
    if (partyId !== partyVersionFor) return;
    if (res?.pulse && !localPlaying) void partyPulse.respond(res.pulse).catch(() => {});
    const v = typeof res?.v === "number" ? res.v : null;
    const working = v !== null;
    if (working !== partyVersionsWorking) {
      partyVersionsWorking = working;
      syncFriendsPoll();
    }
    if (v === null) return;
    if (lastPartyVersion !== null && v !== lastPartyVersion) void pollFriendsData();
    lastPartyVersion = v;
  } catch {
    /* The regular poll still runs. */
  } finally {
    partyVersionInFlight = false;
  }
}

/*
 * Party constants, copied from platform/src/lib/playTogether/types.ts so the
 * launcher offers exactly the same choices and wording as the website. "event"
 * is deliberately absent — the site filters it out of the picker because event
 * parties are created by the events flow, not by a person.
 */
const PARTY_NAME_MAX = 60;
const PARTY_VISIBILITY_LABELS = {
  public: "Public",
  friends: "Friends only",
  password: "Password",
  invite_only: "Invite only",
};
const VISIBILITY_OPTIONS = [
  { value: "public", hint: "Anyone signed in can join. Listed on Events, and in the PlayBound Discord without names." },
  { value: "friends", hint: "Only your friends can join." },
  { value: "password", hint: "Anyone with the password can join. Not listed publicly." },
  { value: "invite_only", hint: "People you invite can join." },
];

function partyDisplayName(party) {
  return party?.name?.trim() || `${party?.leaderUsername || "Someone"}'s party`;
}

/**
 * Who "I" am inside a party payload. The token validation now returns the
 * account id, but a launcher that has not re-validated since updating will not
 * have one yet, so fall back to matching the signed-in username against the
 * member list rather than showing every member's kick button.
 */
function currentUserId(party) {
  const id = state.accountState?.userId;
  if (id) return String(id);
  const username = state.accountState?.username;
  if (!username) return null;
  const match = (party?.members || []).find((m) => m.username === username);
  return match ? String(match.userId) : null;
}

/*
 * Activity privacy — the site's switches, in the same order and words.
 * Replaces a separate "Appear offline" header button that duplicated the
 * first of them.
 */
const PRIVACY_TOGGLES = [
  { key: "appearOffline", label: "Appear offline", description: "Friends see you as offline", fallback: false },
  { key: "hideActivityFromFriends", label: "Hide what I'm playing", description: "Stay online without sharing game activity", fallback: false },
  { key: "allowPlayInvites", label: "Allow play invites", description: "Friends can invite you to play", fallback: true },
  { key: "notifyFriendActivity", label: "Play activity notifications", description: "Friendsâ€™ activity and Play Together matches", fallback: true },
  { key: "findableByGames", label: "Let players find me by game", description: "Signed-in players can find you by the games in your library", fallback: false },
  { key: "showNameOnDiscord", label: "Show my name in Discord", description: "Your PlayBound username appears in #find-players when you're looking to play", fallback: true },
];

function wireActivityPrivacy() {
  const inputs = [...document.querySelectorAll("#friends-privacy [data-privacy-key]")];
  if (!inputs.length || !window.playbound.getAppearOffline || !window.playbound.setPresenceVisibility) {
    document.getElementById("friends-privacy")?.remove();
    return;
  }
  window.playbound.getAppearOffline().then((res) => {
    if (!res || res.error) return;
    for (const input of inputs) {
      const t = PRIVACY_TOGGLES.find((x) => x.key === input.dataset.privacyKey);
      const value = res[input.dataset.privacyKey];
      input.checked = typeof value === "boolean" ? value : t.fallback;
      input.disabled = false;
      input.onchange = async () => {
        const next = input.checked;
        inputs.forEach((i) => (i.disabled = true));
        const result = await window.playbound.setPresenceVisibility({ [input.dataset.privacyKey]: next });
        if (result?.error) input.checked = !next;
        inputs.forEach((i) => (i.disabled = false));
      };
    }
  });
}
let lfgActive = false;
let lfgGames = [];
let lfgSelection = [];

function paintLfgSummary() {
  const summary = document.getElementById("lfg-summary");
  if (!summary) return;
  if (!lfgActive) {
    summary.style.display = "none";
    return;
  }
  const titles = lfgGames.map((slug) => {
    const match = (partyGamesCache || []).find((g) => g.slug === slug);
    return match?.title || slug;
  });
  summary.style.display = "block";
  summary.textContent = `You're looking to party${
    titles.length ? ` · ${titles.join(", ")}` : " · up for anything"
  }`;
}

/**
 * "Look for party", with the preferred-game picker the site uses: turning it
 * off is one click, turning it on opens the picker first so the games can be
 * chosen up front rather than edited afterwards.
 */
function wireLfgButton() {
  const btn = document.getElementById("btn-lfg");
  const panel = document.getElementById("lfg-panel");
  if (!btn || !window.playbound.getLfg) {
    if (btn) btn.style.display = "none";
    return;
  }
  btn.title = "Let people know you want a game (expires in 60 minutes)";

  const paint = () => {
    const open = panel && panel.style.display !== "none";
    btn.textContent = lfgActive ? "Stop looking" : open ? "Close" : "Look for party";
    paintLfgSummary();
  };
  paint();

  void window.playbound
    .getLfg()
    .then((data) => {
      if (data?.myLfg) {
        lfgActive = Boolean(data.myLfg.active);
        lfgGames = Array.isArray(data.myLfg.gameSlugs)
          ? data.myLfg.gameSlugs
          : data.myLfg.gameSlug
          ? [data.myLfg.gameSlug]
          : [];
      }
      paint();
    })
    .catch(() => {});

  btn.onclick = async () => {
    if (!lfgActive) {
      if (!panel) return;
      const open = panel.style.display !== "none";
      panel.style.display = open ? "none" : "block";
      if (!open) {
        lfgSelection = [];
        await ensurePartyGames();
        renderLfgPicker();
      }
      paint();
      return;
    }
    btn.disabled = true;
    btn.textContent = "Saving…";
    const res = await window.playbound.setLfg(false, null);
    if (res?.error) setStatus(res.error, true);
    else {
      lfgActive = false;
      lfgGames = [];
    }
    btn.disabled = false;
    paint();
  };

  document.getElementById("btn-lfg-cancel")?.addEventListener("click", () => {
    if (panel) panel.style.display = "none";
    paint();
  });

  document.getElementById("lfg-search")?.addEventListener("input", () => renderLfgPicker());

  document.getElementById("btn-lfg-confirm")?.addEventListener("click", async () => {
    const confirmBtn = document.getElementById("btn-lfg-confirm");
    confirmBtn.disabled = true;
    confirmBtn.textContent = "Saving…";
    const res = await window.playbound.setLfg(true, lfgSelection);
    if (res?.error) {
      setStatus(res.error, true);
    } else {
      lfgActive = true;
      lfgGames = [...lfgSelection];
      if (panel) panel.style.display = "none";
    }
    confirmBtn.disabled = false;
    paint();
    renderLfgPicker();
  });
}

/** Selected picks pinned above a type-to-filter list of the catalog. */
function renderLfgPicker() {
  const chosenBox = document.getElementById("lfg-chosen");
  const optionsBox = document.getElementById("lfg-options");
  const confirmBtn = document.getElementById("btn-lfg-confirm");
  if (!chosenBox || !optionsBox) return;

  const games = partyGamesCache || [];
  const titleOf = (slug) => games.find((g) => g.slug === slug)?.title || slug;

  chosenBox.innerHTML = lfgSelection
    .map(
      (slug) =>
        `<button type="button" class="chip lfg-chip-selected" data-remove="${escapeHtml(
          slug
        )}" title="Remove">${escapeHtml(titleOf(slug))} ${uiIcon("x")}</button>`
    )
    .join("");

  const needle = (document.getElementById("lfg-search")?.value || "").trim().toLowerCase();
  const matches = games
    .filter((g) => !lfgSelection.includes(g.slug))
    .filter((g) => (needle ? g.title.toLowerCase().includes(needle) : true))
    .slice(0, needle ? 24 : 12);

  optionsBox.innerHTML = matches.length
    ? matches
        .map(
          (g) =>
            `<button type="button" class="chip lfg-chip" data-add="${escapeHtml(g.slug)}">${escapeHtml(g.title)}</button>`
        )
        .join("")
    : `<p class="view-sub" style="margin:0;font-size:12px;">No games match that.</p>`;

  if (confirmBtn) {
    confirmBtn.textContent = lfgSelection.length
      ? `Look for a party (${lfgSelection.length})`
      : "Look for a party";
  }

  chosenBox.querySelectorAll("[data-remove]").forEach((el) => {
    el.addEventListener("click", () => {
      lfgSelection = lfgSelection.filter((s) => s !== el.dataset.remove);
      renderLfgPicker();
    });
  });
  optionsBox.querySelectorAll("[data-add]").forEach((el) => {
    el.addEventListener("click", () => {
      lfgSelection = [...lfgSelection, el.dataset.add];
      renderLfgPicker();
    });
  });
}


/** Signed-out pitch. Mirrors ANON_FRIENDS_BENEFITS in platform FriendsView.tsx. */
const ANON_FRIENDS_BENEFITS = [
  { title: "Start a party", body: "Group up, then launch the same game together in one click." },
  { title: "Host online servers", body: "Spin up a server for your party — no port forwarding, no setup." },
  { title: "See who's playing", body: "Add friends, watch what they're in, and jump straight into it." },
];

function openFriendProfile(name) {
  void window.playbound.openExternal("https://playbound.club/users/" + encodeURIComponent(name));
}

async function setupFriendDirectory(container) {
  const directory = await friendDirectory();
  const roster = container.querySelector("#friends-content-area");
  if (!roster) return;
  const schedule = container.querySelector("#friends-availability-area");
  const privacy = container.querySelector("#friends-privacy");
  const requests = container.querySelector("#friends-requests");
  const tools = document.createElement("div");
  tools.className = "pb-directory";
  tools.innerHTML = `<nav class="pb-tablist" aria-label="Friends">
      <button data-pane="people">Friends</button><button data-pane="time">Find a time</button>
      <button data-pane="requests">Requests</button><button data-pane="privacy">Privacy</button>
    </nav>
    <div class="fd-tools">
      <section class="fd-lead"><div><small>PLAY TOGETHER</small><h2></h2><p></p></div><button class="fd-primary"></button></section>
      <input class="fd-input" type="search" aria-label="Search friends" placeholder="Search friends">
      <div class="pb-selection" hidden><strong></strong><button data-invite>Invite to party</button><button data-common>Shared games</button><button data-clear>Clear</button></div>
      <div class="pb-common" hidden></div>
    </div>`;
  schedule.before(tools);
  tools.after(privacy);
  const picked = new Set();
  const selection = tools.querySelector(".pb-selection");
  const common = tools.querySelector(".pb-common");
  const lead = tools.querySelector(".fd-lead");
  const search = tools.querySelector("input");
  const pane = name => tools.querySelector('[data-pane="'+name+'"]');
  let times = [];
  let invite;
  if (window.playbound.listPlayInvites && document.getElementById("notif-bell-btn")) {
    directory.watchInvites(window.playbound.listPlayInvites, value => { invite=value;paint(); },tools);
  }
  let signature;
  function filter() {
    const needle = search.value.trim().toLowerCase();
    for (const section of roster.querySelectorAll(".friends-section")) {
      for (const card of section.querySelectorAll(".pb-friend-card")) {
        card.hidden = !card.querySelector(".pb-friend-name").textContent.toLowerCase().includes(needle);
      }
      section.hidden = !section.querySelector(".pb-friend-card:not([hidden])");
    }
  }
  search.oninput = filter;
  function paint() {
    const { incoming, outgoing } = lastGoodRequests;
    pane("requests").textContent = incoming.length ? "Requests · "+incoming.length : "Requests";
    const nextSig = JSON.stringify(lastGoodRequests);
    if (signature !== nextSig) {
      signature = nextSig;
      directory.requestCards(requests, incoming, outgoing, {
        profile: openFriendProfile,
        respond: async (verb,id) => {
          const method = {accept:"acceptFriendRequest",decline:"declineFriendRequest",cancel:"cancelFriendRequest"}[verb];
          const result = await window.playbound[method](id);
          if (!result || result.error) throw Error(result?.error || "Please try again.");
          lastGoodRequests.incoming = incoming.filter(r=>r.id!==id);
          lastGoodRequests.outgoing = outgoing.filter(r=>r.id!==id);
          paint();
          await api.refreshFriendsData();
          if (verb==="accept") schedule.querySelector("#pa-refresh")?.click();
          return result;
        }
      });
    }
    const free = lastGoodFriends.filter(f=>f.presence?.lookingForPlayers || times.some(w=>w.id===f.id && w.free));
    const next = times.find(w=>w.match && lastGoodFriends.some(f=>f.id===w.id));
    const suggestion = directory.leadAction(lastGoodFriends, partyStore.current, lastDiscoverable || [], free, next, incoming.length,
      invite && {...invite,title:partyGamesCache?.find(g=>g.slug===invite.gameSlug)?.title});
    lead.querySelector("h2").textContent = suggestion.title;
    lead.querySelector("p").textContent = suggestion.info;
    const action = lead.querySelector("button");
    action.textContent = suggestion.action;
    action.onclick = () => {
      switch (suggestion.type) {
        case "invite": document.getElementById("notif-bell-btn")?.click(); break;
        case "party": container.querySelector("#friends-party-area").scrollIntoView(); break;
        case "join": Array.from(roster.querySelectorAll(".btn-join-friend-party")).find(b=>b.dataset.id===suggestion.id)?.click(); break;
        case "add": void api.toggleAddFriendsPanel(true); break;
        case "requests": pane("requests").click(); break;
        case "time": pane("time").click(); if(next) schedule.onplan?.(next.id); break;
        case "choose":
          picked.clear();
          free.slice(0,7).forEach(f=>picked.add(String(f.id)));
          common.hidden = false;
          paint();
          break;
      }
    };
    const people = lastGoodFriends.filter(f=>picked.has(String(f.id)));
    for(const id of picked) if(!people.some(f=>String(f.id)===id)) picked.delete(id);
    for(const box of roster.querySelectorAll("[data-pick-friend]")) box.checked=picked.has(box.dataset.pickFriend);
    selection.hidden=!picked.size || roster.hidden;
    selection.querySelector("strong").textContent=picked.size+" selected";
    selection.querySelector("[data-invite]").hidden=!!partyStore.current;
    if(!picked.size) common.hidden=true;
    if(!common.hidden) {
      const games = directory.compatibleGames(people,partyGamesCache || []);
      common.replaceChildren();
      if(!games.length) common.textContent="No matching multiplayer installs for this group. Check editions and player limits.";
      for(const g of games){
        const btn=document.createElement("button");
        btn.textContent=[g.title||g.slug,g.editionSlug].filter(Boolean).join(" · ");
        btn.onclick=async()=>{
          if (partyStore.current) return api.openGameDetail(g.slug,"friends");
          await toggleCreatePartyPanel(true,g);
          const panel=container.querySelector("#create-party-panel");
          for(const box of panel.querySelectorAll(".create-party-friend"))box.checked=picked.has(box.value);
          panel.scrollIntoView({block:"start"});
        };
        common.append(btn);
      }
    }
    filter();
  }
  schedule.addEventListener("friendtimes",e=>{
    times=e.detail;
    roster.freeIds = new Set(times.filter(w=>w.free).map(w=>w.id));
    paint();
  });
  roster.addEventListener("change",e=>{
    const id=e.target.dataset.pickFriend;
    if(id){if(e.target.checked)picked.add(id);else picked.delete(id);paint();}
  });
  roster.addEventListener("rosterchange",paint);
  tools.querySelector("[data-clear]").onclick=()=>{picked.clear();paint();};
  tools.querySelector("[data-invite]").onclick=async()=>{
    if (partyStore.current) return;
    await toggleCreatePartyPanel(true);
    const panel=container.querySelector("#create-party-panel");
    for(const box of panel.querySelectorAll(".create-party-friend"))box.checked=picked.has(box.value);
    panel.scrollIntoView({block:"start"});
  };
  tools.querySelector("[data-common]").onclick=()=>{common.hidden=!common.hidden; paint();};
  for(const btn of tools.querySelectorAll("[data-pane]"))btn.onclick=()=>{
    for(const tab of tools.querySelectorAll("[data-pane]"))tab.setAttribute("aria-pressed",String(tab===btn));
    roster.hidden=tools.querySelector(".fd-tools").hidden=btn.dataset.pane!=="people";
    schedule.hidden=btn.dataset.pane!=="time";
    requests.hidden=btn.dataset.pane!=="requests";
    privacy.hidden=btn.dataset.pane!=="privacy";privacy.open=!privacy.hidden;
    paint();
  };
  pane("people").click();
}

async function renderFriendsView({partyId} = {}) {
  const container = views.friends;
  
  if (!state.accountState.connected) {
    api.restorePartyArea?.();
    partyStore.clear();
    prefetchedBundle = null;
    // Never carry one account's friends into the next sign-in.
    lastGoodFriends = [];
    lastGoodRequests.incoming = [];
    lastGoodRequests.outgoing = [];
    container.innerHTML = `
      <div class="section-header" style="margin-top: 0">
        <div>
          <h1 class="view-title" style="margin: 0">Friends</h1>
          <p class="view-sub" style="margin: 4px 0 0 0">See who's playing and manage friend requests.</p>
        </div>
      </div>
      <div style="text-align: center; padding: 32px 20px; border: 1px solid var(--border); border-radius: 12px; margin-top: 20px;">
        <h2 style="margin: 0; font-size: 20px; font-weight: 800;">Play together on PlayBound</h2>
        <p class="view-sub" style="margin: 6px auto 0; max-width: 420px;">
          A free account unlocks the social side of the launcher. Games stay free either way.
        </p>
        <div style="display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); max-width: 560px; margin: 20px auto 0; text-align: left;">
          ${ANON_FRIENDS_BENEFITS.map(
            (b) => `
            <div style="border: 1px solid var(--border); border-radius: 8px; padding: 12px; background: var(--bg-secondary, transparent);">
              <p style="margin: 0; font-size: 13px; font-weight: 700;">${b.title}</p>
              <p class="view-sub" style="margin: 4px 0 0 0; font-size: 12px;">${b.body}</p>
            </div>`
          ).join("")}
        </div>
        <div style="display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; margin-top: 20px;">
          <button class="btn-primary" id="btn-friends-create-party">Create a party</button>
          <button class="btn-secondary" id="btn-friends-login">Sign in</button>
        </div>
        <p class="view-sub" style="margin: 12px 0 0 0; font-size: 12px;">Free forever. No card required.</p>
      </div>
    `;
    container.prepend(playNavigation("friends"));
    // Create a party opens signup; Sign in opens the handoff page directly.
    document.getElementById("btn-friends-create-party")?.addEventListener("click", () => {
      void window.playbound.signIn?.("sign-up");
    });
    document.getElementById("btn-friends-login")?.addEventListener("click", () => {
      void window.playbound.signIn?.();
    });
    return;
  }

  // Initial skeleton
  if (!container.querySelector("#friends-content-area")) {
    container.innerHTML = `
      <div class="section-header" style="margin-top: 0">
        <div>
          <h1 class="view-title" style="margin: 0">Friends</h1>
          <p class="view-sub" style="margin: 4px 0 0 0">See who's playing and jump in together.</p>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center;">
          <!-- Full-size buttons, not btn-sm: these are the page's primary actions. -->
          <button class="btn-primary friends-action-btn" id="btn-toggle-create-party">Start Party</button>
          <button class="btn-secondary friends-action-btn" id="btn-lfg">Look for party</button>
          <button class="btn-secondary friends-action-btn" id="btn-free-now">I’m free now</button>
          <button class="btn-primary friends-action-btn" id="btn-toggle-add-friend">+ Add friends</button>
          <button class="btn-secondary friends-action-btn" id="btn-friends-size" title="Shrink PlayBound to a small window that stays on top of your game">Friend View</button>
        </div>
      </div>

      <p class="view-sub" id="lfg-summary" style="display: none; margin: 8px 0 0; font-size: 13px;"></p>

      <!-- Same four switches and wording as the site's Friends page. -->
      <details id="friends-privacy" style="margin-top: 12px; border: 1px solid var(--border); border-radius: 12px; padding: 8px 12px;">
        <summary style="cursor: pointer; font-size: 14px; font-weight: 600;">Activity privacy</summary>
        <div id="friends-privacy-body" style="display: grid; gap: 10px; margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--border);">
          ${PRIVACY_TOGGLES.map(
            (t) => `
            <label style="display: flex; align-items: center; justify-content: space-between; gap: 12px; cursor: pointer;">
              <span>
                <span style="display: block; font-size: 13px; font-weight: 600;">${t.label}</span>
                <span class="view-sub" style="display: block; font-size: 12px; margin: 0;">${t.description}</span>
              </span>
              <input type="checkbox" data-privacy-key="${t.key}" disabled />
            </label>`
          ).join("")}
        </div>
      </details>

      <div id="lfg-panel" class="party-panel" style="display: none; margin-top: 16px;">
        <div class="party-panel-body">
          <div>
            <h2 style="margin: 0; font-size: 16px; font-weight: bold;">What do you want to play?</h2>
            <p class="view-sub" style="margin: 4px 0 0; font-size: 13px;">
              Pick games or leave this blank if you’re up for anything. Your PlayBound username and game picks appear in #find-players on the PlayBound Discord for up to an hour. You can hide your name in Friends → Privacy.
            </p>
          </div>
          <div id="lfg-chosen" class="card-tags" style="margin: 0;"></div>
          <input type="text" class="input-text" id="lfg-search" placeholder="Search games…" autocomplete="off" style="width: 100%;" />
          <div id="lfg-options" class="card-tags" style="margin: 0; max-height: 180px; overflow: auto;"></div>
          <div style="display: flex; flex-wrap: wrap; gap: 8px;">
            <button class="btn-primary" id="btn-lfg-confirm">Look for a party</button>
            <button class="btn-secondary" id="btn-lfg-cancel">Cancel</button>
          </div>
        </div>
      </div>

      <dialog class="fd-modal" aria-label="Add friends" id="add-friends-panel">
        <button class="fd-close" aria-label="Close">×</button>
        <div style="display: flex; gap: 8px; margin-bottom: 12px; align-items: center; flex-wrap: wrap;">
          <h2 style="margin: 0; font-size: 16px; font-weight: bold; margin-right: 8px;">Add friends</h2>
          <button class="btn-primary btn-sm" id="add-friends-tab-username" style="border-radius: 16px; padding: 4px 12px;">By username</button>
          <button class="btn-secondary btn-sm" id="add-friends-tab-players" style="border-radius: 16px; padding: 4px 12px; border: none; background: transparent; color: var(--text-muted);">Find players</button>
          <button class="btn-secondary btn-sm" id="add-friends-tab-email" style="border-radius: 16px; padding: 4px 12px; border: none; background: transparent; color: var(--text-muted);">Invite by email</button>
        </div>

        <div class="fd-search" id="add-friends-form-username"></div>

        <form id="add-friends-form-players" style="display: none; flex-direction: column; gap: 8px;">
          <p class="view-sub" style="font-size: 12px; margin: 0;">Find people with a game in their library, or anyone playing a genre.</p>
          <div style="display: flex; gap: 8px;">
            <select class="input-text" id="add-friends-game-select" style="flex: 1;">
              <option value="">Any game...</option>
            </select>
            <select class="input-text" id="add-friends-genre-select" style="flex: 1;">
              <option value="">Any genre...</option>
            </select>
            <button type="submit" class="btn-primary" id="btn-search-players" style="border-radius: 16px; padding: 0 16px;">Find</button>
          </div>
        </form>

        <form id="add-friends-form-email" style="display: none; flex-direction: column; gap: 8px;">
          <p class="view-sub" style="font-size: 12px; margin: 0;">Invite someone to PlayBound by email. If they already have an account, we'll send a friend request.</p>
          <div style="display: flex; gap: 8px;">
            <input type="email" class="input-text" id="add-friends-email-input" placeholder="friend@example.com" style="flex: 1;" />
            <button type="submit" class="btn-primary" id="btn-invite-email" style="border-radius: 16px; padding: 0 16px;">Send invite</button>
          </div>
        </form>

        <div id="add-friends-message" style="margin-top: 12px; font-size: 14px; color: var(--text-muted); display: none;"></div>
        <div id="add-friends-results" style="margin-top: 12px;"></div>
      </dialog>

      <div id="create-party-panel" class="create-party-card" style="display: none; margin-top: 16px;">
        <div class="create-party-header">
          <div>
            <h4 class="create-party-title">Create a Party</h4>
            <p class="create-party-subtitle">Host a lobby, invite friends, then pick a game in the party window.</p>
          </div>
          <button type="button" class="create-party-close" id="btn-create-party-close" aria-label="Close">
            ${uiIcon("x", "", 18)}
          </button>
        </div>

        <div class="create-party-field">
          <label class="create-party-label" for="create-party-name">
            Party name <span class="create-party-label-opt">(optional)</span>
          </label>
          <input type="text" class="create-party-input" id="create-party-name" maxlength="${PARTY_NAME_MAX}" placeholder="Friday raid, OpenRA night…" autocomplete="off" />
        </div>

        <div class="create-party-field">
          <label class="create-party-label" for="create-party-visibility">Who can join</label>
          <select class="create-party-input" id="create-party-visibility">
            ${VISIBILITY_OPTIONS.map(
              (o) => `<option value="${o.value}">${escapeHtml(PARTY_VISIBILITY_LABELS[o.value])}</option>`
            ).join("")}
          </select>
          <p class="create-party-hint" id="create-party-visibility-hint"></p>
        </div>

        <div class="create-party-field" id="create-party-password-wrap" style="display: none;">
          <label class="create-party-label" for="create-party-password">Party password</label>
          <input type="text" class="create-party-input" id="create-party-password" placeholder="At least 4 characters" autocomplete="off" />
        </div>

        <label class="create-party-voice-box">
          <div style="min-width: 0; flex: 1;">
            <span class="create-party-voice-title">Voice channel</span>
            <span class="create-party-voice-desc">Allow members to join voice from the party</span>
          </div>
          <input type="checkbox" class="create-party-checkbox" id="create-party-voice" checked />
        </label>

        <div class="create-party-field">
          <span class="create-party-label">Invite Friends <span class="create-party-label-opt">(Optional)</span></span>
          <div id="create-party-friends" class="create-party-friends-box"></div>
        </div>

        <div id="create-party-message" class="create-party-error" style="display: none;"></div>
        <button type="button" class="create-party-submit-btn" id="btn-create-party-submit">Create Party</button>
      </div>

      <div id="friends-party-area" style="margin-top: 20px;"></div>
      <div id="friends-availability-area" style="margin-top: 20px;"></div>
      <div id="friends-requests" class="fd-requests" hidden></div>
      <div id="friends-refresh-error" role="alert" hidden>Couldn’t refresh your friends. <button class="fd-button">Retry</button></div>
      <div id="friends-content-area" style="margin-top: 20px;">
        <p class="view-sub">Loading friends...</p>
      </div>
    `;

    container.prepend(playNavigation("friends"));
    document.getElementById("btn-toggle-add-friend").onclick = () => api.toggleAddFriendsPanel();
    document.getElementById("btn-toggle-create-party").onclick = () => toggleCreatePartyPanel();
    await setupFriendDirectory(container);
    container.querySelector("#friends-refresh-error button").onclick=()=>api.refreshFriendsData();
    container.querySelector("#btn-free-now").onclick=()=>{
      container.querySelector('[data-pane="time"]').click();
      container.querySelector("#pa-now")?.click();
    };
    wireActivityPrivacy();
    wireLfgButton();
    mountPlayAvailability(document.getElementById("friends-availability-area"));
    document.getElementById("btn-friends-size")?.addEventListener("click", () => {
      void window.playbound.setFriendSize(true);
    });
    // One library sync when the Friends shell first mounts — not on every remount/poll.
    if (window.playbound.syncLibraryNow) void window.playbound.syncLibraryNow({ quiet: true });
  }

  {
    const pane=state.currentViewParams?.availability || state.currentViewParams?.section==="schedule" ? "time" :
      state.currentViewParams?.section==="requests" ? "requests" : "people";
    const tab=container.querySelector('[data-pane="'+pane+'"]');
    if(tab?.getAttribute("aria-pressed")!=="true") tab?.click();
  }
  await ensurePartyGames();
  // An explicit invitation or device handoff needs the current server selection.
  // The regular Friends tab can still use its prefetched snapshot.
  if (!partyId && partyStore.current) paintPartyArea({ myParties: [partyStore.current] });
  // Opening the view is a deliberate look at it, so the events strip re-reads.
  upcomingEventsCache = { at: 0, data: upcomingEventsCache.data };
  await api.refreshFriendsData({partyId});
  syncFriendsPoll();
  markViewReady(container);
}

function syncFriendsPoll() {
  const live = Boolean(partyStore.current && partyStore.current.status !== "ended");
  const liveMs = partyVersionsWorking ? LIVE_PARTY_POLL_WITH_VERSION_MS : LIVE_PARTY_POLL_MS;
  const next = live && !localPlaying ? liveMs : FRIENDS_POLL_MS;
  syncPartyVersionPoll();
  if (friendsPollInterval && friendsPollMs === next) return;
  if (friendsPollInterval) {
    clearInterval(friendsPollInterval);
    friendsPollInterval = null;
  }
  friendsPollMs = next;
  friendsPollInterval = setInterval(() => {
    const inLiveParty = Boolean(partyStore.current && partyStore.current.status !== "ended");
    if ((state.currentView === "friends" || inLiveParty) && state.accountState.connected) {
      /*
       * Kept running rather than torn down: the panel is still mounted and the
       * moment the window comes back we want the next tick on schedule. A live
       * party or a running game overrides this — see pollGate.
       */
      if (pollSuspended({ liveParty: inLiveParty, playing: localPlaying })) return;
      void pollFriendsData();
    } else {
      clearInterval(friendsPollInterval);
      friendsPollInterval = null;
    }
  }, friendsPollMs);
}

/*
 * A tick that lands while the previous one is still open is dropped.
 *
 * A live party polls every 3s and each pass is several requests; on a slow
 * connection they overlapped and queued, so the panel fell further behind the
 * longer it stayed open. Only the poll goes through here — the mutation paths
 * call refreshFriendsData directly because they have to see their own write.
 */
let friendsPollInFlight = null;

function pollFriendsData() {
  if (friendsPollInFlight) return friendsPollInFlight;
  friendsPollInFlight = Promise.resolve(api.refreshFriendsData()).finally(() => {
    friendsPollInFlight = null;
  });
  return friendsPollInFlight;
}

function setLocalPlaying(next) {
  const on = Boolean(next);
  if (localPlaying === on) return;
  localPlaying = on;
  syncFriendsPoll();
}

async function refreshLocalPlaying() {
  if (!window.playbound.getPlayingGame) {
    setLocalPlaying(false);
    return;
  }
  try {
    const slug = await window.playbound.getPlayingGame();
    setLocalPlaying(Boolean(slug));
  } catch {
    setLocalPlaying(false);
  }
}

if (!playPollWired) {
  playPollWired = true;
  void refreshLocalPlaying();
  window.playbound.onGameStarted?.(() => setLocalPlaying(true));
  window.playbound.onGameExited?.((data) => {
    void refreshLocalPlaying();
    if (data?.slug) void notifyPartyGameClosed(data.slug);
  });
}

/** Tell the server the local game closed; retry until presence catches up. */
async function notifyPartyGameClosed(slug) {
  pendingJoin = null;
  setStatus("");
  const party = partyStore.current;
  if (!party?.id || party.gameSlug !== slug) return;
  if (slug === "hedgewars") void window.playbound.stopHedgewarsLocalServer?.();
  if (party.status !== "playing" && party.status !== "launching") return;
  if (!window.playbound.exitPartyGame) return;

  for (const delay of [0, 2500, 6000]) {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    const res = await window.playbound.exitPartyGame(party.id);
    const status = res?.party?.status;
    if (status && status !== "playing" && status !== "launching") break;
  }
  const areaSlot = document.getElementById("friends-party-area");
  if (areaSlot) areaSlot.dataset.sig = "";
  void api.refreshFriendsData();
}

/** Ensure myParties matches viewer membership; one refetch on transient drift. */
async function reconcilePartiesPayload(partiesData, retried = false) {
  if (!partiesData || partiesData.error) return partiesData;

  if (!state.accountState?.userId && window.playbound.getAccount) {
    try {
      const acc = await window.playbound.getAccount();
      if (acc) state.accountState = { ...state.accountState, ...acc };
    } catch {
      /* ignore */
    }
  }

  const userId = state.accountState?.userId;
  const mine = Array.isArray(partiesData.myParties) ? partiesData.myParties : [];
  const active = mine[0] || null;

  if (userId && active) {
    const inRoster = (active.members || []).some((m) => String(m.userId) === String(userId));
    if (!inRoster && !retried && window.playbound.getParties) {
      console.warn("[friends] myParties roster missing viewer — refetching parties");
      const retry = await window.playbound.getParties();
      return reconcilePartiesPayload(retry, true);
    }
  }

  if (!active && userId) {
    const discoverable = Array.isArray(partiesData.discoverable) ? partiesData.discoverable : [];
    const joined = discoverable.find((p) =>
      (p.members || []).some((m) => String(m.userId) === String(userId))
    );
    if (joined) {
      return { ...partiesData, myParties: [joined] };
    }
  }

  return partiesData;
}

/*
 * Friends' joinable parties, on their own cadence.
 *
 * The party payload has to stay current to the second while a lobby is live;
 * the discoverable list beside it costs more to compute than the party itself
 * and nobody minds it being a few seconds behind. Asking for it less often is
 * the difference, and the last one stays on screen in between.
 */
const DISCOVERABLE_MIN_MS = CADENCE.discoverablePartiesMinMs;
let lastDiscoverableAt = 0;
let lastDiscoverable = [];

/** Carry the last discoverable list across passes that skipped fetching it. */
function withCachedDiscoverable(data) {
  if (!data || data.error) return data;
  if (Array.isArray(data.discoverable)) {
    lastDiscoverable = data.discoverable;
    return data;
  }
  return { ...data, discoverable: lastDiscoverable };
}

async function loadParties() {
  if (!window.playbound.getParties) return null;
  const includeDiscoverable = Date.now() - lastDiscoverableAt >= DISCOVERABLE_MIN_MS;
  if (includeDiscoverable) lastDiscoverableAt = Date.now();
  const data = await window.playbound.getParties(
    includeDiscoverable ? undefined : { includeDiscoverable: false }
  );
  return withCachedDiscoverable(data);
}

/*
 * Friends + requests + parties in one request.
 *
 * These three are always needed together and polled every 3s while a party is
 * live; separately that is three serverless invocations per pass, each
 * re-authenticating and re-opening the same DB connection. /api/party-sync
 * composes them from the same server-side functions, so the shapes are
 * identical.
 *
 * Falls back to the three individual calls whenever the merged one is
 * unavailable — an older build, or a launcher pointed at a deployment that
 * predates the endpoint — so a version skew degrades to the old cost rather
 * than an empty panel.
 */
async function loadFriendsBundle() {
  const partyRead = partyStore.beginRead();
  const includeDiscoverable = Date.now() - lastDiscoverableAt >= DISCOVERABLE_MIN_MS;

  if (window.playbound.getPartySync) {
    if (includeDiscoverable) lastDiscoverableAt = Date.now();
    const data = await window.playbound.getPartySync(
      includeDiscoverable ? undefined : { includeDiscoverable: false }
    );
    if (data && !data.error) {
      return {
        friendsData: { friends: data.friends },
        requestsData: { incoming: data.incoming, outgoing: data.outgoing },
        partyRead,
        partiesRaw: withCachedDiscoverable({
          myParties: data.myParties,
          ...(Array.isArray(data.discoverable) ? { discoverable: data.discoverable } : {}),
          ...(Array.isArray(data.errors) ? { errors: data.errors } : {}),
        }),
      };
    }
    // Merged call failed — do not consume the discoverable throttle window.
    if (includeDiscoverable) lastDiscoverableAt = 0;
  }

  const [friendsData, requestsData, partiesRaw] = await Promise.all([
    window.playbound.getFriends(),
    window.playbound.getFriendRequests(),
    loadParties(),
  ]);
  return { friendsData, requestsData, partiesRaw, partyRead };
}

/*
 * Scheduled events do not change on a party's cadence.
 *
 * A live party polls this view every 3s, and the events feed was one of the
 * four requests each pass — for a list of things happening hours from now. It
 * gets its own interval, and the party payload keeps the fast lane.
 */
const UPCOMING_EVENTS_TTL_MS = CADENCE.upcomingEventsTtlMs;
let upcomingEventsCache = { at: 0, data: { events: [] } };

async function loadUpcomingEvents() {
  if (!window.playbound.getFriendsUpcomingEvents) return { events: [] };
  if (Date.now() - upcomingEventsCache.at < UPCOMING_EVENTS_TTL_MS) {
    return upcomingEventsCache.data;
  }
  // Stamped before the await so a slow request cannot stack up behind itself.
  upcomingEventsCache = { at: Date.now(), data: upcomingEventsCache.data };
  const data = await window.playbound
    .getFriendsUpcomingEvents()
    .catch(() => upcomingEventsCache.data);
  upcomingEventsCache = { at: Date.now(), data: data || { events: [] } };
  return upcomingEventsCache.data;
}

/*
 * A bundle requested before the view opened (boot idle time), so the first
 * open paints from it instead of waiting on /api/party-sync. Used once, and
 * only while fresh.
 */
let prefetchedBundle = null;
const PREFETCH_FRESH_MS = 20_000;

export function prefetchFriendsBundle() {
  if (!state.accountState?.connected || prefetchedBundle) return;
  const promise = loadFriendsBundle().catch(() => null);
  prefetchedBundle = { at: Date.now(), promise };
}

function takePrefetchedBundle() {
  const p = prefetchedBundle;
  prefetchedBundle = null;
  return p && Date.now() - p.at < PREFETCH_FRESH_MS ? p.promise : null;
}

/** Saved worlds per game slug, fetched once per view session. */
const savedWorldsCache = new Map();
const savedWorldsInFlight = new Set();

function ensureSavedWorlds(gameSlug) {
  if (!gameSlug || savedWorldsCache.has(gameSlug) || savedWorldsInFlight.has(gameSlug)) return;
  if (!window.playbound.getSavedWorlds) return;
  savedWorldsInFlight.add(gameSlug);
  window.playbound
    .getSavedWorlds(gameSlug)
    .then((res) => {
      savedWorldsCache.set(gameSlug, Array.isArray(res?.worlds) ? res.worlds : []);
      // The party signature includes savedWorldsLoaded, so this repaints.
      void api.refreshFriendsData();
    })
    .catch(() => {})
    .finally(() => savedWorldsInFlight.delete(gameSlug));
}

let lastGoodFriends = [];
const lastGoodRequests = { incoming: [], outgoing: [] };

async function refreshFriendsData({partyId} = {}) {
  const content = document.getElementById("friends-content-area");
  if (!content) return;

  try {
    // Started together: the game list comes from the local catalog and has
    // no reason to hold up the network request behind it.
    if (partyId) prefetchedBundle = null;
    const prefetched = partyId ? loadFriendsBundle() : takePrefetchedBundle();
    const [, prefetchedResult, upcomingEventsData] = await Promise.all([
      ensurePartyGames(),
      prefetched || Promise.resolve(null),
      loadUpcomingEvents(),
    ]);
    const bundle = prefetchedResult || (await loadFriendsBundle());
    const { friendsData, requestsData, partiesRaw, partyRead } = bundle;
    const reconciled = await reconcilePartiesPayload(partiesRaw);
    const partiesData = partyStore.acceptRead(reconciled, partyRead, {
      keepDuringInstall: state.returnToFriendsParty,
    });
    /*
     * A poll that came back without a list (timeout, `errors: ["friends"]`)
     * is not an empty friends list. Treating it as one blanked the page to
     * "No friends yet" for a pass whenever a single request failed.
     */
    const failure = document.getElementById("friends-refresh-error");
    if (failure) failure.hidden = Array.isArray(friendsData?.friends);
    if (Array.isArray(friendsData?.friends)) lastGoodFriends = friendsData.friends;
    if (Array.isArray(requestsData?.incoming)) lastGoodRequests.incoming = requestsData.incoming;
    if (Array.isArray(requestsData?.outgoing)) lastGoodRequests.outgoing = requestsData.outgoing;
    const friends = lastGoodFriends;
    state._createPartyFriends = friends;
    paintPartyArea(partiesData, { force: Boolean(partyId) && !partyStore.pending });
    syncFriendsPoll();
    const activeParty = Array.isArray(partiesData?.myParties) ? partiesData.myParties[0] : null;
    void syncVirtualLanConnection(activeParty).catch((error) => {
      setStatus(error?.message || "Could not update the party network connection.", true);
    });
    if (activeParty?.id) void refreshPartyChat(activeParty);

    const incomingRequests = lastGoodRequests.incoming;
    const outgoingRequests = lastGoodRequests.outgoing;

    /*
     * The site collapses every non-offline state into one "Online" section
     * rather than a section per status, ordering in-party first so the people
     * you can act on lead. Anyone the server considers offline is excluded even
     * if a stale presence flag would otherwise place them above.
     */
    const inParty = friends.filter((f) => f.presence?.currentPartyId);
    const playing = friends.filter((f) => f.presence?.status === "playing");
    const looking = friends.filter(
      (f) => f.presence?.lookingForPlayers && f.presence?.status !== "playing"
    );
    const away = friends.filter((f) => f.presence?.status === "away");
    const online = friends.filter((f) =>
      ["online", "browsing", "viewing_game", "installing", "launching"].includes(f.presence?.status)
    );
    const offline = friends.filter(
      (f) =>
        !["playing", "online", "browsing", "away", "viewing_game", "installing", "launching"].includes(
          f.presence?.status
        )
    );

    const offlineIds = new Set(offline.map((f) => f.id));
    const seenOnline = new Set();
    const onlineAll = [];
    for (const f of [...inParty, ...playing, ...looking, ...online, ...away]) {
      if (offlineIds.has(f.id) || seenOnline.has(f.id)) continue;
      seenOnline.add(f.id);
      onlineAll.push(f);
    }

    let html = "";

    if (!friends.length && !incomingRequests.length && !outgoingRequests.length) {
      html += `
        <div style="text-align: center; padding: 40px 0; border: 1px dashed var(--border); border-radius: 12px;">
          <p class="view-sub">No friends yet. Find someone above — outgoing requests will show here until they accept.</p>
          <button class="btn-primary" style="margin-top: 12px" id="btn-find-friends">Find Friends</button>
        </div>
      `;
    }

    const free = friends.filter(f=>f.presence?.lookingForPlayers || content.freeIds?.has(f.id));
    if (free.length) html += buildFriendsSectionHtml("Free now", free);
    const others = onlineAll.filter(f=>!free.includes(f));
    const remaining = offline.filter(f=>!free.includes(f));
    if (others.length) html += buildFriendsSectionHtml("Online", others);
    if (remaining.length) html += buildFriendsSectionHtml("Offline", remaining);

    const upcomingEvents = Array.isArray(upcomingEventsData?.events) ? upcomingEventsData.events : [];
    if (upcomingEvents.length > 0) {
      html += `
        <section class="pb-friends-upcoming" style="margin-top: 16px;">
          <h2 class="pb-friends-upcoming-title">Upcoming with friends</h2>
          <div style="display: flex; flex-direction: column; gap: 12px; margin-top: 4px;">
            ${upcomingEvents
              .map(
                (e) => `
              <div style="display: flex; flex-direction: column; gap: 2px;">
                <a class="btn-event-link" data-id="${escapeHtml(e.id)}" style="font-weight: 700; color: var(--text-main); cursor: pointer; text-decoration: none; font-size: 14px;">
                  ${escapeHtml(e.title)}
                </a>
                <div style="display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--text-dim);">
                  ${uiIcon("events", "", 14)}
                  <span>${escapeHtml(e.startsAt ? new Date(e.startsAt).toLocaleString() : "")}</span>
                </div>
                <div style="font-size: 12px; color: var(--text-dim);">
                  ${escapeHtml(e.friendNames[0] || "Friend")}${
                  e.friendCount > 1
                    ? ` and ${e.friendCount - 1} other friend${e.friendCount - 1 === 1 ? "" : "s"}`
                    : ""
                } going
                </div>
              </div>
            `
              )
              .join("")}
          </div>
        </section>
      `;
    }

    if (content.lastRender !== html) {
      content.lastRender = html;
      content.innerHTML = html;

      document.getElementById("btn-find-friends")?.addEventListener("click", () => {
        void api.toggleAddFriendsPanel(true);
      });

      // Attach event listeners
      content.querySelectorAll("[data-profile]").forEach(btn => {
        btn.onclick = () => openFriendProfile(btn.dataset.profile);
      });

      content.querySelectorAll("[data-invite-person]").forEach(btn => {
        btn.onclick = async () => {
          await toggleCreatePartyPanel(true);
          const panel = document.getElementById("create-party-panel");
          for (const box of panel.querySelectorAll(".create-party-friend")) box.checked = box.value===btn.dataset.invitePerson;
          panel.scrollIntoView({block:"start"});
        };
      });
      content.querySelectorAll(".btn-remove-friend").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (!confirm("Are you sure you want to remove this friend?")) return;
          btn.disabled = true;
          await window.playbound.removeFriend(btn.dataset.id);
          api.refreshFriendsData();
        });
      });

      content.querySelectorAll(".btn-view-game").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const slug = btn.dataset.slug;
          if (slug) api.openGameDetail(slug, "friends");
        });
      });

      content.querySelectorAll(".btn-request-party").forEach((btn) => {
        btn.addEventListener("click", async (e) => {
          e.stopPropagation();
          btn.disabled = true;
          btn.textContent = "Asking…";
          const res = await window.playbound.requestFriendParty(btn.dataset.friendId, btn.dataset.slug);
          const delivery = res?.results?.[0];
          if (delivery?.status === 201) {
            btn.textContent = "Requested";
            setStatus("Party request sent. Your friend can accept it in notifications.");
          } else {
            btn.disabled = false;
            btn.textContent = "Join";
            setStatus(res?.error || delivery?.error || "Could not request a party.", true);
          }
        });
      });

      content.querySelectorAll(".btn-event-link").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const id = btn.dataset.id;
          if (id) api.openEventDetail(id, "friends");
        });
      });

      content.querySelectorAll(".btn-friend-discord").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          // Prefers the desktop app when it is installed.
          void (window.playbound.openDiscordInvite?.("https://discord.com/app") ??
            window.playbound.openExternal("https://discord.com/app"));
        });
      });

      content.querySelectorAll(".btn-join-friend-party").forEach((btn) => {
        btn.addEventListener("click", async (e) => {
          e.stopPropagation();
          btn.disabled = true;
          btn.textContent = "Joining…";
          const res = await window.playbound.joinParty(btn.dataset.id);
          if (res?.error) {
            btn.disabled = false;
            btn.textContent = "Join Party";
            setStatus(res.error, true);
            return;
          }
          api.refreshFriendsData();
        });
      });
    }

    content.dispatchEvent(new Event("rosterchange"));
    const onlineCount = onlineAll.length;
    const friendsNav = document.querySelector('#view-multiplayer [data-play-view="friends"],.nav-btn[data-view="friends"]');
    if (friendsNav) {
      friendsNav.setAttribute("data-online-count", String(onlineCount));
      const badge = friendsNav.querySelector(".friends-online-badge") || document.createElement("span");
      badge.className = "friends-online-badge";
      badge.style.cssText = "margin-left:6px;font-size:11px;font-weight:700;opacity:0.75";
      badge.textContent = onlineCount > 0 ? String(onlineCount) : "";
      if (!badge.parentElement) friendsNav.appendChild(badge);
    }
  } catch (err) {
    const error = document.getElementById("friends-refresh-error");
    if (error) error.hidden = false;
    if (content.lastRender == null) content.textContent = "Friends unavailable.";
  }
}

/**
 * One friend, laid out like the site's FriendCard: presence-tinted avatar dot,
 * name + Discord pip, a subtitle that states what they are doing, the single
 * most useful action, and the shared-library chips pinned to the bottom.
 */
function buildFriendCardHtml(f) {
  const presence = f.presence || {};
  const isPlaying = presence.status === "playing";
  const isAway = presence.status === "away";
  const isLooking = Boolean(presence.lookingForPlayers);
  const isFree = document.getElementById("friends-content-area")?.freeIds?.has(f.id);
  const inParty = Boolean(presence.currentPartyId);
  const offline =
    !isPlaying &&
    !isAway &&
    !isLooking &&
    !inParty &&
    !["online", "browsing", "viewing_game", "installing", "launching"].includes(presence.status);

  const gameSlug = presence.currentGameId || "";
  const gameLabel = presence.currentGameTitle || presence.currentGameId || "";
  const lfgSlug = !isPlaying && isLooking ? presence.lookingForPlayersGameId || "" : "";

  let subtitle;
  if (inParty) {
    subtitle = `<span style="color: var(--primary); font-weight: 600;">In a party${
      gameLabel ? ` · ${escapeHtml(gameLabel)}` : ""
    }</span>`;
  } else if (isPlaying) {
    subtitle = `<span style="color: var(--primary); font-weight: 600;">
      ${uiIcon("games", "", 15)}
      Playing ${escapeHtml(gameLabel || "a game")}${
      isLooking ? " · Looking for players" : ""
    }</span>`;
  } else if (isLooking) {
    const lfgLabel = presence.lookingForPlayersGameTitle || presence.lookingForPlayersGameId || "";
    subtitle = `Looking for players${lfgLabel ? ` · ${escapeHtml(lfgLabel)}` : ""}`;
  } else if (isFree) {
    subtitle = "Free now";
  } else if (isAway) {
    subtitle = "Away";
  } else if (offline) {
    subtitle = "Offline";
  } else {
    subtitle = "Online on PlayBound";
  }

  const dotClass = isPlaying ? "playing" : isAway ? "away" : "online";
  const statusDot = offline ? "" : `<span class="pb-friend-status-dot ${dotClass}"></span>`;

  /*
   * Join an existing party directly. Otherwise a friend's Join action asks
   * them to start one, so we never silently redirect to a game detail page.
   */
  const join = f.join || {};
  const showJoin =
    isPlaying && gameSlug && join.href && ["supported", "requiresManualJoin"].includes(join.capability);

  let action = "";
  const room = lastDiscoverable?.find(r=>r.id===presence.currentPartyId);
  if (inParty && room && room.memberCount < room.maxSize && !room.hasPassword &&
    ["public","friends"].includes(room.visibility) && !partyStore.current) {
    action = `<button type="button" class="pb-friend-btn-play btn-join-friend-party" data-id="${escapeHtml(
      presence.currentPartyId
    )}">Join Party</button>`;
  } else if (showJoin) {
    action = `<button type="button" class="pb-friend-btn-play btn-request-party" data-friend-id="${escapeHtml(
      f.id
    )}" data-slug="${escapeHtml(gameSlug)}">${escapeHtml(join.label || "Join")}</button>`;
  } else if (isPlaying && gameSlug) {
    action = `<button type="button" class="pb-friend-btn-view btn-view-game" data-slug="${escapeHtml(
      gameSlug
    )}">View Game</button>`;
  } else if (lfgSlug) {
    action = `<button type="button" class="pb-friend-btn-play btn-request-party" data-friend-id="${escapeHtml(
      f.id
    )}" data-slug="${escapeHtml(lfgSlug)}">Join</button>`;
  }

  if (!action && (isLooking || isFree) && !partyStore.current) {
    action = `<button class="fd-button" data-invite-person="${escapeHtml(f.id)}">Invite</button>`;
  }
  const shared = Array.isArray(f.sharedGames) ? f.sharedGames : [];
  return `
    <div class="pb-friend-card ${offline ? "offline" : ""}">
      <div class="pb-friend-card-top">
        ${'<label class="pb-pick-person"><input type="checkbox" aria-label="Select '+escapeHtml(f.username)+'" data-pick-friend="'+escapeHtml(f.id)+'"></label>'}
        <div class="pb-friend-user-group">
          <div class="pb-friend-avatar-wrap">
            <div class="pb-friend-avatar">${playerPictureHtml(f.image, f.username.charAt(0).toUpperCase())}</div>
            ${statusDot}
          </div>
          <div class="pb-friend-info">
            <div class="pb-friend-name">
              <button type="button" data-profile="${escapeHtml(f.username)}">${escapeHtml(f.username)}</button>
              ${f.discordLinked ? '<span class="pb-friend-discord-pip" title="Discord linked"></span>' : ""}
            </div>
            <div class="pb-friend-subtitle">${subtitle}${shared.length ? " · "+shared.length+" shared game"+(shared.length===1?"":"s") : ""}</div>
          </div>
        </div>
        <div class="pb-friend-actions">
          ${action}
          ${
            f.discordLinked && isPlaying
              ? `<button type="button" class="pb-friend-btn-discord btn-friend-discord">Discord</button>`
              : ""
          }
          <button type="button" class="pb-friend-btn-remove btn-remove-friend" data-id="${escapeHtml(
            f.id
          )}" title="Remove friend">
             ${uiIcon("userMinus", "", 16)}
          </button>
        </div>
      </div>

    </div>
  `;
}

function buildFriendsSectionHtml(title, list) {
  return `
    <section class="friends-section" style="margin-bottom: 24px">
      <h3 class="friends-section-title">${escapeHtml(title)} - ${list.length}</h3>
      <div class="friends-card-grid">
        ${list.map((f) => buildFriendCardHtml(f)).join("")}
      </div>
    </section>
  `;
}
// ─────────────────────────────────────────────────────────────────

// --- ADD FRIENDS LOGIC ---
state._addFriendsMode = "username";
state._addFriendsSent = state._addFriendsSent || {};
state._createPartyFriends = [];
let createPartyInFlight = false;

async function toggleAddFriendsPanel(forceShow) {
  const panel = document.getElementById("add-friends-panel");
  if (!panel) return;
  if (panel.open) {
    if (!forceShow) panel.close();
    return;
  }
  const createPanel = document.getElementById("create-party-panel");
  if (createPanel) createPanel.style.display = "none";
  panel.showModal();
  await initAddFriendsPanel();
}

async function initAddFriendsPanel() {
  const directory = await friendDirectory();
  const panel = document.getElementById("add-friends-panel");
  if (!panel?.open) return;
  panel.querySelector(".fd-close").onclick = () => panel.close();
  const tabUser = document.getElementById("add-friends-tab-username");
  const tabPlayers = document.getElementById("add-friends-tab-players");
  const tabEmail = document.getElementById("add-friends-tab-email");
  const formUser = document.getElementById("add-friends-form-username");
  const formPlayers = document.getElementById("add-friends-form-players");
  const formEmail = document.getElementById("add-friends-form-email");
  const msg = document.getElementById("add-friends-message");
  const resultsDiv = document.getElementById("add-friends-results");

  const styleInactiveTab = (el) => {
    el.className = "btn-secondary btn-sm";
    el.style.background = "transparent";
    el.style.border = "none";
    el.style.color = "var(--text-muted)";
  };
  const styleActiveTab = (el) => {
    el.className = "btn-primary btn-sm";
    el.style.background = "";
    el.style.color = "";
    el.style.border = "";
  };

  let cleanup;
  const setMode = (mode) => {
    cleanup?.();
    state._addFriendsMode = mode;
    msg.style.display = "none";
    resultsDiv.innerHTML = "";
    styleInactiveTab(tabUser);
    styleInactiveTab(tabPlayers);
    styleInactiveTab(tabEmail);
    formUser.style.display = "none";
    formPlayers.style.display = "none";
    formEmail.style.display = "none";
    if (mode === "username") {
      styleActiveTab(tabUser);
      formUser.style.display = "grid";
      cleanup = directory.mountUsername(formUser, {
        search: q => window.playbound.searchUsers(q),
        send: async (id, share) => {
          const result = await window.playbound.sendFriendRequest(id, share);
          if (!result?.error) void api.refreshFriendsData();
          return result;
        },
        accept: async id => {
          const result = await window.playbound.acceptFriendRequest(id);
          if (!result?.error) void api.refreshFriendsData();
          return result;
        },
        profile: openFriendProfile,
        requests: () => { panel.close(); views.friends.querySelector('[data-pane="requests"]').click(); }
      });
    } else if (mode === "players") {
      styleActiveTab(tabPlayers);
      formPlayers.style.display = "flex";
    } else {
      styleActiveTab(tabEmail);
      formEmail.style.display = "flex";
    }
  };

  panel.onclose = () => cleanup?.();
  setMode("username");
  tabUser.onclick = () => setMode("username");
  tabPlayers.onclick = () => setMode("players");
  tabEmail.onclick = () => setMode("email");

  const gameSelect = document.getElementById("add-friends-game-select");
  const genreSelect = document.getElementById("add-friends-genre-select");
  // Game suggestions must never gate username/email search event binding.
  const populateGamePickers = async () => {
    const catalog = await window.playbound.getCatalog().catch(() => []);
    if (!gameSelect.isConnected || !genreSelect.isConnected) return;
    const gamesList = filterCatalogGames(Array.isArray(catalog) ? catalog : catalog?.games || []);
    for (const game of gamesList) {
      const opt = document.createElement("option");
      opt.value = game.slug;
      opt.textContent = game.title;
      gameSelect.appendChild(opt);
    }
    const genres = [...new Set(gamesList.flatMap((game) => game.tags || []).filter(catalogControls.isCatalogTag))].sort();
    for (const genre of genres) {
      const opt = document.createElement("option");
      opt.value = genre;
      opt.textContent = genre;
      genreSelect.appendChild(opt);
    }
  };
  gameSelect.onchange = () => { if (gameSelect.value) genreSelect.value = ""; };
  genreSelect.onchange = () => { if (genreSelect.value) gameSelect.value = ""; };

  const renderResults = (users) => {
    if (!users || users.length === 0) {
      msg.textContent = state._addFriendsMode === "username" ? "Nobody matched that." : "Nobody with that in their library has chosen to be found yet.";
      msg.style.display = "block";
      resultsDiv.innerHTML = "";
      return;
    }
    
    msg.style.display = "none";
    resultsDiv.innerHTML = users.map(u => {
      const isSent = lastGoodRequests.outgoing.some(r=>r.user.id===u.id);
      let btnHtml = "";
      if (u.friendStatus === "friends") {
        btnHtml = `<span style="font-size: 12px; font-weight: bold; color: var(--text-muted);">${uiIcon("check")} Friends</span>`;
      } else if (u.friendStatus === "incoming_request") {
        btnHtml = `<span style="font-size: 12px; font-weight: bold; color: var(--primary);">Wants to be friends</span>`;
      } else if (u.friendStatus === "outgoing_request" || isSent) {
        btnHtml = `<span style="font-size: 12px; font-weight: bold; color: var(--text-muted);">${uiIcon("clock")} Requested</span>`;
      } else {
        btnHtml = `<button type="button" class="btn-primary btn-sm btn-send-request" data-id="${escapeHtml(u.id)}" style="border-radius: 16px; padding: 4px 12px; font-size: 12px;">+ Add</button>`;
      }
      
      const extra = u.sharedGames && u.sharedGames.length > 0 
        ? `<div style="font-size: 11px; color: var(--text-muted); text-overflow: ellipsis; overflow: hidden; white-space: nowrap;">
            ${escapeHtml(u.sharedGames.join(", "))}${(u.sharedCount || 0) > u.sharedGames.length ? ` +${(u.sharedCount || 0) - u.sharedGames.length} more` : ""}
           </div>`
        : "";

      return `
        <div style="display: flex; align-items: center; justify-content: space-between; padding: 12px; background: rgba(255,255,255,0.05); border-radius: 8px; margin-bottom: 8px;">
          <div style="min-width: 0; padding-right: 12px;">
            <div style="font-weight: bold; font-size: 14px; text-overflow: ellipsis; overflow: hidden; white-space: nowrap;">${escapeHtml(u.username)}</div>
            ${extra}
          </div>
          <div style="flex-shrink: 0;" id="request-btn-wrap-${escapeHtml(u.id)}">
            ${btnHtml}
          </div>
        </div>
      `;
    }).join("");
    
    resultsDiv.querySelectorAll(".btn-send-request").forEach(btn => {
      btn.onclick = async () => {
        const id = btn.dataset.id;
        state._addFriendsSent[id] = true;
        const wrap = document.getElementById(`request-btn-wrap-${id}`);
        wrap.innerHTML = `<span style="font-size: 12px; font-weight: bold; color: var(--text-muted);">${uiIcon("clock")} Requested</span>`;
        
        try {
          const res = await window.playbound.sendFriendRequest(id);
          if (res.error) throw new Error(res.error);
          void api.refreshFriendsData();
        } catch (err) {
          state._addFriendsSent[id] = false;
          wrap.innerHTML = `<button type="button" class="btn-primary btn-sm btn-send-request" data-id="${escapeHtml(id)}" style="border-radius: 16px; padding: 4px 12px; font-size: 12px;">+ Add</button>`;
          msg.textContent = err.message || "Couldn't send request.";
          msg.style.color = "var(--danger)";
          msg.style.display = "block";
          // Re-bind click on failure
          const newBtn = wrap.querySelector(".btn-send-request");
          if (newBtn) newBtn.onclick = btn.onclick;
        }
      };
    });
  };

  let searching = false;
  const doSearch = async (request) => {
    if (searching) return;
    searching = true;
    msg.textContent = "Searching...";
    msg.style.color = "var(--text-muted)";
    msg.style.display = "block";
    resultsDiv.innerHTML = "";

    document.getElementById("btn-search-players").disabled = true;
    
    try {
      const res = await request();
      if (!res || res.error) throw new Error(res?.error || "Could not load search results.");
      renderResults(res.users || []);
    } catch (err) {
      msg.textContent = err.message || "Couldn't reach the server.";
      msg.style.color = "var(--danger)";
      msg.style.display = "block";
    } finally {
      searching = false;
      const userButton = document.getElementById("btn-search-username");
      const playerButton = document.getElementById("btn-search-players");
      if (userButton) userButton.disabled = false;
      if (playerButton) playerButton.disabled = false;
    }
  };

  formPlayers.onsubmit = (e) => {
    e.preventDefault();
    const g = gameSelect.value;
    const gn = genreSelect.value;
    if (!g && !gn) {
      msg.textContent = "Pick a game or a genre.";
      msg.style.color = "var(--danger)";
      msg.style.display = "block";
      resultsDiv.innerHTML = "";
      return;
    }
    const params = g ? { game: g } : { genre: gn };
    void doSearch(() => window.playbound.discoverPlayers(params));
  };

  formEmail.onsubmit = async (e) => {
    e.preventDefault();
    const email = document.getElementById("add-friends-email-input").value.trim();
    if (!email.includes("@")) {
      msg.textContent = "Enter a valid email address.";
      msg.style.color = "var(--danger)";
      msg.style.display = "block";
      return;
    }
    const btn = document.getElementById("btn-invite-email");
    btn.disabled = true;
    msg.textContent = "Sending…";
    msg.style.color = "var(--text-muted)";
    msg.style.display = "block";
    resultsDiv.innerHTML = "";
    try {
      const res = await window.playbound.inviteFriendByEmail(email);
      if (res.error) throw new Error(res.error);
      msg.textContent = res.message || "Invite sent.";
      msg.style.color = "var(--primary)";
      document.getElementById("add-friends-email-input").value = "";
      if (res.mode === "existing") void api.refreshFriendsData();
    } catch (err) {
      msg.textContent = err.message || "Couldn't send invite.";
      msg.style.color = "var(--danger)";
    } finally {
      btn.disabled = false;
    }
  };
  if (!gameSelect.dataset.ready) {gameSelect.dataset.ready="1"; void populateGamePickers().catch(() => {});}
}

/* Icons matching the ones the website's PartyView uses. */
const ICON = {
  users: uiIcon("friends", "", 14),
  crown: uiIcon("crown", "", 16),
  x: uiIcon("x", "", 16),
  check: uiIcon("check", "", 16),
  phone: uiIcon("phone", "", 15),
  play: uiIcon("play", "", 16),
  loader: uiIcon("loader", "pb-spin", 16),
  logout: uiIcon("logOut", "", 15),
  download: uiIcon("download", "", 14),
  send: uiIcon("send", "", 18),
  lock: uiIcon("lock", "", 14),
  refresh: uiIcon("refresh", "", 14),
  alert: uiIcon("circleAlert", "", 16),
};

let cachedNetBirdStatus = null;
let cachedJavaStatus = null;
let cachedVigemStatus = null;
const loggedMissingReqs = new Set();

function partyRequirementsFor(party) {
  if (!party?.gameSlug) return { needsNetBird: false, needsJava: false, needsVigem: false };
  const slug = String(party.gameSlug || "").toLowerCase();
  const hostMode = String(party.hostMode || "");
  const isLanEnabled = Boolean(party.lan?.enabled);
  const isP2POrLanGame = /re-volt|rvgl|direct-ip|virtual-lan|hedgewars|bombsquad/i.test(slug);
  const needsNetBird = hostMode !== "couch" && (isLanEnabled || hostMode === "self" || isP2POrLanGame);
  const needsJava = /mindustry|triplea|freecol|megaglest/i.test(slug);

  // Couch-over-online titles (e.g. TMNT Rescue-Palooza, X-Men, Streets of Rage, Lovers in a Dangerous Spacetime):
  // When played in an online party, host runs the game and remote guests connect their pads via ViGEm.
  const couchOnly = new Set(party.couchOnlyGames || []);
  const isCouchGame = Boolean(
    couchOnly.has(party.gameSlug) ||
    /tmnt|rescue-palooza|x-men|streets-of-rage|metal-slug-remake|relic-hunters-zero|lovers-in-a-dangerous/i.test(slug)
  );
  const needsVigem = Boolean(party.couch?.enabled || hostMode === "couch" || isCouchGame);

  return { needsNetBird, needsJava, needsVigem };
}

function buildRequirementsBannerHtml(party, isLeader = false) {
  const reqs = partyRequirementsFor(party);
  if (!reqs.needsNetBird && !reqs.needsJava && (!isLeader || !reqs.needsVigem)) return "";

  if (isLeader && reqs.needsVigem && cachedVigemStatus !== null && !cachedVigemStatus.installed) {
    return `
      <div class="party-req-banner party-req-warning">
        <div class="party-req-icon">${ICON.alert}</div>
        <div class="party-req-body">
          <p class="party-req-title">Install controller support (ViGEmBus)</p>
          <p class="party-req-desc">Hosting ${escapeHtml(party.gameTitle || "this game")} online needs ViGEmBus, a free, open-source virtual-controller driver included with PlayBound from its official release. It lets remote friends join as Player 2, 3 or 4 with their own controller, and shows them to the game as standard Xbox pads. Windows asks for administrator approval once.</p>
          ${componentCardHtml(PARTY_COMPONENTS.vigem, { compact: true })}
        </div>
        <button type="button" id="btn-party-install-vigem" class="party-btn btn-primary party-req-btn">
          ${ICON.download} Install Controller Driver
        </button>
      </div>
    `;
  }

  if (reqs.needsNetBird && cachedNetBirdStatus !== null && !cachedNetBirdStatus.installed) {
    return `
      <div class="party-req-banner party-req-warning">
        <div class="party-req-icon">${ICON.alert}</div>
        <div class="party-req-body">
          <p class="party-req-title">Virtual LAN (NetBird) required</p>
          <p class="party-req-desc">${escapeHtml(party.gameTitle || "This game")} finds other players over a local network. NetBird, a free, open-source network client, connects party PCs over a private, encrypted Virtual LAN so it works over the internet without port forwarding. PlayBound connects it when the party starts and disconnects it when you leave.</p>
          ${componentCardHtml(PARTY_COMPONENTS.netbird, { compact: true })}
        </div>
        ${isMac
          ? `<button type="button" class="party-btn btn-primary party-req-btn" data-pb-link="https://docs.netbird.io/get-started/install/macos">
          ${ICON.download} Get NetBird for Mac
        </button>`
          : `<button type="button" id="btn-party-install-netbird" class="party-btn btn-primary party-req-btn">
          ${ICON.download} Install NetBird
        </button>`}
      </div>
    `;
  }

  if (reqs.needsJava && cachedJavaStatus !== null && !cachedJavaStatus.usable) {
    return `
      <div class="party-req-banner party-req-warning">
        <div class="party-req-icon">${ICON.alert}</div>
        <div class="party-req-body">
          <p class="party-req-title">Java Runtime Required</p>
          <p class="party-req-desc">This game requires a Java 17 runtime to launch and play multiplayer.</p>
        </div>
        <button type="button" id="btn-party-install-java" class="party-btn btn-primary party-req-btn">
          ${ICON.download} Install Java
        </button>
      </div>
    `;
  }

  return "";
}

/**
 * Catalog used to populate the party game picker. The website's friends page
 * lists the entire catalog (see app/friends/page.tsx), so this does too rather
 * than pre-filtering to multiplayer titles.
 */
let partyGamesCache = null;
let partyGamesCacheKey = null;
/** Party game picker: true = couch-capable games; false = all multiplayer. */
let partyCouchCoopFilter = false;
let partyCouchFilterExplicit = false;

async function ensurePartyGames() {
  const cacheKey = state.compatibilityFilter || "compatible";
  if (partyGamesCache && partyGamesCacheKey === cacheKey) return partyGamesCache;
  const catalog = state.catalogCache?.length
    ? state.catalogCache
    : await window.playbound.getCatalog().catch(() => []);
  const games = (Array.isArray(catalog) ? catalog : catalog?.games || []).filter((g) => g?.slug);
  partyGamesCache = games
    /*
     * Multiplayer only. The picker listed the whole catalog, so a leader could
     * set a party to a singleplayer game — which then could never launch as a
     * party. Uses the catalog's own flag, the same one the Games view filters
     * on, rather than a second opinion about what counts as multiplayer.
     *
     * A party already pointing at something excluded here stays selectable:
     * partyGameOptionsHtml appends the current slug when the list lacks it.
     */
    .filter(catalogGameSupportsParty)
    .filter((g) => filterByCompatibility([g]).length > 0)
    .map((g) => ({
      slug: g.slug,
      title: g.title || g.slug,
      kind: g.kind,
      url: g.url,
      status: g.status || (g.testing ? "testing" : "published"),
      testing: Boolean(g.testing || g.status === "testing"),
      maxPlayers: typeof g.maxPlayers === "number" ? g.maxPlayers : null,
      platforms: Array.isArray(g.platforms) ? g.platforms : [],
      browserPlayable: Boolean(g.browserPlayable),
      instantPlay: Boolean(g.instantPlay),
      partyLaunchable: g.partyLaunchable,
      features: Array.isArray(g.features) ? g.features : [],
      tags: Array.isArray(g.tags) ? g.tags : [],
      controllerSupport: g.controllerSupport,
      hasControllerSupport: g.hasControllerSupport,
      genres: Array.isArray(g.genres) ? g.genres.map(String).filter(Boolean) : [],
    }))
    .sort((a, b) => a.title.localeCompare(b.title));
  partyGamesCacheKey = cacheKey;
  return partyGamesCache;
}

/**
 * Does every member's platform support this game?
 *
 * requiredPlatforms comes from the server, derived from each member's
 * presence, so the site and the launcher cannot disagree about what a mixed
 * party can play. Empty means nobody's OS is known and nothing is constrained.
 *
 * Browser games and games with no platforms listed both pass. The second is
 * missing data rather than a statement of incompatibility, and hiding a game
 * because its catalog entry is thin looks to the leader like it left the
 * catalog entirely.
 */
function partyCanAllPlay(game, requiredPlatforms) {
  if (!requiredPlatforms?.length) return true;
  if (game.browserPlayable) return true;
  const supported = new Set(
    (game.platforms || []).map((p) => String(p || "").trim().toLowerCase())
  );
  if (supported.size === 0 || supported.has("web")) return true;
  return requiredPlatforms.every((p) => supported.has(p));
}

/** Matches platform fitsPartySize — unknown capacity defaults to 8. */
function fitsPartySize(maxPlayers, memberCount) {
  const seats = typeof maxPlayers === "number" && maxPlayers > 0 ? maxPlayers : 8;
  const need = Math.max(1, Number(memberCount) || 1);
  return seats >= need;
}

function partyGameOptionLabel(title, { testing = false, genres = [], hideGenre = "" } = {}) {
  const tags = [];
  for (const genre of genres || []) {
    const trimmed = String(genre || "").trim();
    if (!trimmed || trimmed.toLowerCase() === hideGenre.toLowerCase()) continue;
    if (tags.some((t) => t.toLowerCase() === trimmed.toLowerCase())) continue;
    tags.push(trimmed);
    if (tags.length >= 3) break;
  }
  if (testing) tags.push("Testing");
  if (tags.length === 0) return title;
  return `${title} · ${tags.join(" · ")}`;
}

let partyGenreFilter = "";

function partyGameChoices(party) {
  const required = Array.isArray(party?.requiredPlatforms) ? party.requiredPlatforms : [];
  const memberCount = Array.isArray(party?.members) ? party.members.length : 1;
  const couchCapable = new Set(party?.couchCapableGames || party?.couchOnlyGames || []);
  // Party choices describe what this group can launch, regardless of the
  // Free/All preference used while browsing Discover.
  return (partyGamesCache || [])
    .filter((g) => partyCanAllPlay(g, required))
    .filter((g) => fitsPartySize(g.maxPlayers, memberCount))
    /*
     * Couch Multiplayer Type → only Connect/local couch titles. Online → all
     * party multiplayer titles (including Connect couch titles like TMNT/X-Men).
     */
    .filter((g) => (partyCouchCoopFilter ? couchCapable.has(g.slug) : true));
}

function partyGenreOptionsHtml(party) {
  const choices = partyGameChoices(party);
  const genres = [...new Set(choices.flatMap((g) => (g.genres || []).map((x) => String(x).trim()).filter(Boolean)))]
    .sort((a, b) => a.localeCompare(b));
  if (partyGenreFilter && !genres.includes(partyGenreFilter)) partyGenreFilter = "";
  return [`<option value="">All genres (${choices.length})</option>`, ...genres.map((g) =>
    `<option value="${escapeHtml(g)}"${g === partyGenreFilter ? " selected" : ""}>${escapeHtml(g)} (${choices.filter(game => (game.genres || []).some(x=>String(x).trim()===g)).length})</option>`)].join("");
}

/** The list under the game box: narrowed by genre and by what has been typed. */
function paintPartyGameList(list, party, query) {
  const q = query.trim().toLowerCase();
  const games = partyGameChoices(party).filter((g) =>
    (!partyGenreFilter || (g.genres || []).some((x) => String(x).trim() === partyGenreFilter)) &&
    String(g.title).toLowerCase().includes(q));
  list.innerHTML = games.length
    ? games.map((g) => `<button type="button" role="option" class="party-game-option" aria-selected="${g.slug === party.gameSlug}" data-slug="${escapeHtml(g.slug)}">${escapeHtml(partyGameOptionLabel(g.title, {
        testing: Boolean(g.testing || g.status === "testing"), genres: g.genres, hideGenre: partyGenreFilter,
      }))}</button>`).join("")
    : `<p class="party-game-platform-note" style="padding:8px 12px;margin:0">No games match.</p>`;
  list.scrollTop = 0;
}

/*
 * The launcher half of the party action bar's shared vocabulary.
 *
 * partyActions.ts on the platform decides which icon and which colour role
 * each button gets; these turn those names into this renderer's inline SVG and
 * CSS classes. The web app has its own half in partyActionStyle.tsx. The
 * decision is shared, the rendering is not.
 */
const PARTY_TONE = {
  primary: "btn-primary",
  secondary: "btn-secondary",
  success: "btn-success",
  danger: "btn-danger",
  muted: "btn-secondary",
};

function PARTY_ICON(name) {
  return name && ICON[name] ? ICON[name] : "";
}

function partySeatDetails(cap) {
  if (!cap) return "";
  const lines = [];
  if (cap.source === "subscription" && Number.isInteger(cap.baseSeats)) lines.push("Arena · " + cap.baseSeats + " subscription slots");
  if (cap.multiPassSeats > 0 && Number.isInteger(cap.capacity)) lines.push("Multi Pass · " + Math.min(cap.capacity,cap.multiPassSeats) + " guaranteed party slots");
  const crew = cap.boost;
  const extra = crew?.extraSeats ?? Math.max(0,(crew?.seats ?? 0) - (cap.multiPassSeats ?? 0));
  const friends = extra === 1 ? "friend" : "friends";
  let message = "";
  if (extra > 0 && Number.isInteger(extra)) {
    if (crew?.state === "active") message = "Crew active · " + (crew.holderUsername || "A subscriber") + " raised the party limit by " + extra;
    else if (crew?.state === "available") message = "Crew available · Bring up to " + extra + " more " + friends + " when community slots are free.";
    else if (!cap.seatsRemaining && crew?.state === "busy") message = "Community hosting is busy. Crew can’t add slots right now.";
    else if (!cap.seatsRemaining && crew?.state === "elsewhere") message = "Crew is already in use in another party on this hosting plan.";
    else if (!cap.seatsRemaining && cap.capIsFreeLimit) message = "Arena subscribers can bring up to " + extra + " more " + friends + " with Crew when community slots are free.";
  }
  const info = lines.map(line=>`<span>${escapeHtml(line)}</span>`);
  if (message) info.push(`<span><img src="./crew.svg" width="22" height="22" alt="">${escapeHtml(message)}</span>`);
  return info.length ? `<div class="pb-party-seats">${info.join("")}</div>` : "";
}

function partyStatusLabel(status) {
  const text = String(status || "").replace("_", " ");
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
}

/** The site's PartyView: header, member roster, action bar. */
function buildPartyViewHtml(party) {
  const userId = currentUserId(party);
  const isLeader = String(party.leaderId) === String(userId);
  const me = (party.members || []).find((m) => String(m.userId) === String(userId));
  const isReady = Boolean(me?.ready);
  const hasGame = Boolean(party.gameSlug);
  const ended = party.status === "ended";
  const inFlight = party.status === "launching" || party.status === "playing";
  const hosted = party.hosted || {};
  const lan = party.lan || {};
  /*
   * Local-co-op online: one running copy on the leader's PC. Members join with
   * the controller link (pads ± game view), not a second game launch — so they
   * do not get Join Game here the way a normal online title would.
   */
  const couch = party.couch || {};
  /*
   * Labels, gating and tone come from party.actions, resolved server-side, so
   * this panel and the web one cannot drift apart again. See
   * platform/src/lib/playTogether/partyActions.ts. The fallback keeps an older
   * server — or a payload built without a viewer — rendering something sane.
   */
  const actions = party.actions || null;
  const isPeerOrLan = !hosted.enabled || lan.enabled;
  const waitingForLeader =
    !isLeader &&
    !couch.enabled &&
    isPeerOrLan &&
    /*
     * A virtual-LAN party has no listen server to probe, so selfHostReady is a
     * flag nothing ever sets — HoloCure sat on "Waiting for host" forever. Once
     * the party is in flight everyone is on the segment and the game does its
     * own finding.
     */
    (party.hostMode !== "self" || lan.enabled ? !inFlight : !party.selfHostReady);
  const canJoinGame =
    hasGame && !ended && (isReady || inFlight) && (!couch.enabled || isLeader);
  /*
   * Join stays clickable once you're ready — join-game provisions the server
   * and returns a clear wait/error if connect isn't up yet. Disabling while
   * status is none/pending left the button dead after ready-up when the UI
   * didn't repaint or provisioning hadn't finished.
   */
  const joinConnectFailed =
    !inFlight &&
    ((party.hostMode !== "self" && hosted.enabled && hosted.status === "failed") ||
      (lan.enabled && lan.status === "failed"));
  const memberWaitingForConnect =
    !isLeader &&
    !couch.enabled &&
    ((party.hostMode === "self" && !lan.enabled && !party.selfHostReady) ||
      (party.hostMode !== "self" && hosted.enabled && hosted.status !== "ready") ||
      (lan.enabled && lan.configured !== false && lan.status !== "ready"));
  /*
   * An armed join stays clickable so it can be called off. Everything else
   * that would have disabled it is already described by the label.
   */
  const joinDisabled =
    pendingJoin?.partyId === party.id
      ? false
      : joinConnectFailed || waitingForLeader || memberWaitingForConnect;
  const voiceEnabled = party.voiceEnabled !== false;
  const hasDiscordVoice = Boolean(party.discord?.inviteUrl || party.discord?.voiceChannelId);
  const showLaunchVoice = voiceEnabled || hasDiscordVoice;

  const titleHtml =
    isLeader && !ended
      ? `<input type="text" class="input-text party-name-input" id="party-name-input" maxlength="${PARTY_NAME_MAX}"
           placeholder="${escapeHtml(partyDisplayName(party))}" value="${escapeHtml(party.name || "")}" autocomplete="off" />`
      : `<h3 class="party-title">${escapeHtml(partyDisplayName(party))}</h3>`;

  /*
   * The leader can re-pick at any time short of the party ending. Locking this
   * once play started meant a party that finished a game had no way to move on
   * to another one without disbanding.
   */
  /*
   * Say why the list is shorter than the catalog. A mixed-platform party
   * silently dropping games reads as games having disappeared, and the leader
   * has no way to guess that a member's OS is the reason.
   */
  const requiredPlatformLabels = (party.requiredPlatforms || []).map(
    (p) => ({ windows: "Windows", macos: "macOS", linux: "Linux" })[p] || p
  );
  const platformNoteHtml =
    isLeader && !ended && requiredPlatformLabels.length > 1
      ? `<p class="party-game-platform-note">Showing games that run on ${escapeHtml(
          requiredPlatformLabels.join(" and ")
        )} — everyone in this party has to be able to play.</p>`
      : "";

  const openRaEditionLabel = party.editionSlug
    ? party.editionSlug === "official"
      ? "OpenRA (Official)"
      : party.editionSlug
    : "OpenRA (Official)";
  const openRaModHtml =
    party.gameSlug === "openra"
      ? isLeader && !ended
        ? `<div class="party-field-group" style="margin-top: 8px;">
             <label class="party-field-label" for="party-openra-edition-select">Edition</label>
             <select class="input-text party-openra-edition-select" id="party-openra-edition-select" aria-label="OpenRA edition" data-party-id="${escapeHtml(
               party.id
             )}" data-selected="${escapeHtml(party.editionSlug || "official")}">
               <option value="${escapeHtml(party.editionSlug || "official")}" selected>${escapeHtml(openRaEditionLabel)}</option>
             </select>
           </div>`
        : `<p class="party-game-platform-note" style="margin-top: 4px;">Edition: ${escapeHtml(
            openRaEditionLabel
          )}</p>`
      : "";

  const cwrContentHtml = party.gameSlug === "arma-cold-war-assault-remastered" && party.hostMode !== "public" && !couch.enabled && isLeader && !ended
    ? `<div class="party-field-group" style="margin-top:8px;width:100%;max-width:380px">
         <label class="party-field-label" for="party-cwr-content-select">Edition or mod</label>
         <select class="input-text" id="party-cwr-content-select" disabled data-selected="${escapeHtml(party.modSlugs?.join(';') || party.editionSlug || "official")}">
           <option>Loading party content…</option>
         </select>
         <p class="party-game-platform-note">Everyone uses this selection. Changing it ends the current session and asks everyone to ready up again.</p>
       </div>` : "";

  const gameHtml = isLeader && !ended
    ? `<label class="party-field-label" for="party-genre-select">Genre</label>
       <select class="input-text party-game-select" id="party-genre-select" aria-label="Filter party games by genre">
         ${partyGenreOptionsHtml(party)}
       </select>
       <label class="party-field-label" for="party-game-input">Game</label>
       <div class="party-game-select">
         <input type="text" class="input-text" id="party-game-input" role="combobox" aria-expanded="false" aria-controls="party-game-list" autocomplete="off"
           placeholder="${escapeHtml(party.gameTitle || "Type to search games")}" value="${escapeHtml(party.gameTitle || party.gameSlug || "")}" />
         <div class="party-game-list hidden" id="party-game-list" role="listbox"></div>
       </div>${openRaModHtml}${cwrContentHtml}${platformNoteHtml}`
    : hasGame
    ? `<p class="party-field-label">Game</p>
       <p class="party-game-label">${escapeHtml(party.gameTitle || party.gameSlug)}</p>${openRaModHtml}${
        !couch.enabled && Array.isArray(party.hostModes) && party.hostModes.length > 1
          ? `<p class="party-game-platform-note">Host: ${escapeHtml(
              /*
               * "My computer" is the hostMode option's own label, written from
               * the leader's point of view — showing it to everyone else says
               * the game runs on THEIR PC, which is only true for the leader.
               * Naming the actual person is correct for every viewer.
               */
              party.hostMode === "self"
                ? party.leaderUsername || "Party leader"
                : party.hostModes.find((o) => o.mode === (party.hostMode || "native"))?.label ||
                  (party.hostMode === "public" ? "Public server" : "PlayBound server")
            )}</p>`
          : ""
      }`
    : `<p class="party-member-sub">The leader hasn't picked a game yet.</p>`;

  const onlineCountHtml = hasGame
    ? `<p class="party-online-count" data-slug="${escapeHtml(party.gameSlug)}" data-edition="${escapeHtml(party.editionSlug || "official")}"${
        // Couch games have no server browser, so this can only ever be empty —
        // and "who's online" is the wrong question for a game with no online.
        party.hostMode === "public" || couch.enabled ? " hidden" : ""
      }></p>`
    : "";
  /*
   * Ready-up comes first, and the picker says which step it is waiting on.
   * The server is the last thing settled before Join Game, so an inert list
   * with the reason beside it reads as an order to follow; a live one beside
   * the game select read as an optional detail.
   */
  const publicGate = !isLeader
    ? "leader"
    : ended || inFlight
    ? "locked"
    : !isReady
    ? "ready"
    : "";
  const publicPicked = party.publicServer || null;
  const publicServerHtml =
    party.hostMode === "public" && hasGame
      ? `<div class="party-public-server" id="party-public-server"
           data-party-id="${escapeHtml(party.id)}"
           data-slug="${escapeHtml(party.gameSlug)}"
           data-edition="${escapeHtml(party.editionSlug || "official")}"
           data-can-pick="${publicGate ? "0" : "1"}"
           data-gate="${publicGate}"
           data-selected-id="${escapeHtml(publicPicked?.id || "")}"
           data-selected-host="${escapeHtml(publicPicked?.host || hosted.host || "")}"
           data-selected-port="${escapeHtml(String(publicPicked?.port || hosted.port || ""))}"
           data-selected-name="${escapeHtml(publicPicked?.name || hosted.name || "")}"></div>`
      : "";

  const hostModes = Array.isArray(party.hostModes) ? party.hostModes : [];
  const canPickHost = isLeader && !ended && hostModes.length > 1 && !party.hosted?.roomCode;
  const hostModeHtml = canPickHost
    ? `<div class="party-field-group">
         <label class="party-field-label" for="party-hostmode-select">Server Hosting</label>
         <select class="input-text party-hostmode-select" id="party-hostmode-select" aria-label="Server Hosting">
           ${hostModes
             .map(
               (o) =>
                 `<option value="${escapeHtml(o.mode)}"${(party.hostMode || "native") === o.mode ? " selected" : ""}>${escapeHtml(
                   o.label
                 )}</option>`
             )
             .join("")}
         </select>
       </div>`
    : "";

  /*
   * Saved world (Morrowind on a PlayBound server): which persistent world the
   * room runs. Options come from savedWorldsCache, filled asynchronously; the
   * party's own world is always selectable even before that list arrives.
   */
  const canPickWorld =
    isLeader && !ended && party.offersSavedWorlds && party.status !== "playing" && party.status !== "launching";
  if (canPickWorld) ensureSavedWorlds(party.gameSlug);
  const worlds = savedWorldsCache.get(party.gameSlug) || [];
  const currentWorld = party.savedWorldId || "";
  const worldHtml = canPickWorld
    ? `<div class="party-field-group">
         <label class="party-field-label" for="party-world-select">World</label>
         <select class="input-text party-world-select" id="party-world-select" aria-label="World">
           <option value=""${currentWorld ? "" : " selected"}>New world</option>
           ${
             currentWorld && !worlds.some((w) => w.id === currentWorld)
               ? `<option value="${escapeHtml(currentWorld)}" selected>This party's world</option>`
               : ""
           }
           ${worlds
             .map(
               (w) =>
                 `<option value="${escapeHtml(w.id)}"${w.id === currentWorld ? " selected" : ""}>${escapeHtml(
                   w.name
                 )}${w.lastPlayedAt ? ` — ${escapeHtml(new Date(w.lastPlayedAt).toLocaleDateString())}` : ""}</option>`
             )
             .join("")}
         </select>
       </div>`
    : "";

  const visibilityHtml =
    isLeader && !ended
      ? `<div class="party-field-group">
           <label class="party-field-label" for="party-visibility-select">Who Can Play</label>
           <select class="input-text party-visibility-select" id="party-visibility-select" aria-label="Who Can Play">
             ${VISIBILITY_OPTIONS.map(
               (o) =>
                 `<option value="${o.value}"${party.visibility === o.value ? " selected" : ""}>${escapeHtml(
                   PARTY_VISIBILITY_LABELS[o.value]
                 )}</option>`
             ).join("")}
           </select>
         </div>`
      : "";

  const couchOnly = new Set(party.couchOnlyGames || []);
  const isCurrentGameCouchOnly = Boolean(party.gameSlug && couchOnly.has(party.gameSlug));

  const multiplayerTypeHtml =
    isLeader && !ended
      ? `<div class="party-field-group">
           <label class="party-field-label" for="party-multiplayer-type-select">Multiplayer Type</label>
           <select class="input-text party-multiplayer-type-select" id="party-multiplayer-type-select" aria-label="Multiplayer Type" title="${
             partyCouchCoopFilter
               ? "Showing couch co-op games only"
               : "Showing all multiplayer games"
           }">
             <option value="online"${partyCouchCoopFilter ? "" : " selected"}>Online</option>
             <option value="couch"${partyCouchCoopFilter ? " selected" : ""}>Couch</option>
           </select>
         </div>`
      : "";

  const membersHtml = (party.members || [])
    .map((m) => {
      const isMe = String(m.userId) === String(userId);
      const reqs = partyRequirementsFor(party);
      let memberReqWarning = "";
      if (isMe) {
        if (reqs.needsNetBird && cachedNetBirdStatus && !cachedNetBirdStatus.installed) {
          memberReqWarning = ` · <span class="party-member-warn" title="NetBird Virtual LAN required on this PC">${uiIcon("triangleAlert")} NetBird needed</span>`;
        } else if (reqs.needsJava && cachedJavaStatus && !cachedJavaStatus.usable) {
          memberReqWarning = ` · <span class="party-member-warn" title="Java Runtime required on this PC">${uiIcon("triangleAlert")} Java needed</span>`;
        } else if (isLeader && reqs.needsVigem && cachedVigemStatus && !cachedVigemStatus.installed) {
          memberReqWarning = ` · <span class="party-member-warn" title="ViGEm controller driver required on Host">${uiIcon("triangleAlert")} ViGEm needed</span>`;
        }
      }
      return `
        <li class="party-member" data-ready="${m.ready?"true":"false"}">
          <div class="party-member-main">
            <div class="party-member-avatar${m.ready ? " is-ready" : ""}">${playerPictureHtml(m.image, m.username.charAt(0).toUpperCase())}</div>
            <div>
              <p class="party-member-name">
                ${escapeHtml(m.username)}
                ${m.role === "leader" ? `<span class="party-crown">${ICON.crown}</span>` : ""}
                ${isMe ? `<span class="party-member-you">(You)</span>` : ""}
              </p>
              <p class="party-member-sub pb-member-state">${m.ready ? "Ready" : "Not ready"}${memberReqWarning}</p>
            </div>
          </div>
          ${
            isLeader && !isMe
              ? `<div class="party-member-actions">
                   <button type="button" class="party-icon-btn btn-party-promote" data-user="${escapeHtml(
                     m.userId
                   )}" title="Make Leader">${ICON.crown}</button>
                   <button type="button" class="party-icon-btn party-icon-danger btn-party-kick" data-user="${escapeHtml(
                     m.userId
                   )}" title="Kick">${ICON.x}</button>
                 </div>`
              : ""
          }
        </li>`;
    })
    .join("");

  // A campaign room starts its missions from the campaign, not from the party's own game buttons.
  const campaignHtml = !party.campaign || ended ? "" : party.campaign.id
    ? '<button type="button" id="btn-party-campaign" class="party-btn btn-primary">Open the campaign</button>'
    : isLeader && (party.members || []).length > 1
      ? '<button type="button" id="btn-party-campaign" class="party-btn btn-primary">Start the campaign</button>'
      : `<p class="view-sub party-inline-note">${isLeader ? "Invite someone to start the campaign." : "The party leader starts the campaign."}</p>`;
  const readyHtml =
    !party.campaign && actions && actions.ready.visible
      ? `<button type="button" id="btn-party-ready" class="party-btn ${
          PARTY_TONE[actions.ready.tone] || "btn-primary"
        }"${actions.ready.enabled ? "" : ` disabled title="${escapeHtml(actions.ready.title)}"`}>
           ${PARTY_ICON(actions.ready.icon)} ${escapeHtml(actions.ready.label)}
         </button>`
      : "";

  /*
   * A click that is still owed an answer. Whether one is outstanding is local
   * state the server cannot see, so the resolver sends both readings of the
   * button and this picks between them — rather than writing its own labels,
   * which is how the two panels forked in the first place.
   */
  /*
   * Couch join code / QR: show strictly when Multiplayer Type = Couch.
   * When in Online mode, this panel must never be displayed under Join Game.
   */
  const isCouchMode = Boolean(couch.enabled || party.hostMode === "couch");
  const autoRequested=nextJoin.armed(party,userId);
  const autoJoinArmed = pendingJoin?.partyId === party.id && !ended;
  const joinBtn = actions ? (autoJoinArmed ? actions.joinArmed : actions.join) : null;
  const joinGameHtml = !party.campaign && joinBtn && joinBtn.visible
    ? `<div class="party-join-wrap">
         <button type="button" id="btn-party-join-game" class="party-btn ${
           PARTY_TONE[joinBtn.tone] || "btn-primary"
         }"${joinBtn.enabled ? "" : ` disabled`}${
           joinBtn.title ? ` title="${escapeHtml(joinBtn.title)}"` : ""
         }>${PARTY_ICON(joinBtn.icon)} ${escapeHtml(joinBtn.label)}</button>
         ${
           /*
            * Room code only. The address used to be printed here too, and
            * then again below as the copyable "Server IP" row — the same
            * server twice, one of them unselectable, which reads as two
            * different servers rather than one shown badly.
            */
           hosted.roomCode
             ? `<p class="party-host-line party-room-code">Room Code: ${escapeHtml(String(hosted.roomCode))}</p>`
             : ""
         }
       </div>`
    : "";

  const copyErrorBadge = (text) =>
    text
      ? `<button type="button" class="copy-error-badge" data-action="copy-error" data-error="${escapeHtml(
          String(text)
        )}" title="Click to copy error">Copy</button>`
      : "";


  const hostedAddr = hosted.host ? `${hosted.host}:${hosted.port}` : "";
  const isHurryCurry = String(party.gameSlug || "").toLowerCase() === "hurry-curry";
  const hurryCurryAddr = isHurryCurry && hostedAddr ? `ws://${hostedAddr}` : hostedAddr;
  const copyAddr = isHurryCurry ? hurryCurryAddr : hostedAddr;
  const hostedReadyHtml =
    party.hostMode !== "public" && party.hostMode !== "self" && hosted.enabled && hosted.status === "ready" && hostedAddr
      ? `<div class="party-server-info">
           <span class="party-server-label">Server IP:</span>
           <span class="party-server-addr-val">${escapeHtml(copyAddr)}</span>
           <button type="button" class="copy-server-ip-btn" data-action="copy-party-server" data-addr="${escapeHtml(
             copyAddr
           )}" title="Click to copy server IP">Copy IP</button>
         </div>`
      : "";

  const publicAddr = publicPicked?.host ? `${publicPicked.host}:${publicPicked.port}` : "";
  const publicReadyHtml =
    party.hostMode === "public" && publicAddr
      ? `<div class="party-server-info">
           <span class="party-server-label">Server IP:</span>
           <span class="party-server-addr-val">${escapeHtml(publicAddr)}</span>
           <button type="button" class="copy-server-ip-btn" data-action="copy-party-server" data-addr="${escapeHtml(
             publicAddr
           )}" title="Click to copy server IP">Copy IP</button>
         </div>`
      : "";

  const selfHostUnlockHtml =
    isLeader && party.hostMode === "self" && !party.selfHostReady && party.status === "launching"
      ? `<button type="button" id="btn-party-mark-ready" class="party-btn btn-secondary" data-party-id="${escapeHtml(
          party.id
        )}" title="Click once your server is started in-game to let friends join">${ICON.check} Mark Server Ready</button>`
      : "";

  /*
   * Say the controls exist, and where the key is.
   *
   * A host with a server they can administer has no way to discover that from
   * the party panel: the controls live in an overlay behind a chord nobody has
   * been told about, and the one moment they want it — mid-match, wrong map —
   * is the moment they will not go looking through settings. Only shown for a
   * game that actually has controls, so it never advertises a panel that would
   * open empty.
   */
  const serverControl = actions ? actions.serverControl : null;
  const serverControlNoteHtml = serverControl
    ? `<p class="view-sub party-inline-note party-overlay-hint">${escapeHtml(
        serverControl.lead
      )} — ${serverControl.launcherTail
        .split("{key}")
        .map((part) => escapeHtml(part))
        .join(`<kbd>${escapeHtml(formatAccelerator(state.overlayShortcut))}</kbd>`)}</p>`
    : "";

  const lanStepsHtml =
    lan.enabled && Array.isArray(lan.steps) && lan.steps.length
      ? `<ol class="party-lan-steps">${lan.steps
          .map((s) => `<li>${escapeHtml(String(s))}</li>`)
          .join("")}</ol>`
      : "";
  const lanStatusHtml = lan.enabled
    ? `<p class="${lan.status === "failed" || lan.configured === false ? "party-inline-note party-hosted-error" : "view-sub party-inline-note"}" role="status">${escapeHtml(
        lan.configured === false
          ? "Private party networking is unavailable right now."
          : lan.status === "ready"
          ? "Private party network ready. Each player connects when they join the game."
          : lan.status === "failed"
            ? lan.error || "Could not create the private party network."
            : "Creating a private party network for everyone…"
      )}</p>`
    : "";
  const hostedStepsHtml =
    party.hostMode !== "self" && hosted.enabled && Array.isArray(hosted.steps) && hosted.steps.length
      ? `<ol class="party-lan-steps party-hosted-steps">${hosted.steps
          .map((s) => `<li>${escapeHtml(String(s))}</li>`)
          .join("")}</ol>`
      : "";
  const officialStepsHtml = Array.isArray(party.inGameSteps) && party.inGameSteps.length
    ? `<div class="party-inline-note"><p class="party-section-label">Join each other in-game</p><ol class="party-lan-steps">${party.inGameSteps
      .map((step) => `<li>${escapeHtml(String(step))}</li>`).join("")}</ol></div>`
    : "";

  /*
   * The one thing a couch party needs on screen: the join link for remotes.
   * The leader's launcher publishes the code when it starts the session, so until
   * then members are told what is about to happen rather than shown nothing.
   * Multiplayer Type (client filter) gates this — not server hostMode alone.
   */
  // Code, link and the what-happens-next line all come from actions.couch.
  const couchPanel = isCouchMode && actions ? actions.couch : null;
  const couchHtml = !isCouchMode || !couchPanel
    ? ""
    : couchPanel.status === "ready" && couchPanel.joinCode
    ? `<div class="party-couch">
         <p class="party-section-label">Join couch co-op</p>
         <p class="party-couch-code">Code <strong>${escapeHtml(String(couchPanel.joinCode))}</strong></p>
         <p class="view-sub">Players use their phone or controller to join on the host screen. Open playbound.club/c with the code for the touch controller.</p>
         <button type="button" id="btn-party-couch-copy" class="party-btn btn-secondary" data-code="${escapeHtml(
           String(couchPanel.joinCode)
         )}">${ICON.phone} Copy code</button>
         <button type="button" id="btn-party-couch-open" class="party-btn btn-primary" data-url="${escapeHtml(
           couchPanel.joinUrl || `https://playbound.club/c/${couchPanel.joinCode}`
         )}">${ICON.phone} Open controller view</button>
       </div>`
    : couchPanel.status === "failed" ? `<p class="party-inline-note party-hosted-error">${escapeHtml(couchPanel.note)}</p>` : "";

  const playingPillHtml =
    actions && actions.playingPill
      ? `<div class="party-playing-pill">${ICON.play} Playing</div>`
      : "";

  const nativeVoice = voiceEnabled && party.nativeVoice && window.playbound.openPartyMedia;
  const voiceHtml = party.status === "ended" || party.nativeVoice ? "" : party.nativeVoice === undefined && showLaunchVoice
    ? `<button type="button" id="btn-party-voice" class="party-btn party-voice-btn" data-url="${escapeHtml(
        party.discord?.inviteUrl || ""
      )}">${ICON.phone} Open Discord</button>`
    : isLeader
    ? `<button type="button" id="btn-party-enable-voice" class="party-btn btn-secondary">${ICON.phone} Enable Voice</button>`
    : "";

  const lobbyArt=Array.isArray(state.catalogCache)?state.catalogCache.find(g=>g.slug===party.gameSlug)?.coverImage:null;
  const leaveLabel = isLeader && (party.members || []).length === 1 ? "End Party" : "Leave";

  return `
    <div class="friends-section" style="margin-bottom: 24px">
      <div class="party-panel">
        <div class="party-header">
          <div class="party-header-top">
            <div class="party-header-main">
              <div class="pb-party-summary">${lobbyArt?'<img class="pb-lobby-art" alt="" src="'+escapeHtml(lobbyArt)+'">':""}
              <div class="pb-ready-line">${escapeHtml(party.gameTitle||"Party lobby")} · ${(party.members||[]).filter(m=>m.ready).length} of ${(party.members||[]).length} ready<progress aria-label="Players ready" value="${(party.members||[]).filter(m=>m.ready).length}" max="${party.members?.length||1}"></progress></div></div>
              ${titleHtml}
              <p class="party-meta">
                <span>${escapeHtml(partyStatusLabel(party.status))}</span>
                <span>·</span>
                <span class="party-meta-count">${ICON.users} ${(party.members || []).length} / ${
                  party.capacity?.cap ?? (party.maxSize || 8)
                }</span>
                ${Number.isInteger(party.capacity?.poolAvailable) ? `<span>·</span><span>${party.capacity.poolAvailable}${Number.isInteger(party.capacity.poolTotal) ? "/" + party.capacity.poolTotal : ""} community slots free</span>` : ""}
              </p>
              ${partySeatDetails(party.capacity)}
              <div class="party-invite-actions">
                <button type="button" class="btn-primary btn-sm" data-action="show-party-invites" aria-expanded="false">Invite friends</button>
                <button type="button" class="copy-server-ip-btn" data-action="copy-party-link" data-party-id="${escapeHtml(party.id)}">Copy party link</button>
              </div>
            </div>
            ${hostModeHtml||worldHtml||visibilityHtml||multiplayerTypeHtml?'<details class="pb-lobby-options"><summary>Party settings</summary>':""}
            <div class="party-header-controls">
              ${hostModeHtml}
              ${worldHtml}
              ${visibilityHtml}
              ${multiplayerTypeHtml}
            </div>
            ${hostModeHtml||worldHtml||visibilityHtml||multiplayerTypeHtml?"</details>":""}
          </div>
          <div class="party-header-grid">
            <div class="party-header-game">
              ${party.importedSlug && !ended ? '<button type="button" class="btn-secondary" id="party-launch-import">Launch my installed copy</button>' : ""}
              ${gameHtml}
              ${onlineCountHtml}
            </div>
            <div class="party-header-status">
              ${buildPartyConfigSyncHtml(party, userId)}
            </div>
          </div>
          ${publicPicked?.accessId && party.visibility==="friends" && !ended ? (isLeader ? '<p class="party-member-sub">Review guest requests in Orbit → Game access for friends → View access.</p>' : '<div><button type="button" class="btn btn-secondary" data-orbit-share="yes">Request server access</button> <button type="button" class="btn btn-ghost" data-orbit-share="no">Withdraw request</button><p role="status" data-orbit-result></p></div>') : ""}
          ${publicServerHtml ? `<div class="party-header-public">${publicServerHtml}</div>` : ""}
        </div>

        <div class="party-members">
          <h4 class="party-section-label">Members</h4>
          <ul class="party-member-list pb-players">${membersHtml}</ul>
        </div>

        <div class="party-invite-panel" hidden>
          <h4 class="party-section-label">Invite your PlayBound friends</h4>
          <p class="view-sub">They'll get an invite to this party. You can also share the party link above.</p>
          <div class="party-invite-list"></div>
          <p class="party-invite-feedback" role="status" aria-live="polite"></p>
        </div>

        <div id="party-requirements-container">
          ${buildRequirementsBannerHtml(party, isLeader)}
        </div>

        <div class="party-actions">
          <div class="party-actions-group">
            ${campaignHtml}
            ${!party.campaign && !ended && party.name ? '<button type="button" id="btn-party-scorecard" class="party-btn btn-secondary" hidden>Open playtest scorecard</button>' : ""}
            ${readyHtml}
            ${joinGameHtml}
            ${(autoRequested||(!inFlight&&joinKey(party,userId)))?'<button type="button" class="btn-secondary party-btn" id="pb-next-join">'+(autoRequested?'Cancel automatic join':'Join when host starts · 15 min')+'</button>':""}
            ${selfHostUnlockHtml}
            ${hostedReadyHtml}
            ${publicReadyHtml}
            ${(actions ? actions.notes : [])
              .map((n) =>
                n.tone === "error"
                  ? `<p class="party-inline-note party-hosted-error"><span>${escapeHtml(
                      n.text
                    )}</span>${copyErrorBadge(n.text)}</p>`
                  : `<p class="view-sub party-inline-note"${party.pulseAvailable && isLeader && !n.install ? ' data-public-pick-note' : ''}>${escapeHtml(n.text)}</p>`
              )
              .join("")}
            ${serverControlNoteHtml}
            ${playingPillHtml}
          </div>
          <div class="party-actions-group party-session-actions">
            ${nativeVoice ? '<button type="button" id="btn-party-media" title="Join muted, watch or share a screen" class="party-btn btn-primary">Join voice</button>' : ""}
            ${voiceHtml}
            <button type="button" id="btn-party-leave" class="party-btn party-leave-btn" data-id="${escapeHtml(
              party.id
            )}">${ICON.logout} ${leaveLabel}</button>
          </div>
          ${couchHtml}
          ${lanStatusHtml}
          ${lanStepsHtml}
          ${hostedStepsHtml}
          ${officialStepsHtml}
          <p class="party-voice-error" id="party-voice-error" style="display: none;"></p>
        </div>

        ${buildPartyChatHtml(party)}
      </div>
    </div>
  `;
}

async function installFromParty(gameSlug, editionSlug, mods = []) {
  if (!gameSlug || !window.playbound.install) return;
  setStatus(`Installing ${gameSlug}…`);
  try {
    const result = await window.playbound.install(gameSlug, null, editionSlug || null, mods);
    if (result?.status === "installed") {
      for (const mod of mods) await window.playbound.installMod?.(mod, null);
      setStatus(result.note || "Install complete — you're still in the party.");
      void window.playbound.syncLibraryNow?.({ quiet: true });
      void api.refreshFriendsData();
    } else if (result?.status === "installer-opened") {
      setStatus("Installer opened — finish setup, then return to the party.");
    } else if (result?.error) {
      setStatus(result.error, true);
    }
  } catch (err) {
    setStatus(err?.message || String(err), true);
  }
}

function missingSummary(m, editionSlug) {
  const out = [];
  if (!m.hasGame) out.push("the game");
  else if (editionSlug && !m.hasEdition) out.push("a different edition");
  if ((m.missingMods || []).length) {
    const labels = m.missingMods.slice(0, 3).join(", ");
    const extra = m.missingMods.length > 3 ? ` +${m.missingMods.length - 3} more` : "";
    out.push(`${m.missingMods.length} mod${m.missingMods.length === 1 ? "" : "s"} (${labels}${extra})`);
  }
  return out;
}

import { partyBlocker } from "../library-owned/partyChoice.mjs";

function buildPartyConfigSyncHtml(party, userId) {
  const card = buildPartyConfigSyncCardHtml(party, userId);
  if (!party.gameSlug || !party.configSync) return card;
  const modName = (slug) => String(slug || "").replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const checklist=(party.configSync.members||[]).map(m=>{
    const member=(party.members||[]).find(x=>String(x.userId)===String(m.userId));
    const blocker=partyBlocker(m,party.configSync.editionSlug ?? party.editionSlug);
    const label=blocker || (member?.ready?"Ready":"Waiting");
    return '<span class="'+(!blocker&&member?.ready?"ok":"")+'">'+
      escapeHtml(m.username||member?.username||"Player")+" · "+escapeHtml(label)+"</span>";
  }).join("");
  const players=checklist?'<div class="xp-party" aria-label="Party launch readiness">'+checklist+'</div>':"";
  return players + card + buildPartyVersionGapsHtml(party.configSync, userId, { mod: modName });
}

function buildPartyConfigSyncCardHtml(party, userId) {
  const sync = party.configSync;
  if (!party.gameSlug) return "";
  if (!sync) {
    return `<div class="party-sync-card party-sync-pending"><p class="party-member-sub">Checking who has the game…</p></div>`;
  }
  const isYouHost = Boolean(userId) && String(sync.hostUserId) === String(userId);
  const readiness = party.readiness || null;
  // `allInSync` is the current name; `allReady` is the wire-compatible alias a
  // server older than this build still sends.
  const inSync = sync.allInSync !== undefined ? sync.allInSync : sync.allReady;
  if (inSync) {
    // The separate version-warning card explains reported build differences.
    if ((sync.members || []).some(m => !m.isHost && m.versionGaps?.length)) return "";
    /*
     * Headline is the server's, so this card and the website's cannot disagree
     * — the two panels are separately written and had already drifted. It also
     * keeps "everyone has the files" distinct from "everyone pressed Ready Up",
     * which is what made this card contradict the member list above it.
     */
    const headline = readiness?.headline || "Everyone has the required files";
    const matchLine = "The required game, edition and mods are installed.";
    const waiting =
      readiness && readiness.phase === "waiting_ready"
        ? `<p class="party-member-sub">${escapeHtml(readiness.detail)}</p>`
        : "";
    return `<div class="party-sync-card party-sync-ready">
      <span class="party-sync-icon">${ICON.check}</span>
      <div>
        <h4 class="party-sync-title">${escapeHtml(headline)}</h4>
        <p class="party-member-sub">${escapeHtml(matchLine)}</p>
        ${waiting}
      </div>
    </div>`;
  }

  const out = (sync.members || []).filter((m) => missingSummary(m, sync.editionSlug).length > 0);
  if (out.length === 0) return "";

  const hostMember = (sync.members || []).find((m) => m.isHost);
  const hostHasGame = Boolean(hostMember?.hasGame) || sync.referenceSource === "host";
  const versionSelectedByHost = Boolean(party.versionSelectedByHost);
  const hostVersionReady = hostHasGame || versionSelectedByHost;
  const installEdition =
    (sync.editionSlug && sync.editionSlug !== "__base__" ? sync.editionSlug : null) ||
    (hostMember?.installedEditionSlug && hostMember.installedEditionSlug !== "__base__"
      ? hostMember.installedEditionSlug
      : null) ||
    (party.editionSlug && party.editionSlug !== "__base__" ? party.editionSlug : null);
  const installLabel = sync.editionName
    ? `Install ${sync.editionName}`
    : installEdition
    ? "Install required edition"
    : "Install the game";

  const rows = out
    .map((m) => {
      const missing = missingSummary(m, sync.editionSlug);
      const isYou = String(m.userId) === String(userId);
      const showInstall = isYou && (isYouHost || hostVersionReady);
      const waitingOnHost = isYou && !isYouHost && !hostVersionReady;
      const showEditionPicker =
        showInstall && !m.hasGame && sync.referenceSource === "party" && !installEdition;
      return `<li class="party-sync-row">
        <div class="party-sync-row-main">
          <div class="party-member-avatar">${playerPictureHtml(party.members?.find(p => String(p.userId) === String(m.userId))?.image, (m.username || "?").charAt(0).toUpperCase())}</div>
          <span class="party-sync-who">${escapeHtml(isYou ? "You" : m.username)}</span>
          <span class="party-member-sub">${escapeHtml(
            waitingOnHost
              ? "waiting for the host to pick a version"
              : isYou
              ? `need ${missing.join(" and ")}`
              : `needs ${missing.join(" and ")} — they can install it from their party panel`
          )}</span>
        </div>
        ${
          showEditionPicker
            ? `<div class="party-edition-picker" data-party-id="${escapeHtml(party.id)}" data-game-slug="${escapeHtml(
                party.gameSlug
              )}" data-can-set="${isYouHost ? "1" : "0"}"><span class="party-member-sub">Loading editions…</span></div>`
            : showInstall
            ? `<button type="button" class="party-sync-install btn-party-install" data-edition="${escapeHtml(installEdition || "")}" data-confirm-version="${
                isYouHost && !versionSelectedByHost ? "1" : "0"
              }">${ICON.download} ${escapeHtml(installLabel)}</button>`
            : ""
        }
      </li>`;
    })
    .join("");

  const intro = hostHasGame
    ? isYouHost
      ? "This party is playing your setup. Anyone who doesn't have it yet can install it from their own party panel."
      : sync.hostUsername
      ? `This party is playing ${sync.hostUsername}'s setup. Anyone who doesn't have it yet can install it from their own party panel.`
      : "Some members are missing files this party needs. They won't be able to launch with the party until they install them."
    : hostVersionReady
    ? "The host picked a version. Install it from your party panel so everyone matches."
    : "Waiting for the host to pick which version to play — then everyone else can install the same one.";

  return `<div class="party-sync-card party-sync-blocked">
    <div class="party-sync-blocked-head">Not everyone can play yet</div>
    <p class="party-member-sub">${escapeHtml(intro)}</p>
    <ul class="party-sync-list">${rows}</ul>
  </div>`;
}

let partyChatTimer = null;

function buildPartyChatHtml(party) {
  const hasDiscord = Boolean(party.discord?.textChannelId);
  return `
    <div class="party-chat" id="party-chat">
      <div class="party-chat-header">
        <h4 class="party-chat-title">
          ${uiIcon("feedback", "", 16)}
          Party Chat
        </h4>
        <span class="party-chat-badge">${hasDiscord ? "Synced with Discord" : "In-App Chat"}</span>
      </div>
      <div class="party-chat-list" id="party-chat-list" data-party="${escapeHtml(party.id || "")}">
        <p class="view-sub party-chat-empty">Loading chat…</p>
      </div>
      <form class="party-chat-form" id="party-chat-form">
        <input type="text" class="party-chat-input" id="party-chat-input" maxlength="500" placeholder="Message the party…" autocomplete="off" />
        <button type="submit" class="party-chat-send" id="party-chat-send" aria-label="Send">
          ${uiIcon("send", "", 16)}
        </button>
      </form>
    </div>
  `;
}

/*
 * Chat was being fetched on two independent cadences.
 *
 * Its own timer runs at partyChatPollMs, and every friends poll also called
 * this because a refresh repaints the party area — so a live party fetched
 * chat roughly twice as often as the cadence anyone chose, for one panel.
 *
 * A fetch that lands inside the cadence window is dropped. Sending a message
 * passes `force`, because that path has to see its own write.
 */
let lastPartyChatAt = 0;

async function refreshPartyChat(party, { force = false } = {}) {
  const list = document.getElementById("party-chat-list");
  if (!list || !party?.id) return;
  if (!window.playbound.getPartyChat) return;
  const now = Date.now();
  if (!force && now - lastPartyChatAt < CADENCE.partyChatPollMs) return;
  lastPartyChatAt = now;
  try {
    const data = await window.playbound.getPartyChat(party.id);
    const messages = Array.isArray(data?.messages) ? data.messages : [];
    if (!messages.length) {
      if (!list.querySelector(".party-chat-empty")) {
        list.innerHTML = `<p class="view-sub party-chat-empty">No messages yet. Say something to the party.</p>`;
      }
      return;
    }
    const html = messages
      .map((m) => {
        const time = m.createdAt
          ? new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
          : "";
        return `
          <div class="party-chat-msg">
            <div class="party-chat-meta">
              <span class="party-chat-author">${escapeHtml(m.username || "Player")}</span>
              <span class="party-chat-time">${escapeHtml(time)}</span>
            </div>
            <div class="party-chat-content">${escapeHtml(m.content || "")}</div>
          </div>
        `;
      })
      .join("");
    
    if (list.dataset.msgCount !== String(messages.length)) {
      list.dataset.msgCount = String(messages.length);
      list.innerHTML = html;
      list.scrollTop = list.scrollHeight;
    }
  } catch (err) {
    console.warn("refreshPartyChat error:", err);
  }
}

/** The site's PartyCard, used by PartyDiscovery. */
function buildPartyCardHtml(party) {
  const members = party.members || [];
  const shown = members.slice(0, 5);
  const extra = members.length - shown.length;
  const isPlaying = party.status === "playing" || party.status === "launching";
  return `
    <div class="party-card">
      <div class="party-card-top">
        <div>
          <h4 class="party-card-title">${escapeHtml(partyDisplayName(party))}</h4>
          ${
            party.hosted?.status === "ready"
              ? `<p class="party-card-server">PlayBound server ready</p>`
              : ""
          }
          <p class="party-card-sub">${ICON.crown} ${escapeHtml(
            party.gameTitle || party.gameSlug || party.leaderUsername || ""
          )}</p>
        </div>
        <div class="party-card-count">${ICON.users} <span>${members.length} / ${party.maxSize || 8}</span></div>
      </div>
      <div class="party-card-bottom">
        <div class="party-card-avatars">
          ${shown
            .map(
              (m) =>
                `<div class="party-card-avatar" title="${escapeHtml(m.username)}">${playerPictureHtml(m.image, m.username.charAt(0).toUpperCase())}</div>`
            )
            .join("")}
          ${extra > 0 ? `<div class="party-card-avatar party-card-avatar-more">+${extra}</div>` : ""}
        </div>
        <button type="button" class="party-card-join btn-join-party" data-id="${escapeHtml(party.id)}">${
          isPlaying ? "View Party" : "Join Party"
        }</button>
      </div>
    </div>
  `;
}

function buildPartyDiscoveryHtml(parties) {
  return `
    <div class="friends-section" style="margin-bottom: 24px">
      <div class="party-discovery-header">
        ${uiIcon("sparkles", "", 18)}
        <h3>You Could Play Together</h3>
      </div>
      <div class="party-card-grid">${parties.map((p) => buildPartyCardHtml(p)).join("")}</div>
    </div>
  `;
}

async function fillPartyEditionPickers(slot, party) {
  const pickers = slot.querySelectorAll(".party-edition-picker");
  if (!pickers.length || !window.playbound.getEditions) return;

  for (const el of pickers) {
    const gameSlug = el.dataset.gameSlug;
    const partyId = el.dataset.partyId;
    const canSet = el.dataset.canSet === "1";
    if (!gameSlug) continue;
    try {
      const res = await window.playbound.getEditions(gameSlug);
      const all = filterRealEditions(res?.editions);
      const list = partyEditionChoices(all, party.editionSlug || party.configSync?.editionSlug);
      if (!list.length) {
        el.innerHTML = `<span class="party-member-sub">No installable editions found.</span>`;
        continue;
      }
      el.innerHTML = `
        <p class="party-member-sub" style="margin:0 0 6px">Pick a multiplayer version:</p>
        <div class="party-edition-picker-list">
          ${list
            .map((ed) => {
              const slug = ed.editionSlug || ed.slug;
              const name = ed.editionName || ed.name || slug;
              return `<button type="button" class="party-sync-install btn-party-install party-edition-pick-btn" data-edition="${escapeHtml(slug)}" data-party-id="${escapeHtml(
                partyId
              )}" data-can-set="${canSet ? "1" : "0"}">${ICON.download} ${escapeHtml(name)}</button>`;
            })
            .join("")}
        </div>
      `;
      el.querySelectorAll(".party-edition-pick-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const edition = btn.dataset.edition;
          if (btn.dataset.canSet === "1" && edition && window.playbound.setPartyEdition) {
            await window.playbound.setPartyEdition(partyId, edition);
          }
          await installFromParty(gameSlug, edition, []);
        });
      });
    } catch (err) {
      console.warn("fillPartyEditionPickers:", err);
      el.innerHTML = `<span class="party-member-sub">Couldn't load editions.</span>`;
    }
  }
}

async function fillPartyCwrContentSelect(slot, party) {
  const select = slot.querySelector("#party-cwr-content-select");
  if (!select || !window.playbound.getPartyContent) return;
  try {
    const response = await window.playbound.getPartyContent(party.gameSlug);
    if (!select.isConnected) return;
    const options = Array.isArray(response?.options) ? response.options : [];
    const selected = select.dataset.selected;
    select.innerHTML = (options.some(option => option.key === selected) ? "" : `<option value="${escapeHtml(selected)}">Current content</option>`) + options.map(option =>
      `<option value="${escapeHtml(option.key)}">${escapeHtml(option.label)}</option>`).join("");
    select.value = selected;
    select.disabled = !options.length;
    enhanceSelect(select);
    // Sync disabled state before restoring focus; the shared select's mutation
    // observer runs later, and disabled buttons silently ignore focus().
    select._syncCustomSelect?.();
    if (select.dataset.restoreFocus === "true") {
      delete select.dataset.restoreFocus;
      select.closest('.premium-select')?.querySelector('button')?.focus();
    }
  } catch {
    select.innerHTML = "<option>Could not load party content</option>";
  }
}

/** Populate the OpenRA host Edition select from catalog (Official + CA + TD HD + RA2…). */
async function fillPartyOpenRaEditionSelect(slot, party) {
  const select = slot.querySelector("#party-openra-edition-select");
  if (!select || !window.playbound.getEditions || party?.gameSlug !== "openra") return;
  try {
    const res = await window.playbound.getEditions("openra");
    const all = Array.isArray(res?.editions) ? res.editions : [];
    const list = all.filter((ed) => {
      const slug = String(ed.editionSlug || ed.slug || "").toLowerCase();
      // Misparented OpenE2140 must never appear under OpenRA parties.
      return slug && slug !== "opene2140" && !/e2140|earth.?2140/i.test(slug);
    });
    // The edition feed can omit the base game. Do not let the browser silently
    // select the first add-on when the party is playing the original.
    if (!select.isConnected) return;
    const selected = String(select.dataset.selected || party.editionSlug || "official");
    const options = new Map([["official", { editionSlug: "official", editionName: "OpenRA (Official)" }]]);
    for (const choice of list) options.set(choice.editionSlug || choice.slug, choice);
    if (!options.has(selected)) {
      options.set(selected, {editionSlug:selected, editionName:party.configSync?.editionName || selected});
    }
    select.innerHTML = [...options.values()]
      .map((ed) => {
        const slug = ed.editionSlug || ed.slug;
        const name = ed.editionName || ed.name || slug;
        const isSel = selected === slug;
        return `<option value="${escapeHtml(slug)}"${isSel ? " selected" : ""}>${escapeHtml(
          name
        )}</option>`;
      })
      .join("");
  } catch (err) {
    console.warn("fillPartyOpenRaEditionSelect:", err);
  }
}

/*
 * One server list per game and edition, shared by the count and the picker.
 *
 * The site's servers endpoint is CDN-cached for 30s, so asking more often than
 * that cannot return anything new. `inFlight` matters because the count and
 * the picker fill in the same tick after a repaint — without it, one repaint
 * meant two identical requests.
 */
const partyServersCache = new Map();
const partyServersInFlight = new Map();
const PARTY_SERVERS_TTL_MS = 30_000;

async function loadPartyServers(slug, force, edition) {
  if (!slug) return { servers: [] };
  const key = JSON.stringify([slug, edition]);
  const cached = partyServersCache.get(key);
  if (!force && cached && Date.now() - cached.at < PARTY_SERVERS_TTL_MS) return cached.data;
  const pending = partyServersInFlight.get(key);
  if (pending) return pending;

  const run = window.playbound
    .getServers(slug, edition)
    // Keep the last good list rather than blanking a picker mid-scroll.
    .catch(() => cached?.data ?? { servers: [] })
    .then((data) => {
      partyServersCache.set(key, { at: Date.now(), data });
      return data;
    })
    .finally(() => partyServersInFlight.delete(key));
  partyServersInFlight.set(key, run);
  return run;
}

function formatPartyPlayerCount(n) {
  try {
    return Number(n).toLocaleString();
  } catch {
    return String(n);
  }
}

function partyServerLocation(server) {
  const loc = server?.location;
  if (!loc) return "";
  if (loc.region && loc.region.length > 2) return loc.region;
  const code = String(loc.countryCode || "").toUpperCase();
  if (code && code !== "ZZ" && code !== "XX") return code;
  return "";
}

async function fillPartyOnlineCount(slot, force = false) {
  const el = slot.querySelector(".party-online-count");
  if (!el || el.hidden) return;
  const slug = el.dataset.slug;
  if (!slug) return;
  try {
    const data = await loadPartyServers(slug, force, el.dataset.edition);
    const servers = Array.isArray(data?.servers) ? data.servers : [];
    const totals = servers.filter(s => String(s.id).startsWith("steam-concurrent:"));
    const players = (totals.length ? totals : servers).reduce((n, s) => n + (Number(s.players) || 0), 0);
    const text =
      !players && servers.every((s) => s.players == null)
        ? ""
        : `${formatPartyPlayerCount(players)} playing online`;
    if (el.textContent !== text) el.textContent = text;
  } catch {
    el.textContent = "";
  }
}

import {uniqueServers,serverInfo} from "./serverTools.js";
const partyServerPings = new Map();

function partyServerPingBadge(ping) {
  if (ping == null) return `<span class="party-server-ping ping-unknown" title="Waiting for a response or host does not answer">Ping unavailable</span>`;
  const pingNum = Number(ping);
  const cls = pingNum < 65 ? "ping-fast" : pingNum < 140 ? "ping-medium" : "ping-slow";
  return `<span class="party-server-ping ${cls}" title="Estimated host latency">${pingNum} ms</span>`;
}

function partyServerRowHtml(server, { canPick, selectedId, selectedHost, selectedPort }) {
  const id = server.id || `${server.host}:${server.port}`;
  const selected =
    (selectedId && selectedId === id) ||
    (selectedHost === server.host && String(selectedPort) === String(server.port));
  const {title:label,occupancy:count,endpoint}=serverInfo(server);
  const loc = partyServerLocation(server);
  const ping = partyServerPings.get(server.host)?.ms ?? server.pingMs ?? server.ping ?? null;

  return `<button type="button" class="party-public-server-row${selected ? " is-selected" : ""}"${
    canPick ? "" : " disabled"
  } data-id="${escapeHtml(id)}" data-host="${escapeHtml(server.host)}" data-port="${
    Number(server.port) || 0
  }" data-name="${escapeHtml(label)}" data-mod="${escapeHtml(
    server.mod || ""
  )}" data-protected="${server.protected ? "1" : "0"}">
    <div class="party-server-card-top">
      <div class="party-server-name-wrap">
        ${server.protected ? `<span class="party-server-lock" title="Password Protected">${ICON.lock}</span>` : ""}
        <span class="party-server-name">${escapeHtml(label)}</span>
        ${server.sourceType === "playbound_hosted" ? '<span class="party-server-chip chip-hosted">PlayBound Hosted</span>' : ""}
      </div>
      <div class="party-server-metrics">
        ${partyServerPingBadge(ping)}
        <span class="party-server-players-pill" title="Active Players / Max">${ICON.users} <strong>${escapeHtml(count)}</strong></span>
      </div>
    </div>
    <div class="party-server-chips">
      ${server.map ? `<span class="party-server-chip chip-map" title="Map">Map <span>${escapeHtml(server.map)}</span></span>` : ""}
      ${server.gameType ? `<span class="party-server-chip chip-mode" title="Game Mode">Mode <span>${escapeHtml(server.gameType)}</span></span>` : ""}
      ${loc ? `<span class="party-server-chip chip-loc" title="Server Region">Region <span>${escapeHtml(loc)}</span></span>` : ""}
      <span class="party-server-chip chip-addr" title="Server Host:Port"><code>${escapeHtml(endpoint)}</code></span>
    </div>
  </button>`;
}

/**
 * Fill (or update) the public-server picker.
 *
 * The party card repaints for reasons that have nothing to do with servers, so
 * rewriting the list every time would throw away the user's scroll position
 * mid-pick. Rows are written only when they actually differ, and clicks are
 * handled by one delegated listener on the container instead of one per row.
 * Counts change only when the refresh button beside the list is pressed.
 *
 * The list itself is only built for someone who could act on it: a member, or
 * a party mid-game, sees the pick and the reason it is theirs to make or not.
 */
async function fillPartyPublicServerPicker(slot, force = false) {
  const el = slot.querySelector("#party-public-server");
  if (!el) return;
  const slug = el.dataset.slug;
  const canPick = el.dataset.canPick === "1";
  const gate = el.dataset.gate || "";
  const selectedId = el.dataset.selectedId || "";
  const selectedHost = el.dataset.selectedHost || "";
  const selectedPort = el.dataset.selectedPort || "";
  const selectedName = el.dataset.selectedName || "";
  /*
   * A member, or a party already in a game, gets the pick and nothing else —
   * a list of servers they cannot choose from is noise, and skipping it skips
   * the request behind it.
   */
  const showList = gate === "" || gate === "ready";
  const picked =
    selectedName || (selectedHost && selectedPort ? `${selectedHost}:${selectedPort}` : "");
  const gateNote =
    gate === "leader"
      ? picked
        ? ""
        : "Your party leader picks the server — you'll join whatever they choose."
      : gate === "locked"
      ? "Locked while the party is in a game."
      : gate === "ready"
      ? "Ready up first. Choosing the server is the last step before Join Game."
      : "";
  if (!el.dataset.shell) {
    el.innerHTML = `
      <div class="party-public-server-head">
        <div>
          <p class="party-field-label">Public server</p>
          ${
            picked
              ? `<p class="party-public-server-picked">${escapeHtml(picked)}${
                  selectedHost && selectedPort
                    ? ` <span class="party-public-server-addr">${escapeHtml(
                        selectedHost
                      )}:${escapeHtml(String(selectedPort))}</span>`
                    : ""
                }</p>`
              : `<p class="party-member-sub">${
                  canPick
                    ? "Choose where the party plays, then hit Join Game."
                    : "No server chosen yet."
                }</p>`
          }
        </div>
        ${
          showList
            ? `<div class="party-public-server-head-actions">
                 <span class="party-member-sub party-public-server-summary">Loading servers…</span>
                 <button type="button" class="party-icon-btn party-public-server-refresh" title="Refresh">${ICON.refresh}</button>
               </div>`
            : ""
        }
      </div>
      ${
        gateNote
          ? `<div class="party-public-server-gate${gate === "ready" ? " is-next" : ""}">
               <p class="party-public-server-gate-text">${escapeHtml(gateNote)}</p>
             </div>`
          : ""
      }
      ${showList ? `<div class="party-public-server-list"></div>` : ""}
    `;
    el.dataset.shell = "1";
    wirePartyPublicServerPicker(el, slot);
  }

  if (!showList) return;

  const summaryEl = el.querySelector(".party-public-server-summary");
  const listEl = el.querySelector(".party-public-server-list");
  try {
    const data = await loadPartyServers(slug, force, el.dataset.edition);
    const rowsFromApi = Array.isArray(data?.servers) ? data.servers : [];
    const servers = uniqueServers(rowsFromApi).filter(s => s.port > 0 && s.gameType !== "steam-concurrent" && !String(s.id).startsWith("steam-concurrent:"));
    const players = servers.reduce((n, s) => n + (Number(s.players) || 0), 0);
    const sorted = [...servers].sort((a, b) => (b.players || 0) - (a.players || 0));

    const summary = servers.length
      ? `${formatPartyPlayerCount(players)} playing across ${servers.length} server${
          servers.length === 1 ? "" : "s"
        }`
      : "No public servers listed right now.";
    if (summaryEl && summaryEl.textContent !== summary) summaryEl.textContent = summary;

    if (listEl) {
      const rows = sorted
        .map((s) => partyServerRowHtml(s, { canPick, selectedId, selectedHost, selectedPort }))
        .join("");
      // A ping changes only its badge. Preserve the row, scroll and focus on refresh.
      const signature=JSON.stringify([canPick,selectedId,selectedHost,selectedPort,sorted]);
      if (listEl.partyRowSignature !== signature) {
        const scroll = Number(el.dataset.resumeScroll) || listEl.scrollTop;
        delete el.dataset.resumeScroll;
        listEl.innerHTML = rows;
        listEl.partyRowSignature = signature;
        listEl.scrollTop = scroll;
      }
    }

    if (listEl && window.playbound?.pingHosts && sorted.length) {
      const listed = new Set(sorted.filter(s => publicIPv4(s.host) && !s.protected &&
        Number.isInteger(s.port) && s.port > 0 && s.port <= 65535).map(s => s.host + ":" + s.port));
      // Measure visible hosts in bounded batches, including rows reached by scrolling.
      // Updating only the badge keeps keyboard focus, selection and scroll position.
      const generation=String((Number(listEl.dataset.batch)||0)+1);
      listEl.dataset.batch=generation;
      const measure=async()=>{
        if(!listEl.isConnected || listEl.dataset.batch!==generation)return;
        const bounds=listEl.getBoundingClientRect();
        const batch=new Map();
        for(const row of listEl.querySelectorAll(".party-public-server-row")) {
          const rect=row.getBoundingClientRect();
          if(rect.top>bounds.bottom+180)break;
          if(rect.bottom<bounds.top-100)continue;
          const host=row.dataset.host;
          if(Date.now()-(partyServerPings.get(host)?.time||0)<60000)continue;
          if(!listed.has(host + ":" + row.dataset.port))continue;
          batch.set(host,{host,id:host,port:Number(row.dataset.port)});
          if(batch.size===12)break;
        }
        if(!batch.size)return;
        const time=Date.now();
        for(const host of batch.keys())partyServerPings.set(host,{time,ms:null});
        const results=await window.playbound.pingHosts([...batch.values()]).catch(()=>[]);
        for(const {id,ms} of Array.isArray(results)?results:[])if(batch.has(id)&&Number.isFinite(ms)&&ms>=0)partyServerPings.set(id,{ms,time});
        // A party refresh can replace the entire list while a measurement is pending.
        for(const row of document.querySelectorAll("#party-public-server .party-public-server-row")){
          const hit=partyServerPings.get(row.dataset.host);
          const badge=row.querySelector(".party-server-ping");
          if(hit&&badge)badge.outerHTML=partyServerPingBadge(hit.ms);
        }
        if(batch.size===12)void measure();
      };
      let frame;
      listEl.onscroll=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(measure)};
      void measure();
    }
  } catch (err) {
    console.warn("fillPartyPublicServerPicker:", err);
    if (summaryEl) summaryEl.textContent = "Couldn't load servers.";
  }
}

function wirePartyPublicServerPicker(el, slot) {
  const partyId = el.dataset.partyId;
  if (el.dataset.canPick === "1" && partyStore.current?.pulseAvailable) {
    void partyPulse.enabled().then(on => {
      const note = el.querySelector(".party-public-server-head > div:first-child .party-member-sub");
      if (!on || !note || !el.isConnected) return;
      note.textContent = "Start Game looks for a server with room for everyone. You can also pick one below.";
      const prompt = slot.querySelector("[data-public-pick-note]");
      if (prompt) prompt.hidden = true;
    }).catch(() => {});
  }

  el.querySelector(".party-public-server-refresh")?.addEventListener("click", () => {
    void fillPartyPublicServerPicker(slot, true);
    void fillPartyOnlineCount(slot, true);
  });


  el.querySelector(".party-public-server-list")?.addEventListener("click", async (event) => {
    const btn = event.target.closest(".party-public-server-row");
    if (!btn || btn.disabled) return;
    if (el.dataset.canPick !== "1" || !window.playbound.setPartyPublicServer) return;
    partyPulse.cancel();
    btn.disabled = true;
    try {
      const ok = await runPartyAction(partyId,
        () => window.playbound.setPartyPublicServer(partyId, {
          id: btn.dataset.id,
          name: btn.dataset.name,
          host: btn.dataset.host,
          port: Number(btn.dataset.port),
          mod: btn.dataset.mod || null,
          protected: btn.dataset.protected === "1",
        }),
        "Couldn't pick that server."
      );
      /*
       * A successful pick changes the payload and the card repaints over this
       * row. A rejected one does not, and the rows are only rewritten when
       * they differ — so nothing else would ever re-enable this button.
       */
      if (!ok) btn.disabled = false;
    } catch (err) {
      btn.disabled = false;
      setStatus(err.message || "Couldn't pick that server.", true);
    }
  });
}

function partyAreaSignature(active, discoverable) {
  return JSON.stringify([
    active && {
      id: active.id,
      selection: active.selection,
      pulseAvailable: active.pulseAvailable,
      name: active.name,
      status: active.status,
      visibility: active.visibility,
      gameSlug: active.gameSlug,
      gameTitle: active.gameTitle,
      editionSlug: active.editionSlug || null,
      versionSelectedByHost: Boolean(active.versionSelectedByHost),
      openRaMod: active.openRaMod || null,
      leaderId: active.leaderId,
      maxSize: active.maxSize,
      cap: active.capacity?.cap,
      poolAvailable: active.capacity?.poolAvailable,
      poolTotal: active.capacity?.poolTotal,
      crew: active.capacity?.boost,
      seatsRemaining: active.capacity?.seatsRemaining,
      baseSeats: active.capacity?.baseSeats,
      seatSource: active.capacity?.source,
      passSeats: active.capacity?.multiPassSeats,
      // Both, not just the pick: switching games changes which modes exist, and
      // the picker has to appear or disappear with them.
      hostMode: active.hostMode || null,
      hostModes: (active.hostModes || []).map((m) => m.mode),
      savedWorldId: active.savedWorldId || null,
      offersSavedWorlds: Boolean(active.offersSavedWorlds),
      savedWorldsLoaded: savedWorldsCache.has(active.gameSlug),
      publicServer: active.publicServer
        ? [active.publicServer.id, active.publicServer.host, active.publicServer.port]
        : null,
      // Someone joining on another OS changes which games are offered, so the
      // picker has to repaint when this does.
      requiredPlatforms: (active.requiredPlatforms || []).join(","),
      members: (active.members || []).map((m) => [m.userId, m.username, m.role, m.ready]),
      hosted: active.hosted
        ? [
            active.hosted.enabled,
            active.hosted.status,
            active.hosted.host || null,
            active.hosted.port || null,
            active.hosted.error || null,
          ]
        : null,
      lan: active.lan
        ? [active.lan.enabled, active.lan.status, active.lan.error || null]
        : null,
      // Members find out the controller link exists through this, so it has to
      // be part of what a repaint compares — but only stable fields, or the
      // panel flickers every poll when incidental couch fields reshuffle.
      couch: active.couch
        ? [active.couch.enabled, active.couch.status, active.couch.joinCode || null]
        : null,
      discord: active.discord || null,
      voiceEnabled: active.voiceEnabled !== false,
      nativeVoice: active.nativeVoice,
      configSync: active.configSync
        ? [
            active.configSync.allInSync !== undefined
              ? active.configSync.allInSync
              : active.configSync.allReady,
            active.configSync.editionSlug || null,
            active.configSync.editionName || null,
            active.configSync.hostUsername || null,
            (active.configSync.members || []).map((m) => [
              m.userId,
              m.hasGame,
              m.hasEdition,
              m.missingMods || [],
              (m.versionGaps || []).map(gap => [gap.kind, gap.slug, gap.theirs, gap.host, gap.behind]),
            ]),
          ]
        : null,
      // The card renders the server's headline, so a phase change has to repaint
      // it even when the member and sync fields above are unchanged.
      readiness: active.readiness ? [active.readiness.phase, active.readiness.headline] : null,
    },
    discoverable.map((p) => [p.id, p.status, p.members?.length, p.name, p.gameSlug]),
  ]);
}

function blurPartyFocus() {
  const slot = document.getElementById("friends-party-area");
  const active = document.activeElement;
  if (slot && active && slot.contains(active) && typeof active.blur === "function") {
    active.blur();
  }
}

function clearPartyAreaOptimistic() {
  nextJoin.clear();
  pendingJoin = null;
  setStatus("");
  const slot = document.getElementById("friends-party-area");
  if (slot) {
    slot.innerHTML = "";
    slot.dataset.sig = "";
  }
  partyStore.clear();
  const startBtn = document.getElementById("btn-toggle-create-party");
  if (startBtn) startBtn.style.display = "";
  syncFriendsPoll();
}

function paintPartyArea(partiesData, { force = false } = {}) {
  const slot = document.getElementById("friends-party-area");
  if (!slot) return;
  if (partiesData?.error) {
    // Keep the last good paint. Clearing here blanked a live party whenever a
    // single poll 500'd, then the next success often matched the old signature
    // and skipped repainting — or showed discovery until myParties returned.
    return;
  }
  const mine = Array.isArray(partiesData?.myParties) ? partiesData.myParties : [];
  const discoverable = Array.isArray(partiesData?.discoverable) ? partiesData.discoverable : [];
  const active = mine[0] || null;

  if (!force && partyStore.pending) return;


  if (!active) api.closeEmptyParty?.();
  // The site hides "Start Party" while you are already in one.
  const startBtn = document.getElementById("btn-toggle-create-party");
  if (startBtn) startBtn.style.display = active ? "none" : "";
  if (active) {
    const createPanel = document.getElementById("create-party-panel");
    if (createPanel) createPanel.style.display = "none";
  }

  if (!active && discoverable.length === 0) {
    slot.innerHTML = "";
    slot.dataset.sig = "";
    delete slot.dataset.party;
    delete slot.dataset.selection;
    return;
  }

  /*
   * The 30-second poll would otherwise wipe out a half-typed party name or a
   * select the user has open. Repaint only when the payload actually changed,
   * and never while the focus is inside this area — the signature is left
   * stale in that case so the next tick picks the change up.
   */
  const sig = partyAreaSignature(active, discoverable);
  if (!force && slot.dataset.sig === sig) return;
  if (!force && slot.contains(document.activeElement) && !document.activeElement.matches(".party-actions,.party-members,.party-chat")) return;
  slot.dataset.sig = sig;

  const expanded=active&&slot.dataset.party===String(active.id)&&slot.querySelector(".pb-lobby-options")?.open;
  const previousList=active&&slot.dataset.party===String(active.id)&&slot.querySelector(".party-public-server-list");
  const previousSlug=slot.querySelector("#party-public-server")?.dataset.slug;
  slot.innerHTML = active ? buildPartyViewHtml(active) : buildPartyDiscoveryHtml(discoverable);
  slot.dataset.party=active?String(active.id):"";
  slot.dataset.selection=active?.selection || "";
  const picker=slot.querySelector("#party-public-server");
  if(previousList && picker?.dataset.slug===previousSlug && picker)picker.dataset.resumeScroll=String(previousList.scrollTop);
  if(expanded)slot.querySelector(".pb-lobby-options")?.setAttribute("open","");
  if (active) wirePartyView(slot, active);
  else wirePartyDiscovery(slot);
}

/**
 * Apply a party change to the screen before the server answers, then run it.
 * On failure the previous party is repainted and the error shown.
 */
async function optimisticPartyAction(party, mutate, request, fallbackMessage) {
  if (partyStore.current?.id !== party?.id) return false;
  const before = partyStore.current;
  let optimistic = null;
  try {
    optimistic = mutate(before);
  } catch {
    optimistic = null;
  }
  const token = partyStore.beginAction(optimistic);
  if (optimistic) paintPartyArea({ myParties: [partyStore.current] }, { force: true });
  let res;
  try { res = await request(); }
  catch (error) { res = { error: error.message || fallbackMessage }; }
  const ok = Boolean(res && !res.error);
  const accepted = partyStore.finishAction(token, { party: res?.party, failed: !ok });
  if (!ok) setStatus(res?.error || fallbackMessage, true);
  if (accepted) {
    blurPartyFocus();
    paintPartyArea({ myParties: partyStore.current ? [partyStore.current] : [] }, { force: true });
    if (ok && !res.party) void pollFriendsData();
  } else if (!partyStore.pending) {
    // Overlapping requests may settle in a different order on the server.
    void pollFriendsData();
  }
  return ok;
}

/** Use the same settlement rules for actions without an optimistic field change. */
async function runPartyAction(partyId, request, fallbackMessage) {
  const current = partyStore.current;
  if (!current || current.id !== partyId) return false;
  return optimisticPartyAction(current, p => p, request, fallbackMessage);
}

function isFriendOnline(friend) {
  const presence = friend?.presence || {};
  return Boolean(presence.currentPartyId || presence.lookingForPlayers ||
    ["online", "browsing", "viewing_game", "installing", "launching", "playing", "away"]
      .includes(presence.status));
}

function wirePartyView(slot, party) {
  for (const button of slot.querySelectorAll("[data-orbit-share]")) button.onclick=async()=>{
    button.disabled=true;
    const share=button.dataset.orbitShare==="yes";
    const result=await window.playbound.orbitGuestRequest(party.id,party.publicServer.accessId,share).catch(()=>null);
    const note=slot.querySelector("[data-orbit-result]");
    if(note && button.isConnected)note.textContent=result?.cancelled?"":result?.ok?(share?"Sent for review. The owner has 10 minutes to approve.":"Request withdrawn. Only the owner can revoke existing access."):result?.error||"Request failed.";
    button.disabled=false;
  };
  const partyId = party.id;

  const inviteToggle = slot.querySelector("[data-action='show-party-invites']");
  const invitePanel = slot.querySelector(".party-invite-panel");
  if (inviteToggle && invitePanel) {
    inviteToggle.addEventListener("click", () => {
      invitePanel.hidden = !invitePanel.hidden;
      inviteToggle.setAttribute("aria-expanded", String(!invitePanel.hidden));
      if (invitePanel.hidden) return;

      const memberIds = new Set((party.members || []).map((member) => String(member.userId)));
      const available = lastGoodFriends
        .filter((friend) => friend.id && !memberIds.has(String(friend.id)))
        .sort((a, b) => Number(isFriendOnline(b)) - Number(isFriendOnline(a)) ||
          String(a.username || "").localeCompare(String(b.username || "")));
      const list = invitePanel.querySelector(".party-invite-list");
      list.innerHTML = available.length
        ? available.map((friend) => `<div class="party-invite-row">
            <span>${escapeHtml(friend.username || "Friend")}${isFriendOnline(friend) ? " · Online" : ""}</span>
            <button type="button" class="btn-secondary btn-sm" data-invite-friend-id="${escapeHtml(String(friend.id))}">Invite</button>
          </div>`).join("")
        : `<p class="view-sub">No friends available to invite. Add a friend from the Friends page or share the party link.</p>`;

      list.querySelectorAll("[data-invite-friend-id]").forEach((button) => {
        button.addEventListener("click", async () => {
          button.disabled = true;
          button.textContent = "Sending…";
          const feedback = invitePanel.querySelector(".party-invite-feedback");
          try {
            const result = await window.playbound.inviteToParty(partyId, [button.dataset.inviteFriendId]);
            const delivery = result?.results?.[0];
            if (result?.error || !delivery || delivery.status !== 201) {
              throw new Error(result?.error || delivery?.error || "Couldn't send the invitation.");
            }
            button.textContent = "Invited";
            feedback.textContent = "Party invite sent.";
            setStatus("Party invite sent.");
          } catch (error) {
            button.disabled = false;
            button.textContent = "Invite";
            feedback.textContent = error.message || "Couldn't send the invitation.";
            setStatus(feedback.textContent, true);
          }
        });
      });
    });
  }

  const nameInput = slot.querySelector("#party-name-input");
  if (nameInput) {
    nameInput.addEventListener("blur", async () => {
      const next = nameInput.value.trim();
      if (next === (party.name || "")) return;
      await runPartyAction(partyId,
        () => window.playbound.setPartyName(partyId, next || null),
        "Couldn't rename the party."
      );
    });
  }

  slot.querySelector("#party-launch-import")?.addEventListener("click", async () => {
    try {
      const installed = await window.playbound.getInstalled();
      if (!installed.some(game => game.slug === party.importedSlug && game.exe)) throw new Error("Import your copy from Library first.");
      await maybeOfferPhoneControllerThenPlay(installed.find(game => game.slug === party.importedSlug),
        (launchOpts) => window.playbound.play(party.importedSlug, null, null,
          { ...launchOpts, receiptPartyId: party.id }), party.importedSlug);
    } catch (error) { setStatus(error.message || "Could not launch your installed copy.", true); }
  });
  const gameInput = slot.querySelector("#party-game-input");
  const gameList = slot.querySelector("#party-game-list");
  const multiplayerType = slot.querySelector("#party-multiplayer-type-select");
  if (multiplayerType) {
    multiplayerType.addEventListener("change", () => {
      partyCouchCoopFilter = multiplayerType.value === "couch";
      partyCouchFilterExplicit = true;
      slot.dataset.sig = "";
      paintPartyArea({ myParties: [partyStore.current], discoverable: [] }, { force: true });
    });
  }
  const genreFilter = slot.querySelector("#party-genre-select");
  if (genreFilter) {
    genreFilter.addEventListener("change", () => {
      partyGenreFilter = genreFilter.value;
      if (gameList && !gameList.classList.contains("hidden")) paintPartyGameList(gameList, party, gameInput.value);
    });
    enhanceSelect(genreFilter);
  }
  if (gameInput && gameList) {
    const closeList = () => {
      gameList.classList.add("hidden");
      gameInput.setAttribute("aria-expanded", "false");
      gameInput.value = party.gameTitle || party.gameSlug || "";
    };
    const openList = () => {
      gameInput.value = "";
      gameList.classList.remove("hidden");
      gameInput.setAttribute("aria-expanded", "true");
      paintPartyGameList(gameList, party, "");
    };
    gameInput.addEventListener("focus", openList);
    gameInput.addEventListener("input", () => paintPartyGameList(gameList, party, gameInput.value));
    gameList.tabIndex = -1;
    gameInput.parentElement.addEventListener("focusout", (e) => {
      if (!gameInput.parentElement.contains(e.relatedTarget)) closeList();
    });
    gameInput.addEventListener("click", () => {
      if (gameList.classList.contains("hidden")) openList();
    });
    gameInput.addEventListener("keydown", (event) => {
      const highlighted = gameList.querySelector("[data-highlighted]");
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const next = highlighted
          ? (event.key === "ArrowDown" ? highlighted.nextElementSibling : highlighted.previousElementSibling)
          : gameList.querySelector("[data-slug]");
        if (next) {
          highlighted?.removeAttribute("data-highlighted");
          next.setAttribute("data-highlighted", "");
          next.scrollIntoView({ block: "nearest" });
        }
      }
      if (event.key === "Escape") gameInput.blur();
      if (event.key === "Enter") {
        event.preventDefault();
        (highlighted || gameList.querySelector("[data-slug]"))?.click();
      }
    });
    // Keep input focus for options without cancelling native scrollbar drags.
    gameList.addEventListener("mousedown", (event) => {
      if (event.target.closest("[data-slug]")) event.preventDefault();
    });
    gameList.addEventListener("click", async (event) => {
      const slug = event.target.closest("[data-slug]")?.dataset.slug;
      if (!slug) return;
      closeList();
      gameInput.blur();
      const pickedTitle =
        partyGamesCache?.find((g) => g.slug === slug)?.title || slug;
      pendingJoin = null;
      setStatus("");
      await optimisticPartyAction(party, current => ({
        ...current, gameSlug: slug, gameTitle: pickedTitle,
        editionSlug: null, modSlugs: [], configSync: null,
      }), () => window.playbound.setPartyGame(partyId, slug), "Couldn't set the party game.");
      void window.playbound.syncLibraryNow?.({ quiet: true });
    });
  }

  const openRaEditionSelect = slot.querySelector("#party-openra-edition-select");
  if (openRaEditionSelect) {
    openRaEditionSelect.addEventListener("change", async () => {
      const val = openRaEditionSelect.value || "official";
      await optimisticPartyAction(party, current => current,
        () => window.playbound.setPartyEdition?.(partyId, val), "Couldn't change OpenRA edition.");
    });
    enhanceSelect(openRaEditionSelect);
  }

  const cwrContentSelect = slot.querySelector("#party-cwr-content-select");
  if (cwrContentSelect) {
    cwrContentSelect.addEventListener("change", async () => {
      cwrContentSelect.disabled = true;
      await optimisticPartyAction(party, () => null,
        () => window.playbound.setPartyContent(partyId, cwrContentSelect.value), "Couldn't change ARMA content.");
      // The mutation replaces this part of the DOM. Keep the user at the
      // content picker instead of letting scroll anchoring jump to the chat.
      const replacement = slot.querySelector("#party-cwr-content-select");
      if (replacement) {
        replacement.dataset.restoreFocus = "true";
        replacement.closest('.premium-select')?.querySelector('button')?.focus();
      }
    });
  }

  const worldSelect = slot.querySelector("#party-world-select");
  if (worldSelect) {
    worldSelect.addEventListener("change", async () => {
      setStatus("Switching world — the server restarts on it…");
      const ok = await optimisticPartyAction(party, current => current,
        () => window.playbound.setPartySavedWorld(partyId, worldSelect.value || null), "Couldn't change the world.");
      if (ok) setStatus("");
    });
    enhanceSelect(worldSelect);
  }

  const hostModeSelect = slot.querySelector("#party-hostmode-select");
  if (hostModeSelect) {
    hostModeSelect.addEventListener("change", async () => {
      const mode = hostModeSelect.value;
      if (!mode) return;
      setStatus(mode === "self" ? "Setting up your party network…" : "Switching away from your party network…");
      const ok = await optimisticPartyAction(party, current => ({ ...current, hostMode: mode }),
        () => window.playbound.setPartyHostMode(partyId, mode), "Couldn't change where the game is hosted.");
      if (ok) {
        setStatus(mode === "self"
          ? "Party network is starting. Everyone can join it from the party before launching."
          : "Hosting mode changed. The private party network was released.");
        void api.refreshFriendsData();
      }
    });
    enhanceSelect(hostModeSelect);
  }

  const visibilitySelect = slot.querySelector("#party-visibility-select");
  if (visibilitySelect) {
    visibilitySelect.addEventListener("change", async () => {
      await runPartyAction(partyId,
        () => window.playbound.setPartyVisibility(partyId, visibilitySelect.value),
        "Couldn't change who can join."
      );
    });
    enhanceSelect(visibilitySelect);
  }

  slot.querySelectorAll(".btn-party-promote").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      await runPartyAction(partyId,
        () => window.playbound.transferPartyLeadership(partyId, btn.dataset.user),
        "Couldn't transfer leadership."
      );
    });
  });

  slot.querySelectorAll(".btn-party-kick").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      const target = String(btn.dataset.user);
      await optimisticPartyAction(
        party,
        (p) => {
          p.members = (p.members || []).filter((m) => String(m.userId) !== target);
          return p;
        },
        () => window.playbound.removePartyMember(partyId, target),
        "Couldn't remove that member."
      );
    });
  });

  void attachPartyScorecard(slot.querySelector("#btn-party-scorecard"),party,()=>api.navigateTo("events",{force:true}));
  slot.querySelector("#btn-party-campaign")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const id = party.campaign.id || (await window.playbound.campaigns({ action: "create", game: party.gameSlug })).id;
      await api.openEventDetail(id, "friends");
    } catch (error) {
      setStatus(String(error?.message || "Couldn't open the campaign. Try again."));
    } finally {
      button.disabled = false;
    }
  });

  const readyBtn = slot.querySelector("#btn-party-ready");
  if (readyBtn) {
    const me = (party.members || []).find(
      (m) => String(m.userId) === String(currentUserId(party))
    );
    readyBtn.addEventListener("click", async () => {
      readyBtn.disabled = true;
      const next = !me?.ready;
      const myId = String(currentUserId(party));
      const ok = await optimisticPartyAction(
        party,
        (p) => {
          const m = (p.members || []).find((x) => String(x.userId) === myId);
          if (!m) return null;
          m.ready = next;
          return p;
        },
        () => window.playbound.setPartyReady(partyId, next, party.selection),
        "Couldn't update your ready state."
      );
      if (!ok) readyBtn.disabled = false;
      else if (myId === String(party.leaderId)) {
        if (next && partyStore.current?.id === partyId) void partyPulse.prepare();
        else partyPulse.cancel();
      }
    });
  }

  slot.querySelectorAll(".btn-party-install").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!window.playbound.install) return;
      /*
       * Host Install must lock the version before starting the download — otherwise
       * preferredPartyEditionSlug alone never unlocks guest Install, and the
       * guests could not install the matching edition.
       */
      if (btn.dataset.confirmVersion === "1" && window.playbound.setPartyEdition) {
        const edition = btn.dataset.edition || null;
        await window.playbound.setPartyEdition(partyId, edition);
      }
      await installFromParty(party.gameSlug, btn.dataset.edition || null, party.configSync?.modSlugs || []);
    });
  });

  slot.querySelector(".party-version-game")?.addEventListener("click", () => {
    const edition = party.configSync?.editionSlug;
    if (edition && !["official", "default", "__base__"].includes(edition)) {
      void api.openEditionDetail(party.gameSlug, edition);
    } else {
      void api.openGameDetail(party.gameSlug, "friends");
    }
  });

  slot.querySelectorAll(".party-version-update").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const mods = String(btn.dataset.mods || "").split(",").filter(Boolean);
      if (!mods.length || !window.playbound.installMod) return;
      if (state.partyModUpdate) return;
      btn.disabled = true;
      state.partyModUpdate = true;
      try {
        await updatePartyMods(mods, window.playbound, () => {
          // Release this completed action's focus without interrupting a
          // different party field the player started editing during the install.
          if (document.activeElement === btn) btn.blur();
          return api.refreshFriendsData();
        });
        setStatus("Mods updated. Check party versions before joining.");
      } catch (err) {
        setStatus(err?.message || String(err), true);
      } finally {
        state.partyModUpdate = false;
        // A latest-version update can still differ from an older host. If the
        // panel was not replaced, leave its action usable for another attempt.
        btn.disabled = false;
      }
    });
  });

  void fillPartyEditionPickers(slot, party);
  void fillPartyOpenRaEditionSelect(slot, party);
  void fillPartyCwrContentSelect(slot, party);
  void fillPartyOnlineCount(slot);
  void fillPartyPublicServerPicker(slot);

  const consent=slot.querySelector("#pb-next-join");
  consent?.addEventListener("click",()=>{
    blurPartyFocus();
    const user=currentUserId(party);
    if(nextJoin.armed(party,user)){
      nextJoin.clear();
      consent.textContent="Join when host starts · 15 min";
    }else if(nextJoin.arm(party,user)){
      consent.textContent="Cancel automatic join";
      setStatus("Keep the party open. PlayBound will join once when the host starts.");
    }
  });
  const joinGameBtn = slot.querySelector("#btn-party-join-game");
  if (joinGameBtn) {
    // Re-derived here rather than passed down: this runs in the wiring pass,
    // which sees the party payload and not the render's locals.
    const isLeader = String(party.leaderId) === String(state.accountState?.userId);
    const ended = party.status === "ended";

    /**
     * One attempt: ask to join, and either go or arm the wait.
     *
     * Shared by the button and by the poll that finishes an armed join, so
     * there is one description of what joining does rather than two that drift.
     */
    const attemptJoin = async (consentKey=null) => {
      if (joinInFlight) return;
      /*
       * Online local-co-op: members join by opening the controller link, not by
       * launching a second copy of the game on their PC.
       */
      const couch = party.couch || {};
      const couchOnly = new Set(party.couchOnlyGames || []);
      const isCouchGame = Boolean(party.gameSlug && couchOnly.has(party.gameSlug));
      const hasCouchStream = Boolean(
        couch.enabled ||
        party.hostMode === "couch" ||
        isCouchGame
      );
      if (hasCouchStream && !isLeader) {
        let base =
          party.actions?.couch?.joinUrl ||
          couch.joinUrl ||
          (couch.joinCode ? `https://playbound.club/c/${couch.joinCode}` : "");
        if (!base) {
          setStatus("Waiting for the host to start online multiplayer…");
          return;
        }
        // Always HTTPS — http join URLs show Chrome "Not secure" and break mixed content.
        try {
          const u = new URL(base);
          if (u.protocol === "http:") {
            u.protocol = "https:";
            base = u.toString();
          }
        } catch {
          if (base.startsWith("http://")) base = `https://${base.slice(7)}`;
        }
        // Game view only — no phone-controller chrome. PC vs phone is asked in that window.
        const sep = base.includes("?") ? "&" : "?";
        const url = `${base}${sep}view=game`;
        // Real Electron BrowserWindow (not window.open → denied → Chrome).
        // Inherits launcher Chromium flags so LAN WebRTC can work like when it succeeded before.
        if (window.playbound.openCouchGameView) {
          const res = await window.playbound.openCouchGameView(url);
          if (!res?.ok) {
            setStatus(res?.error || "Could not open game view", true);
            return;
          }
        } else if (window.playbound.openExternal) {
          void window.playbound.openExternal(url);
        }
        setStatus("Opened game view — streaming game from host PC.");
        return;
      }
      // A direct-IP game needs both the NetBird segment and the host's game
      // listener. Arm the join locally while the host's probe is catching up;
      // posting join-game now only returns "Waiting for host" and makes the
      // player click repeatedly even though the party can finish automatically.
      if (!isLeader && party.lan?.requiresHostReady && !partyConnectReady(party, false)) {
        pendingJoin = { partyId, at: Date.now(), consentKey };
        setStatus("Waiting for the host game — PlayBound will join when it is ready.");
        blurPartyFocus();
        void api.refreshFriendsData();
        return;
      }
      joinInFlight = true;
      joinGameBtn.disabled = true;
      try {
        // Only the host's existing Start Game click can fill an empty public
        // target. Follow the revision the server actually locked for the party.
        let selection = party.selection;
        if (isLeader && party.pulseAvailable && !party.publicServer && !consentKey &&
            !partyStore.pending && partyStore.current?.selection === selection) {
          const pick = await partyPulse.choose().catch(() => null);
          if (partyStore.pending || partyStore.current?.id !== partyId) return;
          if (pick?.ok && pick.selection) selection = pick.selection;
        }
        const res = await window.playbound.partyJoinGame(partyId, selection);
        if (res?.error) {
          pendingJoin = null;
          setStatus(res.error, true);
          void api.refreshFriendsData();
          return;
        }
        const updated = res?.party || party;
        if(consentKey && (joinKey(updated,currentUserId(updated))!==consentKey || joinKey(partyStore.current,currentUserId(party))!==consentKey)){
          pendingJoin=null;setStatus("Party settings changed. Choose Join Game to continue.");return;
        }
        if (partyConnectFailed(updated)) {
          pendingJoin = null;
          setStatus(
            updated.hosted?.error || updated.lan?.error || "The server could not start.",
            true
          );
        } else if (!partyConnectReady(updated, isLeader)) {
          /*
           * Armed rather than refused. Nothing more is asked of the player:
           * the next poll that sees a ready room finishes this for them.
           */
          pendingJoin = { partyId, at: Date.now(), consentKey };
          setStatus("Waiting for the server — PlayBound will join you the moment it's ready.");
          /*
           * Let go of the button, or the wait never ends: the panel skips a
           * repaint while focus is inside it, and the repaint is what notices
           * the room came up. A pressed button holds focus by default.
           */
          blurPartyFocus();
        } else {
          pendingJoin = null;
          if (updated.couch?.enabled && isLeader) {
            const game = (await ensurePartyGames()).find(g => g.slug === updated.gameSlug);
            const room = browserPartyUrl(game);
            if (room) {
              if (!confirm("Stream local play? Guests can see your full display, hear system audio and control your keyboard and mouse. Close private windows first. Only share with people you trust.")) {
                setStatus("Screen sharing cancelled.");
                return;
              }
              if (game.instantPlay) await window.playbound.browserGame("start", updated.gameSlug);
              else await window.playbound.openExternal(room);
              if (await maybeStartPartyCouch(partyId, updated)) {
                const stream = await ensureHostDisplayStream(true);
                if (stream) await pushHostDisplayToPeers();
                setStatus(!stream ? "Could not capture your display. Check screen recording permissions." :
                  updated.gameSlug === "panzer-marshal" ? "Choose a scenario and turn off AI for both sides. Take turns on this screen." :
                  updated.gameSlug === "poolsim" ? "Choose Pass & Play. Take turns shooting on this screen." :
                  "Game opened. Guests can join through the party.", !stream);
              }
              return;
            }
          }
          await maybeStartPartyCouch(partyId, updated);
          await launchPartyGame(updated);
        }
      } finally {
        joinInFlight = false;
        joinGameBtn.disabled = false;
        const areaSlot = document.getElementById("friends-party-area");
        if (areaSlot) areaSlot.dataset.sig = "";
        void api.refreshFriendsData();
      }
    };

    joinGameBtn.addEventListener("click", () => {
      nextJoin.clear();
      consent?.remove();
      // A second press while waiting means "stop waiting", not "try harder".
      if (pendingJoin?.partyId === partyId) {
        pendingJoin = null;
        setStatus("Stopped waiting for the server.");
        void api.refreshFriendsData();
        return;
      }
      if (joinGameBtn.disabled) return;
      void attemptJoin();
    });

    /*
     * Finish an armed join as soon as the room is up. This runs on every
     * repaint of the panel, which the friends poll drives, so no timer of its
     * own is needed.
     */
    if(!joinInFlight && !pendingJoin && !joinGameBtn.disabled && !partyConnectFailed(party) &&
       nextJoin.consume(party,currentUserId(party))){
      consent?.remove();
      void attemptJoin(joinKey(party,currentUserId(party)));
    }else if (pendingJoin?.partyId === partyId) {
      if(pendingJoin.consentKey && pendingJoin.consentKey!==joinKey(party,currentUserId(party))){
        pendingJoin=null;setStatus("Party settings changed. Choose Join Game to continue.");
      } else if (ended || partyConnectFailed(party)) {
        pendingJoin = null;
        setStatus(
          party.hosted?.error || party.lan?.error || "The server could not start.",
          true
        );
      } else if (Date.now() - pendingJoin.at > PENDING_JOIN_TIMEOUT_MS) {
        pendingJoin = null;
        setStatus("The server is taking too long — try Join Game again.", true);
      } else if (partyConnectReady(party, isLeader)) {
        void attemptJoin(pendingJoin.consentKey);
      }
    }
  }

  const markReadyBtn = slot.querySelector("#btn-party-mark-ready");
  if (markReadyBtn) {
    markReadyBtn.addEventListener("click", async () => {
      markReadyBtn.disabled = true;
      markReadyBtn.textContent = "Marking ready…";
      const res = await window.playbound.markSelfHostReady?.(partyId,party.launchAttempt);
      if (res?.error) {
        markReadyBtn.disabled = false;
        markReadyBtn.textContent = "Mark Server Ready";
        setStatus(res.error, true);
      } else {
        setStatus("Server marked ready — party members can join now.");
        void api.refreshFriendsData();
      }
    });
  }

  const couchCopyBtn = slot.querySelector("#btn-party-couch-copy");
  if (couchCopyBtn) {
    couchCopyBtn.addEventListener("click", () => {
      const code = couchCopyBtn.dataset.code || "";
      if (!code) return;
      void window.playbound.clipboardWrite?.(code);
      setStatus("Copied code — friends Open game view, or phones use playbound.club/c.");
    });
  }
  const couchOpenBtn = slot.querySelector("#btn-party-couch-open");
  if (couchOpenBtn) {
    couchOpenBtn.addEventListener("click", () => {
      const url = couchOpenBtn.dataset.url || "";
      if (!url) return;
      const sep = url.includes("?") ? "&" : "?";
      const gameViewUrl = `${url}${sep}view=game`;
      void (async () => {
        if (window.playbound.openCouchGameView) {
          const res = await window.playbound.openCouchGameView(gameViewUrl);
          if (!res?.ok) setStatus(res?.error || "Could not open game view", true);
          return;
        }
        if (window.playbound.openExternal) void window.playbound.openExternal(gameViewUrl);
      })();
    });
  }

  slot.querySelectorAll("[data-action='copy-error']").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const err = btn.dataset.error || "";
      if (!err) return;
      void (window.playbound?.clipboardWrite?.(err) || navigator.clipboard?.writeText?.(err));
      const orig = btn.textContent;
      btn.textContent = "Copied!";
      setStatus("Error copied to clipboard");
      setTimeout(() => {
        if (btn.textContent === "Copied!") btn.textContent = orig;
      }, 2000);
    });
  });

  slot.querySelectorAll("[data-action='copy-party-server']").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const addr = btn.dataset.addr || "";
      if (!addr) return;
      void (window.playbound?.clipboardWrite?.(addr) || navigator.clipboard?.writeText?.(addr));
      const orig = btn.textContent;
      btn.textContent = "Copied!";
      setStatus(`Copied server address ${addr}`);
      setTimeout(() => {
        if (btn.textContent === "Copied!") btn.textContent = orig;
      }, 2000);
    });
  });

  slot.querySelectorAll("[data-action='copy-party-link']").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.partyId;
      if (!id) return;
      const url = `https://playbound.club/party/${encodeURIComponent(id)}`;
      void (window.playbound?.clipboardWrite?.(url) || navigator.clipboard?.writeText?.(url));
      btn.textContent = "Copied!";
      setStatus("Party link copied");
      setTimeout(() => { if (btn.textContent === "Copied!") btn.textContent = "Copy party link"; }, 2000);
    });
  });

  const mediaBtn = slot.querySelector("#btn-party-media");
  mediaBtn?.addEventListener("click", async () => {
    mediaBtn.disabled = true;
    const note = slot.querySelector("#party-voice-error");
    if (note) note.style.display = "none";
    try {
      const result = await window.playbound.openPartyMedia(partyId);
      if (!result?.ok) throw Error();
    } catch {
      if (note) {
        note.textContent = "Party voice is unavailable. Try again soon.";
        note.style.display = "block";
      }
    } finally {
      mediaBtn.disabled = false;
    }
  });

  const voiceBtn = slot.querySelector("#btn-party-voice");
  if (voiceBtn) {
    voiceBtn.addEventListener("click", () => {
      void handleLaunchPartyVoice(partyId, party, voiceBtn, slot.querySelector("#party-voice-error"));
    });
  }

  const enableVoiceBtn = slot.querySelector("#btn-party-enable-voice");
  if (enableVoiceBtn) {
    enableVoiceBtn.addEventListener("click", () => {
      if (party.nativeVoice === false) {
        void runPartyAction(partyId, () => window.playbound.enablePartyVoice(partyId), "Couldn't enable voice.");
        return;
      }
      void handleLaunchPartyVoice(
        partyId,
        party,
        enableVoiceBtn,
        slot.querySelector("#party-voice-error")
      );
    });
  }

  const leaveBtn = slot.querySelector("#btn-party-leave");
  if (leaveBtn) {
    leaveBtn.addEventListener("click", async () => {
      if (partyChatTimer) {
        clearInterval(partyChatTimer);
        partyChatTimer = null;
      }
      leaveBtn.disabled = true;
      const isLeader = String(party.leaderId) === String(currentUserId(party));
      const alone = (party.members || []).length === 1;
      const res =
        isLeader && alone
          ? await window.playbound.endParty(partyId)
          : await window.playbound.leaveParty(partyId);
      if (res?.error) {
        leaveBtn.disabled = false;
        setStatus(res.error, true);
        return;
      }
      clearPartyAreaOptimistic();
      setStatus(isLeader && alone ? "Party ended" : "Left party");
      void api.refreshFriendsData();
    });
  }

  // Active polling timer for party chat
  if (partyChatTimer) {
    clearInterval(partyChatTimer);
    partyChatTimer = null;
  }
  if (party?.id) {
    // The panel just mounted and has nothing in it; the throttle is for polls.
    void refreshPartyChat(party, { force: true });
    partyChatTimer = setInterval(() => {
      const list = document.getElementById("party-chat-list");
      if (!list || list.dataset.party !== String(party.id)) {
        if (partyChatTimer) clearInterval(partyChatTimer);
        partyChatTimer = null;
        return;
      }
      // A party open in a hidden window still matters, so this one only stops
      // for a genuinely idle machine.
      if (pollSuspended({ liveParty: party.status !== "ended" })) return;
      void refreshPartyChat(party);
    }, CADENCE.partyChatPollMs);
  }

  const chatForm = slot.querySelector("#party-chat-form");
  if (chatForm) {
    const input = slot.querySelector("#party-chat-input");
    if (input) {
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          chatForm.requestSubmit();
        }
      });
    }

    chatForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const content = String(input?.value || "").trim();
      if (!content || !window.playbound.sendPartyChat) return;
      if (input) input.value = "";

      const list = slot.querySelector("#party-chat-list");
      if (list) {
        const empty = list.querySelector(".party-chat-empty");
        if (empty) empty.remove();
        const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        const div = document.createElement("div");
        div.className = "party-chat-msg";
        div.innerHTML = `
          <div class="party-chat-meta">
            <span class="party-chat-author">You</span>
            <span class="party-chat-time">${escapeHtml(time)}</span>
          </div>
          <div class="party-chat-content">${escapeHtml(content)}</div>
        `;
        list.appendChild(div);
        list.scrollTop = list.scrollHeight;
      }

      const activeId = String(party?.id || party?._id || partyId || "");
      const res = await window.playbound.sendPartyChat(activeId, content);
      if (res?.error) {
        console.warn("sendPartyChat error:", res.error);
        setStatus(res.error, true);
        return;
      }
      void refreshPartyChat(party, { force: true });
    });
  }

  void wireRequirementsCheck(slot, party);
}

async function wireRequirementsCheck(slot, party) {
  const reqs = partyRequirementsFor(party);
  const isLeader = String(party.leaderId) === String(currentUserId(party));
  if (!reqs.needsNetBird && !reqs.needsJava && (!isLeader || !reqs.needsVigem)) return;

  const container = slot.querySelector("#party-requirements-container");
  if (!container) return;

  if (reqs.needsNetBird && cachedNetBirdStatus === null && window.playbound?.getNetBirdStatus) {
    try {
      cachedNetBirdStatus = await window.playbound.getNetBirdStatus();
    } catch {
      cachedNetBirdStatus = { installed: false };
    }
  }

  if (reqs.needsJava && cachedJavaStatus === null && window.playbound?.getJavaStatus) {
    try {
      cachedJavaStatus = await window.playbound.getJavaStatus();
    } catch {
      cachedJavaStatus = { usable: false };
    }
  }

  if (isLeader && reqs.needsVigem && cachedVigemStatus === null && window.playbound?.getVigemStatus) {
    try {
      cachedVigemStatus = await window.playbound.getVigemStatus();
    } catch {
      cachedVigemStatus = { installed: false };
    }
  }

  const partyKey = `${party.id}:${party.gameSlug}`;
  if (reqs.needsNetBird && cachedNetBirdStatus && !cachedNetBirdStatus.installed) {
    const logKey = `${partyKey}:netbird`;
    if (!loggedMissingReqs.has(logKey)) {
      loggedMissingReqs.add(logKey);
      postTelemetry("party_requirement_missing", {
        partyId: party.id,
        gameSlug: party.gameSlug,
        requirement: "netbird",
        role: isLeader ? "leader" : "member",
      });
    }
  }
  if (reqs.needsJava && cachedJavaStatus && !cachedJavaStatus.usable) {
    const logKey = `${partyKey}:java`;
    if (!loggedMissingReqs.has(logKey)) {
      loggedMissingReqs.add(logKey);
      postTelemetry("party_requirement_missing", {
        partyId: party.id,
        gameSlug: party.gameSlug,
        requirement: "java",
        role: isLeader ? "leader" : "member",
      });
    }
  }
  if (isLeader && reqs.needsVigem && cachedVigemStatus && !cachedVigemStatus.installed) {
    const logKey = `${partyKey}:vigem`;
    if (!loggedMissingReqs.has(logKey)) {
      loggedMissingReqs.add(logKey);
      postTelemetry("party_requirement_missing", {
        partyId: party.id,
        gameSlug: party.gameSlug,
        requirement: "vigem",
        role: "leader",
      });
    }
  }

  const bannerHtml = buildRequirementsBannerHtml(party, isLeader);
  if (container.innerHTML.trim() !== bannerHtml.trim()) {
    container.innerHTML = bannerHtml;
  }
  // Official-site links on the requirement banners open in the browser.
  if (!container.dataset.pbLinks) {
    container.dataset.pbLinks = "1";
    container.addEventListener("click", (event) => {
      const link = event.target.closest?.("[data-pb-link]");
      if (link) openOfficialSite(link.dataset.pbLink);
    });
  }

  const vigemBtn = container.querySelector("#btn-party-install-vigem");
  if (vigemBtn) {
    vigemBtn.addEventListener("click", async () => {
      vigemBtn.disabled = true;
      vigemBtn.innerHTML = `${ICON.loader} Installing controller driver so your controllers work — approve Windows…`;
      try {
        const res = await window.playbound.installVigem?.({ confirmed: true });
        if (res && res.ok) {
          cachedVigemStatus = { installed: true };
          container.innerHTML = `
            <div class="party-req-banner party-req-success">
              <div class="party-req-icon">${ICON.check}</div>
              <div class="party-req-body">
                <p class="party-req-title">ViGEm Driver Ready</p>
                <p class="party-req-desc">Virtual controllers are ready to host remote players.</p>
              </div>
            </div>
          `;
          setTimeout(() => {
            if (slot.dataset.sig) slot.dataset.sig = "";
            void api.refreshFriendsData();
          }, 2000);
        } else {
          vigemBtn.disabled = false;
          vigemBtn.innerHTML = `${ICON.download} Retry Controller Driver Install`;
          setStatus(res?.error || "ViGEm setup failed. Please approve the Windows prompt.", true);
        }
      } catch (err) {
        vigemBtn.disabled = false;
        vigemBtn.innerHTML = `${ICON.download} Retry Controller Driver Install`;
        setStatus(err?.message || "Failed to setup controller driver.", true);
      }
    });
  }

  const netBirdBtn = container.querySelector("#btn-party-install-netbird");
  if (netBirdBtn) {
    netBirdBtn.addEventListener("click", async () => {
      netBirdBtn.disabled = true;
      netBirdBtn.innerHTML = `${ICON.loader} Setting up NetBird Virtual LAN…`;
      setStatus("PlayBound is installing NetBird for Virtual LAN. Approve the Windows Installer prompt if it appears.");
      try {
        const res = await window.playbound.installNetBird?.();
        if (res && res.ok) {
          cachedNetBirdStatus = { installed: true };
          container.innerHTML = `
            <div class="party-req-banner party-req-success">
              <div class="party-req-icon">${ICON.check}</div>
              <div class="party-req-body">
                <p class="party-req-title">NetBird Installed</p>
                <p class="party-req-desc">Virtual LAN is ready for this party session.</p>
              </div>
            </div>
          `;
          setTimeout(() => {
            if (slot.dataset.sig) slot.dataset.sig = "";
            void api.refreshFriendsData();
          }, 2000);
        } else {
          netBirdBtn.disabled = false;
          netBirdBtn.innerHTML = `${ICON.download} Retry Install NetBird`;
          setStatus(res?.error || "NetBird installation failed. Ensure you approve the Windows prompt.", true);
        }
      } catch (err) {
        netBirdBtn.disabled = false;
        netBirdBtn.innerHTML = `${ICON.download} Retry Install NetBird`;
        setStatus(err?.message || "Failed to launch NetBird installer.", true);
      }
    });
  }

  const javaBtn = container.querySelector("#btn-party-install-java");
  if (javaBtn) {
    javaBtn.addEventListener("click", async () => {
      javaBtn.disabled = true;
      javaBtn.innerHTML = `${ICON.loader} Downloading Java 17…`;
      try {
        const res = await window.playbound.ensureManagedJava?.({ promptUser: false });
        if (res && res.installed) {
          cachedJavaStatus = { usable: true };
          container.innerHTML = `
            <div class="party-req-banner party-req-success">
              <div class="party-req-icon">${ICON.check}</div>
              <div class="party-req-body">
                <p class="party-req-title">Java 17 Installed</p>
                <p class="party-req-desc">Java runtime is ready to launch this game.</p>
              </div>
            </div>
          `;
          setTimeout(() => {
            if (slot.dataset.sig) slot.dataset.sig = "";
            void api.refreshFriendsData();
          }, 2000);
        } else {
          javaBtn.disabled = false;
          javaBtn.innerHTML = `${ICON.download} Retry Install Java`;
          setStatus(res?.error || "Java installation failed.", true);
        }
      } catch (err) {
        javaBtn.disabled = false;
        javaBtn.innerHTML = `${ICON.download} Retry Install Java`;
        setStatus(err?.message || "Failed to install Java.", true);
      }
    });
  }
}

/**
 * Put this machine on the party's overlay segment before launching.
 *
 * Returns false when the launch should not proceed — the player has something
 * to fix first, and starting the game would only strand them on a title
 * screen with no one to find.
 */
async function prepareVirtualLan(party, lan) {
  /*
   * No overlay on this deployment. Launch anyway.
   *
   * `configured` false means the server has no NetBird credentials, so the
   * status will never leave "none" — and blocking on it told the player to try
   * again in a moment for something that could not happen, on repeat, while
   * the party sat at "session in progress" because the server had already
   * marked it playing. Starting the game and saying discovery is unavailable is
   * both true and playable; refusing to start it is neither.
   */
  if (lan.configured === false) {
    setStatus(
      "Party network is unavailable — launching anyway. You may need to connect in-game yourself."
    );
    return true;
  }
  if (lan.status === "failed") {
    setStatus(lan.error || "Could not set up the party network. Try Join Game again.", true);
    return false;
  }
  if (lan.status !== "ready") {
    setStatus("Setting up the party network — try Join Game again in a moment.");
    return false;
  }
  if (!window.playbound.prepareVirtualLan) {
    setStatus("Update PlayBound to join this party's network.", true);
    return false;
  }

  const unlistenProgress = window.playbound.onVirtualLanProgress?.((msg) => {
    if (msg) setStatus(msg);
  });

  try {
    setStatus("Connecting to the party network…");
    const res = await window.playbound.prepareVirtualLan({
      partyId: party.id,
      slug: party.gameSlug,
      editionSlug: party.editionSlug || null,
      adapterFile: lan.adapterFile || null,
      isLeader: String(party.leaderId) === String(currentUserId(party)),
    });

    if (res?.needsInstall) {
      setStatus(res.error, true);
      return false;
    }
    if (res?.error) {
      setStatus(res.error, true);
      return false;
    }
    if (lan.adapterFile && !res?.pointed) {
      setStatus(
        "Could not point the game at the party network. Launching would open a LAN menu nobody else is on.",
        true
      );
      return false;
    }

    const steps = Array.isArray(lan.steps) && lan.steps.length ? ` Then: ${lan.steps.join(" → ")}.` : "";
    setStatus(
      party.gameSlug === "stalker-anomaly" ? `PlayBound Connect is ready.${steps}` : res?.pointed
        ? `On the party network as "${res.adapterName}".${steps}`
        : `On the party network as "${res.adapterName}". Pick that adapter in-game.${steps}`
    );
    /*
     * Truthy object rather than `true`: callers still gate on it the same way,
     * but a peer-to-peer game needs the addresses that came back with it.
     */
    return {
      ok: true,
      isLeader: Boolean(res?.isLeader),
      hostAddress: typeof res?.hostAddress === "string" ? res.hostAddress : null,
      peerAddresses: Array.isArray(res?.peerAddresses) ? res.peerAddresses : [],
    };
  } finally {
    unlistenProgress?.();
  }
}

/**
 * The launcher's equivalent of the site's launchLocalGame(): a hosted party
 * server joins directly, a browser title opens externally, and anything else
 * launches locally — falling back to the game page when it is not installed.
 */
/**
 * Whether this game is installed and actually launchable.
 *
 * `exe` and `!pending` are the same conditions the library uses to decide a
 * game is ready — a row can exist for a download that never finished.
 */
async function isGameReadyToPlay(slug) {
  try {
    const installed = await window.playbound.getInstalled();
    return (installed || []).some((g) => g?.slug === slug && g.exe && !g.pending);
  } catch {
    // Unknown is not "missing": failing the check must not block a launch that
    // would have worked. play() still refuses if it really is not installed.
    return true;
  }
}

/**
 * Start online multiplayer controllers for a couch party and publish the code.
 *
 * Only the leader reaches this — members Join online via the controller link —
 * because the session belongs to the machine running the game. Also starts host
 * display capture (best-effort) so remotes can receive the game view over WebRTC.
 */
async function maybeStartPartyCouch(partyId, party) {
  if (!party?.couch?.enabled) return;
  try {
    /*
     * Through startCouchSessionQuiet rather than couchStart: it reuses a
     * session that is already up, and — the part that matters — starts the
     * WebRTC signalling poll. Calling the IPC directly mints a code that no
     * phone can ever complete a connection against.
     */
    const state = await startCouchSessionQuiet({
      hostLabel: "PlayBound Party",
      reserveHostSlot: false,
    });
    const session = state?.session;
    if (!state?.active || !session?.joinCode) {
      throw new Error("Could not start online controllers.");
    }
    ensureCouchBackground();
    await window.playbound.setPartyCouchSession(partyId, {
      joinCode: session.joinCode,
      joinUrl: session.joinUrl || "",
    });
    return true;
  } catch (err) {
    await window.playbound
      .setPartyCouchSession(partyId, {
        error: err.message || "Could not start online controllers.",
      })
      .catch(() => {});
  }
}

async function launchPartyGame(party) {
  const slug = party.gameSlug;
  if (!slug) return;
  const editionUrl = browserEditionPartyUrl(party);
  if (editionUrl) {
    await window.playbound.openExternal(editionUrl);
    setStatus("Edition opened. Follow the party's room instructions to play together.");
    return;
  }
  const games = await ensurePartyGames();
  const catalogGame = games.find((g) => g.slug === slug);
  const browserUrl = browserPartyUrl(catalogGame);
  if (browserUrl) {
    if (catalogGame.instantPlay) await window.playbound.browserGame("start", slug);
    else await window.playbound.openExternal(browserUrl);
    setStatus("Game opened. Follow the party's room instructions to play together.");
    return;
  }

  /*
   * Check before joining rather than letting play() refuse.
   *
   * Joining an event or party for a game you do not own is completely normal —
   * it is how you find out the event exists — and the launcher answered that
   * with a bare "Not installed", which reads as a broken button rather than a
   * missing game. Say which game, and put them where the install button is.
   */
  if (!(await isGameReadyToPlay(slug))) {
    const title = party.gameTitle || slug;
    setStatus(`${title} isn't installed yet — install it, then join.`, true);
    return;
  }

  /*
   * A public self-hosted room is the only case that needs a router mapping:
   * party members reach the host over the overlay, but someone joining from
   * the public list does not. The server sends selfHostPort only when that
   * applies, and only the leader is actually hosting. Awaited so the port is
   * open before the game binds it, but never fatal — plenty of routers refuse,
   * and the room still works for the party itself.
   */
  const selfHostPort = party.selfHostPort;
  const isLeader = String(party.leaderId) === String(currentUserId(party));
  if (isLeader && party.hostMode === "self" && selfHostPort?.port) {
    try {
      const mapped = await window.playbound.prepareSelfHost?.({
        slug,
        port: selfHostPort.port,
        protocol: selfHostPort.protocol,
      });
      if (mapped && !mapped.ok) {
        setStatus(
          "Couldn't open your router's port — friends in the party can still join, but players outside it may not.",
          true
        );
      }
    } catch {
      /* Hosting proceeds regardless; see above. */
    }
  }

  const detail = {
    title: party.gameTitle || catalogGame?.title || slug,
    slug,
    // Always the catalog game slug (not edition slug) so native controller
    // profiles like bombsquad resolve for the Play-time pad prompt.
    gameSlug: slug,
    controllerSupport: catalogGame?.controllerSupport,
    hasControllerSupport: catalogGame?.hasControllerSupport,
    features: catalogGame?.features,
    tags: catalogGame?.tags,
    gameFeatures: catalogGame?.features,
    gameTags: catalogGame?.tags,
  };

  const hosted = party.hosted || {};
  if (party.hostMode !== "self" && hosted.status === "ready" && hosted.host && hosted.port) {
    const address = `${hosted.host}:${hosted.port}`;
    try {
      const launched = await maybeOfferPhoneControllerThenPlay(
        detail,
        async (launchOpts) => {
          setStatus(`Joining ${address}…`);
          const res = await window.playbound.play(
            slug,
            {
              host: hosted.host,
              port: Number(hosted.port),
              /*
               * Morrowind/TES3MP: do not force PlayBound username — staffRank is
               * keyed on the client login name already in tes3mp-client*.cfg.
               * Other games still get the PlayBound username as join.name.
               */
              name:
                slug === "morrowind"
                  ? undefined
                  : state.accountState?.username || hosted.name || party.gameTitle || "",
              partyId: party.id,
              // Public OpenRA servers report their actual mod. Use that
              // automatically; the player only chooses an edition.
              mod: slug === "openra" ? party.openRaMod || undefined : undefined,
            },
            party.editionSlug || null,
            slug === "arma-cold-war-assault-remastered" ? { ...launchOpts, cwrModSlugs: party.configSync?.modSlugs || party.modSlugs || [] } : launchOpts
          );
          startGameSession(slug, party.gameTitle || slug, res?.editionSlug || party.editionSlug || null);
          maybeShowLaunchGuidance(res, {
            title: party.gameTitle || slug,
            slug,
            address,
          });
          /*
           * A few clients have no command-line join and only take an address from
           * their own menu. Launching and saying nothing looks identical to a
           * failed auto-connect, so hand the player the address instead.
           */
          if (res?.manualConnect) {
            const isHurry = String(slug || "").toLowerCase() === "hurry-curry";
            const toCopy = isHurry ? `ws://${address}` : address;
            void window.playbound.clipboardWrite?.(toCopy);
            if (isHurry) {
              setStatus(`Copied ${toCopy} — paste it into Hurry Curry's server address field.`);
            } else {
              setStatus(`Copied ${toCopy} — join it from the game's multiplayer menu.`);
            }
          } else {
            const steps =
              Array.isArray(hosted.steps) && hosted.steps.length
                ? ` Then: ${hosted.steps.join(" → ")}.`
                : "";
            setStatus(`Joining ${party.gameTitle || slug} at ${address}…${steps}`);
          }
        },
        slug
      );
      if (!launched) return;
    } catch (err) {
      setStatus(err.message || String(err), true);
    }
    return;
  }

  /*
   * PlayBound hosts this game but the room is not up yet. Launching now would
   * drop the player on the main menu with no server to join, which reads as a
   * broken button — better to say what is happening and let them retry.
   */
  /*
   * `configured` false means this deployment has no game host, so the room will
   * never come up and retrying cannot help. Fall through and launch rather than
   * parking the player on a message that promises otherwise — the party is
   * already marked playing by then, so blocking here produced "session in
   * progress" beside a game that never started.
   */
  /*
   * hosted.enabled only means this game *type* can run on the VPS — it says
   * nothing about whether this particular party chose to. A self-hosted
   * managed-server party (Freeciv, etc.) never provisions a VPS room, so
   * gating on hosted.enabled alone left every non-leader stuck on "waiting
   * for the PlayBound server" forever, never reaching the peer-connect path
   * below even once the party's own overlay was ready.
   */
  const usingDedicatedHost = hosted.enabled && party.hostMode !== "self";

  if (usingDedicatedHost && hosted.configured === false) {
    setStatus(
      "PlayBound server is unavailable — this game needs a hosted server to play together.",
      true
    );
    return;
  } else if (usingDedicatedHost && hosted.status !== "ready") {
    setStatus(
      hosted.status === "failed"
        ? hosted.error || "Could not start the PlayBound server. Try Join Game again."
        : "Starting the PlayBound server — try Join Game again in a moment.",
      hosted.status === "failed"
    );
    return;
  }

  /*
   * Virtual-LAN games have no address to join — the party shares an overlay
   * segment and the game finds its own peers over it. Get on the segment
   * before launching, then tell the player the handful of in-game clicks that
   * are still theirs to make, because the game opens on its title screen
   * either way and silence would read as a dead button.
   */
  const lan = party.lan || {};
  if (slug === "stalker-anomaly" && (party.editionSlug !== "xrrazom-slim" || !lan.enabled || party.hostMode !== "self")) {
    setStatus("Choose xrRazom Slim and wait for PlayBound Connect before launching.", true);
    return;
  }
  let lanReady = null;
  if (lan.enabled) {
    lanReady = await prepareVirtualLan(party, lan);
    if (!lanReady) return;
  }

  if (usingDedicatedHost) {
    setStatus("Waiting for the PlayBound server — try Join Game again in a moment.");
    return;
  }

  /*
   * Who this player dials, and which seat they take.
   *
   * Two shapes here. A hosted peer game has a leader everyone else connects
   * to, so only non-leaders get an address. A symmetric peer game (OpenTyrian)
   * has no host at all: both sides dial each other simultaneously and take
   * different seats, so the leader needs an address too — previously it got
   * none and launched with no network flags, which left the joiner dialling
   * someone who was never listening.
   *
   * Addresses come from prepareVirtualLan's response, not the party payload:
   * lanAddress is deliberately withheld from that payload, so `peerAddresses`
   * (everyone but you) is the only source. The old code read
   * `member.lanAddress` off the payload, which was always undefined.
   */
  let peerConnect = null;
  if (lan.enabled) {
    const meta = (await window.playbound.getConnectMeta?.(slug)) || {};
    const symmetric = Boolean(meta.symmetric);
    let peerAddresses = lanReady?.peerAddresses || [];
    let hostAddress = lanReady?.hostAddress || null;
    const wantsPeer = symmetric || !isLeader;

    const myId = String(state.accountState?.id || state.accountState?._id || "");
    const otherMember = (party.members || []).find((m) => String(m.userId) !== myId);
    const peerName = otherMember?.username || (symmetric ? "the other player" : "the host");

    if (wantsPeer && (symmetric ? peerAddresses.length === 0 : !hostAddress)) {
      // Don't fail immediately: poll for the peer for up to 12s so the first player doesn't have to guess and repeatedly re-click
      for (let attempt = 1; attempt <= 8; attempt++) {
        setStatus(`Waiting for ${peerName} to click Join Game… (${Math.round(attempt * 1.5)}s)`);
        await new Promise((r) => setTimeout(r, 1500));
        try {
          const check = await window.playbound.prepareVirtualLan({
            partyId: party.id,
            slug: party.gameSlug,
            editionSlug: party.editionSlug || null,
            adapterFile: lan.adapterFile || null,
            isLeader,
          });
          if (Array.isArray(check?.peerAddresses) && check.peerAddresses.length > 0) {
            peerAddresses = check.peerAddresses;
          }
          if (typeof check?.hostAddress === "string") hostAddress = check.hostAddress;
          if (symmetric ? peerAddresses.length > 0 : Boolean(hostAddress)) break;
        } catch {
          /* retry */
        }
      }
    }

    if (wantsPeer && (symmetric ? peerAddresses.length > 0 : Boolean(hostAddress))) {
      const port = Number(party.port || lan.hostPort || catalogGame?.port || meta.defaultPort || 0);
      peerConnect = {
        // One opponent in a two-player peer game; the first peer is the one.
        host: symmetric ? peerAddresses[0] : hostAddress,
        port,
        name: state.accountState?.username || "",
        // Seat 1 is the leader's, 2 is everyone else's. Ignored by games whose
        // connect args carry no {playerNumber}.
        playerNumber: isLeader ? 1 : 2,
      };
    } else if (wantsPeer) {
      setStatus(
        symmetric
          ? `Waiting for ${peerName} to click Join Game. Once ${peerName} clicks Join Game, click Join Game here.`
          : `Waiting for ${peerName} to click Join Game first. Once ${peerName} connects, click Join Game here.`
      );
      return;
    }
  }

  /*
   * A peer game whose host is a player, not a process.
   *
   * ECWolf's arbiter is somebody's ordinary game started with
   * `--host <nodes>`; there is no server binary to start and no address for
   * the host to dial. Without this the leader launched with no network flags,
   * so nothing was listening and every joiner's --join went to a machine
   * playing on its own — which is exactly "it loads the game but not a
   * multiplayer server".
   *
   * The count is the party, because that is how many nodes the arbiter waits
   * for before the game can be started from the menu.
   */
  const arbiterMeta = await window.playbound.getConnectMeta?.(slug).catch(() => null);
  if (isLeader && arbiterMeta?.arbiterHosted) {
    peerConnect = {
      arbiter: true,
      nodes: Math.max(2, (party.members || []).length),
      name: state.accountState?.username || "",
    };
  }

  // The F.E.A.R. leader has no address to dial, but still needs the collection's
  // separate FEARMP.exe. Mark this as a party launch so main.js selects it.
  if (slug === "f-e-a-r-platinum" && isLeader && party.hostMode === "self") {
    peerConnect = { partyHost: true, name: state.accountState?.username || "" };
  }

  /*
   * Hedgewars' GUI can spawn this same helper from its menus, but doing it
   * here lets the host use the exact hwplay:// lobby handoff that dedicated
   * rooms already use. The frontend has no supported CLI command for creating
   * a room, so the final Create Room click remains in Hedgewars itself.
   */
  if (slug === "hedgewars" && isLeader && party.hostMode === "self") {
    const meta = (await window.playbound.getConnectMeta?.(slug)) || {};
    const port = Number(party.port || catalogGame?.port || meta.defaultPort || 46631);
    const server = await window.playbound.startHedgewarsLocalServer?.({
      port,
      editionSlug: party.editionSlug || null,
    });
    if (server?.ok) {
      peerConnect = {
        host: "127.0.0.1",
        port,
        name: state.accountState?.username || "",
      };
    } else {
      // Some third-party packages omit the optional server binary. Preserve
      // Hedgewars' existing in-game Start Server path for those installs.
      console.warn("Hedgewars local server helper unavailable:", server?.error || "unknown error");
    }
  }

  try {
    const launched = await maybeOfferPhoneControllerThenPlay(
      detail,
      async (launchOpts) => {
        launchOpts = { ...launchOpts, partyId: party.id };
        setStatus(slug === "stalker-anomaly" ? "Launching xrRazom Slim…" : "Checking Java / launching…");
        const edition = party.editionSlug || party.installedEditionSlug || null;
        let launchConnect = peerConnect;
        let localServerStarted = false;
        if (
          slug === "morrowind" &&
          edition === "tes3mp" &&
          isLeader &&
          party.hostMode === "self" &&
          window.playbound.startSelfHostServer
        ) {
          const local = await window.playbound.startSelfHostServer(party.id, slug);
          if (!local?.ok) throw new Error(local?.reason || "Could not start the TES3MP server.");
          await new Promise((resolve) => setTimeout(resolve, 1600));
          const connectMeta = (await window.playbound.getConnectMeta?.(slug)) || {};
          launchConnect = {
            host: "127.0.0.1",
            port: Number(party.port || connectMeta.defaultPort || 25565),
            name: state.accountState?.username || "",
          };
          localServerStarted = true;
        } else if (catalogGame?.hostLaunch?.leaderJoins && isLeader && party.hostMode === "self") {
          // The server is headless, so the leader plays by joining it like everyone else.
          setStatus("Starting the server on this PC…");
          const local = await window.playbound.startSelfHostServer(party.id, slug, { editionSlug: edition, waitForListener: true });
          if (!local?.ok) throw new Error(local?.reason || "Could not start the server on this PC.");
          launchConnect = { host: "127.0.0.1", port: local.port, name: state.accountState?.username || "" };
          localServerStarted = true;
        }
        const res = await window.playbound.play(
          slug,
          slug === "openra" && party.openRaMod
            ? { ...(launchConnect && typeof launchConnect === "object" ? launchConnect : {}), mod: party.openRaMod }
            : launchConnect,
          edition,
          slug === "arma-cold-war-assault-remastered" ? { ...launchOpts, cwrModSlugs: party.configSync?.modSlugs || party.modSlugs || [] } : launchOpts
        );
        startGameSession(slug, party.gameTitle || slug, res?.editionSlug || party.editionSlug || null);
        if (isLeader && slug === "stalker-anomaly") {
          setStatus("In xrRazom Hosting, enable Host session on game start, turn off Host via Steam ID and load your game.");
        } else if (isLeader && party.hostMode === "self") {
          /*
           * A game with a dedicated server PlayBound can start gets one, and
           * the launcher owns it — that is what makes the room controllable
           * and what removes the wait for someone to click Start Network Game.
           * Games without a host template keep the old path: launch, then
           * probe until the player has hosted from the game's own menus.
           */
          /*
           * Only when this install actually ships the dedicated binary. The
           * launcher answers that before starting anything, because a game
           * whose client hosts from its own menus — OpenRA among them — has to
           * keep the older path: launch, let the player host, probe the port.
           * Taking the wrong branch leaves every other member on "Waiting for
           * host" with nothing to tell them why.
           */
          const local = localServerStarted
            ? { ok: true }
            : (catalogGame?.hostLaunch?.argsTemplate?.length || catalogGame?.hostLaunch?.configFile) && window.playbound.startSelfHostServer
              ? await window.playbound.startSelfHostServer(party.id, slug)
              : { ok: false };

          if (local?.ok) {
            setStatus("Starting the server on this PC — party members will unlock automatically.");
          } else {
            const connectMeta = (await window.playbound.getConnectMeta?.(slug)) || {};
            const listenPort = Number(
              party.port || lan.hostPort || catalogGame?.port || connectMeta.defaultPort || 0
            );
            if (connectMeta.protocol === "udp" || connectMeta.protocol === "both") {
              // Starting the game does not prove that a UDP server is accepting players.
              if (previewEnabled("party")) {
                setStatus("Game opened. Start hosting in the game, then select Mark Server Ready.");
              } else {
                setTimeout(async () => {
                  if (partyStore.current?.id!==party.id || partyStore.current?.launchAttempt!==party.launchAttempt) return;
                  const res = await window.playbound.markSelfHostReady?.(party.id,party.launchAttempt);
                  if (res && !res.error) void api.refreshFriendsData();
                },1500);
              }
            } else if (listenPort > 0) {
              void reportSelfHostWhenListening(party, listenPort);
              setStatus("Game launched — start the server in-game. Party members will unlock automatically.");
            }
          }
        }
        maybeShowLaunchGuidance(res, {
          title: party.gameTitle || slug,
          slug,
          address: peerConnect?.host ? `${peerConnect.host}:${peerConnect.port}` : null,
        });
        if (party.couch?.enabled && isLeader) {
          // The game process is running now — capture its application window and stream to peers.
          // Retry: OpenBOR / fullscreen often aren't capturable for a few seconds after launch.
          // Guests may open game view after the first minutes — keep trying while couch is live.
          void (async () => {
            const delays = [0, 1500, 3500, 7000, 12000, 20000, 35000, 55000, 90000];
            let captured = false;
            let pushed = false;
            for (const wait of delays) {
              if (wait) await new Promise((r) => setTimeout(r, wait));
              try {
                const couch = await window.playbound.couchState?.();
                if (!couch?.active) return;
              } catch {
                return;
              }
              // Retries force a new capture in case the first grab was pre-game / black.
              const stream = await ensureHostDisplayStream(wait > 0);
              if (!stream) continue;
              captured = true;
              setStatus("Sharing game view for online multiplayer…");
              const ok = await pushHostDisplayToPeers();
              if (ok) {
                pushed = true;
                setStatus("Game view shared with connected guests.");
                return;
              }
              setStatus("Game view ready — waiting for guests to open Join Game…");
            }
            if (!captured) {
              setStatus(
                "Online pads ready — could not capture the display. Keep the game on the main monitor.",
                true
              );
            } else if (!pushed) {
              setStatus(
                "Pads ready — open Join Game on the guest PC so game view can connect.",
                true
              );
            }
          })();
        }
        if (!(isLeader && party.hostMode === "self")) {
          const peerAddress = peerConnect?.host
            ? `${peerConnect.host}${peerConnect.port ? `:${peerConnect.port}` : ""}`
            : null;
          if (slug === "stalker-anomaly" && peerConnect?.host) {
            const ip = peerConnect.host;
            try {
              await window.playbound.clipboardWrite(ip);
              setStatus("PlayBound Connect IP copied. Choose Connect to Session, paste " + ip + " and select Join.");
            } catch {
              setStatus("Choose Connect to Session and enter the PlayBound Connect IP " + ip + ".");
            }
          } else if (res?.manualConnect && peerAddress) {
            void window.playbound.clipboardWrite?.(peerAddress);
            setStatus(`Copied ${peerAddress} — join the host from the game's multiplayer menu.`);
          } else {
            setStatus(peerAddress
              ? `Joining ${party.gameTitle || slug} via party network…`
              : `Launched ${party.gameTitle || slug}`);
          }
        }
      },
      slug
    );
    if (!launched) return;
  } catch (err) {
    const msg = err?.message || String(err || "Launch failed");
    console.warn("launchPartyGame failed:", msg);
    setStatus(msg, true);
    if (/not installed/i.test(msg)) {
      setStatus(`${party.gameTitle || slug} isn't installed yet — use Install in the party panel.`, true);
    }
  }
}

/**
 * A self-host click is not server readiness. Keep probing in the background
 * while the host uses the game's menus, then publish readiness only after the
 * TCP listener exists. Freeciv can sit at its title screen indefinitely before
 * "Start Network Game", so this intentionally outlives the click handler.
 */
async function reportSelfHostWhenListening(party, port) {
  if (!window.playbound.probeLocalServer || !window.playbound.markSelfHostReady) return;
  const deadline = Date.now() + 30 * 60 * 1000;
  while (Date.now() < deadline) {
    const active = partyStore.current;
    if (!active || String(active.id) !== String(party.id) || active.status === "ended" ||
        (active.launchAttempt && active.launchAttempt!==party.launchAttempt)) return;
    try {
      const probe = await window.playbound.probeLocalServer(port);
      if (probe?.listening) {
        const result = await window.playbound.markSelfHostReady(party.id,party.launchAttempt);
        if (!result?.error) {
          setStatus("Server ready — party members can join now.");
          void api.refreshFriendsData();
        }
        return;
      }
    } catch {
      // A closed port is the expected state while the host is still in menus.
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
}

function wirePartyDiscovery(slot) {
  slot.querySelectorAll(".btn-join-party").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      btn.textContent = "Joining…";
      const res = await window.playbound.joinParty(btn.dataset.id);
      if (res?.error) {
        btn.disabled = false;
        btn.textContent = "Join Party";
        setStatus(res.error, true);
        return;
      }
      slot.dataset.sig = "";
      void api.refreshFriendsData();
    });
  });
}

async function toggleCreatePartyPanel(forceShow, game) {
  const panel = document.getElementById("create-party-panel");
  const addPanel = document.getElementById("add-friends-panel");
  if (!panel) return;
  const isHidden = panel.style.display === "none";
  if (isHidden || forceShow) {
    if (addPanel?.open) addPanel.close();
    panel.style.display = "block";
    await fillCreatePartyPanel(game);
  } else {
    panel.style.display = "none";
  }
}

async function fillCreatePartyPanel(game) {
  document.querySelector("#create-party-panel .create-party-subtitle").textContent = game
    ? [game.title, game.editionSlug].filter(Boolean).join(" · ") : "Host a lobby, invite friends, then pick a game in the party window.";
  const friendsBox = document.getElementById("create-party-friends");
  const submit = document.getElementById("btn-create-party-submit");
  const msg = document.getElementById("create-party-message");
  const nameInput = document.getElementById("create-party-name");
  const closeBtn = document.getElementById("btn-create-party-close");
  if (!friendsBox || !submit) return;

  if (closeBtn) {
    closeBtn.onclick = () => {
      document.getElementById("create-party-panel").style.display = "none";
    };
  }

  const visSelect = document.getElementById("create-party-visibility");
  const passwordWrap = document.getElementById("create-party-password-wrap");
  const visHint = document.getElementById("create-party-visibility-hint");
  const syncVisibility = () => {
    const value = visSelect?.value || "friends";
    if (passwordWrap) passwordWrap.style.display = value === "password" ? "flex" : "none";
    if (visHint) {
      visHint.textContent = VISIBILITY_OPTIONS.find((o) => o.value === value)?.hint || "";
    }
  };
  if (visSelect && !visSelect.dataset.wired) {
    visSelect.dataset.wired = "true";
    visSelect.value = "friends";
    visSelect.addEventListener("change", syncVisibility);
  }
  syncVisibility();

  if (visSelect) enhanceSelect(visSelect);
  visSelect?._syncCustomSelect?.();

  const friends = [...(state._createPartyFriends || [])]
    .sort((a, b) => Number(isFriendOnline(b)) - Number(isFriendOnline(a)) ||
      String(a.username || "").localeCompare(String(b.username || "")));
  friendsBox.innerHTML =
    friends.length === 0
      ? `<p class="create-party-empty-friends">Add friends to invite them.</p>`
      : friends
          .map(
            (f) => `
        <label class="create-party-friend-row">
          <input type="checkbox" class="create-party-friend create-party-checkbox" value="${escapeHtml(f.id)}" />
          <span class="create-party-friend-name">${escapeHtml(f.username)}</span>
        </label>`
          )
          .join("");

  submit.onclick = async () => {
    if (createPartyInFlight) return;
    const name = nameInput?.value?.trim() || "";
    const visibility = document.getElementById("create-party-visibility")?.value || "friends";
    const password = document.getElementById("create-party-password")?.value?.trim() || "";
    const wantVoice = document.getElementById("create-party-voice")?.checked !== false;
    const friendIds = [...friendsBox.querySelectorAll(".create-party-friend:checked")].map((el) => el.value);
    const limit = Math.min(game?.maxPlayers || 8, 8);
    if (friendIds.length >= limit) {
      msg.textContent = "This party fits " + limit + " players including you.";
      msg.style.display = "block";
      return;
    }
    if (visibility === "password" && password.length < 4) {
      if (msg) {
        msg.textContent = "Password must be at least 4 characters.";
        msg.style.display = "block";
      }
      return;
    }
    createPartyInFlight = true;
    submit.disabled = true;
    submit.textContent = "Creating…";
    if (msg) msg.style.display = "none";
    try {
      const res = await window.playbound.createParty({
        name: name || null,
        gameSlug: game?.slug || null,
        editionSlug: game?.editionSlug || null,
        visibility,
        maxSize: 8,
        password: visibility === "password" ? password : null,
        wantVoice,
      });
      if (res?.error || !res?.party?.id) throw new Error(res?.error || "Failed to create party.");
      partyStore.set(res.party);
      paintPartyArea({ myParties: [res.party] }, { force: true });
      document.getElementById("friends-party-area")?.scrollIntoView({ block: "start" });
      if (friendIds.length && res.party.id) {
        await window.playbound.inviteToParty(res.party.id, friendIds);
      }
      document.getElementById("create-party-panel").style.display = "none";
      if (nameInput) nameInput.value = "";

      setStatus("Party created.");
      const slot = document.getElementById("friends-party-area");
      if (slot) slot.dataset.sig = "";
      await api.refreshFriendsData();
    } catch (err) {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await api.refreshFriendsData();
        if (partyStore.current?.id) {
          document.getElementById("create-party-panel").style.display = "none";
          if (nameInput) nameInput.value = "";
          return;
        }
        if (attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)));
        }
      }
      if (msg) {
        msg.textContent = err.message || "Couldn't create party.";
        msg.style.display = "block";
      }
    } finally {
      createPartyInFlight = false;
      submit.disabled = false;
      submit.textContent = "Create Party";
    }
  };
}

function openPartyVoice(inviteUrl) {
  if (!inviteUrl) return;
  // Desktop Discord first — openExternal would always land in web Discord.
  void (window.playbound.openDiscordInvite?.(inviteUrl) ??
    window.playbound.openExternal(inviteUrl));
  setStatus("Opened party voice in Discord.");
}

async function handleLaunchPartyVoice(partyId, party, voiceBtn, errorEl) {
  if (voiceBtn) {
    voiceBtn.disabled = true;
    voiceBtn.textContent = "Opening…";
  }
  if (errorEl) {
    errorEl.textContent = "";
    errorEl.style.display = "none";
  }
  try {
    const res = await window.playbound.provisionPartyDiscord(partyId);
    if (res?.voiceUnavailable) {
      const notice = res.error || "Party voice is temporarily unavailable.";
      if (errorEl) {
        errorEl.textContent = notice;
        errorEl.style.display = "block";
      }
      if (res.fallbackUrl) {
        void window.playbound.openDiscordInvite?.(res.fallbackUrl);
        setStatus("Opened the PlayBound Discord. Party voice is temporarily unavailable.");
      } else {
        setStatus(notice, true);
      }
      return;
    }
    if (res?.needsDiscordLink) {
      handlePartyVoice(res);
      return;
    }

    /*
     * Being in the channel is checked before the invite, not after.
     *
     * The invite is permanent — provisioning creates it with maxAge 0 and
     * stores it on the party — so `inviteUrl` is almost never empty, and the
     * `moved` branch below used to sit inside `if (!inviteUrl)` where nothing
     * could reach it. The result was an invite opening every time voice was
     * launched, including for people already sitting in the channel.
     *
     * inPartyVoice covers both halves of "you are in the room": we moved them,
     * or they were already there. Neither needs an invite.
     */
    if (res?.inPartyVoice || res?.moved) {
      setStatus(
        res?.moved
          ? "Moved you into the party voice channel in Discord."
          : "You're already in the party voice channel."
      );
      const areaSlotMoved = document.getElementById("friends-party-area");
      if (areaSlotMoved) areaSlotMoved.dataset.sig = "";
      blurPartyFocus();
      void api.refreshFriendsData();
      return;
    }

    const inviteUrl =
      res?.inviteUrl || res?.party?.discord?.inviteUrl || party.discord?.inviteUrl || "";

    if (!inviteUrl) {
      const errMsg = res?.error || "Could not launch Discord voice.";
      if (errorEl) {
        errorEl.textContent = errMsg;
        errorEl.style.display = "block";
      }
      setStatus(errMsg, true);
      return;
    }

    openPartyVoice(inviteUrl);
    const areaSlot = document.getElementById("friends-party-area");
    if (areaSlot) areaSlot.dataset.sig = "";
    blurPartyFocus();
    void api.refreshFriendsData();
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Could not launch Discord voice.";
    if (errorEl) {
      errorEl.textContent = errMsg;
      errorEl.style.display = "block";
    }
    setStatus(errMsg, true);
  } finally {
    if (voiceBtn) {
      voiceBtn.disabled = false;
      voiceBtn.innerHTML = `${ICON.phone} Launch Voice`;
    }
  }
}

function handlePartyVoice(res) {
  const inviteUrl = res?.inviteUrl || res?.party?.discord?.inviteUrl || null;
  if (res?.needsDiscordLink) {
    showDiscordLinkPrompt(inviteUrl);
    return;
  }
  openPartyVoice(inviteUrl);
}

function showDiscordLinkPrompt(inviteUrl) {
  let overlay = document.getElementById("discord-link-prompt");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "discord-link-prompt";
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px";
    document.body.appendChild(overlay);
  }
  overlay.innerHTML = `
    <div style="max-width:420px;width:100%;background:var(--bg-secondary);border:1px solid var(--border);border-radius:12px;padding:20px">
      <h3 style="margin:0 0 8px;font-size:18px">Link Discord for party voice</h3>
      <p class="view-sub" style="margin:0 0 16px">Parties use a voice channel on the PlayBound Discord. Link your account so we can drop you in with your friends.</p>
      <div style="display:flex;flex-wrap:wrap;gap:8px">
        <button class="btn-primary" id="discord-link-go">Link Discord</button>
        ${inviteUrl ? `<button class="btn-secondary" id="discord-link-invite">Open voice invite</button>` : ""}
        <button class="btn-secondary" id="discord-link-close">Not now</button>
      </div>
    </div>
  `;
  overlay.style.display = "flex";
  document.getElementById("discord-link-go")?.addEventListener("click", () => {
    window.playbound.linkDiscord?.();
    overlay.style.display = "none";
  });
  document.getElementById("discord-link-invite")?.addEventListener("click", () => {
    openPartyVoice(inviteUrl);
    overlay.style.display = "none";
  });
  document.getElementById("discord-link-close")?.addEventListener("click", () => {
    overlay.style.display = "none";
  });
}

api.renderFriendsView = renderFriendsView;
api.refreshFriendsData = refreshFriendsData;
api.toggleAddFriendsPanel = toggleAddFriendsPanel;
window.toggleAddFriendsPanel = (...args) => api.toggleAddFriendsPanel?.(...args);
