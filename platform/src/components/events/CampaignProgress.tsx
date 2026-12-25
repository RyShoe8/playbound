"use client";

import { hasOperation } from "@/lib/events/campaignOperations";
import { campaignPart, campaignScores, countParts } from "../../../public/library-owned/campaignSamples.mjs";
import Image from "next/image";
import Link from "next/link";
import { CampaignAchievements } from "../GamingProfile";
import { MissionOrders } from "./MissionOrders";
import { NextMission } from "./NextMission";
import { CampaignHighlights } from "./CampaignHighlights";
import { useState,useCallback } from "react";
import { CheckCircle2, Flag, Pencil, Trophy } from "@/components/icons";
import type { campaignSummary } from "@/lib/events/campaign";
import { EventLocalWhen } from "@/components/LocalTime";

type Summary = ReturnType<typeof campaignSummary>;
type Draft = { index:number; field:"briefing"|"recap"; text:string };

function Scoreboard({title,players,gameSlug,totals=false}:{
  title:string;players:Summary["totals"] | Summary["chapters"][number]["stats"];gameSlug:string;totals?:boolean;
}) {
  const {labels, rows} = campaignScores(players,gameSlug==="wolfenstein-enemy-territory",totals,gameSlug);
  return <div className="pb-scoreboard">
    <table>
      <caption>{title}</caption>
      <thead><tr><th scope="col">Player</th>{labels.map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>{rows.map((row,i)=><tr key={i}>
        <th scope="row">{row.name}<span>{row.team}</span></th>
        {row.values.map((value,j)=><td key={labels[j]} data-label={labels[j]}>{value}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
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
  const part=campaignPart(gameSlug);
  const copy="whitespace-pre-line text-sm leading-relaxed [overflow-wrap:anywhere]";
  return (
    <section aria-label="Campaign progress" data-campaign={story.template.theme} className="pb-campaign min-w-0 overflow-hidden rounded-2xl border border-border bg-card">
      <header className="pb-briefing" data-mural={mission?.art} data-scene={mission?.chapter}>
        {art && (!mission || hasOperation(gameSlug)) && <Image fill unoptimized alt={`${story.name} campaign artwork for ${gameName}`} src={art} decoding="async" className="pb-intel" />}
        <div>
          <Link href={"/games/"+encodeURIComponent(gameSlug)}>{gameName}</Link>
          <span> / {story.template.section}</span>
          <h1>{mission?<><small>{story.name} · {String(mission.chapter).padStart(2,"0")} / {String(story.chapters.length).padStart(2,"0")}</small>{mission.title}</>:story.name}</h1>
          {description && !mission && <p>{description}</p>}
        </div>
      </header>
      <div className="space-y-4 bg-gradient-to-br from-primary/10 to-transparent p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
          <span className="flex items-center gap-2 uppercase tracking-wider text-primary"><Flag size={15}/> {next?story.template.next:"Campaign complete"}</span>
          <span>{story.next} of {countParts(gameSlug,story.chapters.length)} complete</span>
        </div>
        <div className="flex gap-1.5" aria-hidden="true">{story.chapters.map((chapter,i)=>
          <span key={i} className={"h-1.5 flex-1 rounded-full "+(chapter.complete?"bg-emerald-400":i===story.next?"bg-primary":"bg-muted")}/>
        )}</div>
        {next && <div className="space-y-2">
          <h2 className="text-xl font-extrabold [overflow-wrap:anywhere]">{next.name}</h2>
          <p className="text-sm font-medium text-muted-foreground">{next.flexible ? "Play whenever your group is ready." : <EventLocalWhen startsAt={next.startsAt} />}</p>
          {!mission&&next.assignment&&<p className="font-semibold">{next.assignment}</p>}
          {!mission&&next.briefing && <p className={copy}>{next.briefing}</p>}
        </div>}
        {mission&&<MissionOrders mission={mission} part={part.one}/>}
        {story.ending&&<div className="pb-wire"><p className="pb-call">Final dispatch</p><p>{story.ending}</p></div>}
        {next&&!sample&&<NextMission id={eventId} gameSlug={gameSlug} next={story.next} member={story.teams.some(t=>t.mine)} onAdvance={advance}/>}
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
      {!!story.totals?.length&&<div className="px-4 sm:px-6">
        <Scoreboard players={story.totals} gameSlug={gameSlug} totals title={"Player totals · "+countParts(gameSlug,story.next)}/>
      </div>}
      {story.achievements?.length>0 && <CampaignAchievements badges={story.achievements} preview={sample || !story.teams.some(t=>t.mine)}/>}
      <h3 className="px-4 pb-2 font-bold sm:px-6">{story.template.log}</h3>
      {story.chapters.map((ch,i)=>{
        const field=ch.complete?"recap":"briefing";
        return <details key={i} className="group border-t border-border px-4 sm:px-6" open={i===Math.max(0,story.next-1)}>
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2 text-sm">
            {ch.complete?<CheckCircle2 size={17} className="shrink-0 text-emerald-400"/>:<span className="w-4 shrink-0 text-center text-muted-foreground">{i+1}</span>}
            <strong className="min-w-0 flex-1 [overflow-wrap:anywhere]">{ch.name}</strong>
            <span className="max-w-[42%] text-right text-xs text-muted-foreground [overflow-wrap:anywhere]">{ch.complete?(ch.winner?ch.winner+" won":"Draw"):i===story.next?"Next "+part.one:ch.flexible?"Play whenever":"Scheduled"}</span>
            <span aria-hidden="true" className="text-lg group-open:rotate-45">+</span>
          </summary>
          <div className="space-y-3 pb-4">
            <p className="text-xs text-muted-foreground">{ch.flexible ? (ch.complete ? "Completed" : "No date needed") : <EventLocalWhen startsAt={ch.startsAt}/>}{ch.durationSeconds && " · "+Math.floor(ch.durationSeconds/60)+"m "+(ch.durationSeconds%60)+"s played"}</p>
            {ch.briefing && <p data-kind="briefing" className={copy}>{ch.briefing}</p>}
            {ch.mapScore && <p className="text-sm font-semibold tabular-nums [overflow-wrap:anywhere]">Campaign after this {part.one} · {ch.mapScore.map(t=>t.team+" "+t.wins).join(" – ")}</p>}
            {ch.complete && <p className={copy}>{ch.recap}</p>}
            {ch.complete && !sample && story.template.key==="northline-duel" && story.teams.some(t=>t.mine) &&
              <CampaignHighlights id={eventId} index={i}/>}
            {ch.edited && <details className="text-sm"><summary className="cursor-pointer font-medium text-muted-foreground">Original match report</summary><p className={copy}>{ch.generated}</p></details>}
            {!!ch.stats.length && <Scoreboard players={ch.stats} gameSlug={gameSlug} title={story.template.stats}/>}
            {organizer && draft?.index!==i && <button type="button" disabled={!!draft} className={action} onClick={()=>{setNotice("");setDraft({index:i,field,text:ch[field]});}}><Pencil size={14}/>Edit {field}</button>}
            {draft?.index===i && <form className="space-y-2" onSubmit={e=>{e.preventDefault();void save();}}>
              <label className="block text-sm font-semibold">{part.title} {i+1} {draft.field}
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
