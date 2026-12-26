export { rankGames } from "./gameSearch.mjs";
import { steamArt } from "./steamArt.mjs";
export { steamArt };
export { installedGameOwner } from "./gameIdentity.mjs";
// GOG Galaxy's own names for the stores a player connected to it.
const GALAXY_STORES={epic:"Epic",xboxone:"Xbox",uplay:"Ubisoft",origin:"EA",battlenet:"Battle.net",amazon:"Amazon",humble:"Humble",itch:"itch.io",psn:"PlayStation",rockstar:"Rockstar"};
export function parseLibraryFile(text, filename) {
  const value = JSON.parse(text.replace(/^\uFEFF/, ""));
  if (["playnite", "file", "galaxy", "legendary", "epic-reviewed"].includes(value?.source) && Array.isArray(value.games)) {
    return { source: value.source, ...(value.source==="galaxy" && value.accountRef ? {accountRef:value.accountRef} : {}), games: value.games.map(({store,id,title,playniteId,coverUrl,epicArtifact}) => ({
      ...(epicArtifact ? {epicArtifact} : {}),
      store: value.source==="galaxy" ? GALAXY_STORES[store] || store : store, id: String(id ?? ""), title, ...(coverUrl ? {coverUrl} : {}), ...(playniteId ? {playniteId} : {}),
    })) };
  }
  const store = /gog/i.test(filename) ? "GOG" : /nile|amazon/i.test(filename) ? "Amazon" : /legendary|epic/i.test(filename) ? "Epic" : "";
  const list = value?.library ?? value?.games ?? value;
  if (!store || !Array.isArray(list)) throw new Error("Choose a PlayBound export or a Heroic GOG, Epic or Amazon library JSON file.");
  const games = list.filter(game=>game && !game.is_dlc && !game.isDlc && !game.metadata?.mainGameItem).map(game=>{
    const id = String(game.app_name ?? game.id ?? game.product?.id ?? "");
    const parts = [game.namespace ?? game.metadata?.namespace, game.catalog_item_id ?? game.metadata?.id, id];
    const artifact = store==="Epic" && parts.every(part=>typeof part==="string" && /^[\w-][\w.-]{0,127}$/.test(part));
    return {store,id,title:game.title ?? game.app_title ?? game.product?.title ?? game.metadata?.title,
      ...(artifact ? {epicArtifact:parts.join(":")} : {}),
      coverUrl:game.art_cover || game.art_square || game.product?.productDetail?.iconUrl || undefined};
  });
  return {source:filename==="legendary.json"?"legendary":"heroic-"+store.toLowerCase(),games};
}

import { ownedStoreSlug as storeSlug, uniqueOwnedStoreGames as uniqueStoreGames, ownedStoreActions as storeActions } from "./storeModel.mjs";
export { connectedStoreIndex, storeProductIds } from "./storeModel.mjs";
export { storeSlug, uniqueStoreGames, storeActions };

export function coverSources(game) {
  const origin = location.protocol === "file:" ? "https://playbound.club" : location.origin;
  const base = origin + "/api/library/artwork/";
  const store = /^gog(?:\.com| galaxy)?$/i.test(game.store) ? "gog" : /^steam$/i.test(game.store) ? "steam" : "";
  const microsoft = /^(?:xbox(?: game pass)?|microsoft(?: store)?|windows store)$/i.test(game.store) && /^[a-z0-9]{12}$/i.test(game.id);
  const exact = microsoft ? base + "custom-xbox-" + game.id.toUpperCase() : store && /^[1-9]\d{0,15}$/.test(game.id) ? base + "custom-" + store + "-" + game.id : "";
  if (store === "steam" && exact) return steamArt(storeSlug(game), game.coverUrl, origin);
  return [...new Set([game.coverUrl, exact, base + "custom-title-lookup?title=" + encodeURIComponent(game.title)].filter(Boolean))];
}

// Only an explicitly labelled sign-in action may open a store window.
const STORE_ROWS = [
  ["steam", "Steam", "Use the Steam account running on this PC to sync public games and playtime."],
  ["gog", "GOG", "Read the library already synced by GOG Galaxy on this PC."],
  ["amazon", "Amazon Games", "Read games and Prime claims from the Amazon Games app on this PC."],
  ["epic", "Epic Games"], ["ea", "EA"], ["battlenet", "Battle.net"],
  ["humble", "Humble Bundle"], ["itch", "itch.io"], ["playstation", "PlayStation"],
];

export function mountStoreImports(root, {connected=()=>true, onImported=()=>{}}={}) {
  const desktop = window.playbound;
  root.classList.add("pb-store-imports");
  root.replaceChildren();
  function make(host, tag, text = "") {
    const el = document.createElement(tag);
    el.textContent = text;
    host.append(el);
    return el;
  }
  make(root, "strong", "Add a store library");
  if (!connected()) {
    make(root, "p", "Sign in to PlayBound to sync owned games across devices. Installed games can be added without signing in.");
    const button = make(root, "button", "Sign in to PlayBound");
    button.type = "button";
    button.onclick = () => void desktop.signIn();
    return;
  }
  const row = make(root, "div");
  const picker = make(row, "select");
  picker.setAttribute("aria-label", "Store library");
  for (const [id, name] of STORE_ROWS) make(picker, "option", name).value = id;
  const action = make(row, "button");
  action.type = "button";
  const description = make(root, "p");
  const status = make(root, "p");
  status.setAttribute("role", "status");
  const other = make(root, "details");
  const summary = make(other, "summary");
  make(other, "p", "For a private library or a different account, you can sign in once in a separate PlayBound window. Your password isn’t saved by PlayBound.");
  const login = make(other, "button");
  login.type = "button";
  function render() {
    const [store, name, local] = STORE_ROWS[picker.selectedIndex];
    status.textContent = "";
    description.textContent = local || "Sign in to " + name + " in a PlayBound window to include games you haven’t installed.";
    action.textContent = local ? "Import games from " + name : "Sign in to " + name;
    action.onclick = () => run(store, name, !local);
    other.hidden = !["steam", "gog"].includes(store);
    other.open = false;
    summary.textContent = "Other " + name + " import options";
    login.textContent = "Sign in to " + name;
    login.onclick = () => run(store, name, true);
  }
  async function run(store, name, interactive) {
    if (action.disabled) return;
    picker.disabled = action.disabled = login.disabled = true;
    status.textContent = interactive ? "Waiting for " + name + " sign-in…" : "Checking " + name + "…";
    try {
      const result = await desktop.importOwnedStore(store, interactive);
      if (result.status === "canceled") {
        status.textContent = "Import canceled. Nothing changed.";
      } else if (result.status === "private") {
        status.textContent = "Steam returned no visible games. If your game list isn’t public, you can still add installed games with Import your games. Your saved library hasn’t changed.";
      } else if (result.status === "unavailable") {
        status.textContent = "No local " + name + " library was available. You can still use Import your games for installed titles.";
      } else if (result.status === "imported") {
        status.textContent = result.count.toLocaleString() + (result.count === 1 ? " game" : " games") + " imported from " + name +
          (result.account ? " (account ending " + result.account + ")" : "") + ". Find " + (result.count === 1 ? "it" : "them") + " in Owned.";
        other.open = false;
        await onImported(store);
      }
    } catch (error) {
      status.textContent = String(error?.message || error).replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, "") || "Couldn’t import your games. Try again.";
    } finally {
      picker.disabled = action.disabled = login.disabled = false;
    }
  }
  picker.onchange = render;
  render();
}

// The same panel is mounted by Profile, Owned and the achievements tab.
async function api(path,body) {
  const res=await fetch(path,body ? {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)} : {cache:"no-store"});
  const result=await res.json();
  if(!res.ok)throw Error(result.error||"Couldn’t load connected accounts.");
  return result;
}
export async function mountOwned(root, request, openLink, localLibraries, options={}) {
  const desktop=window.playbound;
  const profile=options.profile || desktop?.gamingProfile || (body=>api("/api/me/gaming-profile",body));
  request ||= desktop?.ownedStoreLibrary || (body=>api("/api/library/owned",body));
  openLink ||= desktop?.openExternal || (url=>{window.location.href=url});
  localLibraries ||= desktop?.localStoreLibraries;
  root.classList.add("pb-owned");
  root.innerHTML=`<section class="pb-connections">
    <div data-accounts></div>
    <details data-steam open><summary>Add another Steam profile</summary>
    <form><label>Public Steam profile link or 17-digit ID
    <input name="steamId" maxlength="256" placeholder="steamcommunity.com/id/…" autocomplete="off" required></label>
    <button>Import Steam stats</button></form>
    <small>Make your Steam profile and game details public to sync games and playtime. You can turn on achievements after connecting.</small></details>
    <div data-local><strong>Epic, GOG and more</strong><p></p></div>
    <div data-devices></div>
    <details><summary>Advanced imports</summary>
    <p>Choose a Heroic library, a Legendary list or a <a href="https://playbound.club/library-owned/PlayBoundLibrary.pext">Playnite export</a>. A new file replaces the list from the same source.</p>
    <label>Library JSON <input type="file" accept=".json,application/json"></label></details>
    <p role="status" aria-live="polite"></p></section>`;
  const status=root.querySelector("[role=status]");
  const list=root.querySelector("[data-accounts]");
  const form=root.querySelector("form");
  const steam=root.querySelector("[data-steam]");
  const local=root.querySelector("[data-local]");
  const area=root.querySelector(".pb-connections");
  const devices=root.querySelector("[data-devices]");
  const web=!desktop&&!options.profileLayout;
  let connect;
  if(web){
    area.classList.add("pb-web-accounts");
    function drawer(title){
      const section=add(area,"details","");
      section.className="pb-account-drawer";
      add(section,"summary",title);
      return section;
    }
    const files=area.querySelector("details:not([data-steam])");
    connect=drawer("Connect an account");
    connect.append(steam,local);
    form.querySelector("label").firstChild.textContent="Steam profile link or ID";
    form.querySelector("button").textContent="Connect Steam";
    steam.querySelector("small").textContent="Set your Steam profile and game details to public to sync games and playtime.";
    local.querySelector("strong").textContent="Epic, GOG and other stores";
    const tools=drawer("Devices and file imports");
    files.querySelector("summary").textContent="Import a game library";
    tools.append(devices,files);
    area.insertBefore(status,connect);
  }
  // In the launcher, one click replaces pasting a profile link.
  const oneClick=!!desktop?.importOwnedStore;
  if(oneClick){
    area.querySelector("details:not([data-steam])").append(steam);
    steam.open=false;
    steam.querySelector("summary").textContent="Add a public Steam profile by link";
    local.querySelector("strong").textContent="Playnite, Heroic and other libraries";
  }
  let busy=false;
  function add(host,tag,text) {
    const el=document.createElement(tag);el.textContent=text;host.append(el);return el;
  }
  async function work(fn){
    if(busy)return;
    busy=true;area.setAttribute("aria-busy","true");status.textContent="Checking…";
    try { status.textContent=await fn() || "Saved."; }
    catch(e){ status.textContent=e.message||"We couldn’t update your account. Try again."; }
    finally{busy=false;area.removeAttribute("aria-busy")}
  }
  function button(host,text,fn){
    const el=add(host,"button",text);el.type="button";el.onclick=()=>work(fn);return el;
  }
  const names={"steam-profile":"Steam","steam-account":"Steam",steam:"Steam","gog-account":"GOG","epic-account":"Epic","ea-account":"EA","battlenet-account":"Battle.net","amazon-account":"Amazon","humble-account":"Humble","itch-account":"itch.io","playstation-account":"PlayStation",galaxy:"GOG Galaxy",playnite:"Playnite","heroic-gog":"GOG · Heroic","heroic-epic":"Epic · Heroic","heroic-amazon":"Amazon · Heroic",file:"File",legendary:"Epic · Legendary","epic-reviewed":"Epic · Confirmed by you"};
  function libraryRow(list,item,name,{accounts},_main,expanded){
    const box=add(list,"article","");
    const identity=item.steamId || item.hint;
    const count=(item.count??0).toLocaleString()+(item.count===1?" game":" games");
    const head=add(box,"header","");
    const copy=add(head,"div","");
    const duplicate=accounts.some(a=>a!==item && (names[a.source]||a.source)===name);
    add(copy,"strong",name+(duplicate && identity?" · …"+String(identity).slice(-4):""));
    add(copy,"span",item.library?count:"Hidden from library");
    if(item.issue) add(copy,"small","Sync failed. Showing your last saved games.").className="pb-sync-error";
    else if(item.updatedAt){
      const date=new Date(item.updatedAt);
      const day=date.toDateString()===new Date().toDateString()?"today":date.toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"});
      add(copy,"small","Synced "+day+" at "+date.toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit"}));
    }
    const actions=add(head,"div","");
    const manage=add(actions,"button","Manage");
    manage.type="button";
    manage.setAttribute("aria-label","Manage "+copy.firstChild.textContent);
    const settings=add(box,"div","");
    settings.className="pb-account-settings";
    function expand(open){
      settings.hidden=!open;
      manage.setAttribute("aria-expanded",String(open));
    }
    expand(expanded);
    manage.onclick=()=>expand(settings.hidden);
    if(identity)add(settings,"small",(item.steamId?"Steam ID ":"Account ")+identity);
    return {body:settings,actions,toggle:manage};
  }
  function paint(data){
    const {accounts=[]}=data;
    // A refresh rebuilds the list. Preserve open settings and keyboard focus by account ID.
    const expanded=new Set(Array.from(list.querySelectorAll("[data-account][aria-expanded=true]"),el=>el.dataset.account));
    const focused=list.contains(document.activeElement)?document.activeElement.dataset.control:null;
    list.replaceChildren();
    const main=accounts.find(a=>a.steamId);
    if(web){
      connect.open=!accounts.length;
      connect.querySelector("summary").textContent=accounts.length?"Connect another account":"Connect an account";
    }
    if(!oneClick)steam.open=web || !main;
    steam.querySelector("summary").hidden=web || (!oneClick && !main);
    const layout=options.profileLayout;
    if(layout&&!main)layout.account(list,null,"Steam").body.append(steam);
    for(const item of accounts){
      const name=names[item.source]||item.source;
      const renderRow=web?libraryRow:layout?.account;
      const row=renderRow?.(list,item,name,data,item===main,expanded.has(item.id));
      if(row)row.toggle.dataset.account=item.id;
      const box=row?.body || add(list,"article","");
      if(!row){
        add(box,"strong",name+(item.steamId?" · "+item.steamId:item.hint?" · "+item.hint:""));
        add(box,"small", (item.library?item.count.toLocaleString()+" games":"Hidden from Owned")+
          (item.updatedAt?" · Last synced "+new Date(item.updatedAt).toLocaleString():"")+(item.issue?" · Refresh failed. Kept your last sync.":""));
      }
      const controls=add(box,"div","");
      if(web)controls.className="pb-account-controls";
      function rememberFocus(el,key){
        if(!row)return;
        el.dataset.control=item.id+"-"+key;
        if(focused===el.dataset.control)el.focus({preventScroll:true});
      }
      async function change(operation,enabled){
        const result=await profile({action:"connection",operation,id:item.id,revision:item.revision,enabled});
        if(result?.error)throw Error(result.error);
        await refresh();
      }
      const toggle=(name,key)=>{
        const label=add(controls,"label","");
        const check=add(label,"input","");check.type="checkbox";check.checked=item[key];
        rememberFocus(check,key);
        check.onchange=()=>{check.checked=item[key];void work(()=>change(key,!item[key]))};
        label.append(" "+name);
      };
      toggle(row?"Show in Owned":"Owned","library");
      if(item.steamId){
        add(box,"small","Public Steam profile. Steam checks access when you install.");
        toggle(row?"Show achievements":"Achievements","achievements");
        if(item!==main)button(controls,"Use for stats",()=>change("select"));
        else if(!row || (web && accounts.filter(a=>a.steamId).length>1))add(controls,"small","Used for stats");
        const sync=button(row?.actions||controls,"Sync now",()=>change("refresh"));
        if(row)row.actions.prepend(sync);
        if(web)sync.dataset.focusKey="sync";
        rememberFocus(sync,"refresh");
      }
      if(item.source==="galaxy"&&item.achievements)button(controls,"Remove linked achievements",()=>change("achievements",false));
      if(item.auto)button(controls,"Stop auto-sync",()=>change("stopSync"));
      const confirmBox=add(box,"div","");
      confirmBox.hidden=true;
      add(confirmBox,"span","Remove this connection, its library and linked progress? Your installed games, saves and PlayBound history stay in place.");
      const confirmButton=button(confirmBox,"Remove connection",()=>change("disconnect"));
      button(confirmBox,"Keep connected",()=>{confirmBox.hidden=true;disconnect.focus();return "Kept this connection."});
      const disconnect=button(controls,"Disconnect",()=>{confirmBox.hidden=false;confirmButton.focus();return "Confirm removal below."});
      if(web)disconnect.className="pb-disconnect";
      if(layout&&item===main)box.append(steam);
    }
  }
  async function refresh(){
    document.dispatchEvent(new Event("pb-accounts-changed"));
    options.onChange?.();
    const data=options.reload ? await options.reload() : await request();
    paint(data);
  }
  form.onsubmit=e=>{
    e.preventDefault();
    void work(async()=>{
      const reply=await profile({action:"steam",profile:form.elements.steamId.value.trim()});
      if(reply.error)throw Error(reply.error);
      form.reset();await refresh();
      return "Steam connected. Your public games are in Owned.";
    });
  };
  local.querySelector("p").textContent=localLibraries
    ?"Choose which libraries to share with PlayBound. For Xbox, Ubisoft and Rockstar, use a linked GOG Galaxy library or a Playnite export."
    :web?"Use the PlayBound launcher to sync games from your computer, or import a file under Devices and file imports.":"Open Connected accounts in the PlayBound launcher to sync from your computer. You can also import a file below.";
  if(localLibraries){
    const choices=add(local,"div","");
    const preview=async files=>{
      choices.replaceChildren();
      let found=0;
      for(const file of files){
        if(file.issue){ add(choices,"small",file.issue);continue; }
        try{
          const library=parseLibraryFile(file.text,file.name);
          if(!library.games.length)continue;
          found++;
          const line=add(choices,"div","");
          add(line,"span",(names[library.source]||library.source)+" · "+library.games.length+" games");
          if(library.source==="epic-reviewed"){
            const review=add(line,"details","");
            add(review,"summary","Review Epic games");
            add(review,"p","This PC’s Epic catalog can include games from other accounts or games you’ve browsed. Select only games you own. Saving replaces your previous Epic selection.");
            const grid=add(review,"div","");
            grid.className="pb-epic-choices";
            const selected=new Map();
            const save=button(review,"Save selected",async()=>{
              await request({source:library.source,games:[...selected.values()]});
              line.remove();await refresh();
              return selected.size+" Epic games imported.";
            });
            save.disabled=true;
            for(const game of library.games){
              const label=add(grid,"label","");
              const check=add(label,"input","");check.type="checkbox";
              label.append(game.title);
              check.onchange=()=>{
                if(check.checked)selected.set(game.id,game);else selected.delete(game.id);
                save.disabled=!selected.size;save.textContent="Save selected ("+selected.size+")";
              };
            }
            continue;
          }
          let awards;
          if(library.source==="galaxy"&&library.accountRef&&desktop?.galaxyProgress){
            const label=add(line,"label","");awards=add(label,"input","");awards.type="checkbox";label.append(" Include GOG achievements");
            add(line,"small","Leaving this off removes previously synced achievement data for this Galaxy account from PlayBound.");
          }
          const save=async auto=>{
            if(awards?.checked){
              const data=await desktop.galaxyProgress();
              if(data.accountRef!==library.accountRef)throw Error("Your Galaxy account changed. Read your libraries again.");
              library.progress=data.progress;
            }else delete library.progress;
            const result=await request({...library,...(auto?{auto:true}:{})});
            line.remove();await refresh();
            return result.count+" games synced to Owned.";
          };
          button(line,"Import once",()=>save(false));
          if(library.accountRef)button(line,"Keep in sync on this PC",()=>save(true));
        }catch{add(choices,"small","Couldn’t read "+file.name+". Refresh that store and try again.");}
      }
      return found?"Select a library to import.":"No libraries found. Refresh your store or import a file below.";
    };
    button(local,"Sync libraries on this device",async()=>preview(await localLibraries()));
    if(oneClick){
      const stores=document.createElement("div");
      list.after(stores);
      mountStoreImports(stores,{connected:options.connected,onImported:refresh});
    }
    if(desktop?.legendaryLibrary)button(local,"Read Epic with Legendary",async()=>preview([await desktop.legendaryLibrary()]));
  }
  const devicePath="/api/library/store-devices";
  async function showDevices(result){
    devices.replaceChildren();
    if(!result?.devices)return;
    if(!options.profileLayout)add(devices,"strong","Install from another device");
    if(!result.devices.length&&!desktop)add(devices,"p","Open Connected accounts on the computer you want to install on and allow requests there.");
    for(const pc of result.devices){
      const line=add(devices,"div","");
      add(line,"span",pc.name+" · "+(Date.now()-pc.seen<90000?"Online":"Last seen "+new Date(pc.seen).toLocaleString()));
      button(line,"Stop requests",async()=>{
        if(!confirm("Stop requests and clear the install queue for "+pc.name+"?"))return "No changes.";
        if(desktop)await showDevices(await desktop.disableStoreDevice());
        else {await api(devicePath,{action:"disable",device:pc.id});await showDevices(await api(devicePath));}
        options.onChange?.();
      }).hidden=!!desktop && pc.id!==result.local;
    }
    if(desktop?.enableStoreDevice && !result.devices.some(d=>d.id===result.local))button(devices,"Allow requests on this computer",async()=>showDevices(await desktop.enableStoreDevice()));
  }
  if(!desktop||desktop.storeDevices)void (desktop?desktop.storeDevices():api(devicePath)).then(showDevices).catch(()=>{});
  const file=root.querySelector("[type=file]");
  file.onchange=()=>work(async()=>{
    const selected=file.files[0];file.value="";
    if(!selected||selected.size>12000000)throw Error("Choose a library file smaller than 12 MB.");
    const result=await request(parseLibraryFile(await selected.text(),selected.name));
    await refresh();return result.count+(result.count===1?" game imported.":" games imported.");
  });
  const exporter=root.querySelector("a");
  exporter.onclick=e=>{e.preventDefault();void openLink(exporter.href)};
  options.profileLayout?.extras({area,local,devices,library:file.closest("details")});
  try {
    const data=options.initial || await (options.reload ? options.reload() : request());
    paint(data);
    status.textContent=data.warning || "";
  }catch(e){status.textContent=e.message}
}
