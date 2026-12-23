"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

type Candidate={userId:string;revision:string;name:string};

function Review({item}:{item:Candidate}) {
  const {userId,revision,name}=item;
  const [busy,setBusy]=useState(false);
  const [loaded,setLoaded]=useState(false);
  const [error,setError]=useState("");
  const router=useRouter();
  async function decide(action:"approve"|"reject"){
    setBusy(true);setError("");
    try{
      const result=await fetch("/api/admin/community/avatars",{
        method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({userId,revision,action}),
      });
      if(!result.ok)throw Error();
      router.refresh();
    }catch{setError("Couldn’t save this decision. Refresh the queue.");setBusy(false)}
  }
  return <article className="grid gap-3 rounded-xl border border-border bg-card p-4">
    <strong>{name}</strong>
    <img src={"/api/admin/community/avatars?"+new URLSearchParams({userId,revision})} alt={"Pending picture for "+name}
      ref={node=>{if(node?.complete && node.naturalWidth>0)setLoaded(true)}}
      className="size-48 max-w-full rounded-lg object-contain" onLoad={()=>setLoaded(true)} onError={()=>setError("Picture unavailable. Refresh the queue.")}/>
    <div className="flex gap-3 text-sm font-bold">
      <button type="button" disabled={busy||!loaded} onClick={()=>decide("approve")} className="rounded-lg bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50">Approve</button>
      <button type="button" disabled={busy||!loaded} onClick={()=>decide("reject")} className="rounded-lg bg-secondary px-4 py-2 disabled:opacity-50">Reject</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </article>;
}

export function AvatarQueue({items}:{items:Candidate[]}){
  const router=useRouter();
  return <section className="space-y-3">
    <div className="flex items-center gap-4"><h2 className="text-xl font-bold">Profile pictures</h2>
      <button type="button" onClick={()=>router.refresh()} className="text-sm font-bold text-primary">Refresh queue</button></div>
    {items.length ? <>
      <p className="text-sm text-muted-foreground">Reject nudity, sexual content, graphic violence, hate symbols, harassment or exposed personal information. Only approve pictures suitable for public display.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{items.map(item=><Review key={item.revision} item={item}/>)}</div>
    </> : <p>No pictures awaiting review.</p>}
  </section>;
}
