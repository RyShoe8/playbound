"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Check, Laptop, Loader2, Monitor, Send, X } from "@/components/icons";
import { supportsReceiver } from "@/lib/devices/receiverOS";
import { inPreview } from "@/lib/preview";

type Target = { gameSlug: string; editionSlug?: string; eventId?:string; eventStartsAt?:string } | { partyId: string; selection: string };
type Receiver = { device: string; name: string; os: string };
type Ticket = { id: string; device: string; name: string; expiresAt: string };
const copy = {
  waiting: "Waiting for the launcher. This can take up to a minute.",
  received: "Your PC received the request.",
  opening: "Opening in PlayBound…",
  opened: "Opened in PlayBound. Continue there when you’re ready.",
  dismissed: "Dismissed on your PC.",
  expired: "The request expired or your PC went offline.",
  changed: "The party changed. Review the new setup before sending again.",
  failed: "The PC couldn’t open this page. Check the launcher and try again.",
  cancelled: "Request cancelled.",
};
type Phase = keyof typeof copy;
async function send(data: object) {
  const res = await fetch("/api/launcher/transfer", {method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify(data), signal:AbortSignal.timeout(8000)});
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || "Couldn’t reach the launcher.");
  return result;
}

export function SendToPC({target, title, install = true, platforms}: {target: Target; title: string; install?: boolean; platforms?:string[]}) {
  // A new destination owns a new dialog, timer and ticket even if React reuses the parent.
  return <TransferRequest key={JSON.stringify([target,install])} target={target} title={title} install={install} platforms={platforms}/>;
}

function TransferRequest({target, title, install, platforms}: {target: Target; title: string; install:boolean; platforms?:string[]}) {
  const party = "partyId" in target;
  const preparing = !party && !!target.eventId;
  const installing = !party && !preparing && install;
  const [devices,setDevices] = useState<Receiver[]>([]);
  const [loading,setLoading] = useState(false);
  const [issue,setIssue] = useState("");
  const [ticket,setTicket] = useState<Ticket|null>(null);
  const [phase,setPhase] = useState<Phase>("waiting");
  const dialog = useRef<HTMLDialogElement>(null);
  const revision = useRef(0);
  const titleId = useId();
  const pending = ticket && ["waiting","received","opening"].includes(phase);
  useEffect(() => {
    const node = dialog.current;
    return () => node?.close();
  }, []);

  useEffect(() => {
    if (!ticket || !pending) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (!active) return;
      if (Date.now() >= Date.parse(ticket.expiresAt)) { setPhase("expired"); setIssue(""); return; }
      try {
        const update = await send({action:"status",id:ticket.id,device:ticket.device});
        if (!active) return;
        setPhase(update.phase);
        setIssue("");
        timer = setTimeout(poll,update.phase === "waiting" ? 4000 : 1800);
      } catch {
        if (active) { setIssue("Connection interrupted. Checking again…"); timer = setTimeout(poll,4000); }
      }
    };
    timer = setTimeout(poll,1500);
    return () => { active = false; clearTimeout(timer); };
  }, [ticket,pending]);

  if (!inPreview("navigation")) return null;
  async function perform(operation: () => Promise<() => void>) {
    const current = ++revision.current;
    const active = () => current === revision.current && dialog.current?.isConnected;
    setLoading(true); setIssue("");
    try {
      const finish = await operation();
      if (active()) finish();
    } catch (err) {
      if (active()) setIssue(err instanceof Error ? err.message : "Try again.");
    } finally {
      if (active()) setLoading(false);
    }
  }
  function list() {
    setTicket(null); setDevices([]);
    if (!dialog.current?.open) dialog.current?.showModal();
    void perform(async () => {
      const response = await send({action:"devices"});
      return () => {
        const compatible = (response.devices as Receiver[]).filter(pc => !preparing || supportsReceiver(platforms || [],pc.os));
        setDevices(compatible);
        if (preparing && !compatible.length && response.devices.length)
          setIssue("No compatible PC online. Open PlayBound on a "+platforms?.join(" or ")+" computer and refresh.");
      };
    });
  }
  function choose(pc: Receiver) {
    void perform(async () => {
      const res = await send({action:"send",device:pc.device,target:installing ? {...target,intent:"install"} : target});
      return () => {setPhase("waiting"); setTicket({...pc,id:res.id,expiresAt:res.expiresAt});};
    });
  }
  function cancel() {
    if (!ticket) return;
    void perform(async () => {
      const res = await send({action:"cancel",device:ticket.device,id:ticket.id});
      return () => {setPhase(res.phase);setTicket({...ticket});};
    });
  }
  const openLabel = party ? "Open party" : installing ? "Install" : target.editionSlug ? "View edition" : "View game";
  const heading = ticket ? ticket.name : "Choose a device";
  return <>
    <button type="button" className="new-button inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-secondary px-4 text-sm font-bold" onClick={()=>pending || loading ? dialog.current?.showModal() : list()}>
      <Send className="size-4" aria-hidden /> {pending ? "View request" : preparing ? "Prepare on PC" : installing ? "Install on device" : party ? "Open party on device" : "Open on device"}
    </button>
    <dialog ref={dialog} aria-labelledby={titleId}
      className="fixed inset-0 m-auto max-h-[85dvh] w-[min(25rem,calc(100vw-1.5rem))] overflow-auto rounded-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/75">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <h2 id={titleId} className="min-w-0 break-words text-lg font-bold">{heading}</h2>
        <button type="button" aria-label="Close" className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-secondary" onClick={()=>dialog.current?.close()}><X className="size-5"/></button>
      </div>
      <div className="space-y-4 p-4 text-left text-sm leading-relaxed">
        <div className="flex items-start gap-3 rounded-xl bg-background/70 p-3">
          <Monitor className="mt-1 size-5 shrink-0 text-primary"/>
          <div className="min-w-0 [overflow-wrap:anywhere]"><strong>{title}</strong>
            <p className="text-xs text-muted-foreground">{preparing ? "Choose your PC, then confirm there to review setup. This request expires in two minutes. Nothing installs automatically." : "partyId" in target ? "Review the party and join on your PC." : installing ? "Choose a device, then confirm Install in PlayBound there. Some games require a store or edition choice." : "Open this game on your other device."}</p>
          </div>
        </div>
        <div role="status" className="flex items-center gap-2">
          {(loading || pending) && <Loader2 className="size-4 shrink-0 animate-spin text-primary motion-reduce:animate-none" />}
          {ticket && phase==="opened" && <Check className="size-5 text-emerald-400"/>}
          {ticket ? <span>{preparing && phase==="changed" ? "The plan or your access changed. Review the event before trying again." : preparing && phase==="opened" ? "Opened on your PC. Review the edition and any setup steps there." : installing && phase==="opened" ? "Opened in PlayBound. Check the device for installation options or store prompts." : copy[phase]}{phase==="received" && <> Select <strong>{openLabel}</strong> in PlayBound on that PC.</>}</span> : loading ? "Checking for launchers…" : devices.length || issue ? null :
            "No devices online. Open PlayBound on the computer you want to use and sign in with this account."}
        </div>
        {issue && <p role="alert" className="text-amber-300">{issue}</p>}
        {!ticket && devices.map(pc=><button key={pc.device} type="button" disabled={loading} onClick={()=>choose(pc)}
          className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-border p-3 text-left hover:border-primary disabled:opacity-60">
          <Laptop className="size-5 shrink-0 text-primary"/><span className="min-w-0 flex-1 break-words font-bold">{pc.name}<small className="block text-xs font-medium uppercase text-muted-foreground">{pc.os}</small></span>
          <span className="text-xs text-emerald-400">Online</span>
        </button>)}
        {pending ? <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">You can close this while you wait.</span>
          {phase!=="opening" && <button className="new-button min-h-11" type="button" disabled={loading} onClick={cancel}>Cancel request</button>}
        </div> : ticket && phase==="opened" ?
          <button type="button" className="new-button primary min-h-11 w-full" onClick={()=>dialog.current?.close()}>Done</button> :
          <button type="button" className="new-button min-h-11 w-full" disabled={loading} onClick={list}>{ticket ? "Choose a device" : "Refresh devices"}</button>}
      </div>
    </dialog>
  </>;
}
