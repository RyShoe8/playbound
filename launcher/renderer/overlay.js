import { navIconSvg } from "./navIcons.js";
import { uiIcon } from "./uiIcons.js";
import { mountControlCenter } from "./experience.js";
/**
 * The in-game overlay — the one in-game helper, opened with Ctrl+P.
 *
 * Game: the launched game's controls, how to leave, first-play tips and the
 * party address — what used to be a modal over the launcher at launch. The
 * renderer hands it over through set-overlay-guide; see guidanceModal.js.
 *
 * Server: renders from the game's declared settings, exactly like the party
 * window on the site — no game is named anywhere in this file. The
 * definitions, the apply modes and the reasons a control is absent all come
 * from /api/parties/:id/server-settings; see docs/server-control.md.
 *
 * Also on Game: live tuning for an active PlayBound Controls session — sensitivity
 * and invert-Y, applied to the running Input Engine instantly via
 * gamepadBridge's `updateControlsSettings` (see services/gamepadBridge.js),
 * no alt-tab and no restart. Independent of party state on purpose: most
 * PlayBound Controls V1 games are single-player, so it must work exactly the
 * same whether or not a party is open, unlike the Server tab. It was its own Controls tab until the Game tab showed bindings.
 */

const root = document.getElementById("root");
const subject = document.getElementById("subject");
const tabsEl = document.getElementById("tabs");

let state = {
  data: null,
  draft: {},
  maps: null,
  mapPick: "",
  mapRotationDraft: null,
  mapBusy: false,
  hostedPlayers: null,
  hostedBusy: false,
  hostedConsoleDraft: "",
  hostedCommandPick: "",
  hostedCommandArgument: "",
  hostedConsoleLines: [],
  hostedLogs: null,
  hostedLogsBusy: false,
  localDiagnostics: null,
  diagnosticsBusy: false,
  partyId: null,
  busy: false,
  error: null,
  notice: null,
  tes3mp: null,
  tes3mpAccount: "",
  tes3mpBusy: false,
  tes3mpHour: 12,
  tes3mpHourBusy: false,
  activeTab: "game",
  tabInitialized: false,
  controls: null,
  tes3mpCommandBusy: null,
  guide: null,
  guideScheme: null,
  rvglEnabled: false,
  rvglImage: null,
  rvglError: null,
  rvglBusy: false,
};

async function refreshRvglLobby() {
  if (!state.rvglEnabled || !state.partyId || state.rvglBusy || state.activeTab !== "server") return;
  const partyId = state.partyId;
  const result = await window.playbound.getRvglLobby(partyId);
  if (state.partyId !== partyId) return;
  state.rvglError = result?.error || null;
  if (result?.image) {
    state.rvglImage = result.image;
    const preview = document.getElementById("rvgl-preview");
    if (preview) preview.src = `data:image/jpeg;base64,${result.image}`;
  }
  const message = document.getElementById("rvgl-error");
  if (message) message.textContent = state.rvglError || "";
}

async function sendRvglInput(input) {
  if (state.rvglBusy || !state.partyId) return;
  state.rvglBusy = true;
  const result = await window.playbound.sendRvglLobbyInput(state.partyId, input);
  state.rvglBusy = false;
  state.rvglError = result?.error || null;
  await refreshRvglLobby();
}

function renderRvglLobby() {
  root.innerHTML = `<p class="note">Control the PlayBound VPS lobby. Choose the track and race settings, then select Spectate so the server has no idle car. Start the race from the waiting room.</p>
    <img id="rvgl-preview" alt="Live Re-Volt host lobby" draggable="false"
      style="display:block;width:100%;aspect-ratio:4/3;object-fit:contain;cursor:pointer;border-radius:6px;background:#000"
      ${state.rvglImage ? `src="data:image/jpeg;base64,${state.rvglImage}"` : ""}>
    <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:8px">
      ${["Up", "Down", "Left", "Right", "Return", "Escape", "Tab"].map((key) =>
        `<button class="apply" data-rvgl-key="${key}">${key === "Return" ? "Select / Start Race" : key}</button>`).join("")}
    </div>
    <p id="rvgl-error" class="note warn">${escapeHtml(state.rvglError || "")}</p>
    <p class="hint">Click the host screen or use these buttons. Only the party leader can control it.</p>`;
  root.querySelector("#rvgl-preview")?.addEventListener("click", (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    void sendRvglInput({ type: "click", x: Math.min(639, Math.floor((event.clientX - rect.left) * 640 / rect.width)),
      y: Math.min(479, Math.floor((event.clientY - rect.top) * 480 / rect.height)) });
  });
  root.querySelectorAll("[data-rvgl-key]").forEach((button) => {
    button.addEventListener("click", () => void sendRvglInput({ type: "key", key: button.dataset.rvglKey }));
  });
  void refreshRvglLobby();
}

setInterval(() => {
  if (document.visibilityState === "visible") void refreshRvglLobby();
}, 1500);

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * The worst apply mode among the keys being changed.
 *
 * The same rule as strongestApplyMode on the site, over definitions the server
 * sent — so the ordering lives in one place conceptually even though this
 * process cannot import it.
 */
const APPLY_COST = { live: 0, "next-round": 1, restart: 2 };
function strongestApply(definitions, keys) {
  let worst = null;
  for (const key of keys) {
    const def = definitions.find((d) => d.key === key);
    if (!def) continue;
    if (!worst || APPLY_COST[def.apply] > APPLY_COST[worst]) worst = def.apply;
  }
  return worst;
}

function changedKeys() {
  const { data, draft } = state;
  if (!data?.supported) return [];
  return data.definitions
    .map((d) => d.key)
    .filter((key) => draft[key] !== undefined && draft[key] !== data.values[key]);
}

function controlHtml(def, value) {
  const label = `<span>${escapeHtml(def.label)}${
    def.help ? ` <span class="help">${escapeHtml(def.help)}</span>` : ""
  }</span>`;

  if (def.type === "boolean") {
    return `<label class="row toggle" data-key="${escapeHtml(def.key)}">${label}
      <input type="checkbox" data-key="${escapeHtml(def.key)}" ${value ? "checked" : ""} />
    </label>`;
  }
  if (def.type === "enum") {
    const options = def.options
      .map(
        (o) =>
          `<option value="${escapeHtml(o.value)}" ${
            String(o.value) === String(value) ? "selected" : ""
          }>${escapeHtml(o.label)}</option>`
      )
      .join("");
    return `<label class="row">${label}
      <select data-key="${escapeHtml(def.key)}">${options}</select>
    </label>`;
  }
  if (def.type === "number") {
    return `<label class="row">${label}
      <input type="number" step="${def.key.startsWith("difficulty.") ? "any" : "1"}" data-key="${escapeHtml(def.key)}" value="${escapeHtml(value)}"
        ${def.min !== undefined ? `min="${escapeHtml(def.min)}"` : ""}
        ${def.max !== undefined ? `max="${escapeHtml(def.max)}"` : ""} />
    </label>`;
  }
  return `<label class="row">${label}
    <input type="text" data-key="${escapeHtml(def.key)}" value="${escapeHtml(value)}" />
  </label>`;
}

/**
 * Online players with Make Ally (TES3MP `/invite <pid>`), and Run Startup
 * (`/runstartup`). Both run as the admin account. An invite becomes an
 * alliance only once the other player types `/join <pid>`, so "Invite sent"
 * is its own state.
 */
function tes3mpPlayersHtml(tes3mp) {
  const online = (Array.isArray(tes3mp.accounts) ? tes3mp.accounts : []).filter(
    (a) => a.online && Number.isInteger(a.pid)
  );
  const rows = online
    .map((a) => {
      let action;
      if (a.isAdmin) action = `<span class="help">You</span>`;
      else if (a.ally) action = `<span class="help">Ally ${uiIcon("check")}</span>`;
      else if (a.invitePending) action = `<span class="help">Invite sent — they type /join</span>`;
      else {
        const busy = state.tes3mpCommandBusy === `invite:${a.pid}`;
        action = `<button class="tab" data-make-ally="${a.pid}" ${state.tes3mpCommandBusy ? "disabled" : ""}>${
          busy ? "Inviting…" : "Make Ally"
        }</button>`;
      }
      return `<div class="binding"><span>${escapeHtml(a.accountName)} <span class="help">#${a.pid}</span></span>${action}</div>`;
    })
    .join("");
  const startupBusy = state.tes3mpCommandBusy === "runstartup";
  return `
    <p class="guide-section">Players</p>
    ${rows || `<p class="note">Nobody else is online.</p>`}
    <p class="guide-section">World</p>
    <p class="note">${
      tes3mp.startupRun
        ? "Startup scripts have run on this world."
        : "Run Startup sets the world in motion so NPCs start their pathing scripts."
    }</p>
    <button class="apply" id="tes3mp-runstartup" ${state.tes3mpCommandBusy ? "disabled" : ""}>${
      startupBusy ? "Running…" : "Run Startup"
    }</button>`;
}

async function runTes3mpCommand(command, targetPid = null) {
  if (!state.partyId || state.tes3mpCommandBusy || !window.playbound?.runTes3mpCommand) return;
  state.tes3mpCommandBusy = command === "invite" ? `invite:${targetPid}` : command;
  state.error = null;
  state.notice = null;
  render();
  const result = await window.playbound.runTes3mpCommand(state.partyId, command, targetPid);
  state.tes3mpCommandBusy = null;
  if (!result || result.error) {
    state.error = result?.error || "Could not run the command";
    render();
    return;
  }
  state.notice =
    command === "invite"
      ? "Ally invite sent. It becomes an alliance when they type /join in chat."
      : "Startup scripts are running.";
  render();
  // The server applies requests within a second; re-read so the list updates.
  setTimeout(() => void refreshTes3mp(), 1500);
}

async function refreshTes3mp() {
  await loadTes3mpClaim();
  if (state.activeTab === "server") render();
}

// While the Server tab is open on a live Morrowind room, keep the player list
// current so accepted invites show as allies without reopening the overlay.
setInterval(() => {
  if (document.visibilityState !== "visible" || state.activeTab !== "server") return;
  if (state.data?.gameSlug !== "morrowind" || state.data?.phase === "pre-launch") return;
  if (state.tes3mpCommandBusy || state.tes3mpBusy) return;
  void refreshTes3mp();
}, 4000);

function renderServerTab() {
  const { data } = state;

  if (!data) {
    root.innerHTML = `<p class="note">Loading…</p>`;
    return;
  }

  if (data.error || !state.partyId) {
    root.innerHTML = `<p class="note">${escapeHtml(
      data.error || "No party is open right now."
    )}</p>`;
    return;
  }

  if (state.rvglEnabled) {
    renderRvglLobby();
    return;
  }

  if (!data.supported && !data.maps && !isHostedTarget()) {
    /*
     * Same rule as the site's panel: a game assessed as unable to do something
     * gets the reason, a game nobody has assessed gets a plain line. "Not yet"
     * is not worth a paragraph over someone's match.
     */
    const impossible = (data.features || []).filter((f) => f.status === "unavailable");
    const reasons = impossible
      .map(
        (f) =>
          `<p class="note"><strong>${escapeHtml(f.label)}:</strong> ${escapeHtml(f.reason)}</p>`
      )
      .join("");
    root.innerHTML = `<p class="note">${escapeHtml(data.reason || "Nothing to control here.")}</p>${reasons}`;
    return;
  }

  const changed = changedKeys();
  /*
   * Before the room exists, a change costs nothing and disconnects nobody —
   * it is a choice about how the server will start. So no apply warning, and
   * a button that says what it does.
   */
  const preLaunch = data.phase === "pre-launch";
  const schemaMode = strongestApply(data.definitions, changed);
  const mode = preLaunch ? null : schemaMode && data.capabilities?.liveApply === false ? "restart" : schemaMode;
  const controls = data.definitions.filter((def) => !state.maps || def.feature !== "map")
    .map((def) => controlHtml(def, state.draft[def.key] ?? data.values[def.key] ?? def.default))
    .join("");

  const statusLine = preLaunch
    ? "Not started yet — these are what it will start with"
    : data.status?.status === "running"
      ? data.controlKind === "local" ? `On your PC · port ${data.status.port}` : `${data.status.host}:${data.status.port}`
      : data.status?.status === "unknown"
        ? "Status unavailable"
        : data.status?.status || "";

  const warning =
    mode === "restart"
      ? `<p class="note warn">Applying this restarts the server and disconnects everyone on it${
          data.partySize > 1 ? `, including the ${data.partySize} of you in this party` : ""
        }.</p>`
      : mode === "next-round"
        ? `<p class="note">Takes effect at the next round. Nobody is disconnected.</p>`
        : "";

  const button = !data.definitions.length ? "" : data.canEdit
    ? `<button class="apply" id="apply" ${
        state.busy || !changed.length || data.status?.status === "unknown" ? "disabled" : ""
      }>${
        state.busy
          ? preLaunch
            ? "Saving…"
            : mode === "restart"
              ? "Restarting…"
              : "Applying…"
          : preLaunch
            ? "Save for launch"
            : "Apply changes"
      }</button>`
    : `<p class="note">${isHostedTarget() ? "Your role on this server can't change these." : "Only the party leader can change these."}</p>`;

  const tes3mp = state.tes3mp;
  let tes3mpHtml = "";
  if (data.gameSlug === "morrowind" && !preLaunch && data.canEdit && !isHostedTarget()) {
    let adminBlock = "";
    if (!tes3mp) {
      adminBlock = `<p class="note">TES3MP admin: loading accounts…</p>`;
    } else if (tes3mp.adminAccount) {
      adminBlock = `<p class="note">TES3MP admin: <strong>${escapeHtml(
        tes3mp.adminAccount
      )}</strong></p>${tes3mpPlayersHtml(tes3mp)}`;
    } else {
      const accounts = Array.isArray(tes3mp.accounts) ? tes3mp.accounts : [];
      const options = accounts
        .map(
          (a) =>
            `<option value="${escapeHtml(a.accountName)}" ${
              state.tes3mpAccount === a.accountName ? "selected" : ""
            }>${escapeHtml(a.accountName)}${a.online ? " (online)" : ""}</option>`
        )
        .join("");
      adminBlock = `
        <p class="note">Log into TES3MP first, then claim admin for your account.</p>
        ${
          accounts.length
            ? `<label class="row"><span>Your TES3MP account</span>
                <select id="tes3mp-account">${options}</select>
              </label>`
            : `<p class="note">No accounts yet — finish login in TES3MP, then reopen this panel.</p>`
        }
        <button class="apply" id="tes3mp-claim" ${
          state.tes3mpBusy || !accounts.length ? "disabled" : ""
        }>${state.tes3mpBusy ? "Claiming…" : "Claim admin"}</button>`;
    }

    const hourOptions = Array.from({ length: 24 }, (_, h) => {
      const label =
        h === 0 ? "0 — midnight" : h === 6 ? "6 — dawn" : h === 12 ? "12 — noon" : h === 18 ? "18 — dusk" : String(h);
      return `<option value="${h}" ${Number(state.tes3mpHour) === h ? "selected" : ""}>${label}</option>`;
    }).join("");

    tes3mpHtml = `<div class="tes3mp">
      ${adminBlock}
      <p class="note">Time of day (same as <code>/sethour</code>)</p>
      <label class="row"><span>Hour</span>
        <select id="tes3mp-hour">${hourOptions}</select>
      </label>
      <button class="apply" id="tes3mp-set-hour" ${state.tes3mpHourBusy ? "disabled" : ""}>${
        state.tes3mpHourBusy ? "Setting…" : "Set hour"
      }</button>
    </div>`;
  }

  root.innerHTML = `
    <p class="note">${escapeHtml(statusLine)}</p>
    ${tes3mpHtml}
    ${renderHostedControls()}
    ${renderMapControls()}
    ${renderLocalDiagnostics()}
    ${data.controlKind === "local" && data.canEdit && data.capabilities?.restart && window.playbound?.restartLocalPartyServer ? `<button class="apply" id="local-restart" ${state.busy || data.status?.status !== "running" ? "disabled" : ""}>Restart local server</button>` : ""}
    ${controls}
    ${warning}
    ${state.error ? `<p class="error">${escapeHtml(state.error)}</p>` : ""}
    ${state.notice ? `<p class="note">${escapeHtml(state.notice)}</p>` : ""}
    ${button}
    <p class="hint">Esc to close</p>
  `;

  wireHostedControls();
  wireMapControls();
  root.querySelector("#local-diagnostics-refresh")?.addEventListener("click", () => void refreshLocalDiagnostics());
  root.querySelector("#local-restart")?.addEventListener("click", () => void restartLocalPartyServer());

  root.querySelectorAll("[data-key]").forEach((el) => {
    if (el.tagName === "LABEL") return;
    const key = el.dataset.key;
    const def = data.definitions.find((d) => d.key === key);
    el.addEventListener("change", () => {
      let value;
      if (def.type === "boolean") value = el.checked;
      else if (def.type === "number") value = Number(el.value);
      else if (def.type === "enum") {
        const picked = def.options.find((o) => String(o.value) === el.value);
        value = picked ? picked.value : el.value;
      } else value = el.value;
      state.draft = { ...state.draft, [key]: value };
      render();
    });
  });

  const applyBtn = document.getElementById("apply");
  if (applyBtn) applyBtn.addEventListener("click", () => void apply());

  const accountSelect = document.getElementById("tes3mp-account");
  if (accountSelect) {
    accountSelect.addEventListener("change", () => {
      state.tes3mpAccount = accountSelect.value;
    });
    if (!state.tes3mpAccount && accountSelect.value) state.tes3mpAccount = accountSelect.value;
  }
  root.querySelectorAll("[data-make-ally]").forEach((btn) => {
    btn.addEventListener("click", () => void runTes3mpCommand("invite", Number(btn.dataset.makeAlly)));
  });
  document.getElementById("tes3mp-runstartup")?.addEventListener("click", () => void runTes3mpCommand("runstartup"));

  const claimBtn = document.getElementById("tes3mp-claim");
  if (claimBtn) claimBtn.addEventListener("click", () => void claimTes3mp());

  const hourSelect = document.getElementById("tes3mp-hour");
  if (hourSelect) {
    hourSelect.addEventListener("change", () => {
      state.tes3mpHour = Number(hourSelect.value);
    });
  }
  const setHourBtn = document.getElementById("tes3mp-set-hour");
  if (setHourBtn) setHourBtn.addEventListener("click", () => void setTes3mpHour());
}

function renderLocalDiagnostics() {
  if (state.data?.controlKind !== "local" || !state.data.canEdit || !window.playbound?.getLocalServerDiagnostics) return "";
  const diagnostics = state.localDiagnostics;
  return `<details><summary>Local server diagnostics</summary>
    <p class="note">Recent output from the dedicated process on this PC. Only the host can read it; it is not uploaded to PlayBound.</p>
    <button class="apply" id="local-diagnostics-refresh" ${state.diagnosticsBusy ? "disabled" : ""}>${state.diagnosticsBusy ? "Reading…" : "Refresh diagnostics"}</button>
    <p class="note">${escapeHtml(diagnostics?.error || (diagnostics ? diagnostics.running ? "Local server process is running" : "No launcher-managed server is running on this PC" : "Select Refresh diagnostics to read recent output."))}</p>
    ${diagnostics?.lines?.length ? `<pre style="max-height:180px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px">${escapeHtml(diagnostics.lines.join("\n"))}</pre>` : ""}
  </details>`;
}

async function refreshLocalDiagnostics() {
  if (state.diagnosticsBusy || state.data?.controlKind !== "local" || !state.data.canEdit) return;
  const partyId = state.partyId;
  state.diagnosticsBusy = true;
  render();
  const panel = root.querySelector("#local-diagnostics-refresh")?.closest("details");
  if (panel) panel.open = true;
  try {
    const result = await window.playbound.getLocalServerDiagnostics(partyId);
    if (state.partyId === partyId && state.data?.controlKind === "local" && state.data.canEdit) state.localDiagnostics = result;
  } catch { if (state.partyId === partyId) state.localDiagnostics = { error: "Could not read local diagnostics" }; }
  finally {
    state.diagnosticsBusy = false;
    render();
    const details = root.querySelector("#local-diagnostics-refresh")?.closest("details");
    if (details) details.open = true;
  }
}

async function restartLocalPartyServer() {
  if (state.busy || !state.data?.canEdit || state.data.controlKind !== "local") return;
  if (!window.confirm("Restart the local dedicated server? Everyone on this server will be disconnected.")) return;
  state.busy = true;
  state.error = null;
  render();
  try {
    const result = await window.playbound.restartLocalPartyServer(state.partyId);
    if (result?.error) state.error = result.error;
    else state.notice = "Restart queued for the host launcher. Players will be disconnected when it applies.";
  } catch { state.error = "Could not queue the restart"; }
  finally { state.busy = false; render(); }
}

function renderHostedControls() {
  if (!isHostedTarget() && !isControllableParty()) return "";
  const data = state.data || {};
  const permissions = data.permissions || [];
  const may = (permission) => permissions.includes(permission) || (isControllableParty() && data.canEdit && permission === "server:console");
  const running = data.status?.status === "running";
  const starting = data.status?.status === "pending";
  const unavailable = data.status?.status === "unknown";
  const lifecycle = running || data.status?.status === "blocked"
    ? `${may("server:restart") ? `<button class="apply" data-hosted-action="restart" ${state.hostedBusy ? "disabled" : ""}>Restart</button>` : ""}
       ${may("server:stop") ? `<button class="apply" data-hosted-action="stop" ${state.hostedBusy ? "disabled" : ""}>Stop</button>` : ""}`
    : may("server:start") ? `<button class="apply" data-hosted-action="start" ${state.hostedBusy || starting || unavailable ? "disabled" : ""}>${starting ? "Starting…" : "Start"}</button>` : "";
  const players = state.hostedPlayers?.players;
  const playersHtml = data.capabilities?.players && running
    ? `<p class="guide-section">Players</p>${state.hostedPlayers?.error
      ? `<p class="note">${escapeHtml(state.hostedPlayers.error)}</p>`
      : Array.isArray(players) && players.length
        ? players.map((player) => `<div class="binding"><span>${escapeHtml(player.name)}</span><span>${player.pingMs != null ? `${escapeHtml(player.pingMs)} ms` : ""}
            ${isHostedTarget() && player.id != null && window.playbound?.workspaceRequest ? `${may("server:kick_players") ? `<button class="tab" data-player-action="kick" data-player-id="${escapeHtml(player.id)}" ${state.hostedBusy ? "disabled" : ""}>Kick</button>` : ""}${may("server:ban_players") ? `<button class="tab" data-player-action="ban" data-player-id="${escapeHtml(player.id)}" ${state.hostedBusy ? "disabled" : ""}>Ban</button>` : ""}` : ""}</span></div>`).join("")
        : `<p class="note">No players reported.</p>`}`
    : "";
  const consoleHtml = data.capabilities?.console && may("server:console") && running
    ? `<p class="guide-section">Game console</p>
       <p class="note">Choose an action to see what it does.</p>
       ${state.hostedConsoleLines.map((line) => `<p class="note">${escapeHtml(line)}</p>`).join("")}
       <label class="row"><span>Server action</span><select id="hosted-console-pick"><option value="">Choose an action</option>${(data.commands || []).map(choice => `<option value="${escapeHtml(choice.id)}" ${state.hostedCommandPick === choice.id ? "selected" : ""}>${escapeHtml(choice.label)}</option>`).join("")}<option value="__advanced" ${state.hostedCommandPick === "__advanced" ? "selected" : ""}>Advanced command</option></select></label>
       ${(() => { const choice = (data.commands || []).find(item => item.id === state.hostedCommandPick); return choice ? `<p class="note">${escapeHtml(choice.description)}</p>${choice.input ? `<label class="row"><span>${escapeHtml(choice.input.label)}</span><input id="hosted-console-argument" maxlength="${choice.input.maxLength}" placeholder="${escapeHtml(choice.input.placeholder)}" value="${escapeHtml(state.hostedCommandArgument)}"></label>` : ""}` : state.hostedCommandPick === "__advanced" ? `<label class="row"><span>Advanced game command</span><input id="hosted-console-command" maxlength="200" value="${escapeHtml(state.hostedConsoleDraft)}"></label>` : `<p class="note">Choose an action to see what it does.</p>`; })()}
       <button class="apply" id="hosted-console-send" ${state.hostedBusy || !state.hostedCommandPick ? "disabled" : ""}>Send command</button>`
    : "";
  const logsHtml = isHostedTarget() && may("server:read_logs") && window.playbound?.workspaceRequest
    ? `<p class="guide-section">Server output</p><p class="note">Up to 200 captured lines. Credential-bearing lines are omitted.</p><button class="tab" id="hosted-refresh-logs" ${state.hostedLogsBusy ? "disabled" : ""}>${state.hostedLogsBusy ? "Loading…" : "Refresh output"}</button>${state.hostedLogs ? `<pre class="note" style="max-width:100%;max-height:16rem;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere">${escapeHtml(state.hostedLogs.error || (state.hostedLogs.available ? state.hostedLogs.lines.join("\n") || "No complete output lines yet." : "No captured output is available for this server yet."))}</pre>` : ""}` : "";
  const tools=data.roomInfo?`<p class="note">${Number.isInteger(data.roomInfo.players)?data.roomInfo.players+" / ":"Up to "}${Number(data.roomInfo.limit)} players · ${running?(data.roomInfo.world?"Stop to change capacity, back up or restore your world.":"Stop to change capacity or restore settings."):"Settings apply on start."}</p>${["backup","restore"].filter(op=>may("server:"+op)).map(op=>`<button class="tab" data-hosted-action="${op}" ${state.hostedBusy?"disabled":""}>${(op==="backup"?"Back up ":"Restore ")+(data.roomInfo.world?"world":"settings")}</button>`).join("")}`:"";
  const members=may("server:kick")?(data.roomInfo?.roster||[]).map(p=>`<div class="row"><span>${escapeHtml(p.name)}</span><button class="tab" data-hosted-action="kick" data-member="${escapeHtml(p.id)}" ${state.hostedBusy?"disabled":""}>Kick</button></div>`).join(""):"";
  return `${members}${tools}${lifecycle ? `<p class="guide-section">Server</p>${lifecycle}<p class="note">Stop and Restart disconnect everyone. Saved worlds are kept.</p>` : ""}${playersHtml}${data.capabilities?.players && running ? `<button class="tab" id="hosted-refresh-players" ${state.hostedBusy ? "disabled" : ""}>Refresh players</button>` : ""}${consoleHtml}${logsHtml}`;
}

function wireHostedControls() {
  if (!isHostedTarget() && !isControllableParty()) return;
  root.querySelectorAll("[data-hosted-action]").forEach((button) => {
    button.addEventListener("click", () => void runHostedAction(button.dataset.hostedAction,button.dataset.member));
  });
  root.querySelector("#hosted-console-command")?.addEventListener("input", (event) => {
    state.hostedConsoleDraft = event.target.value;
  });
  root.querySelector("#hosted-console-pick")?.addEventListener("change", (event) => {
    state.hostedCommandPick = event.target.value;
    state.hostedCommandArgument = "";
    render();
  });
  root.querySelector("#hosted-console-argument")?.addEventListener("input", (event) => { state.hostedCommandArgument = event.target.value; });
  root.querySelector("#hosted-console-send")?.addEventListener("click", () => void sendHostedConsole());
  root.querySelector("#hosted-console-command")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") { event.preventDefault(); void sendHostedConsole(); }
  });
  root.querySelector("#hosted-refresh-players")?.addEventListener("click", () => void refreshHostedPlayers());
  root.querySelector("#hosted-refresh-logs")?.addEventListener("click", () => void refreshHostedLogs());
  root.querySelectorAll("[data-player-action]").forEach((button) => {
    button.addEventListener("click", () => void moderateHostedPlayer(button.dataset.playerAction, button.dataset.playerId));
  });
}

async function refreshHostedLogs() {
  if (!isHostedTarget() || state.hostedLogsBusy || !state.data?.permissions?.includes("server:read_logs") || !window.playbound?.workspaceRequest) return;
  const target = state.partyId;
  state.hostedLogsBusy = true;
  render();
  try {
    const result = await window.playbound.workspaceRequest({ path: `/api/hosting/servers/${target.slice(7)}/logs`, method: "GET" });
    if (state.partyId === target) state.hostedLogs = result;
  } catch { if (state.partyId === target) state.hostedLogs = { error: "Could not load server output. Please retry." }; }
  finally { if (state.partyId === target) { state.hostedLogsBusy = false; render(); } }
}

async function refreshHostedPlayers() {
  if (state.hostedBusy || !window.playbound?.getHostedServerPlayers) return;
  state.hostedBusy = true;
  render();
  try { state.hostedPlayers = await window.playbound.getHostedServerPlayers(state.partyId); }
  catch (error) { state.hostedPlayers = { error: error.message || "Could not load players" }; }
  finally { state.hostedBusy = false; render(); }
}

async function moderateHostedPlayer(action, playerId) {
  if (!isHostedTarget() || state.hostedBusy || !["kick", "ban"].includes(action) || !window.playbound?.workspaceRequest) return;
  const permission = action === "kick" ? "server:kick_players" : "server:ban_players";
  if (!state.data?.permissions?.includes(permission)) return;
  const player = state.hostedPlayers?.players?.find((entry) => String(entry.id) === playerId);
  if (!player || !window.confirm(`${action === "kick" ? "Kick" : "Ban"} ${player.name}?`)) return;
  state.hostedBusy = true;
  state.error = null;
  render();
  try {
    const result = await window.playbound.workspaceRequest({
      path: `/api/hosting/servers/${state.partyId.slice(7)}/${action === "kick" ? "players" : "bans"}`,
      method: "POST", body: action === "kick" ? { action, playerId, playerName: player.name } : { playerId },
    });
    if (result?.error) throw new Error(result.error);
    state.notice = action === "kick" ? "Player kicked." : "Player banned.";
    state.hostedPlayers = await window.playbound.getHostedServerPlayers(state.partyId);
  } catch (error) { state.error = error.message || "Could not moderate player"; }
  finally { state.hostedBusy = false; render(); }
}

async function runHostedAction(action,player) {
  if (!isHostedTarget() || state.hostedBusy || !window.playbound?.hostedServerAction) return;
  if (!state.data?.permissions?.includes(`server:${action}`)) return;
  const settingsAction=action==="backup"||action==="restore";
  if(settingsAction&&!window.confirm(state.data.roomInfo?.world?(action==="backup"?"Replace the local world snapshot?":"Replace the current game save with the saved snapshot?"):action==="backup"?"Replace the backup of this server’s settings?":"Restore the saved server settings?"))return;
  if(action==="kick"){
    const member=state.data.roomInfo?.roster?.find(m=>m.id===player);
    if(!member||!window.confirm("Remove "+member.name+" from the game?"))return;
  }
  if (action!=="kick"&&!settingsAction&&action !== "start" && !window.confirm(`${action === "stop" ? "Stop" : "Restart"} this server? Everyone connected will be disconnected. Saved worlds are kept.`)) return;
  state.hostedBusy = true;
  state.error = null;
  render();
  try {
    const result = await window.playbound.hostedServerAction(state.partyId, action,player);
    if (result?.error) state.error = result.error;
    else {
      state.notice = action==="kick"?"Player removed.":settingsAction?(action==="backup"?"Backup saved.":"Backup restored."):action === "start" ? "Server is starting." : action === "stop" ? "Server stopped." : "Server is restarting.";
      // Keep this server selected after Stop. The general overlay context only
      // discovers running servers, so a full load would lose the Start action.
      const data = await window.playbound.getServerSettings(state.partyId);
      if (data?.error) state.error = data.error;
      else {
        state.data = data;
        if(data.roomInfo)state.draft={...data.values};
        state.hostedPlayers = data.capabilities?.players && data.status?.status === "running" && window.playbound.getHostedServerPlayers
          ? await window.playbound.getHostedServerPlayers(state.partyId) : null;
      }
    }
  } catch (error) {
    state.error = error.message || "Server action failed";
  } finally {
    state.hostedBusy = false;
    render();
  }
}

async function sendHostedConsole() {
  const choice = (state.data?.commands || []).find(item => item.id === state.hostedCommandPick);
  const command = choice ? { presetId: choice.id, argument: state.hostedCommandArgument } : state.hostedConsoleDraft.trim();
  if ((!isHostedTarget() && !isControllableParty()) || state.hostedBusy || (!choice && (state.hostedCommandPick !== "__advanced" || !command)) || (choice?.input && !state.hostedCommandArgument.trim()) || !window.playbound?.hostedServerConsole) return;
  state.hostedBusy = true;
  state.error = null;
  render();
  try {
    const result = await window.playbound.hostedServerConsole(state.partyId, command);
    if (result?.error) state.error = result.error;
    else {
      state.hostedConsoleLines = [...state.hostedConsoleLines.slice(-7), `> ${choice ? choice.label : command}`, String(result?.output || "Command sent.")];
      state.hostedConsoleDraft = "";
      state.hostedCommandArgument = "";
    }
  } catch (error) {
    state.error = error.message || "Console command failed";
  } finally {
    state.hostedBusy = false;
    render();
  }
}

function renderMapControls() {
  const maps = state.maps;
  if (!maps || maps.error || !Array.isArray(maps.options) || (!maps.options.length && !maps.freeText)) return "";
  const pick = maps.freeText ? state.mapPick || maps.current || "" : maps.options.some((o) => o.value === state.mapPick) ? state.mapPick : maps.options[0].value;
  const label = (value) => maps.options.find((o) => o.value === value)?.label || value;
  const rotation = state.mapRotationDraft ?? maps.rotation ?? [];
  const choices = maps.options.map((o) => `<option value="${escapeHtml(o.value)}" ${pick === o.value ? "selected" : ""}>${escapeHtml(o.label)}</option>`).join("");
  const rotationHtml = maps.canRotate ? `<p class="guide-section">Map rotation</p>
    ${rotation.length ? rotation.map((value, index) => `<div class="binding"><span>${index + 1}. ${escapeHtml(label(value))}</span>
      <span><button class="tab" data-map-up="${index}" ${index === 0 ? "disabled" : ""}>↑</button>
      <button class="tab" data-map-down="${index}" ${index === rotation.length - 1 ? "disabled" : ""}>↓</button>
      <button class="tab" data-map-remove="${index}">Remove</button></span></div>`).join("") : `<p class="note">No custom rotation.</p>`}
    <button class="apply" id="map-add" ${rotation.length >= 30 ? "disabled" : ""}>Add ${escapeHtml(label(pick))}</button>
    <button class="apply" id="map-save" ${state.mapRotationDraft === null || state.mapBusy ? "disabled" : ""}>Save rotation</button>` : "";
  return `<p class="guide-section">Maps</p>
    <p class="note">${maps.mode === "restart" || !maps.running ? "Starting map" : "Current map"}: <strong>${escapeHtml(maps.current ? label(maps.current) : maps.running ? "Unknown" : "Server offline")}</strong></p>
    ${state.data.canEdit ? `<label class="row"><span>${maps.freeText ? "Installed map name" : "Choose map"}</span>${maps.freeText ? `<input type="text" id="map-pick" value="${escapeHtml(pick)}" maxlength="64">` : `<select id="map-pick">${choices}</select>`}</label>
      ${maps.freeText ? `<p class="note">Enter a map name installed on this server. An unknown map may prevent it from starting.</p>` : ""}
      ${maps.mode === "restart" && maps.running ? `<p class="note warn">Changing maps restarts the server and disconnects everyone.</p>` : ""}
      <button class="apply" id="map-change" ${state.mapBusy || !pick || (maps.mode === "live" && !maps.running) ? "disabled" : ""}>${maps.mode === "restart" ? maps.running ? "Change & restart" : "Save starting map" : "Change now"}</button>
      ${maps.canNext ? `<button class="apply" id="map-next" ${state.mapBusy || !maps.running ? "disabled" : ""}>Play next</button>` : ""}
      ${rotationHtml}` : ""}`;
}

function wireMapControls() {
  const maps = state.maps;
  if (!maps || maps.error) return;
  root.querySelector("#map-pick")?.addEventListener(maps.freeText ? "input" : "change", (event) => {
    state.mapPick = event.target.value;
    if (!maps.freeText) render();
    else {
      const button = root.querySelector("#map-change");
      if (button) button.disabled = !state.mapPick.trim() || state.mapBusy;
    }
  });
  root.querySelector("#map-change")?.addEventListener("click", () => void runMapAction({ action: "change", map: state.mapPick || maps.current || maps.options[0]?.value }));
  root.querySelector("#map-next")?.addEventListener("click", () => void runMapAction({ action: "next", map: state.mapPick || maps.options[0]?.value }));
  root.querySelector("#map-add")?.addEventListener("click", () => {
    state.mapRotationDraft = [...(state.mapRotationDraft ?? maps.rotation ?? []), state.mapPick || maps.options[0]?.value];
    render();
  });
  root.querySelectorAll("[data-map-up], [data-map-down], [data-map-remove]").forEach((button) => {
    button.addEventListener("click", () => {
      const rotation = [...(state.mapRotationDraft ?? maps.rotation ?? [])];
      const index = Number(button.dataset.mapUp ?? button.dataset.mapDown ?? button.dataset.mapRemove);
      if (button.dataset.mapRemove !== undefined) rotation.splice(index, 1);
      else {
        const other = button.dataset.mapUp !== undefined ? index - 1 : index + 1;
        [rotation[index], rotation[other]] = [rotation[other], rotation[index]];
      }
      state.mapRotationDraft = rotation;
      render();
    });
  });
  root.querySelector("#map-save")?.addEventListener("click", () => void runMapAction({ action: "rotation", maps: state.mapRotationDraft ?? [] }));
}

async function runMapAction(action) {
  if (!state.partyId || state.mapBusy || !window.playbound?.serverMapAction) return;
  state.mapBusy = true;
  state.error = null;
  render();
  try {
    const result = await window.playbound.serverMapAction(state.partyId, action);
    if (!result || result.error) throw new Error(result?.error || "Could not change the map");
    state.mapRotationDraft = null;
    state.maps = await window.playbound.getServerMaps(state.partyId);
    state.notice = action.action === "rotation" ? "Rotation saved." : action.action === "next" ? "Next map set." : state.maps?.mode === "restart" ? "Starting map saved. The server is restarting if it was online." : "Map changed.";
  } catch (error) { state.error = error.message || "Could not change the map"; }
  finally { state.mapBusy = false; render(); }
}

/** One decimal is plenty for a slider readout; more just looks noisy. */
function fmt1(n) {
  return Number(n).toFixed(1);
}

function sliderRow({ id, label, value, min, max, step }) {
  return `<label class="row slider-row" for="${id}">
    <span>${escapeHtml(label)}<span class="slider-value" id="${id}-value">${fmt1(value)}</span></span>
    <input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}" />
  </label>`;
}

/** The running game's bindings and, in a PlayBound Controls session, its live tuning. */
function activeControlsHtml() {
  const info = state.controls;
  const g = state.guide;
  const bindings = guideControlsHtml(g, { hideHeader: true });
  if (!info || (state.guideScheme && state.guideScheme !== "controller")) return bindings ? `<p class="guide-section">Controls</p>${bindings}` : "";
  const s = info.settings;
  const renderBindings = rows => (rows || []).map(binding => `<p><strong>${escapeHtml(String(binding.input || "").replace(/_/g, " "))}</strong> — ${escapeHtml(binding.action)}${binding.output ? ` (${escapeHtml(binding.output)})` : ""}</p>`).join("");
  return `
    <p class="guide-section">Controls</p>
    <p class="note"><strong>${escapeHtml(info.profileName)}</strong>${
      info.gameTitle ? ` — ${escapeHtml(info.gameTitle)}` : ""
    }</p>
    ${g?.controls?.schemes?.some(s => s.scheme !== "controller") ? `<div class="scheme-tabs"><button class="tab active" data-scheme="controller">Controller</button>${g.controls.schemes.filter(s => s.scheme !== "controller").map(s => `<button class="tab" data-scheme="${escapeHtml(s.scheme)}">${escapeHtml(PICK_SCHEME_LABELS[s.scheme] || s.scheme)}</button>`).join("")}</div>` : ""}
    ${sliderRow({ id: "cs-sensitivity", label: "Look sensitivity", value: s.sensitivity, min: 0.1, max: 5, step: 0.05 })}
    <label class="row toggle" for="cs-invert-y"><span>Invert Y</span>
      <input type="checkbox" id="cs-invert-y" ${s.invertY ? "checked" : ""} />
    </label>
    <p class="hint">Changes apply instantly — no need to alt-tab.</p>
    ${info.notes ? `<p class="note">${escapeHtml(info.notes)}</p>` : ""}
    <details class="note" open><summary>View controls</summary>
      ${renderBindings(info.bindings) || "No button bindings are listed."}
    </details>
    ${(info.contexts || []).map(context => `<details class="note"><summary>${escapeHtml(context.name)} — hold ${escapeHtml(context.trigger)}</summary>${renderBindings(context.bindings)}</details>`).join("")}`;
}

function wireActiveControls() {
  const sensitivity = document.getElementById("cs-sensitivity");
  const sensitivityValue = document.getElementById("cs-sensitivity-value");
  sensitivity?.addEventListener("input", () => {
    const value = Number(sensitivity.value);
    if (sensitivityValue) sensitivityValue.textContent = fmt1(value);
    void updateControlsSettings({ sensitivity: value });
  });
  const invertY = document.getElementById("cs-invert-y");
  invertY?.addEventListener("change", () => {
    void updateControlsSettings({ invertY: invertY.checked });
  });
}

/**
 * Push a live setting change to the running Input Engine. Updates local
 * state from the (possibly clamped) settings the main process actually
 * applied, rather than assuming the raw slider value stuck — the session may
 * have ended between the slider event and this call resolving.
 */
async function updateControlsSettings(partial) {
  if (!window.playbound?.updatePlayBoundControlsSettings) return;
  const settings = await window.playbound.updatePlayBoundControlsSettings(partial);
  if (settings && state.controls) state.controls = { ...state.controls, settings };
}

function kbdHtml(input) {
  return String(input || "")
    .split(" / ")
    .map((combo) =>
      combo
        .split(/\s*\+\s*/)
        .map((k) => `<kbd>${escapeHtml(k)}</kbd>`)
        .join("+")
    )
    .join(" or ");
}

function stepsHtml(steps) {
  const items = (Array.isArray(steps) ? steps : [])
    .map((s) => {
      const text = typeof s === "string" ? s : s?.text || "";
      const cmd = typeof s === "object" && s ? s.command : null;
      return text || cmd
        ? `<li>${escapeHtml(text)}${cmd ? ` <code>${escapeHtml(cmd)}</code>` : ""}</li>`
        : "";
    })
    .join("");
  return items ? `<ol class="guide-steps">${items}</ol>` : "";
}

function guideControlsHtml(g, { hideHeader = false } = {}) {
  const schemes = Array.isArray(g?.controls?.schemes)
    ? g.controls.schemes.filter((s) => s && (s.bindings?.length || s.notes || s.supported === false))
    : [];
  if (state.controls && g === state.guide && !schemes.some(s => s.scheme === "controller")) {
    schemes.push({ scheme: "controller", bindings: [] });
  }
  const mode = state.guideScheme || g?.inputMode || "keyboard";
  const current = schemes.find(s => s.scheme === (mode === "phone" ? "controller" : mode))
    || schemes.find(s => s.supported !== false) || schemes[0];
  if (!current) {
    return g?.controls?.notes
      ? `${hideHeader ? "" : '<p class="guide-section">Controls</p>'}<p class="note">${escapeHtml(g.controls.notes)}</p>`
      : "";
  }

  const labels = g?.schemeLabels || PICK_SCHEME_LABELS;
  const order = Array.isArray(g?.groupOrder) ? g.groupOrder : [];
  const groups = new Map();
  for (const b of current.bindings || []) {
    const name = b.group || "Other";
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(b);
  }
  const names = [
    ...order.filter((n) => groups.has(n)),
    ...[...groups.keys()].filter((n) => !order.includes(n)),
  ];
  const body =
    current.supported === false
      ? `<p class="note">${escapeHtml(g.title || "This game")} does not support this input method.</p>`
      : names
          .map(
            (n) =>
              `<p class="guide-section">${escapeHtml(n)}</p>` +
              groups
                .get(n)
                .map(
                  (b) =>
                    `<div class="binding"><span>${escapeHtml(b.action)}${
                      b.note ? ` <span class="help">${escapeHtml(b.note)}</span>` : ""
                    }</span><span>${kbdHtml(b.input)}</span></div>`
                )
                .join("")
          )
          .join("");
  const tabs =
    schemes.length > 1
      ? `<div class="scheme-tabs">${schemes
          .map(
            (s) =>
              `<button class="tab ${s === current ? "active" : ""}" data-scheme="${escapeHtml(
                s.scheme
              )}">${escapeHtml(labels[s.scheme] || s.scheme)}</button>`
          )
          .join("")}</div>`
      : "";
  const header = hideHeader ? "" : `<p class="guide-section">Controls</p>`;
  return `${header}${tabs}${body}${
    current.notes ? `<p class="note">${escapeHtml(current.notes)}</p>` : ""
  }${g?.controls?.notes ? `<p class="note">${escapeHtml(g.controls.notes)}</p>` : ""}`;
}

/*
 * Look up any game from the Game and Server tabs. The catalog and library are
 * read when the overlay opens; choosing a game reads only that game's details.
 */
const picker = { serverGames: [], catalog: [], library: [], gameQuery: "", serverQuery: "", game: null, server: null, error: null };
const PICK_SCHEME_LABELS = { keyboard: "Mouse & Keyboard", controller: "Controller", wheel: "Wheel & pedals", flightstick: "Flightstick", touch: "Touch" };

async function loadPicker() {
  if (!window.playbound?.getCatalog || !window.playbound?.getInstalled) return;
  try {
    const [catalog, library, index] = await Promise.all([
      window.playbound.getCatalog(), window.playbound.getInstalled(),
      window.playbound.getServerIndex?.().catch(() => null),
    ]);
    picker.serverGames = (index?.games || []).filter(game => game.supported && game.title);
    picker.catalog = Array.isArray(catalog) ? catalog : [];
    picker.catalogBySlug = new Map(picker.catalog.map(game => [game.slug, game]));
    const bySlug = new Map((Array.isArray(library) ? library : []).map(game =>
      [game.slug, { ...game, playable: !game.pending || Boolean(game.exe || game.installedEditions?.some(e => e.exe)) }]));
    picker.libraryBySlug = bySlug;
    const sorted = () => [...bySlug.values()].sort((a, b) => String(a.title).localeCompare(String(b.title)));
    picker.library = sorted();
    if (["game", "library"].includes(state.activeTab)) renderAfterRefresh();
    const cloud = await window.playbound.getCloudLibrary?.();
    for (const { gameSlug, title, coverImage } of cloud?.entries || []) {
      if (!gameSlug || bySlug.has(gameSlug)) continue;
      bySlug.set(gameSlug, {
        slug: gameSlug, coverImage, playable: false,
        title: picker.catalogBySlug.get(gameSlug)?.title || title || gameSlug.replace(/-/g, " "),
      });
    }
    picker.library = sorted();
  } catch { return; }
  if (["game", "library", "server"].includes(state.activeTab)) renderAfterRefresh();
}
function renderAfterRefresh() {
  // Update results without disturbing a search already in progress.
  if (state.activeTab === "library" && document.activeElement?.id === "library-search") {
    refreshLibraryRows();
    return;
  }
  // A late context or catalog response must not replace an open dropdown.
  if (!root.querySelector(".premium-select.open") && !document.activeElement?.dataset?.picker) render();
}

function pickerHtml(kind, label, value) {
  const games = kind === "server" ? picker.serverGames : picker.catalog;
  const options = games.filter(game => game.title).map(game =>
    `<option value="${escapeHtml(game.title)}"${game.title === value ? " selected" : ""}>${escapeHtml(game.title)}</option>`).join("");
  return `<div class="picker">
    <label class="guide-section" for="${kind}-pick">${escapeHtml(label)}</label>
    <select id="${kind}-pick" data-picker="${kind}"><option value="">Choose a game…</option>${options}</select>
  </div>`;
}

function wirePicker(kind, choose) {
  const input = document.getElementById(`${kind}-pick`);
  input?.addEventListener("change", () => {
    const games = kind === "server" ? picker.serverGames : picker.catalog;
    const game = games.find(entry => entry.title === input.value);
    if (game) void choose(game);
    else {
      if (kind === "game") resetGamePicker();
      picker[kind] = null;
      picker[kind + "Query"] = "";
      render();
    }
  });
}

function libraryHtml() {
  const q = (picker.libraryQuery || "").trim().toLowerCase();
  const games = picker.library.filter((g) => !q || String(g.title || "").toLowerCase().includes(q));
  if (!games.length) return q ? `<p class="note">No matching library games.</p>` : `<p class="note">Your saved and installed games appear here.</p>`;
  return games
    .map((g) => `<div class="binding">
      <div class="pb-mini-cover" aria-hidden="true" data-cover="${escapeHtml(g.slug)}">${escapeHtml(g.title?.[0] || "?")}</div>
      <span>${escapeHtml(g.title)}</span>
      <button class="tab" ${g.playable ? "data-play" : "data-game-details"}="${escapeHtml(g.slug)}">${g.playable ? "Play" : "Details"}</button>
    </div>`)
    .join("");
}

async function launchFromOverlay(slug) {
  picker.error = null;
  try {
    await window.playbound.play(slug);
    void window.playbound.hideOverlay();
  } catch (err) {
    picker.error = err?.message || "Could not launch that game.";
    render();
  }
}

async function paintLibraryArt() {
  const thumbs = root.querySelectorAll("#pick-library [data-cover]");
  if (!thumbs.length) return;
  const games = Array.from(thumbs, thumb => picker.libraryBySlug.get(thumb.dataset.cover));
  const { recentArt, resetCoverLoader } = await import("./libraryArt.js");
  const paint = await recentArt(games);
  if (!thumbs[0].isConnected) return; // The search or active tab changed.
  resetCoverLoader();
  thumbs.forEach((thumb, index) => paint(thumb, games[index], picker.catalogBySlug.get(thumb.dataset.cover)));
}

function refreshLibraryRows() {
  const list = document.getElementById("pick-library");
  if (!list) return;
  list.innerHTML = libraryHtml();
  wirePlayButtons();
}

function wirePlayButtons() {
  void paintLibraryArt().catch(error => console.warn("Library artwork unavailable", error));
  root.querySelectorAll("[data-game-details]").forEach(btn => {
    btn.addEventListener("click", async () => {
      await window.playbound.showMainWindow({ navigate: { view: "gameDetail", slug: btn.dataset.gameDetails } });
      await window.playbound.hideOverlay();
    });
  });
  root.querySelectorAll("[data-play]").forEach((btn) => {
    btn.addEventListener("click", () => void launchFromOverlay(btn.dataset.play));
  });
}

let selection = 0;
function resetGamePicker() {
  selection++;
  picker.game = null;
  picker.gameQuery = "";
  state.guideScheme = null;
}

async function chooseGame(game) {
  resetGamePicker();
  if (game.slug === state.guide?.slug) return render();
  const request = selection;
  picker.gameQuery = game.title;
  state.guideScheme = null;
  let controls = null;
  try { controls = await window.playbound.getGameControls?.(game.slug); } catch { /* shown as none */ }
  if (request !== selection) return;
  picker.game = { slug: game.slug, title: game.title, controls, schemeLabels: PICK_SCHEME_LABELS, groupOrder: [] };
  render();
}

function pickedGameHtml() {
  const g = picker.game;
  if (!g) return "";
  return `<p class="guide-section">${escapeHtml(g.title)}</p>${guideControlsHtml(g, { hideHeader: true }) || `<p class="note">No controls listed for this game.</p>`}
  <button class="tab" id="pick-clear">${state.guide ? "Back to current game" : "Clear"}</button>`;
}

function wireGamePicker() {
  wirePicker("game", chooseGame);
  document.getElementById("library-search")?.addEventListener("input", event => {
    picker.libraryQuery = event.target.value;
    refreshLibraryRows();
  });
  wirePlayButtons();
  document.getElementById("pick-clear")?.addEventListener("click", () => {
    resetGamePicker();
    render();
  });
  root.querySelectorAll("[data-scheme]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.guideScheme = btn.dataset.scheme;
      render();
    });
  });
}

const APPLY_LABELS = { live: "Applies live", "next-round": "Next round", restart: "Needs a restart" };

async function chooseServerGame(game) {
  picker.serverQuery = game.title;
  let info;
  try { info = await window.playbound.getServerControlInfo(game.slug); }
  catch (err) { info = { error: err?.message }; }
  picker.server = { title: game.title, info };
  render();
}

function renderServerLookup() {
  const { title, info } = picker.server;
  const body = info?.error
    ? `<p class="note warn">${escapeHtml(info.error)}</p>`
    : !info?.supported
      ? `<p class="note">PlayBound has no server controls listed for ${escapeHtml(title)}.</p>`
      : `${(info.settings || []).map((s) => `<div class="binding"><span>${escapeHtml(s.label)}${s.help ? ` <span class="help">${escapeHtml(s.help)}</span>` : ""}</span><span class="help">${escapeHtml(APPLY_LABELS[s.apply] || s.apply)}</span></div>`).join("")}
         ${info.liveConsole ? `<p class="note">Includes a live server console.</p>` : ""}
         ${info.mapCount ? `<p class="note">${escapeHtml(info.mapCount)} maps to switch between.</p>` : ""}
         ${(info.unavailable || []).map((u) => `<p class="note"><strong>${escapeHtml(u.label)}:</strong> ${escapeHtml(u.reason)}</p>`).join("")}`;
  root.innerHTML = `${pickerHtml("server", "See a game's server controls", picker.serverQuery)}
    <p class="guide-section">${escapeHtml(title)}</p>${body}
    <button class="tab" id="server-pick-back">${state.partyId ? "Back to your server" : "Clear"}</button>`;
  wirePicker("server", chooseServerGame);
  document.getElementById("server-pick-back")?.addEventListener("click", () => {
    picker.server = null;
    picker.serverQuery = "";
    render();
  });
}

function renderLibraryTab() {
  root.innerHTML = `${picker.error ? `<p class="note warn">${escapeHtml(picker.error)}</p>` : ""}
    <p class="guide-section">Your library</p><input id="library-search" data-picker="library" aria-label="Search your library" placeholder="Search your library…" value="${escapeHtml(picker.libraryQuery || "")}"><div id="pick-library">${libraryHtml()}</div>`;
  wireGamePicker();
}

function renderGameTab() {
  const g = state.guide;
  const top = pickerHtml("game", g ? "Switch game" : "Look up a game's controls", picker.gameQuery || g?.title);
  if (picker.game) {
    root.innerHTML = `${top}${pickedGameHtml()}<p class="hint">Esc to close</p>`;
    wireGamePicker();
    return;
  }
  if (!g) {
    root.innerHTML = `${top}${state.controls ? activeControlsHtml() : `<p class="note">Launch a game from PlayBound to see its controls and tips here.</p>`}
      <p class="hint">Esc to close</p>`;
    wireGamePicker();
    wireActiveControls();
    return;
  }

  const firstPlay = (Array.isArray(g.firstPlaySteps) ? g.firstPlaySteps : []).filter((s) => {
    const text = String(typeof s === "string" ? s : s?.text || "").toLowerCase();
    return (
      !text.includes("escape on the host") &&
      !text.includes("leave the game") &&
      !text.includes("leave the match")
    );
  });
  const connectSteps = Array.isArray(g.multiplayerGamingSteps) ? g.multiplayerGamingSteps : [];

  root.innerHTML = `
    <p class="guide-section">${escapeHtml(g.title)}</p>
    ${activeControlsHtml()}
    ${top}
    ${
      g.slowSeconds
        ? `<p class="note warn">${escapeHtml(g.title)} can take up to ${escapeHtml(
            g.slowSeconds
          )} seconds to load and may show "Not Responding" meanwhile. That is normal.</p>`
        : ""
    }
    <p class="guide-section">Leaving the game</p>
    <p class="note">${escapeHtml(
      g.howToQuit || "Press Escape to leave the game or exit to the menu (Alt+F4 also works)."
    )}</p>
    ${
      g.address
        ? `<p class="guide-section">Party server</p>
           <div class="binding"><code>${escapeHtml(g.address)}</code><button class="tab" id="guide-copy">Copy</button></div>`
        : ""
    }
    ${connectSteps.length ? `<p class="guide-section">Connecting in game</p>${stepsHtml(connectSteps)}` : ""}
    ${firstPlay.length ? `<p class="guide-section">Quick tips</p>${stepsHtml(firstPlay)}` : ""}
    <p class="hint">Esc to close</p>
  `;

  wireGamePicker();
  wireActiveControls();
  const copy = document.getElementById("guide-copy");
  copy?.addEventListener("click", async () => {
    if (!window.playbound?.clipboardWrite) return;
    await window.playbound.clipboardWrite(g.address);
    copy.textContent = "Copied";
  });
}

/*
 * Play together keeps its own state, so it stays mounted in one element and
 * survives this page's other tabs and its repaints. Loaded on first use: most
 * Ctrl+P opens during a game never come here.
 */
let friendsPanel = null;
let friendsHost = null;
// A hidden window still reports itself as visible, so it is told when it is hidden.
let overlayShowing = true;
async function refreshFriends() {
  if (friendsHost) {
    friendsPanel?.refresh();
    return render();
  }
  friendsHost = document.createElement("div");
  render();
  const { mountPlayTogether } = await import("./playTogether.js");
  friendsPanel = mountPlayTogether(friendsHost, {
    isShowing: () => overlayShowing,
    onManageServer: {
      available: () => Boolean(state.partyId),
      open: () => { state.activeTab = "server"; render(); },
    },
  });
}

function renderFriendsTab() {
  if (!friendsHost) return void refreshFriends();
  root.replaceChildren(friendsHost);
}

let leaveCenter;
// Back returns to the exact place that opened Control Center. A controller
// shortcut from a running game has no originating tab, so it dismisses the overlay.
let centerOrigin;
function returnFromCenter() {
  const origin = centerOrigin;
  if (!origin) return void window.playbound.hideOverlay();
  selectTab(origin.tab);
  const target = origin.focus?.isConnected ? origin.focus : origin.id && document.getElementById(origin.id);
  if (target && root.contains(target)) {
    target.focus({preventScroll:true});
    if(origin.selection && target.setSelectionRange) target.setSelectionRange(...origin.selection);
  }
  root.scrollTop = origin.scroll;
}
function closeCenter() {
  if (!leaveCenter) return;
  leaveCenter();
  leaveCenter = null;
  centerOrigin = null;
  root.scrollTop = 0;
}
function selectTab(tab) {
  if (state.activeTab !== "center" && tab === "center") {
    const focus = document.activeElement;
    centerOrigin = {
      tab: state.activeTab, scroll: root.scrollTop, focus, id: focus?.id,
      selection: typeof focus?.selectionStart === "number" ? [focus.selectionStart,focus.selectionEnd] : null,
    };
  }
  state.tabInitialized = true;
  state.activeTab = tab;
  if (tab === "friends") void refreshFriends();
  else render();
  tabsEl.querySelector?.('[data-tab="' + (tab === "server" ? "friends" : tab) + '"]')?.focus();
}

function renderTabs() {
  // Party and catalog responses may land between pointerdown and click.
  // Keep the same tab buttons mounted so clicks and keyboard focus survive.
  if (tabsEl.firstElementChild) {
    for (const btn of tabsEl.querySelectorAll("[data-tab]")) {
      const active = btn.dataset.tab === (state.activeTab === "server" ? "friends" : state.activeTab);
      btn.classList.toggle("active", active);
      if (active) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    }
    return;
  }
  tabsEl.innerHTML = `
    <button class="tab ${["friends", "server"].includes(state.activeTab) ? "active" : ""}" data-tab="friends">${navIconSvg("friends")}Play</button>
    <button class="tab ${state.activeTab === "game" ? "active" : ""}" data-tab="game">${navIconSvg("games")}Games</button>
    <button class="tab ${state.activeTab === "library" ? "active" : ""}" data-tab="library">${navIconSvg("library")}Library</button>
    <button class="tab ${state.activeTab === "center" ? "active" : ""}" type="button" data-tab="center" title="Control Center (F9)">${navIconSvg("settings")}<span>Control Center</span></button>
  `;
  tabsEl.querySelectorAll("[data-tab]").forEach((btn) => {
    if (btn.classList?.contains("active")) btn.setAttribute("aria-current","page");
    btn.addEventListener("click", () => selectTab(btn.dataset.tab));
  });
}

function render() {
  // A late catalog or party refresh must not rebuild the controls, reset
  // focus, or start a second metrics poll.
  if (state.activeTab === "center" && (leaveCenter || !overlayShowing)) return;
  closeCenter();
  renderTabs();
  if (state.activeTab === "center") {
    leaveCenter = mountControlCenter(root, returnFromCenter);
    return;
  }
  if (state.activeTab === "game") renderGameTab();
  else if (state.activeTab === "library") renderLibraryTab();
  else if (state.activeTab === "friends") renderFriendsTab();
  else if (picker.server) renderServerLookup();
  else {
    renderServerTab();
    // The RVGL lobby repaints itself on a timer, which would wipe the field.
    if (!state.rvglEnabled && root.insertAdjacentHTML) {
      root.insertAdjacentHTML("afterbegin", pickerHtml("server", "See a game's server controls", picker.serverQuery));
      wirePicker("server", chooseServerGame);
    }
  }
}

/** A PlayBound Dedicated server rather than a party's: party-only tools (TES3MP) do not apply. */
const isHostedTarget = () => String(state.partyId || "").startsWith("hosted:");
const isControllableParty = () => !isHostedTarget() && state.data?.supported === true && state.data?.controlKind === "vps-agent" && state.data?.capabilities?.console === true;

async function loadTes3mpClaim() {
  if (!state.partyId || !window.playbound?.getTes3mpClaimAdmin) {
    state.tes3mp = null;
    return;
  }
  if (state.data?.gameSlug !== "morrowind" || state.data?.phase === "pre-launch") {
    state.tes3mp = null;
    return;
  }
  const tes3mp = await window.playbound.getTes3mpClaimAdmin(state.partyId);
  state.tes3mp = tes3mp?.error && !tes3mp.accounts ? { accounts: [], error: tes3mp.error } : tes3mp;
  if (!state.tes3mpAccount && Array.isArray(tes3mp?.accounts) && tes3mp.accounts.length === 1) {
    state.tes3mpAccount = tes3mp.accounts[0].accountName;
  }
}

async function claimTes3mp() {
  if (!state.partyId || state.tes3mpBusy) return;
  state.tes3mpBusy = true;
  state.error = null;
  state.notice = null;
  render();
  const accountName =
    state.tes3mpAccount ||
    (state.tes3mp?.accounts?.length === 1 ? state.tes3mp.accounts[0].accountName : "");
  const result = await window.playbound.claimTes3mpAdmin(state.partyId, accountName || null);
  state.tes3mpBusy = false;
  if (!result || result.error) {
    state.error = result?.error || "Could not claim admin";
    if (Array.isArray(result?.accounts)) state.tes3mp = { ...state.tes3mp, accounts: result.accounts };
  } else {
    state.notice = `TES3MP admin linked to ${result.accountName || "your account"}. Move once in-game if commands are not live yet.`;
    state.tes3mp = {
      ...(state.tes3mp || {}),
      accounts: result.accounts || state.tes3mp?.accounts || [],
      adminAccount: result.adminAccount || result.accountName,
    };
  }
  render();
}

async function setTes3mpHour() {
  if (!state.partyId || state.tes3mpHourBusy || !window.playbound?.setTes3mpHour) return;
  state.tes3mpHourBusy = true;
  state.error = null;
  state.notice = null;
  render();
  const result = await window.playbound.setTes3mpHour(state.partyId, Number(state.tes3mpHour));
  state.tes3mpHourBusy = false;
  if (!result || result.error) {
    state.error = result?.error || "Could not set hour";
  } else {
    state.notice = `Time of day set to hour ${result.hour}. Move once in-game if it has not updated yet.`;
  }
  render();
}

let loadId = 0;
async function load() {
  const request = ++loadId;
  /*
   * A window whose preload failed to load would otherwise sit on "Loading…"
   * forever, over a game, with no way to tell that from a slow request.
   */
  if (!window.playbound?.getOverlayContext) {
    state.data = { error: "The overlay could not reach PlayBound. Restart the launcher." };
    render();
    return;
  }
  void loadPicker();
  const local = await window.playbound.getLocalOverlayContext?.().catch(() => null);
  if (request !== loadId) return;
  if (local) {
    state.controls = local.controls;
    state.guide = local.guide;
    subject.textContent = local.guide?.title || "";
    if (state.activeTab === "game") renderAfterRefresh();
  }
  const context = await window.playbound.getOverlayContext();
  if (request !== loadId) return;
  const party = context?.party || null;
  if (state.partyId !== (party?.id || null)) {
    state.localDiagnostics = null;
    state.hostedLogs = null;
    state.hostedLogsBusy = false;
  }
  state.partyId = party?.id || null;
  state.rvglEnabled = Boolean(party?.rvglLobby);
  if (!state.rvglEnabled) {
    state.rvglImage = null;
    state.rvglError = null;
  }
  state.controls = context?.controls || local?.controls || null;
  state.guide = context?.guide || local?.guide || null;
  subject.textContent =
    state.guide?.title || state.controls?.gameTitle || party?.gameTitle || party?.gameSlug || "";
  if (state.activeTab === "friends") friendsPanel?.refresh();

  // Pick a sensible default tab once, the first time context is known —
  // never on a later reload, so switching tabs mid-session sticks. The Game
  // guide is the general answer; otherwise land on whichever tab has something.
  if (!state.tabInitialized) {
    state.tabInitialized = true;
    state.activeTab = state.guide
      ? "game"
      : state.partyId && !state.controls
        ? "server"
        : "game";
  }

  if (!state.partyId) {
    state.data = {
      error: context?.reason
        ? `Open the overlay from a game — ${context.reason}.`
        : "No party is open, and none of your PlayBound servers is running this game.",
    };
    renderAfterRefresh();
    return;
  }

  const data = await window.playbound.getServerSettings(state.partyId);
  if (request !== loadId) return;
  state.data = data || { error: "Could not reach PlayBound" };
  state.hostedPlayers = (isHostedTarget() || isControllableParty()) && data?.capabilities?.players && data?.status?.status === "running" && window.playbound.getHostedServerPlayers
    ? await window.playbound.getHostedServerPlayers(state.partyId)
    : null;
  state.maps = data?.maps && window.playbound.getServerMaps ? await window.playbound.getServerMaps(state.partyId) : null;
  if (state.maps?.freeText) state.mapPick = state.maps.current || "";
  else if (!state.maps?.options?.some((option) => option.value === state.mapPick)) state.mapPick = state.maps?.options?.[0]?.value || "";
  state.mapRotationDraft = null;
  state.draft = data?.supported ? { ...data.values } : {};
  state.error = null;
  renderAfterRefresh();
  if (data?.supported && !isHostedTarget()) {
    await loadTes3mpClaim();
    renderAfterRefresh();
  }
}

async function apply() {
  const changed = changedKeys();
  if (!changed.length) return;
  state.busy = true;
  state.error = null;
  state.notice = null;
  render();

  const settings = {};
  for (const key of changed) settings[key] = state.draft[key];
  try {
    const result = await window.playbound.applyServerSettings(state.partyId, settings);

    if (!result || result.error) {
      state.error = result?.error || "Could not change the server";
    } else {
      if (result.rejected?.length) {
        state.error = result.rejected.map((r) => `${r.key}: ${r.reason}`).join(", ");
      }
      if (result.status?.status === "failed") {
        state.error = result.status.error || "The server did not come back up";
      } else if (result.outcome === "planned") {
        state.notice = "Saved. The server starts with these.";
      } else if (result.outcome === "restarted") {
        state.notice = "Server restarted with the new settings.";
      } else if (result.outcome === "applied-live") {
        state.notice = "Applied. Nobody was disconnected.";
      } else if (result.outcome === "queued") {
        state.notice = "Queued for the host launcher. Applying this restarts the dedicated server and disconnects its players.";
      }
    }
    const applyError = state.error;
    const notice = state.notice;
    await load();
    state.error = applyError;
    state.notice = notice;
  } catch (error) { state.error = error.message || "Could not change the server"; }
  finally { state.busy = false; render(); }
}

document.getElementById("close").addEventListener("click", () => {
  void window.playbound?.hideOverlay();
});

/*
 * Escape closes, because the overlay is over a game someone is playing and the
 * fastest way out has to be the one every other overlay already taught them.
 */
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !document.querySelector("dialog.xp[open]")) void window.playbound?.hideOverlay();
});

// Re-read on each open rather than polling: a hidden overlay asking the server
// what the map is every few seconds is cost with nobody watching it.
window.playbound?.onOverlayHidden?.(() => { overlayShowing = false; closeCenter(); });
if (window.playbound?.onOverlayOpened) window.playbound.onOverlayOpened(tab => {
  overlayShowing = true;
  resetGamePicker();
  state.activeTab = tab === "friends" || tab === "center" ? tab : "game";
  if(tab === "center"){
    centerOrigin=null;
    render();
    tabsEl.querySelector?.('[data-tab="center"]')?.focus();
  }
  state.tabInitialized = true;
  if (state.activeTab === "friends") void refreshFriends();
  void load();
});
document.getElementById("full-launcher")?.addEventListener("click", () => {
  void window.playbound?.setFriendSize(false);
});
void load();
