"use client";
import {useEffect,useState} from "react";
import type {CustomerTraffic} from "@/lib/gameHost/traffic";

export function RoomProtection({base,owner}:{base:string;owner:boolean}){
  const [open,setOpen]=useState(false);
  const [traffic,setTraffic]=useState<CustomerTraffic>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();
    async function refresh(){
      if(document.hidden)return;
      try{
        const res=await fetch(base+"/network",{signal:controller.signal,cache:"no-store"});
        if(!res.ok)throw Error();
        const data=await res.json();
        if(!controller.signal.aborted)setTraffic(data);
      }catch{if(!controller.signal.aborted)setTraffic(undefined);}
    }
    void refresh();
    const interval=setInterval(refresh,60000);
    return ()=>{controller.abort();clearInterval(interval);};
  },[base,open]);
  async function update(input:{notify?:boolean;report?:boolean}){
    setBusy(true);
    try{
      const res=await fetch(base+"/network",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(input)});
      if(!res.ok)throw Error();
      if(typeof input.notify==="boolean")setTraffic(t=>t&&({...t,notify:!!input.notify}));
      setMessage(input.report?"Connectivity issue reported.":"Notification preference saved.");
    }catch{setMessage("Couldn’t save. Try again.");}
    finally{setBusy(false);}
  }
  return <details className="rounded-xl border border-border bg-card p-4 text-sm" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">Network protection</summary>
    <div className="mt-3 space-y-3">
      {traffic?.at?<p><strong className="capitalize">{traffic.level}</strong> · {traffic.active?"Temporary limits active":"Standard limits"} · {new Date(traffic.at*1000).toLocaleTimeString()}<br/>
        {traffic.incoming} incoming packets/s · {traffic.rejected} rejected/s</p>:<p>No current public traffic sample.</p>}
      {traffic?.events.map((event,i)=><p key={i} className="text-muted-foreground">{new Date(event.at*1000).toLocaleString()} · {event.level}{event.active?" · Temporary limits":""}</p>)}
      {traffic&&owner&&<label className="flex items-center gap-2"><input type="checkbox" checked={traffic.notify} disabled={busy} onChange={e=>update({notify:e.target.checked})}/>Notify me about traffic incidents and recovery</label>}
      <button className="rounded-lg border border-border px-3 py-2 font-semibold hover:bg-secondary" disabled={busy} onClick={()=>update({report:true})}>Report a connection issue</button>
      <p role="status">{message}</p>
    </div>
  </details>;
}
