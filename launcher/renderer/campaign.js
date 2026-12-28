import { addRowNavigation } from "./cardRow.js";

// The server selects the game template, calculates standings and writes the recap.
// This view can edit narration only. A saved game result is never posted from here.
function campaignUI() {
  return import("./library-owned/campaignSamples.mjs")
    .catch(() => import("../../platform/public/library-owned/campaignSamples.mjs"));
}

function campaignBrowse() {
  return import("./library-owned/campaignBrowse.mjs")
    .catch(() => import("../../platform/public/library-owned/campaignBrowse.mjs"));
}

export function showCampaign(host, data, changed, openGame, refresh) {
  let story = data.campaign;
  const preview=data.preview;
  let part=data.part||{one:"mission",many:"missions",title:"Mission"};
  let squad=0;
  const item = (parent, tag, text, cls) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    parent.append(node);
    return node;
  };
  function sampleBoard(parent,title,board){
    const box=item(parent,"div",null,"pb-example-board");
    const heading=item(box,"div");
    item(heading,"h3",title);
    item(heading,"strong",board.headline);
    const scroll=item(box,"div",null,"pb-example-scroll");
    scroll.tabIndex=0;
    scroll.setAttribute("role","region");
    scroll.setAttribute("aria-label",title);
    const table=item(scroll,"table");
    table.setAttribute("aria-label",title);
    const header=item(item(table,"thead"),"tr");
    for(const label of board.columns)item(header,"th",label).scope="col";
    const body=item(table,"tbody");
    for(const [name,...cells] of board.rows){
      const row=item(body,"tr");
      item(row,"th",name).scope="row";
      for(const value of cells)item(row,"td",value);
    }
  }
  function exampleStats(panel){
    const stats=data.stats;
    if(!stats?.total || stats.missions?.length!==story.chapters.length)return;
    const section=item(panel,"section",null,"pb-example-stats");
    section.setAttribute("aria-label","Example stats");
    item(section,"h2","Example stats");
    item(section,"p","Sample results for all "+story.chapters.length+" "+part.many+". Choose a "+part.one+" to compare it with the full campaign.");
    const picks=item(section,"div",null,"pb-example-picks");
    picks.setAttribute("role","group");
    picks.setAttribute("aria-label","Show example results");
    story.chapters.forEach((ch,i)=>{
      const button=item(picks,"button",(i+1)+". "+ch.name);
      button.type="button";
      button.setAttribute("aria-pressed",String(i===story.next));
      button.onclick=()=>{
        const y=button.getBoundingClientRect().top;
        story.next=i;
        render();
        const active=host.querySelectorAll(".pb-example-picks button")[i];
        active.focus({preventScroll:true});
        const region=host.parentElement;
        region.scrollTop+=active.getBoundingClientRect().top-y;
      };
    });
    const pair=item(section,"div",null,"pb-example-pair");
    sampleBoard(pair,story.chapters[story.next].name,stats.missions[story.next]);
    sampleBoard(pair,"Campaign totals",stats.total);
  }
  function scoreboard(parent,title,players,et,totals=false) {
    const host=item(parent,"div",null,"pb-scoreboard");
    void campaignUI().then(({campaignScores})=>{
      const {labels,rows}=campaignScores(players,et,totals,data.event?.gameSlug);
      const table=item(host,"table");
      item(table,"caption",title);
      const header=item(item(table,"thead"),"tr");
      for(const label of ["Player",...labels])item(header,"th",label).scope="col";
      const body=item(table,"tbody");
      for(const player of rows) {
        const row=item(body,"tr");
        const name=item(row,"th",player.name);
        name.scope="row";
        item(name,"span",player.team);
        player.values.forEach((value,i)=>{item(row,"td",value).dataset.label=labels[i];});
      }
    });
  }
  const when = chapter => new Date(chapter.startsAt).toLocaleString(undefined,{
    dateStyle:"medium",timeStyle:"short"
  });
  host.setAttribute("aria-label","Campaign progress");
  // Keep the player mounted through chapter and squad changes.
  let media;
  function previewMedia() {
    const {map,sample}=data;
    const facts=item(host,"dl",null,"pb-campaign-facts");
    for(const [label,text] of data.facts){
      const group=item(facts,"div");
      item(group,"dt",label);
      item(group,"dd",text);
    }
    const row=item(host,"div",null,"pb-mission-media");
    if(map){
      const chart=item(row,"figure");
      item(item(chart,"figcaption",part.title+" map"),"span");
      const route=item(chart,"nav",null,"pb-route");
      route.dataset.route=story.template.key;
      if (data.card.collection) route.dataset.collection=data.card.collection;
      route.setAttribute("aria-label","Select a "+part.one+" on the map");
      map.stops.forEach(({name,x,y},i)=>{
        const pin=item(route,"button");
        pin.type="button";
        pin.setAttribute("aria-label",part.title+" "+(i+1)+": "+name);
        pin.style.left=x+"%";
        pin.style.top=y+"%";
        item(pin,"b",i+1);
        item(pin,"span",name);
        pin.onclick=()=>{story.next=i;render()};
      });
      item(chart,"small",map.caption);
    }
    const recap=item(row,"figure");
    item(recap,"figcaption","Sample recap · "+data.card.sample);
    const video=item(recap,"video");
    video.controls=true;
    video.playsInline=true;
    video.preload="metadata";
    video.setAttribute("aria-label",sample.label+" sample recap");
    const note=item(recap,"small",sample.note);
    note.setAttribute("role","status");
    video.onerror=()=>{
      note.textContent="Can’t play here? ";
      const retry=item(note,"button","Retry video");
      retry.type="button";
      retry.onclick=()=>{note.textContent=sample.note;video.load()};
    };
    video.poster="https://playbound.club"+sample.poster;
    video.src="https://playbound.club"+sample.path;
    return row;
  }
  function render(focusChapter) {
    if(preview){
      const mission=story.chapters[story.next].sides[squad];
      story.mission={...mission,recipient:data.username?
        (story.template.key==="northline" ? "Commander "+data.username : data.username) : mission.recipient};
      host.setAttribute("aria-label","Campaign preview");
    }
    if (media) {
      host.querySelector(".pb-briefing").remove();
      host.querySelector(".pb-dispatch").remove();
    } else host.replaceChildren();
    host.dataset.campaign = story.template.theme;
    const art = [data.campaignArt,data.event.coverImage,data.game?.coverImage]
      .find(url => typeof url === "string" && /^https:\/\//i.test(url));
    const banner = item(host,"header",null,"pb-briefing");
    const mission=story.mission;
    if (mission) {
      banner.dataset.mural=mission.art;
      banner.dataset.scene=String(mission.chapter);
    } else if (art) {
      const image = item(banner,"img",null,"pb-intel");
      image.alt = "";
      image.src = art;
    }
    const heading = item(banner,"div");
    const link=item(heading,openGame ? "button":"span",data.game?.title || data.event.gameSlug,"pb-campaign-game");
    if(openGame){ link.type="button"; link.onclick=openGame; }
    item(heading,"span"," / "+story.template.section);
    const title=item(heading,"h1",mission?.title||story.name);
    if(mission){
      const prefix=document.createElement("small");
      prefix.textContent=story.name+" · "+String(mission.chapter).padStart(2,"0")+" / "+String(story.chapters.length).padStart(2,"0");
      title.prepend(prefix);
      if (preview) item(heading,"p",data.event.description);
    }else item(heading,"p",data.event.description);
    if (preview) {
      if (!media) media=previewMedia();
      else host.prepend(banner);
      const selected=media.querySelector("figcaption span");
      if(selected) selected.textContent=" · "+story.chapters[story.next].name;
      media.querySelectorAll(".pb-route button").forEach((button,i)=>{
        button.setAttribute("aria-pressed",String(i===story.next));
      });
    }
    const panel = item(host,"div",null,"pb-dispatch");
    const next = story.chapters[story.next];
    if(preview){
      const picker=item(panel,"nav",null,"pb-map-picker");
      picker.setAttribute("aria-label","Preview a "+part.one);
      const choice=(group,label,active,change)=>{
        const index=group.childElementCount;
        const button=item(group,"button",label);
        button.type="button";
        button.setAttribute("aria-pressed",String(active));
        button.onclick=()=>{
          change();
          render();
          host.querySelector("."+group.className).children[index].focus({preventScroll:true});
        };
      };
      story.chapters.forEach((chapter,i)=>choice(picker,(i+1)+". "+chapter.name,i===story.next,()=>{story.next=i}));
      if(next.sides[0].orders[0].team!==next.sides[1].orders[0].team && data.card.players?.[1]!==2){
        const roles=item(panel,"div",null,"pb-squad-picker");
        roles.setAttribute("role","group");
        roles.setAttribute("aria-label","Squad");
        next.sides.forEach((side,i)=>choice(roles,side.orders[0].team+" · "+side.orders[0].role.split(" · ").at(-1),i===squad,()=>{squad=i}));
      }
    }else{
    const progress=item(panel,"div",null,"pb-map-status");
    item(progress,"strong",next ? story.template.next : "Campaign complete");
    item(progress,"span",story.next+" of "+story.chapters.length+" "+part.many+" complete");
    const track=item(panel,"div",null,"pb-map-track");
    track.setAttribute("aria-hidden","true");
    story.chapters.forEach((chapter,i)=>item(track,"span",null,chapter.complete?"won":i===story.next?"current":"pending"));
    }
    if (next) {
      item(panel,"h2",next.name);
      if(!preview){
        if(next.flexible)item(panel,"p","Play whenever your group is ready.");
        else item(panel,"time",when(next)).dateTime=next.startsAt;
      }
      if(mission){
        const orders=item(panel,"section",null,"pb-orders");
        orders.setAttribute("aria-label","Mission briefing");
        const wire=item(orders,"div",null,"pb-wire");
        const address=item(wire,"p",mission.sender+" → ","pb-call");
        item(address,"strong",mission.recipient);
        if(mission.lead)item(wire,"p",mission.lead);
        for (const paragraph of mission.story.split(/\n\n+/)) item(wire,"p",paragraph);
        if(mission.note)item(wire,"p","Host’s note · "+mission.note,"pb-note");
        const targets=item(orders,"div",null,"pb-objectives");
        for(const order of mission.orders){
          const card=item(targets,"div",null,"pb-objective");
          item(card,"p",order.team+" · "+order.role,"pb-call");
          item(card,"h3",order.goal);
          const guide=item(card,"details");
          item(guide,"summary","How to play this "+part.one);
          const steps=item(guide,"ol");
          for(const step of order.steps)item(steps,"li",step);
          const tip=item(guide,"p",null,"pb-note");
          item(tip,"strong",mission.voice?mission.voice+" on the radio":"Field tip");
          tip.append(" "+order.tip);
        }
        item(targets,"p",mission.rule,"pb-rule");
      }else{
        if(next.assignment)item(panel,"strong",next.assignment);
        if(next.briefing)item(panel,"p",next.briefing);
      }
      if(!preview&&!data.sampleCampaign&&window.playbound.campaigns)
        (story.next && story.teams.some(t=>t.mine) ? nextMission : watchMission)(item(panel,"div",null,"pb-mission-actions"),data.event.id,data.event.gameSlug,story.next,refresh,story.template.key);
    }
    if(preview)exampleStats(panel);
    if(story.ending){
      const end=item(panel,"div",null,"pb-wire");
      item(end,"p","Final dispatch","pb-call");
      item(end,"p",story.ending);
    }
    if(story.standing)item(panel,"p",story.standing,"pb-standing");
    const et=story.template.key==="dead-letter";
    if(story.achievements?.length){
      const awards=item(panel,"section",null,"gp-campaign");
      void Promise.all([
        import("./library-owned/gamingProfile.mjs").catch(()=>import("../../platform/public/library-owned/gamingProfile.mjs")),
        import("./achievementIcons.js")
      ]).then(([{campaignAwards},{ACHIEVEMENT_ICONS}])=>{
        if(awards.isConnected)campaignAwards(awards,story.achievements,ACHIEVEMENT_ICONS,!!preview || !!data.sampleCampaign || !story.teams.some(t=>t.mine));
      }).catch(()=>awards.remove());
    }
    if(preview)return;
    const teams=item(panel,"div",null,"pb-teams");
    for (const team of story.teams) {
      const tile=item(teams,"div");
      const score=item(tile,"div",null,"pb-team-score");
      const title=item(score,"strong",team.team);
      if(team.mine){
        tile.dataset.mine="true";
        item(title,"small","Your team","pb-my-team");
      }
      item(score,"span",team.wins+(team.wins===1?" win":" wins"));
      item(tile,"p",team.members.join(", "));
      if(team.record?.length){
        const record=item(tile,"div",null,"pb-record");
        team.record.forEach((result,i)=>{
          const cell=item(record,"span",result[0]);
          cell.dataset.result=result;
          cell.title=story.chapters[i].name+" · "+result;
          cell.setAttribute("aria-label",cell.title);
          cell.setAttribute("role","img");
        });
      }
    }
    if(story.totals?.length)scoreboard(panel,"Player totals · "+story.next+" "+(story.next===1?part.one:part.many),story.totals,et,true);
    if(data.sampleCampaign)item(panel,"small","Local demo with simulated teams and results.");
    item(panel,"h2",story.template.log);
    let editing = false;
    story.chapters.forEach((chapter,index)=>{
      const row=item(panel,"details");
      row.open=index===(focusChapter ?? Math.max(0,story.next-1));
      const result=chapter.complete ? (chapter.winner?chapter.winner+" won":"Draw") : chapter.flexible ? "Play whenever" : when(chapter);
      const rowHead=item(row,"summary",(index+1)+". "+chapter.name+" · "+result);
      if(focusChapter===index)requestAnimationFrame(()=>{
        rowHead.focus({preventScroll:true});
        rowHead.scrollIntoView({block:"center"});
      });
      if(chapter.briefing)item(row,"p",chapter.briefing);
      if(chapter.durationSeconds)item(row,"small",Math.floor(chapter.durationSeconds/60)+"m "+chapter.durationSeconds%60+"s played");
      if(chapter.mapScore?.length)item(row,"p","Campaign after this "+part.one+" · "+chapter.mapScore.map(t=>t.team+" "+t.wins).join(" – "),"pb-standing");
      if(chapter.assignment)item(row,"p",chapter.assignment);
      if(chapter.complete)item(row,"p",chapter.recap);
      if(chapter.complete&&!preview&&!data.sampleCampaign&&story.template.key==="northline-duel"&&story.teams.some(t=>t.mine))
        watchHighlights(row,data.event.id,index);
      if(chapter.edited && chapter.generated) {
        const report=item(row,"details");
        item(report,"summary","Original match report");
        item(report,"p",chapter.generated);
      }
      if(chapter.stats.length)scoreboard(row,story.template.stats,chapter.stats,et);
      if(!data.canEditStory) return;
      const field=chapter.complete?"recap":"briefing";
      const edit=item(row,"button","Edit "+field);
      edit.type="button";
      edit.onclick=()=>{
        if(editing)return;
        editing=true;
        host.querySelectorAll(".pb-dispatch button").forEach(b=>{b.disabled=true;});
        const draft=item(row,"div");
        const box=item(draft,"textarea");
        box.setAttribute("aria-label","Edit "+field);
        box.value=chapter[field]||"";
        box.maxLength=2000;
        if(chapter.complete)item(draft,"small","Clear the recap to use the original report. Results stay unchanged.");
      box.focus();
        const save=item(draft,"button","Save story");
        const cancel=item(draft,"button","Cancel");
        const status=item(draft,"p");
        status.setAttribute("role","status");
        cancel.onclick=()=>{editing=false;draft.remove();host.querySelectorAll(".pb-dispatch button").forEach(b=>{b.disabled=false;});edit.focus();};
        save.onclick=async()=>{
          save.disabled=cancel.disabled=box.disabled=true;
          try {
            const updated=await window.playbound.saveCampaignStory(data.event.id,{
              index,field,text:box.value,revision:story.revision
            });
            if(!updated?.chapters || updated.revision<=story.revision)throw Error();
            story=updated;
            changed();
            if(host.isConnected)render(index);
          } catch {
            status.textContent="Couldn’t save. Copy your draft before reopening this campaign to check for changes.";
            save.disabled=cancel.disabled=box.disabled=false;
          }
        };
      };
    });
  }
  const key="pb:highlight:"+data.event.id;
  const chapter=sessionStorage.getItem(key);
  if(chapter!==null)sessionStorage.removeItem(key);
  const focus=chapter===null?undefined:Number(chapter);
  render(focus);
  // Racing and match campaigns name their parts differently.
  if(!data.part)void campaignUI().then(({campaignPart})=>{
    const named=campaignPart(data.event.gameSlug);
    if(named.one===part.one||!host.isConnected||host.querySelector("textarea"))return;
    part=named;
    render(focus);
  }).catch(()=>{});
}

/**
 * `library` answers what this player has: {installed, owned, paid, covers, visible}.
 * It can arrive late or not at all, and the list is still complete without it.
 * With data-compact on the host, only the spotlight shows.
 */
let pendingTrial;
export async function attachPartyScorecard(button,party,navigate) {
  if(!button || !party?.name)return;
  const {partyTrial}=await campaignUI();
  const card=partyTrial(party);
  if(!button.isConnected || !card)return;
  const rooms=await window.playbound.campaigns().catch(()=>null);
  if(!button.isConnected || !rooms?.testing)return;
  button.hidden=false;
  button.onclick=()=>{pendingTrial=card; navigate()};
}

export async function showMissionDesk(host,open,enhance,viewGame,username,library,seeAll,visitParty){
  if(!host)return;
  const [ui,browse]=await Promise.all([campaignUI(),campaignBrowse()]);
  const {previewCards, missionMap, missionNames, recapSample, campaignFacts, campaignPart, campaignProgress, countParts, savedCampaignLabel, planWithGroup} = ui;
  if (!host.isConnected) return;
  const site="https://playbound.club";
  const esc=value=>String(value??"").replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
  let filters={...browse.noFilters}, shelf, rooms, covers={}, cards=ui.visibleCampaigns(), picked="", region="na";
  const opened=new Set();
  host.className="pb-campaign-desk pb-campaign-catalog";
  host.innerHTML=`<div data-part="saved" hidden></div><div data-part="spotlight"></div>
    <div class="pb-camp-filters" role="search" aria-label="Filter campaigns">
      <div><div class="pb-row-heading pb-row-optional"><strong>Games</strong></div><div class="pb-camp-games" role="group" aria-label="Game"></div></div>
      <div class="pb-camp-row">
        <input type="search" aria-label="Search campaigns" placeholder="Find a campaign">
        <div class="pb-camp-choice" role="group" aria-label="Show"></div>
        <div class="pb-camp-choice" role="group" aria-label="Players"></div>
        <div class="pb-camp-choice" role="group" aria-label="Style"></div>
        <button type="button" class="pb-camp-ready" hidden>Open to start now</button>
        <p aria-live="polite"><span></span><button type="button" hidden>Clear filters</button></p>
      </div>
    </div>
    <div data-part="sections"></div>
    <p class="pb-camp-note">${campaignProgress()}</p>
    <p role="status">Checking campaign availability…</p>`;
  const part=name=>host.querySelector('[data-part="'+name+'"]');
  const gameFilters=host.querySelector(".pb-camp-games");
  addRowNavigation(gameFilters,gameFilters.previousElementSibling,"campaign games");
  const search=host.querySelector("input");
  const notice=host.querySelector("[role=status]");
  const art=card=>{
    const picture=browse.campaignPicture(card);
    return picture?`<img src="${site+picture}" alt="" loading="lazy" decoding="async" data-art="${card.key}">`:`<span class="pb-camp-mural" data-art="${card.key}"></span>`;
  };
  const badge=card=>`<span class="pb-camp-badge" data-access="${browse.campaignAccess(card,shelf)}">${browse.accessBadge(card,shelf)}</span>`;
  const start=(card,spot)=>browse.campaignReady(card,rooms)&&rooms.enabled&&(card.collection||rooms.startable?.includes(card.slug))
    ?`<button type="button" class="pb-camp-go" ${spot?"data-spotlight-start":"data-slug"}="${spot?card.key:card.slug}">Start with your party</button>`:"";
  const tile=card=>`<article class="pb-camp-card" data-operation="${card.key}" data-clip="${browse.campaignClip(card)}"${card.collection?` data-collection="${card.collection}"`:""}>
    <div class="pb-camp-art">${art(card)}${badge(card)}${ui.isTrial(card)?'<span class="pb-camp-badge" data-closed>Testing</span>':browse.campaignClosed(card,rooms)?'<span class="pb-camp-badge" data-closed>Preview only</span>':""}</div>
    <div class="pb-camp-body">
      <button type="button" class="pb-camp-game" data-game="${card.slug}">${esc(card.game)}</button>
      <h3>${esc(card.title)}</h3><strong>${countParts(card.slug,card.chapters)} · ${esc(card.label)}</strong><p>${esc(card.story)}</p>
      ${card.slug==="valorant"&&rooms?.valorant?`<div class="pb-camp-riot"><button type="button" data-riot>Link Riot account</button><select aria-label="VALORANT region">${["na","eu","ap","kr","br","latam"].map(name=>`<option value="${name}"${name===region?" selected":""}>${name.toUpperCase()}</option>`).join("")}</select></div>`:""}
      <div class="pb-camp-actions">${start(card)}<button type="button" class="pb-camp-open" data-preview="${card.key}">${rooms?.trials?.includes(card.key)?"Playtest with your party":"View campaign"}</button></div>
    </div></article>`;
  const count=change=>browse.countWith(change,filters,shelf,rooms,cards);
  const choices=(group,name,rows,counted)=>{
    group.innerHTML=`<span aria-hidden="true">${group.getAttribute("aria-label")}</span>`+rows.map(([value,text])=>{
      const total=count({[name]:value}), on=filters[name]===value;
      return `<button type="button" data-filter="${name}" data-value="${value}" aria-pressed="${on}"${!total&&!on?" disabled":""}>${text}${counted?`<small>${total}</small>`:""}</button>`;
    }).join("");
  };
  function paintFilters(){
    const [show,players,style]=host.querySelectorAll(".pb-camp-choice");
    choices(show,"access",browse.accessChoices.filter(([access])=>{
      const total=browse.countWith({access},browse.noFilters,shelf,rooms,cards);
      return !access||(total>0&&total<cards.length);
    }),true);
    choices(players,"players",browse.partySizes);
    choices(style,"style",browse.playStyles);
    host.querySelector(".pb-camp-games").innerHTML=[{slug:"",game:""},...browse.campaignGameList(shelf,cards)].map(({slug,game})=>{
      const total=count({game}), on=filters.game===game;
      const cover=/^https:\/\//i.test(covers[slug]||"")?`<span class="pb-camp-cover"><img src="${esc(covers[slug])}" alt="" loading="lazy"></span>`:"";
      return `<button type="button" data-filter="game" data-value="${esc(game)}" aria-pressed="${on}"${!total&&!on?" disabled":""}>${cover}<strong>${esc(game||"All games")}</strong><small>${total}</small></button>`;
    }).join("");
    const ready=host.querySelector(".pb-camp-ready");
    ready.hidden=!cards.some(card=>browse.campaignReady(card,rooms));
    ready.setAttribute("aria-pressed",String(filters.ready));
  }
  function paintList(){
    const compact="compact" in host.dataset;
    host.querySelector(".pb-camp-filters").hidden=compact;
    host.querySelector(".pb-camp-note").hidden=compact;
    const active=!compact&&browse.filtersActive(filters);
    const found=compact?cards:browse.filterCampaigns(filters,shelf,rooms,cards);
    const [total,clear]=host.querySelector(".pb-camp-row>p").children;
    total.textContent=found.length+(found.length===1?" campaign":" campaigns");
    clear.hidden=!active;
    part("saved").hidden=active||!rooms?.items?.length;
    const picks=browse.spotlightCampaigns(shelf,rooms,cards);
    const lead=picks.find(card=>card.key===picked)||picks[0];
    part("spotlight").hidden=active||!lead;
    if(lead){
      const names=campaignPart(lead.slug);
      part("spotlight").innerHTML=`<div class="pb-camp-spotlight" data-spotlight="${lead.key}"><div class="pb-camp-art">${art(lead)}</div>
        <div class="pb-camp-lead">${badge(lead)}<p class="pb-camp-game">${esc(lead.game)}</p><h2>${esc(lead.title)}</h2>
          <strong>${countParts(lead.slug,lead.chapters)} · ${esc(lead.label)}</strong><p>${esc(lead.story)}</p>
          <ol aria-label="${names.title} list for ${esc(lead.title)}">${missionNames(lead).map(name=>`<li>${esc(name)}</li>`).join("")}</ol>
          <div class="pb-camp-actions">${start(lead,true)}<button type="button" class="pb-camp-open" data-spotlight-open="${lead.key}">See the ${names.many}</button></div></div>
        ${picks.length>1?`<div class="pb-camp-picks" role="group" aria-label="More campaigns to look at">${picks.map(card=>`<button type="button" data-pick="${card.key}" aria-pressed="${card===lead}"><span class="pb-camp-art">${art(card)}</span><span>${esc(card.title)}<small>${esc(card.game)}</small></span></button>`).join("")}</div>`:""}</div>`;
      const track=part("spotlight").querySelector(".pb-camp-picks");
      if (track) {
        const group=document.createElement("div");
        const heading=document.createElement("div");
        heading.className="pb-row-heading pb-row-optional";
        track.replaceWith(group);
        group.append(heading,track);
        addRowNavigation(track,heading,"featured campaigns");
      }
    }
    if(compact){
      part("sections").innerHTML=`<button type="button" class="pb-camp-more" data-see-all>See all ${cards.length} campaigns</button>`;
    }else part("sections").innerHTML=browse.campaignSections(found,shelf,rooms).map(({key,title,hint,cards:rows})=>{
      const all=active||opened.has(key)||rows.length<=browse.sectionPreview+1;
      return `<section class="pb-camp-section" data-access="${key}" aria-label="${title}"><header><h2>${title} <span>${rows.length}</span></h2><p>${hint}</p></header>
        <div class="pb-camp-grid"${rows.length<3?" data-few":""}>${(all?rows:rows.slice(0,browse.sectionPreview)).map(tile).join("")}</div>
        ${all?"":`<button type="button" class="pb-camp-more" data-more="${key}">Show all ${rows.length}</button>`}</section>`;
    }).join("")||'<p class="pb-camp-empty">No campaigns match all of that. <button type="button" data-clear>Clear filters</button></p>';
    const select=part("sections").querySelector("select");
    if(select){select.onchange=()=>{region=select.value};enhance?.(select);}
  }
  function paint(){paintFilters();paintList();}
  function change(next){filters={...filters,...next};search.value=filters.search;paint();}
  // Redrawing replaces the button that was pressed, so hand focus to its successor.
  const refocus=selector=>host.querySelector(selector)?.focus({preventScroll:true});
  const cardFor=key=>previewCards.find(card=>card.key===key);
  search.oninput=()=>{filters={...filters,search:search.value};paint()};
  let pending=false;
  async function begin(card){
    if(pending)return;
    const plan=await planWithGroup(card);
    if(!plan||!host.isConnected)return;
    pending=true;
    const buttons=()=>host.querySelectorAll("[data-slug],[data-spotlight-start]");
    buttons().forEach(b=>{b.disabled=true});
    try{
      const row=await window.playbound.campaigns({action:"create",game:card.slug,...(card.collection?{route:card.key}:{}),...plan,...(card.slug==="valorant"?{region}:{})});
      if(row?.id)open(row.id);
      else throw Error(row?.error||"Create a party for this game first.");
    }catch(err){notice.textContent=err.message;notice.scrollIntoView({block:"nearest"});}
    finally{pending=false;buttons().forEach(b=>{b.disabled=false});}
  }
  let loading=false;
  async function preview(card,selector){
    if(loading)return;
    loading=true;
    const button=host.querySelector(selector);
    const label=button?.textContent;
    if(button)button.textContent="Loading…";
    let view;
    try{
      const data=await window.playbound.campaigns({action:"preview",key:card.key});
      if(!host.isConnected)return;
      if(data?.card?.key!==card.key||!data.chapters?.length)throw Error("Unavailable");
      view=document.createElement("section");
      view.className="pb-launcher-scenario";
      view.innerHTML='<button class="btn-secondary" type="button">← Campaigns</button><span>Campaign preview</span><article class="pb-campaign"></article>';
      const close=view.querySelector("button");
      let disposeTrial;
      close.onclick=()=>{disposeTrial?.();view.remove();refocus(selector);host.querySelector(selector)?.scrollIntoView({block:"nearest"});};
      if(card.collection&&start(card)){
        const play=document.createElement("button");
        play.className="btn-primary";
        play.type="button";
        play.textContent="Start with your party";
        play.onclick=()=>{close.click();void begin(card)};
        view.querySelector("article").before(play);
      }
      view.onkeydown=e=>{if(e.key==="Escape"){e.stopPropagation();close.click()}};
      host.append(view);
      showCampaign(view.querySelector("article"),{
        preview:true,username,card,stats:data.stats,facts:campaignFacts(card),part:campaignPart(card.slug),map:missionMap(card,data.chapters),sample:recapSample(card),
        game:{title:card.game},event:{gameSlug:card.slug,description:card.story},
        campaign:{name:card.title,next:0,chapters:data.chapters,achievements:data.achievements,
          template:{section:card.label,theme:data.theme,key:card.key}},
      },null,()=>viewGame(card.slug));
      if(ui.isTrial(card) && rooms?.testing && visitParty){
        const {mountTrial}=await import("./library-owned/campaignScorecard.mjs")
          .catch(()=>import("../../platform/public/library-owned/campaignScorecard.mjs"));
        if(!view.isConnected)return;
        const trial=document.createElement("section");
        trial.className="pb-trial";
        trial.setAttribute("aria-live","polite");
        view.querySelector("article").before(trial);
        disposeTrial=mountTrial(trial,card,data.chapters,body=>window.playbound.campaigns(body),
          id=>visitParty(id),i=>view.querySelectorAll(".pb-map-picker button")[i]?.click());
      }
      close.focus();
      view.scrollIntoView({block:"start"});
    }catch{
      view?.remove();
      notice.textContent="Couldn’t load the campaign preview. Try again.";
      notice.scrollIntoView({block:"nearest"});
    }finally{
      loading=false;
      if(button?.isConnected)button.textContent=label;
    }
  }
  host.onclick=event=>{
    const button=event.target.closest("button");
    if(!button||button.closest(".pb-launcher-scenario"))return;
    const {filter,value,pick,more,game,preview:key,spotlightOpen,spotlightStart}=button.dataset;
    if(filter){
      change({[filter]:filter==="game"&&filters.game===value?"":value});
      refocus(`[data-filter="${filter}"][data-value="${CSS.escape(filters[filter])}"]`);
    }
    else if(button.matches(".pb-camp-ready")){change({ready:!filters.ready});}
    else if(button.matches(".pb-camp-row>p button,[data-clear]")){change(browse.noFilters);search.focus();}
    else if(pick){picked=pick;paintList();refocus('[data-pick="'+pick+'"]');}
    else if(more){
      opened.add(more);paintList();
      host.querySelectorAll('[data-access="'+more+'"] [data-preview]')[browse.sectionPreview]?.focus({preventScroll:true});
    }
    else if(game)viewGame(game);
    else if(key)void preview(cardFor(key),'[data-preview="'+key+'"]');
    else if(spotlightOpen)void preview(cardFor(spotlightOpen),'[data-spotlight-open="'+spotlightOpen+'"]');
    else if(spotlightStart)void begin(cardFor(spotlightStart));
    else if(button.dataset.slug)void begin(cardFor(button.closest("[data-operation]").dataset.operation));
    else if("seeAll" in button.dataset)seeAll?.();
    else if("riot" in button.dataset)window.playbound.openExternal("https://playbound.club/events/riot");
  };
  // Offline, the card keeps its color instead of a broken picture.
  host.addEventListener("error",event=>{if(event.target.matches?.(".pb-camp-art img,.pb-camp-cover img"))event.target.hidden=true},true);
  paint();
  browse.hoverClips(host,site);
  host.addEventListener("campaigncompact",paintList);

  const [data,own]=await Promise.all([
    Promise.resolve(window.playbound.campaigns?.()).catch(()=>null),
    Promise.resolve(library?.(previewCards)).catch(()=>null),
  ]);
  if(!host.isConnected)return;
  rooms=data||undefined;
  cards=ui.visibleCampaigns(rooms?.testing);
  if(own){
    shelf=own;covers=own.covers;
    cards=cards.filter(card=>own.visible.includes(card.slug));
  }
  paint();
  if(pendingTrial){
    const card=pendingTrial;
    pendingTrial=undefined;
    if (rooms?.testing && cards.includes(card)) {
      seeAll?.();
      void preview(card,'[data-preview="'+card.key+'"]');
    }
  }
  const items=[...(data?.items||[])].sort((a,b)=>Number(a.next>=a.total)-Number(b.next>=b.total));
  if(items.length){
    const saved=part("saved");
    saved.className="pb-camp-saved";
    saved.innerHTML='<div class="pb-row-heading"><h2>Pick up where you left off</h2></div><div class="pb-camp-resume"></div>';
    addRowNavigation(saved.lastElementChild,saved.firstElementChild,"saved campaigns");
    for(const row of items){
      const button=document.createElement("button");
      button.type="button";
      button.setAttribute("aria-label",savedCampaignLabel(row));
      button.innerHTML=`<strong>${esc(row.name)}</strong><span class="pb-camp-track" aria-hidden="true">${Array.from({length:Number(row.total)||0},(_,i)=>`<i${i<row.next?" data-done":""}></i>`).join("")}</span>
        <span>${row.next>=row.total?"Finished · View results":`Continue to ${campaignPart(row.game).title} ${row.next+1} of ${row.total}`}</span>`;
      button.onclick=()=>open(row.id);
      saved.lastElementChild.append(button);
    }
  }
  notice.textContent=data?.enabled&&(data.startable?.length||data.routes?.length||data.trials?.length)
    ?"Lead a party in the matching game to start a campaign."
    :"Campaign rooms are currently unavailable. Explore the games while you wait.";
}

function watchHighlights(row,id,index){
  const host=document.createElement("div");
  host.className="pb-recap";
  row.append(host);
  const request=operation=>window.playbound.campaigns({id,index,action:"highlights",operation});
  function button(title,click){
    const btn=document.createElement("button");
    btn.type="button";btn.textContent=title;btn.onclick=click;host.append(btn);
    return btn;
  }
  let timer, loading=false;
  async function load(){
    clearTimeout(timer);
    if(loading||!row.open||!host.isConnected)return;
    loading=true;
    try{
      const info=await request("status");
      if(!host.isConnected||!row.open)return;
      host.replaceChildren();
      if(!info?.state)return;
      if(info.state==="preparing"){
        host.textContent="Making highlights…";
        timer=setTimeout(load,30000);
      }else{
        const play=button("Watch highlights · "+Math.round(info.seconds)+"s",async()=>{
          play.disabled=true;
          try{
            const media=await request("watch");
            if(!media?.url?.startsWith("https://")||!row.open||!host.isConnected)throw Error();
            const v=document.createElement("video");
            v.controls=true;v.playsInline=true;v.src=media.url;v.poster=info.poster;
            v.setAttribute("aria-label","Chapter "+(index+1)+" highlights");
            v.onerror=()=>{v.replaceWith(play);play.disabled=false;};
            play.replaceWith(v);
            const monitor=new MutationObserver(()=>{
              if(!v.isConnected||!row.open||!v.closest(".view.active")){
                monitor.disconnect();v.pause();v.removeAttribute("src");v.load();
                if(v.isConnected){play.disabled=false;v.replaceWith(play);}
              }
            });
            const view=row.closest(".view");
            if(view){
              monitor.observe(view,{attributes:true,attributeFilter:["class"],childList:true});
              for(let p=v.parentElement;p&&p!==view;p=p.parentElement)monitor.observe(p,{childList:true});
            }
            if(v.closest(".view.active"))await v.play().catch(()=>{});
          }catch{play.textContent="Retry highlights";play.disabled=false;}
        });
        play.className="pb-recap-watch";
        const art=document.createElement("img");
        art.alt="";art.src=info.poster;play.prepend(art);
      }
      const note=document.createElement("small");
      note.textContent="30 days · Manage sharing in My profile";host.append(note);
      let confirm=false;
      const remove=button("Remove video",async()=>{
        if(!confirm){confirm=true;remove.textContent="Remove for everyone?";button("Cancel",load);return;}
        try{
          const result=await request("remove");
          if(result?.error)throw Error();
          clearTimeout(timer);host.replaceChildren();
        }catch{remove.textContent="Retry removal";}
      });
    }catch{/* Leave the written report available. */}
    finally{loading=false;}
  }
  if(row.open)queueMicrotask(load);
  row.addEventListener("toggle",()=>{
    if(!row.open){clearTimeout(timer);host.querySelector("video")?.pause();host.replaceChildren();}
    else void load();
  });
}

const eventTime=iso=>new Date(iso).toLocaleString(undefined,{weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
/** Three evenings in local time, for when nobody saved their usual play times. */
function evenings(skip){
  const now=new Date(), taken=new Set(skip.map(time=>new Date(time).toDateString())), times=[];
  for(let ahead=0;times.length<3-skip.length&&ahead<10;ahead++){
    const evening=new Date(now.getFullYear(),now.getMonth(),now.getDate()+ahead,20);
    if(+evening<+now+3600000||taken.has(evening.toDateString()))continue;
    times.push(evening.toISOString());
  }
  return times;
}
/** After a mission: pick a time, wait for people in the party room, or keep going. */
async function nextMission(host,id,slug,index,refresh,key){
  const play=()=>{host.replaceChildren();host.classList.remove("pb-next");watchMission(host,id,slug,index,refresh,key)};
  const info=await window.playbound.campaigns({action:"next",id}).catch(()=>null);
  if(!host.isConnected)return;
  if(!info?.open)return play();
  host.classList.add("pb-next");
  const add=(parent,tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;if(tag==="button")node.type="button";parent.append(node);return node;};
  let notice;
  const choice=(label,hint,click)=>{
    const button=add(host,"button");
    add(button,"strong",label);add(button,"span",hint);
    button.onclick=async()=>{
      button.disabled=true;
      try{await click();}catch(e){notice.textContent=String(e.message||"Try again.");}
      button.disabled=false;
    };
  };
  function start(){
    host.replaceChildren();
    add(host,"h3","Your progress is saved. When do you want to play "+info.title+"?");
    if(info.planned)add(host,"p",info.title+" is planned for "+eventTime(info.planned.startsAt)+".").className="pb-next-planned";
    choice(info.planned?"Change the time":"Pick a time","Everyone gets a reminder.",pickTime);
    choice(info.room?.here?"You’re in the party room":info.room?"Join the party room":"Play now with others",
      info.room&&!info.room.here&&info.room.people.length?info.room.people.join(" and ")+(info.room.people.length===1?" is":" are")+" waiting.":"Wait in a party room while people join.",
      async()=>{await window.playbound.campaigns({action:"room",id});if(host.isConnected)play();});
    choice("Keep going",info.fullCrew?"Everyone must ready up before the mission starts.":info.mode==="solo"?"Play "+info.title+" on your own.":info.mode==="coop"?"Ready up. Start with whoever is here.":"Ready up. It starts when your opponent is ready too.",()=>{
      void window.playbound.campaigns({action:"go",id}).catch(()=>{});
      play();
    });
    notice=add(host,"small");notice.setAttribute("role","status");
  }
  function pickTime(){
    host.replaceChildren();
    add(host,"h3","Pick a time for "+info.title);
    let picked="";
    const list=add(host,"div");list.className="pb-next-times";
    const save=document.createElement("button");
    const choose=(time,button)=>{
      picked=time;save.disabled=!time;
      for(const other of list.children)other.setAttribute("aria-pressed",String(other===button));
    };
    for(const time of [...info.times,...evenings(info.times)].sort()){
      const button=add(list,"button",eventTime(time));
      button.setAttribute("aria-pressed","false");
      button.onclick=()=>{other.value="";choose(time,button);};
    }
    const label=add(host,"label","Another time"), other=add(label,"input");
    other.type="datetime-local";
    other.onchange=()=>choose(other.value?new Date(other.value).toISOString():"");
    const usual=document.createElement("input");
    if(!info.hasUsualTimes){
      const box=add(host,"label");box.className="pb-recap-consent";usual.type="checkbox";
      box.append(usual,"Make this my usual time. Friends see it as a time you like to play.");
    }
    save.type="button";save.className="btn-primary";save.textContent="Plan "+info.title;save.disabled=true;host.append(save);
    add(host,"button","Back").onclick=start;
    notice=add(host,"small",info.others.length?info.others.join(" and ")+" will be told, and you’ll all be reminded.":"We’ll remind you the day before, an hour before and when it starts.");
    notice.setAttribute("role","status");
    save.onclick=async()=>{
      save.disabled=true;
      const at=new Date(picked);
      try{
        const done=await window.playbound.campaigns({action:"plan",id,startsAt:picked,...(usual.checked?{usual:{
          timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||"UTC",day:at.getDay(),startMinute:at.getHours()*60+at.getMinutes()}}:{})});
        info.planned={startsAt:done.startsAt,mine:true};
        info.hasUsualTimes||=usual.checked;
        if(host.isConnected)start();
      }catch(e){notice.textContent=String(e.message||"Try again.");save.disabled=false;}
    };
  }
  start();
}

function watchMission(host,id,slug,index,refresh,key){
  host.innerHTML='<label hidden>OpenRA profile number<input type="text" inputmode="numeric" maxlength="10"></label><button hidden type="button" class="btn-primary">Ready up</button><small role="status"></small>';
  const button=host.querySelector("button"),label=host.querySelector("label"),profile=host.querySelector("input"),notice=host.querySelector("small");
  const factory=document.createElement("input");
  factory.placeholder="Factorio username";factory.setAttribute("aria-label",factory.placeholder);
  factory.hidden=true;factory.maxLength=32;host.prepend(factory);
  const code=document.createElement("strong");host.prepend(code);
  let needed;
  void campaignUI().then(({campaignWait,crewSetup})=>{
    needed=campaignWait(slug);
    const setup=crewSetup(key,index);
    if(setup){
      const instructions=document.createElement("p");
      instructions.textContent=setup.text;
      host.prepend(instructions);
    }
  }).catch(()=>{});
  const consent=document.createElement("label"), highlights=document.createElement("input");
  highlights.type="checkbox";consent.className="pb-recap-consent";consent.hidden=true;
  consent.append(highlights,"Make an automatic recap. If you both agree, it appears privately in My profile for 30 days. Includes names and gameplay, no voice or chat. Public sharing needs separate approval.");host.insertBefore(consent,button);
  const go=document.createElement("button"), invite=document.createElement("button");
  go.type=invite.type="button";go.hidden=invite.hidden=true;invite.textContent="Copy invite link";button.after(go,invite);
  let live=false, timer, pending=false, autoJoin=false, finished=false, people;
  async function poll(action="progress"){
    if(!host.isConnected||pending)return;
    if(!host.closest(".view.active")){
      autoJoin=false;
      timer=setTimeout(()=>void poll(),12000);
      return;
    }
    pending=true;
    clearTimeout(timer);
    try{
      if(document.hidden&&action==="progress")return;
      if(action!=="progress")button.disabled=true;
      const result=await window.playbound.campaigns({id,action:action==="go"?"ready":action,...(action==="go"?{go:true}:{}),...(action==="ready"&&!consent.hidden?{highlights:highlights.checked}:{}),
        ...(action==="ready"&&!factory.hidden?{factoryName:factory.value.trim()}:{}),...(action==="ready"&&profile.value?{profile:Number(profile.value)}:{})});
      consent.hidden=!result.offerHighlights||result.scheduled||result.available||result.starting||result.ready||result.complete;
      if(!host.isConnected || !host.closest(".view.active"))return;
      const joined=people!==undefined&&result.people!==people;
      people=result.people;
      if((result.next!==index||joined) && !host.closest(".pb-campaign").querySelector("textarea")){
        if(typeof result.next==="number"){finished=true;clearTimeout(timer);refresh?.();return;}
      }
      if(action==="join"){notice.textContent="Starting your game…";return;}
      live=!!result.available&&!result.online;
      code.textContent=result.seatCode?
        (result.roomAddress?"In Mindustry, use Join Game → Add Server with "+result.roomAddress+". ":"")+
        "Enter /pb "+result.seatCode+" in chat to claim your seat.":"";
      factory.hidden=!result.needsName||live||result.scheduled;
      label.hidden=!result.needsProfile||live||result.scheduled;
      finished=!!result.complete;
      button.hidden=(result.online&&result.available)||result.scheduled||result.starting||finished||!!result.ready&&!live;
      go.hidden=!!result.fullCrew||!result.ready||!result.waiting?.length;
      go.textContent=result.arrived?.length>1?"Start with the "+result.arrived.length+" ready":"Start without them";
      invite.hidden=!result.canInvite;
      if(result.sittingOut)button.hidden=true;
      button.textContent=live?"Join":result.online?"Ready up":"Ready up & launch";
      notice.textContent=result.message||(result.sittingOut?"Your group is playing this one. You’re in the next one.":result.starting?"Starting the server…":result.scheduled?"":result.arrived?.length?result.arrived.join(", ")+" ready":(needed?.hint||""));
      if(action==="ready"||action==="go")autoJoin=true;
      if(result.complete||result.scheduled||(!live&&!result.ready))autoJoin=false;
      if(live&&autoJoin&&!document.hidden){
        autoJoin=false;
        await window.playbound.campaigns({id,action:"join"});
        notice.textContent="Starting your game…";
      }
    }catch(e){notice.textContent=String(e.message||"Check your connection and try again.");}
    finally{
      button.disabled=false;
      pending=false;
      if(host.isConnected&&!finished)timer=setTimeout(()=>void poll(),12000);
    }
  }
  button.onclick=()=>void poll(live?"join":"ready");
  go.onclick=()=>void poll("go");
  invite.onclick=async()=>{
    try{
      const {path}=await window.playbound.campaigns({id,action:"invite"});
      await navigator.clipboard.writeText("https://playbound.club"+path);
      notice.textContent="Link copied. Send it to someone you want in the next one.";
    }catch(e){notice.textContent=String(e.message||"Try again.");}
  };
  void poll();
}
