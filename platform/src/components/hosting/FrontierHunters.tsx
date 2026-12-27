"use client";
import {useEffect,useState} from "react";

type Login={username:string;password:string;host:string;sign:number;entrance:number;channel:number};
type Hunter={name:string;id:string};
const button="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50";

export function FrontierHunters({id,owner=false,stopped=false}:{id:string;owner?:boolean;stopped?:boolean}){
  const [name,setName]=useState("");
  const [hunters,setHunters]=useState<Hunter[]>([]);
  const [login,setLogin]=useState<Login|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [link,setLink]=useState("");
  const endpoint="/api/hosting/servers/"+encodeURIComponent(id)+"/hunters";
  useEffect(()=>{
    setLink(new URL("/hosting/hunters/"+encodeURIComponent(id),location.origin).href);
    setLogin(null);
    if(!owner)return;
    const ctrl=new AbortController();
    fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:'{"action":"list"}',signal:ctrl.signal,cache:"no-store"})
      .then(r=>r.json()).then(data=>{if(!ctrl.signal.aborted){setHunters(data.hunters||[]);setError(data.error||"");}})
      .catch(()=>{if(!ctrl.signal.aborted)setError("Could not load hunters.");});
    return ()=>ctrl.abort();
  },[endpoint,owner,id,stopped]);
  useEffect(()=>{
    if(!login)return;
    const hide=()=>setLogin(null);
    const timeout=setTimeout(hide,60000);
    document.addEventListener("visibilitychange",hide);
    window.addEventListener("pagehide",hide);
    return ()=>{clearTimeout(timeout);document.removeEventListener("visibilitychange",hide);window.removeEventListener("pagehide",hide);};
  },[login]);
  async function request(action:string,member?:string){
    setBusy(true);setError("");setLogin(null);
    try{
      async function send(body:object){
        const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",body:JSON.stringify(body)});
        const data=await r.json();
        if(!r.ok)throw Error(data.error||"Sign in with your invited PlayBound account.");
        return data;
      }
      const data=await send({action,member,name});
      if(action==="login")setLogin(data);
      else{setName("");setHunters((await send({action:"list"})).hunters);}
    }catch(e){setError(e instanceof Error?e.message:"Try again.");}
    finally{setBusy(false);}
  }
  return <section className="space-y-4 rounded-xl border border-border bg-card p-5">
    <h2 className="text-lg font-bold">Hunter access</h2>
    {owner&&<>
      <p className="text-sm text-muted-foreground">Stop the room to edit invitations. Hunters keep their characters when removed. Inviting someone grants no server controls.</p>
      <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();void request("add");}}>
        <input className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm" aria-label="PlayBound username" placeholder="Exact PlayBound username" value={name} onChange={e=>setName(e.target.value)} disabled={busy||!stopped}/>
        <button className={button} disabled={busy||!name.trim()||!stopped}>Invite hunter</button>
      </form>
      {hunters.map(h=><div key={h.id} className="flex items-center justify-between gap-2 border-b border-border py-2">
        <span className="truncate">{h.name}</span><button className="text-sm text-destructive disabled:opacity-50" disabled={busy||!stopped} onClick={()=>request("remove",h.id)}>Remove</button></div>)}
      <label className="block text-sm">Share this link with invited hunters
        <input className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2" readOnly value={link} onFocus={e=>e.target.select()}/>
      </label>
    </>}
    <p className="text-sm text-muted-foreground">Sign in with your invited PlayBound account. Use your own ZZ client. Your password changes whenever the room restarts.</p>
    <button className={button} disabled={busy||stopped} onClick={()=>login?setLogin(null):request("login")}>{login?"Hide login":"Show my login"}</button>
    {login&&<dl className="grid grid-cols-[auto_1fr] gap-3 break-all text-sm">
      <dt>Host</dt><dd>{login.host}</dd><dt>Sign-in port</dt><dd>{login.sign}</dd>
      <dt>Entrance port</dt><dd>{login.entrance}</dd><dt>Channel port</dt><dd>{login.channel}</dd>
      <dt>Username</dt><dd className="font-mono">{login.username}</dd>
      <dt>Password</dt><dd className="font-mono">{login.password}</dd>
    </dl>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  </section>;
}
