"use client";

import {mountInputs} from "../../../public/library-owned/inputDevices.mjs";
import {useSession} from "next-auth/react";
import {useEffect, useState, useRef} from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, Gamepad2, Globe2, LockKeyhole, Monitor, ShieldCheck, Trophy, Users, UserRound } from "@/components/icons";
import type { FormEvent, ReactNode } from "react";
import { inPreview } from "@/lib/preview";

const choices = {
  friends:[["roster","My friends",Users],["schedule","Find a time",CalendarDays],["requests","Requests",UserRound],["privacy","Privacy",ShieldCheck]],
  play:[["rooms","Rooms",Users],["parties","Open parties",Gamepad2],["servers","Public servers",Globe2],["friends","Friends",Users],["schedule","Scheduled",CalendarDays]],
  hub:[["gaming","My profile",Gamepad2],["profile","Account",UserRound],["links","Connections",LockKeyhole],["activity","Activity",Trophy],["devices","Devices",Monitor]],
} as const;
type Area=keyof typeof choices;

/** A view change keeps call, chat, form inputs and the current search intact.
 * Update the URL so the browser's Back action also restores the selected view. */
export function useWorkspaceSection(area: Area, initial?:string, rooms=false) {
  const params=useSearchParams();
  const active=params.get("section") || initial;
  return choices[area].find(([id])=>id===active && (rooms || id!=="rooms"))?.[0] || (area==="play" ? "parties" : choices[area][0][0]);
}
export function WorkspaceSections({area,active,requests=0,rooms=false}:{area: Area;rooms?:boolean;active:string;requests?:number}) {
  const router = useRouter();
  const path = usePathname();
  return <nav className="pb-section-nav" aria-label={{play:"Play together",friends:"Friends",hub:"Hub"}[area]}>
    {choices[area].filter(([id])=>rooms || id!=="rooms").map(([id,title,Icon])=>
      <button type="button" key={id} aria-pressed={active===id} onClick={()=>{
        if(active===id)return;
        if(area==="hub" && id==="devices"){router.push("/devices");return;}
        if(area==="play" && id==="friends"){router.push("/friends");return;}
        if(area==="play" && path==="/friends"){router.push("/multiplayer?section="+id);return;}
        const url=new URL(location.href);
        url.searchParams.set("section",id);
        window.history.pushState(null,"",url.pathname+url.search+url.hash);
      }}>
        <Icon aria-hidden size={18}/>{area==="hub" && (id==="gaming" || id==="links")
          ? <><span className="gp-full-tab">{title}</span><span className="gp-short-tab">{id==="gaming"?"Stats":"Links"}</span></>
          : title}{id==="requests" && requests>0 ? ` · ${requests}` : null}
      </button>)}
    </nav>;
}

export function ProfileSections({gaming,account,links,activity,devices}: Record<"gaming"|"account"|"links"|"activity"|"devices", ReactNode>) {
  const active=useWorkspaceSection("hub");
  const on=inPreview("navigation");
  if (!on) return <>{gaming}{account}{links}{activity}</>;
  return <>
    <WorkspaceSections area="hub" active={active}/>
    {active==="gaming" && gaming}
    {([["profile",account],["links",links],["activity",activity],["devices",devices]] as const).map(([key,body])=>
      <div key={key} hidden={on && active!==key} className="pb-profile-group space-y-6">{key!=="devices" || key===active ? body : null}</div>)}
  </>;
}

type Receiver={device:string;name:string;os:string};
type StreamPc = {
  deviceId: string;
  name: string;
  lastSeenAt?: string;
  capabilities?: {rubylightHost?:boolean;nightjarClient?:boolean};
  streamingAllowed: boolean;
  launcherHosting: boolean;
};

function RenameComputer({deviceId, name, onDone}: {deviceId: string; name: string; onDone: (name?: string) => void}) {
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = String(new FormData(event.currentTarget).get("name") || "").trim();
    if (!next) return;
    setSaving(true);
    setFailed(false);
    try {
      const response = await fetch("/api/devices", {
        method: "PATCH",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({deviceId, name: next}),
        signal: AbortSignal.timeout(9000),
      });
      if (!response.ok) throw Error();
      onDone(next);
    } catch {
      setFailed(true);
      setSaving(false);
    }
  }
  return <form className="flex flex-wrap items-center gap-2.5" onSubmit={save} onKeyDown={e => {if (e.key === "Escape" && !saving) onDone();}}>
    <input name="name" aria-label={`New name for ${name}`} defaultValue={name} maxLength={120} required autoFocus />
    <button disabled={saving}>{saving ? "Saving…" : "Save name"}</button>
    <button type="button" disabled={saving} onClick={() => onDone()}>Cancel</button>
    {failed && <p role="alert">Couldn’t save the name. Try again.</p>}
  </form>;
}

function StreamingComputer({pc}: {pc: StreamPc & {online: boolean}}) {
  const [{streamingAllowed, launcherHosting}, setPermission] = useState({
    streamingAllowed: pc.streamingAllowed, launcherHosting: pc.launcherHosting,
  });
  const [name, setName] = useState(pc.name);
  const [renaming, setRenaming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  async function toggle() {
    setSaving(true);
    setFailed(false);
    try {
      const response = await fetch("/api/devices", {
        method: "PATCH",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({deviceId: pc.deviceId, streamingAllowed: !streamingAllowed}),
        signal: AbortSignal.timeout(9000),
      });
      if (!response.ok) throw Error();
      const result = await response.json();
      setPermission({streamingAllowed: result.streamingAllowed, launcherHosting: result.launcherHosting});
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }
  return <div className="pb-input-row">
    <div>
      {renaming ? <RenameComputer deviceId={pc.deviceId} name={name} onDone={next => {
        if (next) setName(next);
        setRenaming(false);
      }} /> : <strong>{name}</strong>}
      <p role="status">{pc.online ? "Online" : "Offline"} · {!streamingAllowed ? "Streaming off" : launcherHosting ? "Streaming on" : "Off in launcher"}{streamingAllowed && launcherHosting ? pc.capabilities?.rubylightHost?" · Rubylight linked":" · Set up Rubylight in Devices":""}</p>
      {streamingAllowed && !launcherHosting && <p>To host games, turn on Streaming under Devices in this PC’s launcher.</p>}
      {failed && <p role="alert">Couldn’t confirm the change. Refresh Devices or try again.</p>}
    </div>
    {!renaming && <button type="button" aria-label={`Rename ${name}`} onClick={() => setRenaming(true)}>Rename</button>}
    <button type="button" role="switch" aria-label={`Allow streaming from ${name}`}
      aria-checked={streamingAllowed} disabled={saving} onClick={toggle}>
      <span aria-hidden className={`flex h-6 w-10 shrink-0 items-center rounded-full p-1 ${streamingAllowed ? "justify-end bg-emerald-300" : "bg-slate-500"}`}>
        <span className={`size-4 rounded-full ${streamingAllowed ? "bg-slate-900" : "bg-white"}`} />
      </span>
      {saving ? "Saving…" : "Allow streaming"}
    </button>
  </div>;
}
export function ConnectedDevices({standalone=false}:{standalone?:boolean}) {
  const {data,status}=useSession();
  const owner=data?.user?.id;
  return <DeviceList key={owner || "guest"} owner={owner} standalone={standalone} status={status}/>;
}
function DeviceList({owner,status,standalone}:{owner?:string;status:string;standalone:boolean}) {
  const [hosts,setHosts]=useState<(StreamPc & {online:boolean})[]>();
  const [hostError,setHostError]=useState(false);
  const inputs=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!inputs.current || status==="loading")return;
    return mountInputs(inputs.current,owner || "guest",owner ? async change=>{
      const res=await fetch("/api/devices/accessories",{
        method:change?"POST":"GET",cache:"no-store",headers:{"Content-Type":"application/json"},
        body:change?JSON.stringify(change):undefined,signal:AbortSignal.timeout(9000)
      });
      if(!res.ok)throw Error();
      return (await res.json()).devices;
    }:undefined,document.getElementById("pb-link-phone"));
  },[owner,status]);
  const [list,setList]=useState<Receiver[]>();
  const [attempt,refresh]=useState(0);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    if(!owner) return;
    const request=new AbortController();
    const timer=setTimeout(()=>request.abort(),8500);
    let alive=true;
    const devicesTimer=setTimeout(()=>request.abort(),9000);
    void fetch("/api/devices",{cache:"no-store",signal:request.signal}).then(async response=>{
      if(!response.ok) throw Error();
      const {devices}=await response.json();
      if(!Array.isArray(devices)) throw Error();
      if(alive) {
        const now=Date.now();
        setHosts(devices.map((pc:StreamPc)=>({...pc,online:!!pc.lastSeenAt && now-Date.parse(pc.lastSeenAt)<150000})));
      }
    }).catch(()=>{if(alive)setHostError(true);}).finally(()=>clearTimeout(devicesTimer));
    fetch("/api/launcher/transfer",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({action:"devices"}),signal:request.signal})
      .then(async r=>{
        if (!r.ok) throw Error("Devices unavailable");
        const {devices}=await r.json();
        if(!Array.isArray(devices))throw Error("Missing device list");
        if(alive)setList(devices);
      }).catch(()=>{if(alive)setFailed(true);}).finally(()=>clearTimeout(timer));
    return ()=>{alive=false;clearTimeout(timer);clearTimeout(devicesTimer);request.abort();};
  },[attempt,owner]);
  const Heading=standalone?"h1":"h2";
  return <section className="pb-kit">
    <div className="pb-kit-line">
      <Heading className="text-3xl font-bold tracking-tight">Devices</Heading>
      {owner && <button className="min-h-11 rounded-xl border border-border bg-secondary px-4 text-sm font-bold" type="button" onClick={()=>{
        setFailed(false);
        setList(undefined);
        setHosts(undefined);
        setHostError(false);
        refresh(n=>n+1);
      }}>Refresh</button>}
    </div>
    <div className="pb-kit-pair pb-add-devices">
      <div className="pb-kit-panel">
        <h2>Link a computer</h2>
        <p>Sign in to PlayBound on your other computer or laptop. It links to your account automatically.</p>
        <Link href="/launcher">Get the launcher</Link>
      </div>
      <div className="pb-kit-panel">
        <h2>Pair a phone</h2>
        <p>In the launcher, open Devices and select Start pairing. Scan the QR code or enter the code here.</p>
        <div className="pb-kit-line"><Link href="/c" className="primary">Enter code</Link><div id="pb-link-phone"/></div>
      </div>
    </div>
    {owner ? <>
    <div className="pb-kit-panel">
      <h2>Streaming computers</h2>
      <p>On Windows, open <strong>Devices</strong> in both launchers. Link Rubylight 8.3.1 on the gaming PC and Nightjar 8.3.1 on the receiving PC. Leave both launchers open, then choose <strong>Play remotely</strong> on a game.</p>
      <p>Turning off streaming blocks new sessions. Active sessions can finish.</p>
      <p role="status">{hostError ? "Couldn’t load your streaming computers. Try refreshing." : !hosts ? "Checking streaming…" : hosts.length ? null : "No linked computers yet."}</p>
      {hosts?.map(pc=><StreamingComputer key={pc.deviceId} pc={pc} />)}
    </div>
    <div className="pb-kit-panel"><h2>Install on device</h2>
    <p role="status" className="text-sm text-muted-foreground">{failed ? "Couldn’t check for computers. Refresh to try again." : !list ? "Checking for computers…" : list.length ?
      "Choose Install on device on a game or edition, pick a computer and confirm Install there. For parties, choose Open party on device." : "Keep PlayBound open on your computer to receive games and party links."}</p>
    {list?.map(pc=><div key={pc.device} className="flex flex-wrap items-center gap-3 rounded-xl bg-secondary p-4">
      <Monitor aria-hidden size={21} className="text-primary"/><strong className="break-all">{pc.name}</strong>
      <span className="text-sm text-muted-foreground">{pc.os}</span><span className="ml-auto text-sm font-semibold text-emerald-400">Ready to receive links</span>
    </div>)}

    </div>
    </> : status==="loading" ? <p role="status">Looking for your devices…</p> :
      <div className="pb-kit-panel"><h2>Stream games between computers</h2><p>Sign in to see your streaming computers and send games to a linked PC.</p><Link href="/login?callbackUrl=%2Fdevices">Sign in</Link></div>}
    <div ref={inputs} className="pb-kit-panel" />
  </section>;
}
