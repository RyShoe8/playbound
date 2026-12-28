import { uiIcon } from "./uiIcons.js";
import { addRowNavigation } from "./cardRow.js";
import { escapeHtml as esc } from "./shared.js";
import { partyStore } from "./partyStore.js";
import { bindGamePartyButton } from "./gamePartyAction.js";

const bridge=window.playbound;
function showBenefits(container,benefits,edition){
  const hero=container.querySelector(".detail-overview-main .detail-hero");
  if(!hero||!benefits?.length)return;
  const icons={
    party:"friends", dedicated_servers:"perkServer", cloud_saves:"perkCloud", pulse:"perkPulse",
    controller_profile:"perkPad", controller_autoconfig:"perkPad", mac_install:"perkMac",
    mod_loader:"mods", multiplayer_connect:"globe", launch_fixes:"wrench", graphics_wrapper:"monitorCheck",
    graphics_options:"monitorCheck", hardware_defaults:"cpu", compatibility_preset:"laptop",
    game_options:"wrench", runtime_setup:"cpu",
  };
  const card=document.createElement("section");
  card.className="desk-benefit-card";
  card.innerHTML='<h2>Enhanced by PlayBound</h2><div class="desk-benefits"></div><details><summary>How it works</summary></details>';
  const list=card.querySelector(".desk-benefits"),info=card.querySelector("details");
  for(const [index,benefit] of benefits.entries()){
    const body=document.createElement("p");
    const title=document.createElement("b");
    title.textContent=benefit.title;
    const icon = uiIcon(icons[benefit.key] || "zap", "perk-art", "36px");
    body.insertAdjacentHTML("afterbegin", icon);
    body.append(title);
    if(benefit.editions?.length)body.append(" · "+benefit.editions.join(", "));
    if(benefit.platforms?.length)body.append(" · "+benefit.platforms.join(", ")+" only");
    body.append(document.createElement("br"),benefit.detail||"");
    info.append(body);
    if(index>=5)continue;
    const b=document.createElement("button");
    b.type="button";
    b.innerHTML=icon+"<span>"+esc(benefit.label)+"</span>";
    b.onclick=()=>{info.open=true;body.scrollIntoView({block:"nearest"});body.tabIndex=-1;body.focus({preventScroll:true})};
    list.append(b);
  }
  const facts=edition && container.querySelector(".detail-overview-sidebar > .detail-sidebar-card:not(.game-completion)");
  if (facts) facts.after(card);
  else hero.after(card);
}
const button=(label,fn,style="btn-secondary")=>{
  const b=document.createElement("button");
  b.className=style+" btn-sm";b.type="button";b.textContent=label;
  b.onclick=async event=>{
    event.stopPropagation();
    if(b.disabled)return;
    b.disabled=true;
    try{await fn(b)}finally{b.disabled=false}
  };
  return b;
};
function panel(parent,title){
  const node=document.createElement("section");
  node.className="detail-section pb-circle";
  node.innerHTML='<h2 class="detail-section-title">'+esc(title)+'</h2>';
  parent.append(node);
  return node;
}
export function shelf(parent,title,node) {
  const wrapper=panel(parent,title);
  const header=wrapper.querySelector("h2");
  node.classList.add("pb-slide");
  wrapper.append(node);
  addRowNavigation(node,header,title);
  return wrapper;
}
export function wireParty(b,slug,edition,title,api,report){
  bindGamePartyButton(b,{gameSlug:slug,editionSlug:edition,title,bridge,navigate:(_view,params)=>api.openPartyHere(params.partyId),report,refresh:()=>api.refreshFriendsData?.()});
}
export function mountCircle(container,{slug,edition,title,online,api,report,join,servers=false}){
  const side=container.querySelector(".detail-overview-sidebar");
  const overview=container.querySelector('[data-panel="overview"]');
  if(!side || !overview|| !bridge.gameCircle)return;
  const block=document.createElement("div");
  block.className="pb-social";
  side.querySelector(".detail-hero-inner")?.after(block);
  if(!block.isConnected)side.prepend(block);
  const path="/games/"+slug+(edition?"/editions/"+edition:"");
  const read=(action,value)=>bridge.gameCircle(slug,edition,action,value);
  const openPage=anchor=>bridge.openExternal("https://playbound.club"+path+anchor,{skipUtm:true});
  const details=container.querySelector("#edition-servers-sec");
  const lobbyPanel=online||servers?panel(block,"Lobby"):null;
  const lobby=lobbyPanel && document.createElement("div");
  if(lobby){lobby.className="pb-live-rooms";lobbyPanel.append(lobby);}
  const refresh=async()=>{
    if(!lobby)return;
    const [p,s]=await Promise.all([read("parties"),servers?bridge.getServers(slug).catch(()=>null):null]);
    if(!lobby.isConnected)return;
    lobby.replaceChildren();
    const active=partyStore.current;
    const party=active?.id&&active.status!=="ended"?active:null;
    const mine=()=>api.openPartyHere(party.id);
    if(party)lobby.append(button("Open party",mine,"btn-primary"));
    else if(online && !container.querySelector("#act-create-party")){
      const b=document.createElement("button");b.className="btn-primary btn-sm";
      wireParty(b,slug,edition,title,api,report);lobby.append(b);
    }
    const openParties=(p?.parties||[]).filter(p=>!p.hasPassword&&p.memberCount<p.maxSize).slice(0,3);
    if(!party)for(const room of openParties){
      const row=document.createElement("div");row.className="pb-person";
      row.innerHTML="<span>"+esc(room.name||"Open party")+"<small>"+room.memberCount+" / "+room.maxSize+" players</small></span>";
      row.append(button("Join",async()=>{
        if(partyStore.current?.id && partyStore.current.status!=="ended")return api.openPartyHere(partyStore.current.id);
        const result=await bridge.joinParty(room.id);
        if(result?.party?.id)api.openPartyHere(result.party.id);
        else report(result?.error||"Could not join this party.",true);
      }));
      lobby.append(row);
    }
    const rows=(s?.servers||[]).filter(r=>r.host&&r.port>0&&r.gameType!=="steam-concurrent"&&r.acceptingPlayers!==false&&!r.protected&&!r.password&&!r.passworded&&(!edition||r.editionSlug===edition)&&(!r.maxPlayers||r.players<r.maxPlayers)).sort((a,b)=>b.players-a.players);
    const available=rows.filter(r=>Number(r.players)>0 && Number(r.players)<Number(r.maxPlayers)).length;
    if(!party && available) {
      const summary=document.createElement("small");
      summary.textContent=available+" active with room";
      lobby.prepend(summary);
    }
    function server(r){
      const row=document.createElement("div");row.className="pb-person";
      row.innerHTML="<span>"+esc(r.name||"Server")+"<small>"+esc(String(r.players??"?"))+" / "+esc(String(r.maxPlayers||"?"))+" players</small></span>";
      row.append(button(party?"Open party":"Join",party?mine:()=>join(r)));
      return row;
    }
    if(!party)for(const r of rows.slice(0,3-openParties.length))lobby.append(server(r));
    if(!rows.length&&!party&&!openParties.length)lobby.append("No open groups listed yet.");
    if(details){
      details.replaceChildren();
      const page=panel(details,"Play Online");
      if(party)page.append(button("Open party",mine));
      else if(online){const b=document.createElement("button");b.className="btn-primary";wireParty(b,slug,edition,title,api,report);page.append(b);}
      if(!rows.length)page.append("No compatible public servers listed right now.");
      for(const r of rows)page.append(server(r));
      page.append(button("Refresh",refresh));
    }
    lobby.append(button("Refresh",refresh));
  };
  void refresh().catch(()=>report("Lobby unavailable.",true));
  void read().then(data=>{
    if(!block.isConnected||!data?.roster)return;
    showBenefits(container,data.benefits,edition);
    const slot=container.querySelector("[data-time-for]");
    if (slot) {
      const key = slot.dataset.timeFor || "official";
      const selected = key === "__base__" || key === "default" ? "official" : key;
      slot.textContent=data.myPlaytime?.find(t=>t.edition===selected)?.label || "";
    }
    if(data.signedIn){
      const friends=panel(block,"Friends");
      const send=async(f)=>{
        const party=partyStore.current;
        if(party?.id&&party.status!=="ended" && (party.gameSlug!==slug || (edition && party.editionSlug!==edition)))return api.openPartyHere(party.id);
        const result=party?.id&&party.status!=="ended"?await bridge.inviteToParty(party.id,[f.id]):await read("invite",f.id);
        const error=result?.error||result?.results?.find(r=>r.status>=400)?.error;
        report(error||"Party invitation sent.",Boolean(error));
      };
      function friend(f,recruit=false){
        const item=document.createElement("details");
        item.innerHTML='<summary>'+(f.image?'<img alt="" width="36" height="36" src="'+esc(new URL(f.image,"https://playbound.club").href)+'">':"")+'<span>'+esc(f.username)+'<small>'+esc(recruit?f.match.join(" · "):f.active?"Playing now":f.online?"Online":"Offline")+'</small></span></summary>';
        for(const t of f.times||[]){
          const time=document.createElement("p");
          time.textContent=t.edition+" · "+t.minutes+" min";item.append(time);
        }
        if(recruit)item.append(button("Friend",async()=>{
          const result=await bridge.sendFriendRequest(f.id,false);
          report(result?.error||"Friend request sent.",!!result?.error);
        }));
        if(online&&(f.invite||recruit))item.append(button("Party",()=>send(f),"btn-primary"));
        if(f.invite){
          if(online){
            const time=document.createElement("input");
            time.type="datetime-local";time.ariaLabel="Party time";
            let eventId,when;
            item.append(time,button("Schedule & invite",async()=>{
              const start=new Date(time.value);
              if(!(+start>Date.now()))return report("Choose a future party time.",true);
              if(!eventId||when!==time.value){
                const result=await bridge.createEvent({title:title+" with friends",plannedParty:true,eventType:"party",gameSlug:slug,editionSlug:edition,visibility:"unlisted",hostType:"community",startsAt:start.toISOString(),endsAt:new Date(+start+7200000).toISOString(),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone});
                eventId=result?.event?.id;when=time.value;
                if(!eventId)return report(result?.error||"Could not schedule party.",true);
              }
              const sent=await bridge.sendFriendMessage({friendId:f.id,eventId,message:"Join me for "+title+". Open the party to RSVP."});
              report(sent?.error||"Party scheduled and invitation sent.",!!sent?.error);
            }));
          }
          item.append(button("Recommend",async()=>{
            const result=await bridge.sendFriendMessage({friendId:f.id,message:"I think you’d like "+title+".",recommendation:path});
            report(result?.error||"Recommendation sent.",!!result?.error);
          }));
        }
        return item;
      }
      const more=document.createElement("details");
      more.innerHTML="<summary>Other friends</summary>";
      for(const f of data.roster)(f.plays?friends:more).append(friend(f));
      if(more.childElementCount>1)friends.append(more);
      if(!data.roster.length)friends.append(button("Find friends",()=>api.navigateTo("friends")));
      if(online){
        const recruits=panel(block,"Recruits");
        for(const f of data.near)recruits.append(friend(f,true));
        if(!data.near.length)recruits.append(data.area?"No nearby players with shared genres are looking right now.":"Opt in to find players within 500 miles who share your genres.");
        recruits.append(button("Recruits & privacy",()=>openPage("#recruits")));
      }
    }
    const cards=document.createElement("div");
    for(const g of data.pool||[]){
      const article=document.createElement("article");
      article.innerHTML=(g.cover?'<img loading="lazy" alt="" src="'+esc(g.cover)+'">':"")+"<b>"+esc(g.title)+"</b><p>"+esc(g.reason)+"</p>";
      article.append(button(g.edition?"View edition":"View game",()=>g.edition?api.openEditionDetail(g.slug,g.edition):api.openGameDetail(g.slug)));
      cards.append(article);
    }
    if(cards.children.length)shelf(overview,"More Like This",cards);
    if(lobbyPanel)void read("hosting").then(result=>{
      if(!overview.isConnected)return;
      const options=(result?.offers||[]).filter(o=>!data.hidden.includes("plan:"+o.plan));
      if(!options.length)return;
      const section=document.createElement("details");
      section.className="desk-host";
      section.innerHTML="<summary>Host a Server</summary><p>A dedicated server keeps your game online for friends, even when you leave.</p>";
      lobbyPanel.append(section);
      const row=document.createElement("div");row.className="pb-hosting";section.append(row);
      function paint(key){
        row.replaceChildren();
        for(const offer of options.filter(o=>o.key===key)){
          const tile=document.createElement("article");
          tile.className="plan-"+offer.plan;
          const brand={arena:"Arena",forge:"Forge",orbit:"Orbit"}[offer.plan];
          tile.innerHTML="<h3>PlayBound "+brand+"</h3><p>"+({arena:"Rent a managed server",forge:"Run it on your own machine",orbit:"Bring your Amazon Lightsail account"})[offer.plan]+"</p><small>"+esc(offer.support)+(offer.pilot?" · Private pilot":"")+"</small>";
          tile.append(button("Plan with "+brand,()=>bridge.openExternal("https://playbound.club/hosting/servers?games="+encodeURIComponent(key)+"#"+offer.plan,{skipUtm:true})));
          if(data.signedIn)tile.append(button("Hide",async()=>{const res=await read("prefs",{hide:"plan:"+offer.plan});if(!res?.error)tile.remove()}));
          row.append(tile);
        }
      }
      const keys=new Map(options.map(o=>[o.key,o.name]));
      if(keys.size>1){
        const select=document.createElement("select");select.ariaLabel="Server edition";
        for(const [key,name]of keys)select.add(new Option(name,key));
        select.onchange=()=>paint(select.value);
        row.before(select);
      }
      paint(options[0].key);
    });
  }).catch(()=>{});
}
