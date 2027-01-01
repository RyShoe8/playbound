/**
 * Couch Mode host UI + WebRTC answerer.
 * Phones send offers via cloud signaling; we answer and forward input to main.
 * The host bridge can run in the background (Play → phone controller) without
 * opening this view.
 */

import { escapeHtml, setProgress, setStatus, views, api } from "../shared.js";
import { mountDeviceHub } from "./devices.js";
import { CADENCE } from "../cadence.js";
import { disableGamepadBridge } from "../gamepadBridge.js";

let wired = false;
let phoneSetupPending = false;
let signalSince = 0;
let signalPollInFlight = false;
const seenSignalIds = new Set();
let pollTimer = null;
/** @type {Map<string, RTCPeerConnection>} */
const peers = new Map();
/** @type {Map<string, RTCDataChannel>} */
const channels = new Map();
/** @type {Map<string, Array<{ candidate: RTCIceCandidateInit | null, complete: boolean }>>} */
const pendingRemoteIce = new Map();

/*
 * Which offer a remote ICE candidate belongs to, by its ICE username fragment.
 *
 * A controller that restarts its peer connection (the client re-runs its
 * WebRTC setup when the host's LAN endpoints arrive) sends a second offer
 * under the same controller id. Its host candidates are gathered in
 * milliseconds and routinely reach the signal store before that offer does,
 * so routing purely by controller id attached them to the PREVIOUS
 * connection, where they are meaningless. The new connection then saw only
 * the later srflx candidate, and on a LAN whose router does not hairpin,
 * ICE sat on "checking" forever with no video.
 */
function candidateUfrag(candidate) {
  if (!candidate) return null;
  if (candidate.usernameFragment) return String(candidate.usernameFragment);
  const m = /\bufrag (\S+)/.exec(String(candidate.candidate || ""));
  return m ? m[1] : null;
}

function sdpUfrag(sdp) {
  const m = /a=ice-ufrag:(\S+)/.exec(String(sdp?.sdp || sdp || ""));
  return m ? m[1] : null;
}

/** True when this candidate can be applied to pc's current remote description. */
function candidateMatchesPeer(pc, candidate) {
  if (!pc?.remoteDescription) return false;
  const ufrag = candidateUfrag(candidate);
  return !ufrag || ufrag === sdpUfrag(pc.remoteDescription);
}
const reportedOps = new Set();
function reportOps(status, fields) {
  const key = `${lastState?.session?.sessionId || "none"}:${status}:${fields.code || fields.phase}`;
  if (reportedOps.has(key)) return;
  reportedOps.add(key);
  if (reportedOps.size > 200) reportedOps.clear();
  void pb().couchReportOps?.(status, fields)?.catch(() => {});
}
let lastState = null;
let stateRevision = 0;

function pb() {
  return window.playbound;
}

function couchViewVisible() {
  return Boolean(views.couch?.classList.contains("active"));
}

export function renderCouchView() {
  ensureWired();
  const root = views.couch;
  if (!root) return;
  mountDeviceHub(root);
  void refresh();
}

api.renderCouchView = renderCouchView;

/** Keep WebRTC answering alive while a session is active (any launcher view). */
export function ensureCouchBackground() {
  ensureWired();
  const revisionBeforeRefresh = stateRevision;
  void (async () => {
    const state = await pb().couchState();
    if (stateRevision !== revisionBeforeRefresh) return;
    lastState = state;
    if (state?.active) startSignalPoll();
    else stopSignalPoll();
  })();
}

/** Start a phone-controller session without painting the Couch page. */
export async function startCouchSessionQuiet(opts = {}) {
  ensureWired();
  // Never leave the DualSense→ViGEm mirror running into Connect — it drives
  // OpenBOR P1 and P2 from the same host stick.
  try {
    await disableGamepadBridge();
  } catch {
    /* ignore */
  }
  const existing = await pb().couchState();
  if (existing?.active) {
    lastState = existing;
    startSignalPoll();
    return existing;
  }
  let reserveHostSlot = opts.reserveHostSlot;
  let localPlayerCount = opts.localPlayerCount;
  // A solo phone is the chosen input for player one. Merely having an idle
  // physical pad connected must not push it into player two's slot.
  if (opts.solo) {
    reserveHostSlot = false;
    localPlayerCount = 0;
  } else if (reserveHostSlot == null) {
    try {
      const pads = navigator.getGamepads?.() || [];
      localPlayerCount = Array.from(pads).filter((p) => p && p.connected).length;
      reserveHostSlot = localPlayerCount > 0;
    } catch {
      reserveHostSlot = false;
    }
  }
  if (opts.solo) {
    phoneSetupPending = true;
    setStatus("Phone controller: checking what this PC needs…");
    setProgress("indeterminate");
  }
  let res;
  try {
    res = await pb().couchStart({
      hostLabel: opts.hostLabel || "PlayBound",
      maxPlayers: opts.maxPlayers,
      reserveHostSlot: Boolean(reserveHostSlot),
      localPlayerCount,
      // Passed through to hostService's session record so PlayBound Controls
      // can tell "one phone, no party" apart from a real couch party.
      solo: Boolean(opts.solo),
    });
  } finally {
    if (opts.solo) {
      phoneSetupPending = false;
      setProgress(null);
    }
  }
  if (!res?.ok) {
    setStatus(res?.error || "Failed to start phone controller", true);
    return null;
  }
  lastState = res.state;
  startSignalPoll();
  if (opts.solo) setStatus("Phone controller ready — scan the QR code to connect your phone.");
  return res.state;
}

function ensureWired() {
  if (wired) return;
  wired = true;

  pb().onCouchState?.((state) => {
    stateRevision += 1;
    lastState = state;
    if (state?.active) startSignalPoll();
    else { cleanupPeerState(); reportedOps.clear(); }
    if (couchViewVisible()) paint(state);
  });

  pb().onCouchStatus?.((payload) => {
    const msg = payload?.message;
    if (!msg) return;
    console.log("[couch-status]", msg);
    if (phoneSetupPending) setStatus(`Phone controller: ${msg}`);
    else if (couchViewVisible()) setStatus(msg);
  });

  pb().onCouchPeerSend?.((msg) => {
    const ch = channels.get(msg.controllerId);
    if (ch && ch.readyState === "open") {
      try {
        ch.send(msg.data);
      } catch {
        /* ignore */
      }
    }
  });

}

async function refresh() {
  const state = await pb().couchState();
  lastState = state;
  paint(state);
  if (state?.active) startSignalPoll();
  else stopSignalPoll();
}

/*
 * Signalling is bursty: a flurry of offer/ice while a phone connects, then
 * silence for the rest of the session. Polling flat out at the active rate
 * throughout meant ~120 requests a minute to be told nothing had happened.
 *
 * So: poll fast while messages are arriving, decay to the idle rate after
 * enough consecutive empty replies, and snap straight back the moment
 * anything shows up. The idle rate is the ceiling on how long a SECOND phone
 * waits to be noticed mid-session, which is why it stays low rather than
 * decaying further — see cadence.json.
 */
const SIGNAL_ACTIVE_MS = CADENCE.couchSignalActiveMs;
const SIGNAL_IDLE_MS = CADENCE.couchSignalIdleMs;
const SIGNAL_IDLE_AFTER = CADENCE.couchSignalIdleAfterEmptyPolls;

let emptySignalPolls = 0;
let signalPollMs = SIGNAL_ACTIVE_MS;

function scheduleSignalPoll(intervalMs) {
  if (pollTimer) window.clearInterval(pollTimer);
  signalPollMs = intervalMs;
  pollTimer = window.setInterval(() => {
    void pollSignals();
  }, intervalMs);
}

function startSignalPoll() {
  if (pollTimer) return;
  // A session always starts with a handshake pending, so begin at full rate.
  emptySignalPolls = 0;
  scheduleSignalPoll(SIGNAL_ACTIVE_MS);
  void pollSignals();
}

function stopSignalPoll() {
  if (pollTimer) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
  emptySignalPolls = 0;
  signalPollMs = SIGNAL_ACTIVE_MS;
}

async function addRemoteIceCandidate(pc, candidate, complete) {
  if (complete || candidate === null) {
    try {
      await pc.addIceCandidate(undefined);
    } catch {
      try {
        await pc.addIceCandidate({ candidate: "", sdpMid: "0", sdpMLineIndex: 0 });
      } catch {
        /* ignore */
      }
    }
    return;
  }
  if (!candidate) return;
  try {
    await pc.addIceCandidate(candidate);
  } catch {
    /* ignore trickle races */
  }
}

async function pollSignals() {
  if (signalPollInFlight) return;
  signalPollInFlight = true;
  try {
    const state = await pb().couchState?.().catch(() => null);
    if (state?.active) lastState = state;
    const session = lastState?.session;
    if (!session) return;
    // Concurrent signal posts can reach Mongo out of timestamp order. Replay
    // a short window and dedupe by ID instead of losing a late ICE candidate.
    // The server retains signaling for two minutes. After a slow/failed poll,
    // replay that whole window and dedupe by ID so an ICE candidate is not
    // lost merely because the host was offline for more than ten seconds.
    const res = await pb().couchSignalPoll(Math.max(0, signalSince - 120_000));
    const messages = (res?.messages || []).filter((m) => !seenSignalIds.has(m.id));

    if (messages.length > 0) {
      // Something is happening — go back to full rate for the rest of it.
      emptySignalPolls = 0;
      if (signalPollMs !== SIGNAL_ACTIVE_MS) scheduleSignalPoll(SIGNAL_ACTIVE_MS);
    } else {
      emptySignalPolls += 1;
      if (emptySignalPolls >= SIGNAL_IDLE_AFTER && signalPollMs !== SIGNAL_IDLE_MS) {
        scheduleSignalPoll(SIGNAL_IDLE_MS);
      }
    }

    for (const m of messages) {
      seenSignalIds.add(m.id);
      if (seenSignalIds.size > 2048) {
        const oldest = seenSignalIds.values().next().value;
        if (oldest) seenSignalIds.delete(oldest);
      }
      signalSince = Math.max(signalSince, m.timestamp || 0);
      let payload;
      try {
        payload = JSON.parse(m.payload);
      } catch {
        continue;
      }
      if (payload.kind === "offer" && payload.from && payload.sdp) {
        try {
          await answerOffer(payload.from, payload.sdp, session);
        } catch (err) {
          reportOps("failed", { phase: "answer", code: "WEBRTC_ANSWER_FAILED", message: err?.message });
          throw err;
        }
      }
      if (payload.kind === "answer" && payload.from && payload.sdp) {
        const pc = peers.get(payload.from);
        if (pc && pc.signalingState === "have-local-offer") {
          try {
            await pc.setRemoteDescription(payload.sdp);
          } catch {
            /* ignore */
          }
        }
      }
      if (payload.kind === "ice" && payload.from) {
        const pc = peers.get(payload.from);
        // A candidate for an offer not yet answered waits for that offer
        // rather than landing on the connection it is about to replace.
        if (candidateMatchesPeer(pc, payload.candidate)) {
          await addRemoteIceCandidate(pc, payload.candidate, payload.complete);
        } else {
          const pending = pendingRemoteIce.get(payload.from) || [];
          pending.push({ candidate: payload.candidate, complete: Boolean(payload.complete) });
          pendingRemoteIce.set(payload.from, pending);
        }
      }
    }
  } catch (err) {
    console.warn("[couch] signal poll failed:", err?.message || err);
    reportOps("failed", { phase: "signaling", code: "SIGNAL_POLL_FAILED", message: err?.message });
  } finally {
    signalPollInFlight = false;
  }
}

async function answerOffer(controllerId, remoteSdp, session) {
  let pc = peers.get(controllerId);
  if (pc) {
    try {
      pc.close();
    } catch {
      /* ignore */
    }
  }

  // Prefer platform-published ICE (STUN ± TURN from sessionIceServers). Fallback
  // public STUN list must stay aligned with platform/src/lib/realtime/iceServers.ts
  // defaultStunUrls() (non-VPS entries) — do not shrink this to Google-only.
  try {
    await pb().couchRefresh?.();
  } catch {
    /* ignore */
  }
  const fresh = await pb().couchState?.().catch(() => null);
  const snapSession = fresh?.session || session;
  const hostIce = snapSession?.snapshot?.hostEndpoints?.iceServers;
  const iceServers =
    Array.isArray(hostIce) && hostIce.length > 0
      ? hostIce
      : [
          { urls: "stun:stun.l.google.com:19302" },
          { urls: "stun:stun1.l.google.com:19302" },
          { urls: "stun:stun2.l.google.com:19302" },
          { urls: "stun:stun.cloudflare.com:3478" },
          { urls: "stun:global.stun.twilio.com:3478" },
        ];
  console.log(
    `[couch] ICE servers (${Array.isArray(hostIce) && hostIce.length > 0 ? "platform" : "FALLBACK STUN only"}): ` +
      iceServers.map((s) => String(s.urls).replace(/^(w+:)/, "$1")).join(", ") +
      ` · turn=${iceServers.some((s) => /^turns?:/.test(String(Array.isArray(s.urls) ? s.urls[0] : s.urls)))}`
  );
  pc = new RTCPeerConnection({ iceServers });
  peers.set(controllerId, pc);
  pc.onicecandidateerror = (ev) => {
    console.warn(`[couch] ICE candidate error ${ev.errorCode || ""} ${ev.url || ""} ${ev.errorText || ""}`);
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "connected") reportOps("connected", { phase: "webrtc", code: "PEER_CONNECTED", transport: "webrtc", connectionState: "connected" });
    if (pc.connectionState === "failed") reportOps("failed", { phase: "webrtc", code: "PEER_CONNECTION_FAILED", message: "Host peer connection failed", transport: "webrtc", connectionState: "failed", iceState: pc.iceConnectionState });
  };

  pc.ondatachannel = (ev) => {
    const dc = ev.channel;
    channels.set(controllerId, dc);
    dc.onopen = () => {
      void pb().couchRendererMessage({
        type: "transport",
        controllerId,
        transport: "webrtc",
      });
    };
    dc.onmessage = (e) => {
      if (typeof e.data !== "string") return;
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (msg && msg.v === 1) {
        void pb().couchRendererMessage({
          type: "input",
          peerId: controllerId,
          controllerId: msg.controllerId || controllerId,
          packet: msg,
        });
        return;
      }
      if (msg && msg.type) {
        void pb().couchRendererMessage({
          type: "control",
          controllerId,
          message: msg,
        });
        // Reply pong on same channel
        if (msg.type === "ping") {
          try {
            dc.send(JSON.stringify({ type: "pong", t: msg.t }));
          } catch {
            /* ignore */
          }
        }
      }
    };
  };

  pc.onicecandidate = (ev) => {
    void pb().couchSignalPost({
      recipientRole: "controller",
      senderPeerId: "host",
      payload: JSON.stringify(
        ev.candidate
          ? { kind: "ice", candidate: ev.candidate, to: controllerId }
          : { kind: "ice", complete: true, to: controllerId }
      ),
    });
  };

  await pc.setRemoteDescription(remoteSdp);
  const offerUfrag = sdpUfrag(remoteSdp);
  for (const ice of pendingRemoteIce.get(controllerId) || []) {
    // Candidates from an earlier, abandoned offer would only fail here.
    const ufrag = candidateUfrag(ice.candidate);
    if (ufrag && offerUfrag && ufrag !== offerUfrag) continue;
    await addRemoteIceCandidate(pc, ice.candidate, ice.complete);
  }
  pendingRemoteIce.delete(controllerId);

  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  await pb().couchSignalPost({
    recipientRole: "controller",
    senderPeerId: "host",
    payload: JSON.stringify({
      kind: "answer",
      sdp: answer,
      to: controllerId,
    }),
  });

}

function paint(state) {
  const root = views.couch?.querySelector("#pb-pair-phone");
  if (!root) return;

  if (!state?.active || !state.session) {
    root.innerHTML = `
      <div class="pb-kit-panel">
        <h2>Pair a phone</h2>
        <p>Use a phone as an extra controller. Start a session here, then scan the QR code or enter the code at playbound.club/c. Guests can play too.</p>
        <div class="couch-actions">
          <button type="button" class="primary" id="couch-start-btn">Start pairing</button>
        </div>
        <p class="couch-hint">Optional. Controllers are set up automatically the first time. Windows may ask once for permission.</p>
      </div>
    `;
    root.querySelector("#couch-start-btn")?.addEventListener("click", () => void startSession());
    return;
  }

  const s = state.session;
  const snap = s.snapshot || {};
  const controllers = snap.controllers || [];
  const joinUrl = s.joinUrl || "";
  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(joinUrl)}`;

  const slots = [];
  for (let i = 0; i < (snap.maxPlayers || 4); i++) {
    const c = controllers.find((x) => x.playerSlot === i);
    slots.push({ slot: i, c });
  }

  const metrics = state.metrics || [];
  const driverWarn =
    s.driverOk === false
      ? `<div class="couch-warn">${escapeHtml(
          s.driverReason ||
            "Controllers are still setting up. End the session and click Start Couch Mode again, then Allow if Windows asks."
        )}</div>`
      : "";

  root.innerHTML = `
    <div class="couch-session">
      <div class="couch-session-head">
        <div>
          <p class="couch-eyebrow">Couch Mode &middot; live</p>
          <h1>Connect Controllers</h1>
          <p class="couch-code">Code <strong>${escapeHtml(s.joinCode)}</strong></p>
        </div>
        <div class="couch-actions">
          <button type="button" class="btn-secondary" id="couch-copy-btn">Copy code</button>
          <button type="button" class="btn-secondary" id="couch-stop-btn">End session</button>
        </div>
      </div>
      ${driverWarn}
      <div class="couch-grid">
        <div class="couch-qr-panel">
          <img class="couch-qr" src="${qrSrc}" alt="Scan to join" width="220" height="220" />
          <p class="couch-url">Code ${escapeHtml(s.joinCode)}</p>
          <p class="couch-hint">Scan QR · or open playbound.club/c and enter the code</p>
        </div>
        <div class="couch-players">
          ${slots
            .map(({ slot, c }) => {
              if (!c) {
                return `<div class="couch-player empty"><div class="couch-player-title">Player ${slot + 1}</div><div class="couch-player-sub">Waiting…</div></div>`;
              }
              const pending = c.status === "pending";
              const m = metrics.find((x) => x.controllerId === c.controllerId);
              const stats = m
                ? `${escapeHtml(m.transport || "?")}${m.pingMs != null ? ` · ${m.pingMs} ms` : ""}${m.hz ? ` · ${m.hz} Hz` : ""}`
                : "";
              return `
                <div class="couch-player ${pending ? "pending" : "ready"}">
                  <div class="couch-player-title">Player ${slot + 1}</div>
                  <div class="couch-player-sub">${escapeHtml(c.deviceLabel || c.label || "Phone")}</div>
                  <div class="couch-player-meta">${pending ? "Pending approval" : "Ready"}${stats ? ` · ${stats}` : ""}</div>
                  <div class="couch-player-actions">
                    ${pending ? `<button type="button" class="btn-primary btn-sm" data-approve="${escapeHtml(c.controllerId)}">Accept</button>` : ""}
                    <button type="button" class="btn-secondary btn-sm" data-kick="${escapeHtml(c.controllerId)}">Kick</button>
                    <select data-reassign="${escapeHtml(c.controllerId)}" aria-label="Reassign player">
                      ${[0, 1, 2, 3]
                        .map(
                          (n) =>
                            `<option value="${n}" ${n === slot ? "selected" : ""}>Player ${n + 1}</option>`
                        )
                        .join("")}
                    </select>
                  </div>
                </div>`;
            })
            .join("")}
        </div>
      </div>
      <details class="couch-debug">
        <summary>Latency debug</summary>
        <pre>${escapeHtml(JSON.stringify(metrics, null, 2))}</pre>
      </details>
    </div>
  `;

  root.querySelector("#couch-stop-btn")?.addEventListener("click", () => void stopSession());
  root.querySelector("#couch-copy-btn")?.addEventListener("click", async () => {
    await pb().clipboardWrite(s.joinCode || "");
    setStatus("Copied code — phones open playbound.club/c and enter it (or scan the QR)");
  });
  root.querySelectorAll("[data-approve]").forEach((btn) => {
    btn.addEventListener("click", () =>
      void action("approve", btn.getAttribute("data-approve"))
    );
  });
  root.querySelectorAll("[data-kick]").forEach((btn) => {
    btn.addEventListener("click", () => void action("kick", btn.getAttribute("data-kick")));
  });
  root.querySelectorAll("[data-reassign]").forEach((sel) => {
    sel.addEventListener("change", () =>
      void action("reassign", sel.getAttribute("data-reassign"), Number(sel.value))
    );
  });
}

async function startSession() {
  setStatus("Setting up controllers…");
  const btn = document.getElementById("couch-start-btn");
  if (btn) btn.disabled = true;
  const state = await startCouchSessionQuiet();
  if (btn) btn.disabled = false;
  if (!state?.active) {
    setStatus("Failed to start phone controllers");
    return;
  }
  paint(state);
  setStatus("Phone controllers live — scan the QR, or open playbound.club/c and enter the code");
}

// Release the controller data channels when a phone or party session ends.
function cleanupPeerState() {
  stopSignalPoll();
  for (const pc of peers.values()) {
    try {
      pc.close();
    } catch {
      /* ignore */
    }
  }
  peers.clear();
  channels.clear();
  pendingRemoteIce.clear();
  signalSince = 0;
  seenSignalIds.clear();
}

async function stopSession() {
  cleanupPeerState();
  await pb().couchStop();
  await refresh();
  setStatus("Online session ended");
}

async function action(name, controllerId, playerSlot) {
  const res = await pb().couchControllerAction(name, controllerId, playerSlot);
  if (!res?.ok) setStatus(res?.error || "Action failed");
  else {
    lastState = res.state;
    paint(res.state);
  }
}
