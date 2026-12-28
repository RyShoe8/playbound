import {trialEnding} from "./campaignTrials.mjs";

// One UI for the launcher and website. No local score is treated as a server result.
export function mountTrial(host, card, chapters, request, openParty, select) {
  let disposed=false, pending=false;
  const node=(tag,text,parent=host)=>{
    const el=document.createElement(tag);
    el.textContent=text;
    parent.append(el);
    return el;
  };
  function button(area,label,action,primary=false) {
    const b=node("button",label,area);
    b.type="button";
    if(primary)b.className="trial-primary";
    b.onclick=()=>{if(!pending)action()};
    return b;
  }
  const controls=()=>node("div","");
  function render(state) {
    host.replaceChildren();
    const {partyId,leader,run,choices,active,waiting}=state;
    const i=run?.results.length??0;
    const complete=i===chapters.length;
    node("small","Party playtest · Unranked");
    node("h2",complete?"Playtest complete":run?chapters[i].name:"Play with your party");
    if(!active && !run){
      node("p","New playtests are paused.");
      return;
    }
    if(!partyId){
      node("p","Invite your friends, then return here to start. Your leader records each result. The same group can come back another night.");
      button(controls(),"Create party",()=>send("party"),true);
      return;
    }
    if(waiting)node("p",waiting);
    else if(!run)node("p",state.size+" players · "+(leader?"Start when everyone is here. Return to this page after each round to record the result.":"Your party leader can start the playtest."));
    else {
      const totals=choices.map((name,j)=>name+" · "+run.results.filter(w=>w===j).length);
      node("p",totals.join("    /    ")+"    ·    Retries "+run.retries.reduce((x,y)=>x+y,0));
      const ending=complete && trialEnding(card.slug,run.results.map(String),id=>choices[Number(id)]);
      if(ending)node("p",ending);
      const list=node("ol","");
      chapters.forEach(({name},j)=>{
        const row=node("li","",list);
        if(j===i)row.setAttribute("aria-current","step");
        button(row,(j+1)+". "+name,()=>select(j));
        node("span",j<i?choices[run.results[j]]:j===i?"Now":"Next",row);
      });
      if(!complete && leader){
        node("p",card.versus?"Who won? Record the result after everyone agrees.":"Did your group meet the objective?");
        const area=controls();
        choices.forEach((label,j)=>button(area,label,()=>confirmScore(label,j),true));
        button(area,"Retry this stage",()=>confirmScore("Retry", -1));
      } else if(!complete)node("p","Your leader records the result. Refresh to see the next stage.");
    }
    const nav=controls();
    if(!waiting && !run && leader)button(nav,"Begin playtest",()=>send("begin",state),true);
    button(nav,"Open party",()=>openParty(partyId));
    button(nav,"Refresh",()=>send("status"));
    if(complete && leader && active)button(nav,"Play again",()=>confirmScore("Replace the completed scorecard",undefined));
    function confirmScore(label,winner){
      const region=controls();
      host.querySelectorAll("button").forEach(b=>b.disabled=true);
      node("strong",label+"?",region);
      button(region,"Confirm",()=>send(winner===undefined?"again":"result",state,winner),true);
      button(region,"Cancel",()=>render(state));
      region.querySelector("button").focus();
    }
  }
  async function send(operation,state={},winner) {
    if(disposed||pending)return;
    pending=true;
    host.setAttribute("aria-busy","true");
    try{
      const data=await request({action:"playtest",key:card.key,operation,partyId:state.partyId,revision:state.run?.revision,winner});
      if(disposed)return;
      if(!data||data.error)throw Error(data?.error||"Can’t load this playtest.");
      if(operation==="party")return openParty(data.partyId);
      render(data);
      if(data.run && data.run.results.length<chapters.length)select(data.run.results.length);
    }catch(error){
      if(disposed)return;
      host.replaceChildren();
      node("p",error.message||"Can’t load this playtest.");
      button(controls(),"Refresh",()=>send("status"));
    }finally{
      pending=false;
      host.removeAttribute("aria-busy");
    }
  }
  void send("status");
  return ()=>{disposed=true};
}
