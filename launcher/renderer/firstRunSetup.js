import {api, state, views, markViewDirty, cacheInvalidate, setStatus, escapeHtml as esc} from "./shared.js";
import {discovery, reviewScan, imported} from "./libraryDiscovery.js";
import {quietTrailers} from "./hlsVideo.js";
import {uiIcon} from "./uiIcons.js";
import {setupTools} from "./setupTools.js";

let open = false;
const icon = name => uiIcon(name, "setup-icon");
const count = n => n.toLocaleString();
const games = n => count(n) + (n === 1 ? " game" : " games");
const category = g => g.review ? "review" : g.uninstalled ? "store" : "installed";
const categories = {
  installed:["Installed here","monitorPlay"],
  store:["Other store games","store"],
  review:["Possible matches","search"],
};
const stages = {
  start:"Looking for game folders", catalog:"Checking catalog games",
  editions:"Matching editions", stores:"Reading local store libraries",
  matches:"Checking for duplicates", verify:"Verifying installed games", save:"Saving your library",
};

function setting(id, art, title, note, action) {
  return `<div class="setup-setting">${icon(art)}<div><b>${title}</b><small id="setup-${id}-note">${esc(note)}</small></div>
    <button type="button" class="setup-link" id="setup-${id}">${action}</button></div>`;
}

function template(info, force) {
  return `<header class="setup-head"><img src="../assets/logo-on-dark.svg" alt="PlayBound">
    <button type="button" class="setup-link" data-skip>${force?"Close":"Skip setup"} ${icon("x")}</button></header>
    <main class="setup-body">
      <section data-page="start">
        <h1 id="setup-title">${force?"Quick setup":"Welcome to PlayBound"}<span>.</span></h1>
        <p class="setup-lead">Bring your games together. You choose what to add.</p>
        <div class="setup-columns">
          <article class="setup-library">
            <div id="setup-progress" role="status">
              <div class="setup-radar">${icon("folderSearch")}</div>
              <h2 id="setup-stage"></h2>
              <div class="setup-track"><progress aria-labelledby="setup-stage"></progress></div>
              <p id="setup-total"></p>
            </div>
            <div id="setup-found" hidden>
              <div class="setup-line"><h2 aria-live="polite"></h2><button class="setup-link" id="setup-review">Review ${icon("chevronRight")}</button></div>
              <div id="setup-groups"></div>
              <div class="setup-line setup-more">
                <button class="setup-link" id="setup-folder">${icon("folderPlus")} Scan a folder</button>
                <button class="setup-link" id="setup-retry">${icon("refresh")} Scan again</button>
              </div>
            </div>
          </article>
          <article class="setup-settings">
            <h2>Make it yours</h2>
            ${setting("account","user","PlayBound account","Sync your installs and play with friends.","Sign in")}
            ${setting("dir","hardDrive","Install new games in",info.gamesDir || "Default games folder","Change")}
            ${info.components.length ? setting("tools","party","Party tools","Optional extras for private networks and remote controllers.","Set up") : ""}
          </article>
        </div>
        <div class="setup-line setup-end">
          <p id="setup-note"></p>
          <button class="setup-next" id="setup-start" disabled>Checking games…</button>
        </div>
      </section>
      <section data-page="choose" hidden>
        <h1>Choose your games<span>.</span></h1>
        <p class="setup-lead">Only select possible matches you recognize. Store history can include shared games.</p>
        <div class="setup-line setup-filters">
          <input type="search" placeholder="Search games or stores" aria-label="Search games or stores" id="setup-search">
          <button class="setup-link" id="setup-select">Select confident matches</button>
          <button class="setup-link" id="setup-clear">Clear</button>
        </div>
        <div id="setup-list"></div>
        <div class="setup-line setup-paging"><span id="setup-range"></span><button class="setup-link" id="setup-prev">Previous</button><button class="setup-link" id="setup-next">Next</button></div>
        <label id="setup-auto-row"><input type="checkbox" id="setup-auto"> Keep supported local store lists up to date on this device</label>
        <div class="setup-line setup-end"><button class="setup-link" id="setup-cancel">Cancel</button><button class="setup-next" id="setup-done"></button></div>
      </section>
      <section data-page="tools" hidden>
        <h1>Party tools<span>.</span></h1>
        <p class="setup-lead">You can skip these. PlayBound will ask when a game needs one.</p>
        <div class="pb-setup-cards" role="status">Checking installed tools…</div>
        <div class="setup-line setup-end"><button class="setup-link" data-tools-back>${icon("arrowLeft")} Back to setup</button>
          <button class="setup-next" data-pb-go disabled>Install selected</button></div>
      </section>
      <p role="alert" class="setup-alert" hidden></p>
    </main>`;
}

export async function maybeShowFirstRunSetup({force=false}={}) {
  const pb=window.playbound;
  if (open || !pb?.getFirstRunSetup) return;
  open=true;
  let info;
  try { info=await pb.getFirstRunSetup({force}); }
  catch { open=false; return; }
  if (!info?.show || (!force && (state.currentView!=="home" || state.deepLinkCtx))) { open=false; return; }
  const root=document.createElement("dialog");
  root.className="pb-setup-overlay";
  root.setAttribute("aria-label","PlayBound quick setup");
  root.innerHTML=template(info,force);
  const $=selector=>root.querySelector(selector);
  const start=$("#setup-start");
  const skip=$("[data-skip]");
  const listing=$("#setup-list");
  const search=$("#setup-search");
  const auto=$("#setup-auto");
  let page="start", busy=false, generation=0, closed=false, scanning=true;
  let candidates=[], scanned, chosen=new Set(), draft, offset=0, hasGames=false;
  let owner, sync=false, gamesDir=info.gamesDir;
  let exclusions=[];
  const abort=new AbortController();
  const options={signal:abort.signal};
  function alert(text="") {
    const msg=$(".setup-alert");
    msg.textContent=text;
    msg.hidden=!text;
  }
  function lock(value) {
    busy=value;
    // Preserve each control's own disabled state through asynchronous work.
    for (const control of root.querySelectorAll(value ? "button:enabled,input:enabled" : "[data-locked]")) {
      control.disabled=value;
      control.toggleAttribute("data-locked",value);
    }
    if(!value && !scanning) selection();
  }
  function go(next, focus) {
    page=next;
    alert();
    for(const panel of root.querySelectorAll("[data-page]")) panel.hidden=panel.dataset.page!==page;
    root.scrollTop=0;
    focus?.focus({preventScroll:true});
  }
  function progress({stage, checked, total}) {
    $("#setup-found").hidden=true;
    $("#setup-progress").hidden=false;
    const meter=$("progress");
    const known=Number.isSafeInteger(total) && total>0 && checked>=0 && checked<=total;
    $("#setup-stage").textContent=stages[stage];
    if (known) { meter.max=total; meter.value=checked; }
    else meter.removeAttribute("value");
    $("#setup-total").textContent=known ? count(checked)+" of "+count(total) :
      (stage==="save"?"Adding selected games…":"Checking local files. No store sign-in needed.");
  }
  function selection() {
    const n=chosen.size;
    start.disabled=scanning || busy;
    start.innerHTML=(n ? "Add "+games(n) : hasGames?"Open library":"Browse games")+" "+icon("arrowRight");
    $("#setup-note").textContent=n ? (state.accountState.connected ?
      "Installs sync with your PlayBound account. Nothing will download." :
      "No account needed. Nothing will download.") : "You can run quick setup again in Settings.";
  }
  function results() {
    scanning=false;
    const found=$("#setup-found");
    $("#setup-progress").hidden=true;
    found.hidden=false;
    const n=candidates.length;
    $("#setup-review").hidden=!n;
    $("#setup-found h2").textContent=scanned.error?"Scan incomplete":n ? games(n)+" found" :
      hasGames?"Your library is up to date":"No games found";
    const groups=$("#setup-groups");
    groups.replaceChildren();
    for (const [key,[label,art]] of Object.entries(categories)) {
      const rows=candidates.filter(g=>category(g)===key);
      if (!rows.length) continue;
      const button=document.createElement("button");
      button.className="setup-setting";
      const selected=rows.filter(g=>chosen.has(g.slug)).length;
      const note=key==="review" && !selected ? "Left unchecked for you to review." :
        key==="store" ? "Not installed · "+[...new Set(rows.map(g=>g.provider).filter(Boolean))].join(", ") :
        rows.slice(0,3).map(g=>g.title).join(", ");
      button.innerHTML=icon(art)+"<div><b>"+label+"</b><small>"+esc(note.replace(/ · $/,""))+"</small></div><strong>"+
        (selected===rows.length ? count(selected) : count(selected)+" / "+count(rows.length))+"</strong>";
      button.onclick=()=>review(key);
      groups.append(button);
    }
    if(!n) groups.innerHTML=icon(scanned.error?"triangleAlert":hasGames?"circleCheck":"folderSearch")+
      "<p>"+(scanned.error?"Try again or continue without importing.":hasGames?"No new games to add.":"Check another folder or start with the game catalog.")+"</p>";
    if(scanned.truncated) alert("Some folders were too large to check completely. Choose a smaller folder to scan.");
    selection();
    if(page==="start" && (document.activeElement===root || document.activeElement===document.body)) start.focus({preventScroll:true});
  }
  async function scan(folder=false,refresh=false) {
    const id=++generation;
    const prior=new Map(candidates.map(g=>[g.slug,chosen.has(g.slug)]));
    const current=()=>!closed && id===generation;
    scanning=true;
    start.textContent="Checking games…";
    start.disabled=true;
    $("#setup-note").textContent="You can skip setup and import later from Library.";
    alert();
    progress({stage:"start"});
    let installed;
    try {
      const data=await Promise.all([discovery.read(folder,refresh,p=>{if(current())progress(p);}),pb.getInstalled()]);
      if (!current()) return;
      [scanned,installed]=data;
      if (!scanned) throw Error();
      ({candidates,hasGames}=reviewScan(scanned,installed));
    } catch {
      if (!current()) return;
      scanned={error:true}; candidates=[];
    }
    chosen=new Set(candidates.filter(g=>prior.get(g.slug) ?? !g.review).map(g=>g.slug));
    sync=!!scanned.syncing;
    results();
  }
  let filter="", returnFocus;
  const pageSize=50;
  function selectedCount() {
    $("#setup-done").textContent="Done · "+count(draft.size)+" selected";
  }
  function matches() {
    const text=search.value.trim().toLowerCase();
    return candidates.filter(g=>(!filter || category(g)===filter) &&
      (g.title+" "+(g.provider || "")).toLowerCase().includes(text));
  }
  function rows() {
    const items=matches();
    $("#setup-select").hidden=filter==="review";
    const visible=items.slice(offset,offset+pageSize);
    listing.innerHTML=visible.map(g=>`<label><input type="checkbox" value="${esc(g.slug)}" ${draft.has(g.slug)?"checked":""}>
      <span>${esc(g.title)}<small>${esc([g.provider, categories[category(g)][0],g.reviewPath].filter(Boolean).join(" · "))}</small></span></label>`).join("") || "<p>No matching games.</p>";
    listing.scrollTop=0;
    $("#setup-prev").hidden=offset===0;
    $("#setup-next").hidden=offset+pageSize>=items.length;
    $("#setup-range").textContent=(filter?categories[filter][0]+" · ":"")+(items.length ?
      count(offset+1)+"–"+count(offset+visible.length)+" of "+count(items.length) : "0 games");
    selectedCount();
  }
  function review(key="") {
    returnFocus=document.activeElement;
    filter=key;
    draft=new Set(chosen);
    auto.checked=sync;
    $("#setup-auto-row").hidden=!!scanned.syncing || !candidates.some(g=>g.autoSource);
    search.value="";
    offset=0;
    rows();
    go("choose",search);
  }
  $("#setup-review").onclick=()=>review();
  search.oninput=()=>{offset=0;rows();};
  $("#setup-prev").onclick=()=>{offset-=pageSize;rows();listing.querySelector("input")?.focus();};
  $("#setup-next").onclick=()=>{offset+=pageSize;rows();listing.querySelector("input")?.focus();};
  listing.onchange=event=>{
    const box=event.target;
    if(box.checked) draft.add(box.value); else draft.delete(box.value);
    selectedCount();
  };
  $("#setup-select").onclick=()=>{for(const g of matches()) if (!g.review) draft.add(g.slug); rows();};
  $("#setup-clear").onclick=()=>{for(const g of matches()) draft.delete(g.slug); rows();};
  $("#setup-done").onclick=()=>{
    chosen=draft; sync=auto.checked; results(); go("start",start);
  };
  $("#setup-cancel").onclick=()=>go("start",returnFocus);
  $("#setup-retry").onclick=()=>scan(false,true);
  $("#setup-folder").onclick=()=>scan(true,true);
  $("#setup-dir").onclick=async()=>{
    try {
      const picked=await pb.chooseDirectory(gamesDir);
      if (!picked || closed) return;
      await pb.saveSettings({gamesDir:picked});
      gamesDir=picked;
      $("#setup-dir-note").textContent=picked;
      const field=document.getElementById("set-games-dir");
      if(field) field.value=picked;
      markViewDirty(views.settings);
    } catch { alert("Couldn’t change the install folder. Choose another location."); }
  };
  $("#setup-account").onclick=()=>void pb.signIn().catch(()=>alert("Couldn’t open sign-in. Try again from Settings."));
  function account() {
    if(closed)return;
    const {connected,username,userId}=state.accountState;
    const id=connected ? userId || "signed-in" : "guest";
    $("#setup-account-note").textContent=connected ? (username ? "Signed in as "+username : "Signed in") : "Sync your installs and play with friends.";
    $("#setup-account").hidden=!!connected;
    if (id===owner) return;
    const first=owner===undefined;
    owner=id;
    if (first || busy) return;
    discovery.clear();
    if(page==="choose") go("start",root);
    candidates=[]; chosen.clear();
    void scan();
  }
  document.addEventListener("pass-access",()=>queueMicrotask(account),options);
  if(info.components.length) {
    const load=setupTools($('[data-page="tools"]'),info,lock,()=>{
      $("#setup-tools-note").textContent=count($(".pb-setup-cards").querySelectorAll(".pb-setup-installed").length)+
        " of "+info.components.length+" installed";
    });
    $("#setup-tools").onclick=()=>{
      go("tools",$("[data-tools-back]"));
      void load();
    };
    $("[data-tools-back]").onclick=()=>go("start",$("#setup-tools"));
  }

  function dismiss() {
    closed=true; open=false; abort.abort();
    root.close();
    root.remove();
    quietTrailers(false,root);
  }
  async function finish(outcome,destination) {
    lock(true);
    try { await pb.completeFirstRunSetup(outcome,exclusions); }
    catch {
      lock(false);
      alert("Setup couldn’t save on this device. You can still close this screen.");
      skip.onclick=dismiss;
      return;
    }
    if(closed) return;
    dismiss();
    if(destination) await api.navigateTo(destination.view,destination.params);
  }
  skip.onclick=()=>finish("skipped");
  function back() {
    if (busy) return;
    if (page==="choose") $("#setup-cancel").click();
    else if (page==="tools") $("[data-tools-back]").click();
    else skip.click();
  }
  root.oncancel=e=>{e.preventDefault();back();};
  root.onkeydown=e=>{
    if(e.key==="Escape"){ e.preventDefault();e.stopPropagation();if(!e.repeat)back(); }
  };
  window.addEventListener("keydown",e=>{
    if(e.key==="F9" || e.key==="F10"){e.preventDefault();e.stopImmediatePropagation();}
  },{...options,capture:true});
  window.addEventListener("pb-setup-interrupt",dismiss,options);
  start.onclick=async()=>{
    if (busy || scanning) return;
    exclusions=candidates.filter(g=>!g.uninstalled && !chosen.has(g.slug)).map(g=>g.slug);
    if(!chosen.size) return finish("continued",force?null:{view:hasGames?"library":"games"});
    const slugs=[...chosen];
    lock(true);
    alert();
    const installed=candidates.filter(g=>!g.uninstalled && chosen.has(g.slug)).length;
    progress(installed ? {stage:"verify",checked:0,total:installed} : {stage:"save"});
    start.textContent="Adding games…";
    let result;
    try {
      result=await pb.addScannedGames(slugs,(checked,total)=>{
        if(!closed) progress(checked<total ? {stage:"verify",checked,total} : {stage:"save"});
      },scanned.localScan,sync);
      imported(scanned,result);
      for (const key of ["ownedStore","installed","cloudLibrary"]) cacheInvalidate(key);
      markViewDirty(views.library,views.home);
    } catch {
      discovery.clear();
      if(closed) return;
      lock(false);
      results();
      alert("Couldn’t add your games. Scan again or try later from Library.");
      $("#setup-retry").focus();
      return;
    }
    if(closed) return;
    const added=result.added.length;
    const message="Added "+games(added)+".";
    hasGames=hasGames || added>0;
    if(result.warning || added!==slugs.length) {
      lock(false);
      const saved=new Set(result.added.map(g=>g.slug));
      candidates=candidates.filter(g=>!saved.has(g.slug));
      chosen.clear();
      results();
      alert(message+" "+(result.warning || "Some games couldn’t be verified. Scan again to retry."));
      return;
    }
    chosen.clear();
    setStatus(message+(result.localCount?" Find uninstalled games in Owned.":""));
    await finish("imported",{view:"library",params:{section:result.localCount===added?"owned":undefined,force:true}});
  };
  document.body.append(root);
  root.showModal();
  quietTrailers(true,root);
  root.focus({preventScroll:true});
  account();
  void scan();
}
