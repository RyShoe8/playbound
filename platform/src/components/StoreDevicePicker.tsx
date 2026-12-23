"use client";

import {useEffect,useState} from "react";
type Computer={id:string;name:string;installed:string[];seen:number};
type Job={device:string;jobId:string;product:string;state:"queued"|"sent"|"opened"|"complete"|"failed";expires:string};
type Snapshot={devices:Computer[];jobs:Job[];asOf:number};
const states={
  queued:"Waiting for PlayBound to open on this computer.",
  sent:"Sent. Check the store on this computer.",
  opened:"Store opened. Finish any prompts there.",
  complete:"Installed",
  failed:"We couldn’t open the store. Check the store app on that computer.",
};
async function send(body?:object){
  const response=await fetch("/api/library/store-devices",body?
    {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{cache:"no-store"});
  const data=await response.json();
  if(!response.ok||data.error)throw Error(data.error||"Couldn’t refresh your computers.");
  return data;
}
export function useStoreDevices(active:boolean){
  const [data,setData]=useState<Snapshot>({devices:[],jobs:[],asOf:0});
  const [selected,select]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [version,refresh]=useState(0);
  const target=data.devices.find(d=>d.id===selected);
  const pending=data.jobs.some(j=>j.state!=="complete"&&j.state!=="failed");
  useEffect(()=>{
    if(!active)return;
    let alive=true;
    let timer:ReturnType<typeof setTimeout>;
    const update=()=>refresh(v=>v+1);
    const read=async()=>{
      try{
        if(!document.hidden){
          const next=await send();
          if(alive){setData({...next,asOf:Date.now()});setError("");}
        }
      }catch{if(alive)setError("Couldn’t refresh your computers.");}
      finally{if(alive&&(pending||selected))timer=setTimeout(read,pending?15000:60000);}
    };
    void read();
    document.addEventListener("pb-accounts-changed",update);
    document.addEventListener("visibilitychange",update);
    return ()=>{alive=false;clearTimeout(timer);document.removeEventListener("pb-accounts-changed",update);document.removeEventListener("visibilitychange",update);};
  },[active,version,pending,selected]);
  async function submit(body:object){
    if(busy)return;
    setBusy(true);setError("");
    try{await send(body);refresh(v=>v+1);}
    catch(e){setError(e instanceof Error?e.message:"Couldn’t send the request.");}
    finally{setBusy(false);}
  }
  const picker=active&&data.devices.length>0&&<select aria-label="Install on computer" value={target?.id||""}
    onChange={e=>{select(e.target.value);setError("")}}>
    <option value="">All computers</option>
    {data.devices.map(pc=><option value={pc.id} key={pc.id}>{pc.name} · {data.asOf-pc.seen<90000?"Online":"Offline"}</option>)}
  </select>;
  function controls(products:string[], title:string, mobile:boolean){
    if(!active||!products.length)return null;
    if(!data.devices.length)return (mobile || error) ? <p className="rounded-xl border border-border bg-card p-3 text-sm" role="status">
      {error || "To install from your phone, open Connected accounts in the PlayBound launcher on your computer and select Allow requests on this computer."}
    </p> : null;
    return <section className="rounded-xl border border-border bg-card p-3 text-sm">
      <div className="flex flex-wrap items-center gap-3"><b>Install on a computer</b>{picker}</div>
      {target&&<p className="my-2 text-muted-foreground">PlayBound opens the store on {target.name}. Confirm any prompts there. Requests expire after 30 minutes.</p>}
      {target&&products.map(product=>{
        const job=data.jobs.find(j=>j.device===target.id&&j.product===product);
        const store=product.split("-")[1];
        const label=store==="gog"?"Open Galaxy":store==="steam"?"Install via Steam":"Install via Epic";
        return <div key={product} className="flex flex-wrap items-center gap-3 py-1">
          {job&&<span role="status">{states[job.state]}</span>}
          {job?.state==="queued"&&<button type="button" disabled={busy} className="underline"
            onClick={()=>void submit({action:"cancel",jobId:job.jobId})}>Cancel request</button>}
          {!job&&target.installed.includes(product)&&<span>Installed on {target.name}</span>}
          {!target.installed.includes(product)&&(!job||job.state==="failed")&&<button type="button" disabled={busy}
            className="rounded-lg bg-primary px-4 py-2 font-bold text-primary-foreground"
            onClick={()=>{
              if(window.confirm(`Open ${store==="gog"?"GOG Galaxy":store==="steam"?"Steam":"Epic"} for ${title} on ${target.name}? The store may ask you to confirm the download there.`))
                void submit({action:"queue",device:target.id,product});
            }}>{label} on {target.name}</button>}
        </div>;
      })}
      {error&&<p role="alert">{error}</p>}
    </section>;
  }
  return {picker,controls,target};
}
