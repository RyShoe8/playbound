// The website and the launcher render the same profile. All account and game
// strings go through textContent. Only built-in achievement artwork is SVG.
const tiers=["platinum","gold","silver","bronze"];
const number=n=>n.toLocaleString();
const time=ms=>{
  const minutes=Math.floor(ms/60000);
  return ms>0 && !minutes ? "<1 min" : minutes<60 ? minutes+" min"
    : number(Math.floor(minutes/60))+"h"+(minutes%60?" "+minutes%60+"m":"");
};
function add(root,tag,text,cls){
  const el=document.createElement(tag);
  if(text!==null)el.textContent=text;
  if(cls)el.className=cls;
  root.append(el);
  return el;
}
function control(root,text,run,cls="gp-button"){
  const button=add(root,"button",text,cls);
  button.type="button";
  button.onclick=run;
  return button;
}
function glyph(root,icons,tier,key){
  const frame=add(root,"span",null,"gp-emblem");
  frame.dataset.tier=tier;
  frame.setAttribute("aria-hidden","true");
  if(Object.hasOwn(icons,key))frame.innerHTML='<svg viewBox="0 0 256 256" fill="currentColor">'+icons[key]+'</svg>';
  return frame;
}

function medal(root,icons,b,preview=false){
  const row=add(root,"div",null,"gp-medal");
  row.dataset.tier=b.tier;
  glyph(row,icons,b.tier,b.glyph);
  const info=add(row,"div",null,"gp-medal-copy");
  add(info,"small",b.tier+(b.label?" · "+b.label:""));
  add(info,"strong",b.name);
  add(info,"p",b.description);
  if(typeof b.unlocked==="boolean" && !preview) {
    const value=b.unlocked?"✓ Earned":b.value+" / "+b.goal;
    add(info,"span",value,"gp-earned");
    row.dataset.locked=String(!b.unlocked);
  }
}

export function campaignAwards(root,badges,icons,preview=false){
  root.replaceChildren();
  if(!badges?.length)return;
  const header=add(root,"div",null,"gp-heading");
  add(header,"h3","Campaign achievements");
  add(header,"small",preview?"Preview":badges.filter(b=>b.unlocked).length+" of "+badges.length+" unlocked");
  const grid=add(root,"div",null,"gp-award-grid");
  for(const badge of badges)medal(grid,icons,badge,preview);
}

function overview(root,stats,options) {
  const {icons,openGame,openCampaign}=options;
  const wall=add(root,"div",null,"gp-wall");
  const summary=add(wall,"section",null,"gp-summary");
  const first=stats.library[0];
  if(first?.cover && /^(https:\/\/|\/(?!\/))/.test(first.cover)){
    const image=add(summary,"img",null,"gp-art");
    image.alt=""; image.referrerPolicy="no-referrer"; image.onerror=()=>image.remove(); image.src=first.cover;
  }
  const headline=add(summary,"div",null,"gp-headline");
  add(headline,"small","PlayBound · Time played");
  add(headline,"strong",time(stats.total));
  add(headline,"p",first ? "Most played · "+first.title : "Play a game in the launcher to start your record.");
  if(!options.shared)control(headline,"Import stats ↓",()=>{
    const panel=root.querySelector(".gp-external");
    panel?.scrollIntoView({block:"start"});
    panel?.focus({preventScroll:true});
  },"gp-import");
  const scores=add(summary,"dl",null,"gp-metrics");
  for(const [label,value] of [["Games",stats.games],["Sessions",stats.sessions],["Parties",stats.parties],["Best streak",stats.best+"d"]]){
    const cell=add(scores,"div",null);
    add(cell,"dt",label);add(cell,"dd",number(value));
  }
  // Filled in when Steam is linked, including right after an import on this page.
  const steamLine=add(summary,"div",null,"gp-steam");
  const trophies=add(wall,"section",null,"gp-trophy");
  add(trophies,"small","Achievements unlocked");
  add(trophies,"strong",number(stats.medals.length));
  const list=add(trophies,"div",null,"gp-ranks");
  for(const tier of tiers){
    const tile=add(list,"div",null);
    glyph(tile,icons,tier,tier==="platinum"?"crown":tier==="gold"?"trophy":"medal");
    add(tile,"b",number(stats.tiers[tier]));
    add(tile,"small",tier);
  }
  const sections=add(root,"div",null,"gp-sections");
  const games=add(sections,"section",null,"gp-panel");
  const gameHead=add(games,"div",null,"gp-heading");
  add(gameHead,"h3","Games");
  const toggle=add(gameHead,"div",null,"gp-pick");
  const playList=add(games,"div",null,"gp-game-list");
  let expanded=false, view="top", steam=null;
  function paintSteam(){
    const rows=steam.top;
    rows.slice(0,expanded?rows.length:5).forEach((g,i)=>{
      const item=add(playList,"div",null,"gp-game");
      const plate=add(item,"span",String(i+1).padStart(2,"0"),"gp-cover");
      if(Number.isSafeInteger(g.id)){
        const art=add(plate,"img",null);
        art.alt="";art.loading="lazy";art.referrerPolicy="no-referrer";art.onerror=()=>art.remove();
        art.src="https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/"+g.id+"/header.jpg";
      }
      const copy=add(item,"div",null);
      add(copy,"strong",g.title);
      add(copy,"small","Steam");
      const bar=add(copy,"div",null,"gp-bar");
      add(bar,"i",null).style.width=100*g.minutes/(rows[0].minutes||1)+"%";
      add(item,"b",time(g.minutes*60000));
    });
    if(!rows.length)add(playList,"p","Steam is hiding your playtime. Make Game details public in Steam’s privacy settings, then refresh.","gp-hint");
    if(rows.length>5)control(playList,expanded?"Show fewer":"Top "+rows.length+" games",()=>{expanded=!expanded;paintGames()});
  }
  function paintGames(next=view){
    view=next;
    const recent=view==="recent";
    playList.replaceChildren();
    for(const button of toggle.children)button.setAttribute("aria-pressed",String(button.dataset.view===view));
    if(view==="steam")return paintSteam();
    const rows=recent?[...stats.library].sort((a,b)=>(b.last||0)-(a.last||0)):stats.library;
    rows.slice(0,expanded?rows.length:5).forEach((g,i)=>{
      const item=control(playList,"",()=>openGame(g.slug),"gp-game");
      const plate=add(item,"span",String(i+1).padStart(2,"0"),"gp-cover");
      if(g.cover && /^(https:\/\/|\/(?!\/))/.test(g.cover)){
        const art=add(plate,"img",null);
        art.alt="";art.loading="lazy";art.referrerPolicy="no-referrer";
        art.onerror=()=>art.remove();art.src=g.cover;
      }
      const copy=add(item,"div",null);
      add(copy,"strong",g.title);
      add(copy,"small",number(g.sessions)+(g.sessions===1?" session":" sessions")+" · "+g.earned+" unlocked");
      const bar=add(copy,"div",null,"gp-bar");
      add(bar,"i",null).style.width=100*g.total/(first?.total||1)+"%";
      add(item,"b",time(g.total));
    });
    if(!rows.length)add(playList,"p","Game stats appear after the first session.","gp-hint");
    if(rows.length>5)control(playList,expanded?"Show fewer":"All "+rows.length+" games",()=>{expanded=!expanded;paintGames()});
  }
  control(toggle,"Most played",()=>paintGames("top")).dataset.view="top";
  control(toggle,"Recent",()=>paintGames("recent")).dataset.view="recent";
  const steamTab=control(toggle,"Steam",()=>paintGames("steam"));
  steamTab.dataset.view="steam";
  function showSteam(info,open=false){
    steam=info || null;
    steamTab.hidden=steamLine.hidden=!steam;
    steamLine.replaceChildren();
    if(steam){
      add(steamLine,"small","Steam · Only you");
      const cells=add(steamLine,"dl",null,"gp-metrics");
      const hours=n=>typeof n==="number"?time(n*60000):"Hidden";
      const facts=[["Time played",hours(steam.minutes)],["Games",number(steam.games)]];
      if(typeof steam.played==="number" && steam.minutes!==null)facts.push(["Games played",number(steam.played)]);
      if(typeof steam.recent==="number")facts.push(["Last 2 weeks",hours(steam.recent)]);
      for(const [label,value] of facts){
        const cell=add(cells,"div",null);
        add(cell,"dt",label);add(cell,"dd",value);
      }
    }
    paintGames(steam && open ? "steam" : !steam && view==="steam" ? "top" : view);
    if(steam && open)wall.scrollIntoView({block:"center"});
  }
  showSteam(options.shared?null:options.steam);
  const cabinet=add(sections,"section",null,"gp-panel");
  const medalHead=add(cabinet,"div",null,"gp-heading");
  add(medalHead,"h3","Trophy case");
  const tabs=add(medalHead,"div",null,"gp-pick");
  const shelf=add(cabinet,"div",null,"gp-medals");
  const sorted=[...stats.medals].sort((a,b)=>tiers.indexOf(a.tier)-tiers.indexOf(b.tier));
  function paintMedals(onlyCampaigns=false,limit=4){
    shelf.replaceChildren();
    for(const button of tabs.children)button.setAttribute("aria-pressed",String((button===campaigns)===onlyCampaigns));
    const rows=onlyCampaigns?sorted.filter(b=>b.campaign):sorted;
    rows.slice(0,limit).forEach(b=>medal(shelf,icons,b));
    if(!rows.length){
      add(shelf,"p",onlyCampaigns?"Finish your first campaign map to earn a medal.":"Launch a game to earn your first achievement.","gp-hint");
      if(onlyCampaigns)control(shelf,"Explore campaigns",openCampaign);
    }
    if(rows.length>limit)control(shelf,"Show more · "+(rows.length-limit)+" left",()=>paintMedals(onlyCampaigns,limit+12));
    else if(limit>4)control(shelf,"Show fewer",()=>paintMedals(onlyCampaigns));
  }
  control(tabs,"All",()=>paintMedals(false));
  const campaigns=control(tabs,"Campaigns",()=>paintMedals(true));
  paintMedals();
  return showSteam;
}

function connections(root,data,options,steamChanged){
  const settings=add(root,"section",null,"gp-panel gp-external");
  settings.tabIndex=-1;
  settings.setAttribute("aria-label","Other platforms");
  const header=add(settings,"div",null,"gp-heading");
  add(header,"h3","Other platforms");add(header,"small","Only you");
  add(settings,"p","Imported stats appear at the top of your profile, separate from your PlayBound totals.","gp-hint");
  const grid=add(settings,"div",null,"gp-connections");
  const steam=add(grid,"div",null,"gp-service");
  const retro=add(grid,"div",null,"gp-service");
  options.retro(add(retro,"div",null));
  function showSteam(info){
    steam.replaceChildren();
    add(steam,"strong","Steam");
    const form=add(steam,"form",null,"gp-form");
    if(info){
      add(form,"p",number(info.games)+" games"+(info.minutes===null?" · Playtime hidden":" · "+time(info.minutes*60000)));
      add(form,"small","SteamID "+info.steamId);
      control(form,"View owned games",options.openStores);
      for(const game of info.top.slice(0,5)){
        const row=add(form,"div",null,"gp-external-row");
        add(row,"span",game.title);add(row,"b",time(game.minutes*60000));
      }
      add(form,"small","Updated "+new Date(info.updated).toLocaleDateString());
      const actions=add(form,"div",null,"gp-actions");
      control(actions,"Refresh",()=>run({action:"refreshSteam"}));
      control(actions,"Disconnect",()=>run({action:"disconnectSteam"}));
    }else{
      add(form,"small","Your public Steam games will also appear in Owned, even if you’ve never installed them.");
      const label=add(form,"label","Public Steam profile link or SteamID64");
      const input=add(label,"input",null);
      input.placeholder="steamcommunity.com/id/…";input.required=true;input.maxLength=256;input.autocomplete="off";
      const submit=add(form,"button","Import Steam stats","gp-button");submit.type="submit";
      form.onsubmit=e=>{e.preventDefault();void run({action:"steam",profile:input.value.trim()})};
    }
    const notice=add(steam,"p","","gp-hint"); notice.setAttribute("role","status");
    async function run(body){
      form.inert=true;
      notice.classList.remove("gp-error");
      notice.textContent="Updating…";
      try{
        const reply=await options.request(body);
        if(reply.error)throw new Error(reply.error);
        showSteam(reply.steam);
        steamChanged(reply.steam,body.action==="steam");
      }catch(error){notice.classList.add("gp-error");notice.textContent=error.message || "Unable to update Steam.";form.inert=false}
    }
  }
  showSteam(data.steam);
  const stores=add(settings,"div",null,"gp-actions");
  for(const store of data.imports || []){
    const names={gog:"GOG",xbox:"Xbox",epic:"Epic",steam:"Steam"};
    add(stores,"span",(Object.hasOwn(names,store.store)?names[store.store]:store.store)+" · "+number(store.count)+" owned");
  }
  control(stores,"Manage store libraries",options.openStores);
}

export async function mountGamingProfile(root,options){
  root.classList.add("gp-profile");
  root.replaceChildren();
  const status=add(root,"p","Loading gaming stats…","gp-hint");
  status.setAttribute("role","status");
  try{
    const data=options.shared ? {stats:options.shared} : await options.request();
    if(data.error || !data.stats)throw Error("Stats unavailable");
    if(!root.contains(status))return;
    status.remove();
    const steamChanged=overview(root,data.stats,{...options,steam:data.steam});
    if(!options.shared){
      const scope=add(root,"div",null,"gp-visibility");
      const label=add(scope,"label",null);
      const share=add(label,"input",null);
      share.type="checkbox";share.checked=data.sharing==="friends";
      label.append(" Share PlayBound stats with friends");
      const note=add(scope,"small","Friends won’t see your stats while you appear offline or hide activity.");
      share.onchange=async()=>{
        share.disabled=true;
        try{
          const saved=await options.request({action:"sharing",sharing:share.checked?"friends":"private"});
          if(saved.error || !saved.sharing)throw Error();
          note.textContent=share.checked?"Shared with friends when your activity is visible.":"Your stats are private.";
        }catch{share.checked=!share.checked;note.textContent="Couldn’t save. Try again."}
        finally{share.disabled=false}
      };
      connections(root,data,options,steamChanged);
    }
  }catch{
    if(!root.contains(status))return;
    status.textContent="Couldn't load gaming stats.";
    control(root,"Try again",()=>mountGamingProfile(root,options));
  }
}
