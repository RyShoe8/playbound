"use client";

import {useState} from "react";
import Link from "next/link";
import {Cloud} from "@/components/icons";

type Info = {enabled:boolean;usedBytes:number;plan:{maxAccountBytes:number};snapshots:{snapshotId:string;uploadedAt:string;bytes:number}[]};
const mb=(n:number)=>new Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(n/1048576)+" MB";

export function SaveControls({slug,edition,name,detail}:{slug:string;edition:string;name:string;detail:string}){
  const [info,setInfo]=useState<Info>();
  const [signIn,setSignIn]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const url="/api/launcher/saves/"+encodeURIComponent(slug)+"/"+encodeURIComponent(edition);
  const link="playbound://saves/"+encodeURIComponent(slug)+"?edition="+encodeURIComponent(edition);
  async function load(enabled?:boolean){
    if(busy)return;
    setError(""); setBusy(true);
    try{
      const response=await fetch(url,{cache:"no-store",...(enabled==null?{}:{
        method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({enabled})
      })});
      if(response.status===401){setSignIn(true);setInfo(undefined);return;}
      if(!response.ok)throw Error();
      const data=await response.json();
      setSignIn(false);
      setInfo(old=>enabled==null?data:{...old!,enabled:data.enabled});
    }catch{setError("We couldn’t reach cloud storage. Your local saves are unchanged.")}
    finally{setBusy(false)}
  }
  const latest=info?.snapshots[0];
  return <details className="rounded-xl border border-border bg-card p-4" onToggle={e=>{if(e.currentTarget.open)void load()}}>
    <summary className="cursor-pointer text-lg font-bold"><Cloud className="mx-2 inline size-5 text-primary"/>Saves & cloud storage</summary>
    <div className="mt-4 space-y-3 text-sm">
      {signIn&&<Link className="font-bold text-primary" href={"/login?callbackUrl="+encodeURIComponent("/games/"+slug+(edition==="official"?"":"/editions/"+edition))}>Sign in to sync saves · 100 MB free</Link>}
      {busy&&!info&&<p role="status">Checking storage…</p>}
      {info&&<>
        <div className="flex items-center justify-between gap-3">
          <span className="font-semibold">Sync {name} after play</span>
          <button type="button" role="switch" aria-label={"Cloud saves for "+name} aria-checked={info.enabled} disabled={busy}
            className="rounded-full bg-secondary px-4 py-2 font-bold aria-checked:bg-primary aria-checked:text-primary-foreground disabled:opacity-60"
            onClick={()=>load(!info.enabled)}>{info.enabled?"On":"Off"}</button>
        </div>
        <div className="rounded-lg bg-secondary/50 p-3">
          <p className="flex flex-wrap justify-between gap-2"><strong>{mb(info.usedBytes)} of {mb(info.plan.maxAccountBytes)}</strong> All games</p>
          <progress className="mt-2 block h-2 w-full accent-primary" aria-label="Cloud storage used" max={info.plan.maxAccountBytes} value={Math.min(info.usedBytes,info.plan.maxAccountBytes)}/>
          {info.usedBytes>=info.plan.maxAccountBytes&&<p className="mt-2">Storage full. Larger backups will stay on this PC.</p>}
        </div>
        {!info.enabled&&<p>Local backups continue. Existing cloud copies are kept.</p>}
        {latest&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3">
          <p>Latest backup · {new Date(latest.uploadedAt).toLocaleString()} · {mb(latest.bytes)}</p>
          {info.enabled&&<a className="rounded-lg bg-primary px-4 py-2 font-bold text-primary-foreground" href={link+"&snapshot="+encodeURIComponent(latest.snapshotId)}>Restore &amp; play</a>}
        </div>}
      </>}
      {error&&<p role="alert">{error} <button disabled={busy} className="font-bold text-primary" onClick={()=>load()}>Retry</button></p>}
      <a href={link} className="inline-flex font-bold text-primary hover:underline">Open saves in launcher</a>
      <p className="text-muted-foreground">Save in the game before quitting. PlayBound backs up supported files on exit. A server may keep online progress separately.</p>
      <details><summary className="cursor-pointer font-semibold">What gets backed up</summary><p className="mt-2 whitespace-pre-line">{detail}</p></details>
    </div>
  </details>
}
