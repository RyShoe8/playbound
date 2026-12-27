/** The Insights tab: how busy a server is, and who plays there. One copy for
 * the website and the launcher. */
import {panelTheme} from "./worldTools.mjs";

const DAY=86400000;
const dayKey=d=>d.getFullYear()+"-"+d.getMonth()+"-"+d.getDate();
export function playTime(minutes){
  if(minutes<60)return Math.round(minutes)+" min";
  const hours=minutes/60;
  return (hours<10?Math.round(hours*10)/10:Math.round(hours)).toLocaleString()+" h";
}

/** Group hourly rows into the viewer's own days and hours. */
export function summarize(rows,days,now=new Date()){
  const list=[],byDay=new Map(),clock=Array(24).fill(0),week=Array(7).fill(0);
  for(let i=days-1;i>=0;i--){
    const at=new Date(now.getFullYear(),now.getMonth(),now.getDate()-i),row={at,minutes:0,peak:0};
    list.push(row);byDay.set(dayKey(at),row);
  }
  let minutes=0,peak=0;
  for(const row of rows){
    const at=new Date(row.at),day=byDay.get(dayKey(at));
    if(!day)continue;
    day.minutes+=row.minutes;day.peak=Math.max(day.peak,row.peak);
    minutes+=row.minutes;peak=Math.max(peak,row.peak);
    clock[at.getHours()]+=row.minutes;week[at.getDay()]+=row.minutes;
  }
  const best=list=>Math.max(...list)>0?list.indexOf(Math.max(...list)):null;
  return {days:list,minutes,peak,busiestHour:best(clock),busiestDay:best(week)};
}

/** `request(method, body)` calls the server's insights endpoint. */
export function mountInsights(root,request){
  const host=document.createElement("div"),panel=document.createElement("div");
  host.dataset.insights="";
  root.replaceChildren(host);
  host.attachShadow({mode:"open"}).append(panel);
  let data=null,busy=false,alive=true,problem="",note="";
  const css=panelTheme+`
    .panel{display:grid;gap:16px;max-width:860px}
    section{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:clamp(14px,2vw,20px);display:grid;gap:12px}
    h2,h3,p,dl,dd{margin:0}h2{font-size:17px}h3{font-size:15px}p,small,dt{color:var(--sub)}small{font-size:12px}
    dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(max(120px,30%),1fr));gap:12px}
    dl div{border:1px solid var(--border);border-radius:10px;padding:12px}dt{font-size:12px}dd{font-size:21px;font-weight:700}
    .chart{display:flex;align-items:flex-end;gap:2px;height:150px;border-bottom:1px solid var(--border)}
    .bar{flex:1;height:100%;display:flex;align-items:flex-end;padding:0;border:0;border-radius:0;background:none}
    .bar i{display:block;width:100%;max-width:24px;margin:0 auto;border-radius:4px 4px 0 0;background:var(--focus)}
    .bar:hover i,.bar:focus-visible i{background:var(--active)}
    .axis{display:flex;justify-content:space-between;font-size:12px;color:var(--sub)}
    .scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:13px}th{font-weight:600;color:var(--sub)}
    th,td{text-align:left;padding:8px 10px 8px 0;border-bottom:1px solid var(--border);white-space:nowrap}
    td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}td:first-child{white-space:normal;overflow-wrap:anywhere}
    .primary{background:var(--primary,var(--accent));color:var(--primary-foreground,#fff);border-color:transparent}
    .bad{color:var(--destructive,#ff9b9b)}summary{cursor:pointer;color:var(--sub)}button{justify-self:start}
  `;
  function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
  function button(label,fn,cls){const b=el("button",label,cls);b.type="button";b.disabled=busy;b.onclick=fn;return b}
  async function load(){
    try{const next=await request("GET");if(alive){data=next;problem=""}}
    catch(e){if(alive)problem=e.message}
    if(alive)render();
  }
  async function turn(on){
    if(busy)return;
    if(!on&&!window.confirm("Turn off player history and delete what was collected?"))return;
    busy=true;problem="";render();
    try{await request("PUT",{enabled:on});note=on?"":"Player history is off and deleted."}
    catch(e){if(alive)problem=e.message}
    busy=false;
    if(alive&&!problem)await load();else if(alive)render();
  }
  function table(heads,rows){
    const box=el("div",null,"scroll"),t=el("table"),head=el("tr");
    heads.forEach((h,i)=>{const c=el("th",h,i?"n":"");c.scope="col";head.append(c)});
    t.append(head);
    for(const r of rows){const tr=el("tr");r.forEach((v,i)=>tr.append(el("td",v,i?"n":"")));t.append(tr)}
    box.append(t);return box;
  }
  const date=d=>d.toLocaleDateString([],{month:"short",day:"numeric"});
  function chart(days){
    const top=Math.max(...days.map(d=>d.minutes)),bars=el("div",null,"chart"),readout=el("p","Point at a day for its numbers.");
    readout.setAttribute("aria-live","polite");
    bars.setAttribute("role","group");bars.setAttribute("aria-label","Time played per day");
    for(const d of days){
      const label=d.at.toLocaleDateString([],{weekday:"long",month:"short",day:"numeric"})+": "+(d.minutes||d.peak?playTime(d.minutes)+" played, "+d.peak+" at once":"nobody played");
      const b=el("button",null,"bar"),fill=el("i");
      b.type="button";b.setAttribute("aria-label",label);
      fill.style.height=d.minutes?Math.max(2,d.minutes/top*100)+"%":"0";
      b.onmouseenter=b.onfocus=b.onclick=()=>{readout.textContent=label};
      b.append(fill);bars.append(b);
    }
    const axis=el("div",null,"axis");
    axis.append(el("span",date(days[0].at)),el("span","Today"));
    return [bars,axis,readout];
  }
  function render(){
    panel.className="panel";
    panel.replaceChildren(el("style",css));
    if(problem){const p=el("p",problem,"bad");p.setAttribute("role","alert");panel.append(p)}
    if(!data){panel.append(problem?button("Retry",()=>{problem="";render();void load()}):el("p","Loading player history…"));return}
    if(!data.enabled){
      const s=el("section");
      s.append(el("h2","Player history"),el("p",data.names?"See your busiest days and hours, who plays, how long they stay and who is new.":"See your busiest days and hours and how many people play at once. This game doesn't tell PlayBound players' names."),
        el("small","Off until you turn it on. PlayBound counts players every 15 minutes and keeps "+(data.names?"names and times":"the numbers")+" for 90 days. Turning it off deletes them."));
      if(note){const p=el("p",note);p.setAttribute("role","status");s.append(p)}
      if(data.canEdit)s.append(button("Turn on player history",()=>turn(true),"primary"));
      else s.append(el("p","Only someone who can change settings can turn it on."));
      panel.append(s);return;
    }
    const sum=summarize(data.hours,data.days),s=el("section");
    s.append(el("h2","Last "+data.days+" days"));
    if(!sum.peak)s.append(el("p","Nobody has played since history was turned on"+(data.startedAt?" on "+date(new Date(data.startedAt)):"")+". It updates every 15 minutes."));
    else{
      const tiles=[["Most at once",sum.peak],["Time played",playTime(sum.minutes)]];
      if(data.names)tiles.push(["Different players",data.playerCount],["New players",data.newPlayers]);
      if(sum.busiestDay!=null)tiles.push(["Busiest day",new Date(2023,0,1+sum.busiestDay).toLocaleDateString([],{weekday:"long"})]);
      if(sum.busiestHour!=null)tiles.push(["Busiest hour",new Date(2023,0,1,sum.busiestHour).toLocaleTimeString([],{hour:"numeric"})]);
      const dl=el("dl");
      for(const [k,v] of tiles){const d=el("div");d.append(el("dt",k),el("dd",String(v)));dl.append(d)}
      const details=el("details");
      details.append(el("summary","Show as a table"),table(["Day","Time played","Most at once"],[...sum.days].reverse().filter(d=>d.peak).map(d=>[date(d.at),playTime(d.minutes),String(d.peak)])));
      s.append(dl,el("h3","Time played per day"),...chart(sum.days),details);
    }
    panel.append(s);
    if(data.names&&data.players.length){
      const p=el("section"),ago=iso=>Date.now()-new Date(iso)<DAY?"Today":date(new Date(iso));
      p.append(el("h2","Players"),table(["Name","Time played","Visits","First seen","Last seen"],data.players.map(x=>[x.name,playTime(x.minutes),String(x.visits),date(new Date(x.firstSeen)),ago(x.lastSeen)])));
      if(data.playerCount>data.players.length)p.append(el("small","The "+data.players.length+" who played most, of "+data.playerCount+"."));
      panel.append(p);
    }
    panel.append(el("small","Estimates from a count every 15 minutes, in your time zone. Short visits can be missed, and people can change their names."));
    if(data.canEdit)panel.append(button("Turn off and delete history",()=>turn(false)));
  }
  render();
  void load();
  return ()=>{alive=false};
}
