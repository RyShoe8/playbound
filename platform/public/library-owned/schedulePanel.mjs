/** The Maintenance tab: scheduled tasks, daily world backups and the owner's
 * alerts. One copy for the website and the launcher. */
import {panelTheme} from "./worldTools.mjs";

const DAYS=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const EVERY=[0,1,2,3,4,5,6];
const ACTIONS={
  restart:["Restart the server","Saves the setup first."],
  "world-backup":["Back up the world","Saves the world and player data."],
  "configuration-backup":["Back up the setup","Saves settings, maps, bans and roles. The server keeps running."],
  message:["Send a chat message","Everyone playing sees it."],
  wipe:["Start a new world (wipe)","Backs up the world, then moves to the next map. Blueprints are kept."],
};

export function describeDays(days){
  const key=[...days].sort().join("");
  if(key==="0123456")return "Every day";
  if(key==="12345")return "Weekdays";
  if(key==="06")return "Weekends";
  return days.map(d=>DAYS[d]).join(", ");
}
const clock=(hour,minute)=>new Date(2000,0,1,hour,minute).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
/** "Restart the server · Weekdays at 4:00 AM" */
export function describeTask(task){return ACTIONS[task.action][0]+" · "+describeDays(task.days)+" at "+clock(task.hour,task.minute)}

/** `request(method, body)` calls the server's schedule endpoint. */
export function mountSchedule(root,request){
  const host=document.createElement("div"),panel=document.createElement("div");
  host.dataset.schedule="";
  root.replaceChildren(host);
  host.attachShadow({mode:"open"}).append(panel);
  let data=null,editing=null,busy=false,alive=true,notice="",failed=false;
  const wipe={nextMap:true,blueprints:false};
  const css=panelTheme+`
    .panel{display:grid;gap:16px;max-width:760px}
    section{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:clamp(14px,2vw,20px);display:grid;gap:12px}
    h2,h3,p{margin:0}h2{font-size:17px}h3{font-size:15px}p,small{color:var(--sub)}small{font-size:12px;display:block}
    .line{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}.between{justify-content:space-between}
    .task{border:1px solid var(--border);border-radius:10px;padding:12px;display:grid;gap:4px}
    .task.off strong{color:var(--sub)}section>button{justify-self:start}
    label.check{display:flex;gap:10px;align-items:flex-start;cursor:pointer}label.check input{flex:none;width:18px;height:18px;margin:2px 0 0;accent-color:var(--active)}
    label.field{display:grid;gap:5px;font-size:13px;color:var(--sub)}label.field select,label.field input{color:var(--ink)}
    .days{display:flex;flex-wrap:wrap;gap:6px}.days button{min-width:52px;min-height:40px}
    .primary{background:var(--primary,var(--accent));color:var(--primary-foreground,#fff);border-color:transparent}
    .plain{background:none;border-color:transparent;color:var(--sub);padding:6px 8px}
    .bad{color:var(--destructive,#ff9b9b)}form{display:grid;gap:14px;border-top:1px solid var(--border);padding-top:14px}
  `;
  function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
  function button(label,fn,cls){const b=el("button",label,cls);b.type="button";b.disabled=busy;b.onclick=fn;return b}
  function check(label,help,on,fn,disabled){
    const l=el("label",null,"check"),box=el("input"),text=el("span",label);
    box.type="checkbox";box.checked=on;box.disabled=busy||!!disabled;box.onchange=()=>fn(box.checked);
    if(help)text.append(el("small",help));
    l.append(box,text);return l;
  }
  function choose(label,rows,value,fn){
    const l=el("label",label,"field"),s=el("select");
    for(const [v,t] of rows)s.add(new Option(t,v));
    s.setAttribute("aria-label",label);
    s.value=String(value);s.onchange=()=>fn(s.value);l.append(s);return l;
  }
  const localZone=Intl.DateTimeFormat().resolvedOptions().timeZone||"UTC";
  const zone=()=>data.timeZone||localZone;
  function zones(){
    let all=[];
    try{all=Intl.supportedValuesOf("timeZone")}catch{/* Older browsers offer only the choices below. */}
    return [...new Set([zone(),localZone,"UTC",...all])].map(z=>[z,z.replaceAll("_"," ")]);
  }
  const toSave=t=>({id:t.id||"",enabled:t.enabled,action:t.action,hour:t.hour,minute:t.minute,days:t.days,whenBusy:t.whenBusy,message:t.message||""});

  async function load(){
    try{const next=await request("GET");if(alive){data=next;failed=false}}
    catch(e){if(alive){notice=e.message;failed=true}}
    if(alive)render();
  }
  async function save(body,done){
    if(busy)return;
    busy=true;notice="Saving…";failed=false;render();
    try{
      await request("PUT",body);
      const next=await request("GET");
      if(!alive)return;
      data=next;editing=null;notice=done;
    }catch(e){if(alive){notice=e.message;failed=true}}
    busy=false;
    if(alive)render();
  }
  const saveTasks=(tasks,done,timeZone=zone())=>save({timeZone,tasks:tasks.map(toSave)},done);

  /** Whether running this task means the server goes offline for a moment. */
  const interrupts=t=>t.action==="restart"||t.action==="wipe"||(t.action==="world-backup"&&data.worldBackups?.restarts);
  function editor(){
    const t=editing.task,form=el("form");
    form.onsubmit=e=>{
      e.preventDefault();
      if(!t.days.length){notice="Choose at least one day.";failed=true;render();return}
      if(t.action==="message"&&!t.message.trim()){notice="Write the message players should see.";failed=true;render();return}
      const tasks=[...data.tasks];
      if(editing.index<0)tasks.push(t);else tasks[editing.index]=t;
      void saveTasks(tasks,"Schedule saved.");
    };
    form.append(el("h3",editing.index<0?"New task":"Edit task"));
    form.append(choose("What it does",data.actions.map(a=>[a,ACTIONS[a][0]]),t.action,v=>{t.action=v;render()}));
    form.append(el("small",ACTIONS[t.action][1]));
    if(t.action==="message"){
      const l=el("label","Message","field"),i=el("input");
      i.maxLength=140;i.value=t.message;i.placeholder="Event night starts in 15 minutes!";i.oninput=()=>{t.message=i.value};
      l.append(i);form.append(l);
    }
    const days=el("div",null,"days");
    days.setAttribute("role","group");days.setAttribute("aria-label","Days");
    DAYS.forEach((name,d)=>{
      const b=button(name,()=>{t.days=t.days.includes(d)?t.days.filter(x=>x!==d):[...t.days,d].sort();render()});
      b.setAttribute("aria-pressed",String(t.days.includes(d)));days.append(b);
    });
    form.append(days);
    const times=[];
    for(let h=0;h<24;h++)for(let m=0;m<60;m+=15)times.push([h*60+m,clock(h,m)]);
    form.append(choose("Time",times,t.hour*60+t.minute,v=>{t.hour=Math.floor(v/60);t.minute=v%60}));
    if(interrupts(t)){
      const rows=[["wait",data.countsPlayers?"Wait until the server is empty":"Only run when nobody could be playing"]];
      if(data.canWarn)rows.push(["warn","Warn players in chat, then go ahead 15 minutes later"]);
      form.append(choose("If people are playing",rows,rows.some(r=>r[0]===t.whenBusy)?t.whenBusy:"wait",v=>{t.whenBusy=v}));
      if(!data.countsPlayers)form.append(el("small",data.canWarn?"PlayBound can't see who is playing in this game, so waiting would never end. Choose the warning.":"PlayBound can't see who is playing in this game, so this task can't run while the server is online.","bad"));
      if(t.action==="world-backup")form.append(el("small","This game's world can only be copied while the server is off. It stops for a minute or two and starts again by itself."));
    }
    const line=el("div",null,"line"),ok=button(editing.index<0?"Add task":"Save task",null,"primary");
    ok.type="submit";
    line.append(ok,button("Cancel",()=>{editing=null;notice="";render()},"plain"));
    form.append(line);
    return form;
  }
  function taskRow(t,index){
    const row=el("div",null,"task"+(t.enabled?"":" off")),top=el("div",null,"line between"),actions=el("div",null,"line");
    top.append(el("strong",describeTask(t)),actions);
    actions.append(
      button(t.enabled?"Turn off":"Turn on",()=>saveTasks(data.tasks.map((x,i)=>i===index?{...x,enabled:!x.enabled}:x),t.enabled?"Task turned off.":"Task turned on.")),
      button("Edit",()=>{editing={index,task:{...t,days:[...t.days],message:t.message||""}};notice="";render()}),
      button("Remove",()=>saveTasks(data.tasks.filter((_,i)=>i!==index),"Task removed."),"plain"));
    row.append(top);
    if(t.action==="message")row.append(el("small","“"+t.message+"”"));
    row.append(el("small",t.enabled&&t.nextRun?"Next: "+new Date(t.nextRun).toLocaleString([],{weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})+" your time":"Off"));
    if(t.result)row.append(el("small",(t.lastRunAt?"Last run "+new Date(t.lastRunAt).toLocaleString([],{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})+": ":"")+t.result,t.result.startsWith("Failed")?"bad":""));
    return row;
  }
  function render(){
    // Rebuilding would drop the keyboard's place, so put it back on the same control.
    const old=host.shadowRoot.activeElement,at=old?[...panel.querySelectorAll("button,input,select")].indexOf(old):-1;
    panel.className="panel";
    panel.replaceChildren(el("style",css));
    const status=el("p",notice,failed?"bad":"");
    status.setAttribute("role",failed?"alert":"status");
    if(!data){panel.append(failed?status:el("p","Loading schedule…"));if(failed)panel.append(button("Retry",()=>{notice="";failed=false;render();void load()}));return}
    const schedule=el("section"),head=el("div",null,"line between");
    head.append(el("h2","Schedule"));
    if(!editing&&data.tasks.length<12)head.append(button("Add a task",()=>{editing={index:-1,task:{id:"",enabled:true,action:"restart",hour:4,minute:0,days:[...EVERY],whenBusy:data.countsPlayers||!data.canWarn?"wait":"warn",message:""}};notice="";render()},"primary"));
    schedule.append(head);
    if(!data.tasks.length&&!editing)schedule.append(el("p","Nothing scheduled. Add a restart, a backup or a chat message."));
    data.tasks.forEach((t,i)=>schedule.append(editing?.index===i?editor():taskRow(t,i)));
    if(editing?.index===-1)schedule.append(editor());
    if(data.tasks.length||editing)schedule.append(choose("Times are in",zones(),zone(),v=>{
      if(data.tasks.length)void saveTasks(data.tasks,"Time zone saved.",v);else{data.timeZone=v;render()}
    }),el("small","Tasks start within 15 minutes of their time. One that waits for players gives up after three hours and tries again on its next day."));
    panel.append(status,schedule);
    if(data.worldBackups){
      const w=data.worldBackups,s=el("section");
      s.append(el("h2","Daily world backup"),check("Back up the world every day it was played",
        w.restarts?(data.countsPlayers?"The server must be off to copy this world. PlayBound waits until it is empty, then stops it for a minute or two and starts it again."
          :"The server must be off to copy this world, and PlayBound can't see who is playing in this game. It backs up while you have the server stopped.")
          :"The server keeps running while its world is copied.",w.automatic,on=>save({worldBackups:{automatic:on}},on?"Daily world backups are on.":"Daily world backups are off.")));
      const last=w.lastAt?"Last backup: "+new Date(w.lastAt).toLocaleString():"No daily backup yet.";
      s.append(el("small",w.result&&w.result!=="World saved."?last+" "+w.result:last),el("small","Restore one from the Backups tab. A world backup in your schedule replaces this one."));
      panel.append(s);
    }
    if(data.wipe){
      const w=data.wipe,s=el("section");
      s.append(el("h2","New world (wipe)"),el("p","Replaces the map and everything built on it. PlayBound backs up the old world first, and the server is off for a few minutes. Rust's own monthly update also starts a new world."));
      if(w.running)s.append(el("p","Making the new world. This takes a few minutes."),button("Check again",()=>void load()));
      else if(w.canWipe)s.append(check("Move to the next map",null,wipe.nextMap,on=>{wipe.nextMap=on}),check("Also clear learned blueprints",null,wipe.blueprints,on=>{wipe.blueprints=on}),button("Start a new world",async()=>{
        if(busy||!window.confirm("Wipe this server now? Everyone is disconnected, and the current world is replaced."))return;
        busy=true;notice="Starting…";failed=false;render();
        try{await request("POST",{action:"wipe",...wipe});data.wipe={...w,running:true};notice="The wipe has started."}
        catch(e){notice=e.message;failed=true}
        busy=false;if(alive)render();
      }));
      if(w.result&&!w.running)s.append(el("small",(w.lastAt?"Last new world: "+new Date(w.lastAt).toLocaleString()+". ":"")+(w.result.startsWith("Failed")?w.result:""),w.result.startsWith("Failed")?"bad":""));
      panel.append(s);
    }
    const a=data.alerts,s=el("section");
    s.append(el("h2","Alerts"),
      check("Tell me when this server stays down or its backups fail","You get a PlayBound notification after about 15 minutes, and a Discord message if you turned those on in your settings.",a.enabled,on=>save({alerts:{enabled:on,email:a.email}},"Alerts saved."),!a.canEdit),
      check("Email me too",null,a.email,on=>save({alerts:{enabled:a.enabled,email:on}},"Alerts saved."),!a.canEdit||!a.enabled));
    if(!a.canEdit)s.append(el("small","Alerts go to the server's owner, who can change them."));
    panel.append(s);
    if(at>=0)panel.querySelectorAll("button,input,select")[at]?.focus();
  }
  render();
  void load();
  return ()=>{alive=false};
}
