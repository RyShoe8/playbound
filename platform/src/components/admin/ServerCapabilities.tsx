"use client";
import {useState} from "react";
import type {adminCapabilities} from "@/lib/gameHost/adminCapabilities";
type Row=ReturnType<typeof adminCapabilities>;

type Props={rows:Row[];stale:boolean;reports:Record<string,string>|null;hostEnabled:boolean|null;siteEnabled:boolean};
function dateLabel(value:string|null|undefined){
  return value&&Number.isFinite(Date.parse(value))?new Date(value).toISOString().slice(0,10):null;
}
export function ServerCapabilities({rows,stale,reports,hostEnabled,siteEnabled}:Props){
  const [query,setQuery]=useState("");
  const [mode,setMode]=useState("All");
  const matches=rows.filter(r=>{
    if(mode==="Roster"&&!r.channel || mode==="Campaigns"&&!r.pilot || mode==="Live commands"&&!r.commands.length || mode==="Player data"&&!r.reads.length || mode==="World data"&&!r.world.length || mode==="Verified"&&!r.verified)return false;
    return [r.title,r.name,r.recipe,r.key,r.channel,...r.reads,...r.actions,...r.world,...r.presets,...(r.pilot?.maps??[]),...r.controls.map(c=>c.name),...r.commands.map(c=>c.name+" "+c.help),
      ...r.maps,...(r.pilot?.reads??[]),...(r.pilot?.controls??[]),r.pilot?.label].join(" ").toLowerCase().includes(query.trim().toLowerCase()) || (!!r.pilot&&r.pilot.source.toLowerCase().includes(query.trim().toLowerCase()));
  });
  return <details id="capabilities" className="rounded-2xl border border-border bg-card p-4 sm:p-5">
    <summary className="cursor-pointer font-semibold">Server data &amp; controls <span className="ml-2 text-sm font-normal text-muted-foreground">{rows.length} game and edition profiles</span></summary>
    <p className="my-3 max-w-3xl text-sm text-muted-foreground">Each profile lists what PlayBound can read or change on a managed server. Running rooms report status, address, port, uptime, CPU and memory when available. Permissions and installed versions determine which controls work.</p>
    {stale&&<p role="status" className="text-sm text-amber-400">Host data is stale or unavailable. Controls reflect the configured profiles.</p>}
    <div className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
      {([["Roster",rows.filter(r=>r.channel).length],["Live commands",rows.filter(r=>r.commands.length).length],
        ["World data",rows.filter(r=>r.world.length).length],["Campaigns",rows.filter(r=>r.pilot).length]] as const).map(([label,count])=>
        <button type="button" key={label} className="rounded-xl border border-border bg-background p-3 text-left aria-pressed:border-primary" aria-pressed={mode===label} onClick={()=>setMode(mode===label?"All":label)}>
          <span className="block text-xl font-semibold tabular-nums">{count}</span>{label}
        </button>)}
    </div>
    <div className="my-4 flex flex-wrap items-center gap-2">
      <input className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm sm:w-72" type="search" aria-label="Search server data and controls" placeholder="Game, edition, map or feature" value={query} onChange={e=>setQuery(e.target.value)}/>
      {["All","Player data","Verified"].map(label=><button key={label} type="button" aria-pressed={mode===label} className="rounded-lg border border-border px-3 py-2 text-sm aria-pressed:border-primary aria-pressed:text-primary" onClick={()=>setMode(label)}>{label}</button>)}
      {(mode!=="All"||query)&&<button type="button" className="px-2 py-2 text-primary" onClick={()=>{setQuery("");setMode("All");}}>Clear filters</button>}
      <span className="ml-auto text-sm text-muted-foreground" aria-live="polite">{matches.length} results</span>
    </div>
    {!matches.length&&<p className="p-2 text-sm text-muted-foreground">No profiles match. Try another game or feature.</p>}
    <div className="max-h-[64vh] divide-y divide-border overflow-auto">
      {matches.map(r=><details key={r.key} className="py-3 text-sm [overflow-wrap:anywhere]">
        <summary className="cursor-pointer"><strong>{r.title}</strong> · {r.name} {r.pilot&&<span className="ml-2 text-primary">Campaign pilot</span>}
          <span className="mt-1 block text-xs text-muted-foreground">{r.reason} · {r.reads.length} player and map fields · {r.controls.length} settings · {r.commands.length} commands</span></summary>
        <p className="my-2 text-muted-foreground">{r.recipe} · {r.version||"Build unavailable"} · {r.verified?"Startup verified":"Startup unverified"} · {r.channel||"No live console"}{dateLabel(r.testedAt)&&" · "+dateLabel(r.testedAt)}</p>
        <p className="mb-3 text-xs text-muted-foreground">{r.published?"Published":"Unpublished"} · {r.eligible?"Rental eligible":"Rental eligibility unconfirmed"} · {r.eventHosting?"Event hosting enabled":"Event hosting off"}{r.archived?" · Master on Rogly":""}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <section><h3 className="font-bold">Live player and map data</h3><p>{r.reads.join(", ")||"No confirmed player fields"}</p>
          {r.queryUnknown&&<small>Occupancy support unknown on this host.</small>}
          <h3 className="mt-2 font-bold">Saved world data</h3><p>{r.world.join(", ")||"No saved-world reader."}</p>
          <h3 className="mt-2 font-bold">Match results</h3>
          {r.pilot?<><p className="text-primary">{r.pilot.label} · {r.pilot.build}</p><p>{r.pilot.source}</p><p>{r.pilot.maps.join(" → ")}</p><p>{r.pilot.reads.join(", ")}</p><p className="text-muted-foreground">{r.pilot.limit}</p>
            <p className="mt-1 font-semibold">Campaign controls</p><p>{r.pilot.controls.join(", ")}</p><p className="mt-2 text-xs text-amber-400">{!r.version?"Host build unknown. ":r.version!==r.pilot.build?"Host build differs from the reader. ":""}{reports===null?"Match history unavailable.":dateLabel(reports[r.pilot.evidenceKey])?"Last accepted result · "+dateLabel(reports[r.pilot.evidenceKey]):"No accepted match on this build yet."}</p>
            <p className="mt-1 text-xs text-muted-foreground">Campaign rooms · Site {siteEnabled?"enabled":"disabled"} · Host {stale||hostEnabled===null?"unknown":hostEnabled?"enabled":"disabled"}</p></>:<p>No automated results reader.</p>}</section>
          <section><h3 className="font-bold">Managed server controls</h3><p>{r.actions.join(", ")}</p>
          {!!r.presets.length&&<p className="mt-2"><b>Rule presets</b> · {r.presets.join(", ")}</p>}
          <h3 className="mt-2 font-bold">Settings</h3>
          {r.controls.length===0&&<p>No game-specific settings.</p>}
          {r.controls.map((c,i)=><details key={i}><summary className="cursor-pointer">{c.name}{c.locked?" (set by plan)":""} · <span className="text-muted-foreground">{c.apply==="restart"?"Restart required":c.apply==="live"?"Live":"Next round"}</span></summary><p className="ml-4 text-xs text-muted-foreground">{c.help} {c.values} · {c.backend}</p></details>)}
          {!!r.maps.length&&<p className="mt-2"><b>{r.rotation?"Map rotation":"Available maps"}</b> · {r.maps.join(", ")}</p>}
          {!!r.commands.length&&<><h3 className="mt-2 font-bold">Allowed commands</h3>
            {r.commands.map((c,i)=><p key={i}>{c.name} <span className="text-muted-foreground">{c.help}</span></p>)}</>}
          </section>
        </div>
      </details>)}
    </div>
  </details>;
}
