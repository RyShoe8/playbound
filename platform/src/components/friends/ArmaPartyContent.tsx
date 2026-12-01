"use client";
import { useEffect, useState } from "react";
import { PremiumSelect } from "@/components/ui/PremiumSelect";
import { usePartyStore } from "@/stores/partyStore";
import type { PartyPayload } from "@/lib/playTogether/types";
import type { CwrContentOption } from "@/lib/multiplayer/armaCwrContent";

export function ArmaPartyContent({party}:{party:PartyPayload}) {
  const [options,setOptions]=useState<CwrContentOption[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    void fetch(`/api/games/${party.gameSlug}/party-content`,{signal:controller.signal})
      .then(async r=>{if(!r.ok)throw new Error("Could not load party content");return r.json();})
      .then(data=>setOptions(data.options || [])).catch(e=>{if(e.name!=="AbortError")setError(e.message);});
    return()=>controller.abort();
  },[party.gameSlug]);
  const selected=party.modSlugs?.join(";") || party.editionSlug || "official";
  async function change(key:string) {
    setBusy(true);setError("");
    try {
      await usePartyStore.getState().setArmaContent(party.id,key);
    } catch(e) {setError(e instanceof Error?e.message:"Could not change party content");}
    finally {setBusy(false);}
  }
  return <div className="mt-3 space-y-1.5">
    <label className="block text-xs font-semibold" htmlFor="arma-party-content">Edition or mod</label>
    <PremiumSelect id="arma-party-content" value={selected} disabled={busy || !options.length} onChange={e=>void change(e.target.value)}>
      {!options.some(o=>o.key===selected) && <option value={selected}>Current content</option>}
      {options.map(o=><option key={o.key} value={o.key}>{o.label}</option>)}
    </PremiumSelect>
    <p className="text-xs text-muted-foreground">Everyone uses this selection. Changing it ends the current session and asks everyone to ready up again.</p>
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
  </div>;
}
