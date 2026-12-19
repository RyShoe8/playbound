// The public profile belongs to the signed-in PlayBound account. Do not
// persist a username or a progress response on a shared device.
export function mountRetro(root, request, slug="", title="") {
  const node=(tag,text,cls)=>{
    const el=document.createElement(tag);
    if(text)el.textContent=text;
    if(cls)el.className=cls;
    return el;
  };
  const heading=node("strong","RetroAchievements");
  const body=node("div"), status=node("small");
  root.classList.add("pb-retro");
  status.setAttribute("role","status");
  root.replaceChildren(heading,body,status);
  let seq=0;
  function button(label,run){
    const b=node("button",label,"btn-secondary");
    b.type="button";b.onclick=run;return b;
  }
  async function load(action){
    const current=++seq;
    status.textContent="Loading…";
    body.inert=true;
    try{
      const data=await request(action);
      if(current!==seq||!root.isConnected)return;
      if(data?.error)throw Error(data.error);
      if(action && action.action!=="refresh") document.querySelectorAll(".pb-retro").forEach(el=>{if(el!==root)el.dispatchEvent(new Event("pb-retro-change"))});
      body.replaceChildren();
      status.textContent=data.stale?"Showing saved progress. Refresh temporarily unavailable.":"";
      if(!data.user) {
        const form=node("form"), input=node("input","","input-text");
        input.placeholder="RetroAchievements username";
        input.setAttribute("aria-label","Public RetroAchievements username");
        input.required=true;input.maxLength=32;
        const link=node("button","Link profile","btn-primary");link.type="submit";
        form.onsubmit=e=>{e.preventDefault();void load({action:"link",user:input.value.trim()});};
        form.append(input,link);
        body.append(node("p","Link your public profile once to see progress on PlayBound and in the launcher."),form);
        return;
      }
      const tools=node("div");
      tools.append(node("b",data.user+" · "+data.points.toLocaleString()+" points · "+data.total+" games"),
        button("Refresh",()=>load({action:"refresh"})),
        button("Unlink",()=>{
          const prompt=node("div");
          const cancel=button("Cancel",()=>{prompt.replaceWith(tools);tools.lastChild.focus()});
          prompt.append(node("span","Unlink "+data.user+" from PlayBound on all devices?"),cancel,button("Confirm unlink",()=>load({action:"unlink"})));
          tools.replaceWith(prompt);cancel.focus();
        }));
      body.append(tools);
      const norm=s=>String(s).normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
      const exact=data.games.filter(g=>norm(g.Title)&&norm(g.Title)===norm(title||slug));
      const chosen=slug&&(data.games.find(g=>g.GameID===data.matches?.[slug])||(exact.length===1&&exact[0]));
      function gameRow(g){
        const line=node("div");
        line.append(node("span",g.Title+" · "+g.ConsoleName), node("b",g.NumAwarded+" / "+g.MaxPossible+" unlocked · "+g.NumAwardedHardcore+" hardcore"));
        const progress=node("progress"); progress.max=g.MaxPossible||1; progress.value=g.NumAwarded;
        progress.setAttribute("aria-label",g.Title+" unlocked");
        line.append(progress);
        return line;
      }
      if(chosen)body.append(gameRow(chosen));
      if(!data.games.length){body.append(node("p","No public game progress yet."));return;}
      const search=node("input","","input-text"),list=node("section");
      search.type="search";search.placeholder=slug?"Find the exact game and console":"Find a game or console";
      search.setAttribute("aria-label",search.placeholder);
      const render=()=>{
        list.replaceChildren();
        const q=search.value.trim().toLowerCase();
        const matches=[...exact,...data.games.filter(g=>!exact.includes(g))].filter(g=>(g.Title+" "+g.ConsoleName).toLowerCase().includes(q));
        if(!matches.length)list.append(node("p","No matching games in this profile."));
        let at=0;
        function more(){
          for(const g of matches.slice(at,at+10)){
            const row=gameRow(g);
            if(slug)row.append(button("Use this version",()=>load({action:"select",slug,id:g.GameID})));
            list.append(row);
          }
          at+=10;
          if(at<matches.length){const next=button("Show more",()=>{next.remove();more()});list.append(next)}
        }
        more();
      };
      search.oninput=render;
      const picker=node("details");
      picker.open=!slug||(!chosen&&exact.length>0);
      picker.append(node("summary",!slug?"Your games":chosen?"Choose another console or game":"Match this game to your progress"),search,list);
      picker.ontoggle=()=>{if(picker.open)render()};
      body.append(picker);
      if(picker.open)render();
      if(data.total>data.games.length)body.append(node("small","Showing the first "+data.games.length+" games."));
      if(chosen){
        const details=node("details");
        details.append(node("summary","View individual achievements"));
        details.ontoggle=async()=>{
          if(!details.open||details.children.length>1)return;
          const out=node("section","Loading achievements…");details.append(out);
          try {
            const result=await request({action:"awards",user:data.user,game:String(chosen.GameID)});
            if(result.error)throw Error(result.error);
            out.replaceChildren(...result.awards.map(a=>node("p",a.name+" · "+(a.hardcore?"Hardcore":a.earned?"Earned":"Locked"))));
          }catch{out.textContent="Achievements unavailable right now."}
        };
        body.append(details);
      }
    }catch(err){if(current===seq)status.textContent=err.message||"Unable to load progress."}
    finally{if(current===seq)body.inert=false}
  }
  const sync=()=>void load();
  root.addEventListener("pb-retro-change",sync);
  void load();
  return ()=>{++seq;root.removeEventListener("pb-retro-change",sync);root.replaceChildren()};
}
