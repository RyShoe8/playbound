// The desktop and companion load this module independently. Never inject into a game.
import {partyBlocker} from "./library-owned/partyChoice.mjs";
import {quietTrailers} from "./hlsVideo.js";
import {wireController} from "./controllerNavigation.js";
let syncPad, swapPad=false;
const pb=window.playbound;
const overlay=!!document.querySelector("#tabs") && !document.querySelector("#app");
let panel, curtain, timer, tv=false, padEnabled=true;
let pulseEnabled=true, playing=false, launcherHidden=false, quiet=false;
function syncBackground(){
  if(overlay)return;
  const next=pulseEnabled && playing && (launcherHidden || document.hidden || !document.hasFocus());
  if(next===quiet)return;
  quiet=next;
  document.body.classList.toggle("pulse-quiet",quiet);
  window.dispatchEvent(new CustomEvent("pb-pulse-quiet",{detail:quiet}));
  quietTrailers(quiet);
  if(!quiet)void panel?.refreshMetrics?.();
}
function onExperience(data){
  if(data.type==="pulse-preference")pulseEnabled=data.enabled;
  else if(data.type==="pulse-activity")playing=data.playing;
  else if(data.type==="launcher-visibility")launcherHidden=data.hidden;
  else return launch(data);
  syncBackground();
}
function element(tag,text,cls){
  const el=document.createElement(tag);
  if(text!=null) el.textContent=text;
  if(cls) el.className=cls;
  return el;
}
function button(text,fn){
  const b=element("button",text);
  b.type="button";
  b.onclick=async()=>{
    b.disabled=true;
    try {await fn(b);}
    catch(e){b.after(element("p",e.message||"Action unavailable","xp-note"));}
    finally{b.disabled=false;}
  };
  return b;
}
function sheet(title,tag){
  panel?.close();
  const d=element("dialog",null,"xp");
  panel=d;
  const h=element("header");
  h.append(element("span",tag,"xp-label"),button("Close  ×",()=>d.close()));
  d.append(h,element("h2",title));
  d.onclose=()=>{clearInterval(d.poll);d.remove();if(panel===d)panel=null;};
  document.body.append(d);
  d.showModal();
  return d;
}
function row(title,info,action){
  const r=element("div",null,"xp-row"),body=element("div");
  body.append(element("strong",title));
  if(info) body.append(element("p",info));
  r.append(body);
  if(action){if(action.tagName==="SELECT")action.setAttribute("aria-label",title);r.append(action);}
  return r;
}
const alertChoices=[["all","All"],["priority","Priority only"],["off","Do not disturb"]];
function select(values,value,onChange){
  const s=element("select");
  for(const [id,text] of values)s.append(new window.Option(text,id));
  s.value=String(value);
  let previous=s.value;
  s.setCurrent=value=>{s.value=previous=String(value);};
  s.onchange=async()=>{
    s.disabled=true;
    try{await onChange(s.value);previous=s.value;}
    catch(e){s.value=previous;s.after(element("p",e.message));}
    finally{s.disabled=false;}
  };
  return s;
}
function art(url){
  if(typeof url!=="string"||!/^https:\/\//i.test(url))return null;
  const i=element("img");i.src=url;i.alt="";i.onerror=()=>i.remove();return i;
}
function duration(ms){
  const min=Math.floor(ms/60000);
  return min>=60?Math.floor(min/60)+"h "+min%60+"m":min?min+"m":"<1m";
}
function milestones(d,h){
  d.append(element("h3","PlayBound milestones · this device"));
  const items=[["First session",h.plays,1],["Regular",h.plays,5],["Ten hours",Math.floor(h.ms/60000),600]];
  for(const [label,n,total] of items){
    const progress=element("progress");progress.max=total;progress.value=Math.min(total,n||0);
    d.append(row(label,n>=total?"Earned":(n||0)+" / "+total+(total===600?" min":" sessions"),progress));
  }
  d.append(element("p","Tracked sessions of 30 seconds or more count. Store achievements are separate.","xp-note"));
}
import {retroPanel} from "./retro.js";

export function steamPanel(d,appId,accountButton=true){
  if(!/^[1-9]\d{0,9}$/.test(String(appId)))return;
  const section=element("section");
  const result=element("div");
  result.setAttribute("aria-live","polite");
  const sync=button("Refresh Steam",async()=>{
    result.textContent="Checking Steam…";
    try{
      const {awards}=await pb.experience("achievements",{appId:String(appId)});
      if(d.open===false || !d.isConnected)return;
      const unlocked=awards.filter(x=>x.earned).length;
      result.replaceChildren(element("p",unlocked+" / "+awards.length+" unlocked"));
      awards.sort((a,b)=>Number(b.earned)-Number(a.earned)||b.time-a.time);
      let offset=0;
      function more(){
        for(const a of awards.slice(offset,offset+15)){
          result.append(row(a.name,a.earned?(a.time?new Date(a.time*1000).toLocaleDateString():"Unlocked"):"Locked"));
        }
        offset+=15;
        if(offset<awards.length)result.append(button("Show more",b=>{b.remove();more();}));
      }
      more();
    }catch(e){result.textContent=e.message;}
  });
  section.append(element("h3","Steam achievements"),result);
  if(accountButton)section.append(button("Store accounts",async b=>{
    let root=section.querySelector(".pb-owned");
    if(root){root.remove();return}
    const module=await import("./library-owned/owned.mjs").catch(()=>import("../../platform/public/library-owned/owned.mjs"));
    root=element("div",null,"pb-owned");
    const style=element("link");style.rel="stylesheet";style.href=new URL("./library-owned/owned.css",import.meta.url).href;
    section.append(style,root);
    await module.mountOwned(root,null,null,null,{onChange:()=>sync.click()});
  }));
  section.append(sync);d.append(section);
  if (d.tagName === "DETAILS") {
    const load = () => {
      if (!d.open) return;
      d.removeEventListener("toggle",load);
      sync.click();
    };
    d.addEventListener("toggle",load);
  } else sync.click();
}
export async function profile(game,ed,host){
  const edition=ed?.installedRecord?.editionSlug||ed?.slug||game.editionSlug||"official";
  const id={slug:game.slug,edition};
  const data=await pb.experience("read",id);
  const imported=game.slug.startsWith("custom-");
  if(host && !host.isConnected)return;
  const d=host ? element("div",null,"xp") : sheet(game.title, imported?"Imported game":"Launch profile · "+(ed?.name||edition));
  if(host)host.replaceChildren(d);
  const live=()=>host ? d.isConnected : d.open;
  const refresh=()=>profile(game,ed,host);
  const image=overlay||host?null:art(game.coverImage);
  if(image){image.className="xp-cover";d.querySelector("h2").before(image);}
  if(data.metrics){
    const m=data.metrics;
    const result=row("Last Pulse capture",m.fps+" FPS average · "+duration(m.measuredMs)+" measured · "+new Date(m.at).toLocaleString(),
      button("Clear",async()=>{await pb.experience("clear-metrics",id);result.remove();}));
    d.append(result);
  }
  const h=data.history||{};
  if(!host || h.last || h.ms) d.append(element("p",[game.store,!host && game.genres?.join(", "),!host && game.approxSize,!host && game.version,
    h.last&&"Last played "+new Date(h.last).toLocaleDateString(),h.ms&&duration(h.ms)+" played"].filter(Boolean).join("  ·  ")||"Installed on this device","xp-note"));
  const description=game.description||game.blurb;
  if(!host&&description&&description!=="Custom Game")d.append(element("p",description.slice(0,400)));
  if(imported&&!overlay){
    const details=element("section");
    details.append(row("Store details","Look up artwork and credits by store ID. Without a supported ID, PlayBound sends the title to Steam for an exact match.",button("Load details",async()=>{
      const info=await pb.experience("import-details",{slug:game.slug});
      if(!info)throw Error("No unique store listing found.");
      const photos=element("div",null,"xp-gallery");
      for(const url of info.images){const i=art(url);if(i)photos.append(i);}
      details.replaceChildren(element("h3",info.source),element("p",[info.genres?.join(", "),info.release].filter(Boolean).join(" · ")),photos);
      if(info.summary)details.append(element("p",info.summary));
      if(info.developers.length)details.append(row("Developer",info.developers.join(", ")));
      if(info.publishers.length)details.append(row("Publisher",info.publishers.join(", ")));
    })));
    d.append(details);
  }
  const support=game.hasControllerSupport===true?"Controller supported":game.hasControllerSupport===false?"Keyboard and mouse":null;
  if(!host&&(support||game.dir))d.append(row(support||"Installation",game.dir,game.dir&&!overlay?button("Open folder",()=>pb.openFolder(game.dir)):null));
  const p=data.profile;
  const save=async(k,v)=>{p[k]=v;await pb.experience("profile",{...id,...p});};
  d.append(row("While playing","Notification popups for this edition.",
    select([["default","Use launcher setting"],...alertChoices],p.alerts||"default",v=>save("alerts",v))));
  d.append(row("Store startup","Steam on Windows and supported Epic games.",select([["default","Use default"],["quiet","Quiet"],["normal","Normal"]],p.quiet,v=>save("quiet",v))));
  if(data.windows){
    d.append(row("In-game controller shortcut","Override for this edition.",
      select([["false","Use launcher setting"],["true","Disabled"]],!!p.centerDisabled,v=>save("centerDisabled",v==="true"))));
    d.append(row("Window layout","Direct launches only. Leave protected games on Native.",select([["native","Native"],["fit","Fit to screen"],["integer","Whole-number scaling"],["fill","Fill screen"]],p.display,v=>save("display",v))));
    if(data.monitors.length>1)d.append(row("Display","Used for resized windows",select(data.monitors.map((m,i)=>[i,m]),p.monitor,v=>save("monitor",Number(v)))));
  }
  if(data.previous)d.append(row("Launch recovery","Restore PlayBound display, startup and graphics choices from the last session lasting 30 seconds.",button("Restore",async()=>{await pb.experience("restore",id);await refresh();})));
  const installed=ed?.installedRecord||game.installedEditions?.find(item=>item.editionSlug===edition);
  const progress = host ? element('details') : d;
  if (host) progress.append(element('summary','Achievements & milestones'));
  steamPanel(progress,installed?.steamProgressId||ed?.catalogRecord?.steamAppId||((imported||ed?.isDefault||["base","official","default","__base__"].includes(edition))?game.steamProgressId:null));
  if(!imported){
    const copies=await pb.experience("display-history",id).catch(()=>[]);
    if(!live())return;
    if(copies.length){
      const files=element("details");
      files.append(element("summary","Graphics settings history"),element("p","Up to three local versions per supported file. Restoring a file first backs up your current settings."));
      for(const copy of copies)files.append(row(copy.name,new Date(copy.at).toLocaleString(),copy.current?element("strong","Current"):button("Restore",async b=>{
        if(!b.dataset.confirm){b.dataset.confirm="1";b.textContent="Confirm restore";return;}
        await pb.experience("display-restore",{...id,id:copy.id,digest:copy.digest});
        await refresh();
      })));
      d.append(files);
    }
  }
  const extras=element("section");
  d.append(extras);
  if(!imported&&!overlay){
    const hw=await pb.getHardwareDefaults(game.slug,edition).catch(()=>null);
    if(!live())return;
    if(hw?.profiles?.length)d.append(row("Recommended hardware profile",hw.profiles.join(" · ")));
    progress.append(row("PlayBound achievements","Progress for your signed-in account.",button("View",async b=>{
      const [activity,{achievementsHtml}]=await Promise.all([pb.getGameActivity(game.slug),import("./gameActivity.js")]);
      if(!Array.isArray(activity?.badges))throw Error("No achievement data yet.");
      const section=element("section");section.innerHTML=achievementsHtml(activity);if(b.isConnected)b.closest(".xp-row")?.replaceWith(section);
    })));
    const {mountGraphicsEnhancement}=await import("./graphicsEnhancement.js");
    await mountGraphicsEnhancement(extras,game.slug,edition);
    if(!live())return;
    const info=await pb.getLaunchOptions?.(game.slug,edition).catch(()=>null);
    const tweaks=Array.isArray(info)?info:[];
    const supported=tweaks.filter(item=>item.onlineSafe&&["widescreen","framerate"].includes(item.kind));
    if(supported.length){
      const choices=element("div",null,"xp-row");
      const apply=async kinds=>{
        for(const item of supported){
          const enable=kinds.includes(item.kind);
          if(enable!==item.on)await pb.setLaunchOption(game.slug,edition,item.id,enable);
        }
        await refresh();
      };
      d.append(element("h3","Performance presets"),element("p","Changes these supported options on next launch: "+supported.map(x=>x.label).join(", ")));
      choices.append(button("Original",()=>apply([])));
      if(supported.some(x=>x.kind==="widescreen"))choices.append(button("Widescreen",()=>apply(["widescreen"])));
      if(supported.some(x=>x.kind==="framerate"))choices.append(button("High FPS",()=>apply(["framerate","widescreen"])));
      d.append(choices);
    }
    for(const item of tweaks){
      d.append(row(item.label,(item.description||"")+(item.onlineSafe?"":" · Offline only"),button(item.on?"Disable":"Enable",async()=>{
        await pb.setLaunchOption(game.slug,edition,item.id,!item.on);await refresh();
      })));
    }
  }
  milestones(progress,h);
  if(host)d.append(progress);
}
async function setTV(enabled){
  await pb.experience("tv",{enabled});
  tv=enabled;
  document.body.classList.toggle("xp-tv",enabled);
  panel?.close();
  if(!enabled)document.querySelector("#xp-shelf")?.remove();
  if(enabled)document.querySelector('#sidebar [data-view="library"]')?.click();
}
function switchTools(session,x,d,tools){
  if(!x.focus)return;
  const preview=element("img");
  preview.alt="Game window preview";
  preview.hidden=true;
  let enabled=false,generation=0;
  const toggle=button("Preview",async b=>{
    const current=++generation;
    enabled=!enabled;
    b.textContent=enabled?"Hide preview":"Preview";
    if(!enabled){preview.hidden=true;preview.removeAttribute("src");return;}
    const tick=async()=>{
      if(generation!==current||!enabled||!d.open||!session.isConnected)return;
      if(!document.hidden&&document.hasFocus()){
        const jpeg=await pb.experience("preview",{slug:x.slug}).catch(()=>null);
        if(generation!==current||!enabled||!d.open||!session.isConnected)return;
        if(jpeg){
          preview.src=jpeg;preview.hidden=false;
        }else{
          enabled=false;preview.hidden=true;b.textContent="Retry preview";return;
        }
      }
      setTimeout(tick,4000);
    };
    await tick();
  });
  tools.append(toggle);
  if(!x.store && x.canMeasure)tools.append(button("Sample FPS",async b=>{
    b.textContent="Sampling…";
    const result=await pb.experience("fps",{slug:x.slug}).catch(()=>null);
    session.querySelector(".xp-fps")?.remove();
    const measured=Number.isFinite(result);
    b.textContent=measured?result+" FPS · Refresh":"Retry FPS";
    if(!measured)session.append(element("small",result?.problem||"No frames measured. Resume the game and try again.","xp-fps"));
  }));
  session.append(preview);
}

function organizeCenter(d, tools){
  const ids={"Playing now":"playing",Notifications:"alerts",Downloads:"downloads",Device:"device",Achievements:"achievements","Recently played":"recent"};
  const identify=name=>Object.hasOwn(ids,name)?ids[name]:name;
  const widgets=new Map(), controls=element("div",null,"pb-widgets");
  controls.setAttribute("role","group");
  controls.setAttribute("aria-label","Visible sections");
  let group;
  for(const node of [...d.children]){
    if(node.tagName==="H3"){
      const name=node.dataset.widget==="playing"?"Playing now":node.textContent.split(" · ")[0];
      group=element("section",null,"pb-widget");
      group.dataset.label=name;
      widgets.set(node.dataset.widget||identify(name),group);
    }
    if(group)group.append(node);
  }
  const key=overlay?"pb-quick-layout":"pb-center-layout";
  let layout={};
  try{layout=JSON.parse(localStorage.getItem(key)||"{}")||{};}catch{/* use defaults */}
  const order=[...new Set([...(Array.isArray(layout.order)?layout.order.map(identify):[]),...widgets.keys()])].filter(n=>widgets.has(n));
  const hidden=new Set(Array.isArray(layout.hidden)?layout.hidden.map(identify):[]);
  const save=()=>localStorage.setItem(key,JSON.stringify({order,hidden:[...hidden]}));
  const customize=button("Customize", b=>{
    const editing=d.classList.toggle("pb-editing");
    b.setAttribute("aria-expanded", String(editing));
    b.textContent=editing?"Done":"Customize";
  });
  customize.setAttribute("aria-expanded","false");
  tools.insertBefore(customize,tools.querySelector("button"));
  tools.after(controls);
  function draw(){
    controls.replaceChildren();
    for(const name of order){
      const section=widgets.get(name);
      section.hidden=hidden.has(name);
      const toggle=button(section.dataset.label,b=>{
        section.hidden=!section.hidden;
        if(section.hidden)hidden.add(name);else hidden.delete(name);
        b.setAttribute("aria-pressed",String(!section.hidden));save();
      });
      toggle.setAttribute("aria-pressed",String(!section.hidden));controls.append(toggle);d.append(section);
      if(!section.querySelector(".pb-pin")){
        const pin=button("↑",()=>{order.splice(order.indexOf(name),1);order.unshift(name);save();draw();pin.focus();});
        pin.className="pb-pin";pin.title="Move "+section.dataset.label+" to top";pin.setAttribute("aria-label",pin.title);section.prepend(pin);
      }
    }
  }
  draw();
}
// Friend View owns the navigation and scroll area. Share the controls and
// their lifetime checks with the desktop dialog without stacking a second window.
let inlineCenter;
export function mountControlCenter(host, back) {
  const section=element("section",null,"xp pb-inline-center");
  section.setAttribute("aria-label","Control Center");
  section.open=true;
  section.close=back;
  inlineCenter=section;
  host.replaceChildren(section);
  host.scrollTop=0;
  void fillCenter(section).catch(()=>{
    if(section.open)section.append(element("p","Couldn’t load Control Center. Reopen this tab to try again.","xp-note"));
  });
  return ()=>{
    section.open=false;
    clearInterval(section.poll);
    if(inlineCenter===section)inlineCenter=null;
    section.remove();
  };
}
function center(){
  if(overlay) {
    if(inlineCenter)inlineCenter.close();
    else document.querySelector('[data-tab="center"]')?.click();
    return;
  }
  return fillCenter(sheet("Control Center","PlayBound"));
}
function libraryTools(d){
  const output=element("div",null,"pb-library-care");
  const actions=element("div",null,"pb-now-actions");
  let request=0;
  async function load(task,args){
    const current=++request;
    output.replaceChildren(element("p",task==="update-reviewed"?"Updating eligible games…":"Checking library…"));
    try{
      const data=await pb.experience(task,args);
      if(!d.open || current!==request)return;
      output.replaceChildren();
      if(task==="library-storage"){
        for(const drive of data.drives)output.append(row(drive.root,
          (drive.free/2**30).toFixed(1)+" GiB free of "+(drive.total/2**30).toFixed(1)+" GiB"));
        const bytes=data.bytes;
        if(bytes>0)output.append(row("Launcher web cache",bytes.toLocaleString()+" bytes · Reloads cached media on next use. Keeps cookies, saves and installed files.",
          button("Review",b=>confirmAction(b,"Clear cache",async()=>{
            await pb.experience("clear-web-cache",{bytes});
            await load("library-storage");
          }))));
        if(data.portable.length)output.append(element("p","Current library · "+data.root+" · Originals stay in place for recovery."));
        for(const item of data.portable)output.append(row(item.label,
          item.existing?"A copy is already here. Switch only if every file matches.":"",
          button(item.existing?"Verify and switch":"Copy and switch",async b=>{
            const label=b.textContent;
            b.textContent=item.existing?"Verifying…":"Copying…";
            try {
              if(await pb.experience("library-copy",item) && current===request && d.open){
                await load("library-storage");
                if(current+1===request && d.open)output.prepend(element("p",item.label+" now uses the current library. Original kept."));
              }
            }finally{b.textContent=label;}
          })));
        return;
      }
      const ready=data.rows.filter(r=>r.eligible);
      const skipped=data.rows.filter(r=>!r.eligible);
      const updated=task==="update-reviewed";
      output.append(element("p",updated?"Update results":ready.length+" eligible game updates · Mods follow their own update schedule."));
      for(const r of ready)output.append(row(r.title,r.from+" → "+r.to+" · "+r.size));
      if(ready.length)output.append(button("Update all eligible ("+ready.length+")",()=>load("update-reviewed",{id:data.id})));
      if(skipped.length){
        const list=element("details");
        list.open=updated;
        list.append(element("summary",updated?"Results":"Skipped ("+skipped.length+")"));
        for(const item of skipped)list.append(row(item.title,item.reason));
        output.append(list);
      }
    }catch(e){if(current===request)output.replaceChildren(element("p",e.message||"Check unavailable."));}
  }
  function confirmAction(b,label,run){
    const group=element("div",null,"pb-now-actions");
    group.append(button(label,run),button("Cancel",()=>group.replaceWith(b)));
    b.replaceWith(group);
    group.firstChild.focus();
  }
  actions.append(button("Check for updates",()=>load("update-preview")),button("Storage",()=>load("library-storage")));
  output.setAttribute("aria-live","polite");
  d.append(actions,output);
}
async function fillCenter(d){
  const tools=element("div",null,"pb-center-tools");
  tools.append(button("Settings",async()=>{
    d.close();
    if(overlay)await pb.showMainWindow({navigate:{view:"settings"}});
    else await (await import("./shared.js")).api.navigateTo("settings");
  }));
  const heading=d.querySelector(":scope > h2");
  if(heading)tools.prepend(heading);
  d.append(tools);
  const data=await pb.experience("status");
  if(!d.open)return;
  const p=data.prefs;
  if(tv && !overlay)d.append(row("Search","Use the controller keyboard.",button("Search",()=>keyboard(document.getElementById("global-search-input")))));
  d.append(element("h3",data.summary?"Last session":"Playing now"));
  d.lastChild.dataset.widget="playing";
  if(data.summary){
    const {title,edition,slug,ms,metrics}=data.summary;
    const summary=row(title,[edition||"Official",duration(ms)+" played",metrics.fps+" FPS average",
      Math.round(metrics.measuredMs/1000)+" seconds measured"].join(" · "),button("Clear result",async()=>{
        await pb.experience("clear-metrics",{slug,edition});
        summary.remove();
      }));
    d.append(summary);
  }else if(!data.sessions.length)d.append(element("p","No tracked games running.","xp-note"));
  for(const x of data.sessions){
    const session=row(x.title,duration(Date.now()-x.start)+" · "+(x.editionName||x.edition||"Official"),
    x.focus?button("Return to game",async()=>{
      if(!await pb.experience("focus",{slug:x.slug}))throw Error("Select the game in the system task switcher.");
      d.close();if(overlay)pb.hideOverlay();
    }):null);
    Object.assign(session.dataset,{sessionStart:String(x.start),slug:x.slug,edition:x.editionName||x.edition||"Official"});
    session.classList.add("pb-now-playing");
    const actions=element("div",null,"pb-now-actions");
    if(!x.browser && data.sessions.length===1){
      actions.append(button("Game guide",async()=>{
        d.close();
        if(overlay)document.querySelector('#tabs [data-tab="game"]')?.click();
        else await pb.experience("guide",{slug:x.slug});
      }));
    }
    if(data.callActive)actions.append(button("Voice controls",async()=>{
      d.close();
      if(overlay)await pb.hideOverlay();
      await pb.experience("call-open");
    }));
    actions.append(button("Friends & party",async()=>{
      d.close();
      if(overlay)document.querySelector('#tabs [data-tab="friends"]')?.click();
      else document.querySelector('#sidebar [data-view="friends"]')?.click();
    }));
    session.append(actions);
    const poster=art(x.poster);
    if(poster){
      poster.className="pb-now-cover";
      poster.referrerPolicy="no-referrer";
      session.prepend(poster);
    }
    switchTools(session,x,d,actions);
    if(data.win && x.canMeasure){
      const hud=data.hud?.slug===x.slug?data.hud:{mode:"off",corner:"top-right",opacity:80,color:"ice"};
      const settings=element("details",null,"pb-pulse-settings");
      settings.append(element("summary","Pulse performance"));
      const note=element("p",x.hudProblem||"Shows frame submissions in windowed games. Requires PresentMon Console. Results stay here until you quit.");
      settings.stopped=problem=>{
        hud.mode="off";
        settings.querySelector('[data-field="mode"]').setCurrent("off");
        note.textContent=problem||"Display stopped.";
      };
      const apply=async(field,value)=>{
        d.hudRevision=(d.hudRevision||0)+1;
        const previous=hud[field];
        hud[field]=value;
        try{
          if(field!=="mode" && hud.mode==="off")return;
          await pb.experience("hud",{slug:x.slug,...hud});
          d.hudRevision++;
          note.textContent=hud.mode==="off"?"Display off.":"Measuring frame submissions. Stops after 30 seconds without readings.";
        }catch(error){
          hud[field]=previous;
          settings.querySelector('[data-field="'+field+'"]').value=String(previous);
          throw error;
        }
      };
      for(const [label,field,values] of [
        ["Display","mode",[["off","Off"],["fps","FPS"],["graph","Frame time"],["details","Details"]]],
        ["Corner","corner",[["top-right","Top right"],["top-left","Top left"],["bottom-right","Bottom right"],["bottom-left","Bottom left"]]],
        ["Background","opacity",[["60","60%"],["80","80%"],["100","Solid"]]],
        ["FPS color","color",[["ice","Ice blue"],["white","White"],["gold","Gold"]]]
      ]){
        const input=select(values,hud[field],v=>apply(field,field==="opacity"?Number(v):v));
        input.dataset.field=field;
        settings.append(row(label,"",input));
      }
      settings.append(note);
      session.append(settings);
    }
    d.append(session);
  }
  d.append(element("h3","Notifications"));
  const alerts=select(alertChoices,p.alerts||"all",alerts=>pb.experience("preferences",{alerts}));
  d.append(row("Popups","Priority includes invitations and party starts. All messages stay in your inbox.",alerts));
  d.append(button(data.snoozed?"Resume popups":"Silence until I quit",async b=>{
    data.snoozed=await pb.experience("snooze",{enabled:!data.snoozed});
    b.textContent=data.snoozed?"Resume popups":"Silence until I quit";
  }));
  d.append(element("h3","Downloads"));
  libraryTools(d);
  const disk=element("p","","xp-note");d.append(disk);
  void pb.experience("install-space").then(bytes=>{if(Number.isFinite(bytes))disk.textContent=(bytes/1073741824).toFixed(1)+" GiB available on the install drive";}).catch(()=>{});
  let paused=data.paused;
  const transferOptions=element("details",null,"pb-transfer-options");
  transferOptions.open=!!(data.queue.active || data.queue.queued?.length || data.paused);
  transferOptions.append(element("summary","Transfer controls"));
  d.append(transferOptions);
  const pauseButton=button(paused?"Resume":"Pause",async b=>{
    paused=await pb.experience("pause",{paused:!paused});b.textContent=paused?"Resume":"Pause";
  });
  transferOptions.append(row("PlayBound transfers","Pause or limit direct downloads. Store clients manage their own queues.",pauseButton));
  transferOptions.append(row("Speed limit","Per direct transfer",select([["0","Unlimited"],...[1,2,5,10,20,50].map(n=>[n,n+" MiB/s"])],p.rate,v=>pb.experience("preferences",{rate:Number(v)}))));

  const list=element("div");d.append(list);
  const paint=q=>{
    list.replaceChildren();
    if(q.active)list.append(row(q.active.title||q.active.slug,[q.active.message||q.active.phase,q.active.bytesPerSecond>0&&!paused?(q.active.bytesPerSecond/1048576).toFixed(1)+" MiB/s":null,q.active.etaMs>3000&&!paused?duration(q.active.etaMs)+" left for this file":null].filter(Boolean).join(" · "),element("strong",q.active.pct!=null?Math.round(q.active.pct)+"%":"Active")));
    if(q.active){
      const progress=element("progress");progress.max=100;
      if(q.active.pct!=null)progress.value=q.active.pct;
      progress.setAttribute("aria-label","Installation progress");list.append(progress);
    }
    let position=0;
    for(const task of q.queued||[])list.append(row(task.title||task.slug,"#"+(++position)+" · "+(task.message||"Queued"),button("Cancel",async()=>{
      await pb.cancelInstallQueueItem(task.slug,task.editionSlug);paint(await pb.getInstallQueue());
    })));
    if(!list.childElementCount)list.append(element("p","Queue clear","xp-note"));
  };
  paint(data.queue);
  const steamList=element("div");
  async function refreshStore(){
    const transfers=await pb.experience("steam-downloads");
    if(!d.open)return;
    steamList.replaceChildren();
    for(const task of transfers){
      const progress=element("progress");
      progress.max=task.total;progress.value=task.received;
      progress.setAttribute("aria-label",task.title);
      steamList.append(row(task.title,"Steam · "+Math.floor(100*task.received/task.total)+"% downloaded",progress));
    }
    if(!transfers.length)steamList.append(element("p","No unfinished Steam downloads detected."));
    else steamList.append(button("Manage in Steam",()=>pb.experience("manage-steam")));
  }
  transferOptions.append(row("Steam downloads","Read progress from local Steam manifests.",button("Refresh",refreshStore)),steamList);
  const metrics=element("h3","Device · "+data.cores+" logical CPUs · "+data.memory+"% memory used");
  const gpu=element("div");
  d.append(metrics,gpu);
  if(!overlay)d.append(row("TV Mode","Larger controls and full-screen library. F10 toggles this mode.",button(tv?"Exit TV Mode":"Enter TV Mode",()=>setTV(!tv))));
  let sensorBusy=false,lastSensor=0;
  const sensors=async()=>{
    if(sensorBusy||!d.open||quiet||document.hidden||Date.now()-lastSensor<6000)return;
    sensorBusy=true;lastSensor=Date.now();
    const rows=await pb.experience("gpu").catch(()=>[]);
    sensorBusy=false;
    if(d.open)gpu.replaceChildren(...rows.map(summary=>element("p",summary,"xp-note")));
  };
  void sensors();
  let updating=false;
  d.refreshMetrics=async()=>{
    if(!d.open||quiet||document.hidden||updating)return;
    updating=true;void sensors();
    const revision=d.hudRevision;
    const live=await pb.experience("metrics").catch(()=>null);
    updating=false;
    if(!live||!d.open)return;
    metrics.textContent="Device · "+(live.cpu==null?"":live.cpu+"% CPU · ")+live.memory+"% memory used";
    if(!pauseButton.disabled){
      paused=live.paused;
      pauseButton.textContent=paused?"Resume":"Pause";
    }
    if(!list.contains(document.activeElement))paint(live.queue);
    for(const node of d.querySelectorAll("[data-session-start]")){
      const running=live.sessions.includes(node.dataset.slug);
      node.querySelector("p").textContent=running?duration(Date.now()-Number(node.dataset.sessionStart))+" · "+node.dataset.edition:"Session ended";
      if(!running)node.querySelectorAll("button,.pb-now-actions,img,.xp-fps,.pb-pulse-settings").forEach(n=>n.remove());
      const mode=node.querySelector('[data-field="mode"]');
      if(mode && mode.value!=="off" && live.hudSlug!==node.dataset.slug && revision===d.hudRevision && !mode.disabled){
        mode.closest(".pb-pulse-settings").stopped(live.hudProblems?.[node.dataset.slug]);
      }
    }
  };
  d.poll=setInterval(d.refreshMetrics,2500);
  if(data.win){
    const shortcuts=element("div",null,"pb-now-actions");
    d.append(shortcuts);
    void pb.experience("device-tools").then(available=>{
      if(!d.open || !Array.isArray(available))return;
      for(const {id,label} of available){
        if(id==="scaling" && !data.sessions.some(x=>!x.browser))continue;
        shortcuts.append(button("Open "+label,()=>pb.experience("device-tools",{id})));
      }
    }).catch(()=>{});
  }
  if(data.win)d.append(row("Audio","Adjust game and voice volume or change devices.",button("Volume mixer",()=>pb.experience("audio"))));
  const controllers=Array.from(navigator.getGamepads?.()||[]).filter(Boolean);
  d.append(row("Controllers",controllers.map(c=>c.id).join(", ")||"Press a controller button to connect."));
  if (p.pad) {
    const shortcut=p.gameMenuButton===8?"View / Create":"Menu / Options";
    d.append(row("Controller shortcuts",
      `${p.swapPad?"B / Circle selects and A / Cross goes back":"A / Cross selects and B / Circle goes back"}. View opens navigation. X / Square opens search. In a browser game, hold ${shortcut} for ${p.gameMenuHold/1000}s to show game controls.`));
  }

  d.append(element("h3","Achievements"));retroPanel(d);
  const recent=Object.entries(data.history).sort((a,b)=>b[1].last-a[1].last).slice(0,5);
  if(recent.length){
    const games=await pb.getInstalled();
    if(!d.open)return;
    d.append(element("h3","Recently played"));
    for(const [k,h] of recent){
      const [slug,edition]=k.split(":");
      const game=games.find(x=>x.slug===slug);
      if(game)d.append(row(game.title,edition+" · "+duration(h.ms),button("Profile",()=>profile(game,{slug:edition}))));
    }
  }
  if(d.open)organizeCenter(d,tools);
}
async function partyStatus(el,data){
  const {partyStore}=await import("./partyStore.js");
  if(!el.isConnected)return;
  const group=element("ul",null,"xp-roster");
  el.querySelector("div").append(group);
  function refresh(){
    if(!el.isConnected)return;
    const party=partyStore.current;
    if(!party || party.id!==data.partyId || party.gameSlug!==data.slug){group.replaceChildren();return;}
    const members=party.members||[];
    const lines=members.slice(0,6).map(m=>{
      const files=party.configSync?.members?.find(item=>item.userId===m.userId);
      const label=partyBlocker(files,party.configSync?.editionSlug ?? party.editionSlug) || (m.ready?"Ready":"Waiting");
      return element("li",(m.username||"Player")+" · "+label,label==="Ready"?"ok":"");
    });
    if(members.length>6)lines.push(element("li","+"+(members.length-6)+" others"));
    group.replaceChildren(...lines);
    el.partyTimer=setTimeout(refresh,1500);
  }
  refresh();
}
function dismiss(){
  clearTimeout(timer);clearTimeout(curtain?.partyTimer);curtain?.remove();curtain=null;
}
function launch(data){
  if(data.phase==="prompt")return dismiss();
  if(data.phase!=="preparing"){
    if(curtain?.dataset.slug!==data.slug)return;
    if(data.phase==="stage"){curtain.querySelector("p").textContent=data.message;return;}
    if(data.phase==="handoff"){
      curtain.querySelector("p").textContent="Waiting for the game. Check the store for any prompts.";
      clearTimeout(timer);timer=setTimeout(dismiss,9000);
    }else dismiss();
    return;
  }
  dismiss();panel?.close();
  const el=element("section",null,"xp-curtain");
  el.dataset.slug=data.slug;el.setAttribute("role","status");
  const choices=(data.artChoices || [data.art]).filter(url=>typeof url==="string" && /^https:\/\//i.test(url));
  if (choices.length) {
    const image=element("img");
    image.alt="";image.decoding="async";
    // Size the project mark before download and avoid painting partially decoded artwork.
    function nextImage(){
      if(!choices.length)return image.remove();
      const src=choices.shift();
      image.style.visibility="hidden";
      image.classList.toggle("xp-logo",src===data.logo);
      image.src=src;
    }
    image.onerror=()=>{if(el.isConnected)nextImage();};
    image.onload=()=>{
      image.style.visibility="visible";
      if(image.classList.contains("xp-logo"))return;
      const ratio=image.naturalWidth/image.naturalHeight;
      image.classList.toggle("xp-poster",ratio<1.25);
      image.classList.toggle("xp-art-panel",ratio<1.55);
      image.classList.toggle("xp-fit",ratio>=1.25 && (ratio<1.55 || ratio>2.4));
      if(image.getAttribute("src")===data.scene && /^https:\/\//i.test(data.logo) && data.logo!==data.scene){
        const mark=element("img",null,"xp-scene-mark");
        mark.alt="";mark.decoding="async";mark.onerror=()=>mark.remove();
        mark.src=data.logo;el.append(mark);
      }
    };
    nextImage();
    el.append(image);
  }
  const copy=element("div");
  const context=["PlayBound",data.party && "Party",data.edition || (!data.party && "Play")].filter(Boolean);
  copy.append(element("span",context.join("  /  "),"xp-label"),
    element("h1",data.title),element("p","Preparing your game…"),button("Hide launch screen",dismiss));
  el.append(copy);
  document.body.append(el);curtain=el;timer=setTimeout(dismiss,18000);
  if(data.partyId)void partyStatus(el,data).catch(()=>{});
}
function keyboard(input) {
  if (!input) return;
  if (input.id==="global-search-input") panel?.close();
  const d=element("dialog",null,"xp pad-keyboard");
  const text=element("output",null,"xp-display");
  const keys=element("div",null,"xp-keys");
  const actions=element("div",null,"xp-row");
  const label=input.getAttribute("aria-label") || input.placeholder || "Enter text";
  d.setAttribute("aria-label",label);
  let value=input.value, upper=true, symbols=false;
  const edit=v=>{
    value=input.maxLength >= 0 ? v.slice(0,input.maxLength) : v;
    text.textContent=value ? (input.type==="password" ? "•".repeat(value.length) : value) : label;
  };
  function key(title,run,host=keys) {
    const b=element("button",title);
    b.type="button";
    b.onclick=run;
    host.append(b);
    return b;
  }
  function draw() {
    keys.replaceChildren();
    const alphabet=upper ? "ABCDEFGHIJKLMNOPQRSTUVWXYZ" : "abcdefghijklmnopqrstuvwxyz";
    const chars=input.type==="number" ? "1234567890.-" :
      symbols ? "!?@#$%&*+-=/.,:;()[]{}_'\\\"~^<>|\\" : alphabet+"0123456789";
    for (const char of chars) key(char,()=>edit(value+char));
  }
  if(input.type!=="number"){
    key("Shift",()=>{upper=!upper;symbols=false;draw();},actions);
    key("Symbols",()=>{symbols=!symbols;draw();},actions);
    key("Space",()=>edit(value+" "),actions);
    if(!input.disabled && !input.readOnly && navigator.clipboard?.readText){
      const paste=key("Paste",async()=>{
        paste.disabled=true;
        try{
          const clip=await navigator.clipboard.readText();
          if(d.open && input.isConnected && document.hasFocus() && !input.readOnly && !input.disabled)
            edit(value+(input.tagName==="TEXTAREA"?clip:clip.replace(/[\r\n]/g,"")));
        }catch{paste.textContent="Paste unavailable";}
        finally{paste.disabled=false;}
      },actions);
    }
    if(input.tagName==="TEXTAREA")key("New line",()=>edit(value+"\n"),actions);
  }
  key("Delete",()=>edit(Array.from(value).slice(0,-1).join("")),actions);
  key("Clear",()=>edit(""),actions);
  key("Cancel",()=>d.close(),actions);
  const submit=input.id==="global-search-input";
  key(submit?"Search":"Done",()=>{
    if(input.type==="number" && value && !Number.isFinite(Number(value)))return;
    d.close();
    input.value=value;
    input.dispatchEvent(new Event("input",{bubbles:true}));
    input.dispatchEvent(new Event("change",{bubbles:true}));
    if(submit)input.form?.requestSubmit();
  },actions);
  draw();edit(value);
  d.append(element("h2",label),text,keys,actions);
  const popover=input.closest(":popover-open");
  d.addEventListener("close",()=>{
    value="";
    text.textContent="";
    d.remove();
    if(popover?.isConnected && !popover.matches(":popover-open")){
      const trigger=Array.from(document.querySelectorAll("[data-filter]")).find(b=>b.popoverTargetElement===popover && b.dataset.filter===popover.dataset.openFilter);
      const query=input.value;
      trigger?.click();
      if(trigger){input.value=query;input.dispatchEvent(new Event("input",{bubbles:true}));}
    }
    input.focus({preventScroll:true});
  },{once:true});
  document.body.append(d);
  d.showModal();
  keys.firstChild.focus();
}
function tvShelf(list){
  document.querySelector("#xp-shelf")?.remove();
  if(!tv||!list?.isConnected||list.closest(".library-show-owned"))return;
  const games=[...list.querySelectorAll("[data-played]")].sort((a,b)=>b.dataset.played-a.dataset.played).slice(0,5);
  if(!games.length)return;
  const shelf=element("section");shelf.id="xp-shelf";
  shelf.append(element("h2","Jump back in"));
  const tiles=element("div");
  for(const game of games){
    const title=game.querySelector(".library-card-title")?.textContent;
    const b=button("",()=>{
      const play=game.querySelector(".library-card-head .btn-lib-play,.library-card-head .xp-import-play");
      if(play)play.click();
      else{
        game.querySelector(".pb-face")?.click();
        game.scrollIntoView({block:"center"});
        const toggle=game.querySelector(".library-editions-toggle");
        if(toggle?.getAttribute("aria-expanded")==="false")toggle.click();
        (game.querySelector(".library-edition-row button")||toggle||game.querySelector("button"))?.focus();
      }
    });
    const image=art(game.querySelector(".library-thumb img")?.src);
    if(image)b.append(image);
    b.append(element("span",title));tiles.append(b);
  }
  shelf.append(tiles);list.before(shelf);
}

function controllerBack() {
  if (inlineCenter) return inlineCenter.close();
  if (overlay) return void pb.hideOverlay();
  const back=document.querySelector(".view.active .pb-current .pb-hubbar button");
  if (back?.getClientRects().length) return back.click();
  const history=document.getElementById("topbar-back-btn");
  if (history?.getClientRects().length) history.click();
  else document.querySelector("#sidebar .nav-btn.active")?.focus();
}
if(pb?.experience){
  window.addEventListener("pb-library",e=>tvShelf(e.detail));
  window.addEventListener("pb-profile",e=>void profile(e.detail.game,e.detail.ed).catch(err=>{
    const d=sheet("Launch profile","PlayBound");d.append(element("p",err.message));
  }));
  document.addEventListener("click",e=>{if(e.target.closest("[data-control-center]"))void center();});
  pb.onExperience(data=>{
    if(data.type==="pad-preference"){
      padEnabled=data.pad;
      swapPad=data.swapPad;
      syncPad?.();
    }else if(!overlay)onExperience(data);
  });
  if(overlay)pb.onOverlayHidden?.(()=>panel?.close());
  window.addEventListener("keydown",e=>{
    if(e.key==="Escape"&&curtain){e.preventDefault();dismiss();}
    if(e.key==="F10"&&!overlay&&!e.repeat){e.preventDefault();void setTV(!tv);}
    if(e.key==="F9"&&!e.repeat){e.preventDefault();panel?panel.close():void center();}
  });
  const init=async()=>{
    const data=await pb.experience("status");padEnabled=data.prefs.pad;
    pulseEnabled=data.prefs.pulse!==false;
    playing=!!data.sessions?.length;
    launcherHidden=!!data.launcherHidden;
    if(data.prefs.tv&&!overlay){
      const ready=()=>{if(document.body.dataset.launchReady==="home"&&!tv)void setTV(true);};
      if(document.body.dataset.launchReady)ready();
      else window.addEventListener("pb-launch-ready",ready,{once:true});
    }
    swapPad=!!data.prefs.swapPad;
    syncPad=wireController({
      enabled:()=>padEnabled, swap:()=>swapPad, keyboard, back:controllerBack,
      home:overlay?null:()=>document.querySelector('#sidebar [data-view="home"]')?.click(),
      center:()=>panel?panel.close():void center(),
    });
    window.addEventListener("focus",syncBackground);
    window.addEventListener("blur",syncBackground);
    document.addEventListener("visibilitychange",syncBackground);
    syncBackground();
  };
  init().catch(console.warn);
}
export async function mountPreferences(d,updates){
  const data=await pb.experience("status");
  const p=data.prefs;
  if(!d.isConnected)return;
  const toggle=(key,label,hint)=>{
    const b=button(p[key]?"On":"Off",async()=>{
      const next=await pb.experience("preferences",{[key]:!p[key]});
      Object.assign(p,next);
      b.textContent=p[key]?"On":"Off";b.setAttribute("aria-pressed",String(p[key]));
    });
    b.className="btn-secondary btn-sm";b.setAttribute("aria-pressed",String(p[key]));b.setAttribute("aria-label",label);
    d.append(row(label,hint,b));
  };
  toggle("pulse","PlayBound Pulse","Help choose a server in supported games and reduce background activity while you play. Your download speed changes take priority.");
  toggle("quiet","Quiet launch","Use quiet Steam and Epic launches. Minimize supported new store windows once the game has focus.");
  toggle("curtain","Launch artwork","Show game art while preparing to play.");
  toggle("returnTV","Return after play","Bring the full-screen library back when the last tracked game exits.");
  toggle("pad","Controller navigation","Move with the D-pad or left stick. Scroll with the right stick. Click the sticks for previous or next. View opens navigation. Both bumpers open Control Center. Hold Back for Home outside editors.");
  toggle("swapPad","Swap confirm and back","Use the east button to select and the south button to go back.");
  if(data.win)d.append(row("Open Control Center in a game","Experimental · Hold for 0.8 seconds and release. Direct Windows games only. The game also receives the button. Choose an unused control.",
    select([["0","Off"],["260","Menu / Start"],["261","View / Back"],["262","Left stick"],["263","Right stick"]],p.centerButton||0,
      v=>pb.experience("preferences",{centerButton:Number(v)}))));
  d.append(row("Browser game controls","Hold this button or press Esc to show Resume and Close game.",
    select([["9","Menu / Options"],["8","View / Create"]],p.gameMenuButton,
      value=>pb.experience("preferences",{gameMenuButton:Number(value)}))));
  d.append(row("Hold duration","A longer hold helps avoid opening controls by accident.",
    select([500,700,1000,1500].map(ms=>[String(ms),ms===1000?"1 second":ms/1000+" seconds"]),p.gameMenuHold,
      value=>pb.experience("preferences",{gameMenuHold:Number(value)}))));
  toggle("tv","Start in TV Mode","Open your full-screen library on startup.");

  d=updates;
  toggle("hold","Wait between installs","Finish active transfers and pause queued games while you play.");
  d.append(row("Update schedule","Start updates during these local hours when enabled.",select([["any","Any time"],["night","2 AM – 8 AM"],["day","8 AM – 6 PM"],["evening","6 PM – 2 AM"]],p.updates,v=>pb.experience("preferences",{updates:v}))));
}
