/**
 * Logic for the small status-area party invite popup window.
 *
 * Appears directly above the system tray / notification status area when
 * a party invite arrives while the launcher is minimized.
 */
import { closedInvite, canJoinParty } from "./library-owned/notificationState.mjs";
import { uiIcon } from "./uiIcons.js";

let currentInvite = null;
let isDismissing = false;
let joinRetryNeeded = false;
let expiration, pending;

const card = document.getElementById("card");
const titleEl = document.getElementById("notif-title");
const detailEl = document.getElementById("notif-detail");
const badgeEl = document.getElementById("badge-text");
const avatarEl = document.getElementById("avatar-icon");
const btnJoin = document.getElementById("btn-join");
const btnDecline = document.getElementById("btn-decline");
const btnClose = document.getElementById("btn-close");
const timerFill = document.getElementById("timer-fill");

function resetTimerAnimation() {
  if (!timerFill) return;
  timerFill.classList.remove("paused");
  timerFill.style.animation = "none";
  // Trigger reflow to restart CSS animation
  void timerFill.offsetWidth;
  timerFill.style.animation = "timerCountdown 15s linear forwards";
}

function renderInvite(data) {
  if (!data) return;
  currentInvite = data;
  isDismissing = false;
  pending = null;
  clearTimeout(expiration);
  if (closedInvite(data)) return dismiss();
  const deadline = Date.parse(data.expiresAt || data.meta?.expiresAt);
  if (Number.isFinite(deadline) && deadline - Date.now() <= 2147483647) {
    expiration = setTimeout(() => { if (currentInvite === data) dismiss(); }, Math.max(0, deadline - Date.now()));
  }
  joinRetryNeeded = false;
  if (card) card.classList.remove("dismissing");

  const meta = data.meta || {};
  const isPlayInvite = data.type === "play_invite" || Boolean(meta.inviteId);
  const fromUser = meta.fromUsername || meta.senderUsername || "";
  const gameTitle = meta.gameTitle || meta.gameSlug || "";
  const partyName = meta.partyName || "";
  const count = meta.memberCount ? `${meta.memberCount} player${meta.memberCount === 1 ? "" : "s"} in lobby` : "";

  // Badge text
  if (badgeEl) {
    badgeEl.textContent = data.type === "ltp_match_found" ? "Play Together" : isPlayInvite ? "Game Invite" : "Party Invite";
  }

  // Icon
  if (avatarEl) {
    avatarEl.innerHTML = uiIcon(isPlayInvite ? "games" : "friends", "", 22);
  }

  // Title
  if (titleEl) {
    if (fromUser) {
      titleEl.textContent = `${fromUser} invited you`;
    } else if (data.title) {
      titleEl.textContent = data.title;
    } else {
      titleEl.textContent = isPlayInvite ? "Game Invite" : "Party Invite";
    }
  }

  // Detail / sub-headline
  if (detailEl) {
    const parts = [gameTitle || partyName, count].filter(Boolean);
    if (parts.length > 0) {
      detailEl.textContent = parts.join(" · ");
    } else if (data.body) {
      detailEl.textContent = data.body;
    } else {
      detailEl.textContent = "Click to open and join";
    }
  }

  // Action button labels
  if (btnJoin) {
    btnJoin.textContent = meta.partyRequest ? "Start Party" : isPlayInvite ? "Play Now" : "Join Party";
  }

  resetTimerAnimation();
}

function dismiss() {
  if (isDismissing) return;
  isDismissing = true;
  clearTimeout(expiration);
  const closing = currentInvite;
  if (card) card.classList.add("dismissing");
  setTimeout(() => {
    if (currentInvite === closing) void window.playbound?.hidePartyNotification?.();
  }, 220);
}

// Interactivity
function actionable() {
  if (!currentInvite || isDismissing || pending) return false;
  if (closedInvite(currentInvite)) { dismiss(); return false; }
  return true;
}
async function respond(action) {
  if (!actionable()) return;
  const notice = currentInvite;
  pending = notice;
  const isPlay = notice.type === "play_invite" && notice.meta?.inviteId;
  const joining = action === "accept";
  try {
    let result;
    if (isPlay || (!joining && notice.meta?.partyInviteId)) {
      result = await window.playbound.playInviteAction(isPlay ? notice.meta.inviteId : notice.meta.partyInviteId, action);
    } else if (joining) {
      if (!canJoinParty(notice)) return dismiss();
      result = await window.playbound.joinParty(notice.meta.partyId);
    }
    if (notice !== currentInvite || isDismissing) return;
    if (result?.error || result?.ok === false) throw Error(result.error || "Could not respond. Try again.");
    if (notice.id) void window.playbound.markNotificationsRead?.({ id:notice.id });
    if (joining) void window.playbound.showMainWindow?.({ navigate:"friends" });
    dismiss();
  } catch (err) {
    if (notice !== currentInvite || isDismissing) return;
    joinRetryNeeded = true;
    timerFill?.classList.add("paused");
    void window.playbound.pausePartyNotificationTimer?.();
    const needsSignIn = /unauthorized|HTTP 401/i.test(err?.message);
    if (detailEl) detailEl.textContent = needsSignIn
      ? "Sign in to PlayBound, then try again."
      : err?.message || "Could not respond. Try again.";
    if (needsSignIn) void window.playbound.signIn?.();
  } finally {
    if (pending === notice) pending = null;
  }
}

for (const [button, action] of [[btnJoin,"accept"], [btnDecline,"decline"]]) {
  button?.addEventListener("click", e => {
    e.stopPropagation();
    void respond(action);
  });
}

btnClose?.addEventListener("click", (e) => {
  e.stopPropagation();
  dismiss();
});

card?.addEventListener("click", async () => {
  if (!actionable()) return;
  const notifId = currentInvite?.id;
  if (notifId && window.playbound?.markNotificationsRead) {
    void window.playbound.markNotificationsRead({ id: notifId });
  }

  if (window.playbound?.showMainWindow) {
    void window.playbound.showMainWindow({ navigate: "friends" });
  }

  dismiss();
});

// Pause / resume timer on hover
card?.addEventListener("mouseenter", () => {
  if (timerFill) timerFill.classList.add("paused");
  void window.playbound?.pausePartyNotificationTimer?.();
});

card?.addEventListener("mouseleave", () => {
  if (joinRetryNeeded) return;
  if (timerFill) timerFill.classList.remove("paused");
  void window.playbound?.resumePartyNotificationTimer?.();
});

// Register IPC listener from preload
if (window.playbound?.onPartyInvite) {
  window.playbound.onPartyInvite((inviteData) => {
    renderInvite(inviteData);
  });
}
