// Shared renderer for Electron and the responsive web client.
export function mountCompetition(host, board, submit) {
  const add=(parent,tag,text,cls)=>{
    const el=document.createElement(tag);
    if(text!=null)el.textContent=text;
    if(cls)el.className=cls;
    parent.append(el);
    return el;
  };
  host.classList.add("pb-competition");
  host.replaceChildren();
  const {entrants,rounds,referee,teamSize}=board;
  const byId=new Map(entrants.map(p=>[p.id,p]));
  const label=id=>byId.get(id)?.label||"To be decided";
  const included=entrants.filter(p=>teamSize===1?p.individual:!p.individual);
  const head=add(host,"div",null,"pb-match-head");
  const title=add(head,"div");
  add(title,"small",board.format==="single_elim"?"Single elimination":board.format.replaceAll("_"," "));
  add(title,"h2","Tournament bracket");
  const member=entrants.find(p=>p.mine&&p.individual);
  const alert=add(host,"p",null,"pb-match-feedback");
  alert.setAttribute("role","status");
  let busy=false;
  function button(parent,text,command,primary=false){
    const el=add(parent,"button",text,primary?"pb-match-primary":"");
    el.type="button";
    el.onclick=async()=>{
      if(busy)return;
      try{
        const data=command();
        if(!data)return;
        busy=true;el.disabled=true;alert.textContent="Saving…";
        await submit(data);
        alert.textContent="Updated.";
      }catch(error){
        alert.textContent=error.message||"Try again.";
        el.after(alert);
      }finally{busy=false;el.disabled=false}
    };
  }
  if(member?.state==="registered")button(head,"Check in",()=>({action:"check_in"}),true);
  else if(member?.state==="checked_in")add(head,"strong","Checked in");
  if(!rounds.length) {
    if(board.requirement)add(host,"p",board.requirement);
    const registered=entrants.filter(p=>p.individual);
    add(host,"p",registered.filter(p=>p.state==="checked_in").length+" of "+registered.length+" players checked in");
    if(referee && board.format==="single_elim"){
      const confirm=add(host,"details");
      add(confirm,"summary","Set the bracket");
      add(confirm,"p","This locks registrations. "+(board.checkInRequired?"Only checked-in players and complete teams enter.":"Checked-in entries have priority."));
      button(confirm,"Lock entries and seed",()=>({action:"generate_bracket"}),true);
    } else add(host,"p","Pairings will appear here when the organizer seeds the bracket.");
    return;
  }
  const single=teamSize===1;
  const final=rounds.at(-1);
  add(title,"p",included.filter(p=>p.seed).length+(single?" players":" teams")+" · "+final.round+(final.round===1?" round":" rounds"));
  if(final.winner)add(head,"strong",final.disputed?"Final under review":label(final.winner)+" won");
  const reserve=entrants.filter(p=>single&&p.individual&&!p.seed&&
    (p.state==="checked_in"||(!board.checkInRequired&&p.state==="registered")));
  const group=(parent,text)=>{
    const el=add(parent,"details");add(el,"summary",text);return el;
  };
  const reason=parent=>{
    const input=add(parent,"textarea");
    input.maxLength=500;
    input.placeholder="Explain what happened";
    input.setAttribute("aria-label","Reason");
    return ()=>{if(!input.value.trim())throw Error("Include a reason.");return input.value.trim()};
  };
  const pick=(parent,title,entries)=>{
    const select=add(parent,"select");
    select.setAttribute("aria-label",title);
    add(select,"option",title).value="";
    for(const id of entries)add(select,"option",label(id)).value=id;
    return ()=>{if(!select.value)throw Error(title);return select.value};
  };
  for (const round of new Set(rounds.map(m=>m.round))){
    add(host,"h3",round===final.round?"Final":"Round "+round);
    const grid=add(host,"div",null,"pb-match-grid");
    for(const m of rounds.filter(item=>item.round===round)){
      const row=add(grid,"article",null,m.mine?"pb-match-mine":"");
      const bye=m.winner&&(!m.a||!m.b);
      const status=m.disputed?"Under review":m.locked?"Previous round disputed":bye?"Bye":m.winner?"Final score":m.mine?"Your match":"Match "+m.number;
      add(row,"small",status);
      for(const [id,value] of [[m.a,m.scoreA],[m.b,m.scoreB]]){
        if(!id&&bye)continue;
        const line=add(row,"div",null,"pb-match-line");
        const seed=byId.get(id)?.seed;
        add(line,"span",(seed?"#"+seed+"  ":"")+label(id));
        add(line,"strong",value??(id?"–":""));
        if(id&&id===m.winner){line.classList.add("pb-match-won");add(line,"b","Winner")}
      }
      if(!m.a||!m.b||m.locked)continue;
      const action=type=>({action:type,matchId:m.id});
      if(m.join)button(row,"Enter match party",()=>action("match_party"),true);
      if(m.mine&&m.winner&&!m.disputed){
        const area=group(row,"Dispute result");
        const message=reason(area);
        button(area,"Send for review",()=>({...action("dispute"),reason:message()}));
      }
      if(!referee)continue;
      if(m.log.length){
        const list=group(row,"Match history");
        for(const entry of m.log){
          const outcome=entry.winner?label(entry.winner)+(entry.a!=null?" ("+entry.a+"–"+entry.b+")":""):"";
          add(list,"p",[new Date(entry.at).toLocaleString(),entry.action.replaceAll("_"," "),outcome,entry.reason].filter(Boolean).join(" · "));
        }
      }
      const report=group(row,m.disputed?"Resolve dispute":m.winner?"Correct result":"Report result");
      const scores=add(report,"div",null,"pb-score-entry");
      const score=(id,value)=>{
        const caption=add(scores,"label",label(id));
        const field=add(caption,"input");
        field.type="number";field.min="0";field.max="999999";field.placeholder="Score";field.value=value??"";
        return ()=>field.value===""?null:Number(field.value);
      };
      const a=score(m.a,m.scoreA),b=score(m.b,m.scoreB);
      const winner=pick(report,"Select winner",[m.a,m.b]);
      const why=m.winner?reason(report):null;
      button(report,m.winner?"Save ruling":"Confirm result",()=>({
        ...action(m.winner?"resolve":"complete_match"),scoreA:a(),scoreB:b(),winnerParticipantId:winner(),reason:why?.()
      }),true);
      if(round===1&&!m.winner&&reserve.length){
        const form=group(row,"Use a reserve");
        const from=pick(form,"Replace player",[m.a,m.b]), to=pick(form,"Select reserve",reserve.map(p=>p.id)), message=reason(form);
        button(form,"Confirm substitution",()=>({...action("substitute"),previousId:from(),replacementId:to(),reason:message()}));
      }
    }
  }
}
