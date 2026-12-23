export { rankGames } from "./gameSearch.mjs";
import { steamArt } from "./steamArt.mjs";
export { steamArt };
export { installedGameOwner } from "./gameIdentity.mjs";
export function parseLibraryFile(text, filename) {
  const value = JSON.parse(text.replace(/^\uFEFF/, ""));
  if (["playnite", "file", "galaxy", "legendary", "epic-reviewed"].includes(value?.source) && Array.isArray(value.games)) {
    return { source: value.source, ...(value.source==="galaxy" && value.accountRef ? {accountRef:value.accountRef} : {}), games: value.games.map(({store,id,title,playniteId,coverUrl,epicArtifact}) => ({
      ...(epicArtifact ? {epicArtifact} : {}),
      store, id: String(id ?? ""), title, ...(coverUrl ? {coverUrl} : {}), ...(playniteId ? {playniteId} : {}),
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
    <form><label>Public Steam profile link or SteamID64
    <input name="steamId" maxlength="256" placeholder="steamcommunity.com/id/…" autocomplete="off" required></label>
    <button>Import Steam stats</button></form>
    <small>Steam updates your public games and playtime. Enable achievements separately for each profile.</small></details>
    <div data-local><strong>Epic, GOG and more</strong><p></p></div>
    <div data-devices></div>
    <details><summary>Advanced imports</summary>
    <p>Choose a Heroic library, a Legendary list or a <a href="https://playbound.club/library-owned/PlayBoundLibrary.pext">Playnite export</a>. A new file replaces the list from the same source.</p>
    <label>Library JSON <input type="file" accept=".json,application/json"></label></details>
    <p role="status" aria-live="polite"></p></section>`;
  const status=root.querySelector("[role=status]");
  const list=root.querySelector("[data-accounts]");
  const form=root.querySelector("form");
  const local=root.querySelector("[data-local]");
  const area=root.querySelector(".pb-connections");
  // Leave the launcher's on-device import and sync flow unchanged.
  const web=!desktop;
  const file=root.querySelector("[type=file]");
  const exporter=root.querySelector("a");
  const steam=root.querySelector("[data-steam]");
  const devices=root.querySelector("[data-devices]");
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
    options.setupWeb?.({connect,tools,drawer});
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
  const names={"steam-profile":"Steam",steam:"Steam",galaxy:"GOG Galaxy",playnite:"Playnite","heroic-gog":"GOG · Heroic","heroic-epic":"Epic · Heroic","heroic-amazon":"Amazon · Heroic",file:"File",legendary:"Epic · Legendary","epic-reviewed":"Epic · Confirmed by you"};
  function paint(data){
    const accounts=data.accounts||[];
    const expanded=new Set(Array.from(list.querySelectorAll("[data-manage][aria-expanded=true]"),el=>el.dataset.manage));
    const active=document.activeElement;
    const focused=web && list.contains(active) && active.closest("article")?.dataset.id;
    const focusKey=focused && active.dataset.focusKey;
    list.replaceChildren();
    const main=accounts.find(a=>a.steamId);
    if(web){
      connect.open=!accounts.length;
      connect.querySelector("summary").textContent=accounts.length?"Connect another account":"Connect an account";
    }
    steam.open=web || !main;
    steam.querySelector("summary").hidden=web || !main;
    for(const item of accounts){
      const box=add(list,"article","");
      const name=names[item.source]||item.source;
      const identity=item.steamId || item.hint;
      const count=(item.count??0).toLocaleString()+(item.count===1?" game":" games");
      let controls,actions,settings=box;
      if(web){
        box.dataset.id=item.id;
        const head=add(box,"header","");
        const copy=add(head,"div","");
        const duplicate=accounts.some(a=>a!==item && (names[a.source]||a.source)===name);
        add(copy,"strong",name+(duplicate && identity?" · …"+String(identity).slice(-4):""));
        const total=main===item && options.formatMinutes?.(data.steam?.minutes);
        add(copy,"span",(item.library?count:"Hidden from library")+(total?" · "+total:""));
        if(item.issue) add(copy,"small","Sync failed. Showing your last saved games.").className="pb-sync-error";
        else if(item.updatedAt){
          const date=new Date(item.updatedAt);
          const day=date.toDateString()===new Date().toDateString()?"today":date.toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"});
          add(copy,"small","Synced "+day+" at "+date.toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit"}));
        }
        actions=add(head,"div","");
        const manage=add(actions,"button","Manage");
        manage.type="button";
        manage.dataset.manage=item.id;
        manage.setAttribute("aria-label","Manage "+copy.firstChild.textContent);
        settings=add(box,"div","");
        settings.className="pb-account-settings";
        function expand(open){
          settings.hidden=!open;
          manage.setAttribute("aria-expanded",String(open));
        }
        expand(expanded.has(item.id));
        manage.onclick=()=>expand(settings.hidden);
        if(identity)add(settings,"small",(item.steamId?"Steam ID ":"Account ")+identity);
        controls=add(settings,"div","");
        controls.className="pb-account-controls";
      }else{
        add(box,"strong",name+(identity?" · "+identity:""));
        add(box,"small",(item.library?count:"Hidden from Owned")+
          (item.updatedAt?" · Last synced "+new Date(item.updatedAt).toLocaleString():"")+(item.issue?" · Refresh failed. Kept your last sync.":""));
        controls=add(box,"div","");
      }
      async function change(operation,enabled){
        const result=await profile({action:"connection",operation,id:item.id,revision:item.revision,enabled});
        if(result?.error)throw Error(result.error);
        await refresh();
      }
      const toggle=(name,key)=>{
        const label=add(controls,"label","");
        const check=add(label,"input","");check.type="checkbox";check.checked=item[key];
        check.dataset.focusKey=key;
        check.onchange=()=>{check.checked=item[key];void work(()=>change(key,!item[key]))};
        label.append(" "+name);
      };
      toggle(web?"Show games in my library":"Owned","library");
      if(item.steamId){
        add(settings,"small","Public Steam profile. Steam checks access when you install.");
        toggle(web?"Show Steam achievements":"Achievements","achievements");
        if(item!==main)button(controls,"Use for stats",()=>change("select"));
        else if(!web || accounts.filter(a=>a.steamId).length>1)add(controls,"small","Used for stats");
        const sync=button(actions||controls,"Sync now",()=>change("refresh"));
        if(web){
          sync.dataset.focusKey="sync";
          actions.prepend(sync);
        }
      }
      if(item.source==="galaxy"&&item.achievements)button(controls,"Remove linked achievements",()=>change("achievements",false));
      if(item.auto)button(controls,"Stop auto-sync",()=>change("stopSync"));
      const confirmBox=add(settings,"div","");
      confirmBox.hidden=true;
      add(confirmBox,"span","Remove this connection, its library and linked progress? Your installed games, saves and PlayBound history stay in place.");
      const confirmButton=button(confirmBox,"Remove connection",()=>change("disconnect"));
      button(confirmBox,"Keep connected",()=>{confirmBox.hidden=true;disconnect.focus();return "Kept this connection."});
      const disconnect=button(controls,"Disconnect",()=>{confirmBox.hidden=false;confirmButton.focus();return "Confirm removal below."});
      if(web){
        disconnect.className="pb-disconnect";
        options.accountProgress?.(box,item,main,data);
        if(focused===item.id){
          const target=Array.from(box.querySelectorAll("[data-focus-key]")).find(el=>el.dataset.focusKey===focusKey);
          (target||box.querySelector("[data-manage]")).focus({preventScroll:true});
        }
      }
    }
    if(focused && !accounts.some(a=>a.id===focused))connect?.querySelector("summary").focus({preventScroll:true});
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
    ?"Update Galaxy, Heroic or Playnite first. Choose which libraries to share with your PlayBound account."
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
    if(desktop?.legendaryLibrary)button(local,"Read Epic with Legendary",async()=>preview([await desktop.legendaryLibrary()]));
  }
  const devicePath="/api/library/store-devices";
  async function showDevices(result){
    devices.replaceChildren();
    if(!result?.devices)return;
    add(devices,"strong","Install from another device");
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
  file.onchange=()=>work(async()=>{
    const selected=file.files[0];file.value="";
    if(!selected||selected.size>12000000)throw Error("Choose a library file smaller than 12 MB.");
    const result=await request(parseLibraryFile(await selected.text(),selected.name));
    await refresh();return result.count+" games imported.";
  });
  exporter.onclick=e=>{e.preventDefault();void openLink(exporter.href)};
  try {
    const data=options.initial || await (options.reload ? options.reload() : request());
    paint(data);
    status.textContent=data.warning || "";
  }catch(e){status.textContent=e.message}
}
