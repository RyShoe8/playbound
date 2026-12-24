"use client";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import type { CampaignPreviewData } from "@/lib/events/campaignPreview";
import { CampaignAchievements } from "../GamingProfile";
import { campaignFacts, campaignPart, missionMap, recapSample } from "../../../public/library-owned/campaignSamples.mjs";
import { MissionOrders } from "./MissionOrders";
import { PlayFirstWhenOpen } from "./CampaignDesk";

export function CampaignPreview({data}: {data:CampaignPreviewData}) {
  const [index, select] = useState(0);
  const [side, switchSide] = useState(0);
  const {data: session} = useSession();
  const {card, chapters, theme} = data;
  const part = campaignPart(card.slug);
  const map = missionMap(card, chapters);
  const sample = recapSample(card);
  const [failed, setFailed] = useState(false);
  const chapter = chapters[index];
  const mission = chapter.sides[side];
  const username = session?.user?.username;
  const recipient = username ? (card.slug === "openra" ? "Commander " + username : username) : mission.recipient;
  return <div className="pb-scenario">
    <div className="scenario-links">
      <Link href="/events?filter=campaign"><ChevronLeft size={16}/> Campaigns</Link>
      {card.slug==="valorant"&&<Link href="/events/riot">Riot account setup <ChevronRight size={16}/></Link>}
      <Link href={"/games/"+card.slug}>View game <ChevronRight size={16}/></Link>
    </div>
    <article data-campaign={theme} className="pb-campaign">
      <header className="pb-briefing" data-mural={mission.art} data-scene={mission.chapter}>
        <div>
          <span>{card.game} · {card.label}</span>
          <h1><small>{card.title} · {part.title} {index+1} of {chapters.length}</small>{mission.title}</h1>
          <p>{card.story}</p>
        </div>
      </header>
      <PlayFirstWhenOpen card={card}/>
      <dl className="pb-campaign-facts">
        {campaignFacts(card).map(([label,text])=><div key={label}><dt>{label}</dt><dd>{text}</dd></div>)}
      </dl>
      <div className="pb-mission-media">
        {map && <figure>
          <figcaption>{part.title} map<span> · {chapter.name}</span></figcaption>
          <nav className="pb-route" data-route={card.key} aria-label={"Select a "+part.one+" on the map"}>
            {map.stops.map(({name,x,y},i) => <button type="button" key={name} style={{left:x+"%",top:y+"%"}}
              aria-label={`${part.title} ${i+1}: ${name}`} aria-pressed={index===i} onClick={()=>select(i)}>
              <b>{i+1}</b><span>{name}</span>
            </button>)}
          </nav>
          <small>{map.caption}</small>
        </figure>}
        <figure>
          <figcaption>Sample recap · {card.sample}</figcaption>
          <video controls playsInline preload="metadata" poster={sample.poster} src={sample.path} aria-label={sample.label+" sample recap"}
            onError={()=>setFailed(true)} onLoadedMetadata={()=>setFailed(false)}/>
          <small role="status">{failed ? <a href={sample.path}>Can’t play here? Open video</a> : sample.note}</small>
        </figure>
      </div>
      <div className="scenario-body">
        <nav aria-label={"Preview a "+part.one} className="scenario-chapters">
          {chapters.map((ch, i) => <button type="button" key={ch.name} aria-pressed={i===index} onClick={()=>select(i)}>
            <span>{String(i+1).padStart(2,"0")}</span>{ch.name}
          </button>)}
        </nav>
        <div className="scenario-roles">
          <h2 aria-live="polite">{chapter.name}</h2>
          {(theme === "signals" || card.slug === "valorant") && <div role="group" aria-label="Squad">
            {chapter.sides.map(({orders:[o]}, i)=><button type="button" key={o.team} aria-pressed={i===side} onClick={()=>switchSide(i)}>{o.team} · {o.role.split(" · ").at(-1)}</button>)}
          </div>}
        </div>
        <MissionOrders key={index+"-"+side} part={part.one} mission={{...mission, recipient}}/>
        <CampaignAchievements badges={data.achievements} preview/>
        <div className="scenario-controls">
          <button type="button" disabled={!index} onClick={()=>select(index-1)}><ChevronLeft size={16}/> Previous</button>
          {index+1<chapters.length
            ? <button type="button" onClick={()=>select(index+1)}>Next {part.one} <ChevronRight size={16}/></button>
            : <Link href="/events?filter=campaign">All campaigns <ChevronRight size={16}/></Link>}
        </div>
      </div>
    </article>
  </div>;
}
