import { api, state, views, isViewReady, setStatus } from "./shared.js";
import { partyStore } from "./partyStore.js";
import { enabled } from "./preview.js";

export function addInstallPicker(host, gameSlug, editionSlug, title, className = "btn-secondary") {
  if (!host || !state.accountState.connected || !enabled("navigation") || !window.playbound.installOnDevice) return;
  const launch = document.createElement("button");
  launch.type = "button";
  launch.className = className;
  launch.textContent = "Install on device";
  launch.onclick = async () => {
    const dialog = document.createElement("dialog");
    dialog.className = "xp";
    dialog.setAttribute("aria-label","Choose a device");
    dialog.innerHTML = '<header><span class="xp-label">Install on device</span><button>Close</button></header>' +
      '<h2>Choose a device</h2><strong></strong><p role="status">Checking for devices…</p><div class="device-choices"></div>';
    dialog.querySelector("strong").textContent = title;
    dialog.querySelector("button").onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
    const status = dialog.querySelector("p");
    const choices = dialog.lastElementChild;
    const request = async (action,data) => {
      const result = await window.playbound.installOnDevice(action,data);
      if (result.error) throw new Error(result.error);
      return result;
    };
    try {
      const {devices} = await request("devices");
      if (!dialog.open) return;
      status.textContent = devices.length ? "Confirm Install in PlayBound on the device you choose." :
        "Open PlayBound on another computer and sign in with this account.";
      for (const pc of devices) {
        const pick = document.createElement("button");
        pick.textContent = [pc.name,pc.os].filter(Boolean).join(" · ");
        pick.onclick = async () => {
          for (const option of choices.children) option.disabled = true;
          status.textContent = "Sending request…";
          try {
            const {id} = await request("send",{device:pc.device,gameSlug,editionSlug});
            status.textContent = "Confirm Install on " + pc.name + ". The request expires in two minutes.";
            const cancel = document.createElement("button");
            cancel.textContent = "Cancel request";
            cancel.onclick = async () => {
              cancel.disabled = true;
              try {
                const {phase} = await request("cancel",{device:pc.device,id});
                status.textContent = phase === "cancelled" ? "Request cancelled." : "The request has already been handled or expired.";
                cancel.remove();
              } catch (error) { status.textContent = error.message; cancel.disabled = false; }
            };
            choices.replaceChildren(cancel);
          } catch (error) {
            status.textContent = error.message;
            for (const option of choices.children) option.disabled = false;
          }
        };
        choices.append(pick);
      }
    } catch (error) { status.textContent = error.message; }
  };
  host.append(launch);
}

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
  if (item.intent === "install") {
    if (item.editionSlug && !valid(item.editionSlug)) return false;
    const specific = item.editionSlug && item.editionSlug !== "official";
    if (specific) await api.openEditionDetail(item.gameSlug,item.editionSlug);
    else await api.navigateTo("gameDetail",{slug:item.gameSlug,tab:"overview",force:true});
    const view = specific ? "editionDetail" : "gameDetail";
    const token = specific ? item.gameSlug+":"+item.editionSlug : item.gameSlug;
    if (state.currentView !== view || !isViewReady(views[view],token)) return false;
    // Reuse the normal local checks and edition chooser. Never launch, buy,
    // or re-run an installer when the requested copy isn't directly installable.
    const button = views[view].querySelector(specific ? "#edition-install" : "#act-install");
    if (button && !button.disabled && !button.matches(".btn-install-active,.btn-install-queued") &&
        !views[view].querySelector("#act-dismiss-pending,[data-open-required-base]")) button.click();
    return true;
  }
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
    open.textContent = item.partyId ? "Open party" : item.intent === "install" ? "Install" : item.editionSlug ? "View edition" : "View game";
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
        if (target.intent !== item.intent || target.gameSlug !== item.gameSlug || target.editionSlug !== item.editionSlug)
          throw new Error("The request changed.");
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
