// The server selects the game template, calculates standings and writes the recap.
// This view can edit narration only. A saved game result is never posted from here.
function campaignUI() {
  return import("./library-owned/campaignSamples.mjs")
    .catch(() => import("../../platform/public/library-owned/campaignSamples.mjs"));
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
      if(next.sides[0].orders[0].team!==next.sides[1].orders[0].team && data.card.slug!=="openra"){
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

export async function showMissionDesk(host,open,enhance,viewGame,username){
  if(!host)return;
  const {previewCards:missions, campaignGames, matchesCampaign, missionMap, recapSample, campaignFacts, campaignPart, campaignProgress, countParts, savedCampaignLabel, planWithGroup} = await campaignUI();
  if (!host.isConnected) return;
  host.className="pb-campaign-desk pb-campaign-catalog";
  host.innerHTML=`<div class="pb-mission-intro"><div><p class="site-eyebrow">Campaigns</p><h2>One crew. One campaign.</h2>
    <p>${campaignProgress()}</p></div>
    </div>
    <div class="pb-mission-saved"></div>
    <div class="pb-campaign-search">
      <select aria-label="Filter by game"><option value="">All games</option></select>
      <input type="search" aria-label="Search campaigns" placeholder="Find a campaign">
      <span aria-live="polite"></span>
    </div>
    <div class="pb-mission-list">${missions.map(m=>`<article data-operation="${m.key}">
      <small>${m.game}</small><h3>${m.title}</h3><strong>${countParts(m.slug,m.chapters)} · ${m.label}</strong><p>${m.story}</p>
      ${m.previewOnly ? "<small data-closed>Preview only · Signups closed</small>" : ""}
      ${m.slug==="openra" ? '<p class="pb-auto-recaps"><strong>Automatic mission recaps</strong> In eligible duels, both players can opt in. Watch the highlights on your profile for 30 days.</p>' : ''}
      <div>${m.previewOnly ? "" : `<button type="button" hidden data-slug="${m.slug}">Create ${m.title}</button>`}
      <button type="button" data-game="${m.slug}">View game</button>
      <button type="button" data-preview="${m.key}">View campaign</button></div></article>`).join("")}</div>
    <p role="status">Checking campaign availability…</p>`;
  const filters=host.querySelector(".pb-campaign-search");
  const picker=filters.querySelector("select");
  const search=filters.querySelector("input");
  for (const game of campaignGames) picker.add(new Option(game,game));
  const cards=Array.from(host.querySelectorAll("[data-operation]"));
  function filterCards(){
    let shown=0;
    cards.forEach((node,i)=>{
      const card=missions[i];
      if (card.collection) node.dataset.collection=card.collection;
      node.hidden=!matchesCampaign(card,picker.value,search.value);
      if (!node.hidden) shown++;
    });
    filters.querySelector("span").textContent=shown+" of "+missions.length;
  }
  picker.onchange=search.oninput=filterCards;
  filterCards();
  for(const button of host.querySelectorAll("[data-game]"))button.onclick=()=>viewGame(button.dataset.game);
  for(const button of host.querySelectorAll("[data-preview]"))button.onclick=async()=>{
    const card=missions.find(m=>m.key===button.dataset.preview);
    const buttons=host.querySelectorAll("[data-preview]");
    buttons.forEach(b=>b.disabled=true);
    button.textContent="Loading…";
    let region;
    try{
      const preview=await window.playbound.campaigns({action:"preview",key:card.key});
      if(!button.isConnected)return;
      if(preview?.card?.key!==card.key||!preview.chapters?.length)throw Error("Unavailable");
      region=document.createElement("section");
      region.className="pb-launcher-scenario";
      region.innerHTML='<button class="btn-secondary" type="button">← Campaigns</button><span>Campaign preview</span><article class="pb-campaign"></article>';
      const close=region.querySelector("button");
      close.onclick=()=>{region.remove();button.focus()};
      const start=button.closest("[data-operation]").querySelector("[data-slug]");
      if(card.collection && start && !start.hidden){
        const play=document.createElement("button");
        play.className="btn-primary";
        play.type="button";
        play.textContent=start.textContent;
        play.onclick=()=>{close.click();start.click()};
        region.querySelector("article").before(play);
      }
      region.onkeydown=e=>{if(e.key==="Escape"){e.stopPropagation();close.click()}};
      host.append(region);
      showCampaign(region.querySelector("article"),{
        preview:true,username,card,stats:preview.stats,facts:campaignFacts(card),part:campaignPart(card.slug),map:missionMap(card,preview.chapters),sample:recapSample(card),
        game:{title:card.game},event:{gameSlug:card.slug,description:card.story},
        campaign:{name:card.title,next:0,chapters:preview.chapters,achievements:preview.achievements,
          template:{section:card.label,theme:preview.theme,key:card.key}},
      },null,()=>viewGame(card.slug));
      close.focus();
      region.scrollIntoView({block:"start"});
    }catch{
      region?.remove();
      host.querySelector("[role=status]").textContent="Couldn’t load the campaign preview. Try again.";
    }finally{
      buttons.forEach(b=>b.disabled=false);
      button.textContent="View campaign";
    }
  };
  const data=await window.playbound.campaigns?.().catch(()=>null);
  if(!host.isConnected)return;
  const notice=host.querySelector("[role=status]");
  const valorant=host.querySelector('[data-operation="series-valorant"]');
  const region=document.createElement("select");
  if(!data?.valorant){
    const status=document.createElement("small");
    status.textContent="Preview only · Live signups closed";
    valorant.append(status);
  }
  else{
    const link=document.createElement("button");
    link.textContent="Link Riot account";
    link.onclick=()=>window.playbound.openExternal("https://playbound.club/events/riot");
    region.setAttribute("aria-label","VALORANT region");
    for(const name of ["na","eu","ap","kr","br","latam"])region.add(new Option(name.toUpperCase(),name));
    valorant.append(link,region);
    enhance?.(region);
  }
  for(const row of data?.items||[]){
    const btn=document.createElement("button");
    btn.textContent=savedCampaignLabel(row)+" →";
    btn.onclick=()=>open(row.id);
    host.querySelector(".pb-mission-saved").append(btn);
  }
  if(!data?.enabled || !Array.isArray(data.startable) || (!data.startable.length&&!data.routes?.length)){
    notice.textContent="Campaign rooms are currently unavailable. Explore the games while you wait.";
    return;
  }
  notice.textContent="Lead a party in the matching game to start a campaign.";
  for(const card of missions.filter(m=>m.collection && data.routes?.includes(m.key))){
    const row=host.querySelector('[data-operation="'+card.key+'"]');
    const create=document.createElement("button");
    create.type="button"; create.hidden=true; create.dataset.slug=card.slug;
    create.textContent="Start with your party";
    row.querySelector("[data-closed]")?.remove();
    row.querySelector("[data-preview]").before(create);
  }
  const startButtons=host.querySelectorAll("[data-slug]");
  for(const btn of startButtons){
    const card=missions.find(m=>m.key===btn.closest("[data-operation]")?.dataset.operation);
    if(!card || (card.collection ? !data.routes?.includes(card.key) : card.previewOnly||!data.startable.includes(card.slug)))continue;
    btn.hidden=false;
    btn.onclick=async()=>{
      const plan=await planWithGroup(card,url=>window.playbound.openExternal(url,{skipUtm:true}));
      if(!plan || !btn.isConnected)return;
      startButtons.forEach(b=>b.disabled=true);
      try{
        const row=await window.playbound.campaigns({action:"create",game:card.slug,...(card.collection?{route:card.key}:{}),...plan,...(btn.dataset.slug==="valorant"?{region:region.value}:{})});
        if(row?.id)open(row.id);
        else throw Error(row?.error||"Create a party for this game first.");
      }catch(err){notice.textContent=err.message;}
      finally{startButtons.forEach(b=>b.disabled=false);}
    };
  }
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
      if(setup.download){
        const link=document.createElement("button");
        link.type="button";
        link.textContent="Get Wesnoth 1.18.5 for Windows";
        link.onclick=()=>window.playbound.openExternal(setup.download,{skipUtm:true});
        instructions.append(document.createElement("br"),link);
      }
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
