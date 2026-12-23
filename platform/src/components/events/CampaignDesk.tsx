"use client";
import {useRouter} from "next/navigation";
import Link from "next/link";
import { missions, watchSample } from "../../../public/library-owned/campaignSamples.mjs";
import {launcherScheme} from "@/lib/preview";
import {useEffect,useRef,useState} from "react";

type List={enabled:boolean;startable?:string[];valorant?:boolean;items:{id:string;name:string;total:number;next:number}[]};
type Progress={offerHighlights?:boolean;needsName?:boolean;online?:boolean;seatCode?:string;next:number;starting:boolean;ready:boolean;needsProfile:boolean;available:boolean;scheduled:boolean;message?:string;arrived:string[];complete:boolean};
async function send(body:object) {
  const res=await fetch("/api/campaigns",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const data=await res.json();
  if(!res.ok)throw Object.assign(Error(data.error||"Campaign service unavailable."),{status:res.status});
  return data;
}

export function CampaignDesk({showControls=true}:{showControls?:boolean}){
  const router=useRouter();
  const [list,setList]=useState<List>();
  const [notice,message]=useState("");
  const [pending,wait]=useState(false);
  const [region,setRegion]=useState("na");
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
      const data=await send({action:"create",game,days,...(game==="valorant"?{region}:{})});
      router.push("/events/"+data.id);
    }catch(e){message((e as Error).message);wait(false);}
  }
  return <section className="pb-campaign-desk pb-campaign-catalog" aria-label="Campaigns">
    <div className="pb-mission-intro"><div><p className="new-eyebrow">Campaigns</p><h2>One crew. One campaign.</h2>
    <p>Keep your teams and return for the next chapter. Each result becomes part of your campaign story.</p></div>
    {list?.enabled && <label>First chapter today · next chapter
      <select value={days} onChange={e=>setDays(Number(e.target.value))}><option value="1">Every day</option><option value="7">Every week</option></select>
    </label>}</div>
    {list?.items?.map(row=><Link key={row.id} href={"/events/"+row.id}>{row.name} · {row.next}{row.total ? "/"+row.total : " complete"} →</Link>)}
    <div className="pb-mission-list">{missions.filter(m=>m.slug!=="valorant"||list?.valorant).map(m=><article key={m.key} data-operation={m.key}>
      <small>{m.game}</small><h3>{m.title}</h3><strong>{m.label} · {m.chapters} chapters</strong><p>{m.story}</p>
      {m.slug==="valorant"&&<><Link className="underline" href="/events/riot">Link Riot account</Link>
        <label> Region <select aria-label="VALORANT region" value={region} onChange={e=>setRegion(e.target.value)}>
          {["na","eu","ap","kr","br","latam"].map(v=><option key={v} value={v}>{v.toUpperCase()}</option>)}</select></label></>}
      <div>{list?.enabled&&list.startable?.includes(m.slug)&&<button type="button" disabled={pending} onClick={()=>void start(m.slug)}>Start {m.title}</button>}
      <Link href={"/games/"+m.slug}>View game</Link>
      <Link className="campaign-preview-link" href={"/events/campaigns/"+m.key}>View campaign</Link>
      <button type="button" data-sample={m.key} onClick={e=>watchSample(m,e.currentTarget)}>Watch sample recap</button></div>
    </article>)}</div>
    <p>{list?.enabled?"Lead a party in the matching game to start a campaign.":"Explore each chapter and watch a sample recap. Live rooms are currently unavailable."}</p>
    {notice&&<p role="status">{notice}</p>}
  </section>;
}
export function MissionReady({id,next,onAdvance}:{id:string;next:number;onAdvance:()=>void}){
  const [progress,update]=useState<Progress>();
  const [factoryName,setFactoryName]=useState("");
  const [profile,choose]=useState("");
  const [highlights,allow]=useState(false);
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
    try{update(await send({id,action:"ready",...(progress?.offerHighlights?{highlights}:{}),...(progress?.needsName?{factoryName:factoryName.trim()}:{}),...(profile?{profile:Number(profile)}:{})}));message("");reconnect(false);}
    catch(e){message((e as Error).message);}
    finally{version.current++;wait(false);}
  }
  return <div className="pb-mission-actions">
    {progress.seatCode&&<p>In Mindustry, enter <code>/pb {progress.seatCode}</code> privately to join the crew.</p>}
    {progress.online&&<Link href="/events/riot">Manage Riot link</Link>}
    {progress.online&&progress.available?<strong>Play your custom game in VALORANT</strong>:progress.available?<a className="new-button primary" href={`${launcherScheme}://campaign/${id}`}>Open mission in launcher</a>:
      progress.starting?<strong>Starting the mission server…</strong>:
      progress.ready?<strong>Waiting for players</strong>:<>
      {progress.needsName&&<label>Factorio username<input autoComplete="off" maxLength={32} value={factoryName} onChange={e=>setFactoryName(e.target.value)}/></label>}
      {progress.needsProfile&&<label>OpenRA profile number<input inputMode="numeric" value={profile} onChange={e=>choose(e.target.value.replace(/\D/g,"").slice(0,10))}/></label>}
      {progress.offerHighlights&&<label className="pb-recap-consent"><input type="checkbox" checked={highlights}
        onChange={e=>allow(e.target.checked)}/>Save this replay for highlights if both players agree. Both of you can watch for 30 days. The video shows names and gameplay, with no voice or chat.</label>}
      <button className="new-button primary" type="button" disabled={busy||(progress.needsName&&!factoryName.trim())||(progress.needsProfile&&!profile)} onClick={()=>void ready()}>Ready up</button></>}
    <small role="status">{notice||(reconnecting?"Reconnecting to your mission…":progress.message)||(progress.arrived.length?progress.arrived.join(", ")+" ready":"One player per team can open the room.")}</small>
  </div>;
}
