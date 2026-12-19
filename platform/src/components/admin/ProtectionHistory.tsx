"use client";
import {useEffect,useState} from "react";
import type {Protection} from "@/lib/gameHost/client";

export function ProtectionHistory({room}:{room:string}){
  const [open,setOpen]=useState(false);
  const [period,setPeriod]=useState(60);
  const [data,setData]=useState<Protection>();
  const [failed,setFailed]=useState(false);
  const url="/api/admin/hosting/network?key="+encodeURIComponent(room)+"&period="+period;
  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();
    async function read(){
      if(document.hidden)return;
      try{
        const res=await fetch(url,{signal:controller.signal,cache:"no-store"});
        const snapshot=(await res.json()).protection;
        if(!res.ok||!snapshot?.series)throw Error();
        if(!controller.signal.aborted){setData(snapshot);setFailed(false);}
      }catch{if(!controller.signal.aborted)setFailed(true);}
    }
    void read();
    const timer=setInterval(read,60000);
    return ()=>{controller.abort();clearInterval(timer);};
  },[open,url]);
  const samples=data?.series||[];
  const max=Math.max(1,...samples.map(x=>x[1]));
  const range=Math.max(period,(samples.at(-1)?.[0]??0)-(samples[0]?.[0]??0));
  return <details className="w-full text-sm" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">Traffic history</summary>
    <div className="my-3 flex flex-wrap items-center gap-3">
      <select aria-label="History window" value={period} onChange={e=>{setData(undefined);setPeriod(Number(e.target.value));}} className="rounded-lg border border-border bg-card p-2">
        <option value="5">1 hour</option><option value="60">24 hours</option><option value="300">7 days</option><option value="3600">30 days</option>
      </select>
      {samples.length>0&&<a className="text-primary underline" download="traffic.csv" href={"data:text/csv;charset=utf-8,"+encodeURIComponent("unix,packets_per_s,rejected_per_s,adaptive_per_s,in_bytes_per_s,out_bytes_per_s\n"+samples.map(r=>r.join(",")).join("\n"))}>Download CSV</a>}
    </div>
    {failed?<p role="alert">History unavailable.</p>:!data?"Loading…":samples.length===0?"Waiting for samples.":<>
      <p>Peak average {max.toLocaleString()} packets/s · <span className="text-primary">Incoming</span> · <span className="text-amber-500">Rejected</span></p>
      <svg viewBox="0 0 600 96" className="my-2 w-full rounded-lg bg-secondary/40" role="img" aria-label="Incoming and rejected packets per second">
        {[1,2].map(col=><path key={col} fill="none" stroke="currentColor" strokeWidth="2" className={col===1?"text-primary":"text-amber-500"} d={samples.map((s,i)=>(!i||s[0]-samples[i-1][0]>period?"M":"L")+((s[0]-samples[0][0])*600/range)+" "+(94-92*s[col]/max)).join(" ")}/>)}
      </svg>
      <div className="flex justify-between text-xs text-muted-foreground">{[samples[0],samples.at(-1)!].map((s,i)=><span key={i}>{new Date(s[0]*1000).toLocaleString()}</span>)}</div>
    </>}
    {data?.events.slice(-12).reverse().map((e,i)=><p className="mt-2" key={i}>{new Date(e.at*1000).toLocaleString()} · {e.level} · {e.active?"Extra limits":"Standard limits"} {e.reasons.join(", ")}</p>)}
  </details>;
}
