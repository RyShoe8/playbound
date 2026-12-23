"use client";
import Link from "next/link";
import {useCallback,useEffect,useRef,useState} from "react";
import {Copy, Headphones, Send, Gamepad2, UsersRound, Check, Radio} from "@/components/icons";
type Snapshot = {room:{name:string;game:string|null;address:string|null;voice:string|null;
  title:string|null;edition:string|null;cover:string|null;playing:number;guests:number;capacity:number;
  status:"forming"|"ready"|"launching"|"playing";mode:"public"|"dedicated"|"couch"|"self"|null};label:string;
  messages:{_id:string;username:string;content:string}[]};
// Some phones shrink only the visual viewport when the keyboard appears.
// Move the composer just far enough to clear the keyboard and the bottom rail.
function ensureVisible(field: HTMLInputElement) {
  if (field !== document.activeElement) return;
  const rect = field.getBoundingClientRect();
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  const rail = document.querySelector("[data-mobile-rail]")?.getBoundingClientRect();
  const bottom = Math.min(top + (viewport?.height ?? innerHeight), rail?.height ? rail.top : Infinity);
  if (rect.bottom > bottom - 12) window.scrollBy({top: rect.bottom - bottom + 12, behavior: "instant"});
  else if (rect.top < top + 12) window.scrollBy({top: rect.top - top - 12, behavior: "instant"});
}

export function VisitorRoom({id}:{id:string}) {
  const [room,setRoom]=useState<Snapshot|null>(null);
  const [issue,setIssue]=useState("");
  const [message,setMessage]=useState("");
  const [copied,setCopied]=useState<string|null>(null);
  const [disconnected,setDisconnected]=useState(false);
  const copyTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  useEffect(()=>()=>{if(copyTimer.current)clearTimeout(copyTimer.current)},[]);
  const [ended,setEnded]=useState(false);
  const [sending,setSending]=useState(false);
  const active=useRef<Promise<boolean>|null>(null);
  const feed=useRef<HTMLDivElement>(null);
  const request=useCallback(async(action:"enter"|"leave"|"ping"|"say",content?:string):Promise<boolean>=>{
    if(active.current) {
      if(action==="ping" || action==="enter") return active.current;
      await active.current;
    }
    const job=(async()=>{
      try{
        const r=await fetch("/api/parties/"+id+"/visitor",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({action,content}),signal:AbortSignal.timeout(9000)});
        const data=await r.json();
        if(!r.ok){
          if([401,403,404,410].includes(r.status))setRoom(null);
          if(r.status!==429)setDisconnected(true);
          setIssue(data.error || "Could not join.");return false;
        }
        setDisconnected(false);setIssue("");
        if(action==="leave"){setEnded(true);setRoom(null);return true}
        const node=feed.current;
        const follow=!node || node.scrollHeight-node.scrollTop-node.clientHeight<56 || action==="say";
        setRoom(data);
        if(follow)requestAnimationFrame(()=>{if(feed.current)feed.current.scrollTop=feed.current.scrollHeight});
        return true;
      }catch{setDisconnected(true);setIssue("Connection interrupted. Try again.");return false}
    })();
    active.current=job;
    try{return await job}finally{if(active.current===job)active.current=null}
  },[id]);
  useEffect(()=>{void request("enter")},[request]);
  const joined=!!room;
  const composer = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const input = composer.current;
    if (!input || !joined) return;
    let frame = 0;
    const adjust = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => ensureVisible(input));
    };
    input.addEventListener("focus", adjust);
    window.addEventListener("resize", adjust);
    window.visualViewport?.addEventListener("resize", adjust);
    return () => {
      cancelAnimationFrame(frame);
      input.removeEventListener("focus", adjust);
      window.removeEventListener("resize", adjust);
      window.visualViewport?.removeEventListener("resize", adjust);
    };
  }, [joined]);
  useEffect(()=>{
    if(!joined)return;
    const poll=()=>{if(!document.hidden)void request("ping")};
    const timer=setInterval(poll,4000);
    document.addEventListener("visibilitychange",poll);
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",poll)};
  },[request,joined]);
  const current=room?.room;
  const labels={forming:"Gathering players",ready:"Ready",launching:"Starting",playing:"In game"};
  const mode=current?.mode && {public:"Public server",dedicated:"Dedicated server",self:"Player hosted",couch:"Couch co-op"}[current.mode];
  if(ended)return <p className="mx-auto max-w-xl p-8">You left the party. <Link href="/multiplayer" className="text-primary">Browse parties</Link></p>;
  return <section data-guest-room className="mx-auto grid w-full min-w-0 max-w-2xl grid-cols-1 gap-3 p-3 [overflow-wrap:anywhere] sm:gap-4 sm:p-7">
    <div className="flex items-center justify-between gap-3">
      <div><p className="text-sm font-semibold text-primary">{room?.label || "Guest access"}</p>
      <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{room?.room.name || "Join party"}</h1></div>
      {room && <button type="button" className="new-button min-h-11 shrink-0" onClick={()=>void request("leave")}>Leave</button>}
    </div>
    {issue && <div role="alert" className="rounded-xl border border-border p-4">{issue} <button className="text-primary" onClick={()=>void request(room?"ping":"enter")}>Retry</button></div>}
    {!room && !issue && <p role="status">Checking for an open slot…</p>}
    {room && current && <>
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5 text-xs font-semibold" role="status">
          <span className="inline-flex items-center gap-1.5 text-primary"><Radio size={16}/>{disconnected?"Reconnecting":labels[current.status]}</span>
          <span className="inline-flex items-center gap-1.5 text-muted-foreground"><UsersRound size={15}/>{current.playing+current.guests} of {current.capacity} in party</span>
        </div>
        <div className="flex items-center gap-3 p-3 sm:p-4">
          {current.cover && <img src={current.cover} alt={`${current.title || "Party game"} cover art`} referrerPolicy="no-referrer" className="h-16 w-[84px] flex-none rounded-lg bg-background object-contain sm:h-20 sm:w-32" onError={e=>{e.currentTarget.hidden=true}} key={current.cover}/>}
          <div className="min-w-0">
            {mode && <p className="text-xs font-semibold text-muted-foreground">{mode}</p>}
            <h2 className="text-lg font-bold tracking-tight">{current.title || "Waiting for a game"}</h2>
            {current.edition && <p className="text-sm text-primary">{current.edition}</p>}
          </div>
        </div>
        {!disconnected && (current.game || current.voice) && <div className="flex flex-wrap gap-2 px-3 pb-3 sm:px-4">
          {current.game && <Link target="_blank" rel="noopener" className="new-button primary min-h-11 flex-1" href={current.game}><Gamepad2 size={18}/>View {current.edition?"edition":"game"}</Link>}
          {current.voice && <a href={current.voice} className="new-button min-h-11 flex-1" target="_blank" rel="noreferrer"><Headphones size={18}/>Join voice</a>}
        </div>}
        {!disconnected && current.address && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/40 p-3 sm:px-4">
          <div><p className="text-xs text-muted-foreground">Join in game with this address</p><code className="select-all text-sm font-bold">{current.address}</code></div>
          <button className="new-button min-h-11" type="button" onClick={async()=>{
            try{await navigator.clipboard.writeText(current.address!);setCopied(current.address);
              if(copyTimer.current)clearTimeout(copyTimer.current);
              copyTimer.current=setTimeout(()=>setCopied(null),2200)}
            catch{setIssue("Select the server address to copy it.")}
          }}>{copied===current.address?<><Check size={16}/>Copied</>:<><Copy size={16}/>Copy IP</>}</button>
        </div>}
      </div>
      <div className="rounded-2xl border border-border bg-card">
        <div ref={feed} className="grid h-[clamp(10rem,32dvh,24rem)] content-start gap-3 overflow-y-auto p-4" role="log" aria-label="Party chat">
          {room.messages.length===0 && <p className="text-muted-foreground">You’re in. Say hello to the party.</p>}
          {room.messages.map(m=><div key={m._id} className="min-w-0 [overflow-wrap:anywhere]"><strong className="text-sm text-primary">{m.username}</strong><p>{m.content}</p></div>)}
        </div>
        <form className="flex items-center gap-2 border-t border-border p-3" onSubmit={async e=>{
          e.preventDefault();const text=message.trim();if(!text||sending)return;
          setSending(true);if(await request("say",text))setMessage(prev=>prev.trim()===text?"":prev);setSending(false);
        }}>
          <input ref={composer} className="min-w-0 flex-1 rounded-lg bg-background p-3 text-base" value={message} onChange={e=>setMessage(e.target.value)} aria-label="Message the party" placeholder="Message the party…" maxLength={500}/>
          <button aria-label="Send" className="new-button primary min-h-11" disabled={sending||!message.trim()}><Send size={18}/></button>
        </form>
      </div>
    </>}
    <Link href={"/login?callbackUrl="+encodeURIComponent("/friends?party="+id)} className="text-sm text-primary">Sign in to play with the launcher</Link>
  </section>
}
