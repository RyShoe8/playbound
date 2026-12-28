"use client";
import {useEffect, useState} from "react";
import Link from "next/link";
import {isTrial} from "../../../public/library-owned/campaignTrials.mjs";
import {campaignAssets, readerChecks} from "@/lib/events/campaignAssets";
import type {CampaignPreviewData} from "@/lib/events/campaignPreview";
import {previewCards, type MissionCard} from "../../../public/library-owned/campaignSamples.mjs";
import {routeFor} from "@/lib/events/campaignRoutes";
import {coopStories} from "../../../public/library-owned/coopStories.mjs";

async function inspect(card: MissionCard, signal: AbortSignal) {
  const response = await fetch("/api/campaigns?preview="+encodeURIComponent(card.key), {signal});
  if (!response.ok) throw Error();
  const preview: CampaignPreviewData = await response.json();
  const {fields, assets} = campaignAssets(card, preview);
  const files = await Promise.all(Object.entries(assets).map(async ([name, url]) => {
    const res = await fetch(url, {method:"HEAD", signal}).catch(()=>null);
    return [name, Boolean(res?.ok && res.headers.get("content-type")?.startsWith(name==="Video"?"video/":"image/")
      && res.headers.get("content-length") !== "0")] as const;
  }));
  return [...Object.entries(fields), ...files];
}

function AssetReport({card}:{card:MissionCard}) {
  const [checks, setChecks] = useState<Awaited<ReturnType<typeof inspect>>>();
  const [failed,setFailed] = useState(false);
  const plan = routeFor(card.key);
  const route = coopStories.find(row => row.key === card.key);
  useEffect(()=>{
    const controller = new AbortController();
    inspect(card, controller.signal).then(rows=>{
      if (!controller.signal.aborted) setChecks(rows);
    }).catch(()=>{if (!controller.signal.aborted) setFailed(true);});
    return ()=>controller.abort();
  },[card]);
  return <div className="space-y-3 text-sm">
    <Link href={"/events/campaigns/"+card.key} className="font-bold text-primary">View {card.title} →</Link>
    <p>{card.label} · {card.chapters} missions{isTrial(card) ? " · Party playtest" : card.previewOnly && !card.collection && " · Preview only"}</p>
    {route && <p><a className="underline" href={route.url}>Source {route.version}</a> · {route.author} · {route.capture}</p>}
    {route && <p>Requires {route.requires.join(" · ")}</p>}
    {plan && <div className="rounded-lg border border-border p-3">
      <strong>{plan.edition} · Server {plan.build} · {plan.seats} players</strong>
      <ol>{plan.maps.map((map,i)=><li key={i}>{i+1}. {plan.story.chapters[i].name} · <code>{map}</code></li>)}</ol>
    </div>}
    <p role="status">{failed ? "Preview unavailable. Try refreshing." : checks ?
      checks.filter(([,ok])=>ok).length+" of "+checks.length+" preview checks passed" : "Checking campaign files…"}</p>
    <ul className="grid gap-1 sm:grid-cols-2">
      {checks?.map(([name,ok])=><li key={name}><span className={ok?"text-emerald-500":"text-amber-500"}>{ok?"✓":"Review"}</span> {name}</li>)}
    </ul>
    {route && <div className="rounded-lg bg-muted p-3">
      <strong>Before opening rooms</strong>
      <ul className="list-disc space-y-1 pl-5">
        <li>Review distribution permissions and install dependencies for the host and each player.</li>
        <li>{readerChecks[route.slug]}</li>
        <li>Test reconnects, a loss, a retry and saved progression with a full human roster.</li>
        <li>Verify the final stats and recap against that run before enabling starts.</li>
      </ul>
    </div>}
  </div>;
}

export function CampaignChecklist() {
  const [selected, select] = useState("");
  const [refresh, retry] = useState(0);
  const card = previewCards.find(c=>c.key===selected);
  return <details className="border-t border-border py-4">
    <summary className="cursor-pointer font-semibold">Campaign asset checklist · {previewCards.length} campaigns</summary>
    <div className="my-3 flex flex-wrap gap-3">
      <select className="max-w-full rounded-lg border border-border bg-background p-2" aria-label="Inspect campaign" value={selected} onChange={e=>select(e.target.value)}>
        <option value="">Choose a campaign</option>
        {[...previewCards].sort((a,b)=>a.game.localeCompare(b.game)||a.title.localeCompare(b.title)).map(c=>
          <option value={c.key} key={c.key}>{c.game} · {c.title}</option>)}
      </select>
      {card && <button className="text-sm text-primary" type="button" onClick={()=>retry(n=>n+1)}>Refresh checks</button>}
    </div>
    {card && <AssetReport key={card.key+refresh} card={card}/>}
  </details>;
}
