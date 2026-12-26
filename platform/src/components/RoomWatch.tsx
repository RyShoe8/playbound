"use client";
import { useEffect, useState } from "react";

export function RoomWatch({game,title}:{game:string;title:string}) {
  const [watching,setWatching] = useState<boolean>();
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const url = "/api/v1/me/watches/" + encodeURIComponent(game);
  useEffect(()=>{
    const controller=new AbortController();
    fetch(url,{signal:controller.signal,cache:"no-store"}).then(async r=>{
      if (!r.ok) return;
      const data = await r.json();
      if (!controller.signal.aborted) setWatching(data.watching);
    }).catch(()=>{});
    return ()=>controller.abort();
  },[url]);
  async function toggle(all=false) {
    setBusy(true);
    try {
      const response=await fetch(all?"/api/v1/me/watches/all":url,{method:all || watching ? "DELETE":"PUT"});
      if (!response.ok) throw Error();
      setWatching((await response.json()).watching);
      setMessage(all?"All saved room alerts cleared.":"");
    } catch { setMessage("Could not update your room alerts. Try again."); }
    finally { setBusy(false); }
  }
  if (watching===undefined) return null;
  return <div className="flex flex-wrap items-center gap-3 text-sm">
    <button disabled={busy} aria-pressed={watching} className="rounded-full border border-border px-3 py-2 font-semibold"
      onClick={()=>void toggle()}>{watching ? "Stop alerts for " : "Alert me about "}{title}</button>
    <span className="text-muted-foreground">Private · Get a notice when a room reports players and space. One suggestion per day across games.</span>
    {watching && <button disabled={busy} className="underline" onClick={()=>void toggle(true)}>Clear all room alerts</button>}
    <span role="status">{message}</span>
  </div>;
}
