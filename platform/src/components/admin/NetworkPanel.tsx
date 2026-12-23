"use client";
import { useEffect,useState,useRef } from "react";
import type { NetworkReport } from "@/lib/gameHost/client";
import {ProtectionHistory} from "./ProtectionHistory";
import { ShieldCheck } from "@/components/icons";

const rateNames:Record<string,string>={
  connect:"TCP connections", source:"Steam queries", quake:"Quake queries", mohaa:"MOHAA queries",
  query:"Dedicated queries", initial:"Initial UDP", busy:"High-volume UDP",
};
const button="inline-flex min-h-10 items-center justify-center rounded-xl border border-border px-4 text-sm font-semibold hover:bg-secondary disabled:opacity-50";
export function NetworkPanel(){
  const [data,setData]=useState<NetworkReport>();
  const [trends,setTrends]=useState<Array<{game:string;version:number;nodes:number;transitions:number;last:string}>>();
  const [checkedAt,setCheckedAt]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [open,setOpen]=useState(false);
  const inFlight=useRef(false);
  async function refresh(action="status",key?:string){
    if(inFlight.current)return;
    if(action==="block"&&!window.confirm("Pause public access to this room? Connected players may be disconnected."))return;
    inFlight.current=true;
    setBusy(true);
    try {
      const res=await fetch("/api/admin/hosting/network",action==="status"?{cache:"no-store"}:
        {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,key})});
      const result=await res.json();
      if(!res.ok)throw Error(result.error||"Could not confirm network state.");
      if(action!=="status"){
        await new Promise(resolve=>setTimeout(resolve,5500));
        const fresh=await fetch("/api/admin/hosting/network",{cache:"no-store"});
        if(!fresh.ok)throw Error("Refresh to confirm the change.");
        setData(await fresh.json());
      }else setData(result);
      setCheckedAt(Date.now()/1000);
      setError("");
    } catch(e){setError(e instanceof Error?e.message:"Could not load network status.");}
    finally{setBusy(false);inFlight.current=false;}
  }
  useEffect(()=>{
    if(!open)return;
    const read=()=>{if(!document.hidden)void refresh();};
    const first=setTimeout(read,0), timer=setInterval(read,60000);
    return ()=>{clearTimeout(first);clearInterval(timer);};
  },[open]);
  const p=data?.protection;
  const stale=data && (data.orphans>0 || !data.updated || checkedAt-data.updated>125);
  return <details onToggle={e=>setOpen(e.currentTarget.open)} className="rounded-2xl border border-border bg-card p-4">
    <summary className="cursor-pointer font-bold"><ShieldCheck className="mx-2 inline size-5 text-primary"/>Network Protection</summary>
    {error&&<p role="alert" className="mt-3 text-sm text-red-400">{error}</p>}
    {data&&!error?<div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={stale?"text-amber-500":"text-emerald-500"}>{stale?"Check network access":"Firewall active"} · {new Date(data.updated*1000).toLocaleTimeString()}</span>
        <button className={button} disabled={busy} onClick={()=>refresh("sync")}>Reconcile ports</button>
      </div>
      <details onToggle={e=>{
        if(e.currentTarget.open)void fetch("/api/admin/hosting/network?view=trends",{cache:"no-store"})
          .then(r=>r.ok?r.json():null).then(value=>setTrends(Array.isArray(value)?value:undefined)).catch(()=>setTrends(undefined));
      }}><summary className="cursor-pointer text-sm font-semibold">Across hosting nodes · Last 7 days</summary>
        {!trends?"No trend data available.":!trends.length?"No defensive or emergency transitions recorded.":trends.map(t=>
          <p className="mt-2 text-sm" key={t.game+t.version}>{t.game||"Node pressure"} · v{t.version} · {t.transitions} transitions · {t.nodes} nodes · {new Date(t.last).toLocaleString()}</p>)}
      </details>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {[["Rooms",data.rooms.length],["Public ports",data.rooms.reduce((n,r)=>n+r.ports.length,0)],["Reserved",data.rooms.reduce((n,r)=>n+r.reserved,0)],["Paused",data.blocked.length],["Orphaned",data.orphans]].map(([k,v])=>
          <div key={k} className="rounded-xl bg-secondary/50 px-3 py-2 text-xs text-muted-foreground">{k}<strong className="block text-xl text-foreground">{v}</strong></div>)}
      </div>
      {p?.valid&&p.node?<div className="rounded-xl border border-border p-3 text-sm">
        <strong>{p.node.pressure?"Node under pressure":p.enabled?"Adaptive controls available":"Observation only"}</strong> · Policy v{p.version} · {new Date(p.at*1000).toLocaleTimeString()}
        <p className="my-1 tabular-nums">CPU {p.node.cpu}% · Memory {p.node.memory}% · Connection table {p.node.conntrack==null?"unavailable":p.node.conntrack+"%"} · {(p.node.rx/1024).toFixed(1)} KiB/s in · {(p.node.tx/1024).toFixed(1)} KiB/s out · {p.node.rxDrops} interface drops/s</p>
        <details><summary className="cursor-pointer">Recent traffic changes ({p.events.length})</summary>
          {p.events.slice().reverse().map((event,i)=><p key={i}>{new Date(event.at*1000).toLocaleString()} · {event.game||"Node"} {event.key} · {event.level} {event.reasons.join(", ")}</p>)}
        </details>
      </div>:<p className="text-amber-500">Traffic monitor unavailable. Check the host before changing limits.</p>}
      {data.rateDrops && Object.keys(data.rateDrops).length>0 && <details className="rounded-xl border border-border p-3">
        <summary className="cursor-pointer text-sm font-semibold">Rate limits · {Object.values(data.rateDrops).reduce((total,n)=>total+n,0).toLocaleString()} packets dropped</summary>
        <p className="mt-2 text-xs text-muted-foreground">Across this node since the last policy rebuild. Each source IP has a separate allowance per port.</p>
        <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {Object.entries(data.rateDrops).map(([kind,n])=><div key={kind} className="flex justify-between gap-2">
            <dt>{rateNames[kind]??kind}</dt><dd className="font-semibold tabular-nums">{n.toLocaleString()}</dd>
          </div>)}
        </dl>
      </details>}
      {data.rooms.map(r=>{
        const t=p?.valid?p.rooms[r.key]:undefined;
        const gated=!p?.enabled||!t?.ready||!t.supported;
        return <div key={r.key} className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <div><strong className="capitalize">{r.game.replaceAll("-"," ")}</strong> · {r.kind}
          <p className="text-xs text-muted-foreground">{r.key} · {r.state} · {r.ports.join(", ")||"No public ports"}</p>
          {!!r.limits?.length && <p className="text-xs text-muted-foreground">Limits · {r.limits.map(k=>rateNames[k]??k).join(" · ")}</p>}</div>
        {t&&<div className="w-full space-y-2 rounded-xl bg-secondary/30 p-3 text-sm">
            <p><strong className="capitalize">{t.level}</strong> · {t.active?"Extra limits active":t.mode==="baseline"?"Standard limits only":t.mode==="observe"?"Observing":t.mode} · {t.players??"Unknown"} players · {t.phase}</p>
            {t.rssBytes!=null&&<p>{Math.round(t.rssBytes/1048576)} MiB resident · {t.cpuCores?.toFixed(2)??"—"} CPU cores</p>}
            <p className="tabular-nums">{t.pps} packets/s in · {t.out} out · {t.attempts} queries or SYN/s · {t.invalid} invalid/s · {t.rejected} rejected/s · {t.filtered} adaptive drops/s</p>
            {!!t.reasons.length&&<p className="text-amber-500">{t.reasons.join(" · ")}</p>}
            <p className="text-xs text-muted-foreground">{!t.supported?"Standard rules only for this protocol":t.phase==="unknown"?"Waiting for a reliable player count":t.phase==="startup"?"Learning startup traffic":t.hours+" / 168 clean hours for this profile"}</p>
            <div className="flex flex-wrap gap-2">
              {Object.entries({observe:"Observe",baseline:"Use standard limits",auto:"Automatic · 30 days",elevate:"Tighten · 15 min"}).map(([a,label])=>
                <button key={a} className={button} disabled={busy||t.mode===a||(gated&&(a==="auto"||a==="elevate"))} onClick={()=>refresh(a,r.key)}>{label}</button>)}
            </div>
          </div>}
        {p&&<ProtectionHistory room={r.key}/>}
        {r.state!=="relay"&&<button disabled={busy} className={button} onClick={()=>refresh(r.state==="quarantined"?"release":"block",r.key)}>{r.state==="quarantined"?"Restore access":"Pause access"}</button>}
      </div>})}
      {data.blocked.filter(k=>!data.rooms.some(r=>r.key===k)).map(k=><div className="flex flex-wrap gap-2 items-center" key={k}>{k} · Offline <button className={button} disabled={busy} onClick={()=>refresh("release",k)}>Remove hold</button></div>)}
      <details><summary className="cursor-pointer text-sm font-bold">Recent changes</summary>
        {data.history.slice().reverse().map((e,i)=><p key={i} className="mt-2 break-words text-xs text-muted-foreground">{new Date(e.at*1000).toLocaleString()} · {e.code} {e.key} {e.detail}</p>)}
      </details>
    </div>:<p className="mt-3 text-sm">{busy?"Checking network…":"Open to view the current firewall state."}</p>}
  </details>;
}
