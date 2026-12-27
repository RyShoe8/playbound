import { enabled } from "./preview.js";
import { api, state } from "./shared.js";

let anchor, pending, origin;

/** The Friends view owns the live controls. Move that same DOM subtree so
 * chat drafts, focusable controls and the existing poller have one owner. */
export function restorePartyArea({focus = false} = {}) {
  pending = null;
  if (!anchor) return;
  const panel = document.getElementById("mp-live-party");
  const slot = panel.querySelector("#friends-party-area");
  if (anchor.isConnected && slot) anchor.replaceWith(slot);
  else slot?.remove();
  panel.hidden = true;
  anchor = null;
  if (focus) {
    const target = origin?.isConnected ? origin : document.querySelector(".view.active #mp-btn-go-party");
    target?.focus({preventScroll:true});
    target?.scrollIntoView({block:"nearest"});
  }
  origin = null;
}

api.restorePartyArea = restorePartyArea;
api.closeEmptyParty = () => {
  if (!anchor) return;
  restorePartyArea({focus:true});
  api.partyClosed?.();
};

export async function openPartyHere(id) {
  if (!id) return;
  const fullView = () => api.navigateTo("friends", {partyId:id});
  if (!enabled("party") || state.currentView === "friends" || !state.accountState.connected) return fullView();
  const panel = document.getElementById("mp-live-party");
  if (anchor && panel.querySelector("#friends-party-area")?.dataset.party === String(id)) {
    panel.scrollIntoView({block:"start"});
    return;
  }
  if (pending?.id === id) return;
  restorePartyArea();
  const request = pending = {id};
  const owner = state.accountState.userId;
  const current = () => pending === request && owner === state.accountState.userId && state.accountState.connected;
  const previous = document.activeElement;
  try {
    await import("./views/friends.js");
    if (!current()) return;
    if (document.getElementById("friends-party-area")?.dataset.party !== String(id)) {
      await api.renderFriendsView({partyId:id});
    }
    if (!current()) return;
    const slot = document.getElementById("friends-party-area");
    if (!slot || slot.dataset.party !== String(id)) return fullView();
    origin = previous;
    anchor = document.createComment("Party returns here");
    slot.before(anchor);
    panel.append(slot);
    panel.hidden = false;
    const collapse = panel.querySelector("button");
    collapse.onclick = () => restorePartyArea({focus:true});
    slot.tabIndex = -1;
    slot.focus({preventScroll:true});
    panel.scrollIntoView({block:"start"});
  } catch {
    if (current()) return fullView();
  } finally {
    if (pending === request) pending = null;
  }
}
api.openPartyHere = openPartyHere;
