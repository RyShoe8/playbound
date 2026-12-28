// The website and the launcher render the same profile. All account and game
// strings go through textContent. Only built-in icons use SVG markup.
import { mountOwned } from "./owned.mjs";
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

function genrePanel(root,style,shared) {
  if (!style?.genres?.length) return;
  const section=add(root,"section",null,"gp-panel gp-style");
  const intro=add(section,"div",null);
  add(intro,"small",shared?"Gamer type":"Your gamer type");
  add(intro,"h3",style.title);
  add(intro,"p","Based on PlayBound hours. Games with multiple genres split their time evenly.","gp-hint");
  const chart=add(section,"div",null,"gp-genres");
  add(chart,"strong","Most played genres");
  const list=add(chart,"ol",null);
  function draw(all){
    list.replaceChildren();
    for(const {genre,ms} of style.genres.slice(0,all?undefined:3)){
      const row=add(list,"li",null);
      add(row,"span",genre);
      const bar=add(row,"div",null,"gp-bar");
      bar.setAttribute("aria-hidden","true");
      add(bar,"i",null).style.width=100*ms/(style.genres[0].ms||1)+"%";
      add(row,"b",time(ms));
    }
  }
  draw(false);
  if(style.genres.length>3){
    const toggle=control(chart,"All genres",()=>{
      const next=toggle.getAttribute("aria-expanded")!=="true";
      draw(next);
      toggle.textContent=next?"Top three":"All genres";
      toggle.setAttribute("aria-expanded",String(next));
    });
    toggle.setAttribute("aria-expanded","false");
  }
}

function trophyGroups(stats,onlyCampaigns){
  const library=new Map(stats.library.map(g=>[g.slug,g]));
  const grouped=new Map();
  for(const badge of stats.medals){
    if(onlyCampaigns&&!badge.campaign)continue;
    const key=badge.gameSlug||badge.slug||badge.label;
    const game=library.get(key);
    if(!grouped.has(key))grouped.set(key,{title:game?.title||badge.gameTitle||badge.label,medals:[]});
    grouped.get(key).medals.push(badge);
  }
  return [...grouped.values()].sort((a,b)=>b.medals.length-a.medals.length||a.title.localeCompare(b.title));
}

function overview(root,stats,options) {
  const {icons,openGame,openCampaign}=options;
  const last=!options.shared && stats.lastSession;
  const title=last && stats.library.find(game=>game.slug===last.slug);
  if(title){
    const summary=add(root,"section",null,"gp-panel gp-last-session");
    const review=last.review;
    const imageUrl=review?.wide && options.sessionImage?.(review.wide);
    if(imageUrl) {
      const image=add(summary,"img",null,"gp-session-image");
      image.alt=""; image.referrerPolicy="no-referrer"; image.decoding="async";
      image.onerror=()=>image.remove(); image.src=imageUrl;
    }
    const copy=add(summary,"div",null,"gp-session-copy");
    add(copy,"small",last.shared?"Last group session":"Last session");
    const edition=review?.name || last.edition;
    add(copy,"h3",title.title+(edition?" · "+edition:""));
    add(copy,"p",number(last.minutes)+" min played · "+number(title.earned)+" achievements unlocked overall","gp-hint");
    const actions=add(copy,"div",null,"gp-session-actions");
    if(review && options.reviewGame) {
      const play=control(actions,"Play again",()=>options.reviewGame(last.slug,review.editionSlug));
      play.title=review.editionSlug?"Review this edition before playing":"Review this game before playing";
      add(copy,"span",play.title,"gp-hint");
    } else if(review===null && (last.edition || last.editionSlug)){
      add(copy,"span","This edition could not be verified. Check available builds on the game page.","gp-hint");
      if(options.reviewGame && options.achievementLink)control(actions,"View game",()=>options.reviewGame(last.slug,null));
    }
    if(options.achievementLink || !review || review.editionSlug || !options.reviewGame) {
      control(actions,options.achievementLink?"Achievements":"View game",()=>openGame(last.slug));
    }
    control(actions,"Dismiss",()=>summary.remove(),"gp-import");
  }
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
  add(headline,"p",first ? "Most played · "+first.title : options.shared ? "No PlayBound sessions yet." : "Play a game in the launcher to start your record.");
  if(!options.shared)control(headline,"Connected accounts ↓",()=>{
    const panel=root.querySelector(".gp-external");
    panel?.scrollIntoView({block:"start"});
    panel?.focus({preventScroll:true});
  },"gp-import");
  const scores=add(summary,"dl",null,"gp-metrics");
  for(const [label,value] of [["Games",stats.games],["Sessions",stats.sessions],["Parties",stats.parties],["Best streak",stats.best+"d"]]){
    const cell=add(scores,"div",null);
    add(cell,"dt",label);add(cell,"dd",number(value));
    if(label==="Parties")cell.title="Each party counts once when you and another signed-in player launch the same game together.";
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
  if(options.recaps && !options.shared){
    const recaps=add(root,"section",null,"gp-recaps");
    recaps.setAttribute("aria-label","Mission recaps");
    void mountMissionRecaps(recaps,options.recaps,true);
  }
  genrePanel(root,stats.style,options.shared);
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
    if(!rows.length)add(playList,"p",options.shared ? "No Steam playtime to show." : "No playtime to show. Check Game details in Steam’s privacy settings, then refresh.","gp-hint");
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
      add(steamLine,"small","Steam");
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
  showSteam(options.steam);
  const cabinet=add(sections,"section",null,"gp-panel");
  const medalHead=add(cabinet,"div",null,"gp-heading");
  add(medalHead,"h3","Trophy case");
  const tabs=add(medalHead,"div",null,"gp-pick");
  const shelf=add(cabinet,"div",null,"gp-medals");
  function paintMedals(onlyCampaigns=false){
    shelf.replaceChildren();
    for(const button of tabs.children)button.setAttribute("aria-pressed",String((button===campaigns)===onlyCampaigns));
    const groups=trophyGroups(stats,onlyCampaigns);
    if(!groups.length){
      add(shelf,"p",options.shared ? "No medals here yet." : onlyCampaigns?"Finish your first campaign map to earn a medal.":"Launch a game to earn your first achievement.","gp-hint");
      if(onlyCampaigns)control(shelf,"Explore campaigns",openCampaign);
      return;
    }
    const rows=add(shelf,"div",null);
    let shown=0;
    function more(){
      for(const {title,medals} of groups.slice(shown,shown+8)){
        const group=add(rows,"details",null,"gp-trophy-game");
        const head=add(group,"summary",null);
        medals.sort((a,b)=>tiers.indexOf(a.tier)-tiers.indexOf(b.tier));
        glyph(head,icons,medals[0].tier,"trophy");
        add(head,"strong",title);
        add(head,"small",number(medals.length)+(medals.length===1?" trophy":" trophies"));
        group.ontoggle=()=>{
          if(!group.open||group.childElementCount>1)return;
          for(const b of medals)medal(group,icons,b.campaign?b:{...b,label:null});
        };
        shown++;
      }
      next.hidden=shown>=groups.length;
      next.textContent="More games · "+number(groups.length-shown)+" left";
    }
    const next=control(shelf,"More games",more);
    more();
  }
  control(tabs,"All",()=>paintMedals(false));
  const campaigns=control(tabs,"Campaigns",()=>paintMedals(true));
  paintMedals();
  return showSteam;
}

// Imported progress never contributes to the PlayBound trophy count.
export function platformAwards(root, game) {
  for (const [label,items] of [["Unlocked",game.earned],["Locked",game.locked]]) {
    if (!items.length) continue;
    const group=add(root,"details",null,"gp-unlocks");
    add(group,"summary",label+" · "+number(items.length));
    const list=add(group,"ul",null);
    let shown=0;
    function more(){
      for (const name of items.slice(shown,shown+50)) add(list,"li",name);
      shown+=50;
      next.hidden=shown>=items.length;
    }
    const next=control(group,"Show more",more);
    more();
  }
}

// Only send game IDs, titles and progress. Never upload raw Heroic caches.
export function heroicGogProgress(library,cache) {
  const games=[];
  for(const game of library?.games || []) {
    const id=String(game?.app_name ?? "");
    if(!/^[1-9]\d{0,15}$/.test(id) || !game.title)continue;
    const items=cache?.[id]?.achievements ?? cache?.[id];
    if(!Array.isArray(items) || !items.length)continue;
    const earned=[],locked=[],seen=new Set();
    for(const item of items){
      if(item?.id==null || seen.has(String(item.id)))continue;
      seen.add(String(item.id));
      const unlocked=typeof item.date_unlocked==="string" && Number.isFinite(Date.parse(item.date_unlocked));
      if(!unlocked && item.date_unlocked!==null)throw Error("Invalid GOG unlock date.");
      const name=!unlocked && !item.visible ? "Hidden achievement" : item.name || "Unnamed achievement";
      (unlocked ? earned : locked).push(name);
    }
    if(earned.length+locked.length)games.push({id:"gog:"+id,store:"GOG",title:game.title,earned,locked});
  }
  if(!games.length)throw Error("No matching GOG achievements. Open your games in Heroic and refresh the cache first.");
  return {source:"heroic-gog",games};
}

function platformImports(root,initial,options,importHost) {
  const box=add(root,"section",null,"gp-service gp-platforms");
  if(!importHost)add(box,"strong","Platform achievements");
  if(window.playbound?.gogAwards)control(box,"Sync GOG achievements from Heroic",async()=>{
    try{
      const data=await window.playbound.gogAwards();
      if(!confirm("Import progress for "+data.games.length+" GOG games into this account?"))return;
      const reply=await options.request({action:"importAchievements",...data});
      if(reply.error)throw Error(reply.error);
      paint(reply.platformSummary);
      status.textContent="GOG achievements updated.";
    }catch(e){status.textContent=e.message}
  });
  const advanced=add(importHost||box,"details",null);
  add(advanced,"summary",importHost?"Import achievements":"Advanced · Import from Playnite or Heroic");
  const help=add(advanced,"details",null);
  add(help,"summary","How to export achievements");
  add(help,"p","Install SuccessStory and the PlayBound Library extension 1.2 or later in Playnite. Refresh SuccessStory, then choose PlayBound → Export achievements for PlayBound. Only games with cached platform achievements are included.");
  if(options.downloadExtension)control(help,"Get PlayBound Library",options.downloadExtension);
  add(help,"p","For Heroic, select both gog_library.json and gog_achievements.json in the store_cache folder. Only the matched games and achievement names are sent.");
  const form=add(advanced,"form",null,"gp-form");
  const label=add(form,"label","Achievements JSON · up to 4 MB of progress");
  const input=add(label,"input",null);
  input.type="file";input.accept=".json,application/json";input.required=true;input.multiple=true;
  const actions=add(form,"div",null,"gp-actions");
  const submit=add(actions,"button","Import achievements","gp-button");submit.type="submit";
  const clear=control(actions,"Remove import",()=>{
    if(window.confirm("Remove all imported platform achievements?"))void save(true);
  });
  const status=add(importHost?advanced:box,"p","","gp-hint");status.setAttribute("role","status");
  const view=add(box,"div",null,"gp-form");
  const jump=add(root.closest(".gp-profile").querySelector(".gp-trophy"),"div",null);
  function paint(data){
    view.replaceChildren();jump.replaceChildren();
    clear.hidden=!data;
    if(importHost)box.hidden=!data;
    if(!data)return;
    const total=data.games.reduce((n,g)=>n+g.earned,0);
    control(jump,number(total)+" imported unlocks ↓",()=>view.scrollIntoView({block:"center"}),"gp-import");
    add(view,"small","Imported "+new Date(data.updated).toLocaleDateString());
    const byStore=new Map();
    for(const game of data.games){
      if(!byStore.has(game.store))byStore.set(game.store,[]);
      byStore.get(game.store).push(game);
    }
    for (const [store,games] of byStore) {
      const block=add(view,"details",null,"gp-provider");
      const earned=games.reduce((n,g)=>n+g.earned,0);
      const possible=games.reduce((n,g)=>n+g.total,0);
      const head=add(block,"summary",store+" · "+number(earned)+" / "+number(possible)+" unlocked");
      const bar=add(head,"progress",null);
      bar.max=possible;bar.value=earned;bar.setAttribute("aria-label",store+" progress");
      block.ontoggle=()=>{
        if(!block.open || block.childElementCount>1)return;
        const picker=add(block,"label","Game");
        const select=add(picker,"select",null);
        for(const g of games.sort((a,b)=>a.title.localeCompare(b.title))){
          add(select,"option",g.title+" · "+g.earned+" / "+g.total).value=g.id;
        }
        const detail=add(block,"div",null);
        async function load(){
          const id=select.value;
          detail.textContent="Loading…";
          try{
            const {game}=await options.request({action:"platformGame",id});
            if(select.value!==id)return;
            if(game?.id!==id)throw Error();
            detail.replaceChildren();
            platformAwards(detail,game);
          }catch{if(select.value===id){detail.textContent="Couldn’t load achievements. ";control(detail,"Retry",load)}}
        }
        select.onchange=load;
        void load();
      };
    }
  }
  async function save(remove){
    form.inert=true;
    status.textContent=remove?"Removing…":"Checking export…";
    try{
      let body={action:"clearAchievements"};
      if(!remove){
        const files=Array.from(input.files);
        const read=async file=>JSON.parse((await file.text()).replace(/^\uFEFF/,""));
        const library=files.find(f=>f.name==="gog_library.json");
        const cache=files.find(f=>f.name==="gog_achievements.json");
        let parsed;
        if(cache || library){
          if(!library || !cache || files.length!==2)throw Error("Choose gog_library.json and gog_achievements.json together.");
          if(files.some(f=>f.size>16000000))throw Error("Each Heroic file must be under 16 MB.");
          parsed=heroicGogProgress(await read(library),await read(cache));
        }else{
          if(files.length!==1 || files[0].size>4000000)throw Error("Choose one PlayBound achievements export under 4 MB.");
          parsed=await read(files[0]);
          if(parsed?.source!=="successstory" || !parsed.games?.length)throw Error("Choose a PlayBound achievements export from SuccessStory.");
        }
        if(!clear.hidden && !window.confirm("Update progress for the games in this export? Other games will stay unchanged.")){status.textContent="";return}
        body={action:"importAchievements",source:parsed.source,games:parsed.games};
      }
      const result=await options.request(body);
      if(result.error || !Object.hasOwn(result,"platformSummary"))throw Error(result.error || "Couldn’t save the change.");
      paint(result.platformSummary);
      form.reset();
      status.textContent=remove?"Import removed.":"Achievements imported. Export again to refresh progress.";
    }catch(error){status.textContent=error instanceof SyntaxError?"Choose a valid JSON export.":error.message || "Couldn’t update achievements."}
    finally{form.inert=false}
  }
  form.onsubmit=e=>{e.preventDefault();void save(false)};
  paint(initial);
}

async function steamAwards(root,games){
  await Promise.all(games.map(async game=>{
    const group=add(root,"details",null,"gp-provider");
    const label=add(group,"summary",game.title+" · Checking achievements…");
    const body={appId:String(game.id)};
    try{
      const {awards}=await window.playbound.experience("achievements",body);
      if(!awards?.length){group.remove();return;}
      const earned=awards.filter(a=>a.earned).map(a=>a.name);
      label.textContent=game.title+" · "+earned.length+" / "+awards.length+" unlocked";
      platformAwards(group,{earned,locked:awards.filter(a=>!a.earned).map(a=>a.name)});
    }catch{group.remove()}
  }));
  if(!root.childElementCount)add(root,"p","Steam didn’t return any achievements for these games.","gp-hint");
}

function linkedAwards(summary,{accounts=[],linkedProgress=[]},options){
  for(const {connectionId,games} of linkedProgress){
    const group=add(summary,"details",null,"gp-provider");
    const account=accounts.find(a=>a.id===connectionId);
    add(group,"summary","GOG Galaxy · "+games.reduce((n,g)=>n+g.earned,0)+" unlocked"+(account?.hint?" · "+account.hint:""));
    for(const game of games){
      const block=add(group,"details",null,"gp-unlocks");
      add(block,"summary",game.title+" · "+game.earned+" / "+game.total);
      block.ontoggle=async()=>{
        if(!block.open||block.childElementCount>1)return;
        const content=add(block,"div","Loading…");
        try{
          const reply=await options.request({action:"platformGame",id:game.id,connectionId});
          if(!reply.game)throw Error();
          content.replaceChildren();platformAwards(content,reply.game);
        }catch{content.textContent="Couldn’t load progress. Refresh to try again."}
      };
    }
  }
}

// Fixed artwork only. Profile names, store labels and game titles are plain text.
const accountIcons={
  steam:'<circle cx="12" cy="12" r="11" fill="currentColor"/><g stroke="#10253b" fill="none"><circle cx="16" cy="8" r="4" stroke-width="1.8"/><circle cx="16" cy="8" r="2" fill="#10253b"/><circle cx="8" cy="16" r="3.2" stroke-width="1.6"/><path d="M0 12l8 4m2-2 4-4" stroke-width="3" stroke-linecap="round"/></g>',
  retro:'<path d="M7 6h10c2 0 3 2 4 6l1 5c0 3-3 4-5 1l-2-2H9l-2 2c-2 3-5 2-5-1l1-5c1-4 2-6 4-6Z"/><path d="M6 11h4M8 9v4m7-1h.1M18 10h.1"/>',
  library:'<path d="M4 4v16m4-16v16m4-16v16m3-15 5 14"/>',
};

function accountRow(host,icon,title,description,action,expanded=false){
  const row=add(host,"section",null,"gp-account");
  const head=add(row,"div",null,"gp-account-head");
  const mark=add(head,"span",null,"gp-mark gp-"+icon+"-mark");
  mark.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+accountIcons[icon]+'</svg>';
  const copy=add(head,"div",null,"gp-account-copy");
  const name=add(copy,"strong",title);
  const note=add(copy,"small",description);
  const actions=add(head,"div",null,"gp-account-actions");
  const body=add(row,"div",null,"gp-account-body");
  body.hidden=!expanded;
  const toggle=control(actions,action,()=>{
    body.hidden=!body.hidden;
    toggle.setAttribute("aria-expanded",String(!body.hidden));
  },"gp-button gp-expand");
  toggle.setAttribute("aria-expanded",String(expanded));
  toggle.setAttribute("aria-label",action+(action==="Add games"?" from ":" ")+title);
  return {body,actions,name,note,toggle};
}

function webSteamAwards(section,games){
  for(const game of games){
    const group=add(section,"details",null,"gp-provider");
    const label=add(group,"summary",game.title);
    group.ontoggle=async function load(){
      if(!group.open || group.childElementCount>1)return;
      const panel=add(group,"div","Loading…");
      try{
        const response=await fetch("/api/library/steam-achievements",{
          method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({appId:String(game.id)})
        });
        const {awards}=await response.json();
        if(!response.ok)throw Error();
        if(!awards?.length){panel.textContent="No achievements available for this game.";return;}
        const earned=awards.filter(a=>a.earned).map(a=>a.name);
        label.textContent=game.title+" · "+earned.length+" of "+awards.length+" unlocked";
        panel.replaceChildren();
        platformAwards(panel,{earned,locked:awards.filter(a=>!a.earned).map(a=>a.name)});
      }catch{
        panel.textContent="Couldn’t load achievements. ";
        control(panel,"Try again",()=>{panel.remove();void load()});
      }
    };
  }
}

function webAccounts(settings,initial,options){
  return {
    account(list,item,title,data,main,expanded){
      if(!item)return accountRow(list,"steam","Steam","Bring your games and playtime to PlayBound.","Connect");
      const stats=main && data.steam;
      const multiple=item.steamId && data.accounts.filter(a=>a.steamId).length>1;
      if(multiple)title+=" · …"+item.steamId.slice(-4);
      else if(item.hint)title+=" · "+item.hint;
      const facts=[];
      if(multiple&&main)facts.push("Used for stats");
      const count=stats?stats.games:item.count;
      if(item.library||stats)facts.push(number(count)+(count===1?" game":" games"));
      if(stats&&stats.minutes!=null)facts.push(time(stats.minutes*60000)+" played");
      if(!item.library)facts.push("Hidden from Owned");
      if(item.updatedAt)facts.push("Synced "+new Date(item.updatedAt).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"}));
      const row=accountRow(list,item.steamId?"steam":"library",title,facts.join(" · "),"Manage",expanded);
      add(row.name,"span",item.issue?"Sync failed":"Connected",item.issue?"gp-sync-error":"gp-connected");
      if(item.issue)add(row.note,"span"," · Showing your last sync.");
      if(item.steamId)add(row.body,"small","Steam ID · "+item.steamId);
      const games=stats&&item.achievements?stats.top.filter(g=>g.id).slice(0,3):[];
      if(games.length){
        const details=add(row.body,"details",null);
        add(details,"summary","Achievements for your most played games");
        webSteamAwards(details,games);
      }
      const progress=data.linkedProgress?.find(p=>p.connectionId===item.id);
      if(progress)linkedAwards(row.body,{accounts:[item],linkedProgress:[progress]},options);
      return row;
    },
    extras({area,local,devices,library}){
      const retro=accountRow(area,"retro","RetroAchievements","Track your progress in retro games.","Connect");
      options.retro(add(retro.body,"div",null),user=>{
        retro.name.textContent="RetroAchievements";
        if(user)add(retro.name,"span","Connected","gp-connected");
        retro.note.textContent=user||"Track your progress in retro games.";
        retro.toggle.textContent=user?"Manage":"Connect";
        retro.toggle.setAttribute("aria-label",retro.toggle.textContent+" RetroAchievements");
      });
      const other=accountRow(area,"library","Epic, GOG and more","Sync with the launcher or import games and achievements.","Add games");
      local.remove();
      add(other.body,"p","Open Store accounts in the PlayBound launcher to sync games from your computer.");
      library.querySelector("summary").textContent="Import a game library";
      other.body.append(library);
      platformImports(settings,initial.platformSummary,options,other.body);
      const footer=add(area,"div",null,"gp-account-footer");
      control(footer,"View owned games",options.openStores);
      const remote=add(footer,"details",null,"gp-remote");
      add(remote,"summary","Install from another device");
      remote.append(devices);
    }
  };
}

function connections(root,data,options,steamChanged){
  const settings=add(root,"section",null,"gp-panel gp-external");
  settings.tabIndex=-1;
  settings.setAttribute("aria-label","Connected accounts");
  const header=add(settings,"div",null,"gp-heading");
  add(header,"h3","Connected accounts");add(header,"small","Private settings");
  add(settings,"p","Your profile visibility applies to Steam playtime and imported achievement counts. Only you can manage these accounts or browse your full imports.","gp-hint");
  const css=add(settings,"link",null);
  css.rel="stylesheet";
  css.href=window.playbound ? new URL("./owned.css",import.meta.url).href : "/library-owned/owned.css";
  let host=settings,update=()=>{};
  if(window.playbound){
    const grid=add(settings,"div",null,"gp-connections");
    host=add(grid,"div",null,"gp-service");
    const retro=add(grid,"div",null,"gp-service");
    options.retro(add(retro,"div",null));
    const summary=add(host,"div",null,"gp-form");
    platformImports(settings,data.platformSummary,options);
    const stores=add(settings,"div",null,"gp-actions");
    update=next=>{
      const {steam:info,accounts=[],imports=[]}=next;
      summary.replaceChildren();
      add(summary,"strong","Steam");
      if(info){
        add(summary,"small",number(info.games)+" games"+(info.minutes===null?"":" · "+time(info.minutes*60000)));
        for(const game of info.top.slice(0,5)){
          const row=add(summary,"div",null,"gp-external-row");
          add(row,"span",game.title);add(row,"b",time(game.minutes*60000));
        }
        if(accounts.find(a=>a.steamId)?.achievements)void steamAwards(summary,info.top.filter(g=>g.id).slice(0,3));
      }
      linkedAwards(summary,next,options);
      stores.replaceChildren();
      const names={gog:"GOG",xbox:"Xbox",epic:"Epic",steam:"Steam"};
      for(const store of imports)add(stores,"span",(Object.hasOwn(names,store.store)?names[store.store]:store.store)+" · "+number(store.count)+" owned");
      control(stores,"View owned games",options.openStores);
    };
    update(data);
  }
  void mountOwned(add(host,"div",null),null,null,null,{
    profile:options.request,initial:data,
    profileLayout:window.playbound?null:webAccounts(settings,data,options),
    reload:async()=>{
      const next=await options.request();
      if(next.error)throw Error(next.error);
      update(next);
      steamChanged(next.steam,!!next.steam && (!!window.playbound||!data.steam));
      data=next;
      return next;
    }
  });
}

function visibility(root,data,options){
  const panel=add(root,"div",null,"gp-visibility");
  const copy=add(panel,"div",null);
  add(copy,"strong","Who can see my gaming stats?");
  add(copy,"p","Includes game and edition hours, top games, genres, your gamer title, Steam playtime and achievements.","gp-hint");
  const buttons=add(panel,"div",null,"gp-pick");
  buttons.setAttribute("role","group");
  buttons.setAttribute("aria-label","Gaming stats visibility");
  const note=add(panel,"small",null);
  note.setAttribute("role","status");
  const choices=[
    ["public","Public","Anyone who visits your profile can see your stats."],
    ["friends","Friends only","Only your PlayBound friends can see your stats."],
    ["private","Private","Only you can see your stats."],
  ];
  function paint(){
    const selection=choices.find(([key])=>key===data.sharing) ?? choices[2];
    for(const button of buttons.children)button.setAttribute("aria-pressed",String(button.dataset.scope===selection[0]));
    note.textContent=selection[2]+(selection[0]==="private"?"":" Appearing offline or hiding activity keeps them private.");
  }
  for(const [key,label] of choices){
    control(buttons,label,async()=>{
      if(data.sharing===key)return;
      for(const button of buttons.children)button.disabled=true;
      note.textContent="Saving…";
      try{
        const saved=await options.request({action:"sharing",sharing:key});
        if(saved?.sharing!==key || saved.error)throw Error();
        data.sharing=key;
        paint();
      }catch{
        note.textContent="Couldn’t confirm that change. Refresh your profile and try again.";
      }finally{
        for(const button of buttons.children)button.disabled=false;
      }
    }).dataset.scope=key;
  }
  paint();
}

function sharedAchievements(root,providers){
  if(!providers?.length)return;
  const section=add(root,"section",null,"gp-panel gp-platforms gp-shared-awards");
  add(section,"h3","Platform achievements");
  for(const {store,earned,count,top} of providers){
    const group=add(section,"details",null,"gp-provider");
    add(group,"summary",store+" · "+number(earned)+" unlocked across "+number(count)+(count===1?" game":" games"));
    if(count>top.length)add(group,"small","Top "+top.length+" games by unlocks");
    for(const game of top){
      const row=add(group,"div",null,"gp-external-row");
      add(row,"span",game.title);
      add(row,"b",number(game.earned)+" / "+number(game.total));
    }
  }
}

export async function mountGamingProfile(root,options){
  root.classList.add("gp-profile");
  root.replaceChildren();
  const status=add(root,"p","Loading gaming stats…","gp-hint");
  status.setAttribute("role","status");
  try{
    const data=options.shared ?? await options.request();
    if(data.error || !data.stats)throw Error("Stats unavailable");
    if(!root.contains(status))return;
    status.remove();
    if(!options.shared)visibility(root,data,options);
    const steamChanged=overview(root,data.stats,{...options,steam:data.steam});
    if(options.shared)sharedAchievements(root,data.achievements);
    else connections(root,data,options,steamChanged);
  }catch{
    if(!root.contains(status))return;
    status.textContent="Couldn't load gaming stats.";
    control(root,"Try again",()=>mountGamingProfile(root,options));
  }
}

export async function mountMissionRecaps(root,request,own=false){
  const generation=Symbol();
  root.recapRequest=generation;
  const refresh=()=>mountMissionRecaps(root,request,own);
  const active=()=>root.recapRequest===generation && root.isConnected;
  function stop(){
    root.querySelectorAll("video").forEach(video=>{video.pause();video.removeAttribute("src");video.load();});
  }
  stop();
  root.replaceChildren();
  try{
    const {clips}=await request({action:"list"});
    if(!active())return;
    if(!Array.isArray(clips))throw Error();
    if(!clips.length)return;
    root.classList.add("gp-panel","gp-recaps");
    const heading=add(root,"header",null,"gp-heading");
    add(heading,"h2","Mission recaps");
    add(heading,"span",clips.length+" video"+(clips.length===1?"":"s"),"gp-earned");
    if(own)add(root,"p","PlayBound makes these videos automatically after eligible missions. Each one stays here for 30 days. Everyone in the video has to agree before it appears on public profiles.","gp-hint");
    const groups=new Map();
    for(const clip of clips){
      if(!groups.has(clip.group))groups.set(clip.group,[]);
      groups.get(clip.group).push(clip);
    }
    let playing;
    for(const list of groups.values()){
      const group=add(root,"section",null,"gp-recap-group");
      add(group,"h3",list[0].campaign);
      const grid=add(group,"div",null,"gp-recap-grid");
      for(const item of list){
        const card=add(grid,"article",null,"gp-recap-card");
        const frame=add(card,"div",null,"gp-recap-frame");
        const caption=add(card,"div",null,"gp-recap-copy");
        const date=new Date(item.readyAt).toLocaleDateString(undefined,{month:"short",day:"numeric"});
        add(caption,"small","Mission "+item.mission+" · "+date+" · "+(item.game==="openra"?"OpenRA":item.game));
        add(caption,"strong",item.title);
        const note=add(caption,"p","","gp-hint");
        const play=control(frame,"",async()=>{
          if(playing)playing();
          const video=document.createElement("video");
          const reset=()=>{
            video.onerror=null;
            video.pause();
            video.removeAttribute("src");
            video.load();
            video.remove();
            play.hidden=false;
            play.disabled=false;
            playing=null;
          };
          playing=reset;
          play.disabled=true;
          note.textContent="";
          try{
            const {url}=await request({action:"watch",clip:item.clip});
            if(!active()||playing!==reset)return;
            if(!url)throw Error();
            video.controls=true;video.playsInline=true;video.autoplay=true;
            video.setAttribute("aria-label",item.title+" recap");
            video.onerror=()=>{reset();note.textContent="Couldn’t play this video. Try again.";};
            video.onended=reset;
            play.hidden=true;
            frame.append(video);
            video.src=url;
          }catch{
            if(playing===reset)reset();
            note.textContent="Video unavailable. Refresh the gallery to try again.";
          }
        },"gp-recap-play");
        play.setAttribute("aria-label","Watch "+item.title);
        const img=add(play,"img",null);
        img.alt="";img.loading="lazy";img.referrerPolicy="no-referrer";img.src=item.poster;
        img.onerror=()=>img.remove();
        add(play,"span","▶  Watch"+(item.seconds?" · "+Math.round(item.seconds)+"s":""));
        if(!own)continue;
        add(caption,"small",(item.shared?"Public":item.approved?"Waiting for teammates":"Private")+" · Expires "+new Date(item.expires).toLocaleDateString());
        const toggle=control(caption,item.approved?"Withdraw sharing":"Share on profiles",async()=>{
          if(!item.approved&&!window.confirm("Allow anyone to watch this video, including player names, on every participant’s public profile once everyone agrees? You can withdraw at any time."))return;
          toggle.disabled=true;
          try{
            const data=await request({action:item.approved?"hide":"share",clip:item.clip});
            if(!data.ok)throw Error();
            if(active())await refresh();
          }catch{
            note.textContent="Couldn’t save this change. Try again.";
            toggle.disabled=false;
          }
        });
      }
    }
    if(own)control(heading,"Refresh",refresh);
  }catch{
    if(active()&&own)control(root,"Retry mission recaps",refresh);
  }
}
