import { api, state, views, isViewReady, setStatus } from "./shared.js";
import { partyStore } from "./partyStore.js";

async function openTarget(item) {
  if (item.partyId) {
    await api.navigateTo("friends", { partyId:item.partyId, force:true });
    const panel = document.getElementById("friends-party-area");
    const active = partyStore.current;
    return state.currentView === "friends" && active?.id === item.partyId &&
      active.selection === item.selection && panel?.dataset.party === item.partyId &&
      panel.dataset.selection === item.selection && panel.childElementCount > 0;
  }
  const valid = value => typeof value === "string" && /^[a-z0-9][a-z0-9-]{0,119}$/.test(value);
  if (!valid(item.gameSlug)) return false;
  if (item.editionSlug && item.editionSlug !== "official") {
    if (!valid(item.editionSlug)) return false;
    await api.openEditionDetail(item.gameSlug,item.editionSlug);
    return state.currentView === "editionDetail" && isViewReady(views.editionDetail,item.gameSlug+":"+item.editionSlug);
  }
  await api.openGameDetail(item.gameSlug,state.currentView);
  return state.currentView === "gameDetail" && isViewReady(views.gameDetail,item.gameSlug);
}

let wired = false;
export function wirePcTransfer() {
  if (wired || !window.playbound.onTransfer) return;
  wired = true;
  let current = null, card, timer, accepting = false;
  let lastIssue = "";
  const showIssue = message => {
    lastIssue = message;
    setStatus(message,true);
  };
  const respond = (id,action) => window.playbound.respondTransfer(id,action).catch(()=>null);
  const clear = () => {
    card?.remove();
    card = null;
    clearTimeout(timer);
    current = null;
  };
  window.playbound.onTransfer(async id => {
    if (current === id || accepting) return;
    clear();
    if (!id) return;
    current = id;
    const item = await respond(id,"receive");
    if (current !== id) return;
    const remaining = Date.parse(item?.expiresAt) - Date.now();
    if (item?.id !== id || item.phase !== "received" || !(remaining > 0)) { clear(); return; }
    const panel = document.createElement("aside");
    card = panel;
    panel.className = "pb-transfer";
    panel.setAttribute("role","region");
    panel.setAttribute("aria-label","Sent to this PC");
    panel.innerHTML = '<div role="status"><span>Sent to this PC</span><strong></strong></div>' +
      '<div><button class="btn-secondary" type="button">Dismiss</button><button class="btn-primary" type="button">Open</button></div>';
    panel.querySelector("strong").textContent = item.title;
    const [dismiss,open] = panel.querySelectorAll("button");
    open.textContent = item.partyId ? "Open party" : item.editionSlug ? "View edition" : "View game";
    dismiss.onclick = () => { clear(); void respond(id,"dismiss"); };
    open.onclick = async () => {
      if (accepting || id !== current) return;
      accepting = true;
      clearTimeout(timer);
      open.disabled = dismiss.disabled = true;
      open.textContent = "Opening…";
      try {
        const target = await respond(id,"accept");
        if (current !== id || target?.id !== id || target.phase !== "opening" ||
            !(Date.parse(target.expiresAt) > Date.now())) {
          showIssue(target?.error || "Request expired. Send it again from the other device.");
          return;
        }
        const done = await openTarget(target);
        await respond(id,done ? "opened" : "fail");
        if (!done) showIssue("The selection changed or could not be opened. Check the current page.");
        else if (lastIssue && document.getElementById("statusbar-msg")?.textContent === lastIssue) {
          setStatus("");
          lastIssue = "";
        }
      } catch {
        await respond(id,"fail");
        showIssue("Could not open this request.");
      } finally {
        accepting = false;
        clear();
      }
    };
    timer = setTimeout(clear,Math.min(remaining,120000));
    document.body.append(panel);
  });
}
