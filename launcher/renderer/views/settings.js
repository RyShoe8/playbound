import { enabled } from "../preview.js";
import { navIconSvg } from "../navIcons.js";
import { createFreeOfferCard, createGameCard } from "../cards.js";
import { mountBundledSoftware, SOFTWARE_SECTION_HTML } from "../bundledSoftware.js";
import {
  DISCORD_INVITE,
  resizedImageUrl,
  api,
  buildActivityPanelHtml,
  editionsContextSlug,
  enhanceSelect,
  escapeHtml,
  playerPictureHtml,
  applyAccountToSidebar,
  formatAccelerator,
  executableNoun,
  filterByCompatibility,
  gamePlayHintHtml,
  isGameDesktopCompatible,
  isMacOS,
  isModDesktopCompatible,
  selectExecutableLabel,
  setStatus,
  markViewReady,
  startGameSession,
  state,
  views,
} from "../shared.js";

let cachedHwHtml = null;
let cachedHwSynced = "";
let currentSection = "play";

async function showStats(root) {
  const [{mountGamingProfile},{ACHIEVEMENT_ICONS},{retroPanel}]=await Promise.all([
    import("../library-owned/gamingProfile.mjs").catch(()=>import("../../../platform/public/library-owned/gamingProfile.mjs")),
    import("../achievementIcons.js"), import("../retro.js"),
  ]);
  if(!root.isConnected)return;
  await mountGamingProfile(root,{
    icons:ACHIEVEMENT_ICONS,
    request:change=>window.playbound.gamingProfile(change),
    recaps:change=>window.playbound.campaigns({action:"profile-recaps",change}),
    downloadExtension:()=>window.playbound.openExternal("https://playbound.club/library-owned/PlayBoundLibrary.pext"),
    reviewGame:(slug,edition)=>edition ? api.openEditionDetail?.(slug,edition) : api.openGameDetail?.(slug,"settings"),
    sessionImage:src=>{const url=resizedImageUrl(src,1080);return url!==src?url:undefined;},
    openGame:slug=>api.openGameDetail?.(slug,"settings"),
    openCampaign:()=>api.navigateTo("events"),
    openStores:()=>api.navigateTo("library",{section:"owned",view:"owned",force:true}),
    retro:slot=>retroPanel(slot),
  });
}

async function choosePicture() {
  const {openPicturePicker}=await import("../library-owned/picturePicker.mjs")
    .catch(()=>import("../../../platform/public/library-owned/picturePicker.mjs"));
  const account=state.accountState;
  openPicturePicker({
    username:account.username || "Player",
    current:account.image || null,
    base:account.apiBase || "https://playbound.club",
    save:async change=>{
      const result=await window.playbound.setProfilePicture(change.file
        ? {bytes:new Uint8Array(await change.file.arrayBuffer()),type:change.file.type,position:change.position}
        : change);
      if(result?.error)return result;
      applyAccountToSidebar({...state.accountState,image:result.image});
      document.dispatchEvent(new Event("profile-picture"));
    },
  });
}

/** The round picture beside your name on My profile. Choosing one starts here. */
function pictureButton() {
  const button=document.createElement("button");
  button.type="button";
  button.className="pb-my-picture";
  button.setAttribute("aria-label","Choose profile picture");
  const paint=()=>{
    button.innerHTML='<span>'+playerPictureHtml(state.accountState.image,(state.accountState.username||"P").charAt(0).toUpperCase())
      +'</span><b>'+(state.accountState.image ? "Change" : "Choose")+' picture</b>';
  };
  button.onclick=()=>void choosePicture();
  document.addEventListener("profile-picture",function update(){
    if(button.isConnected)paint();
    else document.removeEventListener("profile-picture",update);
  });
  paint();
  return button;
}

function mountHub(container, requested) {
  const heading = container.querySelector(".view-title");
  const description = container.querySelector(".view-sub");
  const menu = document.createElement("nav");
  menu.className="pb-hub-tabs";
  menu.setAttribute("aria-label","Settings sections");
  const live=document.createElement("button");
  live.type="button";
  live.className="btn-secondary pb-live-controls";
  live.dataset.controlCenter="";
  live.innerHTML=navIconSvg("settings")+"Control Center <kbd>F9</kbd>";
  live.title="Playing now, downloads and quick changes";
  const picture=pictureButton();
  heading.before(picture);
  description.after(live,menu);
  const body=document.createElement("div");
  body.className="pb-hub-grid";
  menu.after(body);
  const profile=document.createElement("section");
  profile.dataset.preference="gaming";
  profile.className="gp-profile";
  if(state.accountState.connected) body.append(profile);
  const groups=Array.from(container.querySelectorAll("[data-preference]"));
  body.append(...groups);
  function choose(section) {
    currentSection=section;
    const gaming=section==="gaming";
    heading.textContent=gaming ? state.accountState.username || "My profile" : "Account & settings";
    description.textContent=gaming ? "Play history, achievements and linked platforms." : "Manage your account and launcher.";
    live.hidden=gaming;
    picture.hidden=!gaming;
    if(section==="gaming" && !profile.childElementCount) void showStats(profile).catch(()=>{
      profile.textContent="Couldn't load your profile.";
    });
    for(const b of menu.children) b.setAttribute("aria-pressed",String(b.dataset.section===section));
    for(const item of groups) item.hidden=item.dataset.preference!==section;
  }
  for(const [id,title,icon] of [
    ...(state.accountState.connected ? [["gaming","My profile","favorites"]] : []),
    ["play","Gameplay","controllers"],["install","Installs & updates","installed"],
    ["account","Account & alerts","friends"],["device","This PC","servers"],["help","Help","feedback"]
  ]) {
    const control=document.createElement("button");
    control.type="button";
    control.dataset.section=id;
    control.innerHTML=navIconSvg(icon)+title;
    control.onclick=()=>choose(id);
    menu.append(control);
  }
  const initial=requested || currentSection;
  choose([...menu.children].some(button=>button.dataset.section===initial) ? initial : "play");
}


/** Help › Discord: connect the account used for party voice, or join the server. */
function mountDiscord(card, settings) {
  const link = card.querySelector("#set-btn-discord-link");
  const status = card.querySelector("#set-discord-status");
  const pingsRow = card.querySelector("#set-discord-pings-row");
  const pings = card.querySelector("#set-discord-pings");
  const pingsStatus = card.querySelector("#set-discord-pings-status");
  const profile = card.querySelector("#set-discord-profile");
  profile.checked = settings.discordProfile !== false;
  profile.onchange = () => void window.playbound.saveSettings({ discordProfile: profile.checked });
  pings.onchange = async () => {
    const on = pings.checked;
    pings.disabled = true;
    pingsStatus.textContent = on ? "Sending you a first message…" : "";
    const saved = await window.playbound.setDiscordPings(on);
    pings.disabled = false;
    if (saved?.error) pings.checked = !on;
    pingsStatus.textContent = saved?.error || (on ? "Check Discord for a message from PlayBound." : "");
  };
  card.querySelector("#set-btn-discord-join").onclick = () => window.playbound.openDiscordInvite(DISCORD_INVITE);
  async function fill() {
    if (!state.accountState.connected) {
      status.textContent = "Sign in to PlayBound to connect your Discord account.";
      link.disabled = true;
      return;
    }
    const discord = await window.playbound.getDiscordStatus();
    if (!card.isConnected) return;
    pingsRow.style.display = discord?.linked ? "flex" : "none";
    pings.checked = Boolean(discord?.pings);
    if (discord?.pingsBlocked) pingsStatus.textContent = "Discord stopped letting us message you. Join our server, then turn this off and on again.";
    if (discord?.linked) {
      status.textContent = `Connected as ${discord.globalName || discord.username || "your Discord account"}.`;
      link.lastChild.textContent = "Switch account";
      link.className = "btn-secondary btn-sm";
    } else {
      status.textContent = discord?.error ? "Couldn't check whether Discord is connected." : "Not connected yet.";
    }
  }
  link.onclick = () => {
    void window.playbound.linkDiscord();
    status.textContent = "Finish connecting in the window that opened.";
    // Linking happens in another window. Look again when the player comes back.
    window.addEventListener("focus", () => void fill(), { once: true });
  };
  void fill();
}

async function renderSettingsView(requested) {
  const container = views.settings;
  /*
   * Only re-fetch account from main if we don't already have a populated
   * state (i.e. boot/onAccount hasn't run yet, or state has no userId).
   * Blindly calling getAccount() every render makes a live HTTP round-trip
   * that can return { connected: false } on transient errors, overwriting
   * perfectly-good auth state and hiding the signed-in indicator + the
   * admin channel switcher.
   */
  if (!state.accountState.connected && !state.accountState.userId) {
    try {
      const fresh = await window.playbound.getAccount();
      if (fresh) state.accountState = { ...state.accountState, ...fresh };
    } catch {
      /* keep previous */
    }
  }
  const settings = await window.playbound.getSettings();
  const overlayShortcut = window.playbound.getOverlayShortcut
    ? (await window.playbound.getOverlayShortcut())?.accelerator || ""
    : "";
  const ver = window.playbound.getAppVersion
    ? await window.playbound.getAppVersion()
    : { version: settings.version, packaged: settings.packaged };
  const version = ver?.version || settings.version || "—";
  const packaged = Boolean(ver?.packaged ?? settings.packaged);
  const ready = state.updateStatus.phase === "ready";
  const canUseAdminChannel = Boolean(
    state.accountState.canUseAdminChannel || settings.canUseAdminChannel
  );
  const channelPref = settings.updateChannelPref === "latest" ? "latest" : "admin";
  const activeChannel =
    settings.updateChannel === "latest" ? "latest" : canUseAdminChannel ? "admin" : "latest";
  const updateHint = !packaged
    ? "Auto-update runs in installed builds only."
    : ready
      ? `Version ${state.updateStatus.version} downloaded.`
      : state.updateStatus.phase === "downloading"
        ? `Downloading… ${state.updateStatus.percent || 0}%`
        : // Auto-update gave up on this version; the message names the manual route.
          state.updateStatus.phase === "manual"
          ? state.updateStatus.message ||
            `Automatic update failed repeatedly. Download the installer from playbound.club/launcher.`
          : ver?.updateAvailable
            ? `Update ${ver.updateAvailable.version} available.`
            : "You're on the latest build (or check to confirm).";

  container.innerHTML = `
    <h1 class="view-title">Settings</h1>
    <p class="view-sub">Set your launch, controller and update preferences. Press F9 for Control Center.</p>
    <div class="settings-group" data-preference="play" id="set-gameplay"><h2 class="settings-label">Gameplay &amp; launch</h2>
      <button type="button" class="btn-secondary btn-sm" id="set-run-setup">Run quick setup again</button>
    </div>

    <div class="settings-group" data-preference="account">
      <label class="settings-label">Account</label>
      <p class="settings-hint">Sign in here with your password or a code we email you. Your installs then sync automatically.</p>
      <div style="display: flex; gap: 10px; align-items: center;">
        <span class="dot ${state.accountState.connected ? "online" : ""}"></span>
        <span style="font-size: 13px; font-weight: 600;">${
          state.accountState.connected
            ? `Signed in${state.accountState.username || state.accountState.email ? ` · ${escapeHtml(state.accountState.username || state.accountState.email)}` : ""}`
            : "Not signed in"
        }</span>
      </div>
      <div style="margin-top: 14px; display: flex; gap: 8px; flex-wrap: wrap; align-items: center;">
        <button class="btn-primary btn-sm" id="set-btn-signin">${state.accountState.connected ? "Switch account" : "Sign in"}</button>
        ${
          state.accountState.connected
            ? '<button class="btn-secondary btn-sm" id="set-btn-picture">Change profile picture</button><button class="btn-danger btn-sm" id="set-btn-signout">Sign out</button>'
            : `<button type="button" class="btn-secondary btn-sm" id="set-btn-forgot">Forgot password</button>
        <p class="settings-hint" style="flex-basis: 100%; margin: 4px 0 0;">Made your account with Google? Sign in with an emailed code. No password needed.</p>`
        }
      </div>
    </div>

    <div class="settings-group" data-preference="install">
      <label class="settings-label">Default Installation Directory</label>
      <p class="settings-hint">Where games will be installed when using one-click downloads.</p>
      <input type="text" class="input-text" id="set-games-dir" value="${escapeHtml(settings.gamesDir)}" readonly />
      <div style="margin-top: 10px;">
        <button class="btn-secondary btn-sm" id="set-btn-dir">Change Directory</button>
      </div>
    </div>


    <div class="settings-group" data-preference="install">
      <label class="settings-label">Updates</label>
      <p class="settings-hint">Current version: <strong>${escapeHtml(version)}</strong>. <span id="set-update-hint">${escapeHtml(updateHint)}</span> First install still uses Setup from the site; later updates install in-app. Unsigned builds may show SmartScreen.</p>
      ${
        canUseAdminChannel
          ? `<div style="margin-top: 12px;">
        <p class="settings-hint" style="margin-bottom: 8px;">Update channel for testers and admins — choose which feed Check for updates uses.</p>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button type="button" class="btn-sm ${channelPref === "admin" ? "btn-primary" : "btn-secondary"}" data-channel="admin" id="set-channel-admin">Unsigned (testing)</button>
          <button type="button" class="btn-sm ${channelPref === "latest" ? "btn-primary" : "btn-secondary"}" data-channel="latest" id="set-channel-latest">Signed (release)</button>
        </div>
        <p class="settings-hint" style="margin-top: 8px;">Active: <strong>${escapeHtml(activeChannel === "latest" ? "signed (latest)" : "unsigned (admin)")}</strong></p>
      </div>`
          : ""
      }
      <div style="margin-top: 12px; display: flex; gap: 8px; flex-wrap: wrap;">
        <button class="btn-secondary btn-sm" id="set-btn-check-update" ${packaged ? "" : "disabled"}>Check for updates</button>
        <button class="btn-primary btn-sm" id="set-btn-install-update" ${ready ? "" : "disabled"}>Install and restart</button>
      </div>
    </div>

    <div class="settings-group" data-preference="play">
      <label for="set-overlay-shortcut" class="settings-label">Desktop Companion shortcut</label>
      <p class="settings-hint" id="shortcut-help">Select the field and press a new combination. Escape cancels.</p>
      <input readonly aria-describedby="shortcut-help" class="input-text" id="set-overlay-shortcut" value="${escapeHtml(formatAccelerator(overlayShortcut||"CommandOrControl+P"))}" />
      <div style="margin-top: 10px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
        <button class="btn-secondary btn-sm" id="set-btn-overlay-shortcut">Save shortcut</button>
        <button type="button" class="btn-secondary btn-sm" id="reset-overlay-shortcut">Use default</button><span class="settings-hint" role="status" id="set-overlay-shortcut-status"></span>
      </div>
    </div>

    <div class="settings-group" data-preference="install">
      <label class="settings-label">Automatic updates</label>
      <p class="settings-hint">Keep installed games, editions and mods current. Downloads wait while you play. Your saves and edited settings are kept.</p>
      <label style="display: flex; align-items: center; gap: 8px; margin-top: 8px; cursor: pointer;">
        <input type="checkbox" id="set-auto-updates" ${settings.autoUpdates === false ? "" : "checked"} />
        <span style="font-size: 13px; color: var(--text);">Update automatically</span>
      </label>
      <div id="set-transfer-prefs"></div>
    </div>

    <div class="settings-group" data-preference="account">
      <label class="settings-label">Notifications</label>
      <p class="settings-hint">Control alerts and status area notifications when PlayBound is minimized or in the background.</p>
      <label style="display: flex; align-items: center; gap: 8px; margin-top: 8px; cursor: pointer;">
        <input type="checkbox" id="set-tray-party-notifs" ${settings.partyInviteTrayNotifications === false ? "" : "checked"} />
        <span style="font-size: 13px; color: var(--text);">Allow party invite notifications to pop up from the status area when minimized</span>
      </label>
    </div>

    <div class="settings-group sw-section" data-preference="device">
      <div class="sw-section-head">
        <div>
          <h2 class="settings-label">Your gaming PC</h2>
          <p class="settings-hint">Used to check which games will run well here. <span id="set-hw-synced"></span></p>
        </div>
        <button class="btn-secondary btn-sm" id="set-btn-hw-refresh" ${state.accountState.connected ? "" : "disabled title=\"Sign in to sync\""}>Sync now</button>
      </div>
      <div id="set-hw-summary">Loading…</div>
      <button type="button" class="btn-secondary btn-sm" id="set-devices">Devices · Pair controllers and manage streaming</button>
    </div>
    ${SOFTWARE_SECTION_HTML}

    <div class="settings-group" data-preference="help" id="set-discord">
      <h2 class="settings-label">Discord</h2>
      <p class="settings-hint">Ask for help, find people to play with and hear about new games. Connect your account so party voice can bring you straight to your friends.</p>
      <p class="settings-hint" id="set-discord-status" role="status"></p>
      <div style="display: flex; gap: 8px; flex-wrap: wrap;">
        <button type="button" class="btn-primary btn-sm" id="set-btn-discord-link">${navIconSvg("discord")}Connect Discord</button>
        <button type="button" class="btn-secondary btn-sm" id="set-btn-discord-join">Join our server</button>
      </div>
      <label style="display: none; align-items: center; gap: 8px; margin-top: 12px; cursor: pointer;" id="set-discord-pings-row">
        <input type="checkbox" id="set-discord-pings" />
        <span style="font-size: 13px; color: var(--text);">Message me on Discord when a teammate or opponent arrives, someone invites you to play, or your event is about to start</span>
      </label>
      <p class="settings-hint" id="set-discord-pings-status" role="status"></p>
      <label style="display: flex; align-items: center; gap: 8px; margin-top: 12px; cursor: pointer;">
        <input type="checkbox" id="set-discord-profile" />
        <span style="font-size: 13px; color: var(--text);">Show the game I'm playing on my Discord profile</span>
      </label>
      <p class="settings-hint">Needs the Discord app open on this computer. Appear offline and Hide what I'm playing also hide it there.</p>
    </div>

    <div class="settings-group" data-preference="help">
      <h2 class="settings-label">Artwork credits</h2>
      <p class="settings-hint">0 A.D. · Babylon Paradise by Wildfire Games · CC BY-SA 3.0</p>
      <p class="settings-hint">Freedoom · Phase 1 and Phase 2 screenshots · © 2001–2024 Contributors to the Freedoom project</p>
      <button type="button" class="btn-secondary btn-sm" id="set-art-credits">Sources and licenses</button>
    </div>
    <div class="settings-group" data-preference="help">
      <h2 class="settings-label">Feedback</h2>
      <p class="settings-hint">Report a bug or send a suggestion to the PlayBound team. If you are signed in, it is linked to your account.</p>
      <div style="margin-bottom: 8px;"><select id="set-bug-kind" aria-label="Kind of feedback"><option value="bug">Bug report</option><option value="suggestion">Suggestion</option></select></div>
      <input type="text" class="input-text" id="set-bug-title" placeholder="Short title" maxlength="160" />
      <textarea class="input-text" id="set-bug-msg" rows="4" placeholder="What happened, or what would you like to see?" maxlength="8000"></textarea>
      <input type="email" class="input-text" id="set-bug-email" placeholder="Email (optional)" value="${escapeHtml(state.accountState.email || "")}" />
      <div style="margin-top: 10px;">
        <button class="btn-secondary btn-sm" id="set-btn-bug">Send feedback</button>
      </div>
    </div>
  `;

  document.getElementById("set-btn-signin").addEventListener("click", () => window.playbound.signIn());
  document.getElementById("set-btn-picture")?.addEventListener("click", () => void choosePicture());
  document.getElementById("set-art-credits")?.addEventListener("click", () => {
    window.playbound.openExternal("https://playbound.club/artwork-credits");
  });
  document.getElementById("set-btn-forgot")?.addEventListener("click", () => {
    const base = (state.accountState.apiBase || settings.apiBase || "https://playbound.club").replace(/\/$/, "");
    window.playbound.openExternal(`${base}/forgot-password`);
  });
  document.getElementById("set-btn-signout")?.addEventListener("click", async () => {
    await window.playbound.clearLauncherToken();
    api.renderSettingsView();
  });
  document.getElementById("set-run-setup").onclick = async () => {
    const { maybeShowFirstRunSetup } = await import("../firstRunSetup.js");
    await maybeShowFirstRunSetup({force:true});
  };
  document.getElementById("set-btn-dir").addEventListener("click", async () => {
    const picked = await window.playbound.chooseDirectory(settings.gamesDir);
    if (picked) {
      await window.playbound.saveSettings({ gamesDir: picked });
      cachedHwHtml = null;
      api.renderSettingsView();
    }
  });
  enhanceSelect(container.querySelector("#set-bug-kind"));
  if (enabled("navigation")) mountHub(container, requested);
  const gameplay=container.querySelector("#set-gameplay"), transfers=container.querySelector("#set-transfer-prefs");
  void import("../experience.js").then(async m=>{
    await m.mountPreferences(gameplay,transfers);
    transfers.querySelectorAll("select").forEach(s=>enhanceSelect(s));
  }).catch(()=>{gameplay.append("Preferences temporarily unavailable.")});
  const field=container.querySelector("#set-overlay-shortcut"),hint=container.querySelector("#set-overlay-shortcut-status");
  let saved=overlayShortcut||"CommandOrControl+P", pending=saved;
  function displayChord(value){
    pending=value;
    field.value=formatAccelerator(value);
    hint.textContent=value===saved?"":"Save to apply this shortcut.";
  }
  field.addEventListener("keydown",event=>{
    if(event.key==="Tab")return;
    event.preventDefault();event.stopPropagation();
    if(event.key==="Escape")return displayChord(saved);
    if(["Meta","Alt","Shift","Control"].includes(event.key))return;
    const key=event.code.replace(/^(Key|Digit|Arrow)/,"");
    if(!/^(?:[A-Z0-9]|F(?:[1-9]|1[0-9]|2[0-4])|Space|Left|Right|Up|Down|Home|End|Insert|Delete|PageUp|PageDown)$/.test(key)||
      (!event.ctrlKey&&!event.metaKey&&!event.altKey&&!/^F\d+$/.test(key))){
      hint.textContent="Use a modifier with a letter, number or arrow, or press a function key.";return;
    }
    displayChord([event.ctrlKey&&"Control",event.metaKey&&(isMacOS()?"Command":"Super"),event.altKey&&"Alt",event.shiftKey&&"Shift",key].filter(Boolean).join("+"));
  });
  container.querySelector("#reset-overlay-shortcut").onclick=()=>displayChord("CommandOrControl+P");
  document.getElementById("set-btn-overlay-shortcut")?.addEventListener("click", async () => {
    const requested=pending;
    const status = document.getElementById("set-overlay-shortcut-status");
    const result = await window.playbound.setOverlayShortcut(requested);
    /*
     * The OS refuses a chord another application already holds, and it refuses
     * quietly — so say which happened rather than leaving someone pressing a
     * key that was never bound.
     */
    if (result?.ok) {
      saved=state.overlayShortcut=result.accelerator;
      displayChord(saved);
      status.textContent = `Bound to ${formatAccelerator(saved)}.`;
      setStatus("Overlay shortcut saved");
    } else {
      status.textContent = result?.error || "That shortcut could not be bound.";
    }
  });
  document.getElementById("set-channel-admin")?.addEventListener("click", async () => {
    await window.playbound.saveSettings({ updateChannel: "admin" });
    setStatus("Update channel: unsigned (testing)");
    api.renderSettingsView();
  });
  document.getElementById("set-channel-latest")?.addEventListener("click", async () => {
    await window.playbound.saveSettings({ updateChannel: "latest" });
    setStatus("Update channel: signed (release)");
    api.renderSettingsView();
  });

  document.getElementById("set-auto-updates")?.addEventListener("change", (event) => {
    void window.playbound.saveSettings({ autoUpdates: event.target.checked });
  });
  const trayNotifsCheckbox = document.getElementById("set-tray-party-notifs");
  if (trayNotifsCheckbox) {
    trayNotifsCheckbox.checked = settings.partyInviteTrayNotifications !== false;
  }
  trayNotifsCheckbox?.addEventListener("change", async () => {
    await window.playbound.saveSettings({ partyInviteTrayNotifications: trayNotifsCheckbox.checked });
    setStatus(
      trayNotifsCheckbox.checked
        ? "Status area party notifications enabled"
        : "Status area party notifications disabled"
    );
  });

  const hwSummary = document.getElementById("set-hw-summary");
  const hwSynced = document.getElementById("set-hw-synced");
  container.querySelector("#set-devices").onclick = () => api.navigateTo("couch");
  const hwRefresh = document.getElementById("set-btn-hw-refresh");
  if (cachedHwHtml && hwSummary) {
    hwSummary.innerHTML = cachedHwHtml;
    hwSynced.textContent = cachedHwSynced;
  }
  async function fillHwSummary() {
    if (!hwSummary || !window.playbound.getHardwareProfile) {
      if (hwSummary) hwSummary.textContent = "Hardware detection unavailable in this build.";
      return;
    }
    try {
      const res = await window.playbound.getHardwareProfile();
      const p = res?.profile || res?.cached;
      if (!p) {
        if (!cachedHwHtml) hwSummary.textContent = "Could not detect hardware.";
        return;
      }
      const gpu =
        p.gpus && p.primaryGpuIndex != null
          ? p.gpus[p.primaryGpuIndex]
          : p.gpus?.[0];
      const cpuLabel = p.cpu?.displayName || p.cpu?.rawName || "Unknown";
      const gpuLabel = gpu?.displayName || gpu?.rawName || "GPU not detected";
      const ram =
        p.memory?.totalMB != null
          ? p.memory.totalMB >= 1024
            ? `${Math.round(p.memory.totalMB / 1024)} GB`
            : `${p.memory.totalMB} MB`
          : "Unknown";
      const errs = Array.isArray(p.detectionErrors) ? p.detectionErrors.filter(Boolean) : [];
      const drive = p.storage?.installDrive;
      const specs = [
        ["Processor", cpuLabel],
        ["Graphics", gpuLabel],
        ["Memory", ram],
        drive && ["Install drive", `${drive.mount || ""} · ${drive.freeMB == null ? "Space unavailable" : `${(drive.freeMB / 1024).toFixed(1)} GB free`}`],
        ["System", [p.os?.name || p.os?.family, p.os?.version].filter(Boolean).join(" ") || "Unknown"],
      ].filter(Boolean);
      cachedHwHtml = `
        <dl class="hw-specs">${specs.map(([name, value]) => `<div><dt>${name}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>
        ${errs.length ? `<p class="sw-note">Notes: ${escapeHtml(errs.slice(0, 3).join("; "))}</p>` : ""}
      `;
      cachedHwSynced = res?.syncedAt ? `Last synced ${new Date(res.syncedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.` : "";
      hwSynced.textContent = cachedHwSynced;
      hwSummary.innerHTML = cachedHwHtml;
    } catch (err) {
      if (!cachedHwHtml) hwSummary.textContent = err?.message || "Detection failed.";
    }
  }
  void fillHwSummary();
  if (hwRefresh) {
    hwRefresh.onclick = async () => {
      hwRefresh.disabled = true;
      hwSummary.textContent = "Syncing…";
      try {
        const res = await window.playbound.syncHardwareProfile();
        if (res?.error) throw new Error(res.error);
        setStatus("Hardware profile synced.");
        await fillHwSummary();
      } catch (err) {
        setStatus(err?.message || "Hardware sync failed", true);
        await fillHwSummary();
      } finally {
        hwRefresh.disabled = !state.accountState.connected;
      }
    };
  }

  mountBundledSoftware(container.querySelector("#set-software"));
  mountDiscord(container.querySelector("#set-discord"), settings);

  document.getElementById("set-btn-check-update")?.addEventListener("click", async () => {
    const checkBtn = document.getElementById("set-btn-check-update");
    const hintEl = document.getElementById("set-update-hint");
    const installBtn = document.getElementById("set-btn-install-update");
    if (checkBtn) checkBtn.disabled = true;
    setStatus("Checking for updates…");
    const res = await window.playbound.checkForUpdates();
    if (checkBtn) checkBtn.disabled = false;
    if (!res.ok) {
      setStatus(res.message || "Update check failed", true);
      if (hintEl) hintEl.textContent = res.message || "Update check failed.";
      return;
    }
    if (res.manualDownloadRequired) {
      /*
       * Auto-update has already failed verification for this version enough
       * times that retrying is pointless — say so and offer the one action
       * that still works instead of another doomed download.
       */
      setStatus(res.message || "Automatic update failed — download it manually.", true);
      state.updateStatus = {
        phase: "manual",
        version: res.version,
        message: res.message,
        downloadUrl: res.downloadUrl,
      };
      if (hintEl) hintEl.textContent = res.message || "Automatic update failed — download it manually.";
      if (res.downloadUrl) window.playbound.openExternal(res.downloadUrl);
    } else if (res.updateAvailable) {
      setStatus(`Update ${res.version} available — downloading…`);
      state.updateStatus = { phase: "available", version: res.version };
      if (hintEl) hintEl.textContent = `Update ${res.version} available — downloading…`;
    } else if (res.behindChannel) {
      setStatus(res.message || "This build is newer than its update channel.", true);
      state.updateStatus = { phase: "none", version: res.version };
      if (hintEl) hintEl.textContent = res.message || "This build is newer than its update channel.";
    } else {
      const msg =
        res.channel === "admin"
          ? "You're up to date on the unsigned channel."
          : "You're up to date.";
      setStatus(msg);
      state.updateStatus = { phase: "none", version: res.version };
      if (hintEl) hintEl.textContent = msg;
    }
    if (installBtn) installBtn.disabled = state.updateStatus.phase !== "ready";
  });
  document.getElementById("set-btn-install-update")?.addEventListener("click", async () => {
    setStatus("Installing update and restarting…");
    await window.playbound.installUpdate();
  });
  document.getElementById("set-btn-bug")?.addEventListener("click", async () => {
    const title = document.getElementById("set-bug-title")?.value?.trim() || "";
    const description = document.getElementById("set-bug-msg")?.value?.trim() || "";
    const contactEmail = document.getElementById("set-bug-email")?.value?.trim() || "";
    if (!window.playbound.reportBug) {
      setStatus("Update the app to report bugs from Settings.", true);
      return;
    }
    setStatus("Sending feedback…");
    const res = await window.playbound.reportBug({ title, description, contactEmail, kind: document.getElementById("set-bug-kind")?.value });
    if (!res?.ok) {
      setStatus(res?.error || "Couldn't send report", true);
      return;
    }
    setStatus("Thanks, your feedback was sent.");
    const titleEl = document.getElementById("set-bug-title");
    const msgEl = document.getElementById("set-bug-msg");
    if (titleEl) titleEl.value = "";
    if (msgEl) msgEl.value = "";
  });
  markViewReady(container);
}

api.renderSettingsView = renderSettingsView;
