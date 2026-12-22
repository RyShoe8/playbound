"use client";

import Link from "next/link";
import { MissionReady } from "./CampaignDesk";
import { useState,useCallback } from "react";
import { CheckCircle2, Flag, Pencil, Trophy } from "lucide-react";
import type { campaignSummary } from "@/lib/events/campaign";
import { EventLocalWhen } from "@/components/LocalTime";

type Summary = ReturnType<typeof campaignSummary>;
type Draft = { index:number; field:"briefing"|"recap"; text:string };

function MissionOrders({mission}:{mission:NonNullable<Summary["mission"]>}){
  return <section aria-label="Mission briefing" className="pb-orders">
    <div className="pb-wire">
      <p className="pb-call">{mission.sender} <span aria-hidden="true">→</span> <strong>{mission.recipient}</strong></p>
      {mission.lead&&<p>{mission.lead}</p>}
      <p>{mission.story}</p>
      {mission.note&&<p className="pb-note"><strong>Host’s note</strong> {mission.note}</p>}
    </div>
    <div className="pb-objectives">
      {mission.orders.map(o=><div key={o.team} className="pb-objective">
        <p className="pb-call">{o.team} · {o.role}</p>
        <h3>{o.goal}</h3>
        <details><summary>How to play this map</summary>
          <ol>{o.steps.map((step,i)=><li key={i}>{step}</li>)}</ol>
          <p className="pb-note"><strong>{mission.voice?mission.voice+" on the radio":"Field tip"}</strong> {o.tip}</p>
        </details>
      </div>)}
      <p className="pb-rule">{mission.rule}</p>
    </div>
  </section>;
}

export function CampaignProgress({ initial,eventId,organizer,sample,art,gameName,gameSlug,description }: {
  art?:string|null;gameName:string;gameSlug:string;description:string;initial:Summary; eventId:string; organizer:boolean; sample:boolean;
}) {
  const [story, setStory] = useState(initial);
  const [draft, setDraft] = useState<Draft|null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [stale, setStale] = useState(false);
  const mission=story.mission;
  const next = story.chapters[story.next];
  const advance=useCallback(()=>{
    if(!draft&&!pending) window.location.reload();
  },[draft,pending]);
  const et=story.template.key==="dead-letter";
  async function save() {
    if (!draft || pending || stale) return;
    setPending(true);
    setNotice("");
    try {
      const response=await fetch("/api/events/"+eventId+"/story", {
        method:"PATCH", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({ ...draft,revision:story.revision }),
      });
      if (response.status === 409) {
        setStale(true);
        setNotice("Another session changed this chapter. Copy your draft before reloading.");
        return;
      }
      if (!response.ok) throw Error();
      setStory(await response.json());
      setDraft(null);
      setNotice("Story saved.");
    } catch {
      setNotice("Couldn’t save your story. Your draft is still here.");
    } finally { setPending(false); }
  }
  const action="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-border px-3 text-sm font-semibold hover:bg-muted disabled:opacity-50";
  const copy="whitespace-pre-line text-sm leading-relaxed [overflow-wrap:anywhere]";
  return (
    <section aria-label="Campaign progress" data-campaign={story.template.theme} className="pb-campaign min-w-0 overflow-hidden rounded-2xl border border-border bg-card">
      <header className="pb-briefing" data-mural={mission?.art} data-scene={mission?.chapter}>
        {art && !mission && <img alt={`${story.name} campaign artwork for ${gameName}`} src={art} decoding="async" className="pb-intel" />}
        <div>
          <Link href={"/games/"+encodeURIComponent(gameSlug)}>{gameName}</Link>
          <span> / {story.template.section}</span>
          <h1>{mission?<><small>{story.name} · {String(mission.chapter).padStart(2,"0")} / 05</small>{mission.title}</>:story.name}</h1>
          {description && !mission && <p>{description}</p>}
        </div>
      </header>
      <div className="space-y-4 bg-gradient-to-br from-primary/10 to-transparent p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
          <span className="flex items-center gap-2 uppercase tracking-wider text-primary"><Flag size={15}/> {next?story.template.next:"Campaign complete"}</span>
          <span>{story.next} of {story.chapters.length} maps complete</span>
        </div>
        <div className="flex gap-1.5" aria-hidden="true">{story.chapters.map((chapter,i)=>
          <span key={i} className={"h-1.5 flex-1 rounded-full "+(chapter.complete?"bg-emerald-400":i===story.next?"bg-primary":"bg-muted")}/>
        )}</div>
        {next && <div className="space-y-2">
          <h2 className="text-xl font-extrabold [overflow-wrap:anywhere]">{next.name}</h2>
          <p className="text-sm font-medium text-muted-foreground"><EventLocalWhen startsAt={next.startsAt} /></p>
          {!mission&&next.assignment&&<p className="font-semibold">{next.assignment}</p>}
          {!mission&&next.briefing && <p className={copy}>{next.briefing}</p>}
        </div>}
        {mission&&<MissionOrders mission={mission}/>}
        {story.ending&&<div className="pb-wire"><p className="pb-call">Final dispatch</p><p>{story.ending}</p></div>}
        {next&&!sample&&<MissionReady id={eventId} next={story.next} onAdvance={advance}/>}
        {story.standing && <p className="pb-standing">{story.standing}</p>}
        <div className="grid gap-2 sm:grid-cols-2">
          {story.teams.map(t=><div key={t.team} data-mine={t.mine} className="min-w-0 space-y-1 rounded-xl border border-border bg-background/60 p-3 [overflow-wrap:anywhere]">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <strong>{t.team} {t.mine && <small className="pb-my-team">Your team</small>}</strong>
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold"><Trophy size={14} className="text-primary"/>{t.wins} {t.wins===1?"win":"wins"}</span>
            </div>
            <p className="text-sm text-muted-foreground">{t.members.join(", ")}</p>
            {!!t.record.length && <div className="pb-record">{t.record.map((result,index)=>
              <span key={index} data-result={result} title={story.chapters[index].name+" · "+result}>
                <span aria-hidden="true">{result[0]}</span><span className="sr-only">{story.chapters[index].name} {result}</span>
              </span>
            )}</div>}
          </div>)}
        </div>
        {sample && <p className="text-xs text-muted-foreground">Local demo with simulated teams and results. Live result tracking is off.</p>}
      </div>
      {!!story.totals?.length&&<details className="px-4 pb-4 sm:px-6">
        <summary className="cursor-pointer font-semibold text-primary">Player totals · {story.next} {story.next === 1 ? "map" : "maps"}</summary>
        {story.totals.map((p,i)=><p key={i} className="py-1 text-sm tabular-nums">{p.name} · {p.team} · {p.wins}/{p.played} won{et&&" · "+p.kills+" kills · "+p.deaths+" deaths · "+p.assists+" assists · "+p.xp+" XP"}</p>)}
      </details>}
      <h3 className="px-4 pb-2 font-bold sm:px-6">{story.template.log}</h3>
      {story.chapters.map((ch,i)=>{
        const field=ch.complete?"recap":"briefing";
        return <details key={i} className="group border-t border-border px-4 sm:px-6" open={i===Math.max(0,story.next-1)}>
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2 text-sm">
            {ch.complete?<CheckCircle2 size={17} className="shrink-0 text-emerald-400"/>:<span className="w-4 shrink-0 text-center text-muted-foreground">{i+1}</span>}
            <strong className="min-w-0 flex-1 [overflow-wrap:anywhere]">{ch.name}</strong>
            <span className="max-w-[42%] text-right text-xs text-muted-foreground [overflow-wrap:anywhere]">{ch.complete?(ch.winner?ch.winner+" won":"Draw"):i===story.next?"Next map":"Scheduled"}</span>
            <span aria-hidden="true" className="text-lg group-open:rotate-45">+</span>
          </summary>
          <div className="space-y-3 pb-4">
            <p className="text-xs text-muted-foreground"><EventLocalWhen startsAt={ch.startsAt}/>{ch.durationSeconds && " · "+Math.floor(ch.durationSeconds/60)+"m "+(ch.durationSeconds%60)+"s played"}</p>
            {ch.briefing && <p data-kind="briefing" className={copy}>{ch.briefing}</p>}
            {ch.mapScore && <p className="text-sm font-semibold tabular-nums [overflow-wrap:anywhere]">Campaign after this map · {ch.mapScore.map(t=>t.team+" "+t.wins).join(" – ")}</p>}
            {ch.complete && <p className={copy}>{ch.recap}</p>}
            {ch.edited && <details className="text-sm"><summary className="cursor-pointer font-medium text-muted-foreground">Original match report</summary><p className={copy}>{ch.generated}</p></details>}
            {!!ch.stats.length && <details>
              <summary className="cursor-pointer text-sm font-semibold text-primary">{story.template.stats}</summary>
              <ul className="mt-2 divide-y divide-border rounded-lg bg-muted/40 px-3 text-sm">{ch.stats.map((player,j)=>
                <li className="flex flex-wrap justify-between gap-2 py-2 [overflow-wrap:anywhere]" key={j}>
                  <span>{player.name} · {player.team}</span>
                  <span className="tabular-nums">{[player.decision,player.kills!=null && player.kills+" kills",player.losses!=null && player.losses+(et?" deaths":" lost"),player.assists!=null && player.assists+" assists",player.score!=null && player.score+(et?" XP":" pts")].filter(Boolean).join(" · ")}</span>
                </li>)}</ul>
            </details>}
            {organizer && draft?.index!==i && <button type="button" disabled={!!draft} className={action} onClick={()=>{setNotice("");setDraft({index:i,field,text:ch[field]});}}><Pencil size={14}/>Edit {field}</button>}
            {draft?.index===i && <form className="space-y-2" onSubmit={e=>{e.preventDefault();void save();}}>
              <label className="block text-sm font-semibold">Chapter {i+1} {draft.field}
                <textarea value={draft.text} maxLength={2000} rows={4} disabled={pending} onChange={e=>setDraft({...draft,text:e.target.value})} className="mt-2 block w-full rounded-lg border border-border bg-background p-3 text-base font-normal"/>
              </label>
              {ch.complete && <p className="text-xs text-muted-foreground">Clear the recap to use the automatic summary. Match results stay unchanged.</p>}
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={pending||stale} className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">{pending?"Saving…":"Save story"}</button>
                <button type="button" disabled={pending} className={action} onClick={()=>setDraft(null)}>Cancel</button>
              </div>
            </form>}
          </div>
        </details>;
      })}
      <div role="status" className="text-sm empty:hidden">{notice && <p className="p-4">{notice} {stale && <button className={action} onClick={()=>window.location.reload()}>Reload</button>}</p>}</div>
    </section>
  );
}
