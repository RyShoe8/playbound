// Read standard mappings only. A wheel or HOTAS is not a menu controller.
const directions = ["up","down","left","right"];
const movement = new Set([...directions,"prev","next","scrollUp","scrollDown"]);
export function padAction(pad, previous, swap = false) {
  const down = index => pad.buttons[index]?.pressed;
  if (down(4) && down(5)) return "center";
  if (down(swap ? 0 : 1)) return "back";
  if (down(swap ? 1 : 0)) return "ok";
  if (down(4) || down(5)) return down(4) ? "tabLeft" : "tabRight";
  if (down(6) || down(8)) return "sidebar";
  if (down(9)) return "menu";
  if (down(2)) return "search";
  if (down(3)) return "context";
  const index = directions.findIndex((_, i) => down(i+12));
  if (index >= 0) return directions[index];
  const [x=0,y=0,,scroll=0] = pad.axes || [];
  const threshold = directions.includes(previous) ? .42 : .62;
  if (Math.max(Math.abs(x),Math.abs(y)) > threshold) {
    if (Math.abs(x) > Math.abs(y)) return x < 0 ? "left" : "right";
    return y < 0 ? "up" : "down";
  }
  if (Math.abs(scroll) > .4) return scroll < 0 ? "scrollUp" : "scrollDown";
  if (down(10) || down(11)) return down(10) ? "prev" : "next";
  return "";
}

// Bumpers are deferred until release to avoid changing tabs on the way
// to Control Center. Never repeat an activation or a destructive action.
export function createPadReader(progress=()=>{}) {
  let owner, previous="", repeat=0, wait=false, backStart, showing=false;

  function reset() {
    if(showing)progress(0);
    showing=false;
    backStart=undefined;
    owner=undefined;
    previous="";
    wait=true;
  }
  function read(pads, now, swap, allowHome=false) {
    const candidates = pads.filter(p => p?.mapping === "standard" && p.connected !== false);
    const pressed = candidates.map((pad, i) => ({
      id:pad.index ?? i, key:padAction(pad,previous,swap),
    }));
    const held = pressed.find(p => p.id === owner);
    if (owner != null && !held) reset();
    const active = held?.key ? held : pressed.find(p => p.key);
    if (wait) {
      if (!active) wait=false;
      return;
    }
    const key = active?.key || "";
    if(backStart!=null){
      if(!allowHome || (active && (key!=="back" || owner!==active.id))){
        reset();
        return;
      }
      if(!active){
        reset();
        return "back";
      }
      const elapsed=now-backStart;
      if(elapsed>=800){
        reset();
        return "home";
      }
      if(elapsed>=180){showing=true;progress(elapsed/800);}
      return;
    }
    if(allowHome && key==="back" && previous!=="back"){
      owner=active.id;
      previous=key;
      backStart=now;
      return;
    }
    const prior = previous;
    const same = key === prior;
    previous=key;
    owner=active?.id;
    if (prior === "center" && (key === "tabLeft" || key === "tabRight")) {
      reset();
      return;
    }
    if (!key) return prior === "tabLeft" || prior === "tabRight" ? prior : undefined;
    if (key === "tabLeft" || key === "tabRight") return;
    if (same && (!movement.has(key) || now < repeat)) return;
    repeat=now+(key.startsWith("scroll") ? 30 : same ? 115 : 355);
    return key;
  }
  return {read,reset};
}

const selector = 'button,a[href],input,textarea,select,summary,[tabindex="0"],[role="button"],[role="tab"],[role="option"],[contenteditable="true"]';
function visible(node) {
  return node && !node.matches(":disabled,[aria-disabled=true]") && !node.closest('[inert],[hidden],[aria-hidden="true"]') &&
    node.getClientRects().length && getComputedStyle(node).visibility === "visible";
}
function scope() {
  const top = document.querySelector("dialog:modal:focus-within");
  if (top) return top;
  const last = s => [...document.querySelectorAll(s)].filter(visible).at(-1);
  return last("dialog[open]") || last(":popover-open") ||
    last('.pb-prompt-overlay,.modal-overlay,[role=dialog],[role=alertdialog],.xp-curtain,.notif-panel,.statusbar-queue-popover,[role=menu]') || document;
}

function focus(node) {
  if (!node) return;
  if (node.tabIndex < 0 && !node.hasAttribute("tabindex")) node.tabIndex=-1;
  node.focus({preventScroll:true});
  node.scrollIntoView({block:"nearest",inline:"nearest"});
  const content = node.closest("#content");
  if (!content || node.closest(".catalog-tools,.launcher-topbar,:popover-open,dialog")) return;
  const sticky = content.querySelector(".view.active .catalog-tools") || content.querySelector(".launcher-topbar");
  if (sticky) {
    const delta = node.getBoundingClientRect().top - sticky.getBoundingClientRect().bottom - 6;
    if (delta < 0) content.scrollTop += delta;
  }
}

function scrollPane(here, root, step) {
  for (let pane=here; pane && pane!==document.body; pane=pane.parentElement) {
    if (pane.scrollHeight > pane.clientHeight && /auto|scroll/.test(getComputedStyle(pane).overflowY)) {
      pane.scrollTop+=step;
      return;
    }
    if (pane===root) break;
  }
  const target = root===document ? document.querySelector("#content") : root;
  if (target) target.scrollTop+=step;
}

function stepValue(here, step) {
  if (here.matches('input[type=range]')) {
    if (step < 0) here.stepDown(); else here.stepUp();
  } else if (here.matches("select")) {
    let next = here.selectedIndex+step;
    while (here.options[next]?.disabled) next+=step;
    if (!here.options[next]) return;
    here.selectedIndex=next;
  } else return false;
  here.dispatchEvent(new Event("input",{bubbles:true}));
  here.dispatchEvent(new Event("change",{bubbles:true}));
  return true;
}

function move(key, root, here) {
  const horizontal = key==="left" || key==="right";
  const sign = key==="left" || key==="up" || key==="prev" ? -1 : 1;
  if (horizontal && stepValue(here,sign)) return;
  const from=here.getBoundingClientRect();
  const items=[...root.querySelectorAll(selector)].filter(visible);
  if (!items.includes(here)) return focus(items[0]);
  // Stick clicks provide linear access even to nested and irregular controls.
  if (key==="prev" || key==="next") return focus(items[(items.indexOf(here)+sign+items.length)%items.length]);
  let best, score=Infinity;
  for (const item of items) {
    if (item===here || item.contains(here)) continue;
    const rect=item.getBoundingClientRect();
    const dx=rect.x+rect.width/2-from.x-from.width/2;
    const dy=rect.y+rect.height/2-from.y-from.height/2;
    const along=(horizontal ? dx : dy)*sign;
    if (along < 4) continue;
    const offset=Math.abs(horizontal ? dy : dx);
    const distance=along+offset*2.5;
    if (distance < score) {score=distance; best=item;}
  }
  focus(best);
}

function switchTab(here, sign) {
  const group=here.closest('[role=tablist],.detail-tabs,.pb-tablist,#tabs') ||
    document.querySelector('.view.active :is([role=tablist],.detail-tabs,.pb-tablist),#tabs');
  const tabs = [...(group?.querySelectorAll('button,[role=tab]') || [])].filter(visible);
  if (!tabs.length) return;
  const selected=tabs.find(b => b.matches('.active,[aria-selected=true],[aria-pressed=true]')) || here;
  const next=tabs[(tabs.indexOf(selected)+sign+tabs.length)%tabs.length];
  focus(next);
  next.click();
}

function cancel(root,here,back) {
  if (root===document) {
    const expanded=here.closest("details[open]");
    if (expanded) {
      expanded.open=false;
      return focus(expanded.querySelector("summary"));
    }
    return back();
  }
  if (root.matches(".browser-game")) return root.dispatchEvent(new Event("pb-back"));
  if (root.matches("dialog.xp")) return root.close();
  if (root.matches(".action-menu-panel")) {
    const trigger=root.parentElement.querySelector(".action-menu-trigger");
    trigger?.click();
    return focus(trigger);
  }
  if (root.matches(".web-panel")) return root.querySelector("[data-web=close]").click();
  if (root.matches(".notif-panel")) return document.getElementById("notif-panel-close")?.click();
  if (root.matches(".statusbar-queue-popover")) return document.getElementById("queue-popover-close")?.click();
  if (root.matches(".xp-curtain")) return root.querySelector("button")?.click();
  if (root.matches(".modal-overlay") && root.querySelector(".modal-close")) return root.querySelector(".modal-close").click();
  const handled=!root.dispatchEvent(new window.KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}));
  if (handled || !root.isConnected) return;
  if (root.matches(":popover-open")) root.hidePopover();
  if (root.matches("dialog[open]") && root.dispatchEvent(new Event("cancel",{cancelable:true}))) root.close();
}

export function navigateWithPad(key, {center,back,keyboard}) {
  const root=scope();
  const here=document.activeElement;
  const game = root!==document && root.matches(".browser-game");
  if (game && ["playing","hint"].includes(root.dataset.state)) return;
  document.body.classList.add("pb-pad");
  window.dispatchEvent(new Event("pb-controller"));
  const dropdown=root.querySelector(".premium-select.open");
  if (dropdown) {
    const options=[...dropdown.querySelectorAll('[role="option"]')].filter(visible);
    const trigger=dropdown.querySelector(".premium-select-btn");
    const index=options.indexOf(here);
    const current=index>=0?index:Math.max(0,options.findIndex(o=>o.getAttribute("aria-selected")==="true"));
    if (key==="back" || key==="ok") {
      if (key==="back") trigger?.click(); else options[current]?.click();
      return focus(trigger);
    }
    if (directions.includes(key)) focus(options[current+(key==="up"||key==="left"?-1:1)]);
    return;
  }
  if (key==="back") return cancel(root,here,back);
  if (key==="center" && (root===document || root.matches(".xp:not(.pad-keyboard)"))) return center();
  if (root===document) {
    if (key==="sidebar") return focus(document.querySelector("#sidebar .nav-btn.active,#tabs .active") || document.querySelector("#sidebar .nav-btn,#tabs button"));
    if (key==="search") {
      const input=document.querySelector(".view.active .catalog-query") || document.getElementById("global-search-input");
      if (visible(input)) { focus(input); keyboard(input); }
      return;
    }
    if (key==="tabLeft" || key==="tabRight") return switchTab(here,key==="tabLeft"?-1:1);
    if (key==="menu" || key==="context") {
      const menu=here.closest(".game-card,.library-game-block,.pb-cell")?.querySelector('button[aria-haspopup],button[aria-label*="options" i]');
      if (!visible(menu)) return center();
      menu.click();
      return focus(menu.parentElement.querySelector('[role="menuitem"]'));
    }
  }
  if (key==="scrollUp" || key==="scrollDown") return scrollPane(here,root,key==="scrollUp"?-32:32);
  if (key==="ok") {
    if (!root.contains(here) || here===document.body || !visible(here) || !here.matches(selector)) {
      return focus([...root.querySelectorAll(selector)].find(visible));
    }
    if (here.matches('textarea,input:is([type=text],[type=password],[type=number],[type=email],[type=url],[type=tel],[type=search],:not([type]))') && !here.readOnly) return keyboard(here);
    if (here.matches("select")) return stepValue(here,1);
    return here.click();
  }
  if (movement.has(key)) move(key,root,here);
}

// Connection events wake an idle launcher. Only the foreground window polls.
// The separate game surface owns all gameplay input while it has focus.
export function wireController(options) {
  let indicator;
  const reader=createPadReader(fraction=>{
    if(!fraction){indicator?.remove();indicator=null;return;}
    if(!indicator){
      indicator=document.createElement("div");
      indicator.className="pb-hold-home";
      indicator.textContent="Hold to go Home";
      document.body.append(indicator);
    }
    indicator.style.setProperty("--progress",Math.round(fraction*100)+"%");
  });
  let timer, lastPoll, active=false, holdingBack=false;
  const pads=()=>Array.from(navigator.getGamepads?.() || []).filter(p=>p?.mapping==="standard");
  function stop() {
    clearInterval(timer);
    timer=null;
    holdingBack=false;
    lastPoll=undefined;
    if (active) reader.reset();
    active=false;
  }
  function tick() {
    if (!document.hasFocus() || document.hidden || !options.enabled()) return stop();
    const list=pads();
    if (!list.length) return stop();
    const swap=options.swap();
    const allowHome=!!options.home && (indicator || list.some(p=>p.buttons[swap?0:1]?.pressed) || holdingBack)
      && scope()===document && !document.activeElement?.matches('input,textarea,[contenteditable=true]')
      && !document.querySelector('.view.active textarea:not(:disabled),.view.active [contenteditable=true],.premium-select.open');
    holdingBack=!!allowHome && list.some(p=>p.buttons[swap?0:1]?.pressed);
    const now=performance.now();
    if(now-lastPoll>400)reader.reset();
    lastPoll=now;
    const key=reader.read(list,now,swap,!!allowHome);
    if(key==="home")return options.home();
    if (key) navigateWithPad(key,options);
  }
  function sync() {
    if (document.hidden || !options.enabled() || !document.hasFocus() || !pads().length) return stop();
    if (!timer) {
      reader.reset();
      active=true;
      timer=setInterval(tick,40);
      // Arm on the neutral state at connect, before the first timed poll.
      tick();
    }
  }
  window.addEventListener("focus",sync);
  for (const event of ["gamepadconnected","gamepaddisconnected"]) window.addEventListener(event,e=>{
    if(e.gamepad && e.gamepad.mapping!=="standard")return;
    stop();
    sync();
  });
  document.addEventListener("visibilitychange",sync);
  window.addEventListener("blur",stop);
  window.addEventListener("keydown",e=>{if(e.isTrusted)document.body.classList.remove("pb-pad");},true);
  for (const event of ["pointerdown","pointermove"]) window.addEventListener(event,e=>{
    if(e.isTrusted && (e.type==="pointerdown" || e.movementX || e.movementY))document.body.classList.remove("pb-pad");
  },{capture:true,passive:true});
  sync();
  // Changing confirm/back while a button is held must not trigger its new action.
  return ()=>{stop();sync();};
}
