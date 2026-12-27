import { editionChoices } from "./library-owned/editionChoices.mjs";
import { api, cacheInvalidate, setStatus } from "./shared.js";
import { bindPackSwitch } from "./packSwitch.js";

function element(tag, text, css) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (css) el.className = css;
  return el;
}

// All entry points use the same installed-device state. A web link or
// opening a different game page is never consent to install or switch.
export function mountEditionSetup(host, game, catalog, selected) {
  if (!host || !game?.installed || !selected) return;
  const pb = window.playbound;
  const installed = (game.installedEditions || []).filter(e=>e.exe && !e.pending);
  const current = game.installedEditionSlug || "official";
  const present = id => installed.some(e=>e.editionSlug === id) || (!installed.length && current === id);
  if (!present(selected)) return;
  const title = id => id === "official" ? "Base game" :
    catalog.find(ed=>ed.editionSlug === id)?.editionName ||
    installed.find(ed=>ed.editionSlug === id)?.editionName || id;
  const choices = editionChoices(catalog,selected,pb.platform.getOS());
  const packs = (game.mods || []).filter(mod=>mod.installed && typeof mod.packEnabled === "boolean" &&
    (mod.managedEdition ? mod.managedEdition === selected : mod.loadsWithBaseGame && selected === (mod.editionSlug || "official")));
  const canPin = installed.length > 1 && selected !== current && !choices.some(c=>c.target === current);
  if (!choices.length && !packs.length && !canPin) return;
  host.hidden = false;
  host.classList.add("pb-setup");
  const heading = element("h2","Your setup");
  const msg = element("p", "Library Play starts " + title(current) + " on this device.", "setup-note");
  msg.setAttribute("role","status");
  host.replaceChildren(heading,msg);
  function row(name, description) {
    const box = element("div",null,"setup-row");
    const copy = element("div");
    copy.append(element("strong",name),element("p",description));
    const button = element("button",null,"gm-btn");
    button.type = "button";
    box.append(copy,button);
    host.append(box);
    return button;
  }

  async function change(target, install) {
    const buttons = host.querySelectorAll("button");
    buttons.forEach(b=>{ b.disabled=true; });
    try {
      if (install) {
        msg.textContent = "Installing " + title(target) + "…";
        const result = await pb.install(game.slug,null,target === "official" ? null : target);
        if (result?.status !== "installed") {
          msg.textContent = "Finish installing " + title(target) + " before switching.";
          return;
        }
      }
      await pb.preferEdition(game.slug,target);
      cacheInvalidate("game:"+game.slug);
      cacheInvalidate("editions:"+game.slug);
      cacheInvalidate("installed");
      setStatus("Play will start " + title(target) + ".");
      if (host.isConnected) api.navigateTo("gameDetail",{slug:game.slug,manage:true,editionSlug:target,force:true,replace:true});
    } catch (error) {
      msg.textContent=error.message || "Could not switch editions.";
      setStatus(msg.textContent,true);
    } finally {
      buttons.forEach(b=>{ b.disabled=false; });
    }
  }

  if (canPin) {
    const pin = row(title(selected),"Use this edition for Play from your library.");
    pin.textContent = "Make default";
    pin.onclick = ()=>change(selected,false);
  }
  for (const choice of choices) {
    const active = current === choice.alternate;
    const target = active ? choice.base : choice.alternate;
    const missing = !present(target);
    const alternate = catalog.find(e=>e.editionSlug===target);
    const label = title(target);
    const switcher = row(choice.label, choice.detail + " " +
      (missing ? "Requires " + label + "." : "Switches between " + title(choice.base) + " and " + title(choice.alternate) + "."));
    if (missing) {
      if (!alternate || alternate.installMethod !== "playbound_installer" ||
          alternate.requiresBaseGame && !alternate.baseInstalled) {
        switcher.textContent = "View " + label;
        switcher.onclick = ()=> alternate ? api.openEditionDetail(game.slug,target) : api.openGameDetail(game.slug);
      } else {
        switcher.textContent="Install & use";
        switcher.onclick=()=>change(target,true);
      }
    } else {
      switcher.setAttribute("role","switch");
      switcher.setAttribute("aria-label",choice.label);
      switcher.setAttribute("aria-checked",String(active));
      switcher.textContent=active ? "On" : "Off";
      switcher.onclick=()=>change(target,false);
    }
  }
  for (const pack of packs) {
    const button = row(pack.title || pack.slug,pack.managedEdition ?
      "Keep a separate save before switching content." : "Takes effect next launch.");
    bindPackSwitch(button,{...pack,baseGameSlug:game.slug});
  }
}
