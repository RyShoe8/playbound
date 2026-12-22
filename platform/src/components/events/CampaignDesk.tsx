"use client";
import Link from "next/link";
import {launcherScheme} from "@/lib/preview";
import {useEffect,useRef,useState} from "react";

type List={enabled:boolean;items:{id:string;name:string;next:number}[]};
type Progress={next:number;starting:boolean;ready:boolean;needsProfile:boolean;available:boolean;scheduled:boolean;message?:string;arrived:string[];complete:boolean};
async function send(body:object) {
  const res=await fetch("/api/campaigns",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const data=await res.json();
  if(!res.ok)throw Object.assign(Error(data.error||"Campaign service unavailable."),{status:res.status});
  return data;
}
const missions = [
  {
    "slug": "wolfenstein-enemy-territory",
    "key": "dead-letter",
    "title": "Dead Letter",
    "game": "Wolfenstein: Enemy Territory",
    "label": "ET: Legacy · 2–6 players",
    "story": "Breach the defences and get the intelligence out. Two squads of three fight over five objectives. Bots fill the empty spots."
  },
  {
    "slug": "openra",
    "key": "northline",
    "title": "Northline",
    "game": "OpenRA",
    "label": "Red Alert · 1v1",
    "story": "Scout the route, protect your harvesters and push north. The same two commanders face off across five maps."
  }
];
export function CampaignDesk({showControls=true}:{showControls?:boolean}){
  const [list,setList]=useState<List>();
  const [notice,message]=useState("");
  const [pending,wait]=useState(false);
  const [days,setDays]=useState(1);
  useEffect(()=>{
    if (!showControls) return;
    const controller=new AbortController();
    void fetch("/api/campaigns",{signal:controller.signal}).then(async r=>{
      if(r.ok) setList(await r.json());
    }).catch(()=>{});
    return ()=>controller.abort();
  },[showControls]);
  async function start(game:string){
    wait(true);
    try{
      const data=await send({action:"create",game,days});
      window.location.assign("/events/"+data.id);
    }catch(e){message((e as Error).message);wait(false);}
  }
  return <section className="pb-campaign-desk pb-campaign-catalog" aria-label="Campaigns">
    <div className="pb-mission-intro"><div><p className="new-eyebrow">Campaigns</p><h2>Five maps. One score.</h2>
    <p>Keep your teams and return for the next chapter. Each result becomes part of your campaign story.</p></div>
    {list?.enabled && <label>First map today · next map
      <select value={days} onChange={e=>setDays(Number(e.target.value))}><option value="1">Every day</option><option value="7">Every week</option></select>
    </label>}</div>
    {list?.items?.map(row=><Link key={row.id} href={"/events/"+row.id}>{row.name} · {row.next}/5 →</Link>)}
    <div className="pb-mission-list">{missions.map(m=><article key={m.key} data-operation={m.key}>
      <small>{m.game}</small><h3>{m.title}</h3><strong>{m.label}</strong><p>{m.story}</p>
      <div>{list?.enabled&&<button type="button" disabled={pending} onClick={()=>void start(m.slug)}>Start {m.title}</button>}
      <Link href={"/games/"+m.slug}>View game</Link></div>
    </article>)}</div>
    <p>{list?.enabled?"Lead a party in the matching game to start a campaign.":"Campaign rooms are currently unavailable. Explore the games while you wait."}</p>
    {notice&&<p role="status">{notice}</p>}
  </section>;
}
export function MissionReady({id,next,onAdvance}:{id:string;next:number;onAdvance:()=>void}){
  const [progress,update]=useState<Progress>();
  const [profile,choose]=useState("");
  const [notice,message]=useState("");
  const [busy,wait]=useState(false);
  const version=useRef(0);
  const [reconnecting,reconnect]=useState(false);
  useEffect(()=>{
    let stopped=false;
    let timer:ReturnType<typeof setTimeout>;
    let pending=false;
    async function poll(){
      if(stopped||document.hidden||pending)return;
      pending=true;
      const previous=version.current;
      clearTimeout(timer);
      try{
        const data:Progress=await send({id,action:"progress"});
        if(stopped||previous!==version.current)return;
        reconnect(false);
        update(data);
        if(data.next!==next)onAdvance();
        else if(data.complete)stopped=true;
      }catch(error){
        // Public readers and disabled campaigns have no controls to poll.
        if([401,403,404].includes((error as {status:number}).status)){
          stopped=true;
          update(undefined);
        }else if(!stopped)reconnect(true);
      }finally{
        pending=false;
        if(!stopped&&!document.hidden)timer=setTimeout(()=>void poll(),15000);
      }
    }
    void poll();
    document.addEventListener("visibilitychange",poll);
    return ()=>{stopped=true;clearTimeout(timer);document.removeEventListener("visibilitychange",poll);};
  },[id,next,onAdvance]);
  if(!progress||progress.complete||progress.scheduled)return null;
  async function ready(){
    wait(true);
    version.current++;
    try{update(await send({id,action:"ready",...(profile?{profile:Number(profile)}:{})}));message("");reconnect(false);}
    catch(e){message((e as Error).message);}
    finally{version.current++;wait(false);}
  }
  return <div className="pb-mission-actions">
    {progress.available?<a className="new-button primary" href={`${launcherScheme}://campaign/${id}`}>Open mission in launcher</a>:
      progress.starting?<strong>Starting the mission server…</strong>:
      progress.ready?<strong>Waiting for the other squad</strong>:<>
      {progress.needsProfile&&<label>OpenRA profile number<input inputMode="numeric" value={profile} onChange={e=>choose(e.target.value.replace(/\D/g,"").slice(0,10))}/></label>}
      <button className="new-button primary" type="button" disabled={busy||(progress.needsProfile&&!profile)} onClick={()=>void ready()}>Ready up</button></>}
    <small role="status">{notice||(reconnecting?"Reconnecting to your mission…":progress.message)||(progress.arrived.length?progress.arrived.join(", ")+" ready":"One player per team can open the room.")}</small>
  </div>;
}
