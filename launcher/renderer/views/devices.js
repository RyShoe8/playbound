import {mountStreaming} from "./nativeStreaming.js";
import { state } from "../shared.js";
import { navIconSvg } from "../navIcons.js";

let dispose;
export function mountDeviceHub(root) {
  dispose?.();
  const account = state.accountState;
  const pb = window.playbound;
  root.innerHTML = `<div class="pb-kit">
    <h1 class="pb-kit-heading">${navIconSvg("devices")} Devices</h1>
    <section class="pb-kit-panel pb-stream-host">
      <div class="pb-kit-line">
        <div><h2>Streaming</h2><p id="pb-stream-info">Checking this computer…</p>
          <p>Rubylight can share your whole display and PC audio. Close private windows and mute notifications before hosting.</p>
          <p id="pb-stream-permission" role="status"></p></div>
        <button type="button" role="switch" aria-label="Stream games from this computer" id="pb-pc-host" disabled>Checking…</button>
      </div>
      <details><summary>Rename this computer</summary>
        <form class="pb-kit-line"><input aria-label="Name this computer" id="set-remote-device-name" maxlength="120" required placeholder="This PC"><button>Save name</button></form>
      </details>
      <div role="status" id="pb-name-state"></div>
    </section>
    <section class="pb-kit-panel" id="native-streaming"></section>
    <div class="pb-kit-pair">
      <section class="pb-kit-panel">
        <div class="pb-kit-line"><h2>Other computers</h2><button id="pb-pc-refresh">Refresh</button></div>
        <p>Open PlayBound on another computer or laptop and sign in with the same account. It links automatically.</p>
        <div id="pb-pc-list" aria-live="polite"></div>
      </section>
      <div id="pb-pair-phone"></div>
    </div>
    <section class="pb-kit-panel" id="pb-pads"></section>
  </div>`;
  const input = root.querySelector("#set-remote-device-name");
  const list = root.querySelector("#pb-pc-list");
  const nameState = root.querySelector("#pb-name-state");
  const refreshButton = root.querySelector("#pb-pc-refresh");
  const padHost = root.querySelector("#pb-pads");
  let unmount;
  const observer = new MutationObserver(() => {
    if (!root.classList.contains("active")) dispose?.();
  });
  observer.observe(root, {attributes:true,attributeFilter:["class"]});
  let active = true;
  dispose = () => {active=false; observer.disconnect(); unmount?.();};
  const toggle = root.querySelector("#pb-pc-host");
  const info = root.querySelector("#pb-stream-info");
  const permission = root.querySelector("#pb-stream-permission");
  const preference = "pb.streamFrom."+(account?.userId || account?.username || "guest");
  function paintToggle(on) {
    toggle.setAttribute("aria-checked",String(on));
    toggle.textContent=on?"Streaming on":"Streaming off";
    info.textContent=(input.defaultValue || "This computer")+(on ? " has hosting enabled locally. Leave PlayBound open to stream." : " can receive streams. Turn on hosting to play its games elsewhere.");
    toggle.disabled=false;
  }
  function renameComputer(pc,row) {
    const before=[...row.childNodes];
    const form=document.createElement("form");
    form.className="pb-kit-line";
    const field=document.createElement("input");
    field.maxLength=120;
    field.required=true;
    field.value=pc.name || "";
    field.setAttribute("aria-label","New name for "+(pc.name || "this computer"));
    const save=document.createElement("button");
    save.textContent="Save name";
    const cancel=document.createElement("button");
    cancel.type="button";
    cancel.textContent="Cancel";
    const note=document.createElement("span");
    note.setAttribute("role","status");
    form.append(field,save,cancel,note);
    const close=()=>{row.replaceChildren(...before);row.querySelector(".pb-pc-actions")?.lastElementChild?.focus();};
    cancel.onclick=close;
    form.onkeydown=e=>{if(e.key==="Escape"){e.stopPropagation();close();}};
    form.onsubmit=async e=>{
      e.preventDefault();
      const name=field.value.trim();
      if(!name) return field.focus();
      save.disabled=cancel.disabled=true;
      note.textContent="Saving…";
      try {
        const result=await pb.remotePlayRenameDevice(pc.deviceId,name);
        if(!result?.ok) throw Error();
        if(active) void computers();
      } catch {
        note.textContent="Couldn’t save the name. Try again.";
        save.disabled=cancel.disabled=false;
      }
    };
    row.replaceChildren(form);
    field.select();
  }
  async function computers() {
    if (!account?.connected) {list.textContent="Sign in to link computers.";refreshButton.hidden=true;return;}
    refreshButton.disabled=true;
    list.textContent="Checking for computers…";
    try {
      const data=await pb.remotePlayListDevices();
      if (!data.ok) throw Error();
      permission.textContent=data.streamingAllowed===false
        ? "Streaming is blocked on your account. Turn on Allow streaming for this PC on the PlayBound website under Devices."
        : "";
      if (data.nativeStreamingAvailable) mountStreaming(root,data.devices);
      else root.querySelector("#native-streaming").textContent="Remote Play is unavailable. Check for PlayBound updates.";
      list.replaceChildren();
      if (!data.devices.length) list.textContent="No other computers linked yet.";
      for(const pc of data.devices) {
        const row=document.createElement("div");
        row.className="pb-input-row";
        const name=document.createElement("strong");
        name.textContent=pc.name || "Computer";
        const info=document.createElement("span");
        const last=Date.parse(pc.lastSeenAt);
        const fresh=Date.now()-last<150000;
        const available=pc.capabilities?.remotePlayHost===true && pc.capabilities?.rubylightHost===true && fresh;
        info.textContent=[pc.platform,!fresh?"Offline":available?"Rubylight linked":pc.capabilities?.remotePlayHost?"Set up Rubylight":"Streaming off"].filter(Boolean).join(" · ");
        row.append(name,info);
        const actions=document.createElement("div");
        actions.className="pb-kit-line pb-pc-actions";
        const selected=localStorage.getItem(preference)===pc.deviceId;
        if(available || selected) {
          const btn=document.createElement("button");
          btn.textContent=selected?"Clear default":"Make default";
          btn.setAttribute("aria-label",btn.textContent+" · "+pc.name);
          btn.onclick=()=>{
            if(selected) localStorage.removeItem(preference);
            else localStorage.setItem(preference,pc.deviceId);
            void computers();
          };
          actions.append(btn);
        }
        const rename=document.createElement("button");
        rename.textContent="Rename";
        rename.setAttribute("aria-label","Rename "+name.textContent);
        rename.onclick=()=>renameComputer(pc,row);
        actions.append(rename);
        row.append(actions);
        list.append(row);
      }
      if(data.devices.length) {
        const help=document.createElement("p");
        help.textContent="Choose Play Remotely on a game to stream from an online computer. A default skips the picker.";
        list.append(help);
      }
    } catch { list.textContent="Couldn’t check linked computers. Try refreshing."; }
    finally {refreshButton.disabled=false;}
  }
  refreshButton.onclick=computers;
  void computers();
  pb.getSettings().then(settings=>{
    input.defaultValue=settings?.remoteDeviceName || "This PC";
    if(account?.connected) paintToggle(settings?.remotePlayHost!==false);
    else {
      info.textContent="Sign in to link this computer to your account.";
      toggle.textContent="Sign in";
      toggle.removeAttribute("role");
      toggle.removeAttribute("aria-label");
      toggle.disabled=false;
      toggle.onclick=()=>document.getElementById("site-account")?.click();
    }
  }).catch(()=>{ info.textContent="Can’t read streaming settings. Reopen Devices to try again.";toggle.hidden=true; });
  toggle.onclick=async()=>{
    const on=toggle.getAttribute("aria-checked")!=="true";
    toggle.disabled=true;
    try {
      const result=await pb.saveSettings({remotePlayHost:on});
      if(result?.ok===false)throw Error();
      paintToggle(on);
      nameState.textContent=on?"Hosting enabled.":"New streams are off. Active sessions can finish.";
    } catch {nameState.textContent="Couldn’t save streaming settings. Try again.";}
    finally {toggle.disabled=false;}
  };
  input.form.onsubmit=async e=>{
    e.preventDefault();
    const name=input.value.trim();
    if (!name) return input.focus();
    try {
      const result=await pb.saveSettings({remoteDeviceName:name});
      if(result?.ok===false)throw Error();
      input.defaultValue=name;
      if(account?.connected)paintToggle(toggle.getAttribute("aria-checked")==="true");
      input.closest("details").open=false;
      nameState.textContent="Name saved. Other computers will see it within a minute."; }
    catch { nameState.textContent="Couldn’t save the name. Try again."; }
  };
  import(new URL("../library-owned/inputDevices.mjs",import.meta.url).href)
    .catch(()=>import(new URL("../../../platform/public/library-owned/inputDevices.mjs",import.meta.url).href))
    .then(({mountInputs})=>{ if(active) unmount=mountInputs(padHost,account?.userId || account?.username || "guest",account?.connected ? change=>pb.linkedAccessories(change) : undefined); })
    .catch(()=>{ padHost.textContent="Input discovery is unavailable. Reopen Devices to try again."; });
}
