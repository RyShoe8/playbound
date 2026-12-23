"use client";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import type { CampaignPreviewData } from "@/lib/events/campaignPreview";
import { CampaignAchievements } from "../GamingProfile";
import { watchSample } from "../../../public/library-owned/campaignSamples.mjs";
import { MissionOrders } from "./MissionOrders";

export function CampaignPreview({data}: {data:CampaignPreviewData}) {
  const [index, select] = useState(0);
  const [side, switchSide] = useState(0);
  const {data: session} = useSession();
  const {card, chapters, theme} = data;
  const chapter = chapters[index];
  const mission = chapter.sides[side];
  const username = session?.user?.username;
  const recipient = username ? (card.slug === "openra" ? "Commander " + username : username) : mission.recipient;
  return <div className="pb-scenario">
    <div className="scenario-links">
      <Link href="/events?filter=campaign"><ChevronLeft size={16}/> Campaigns</Link>
      <button type="button" className="new-button" onClick={e=>watchSample(card,e.currentTarget)}>Watch sample recap</button>
      <Link href={"/games/"+card.slug}>View game <ChevronRight size={16}/></Link>
    </div>
    <article data-campaign={theme} className="pb-campaign">
      <header className="pb-briefing" data-mural={mission.art} data-scene={mission.chapter}>
        <div>
          <span>{card.game} · {card.label}</span>
          <h1><small>{card.title} · Chapter {index+1} of {chapters.length}</small>{mission.title}</h1>
          <p>{card.story}</p>
        </div>
      </header>
      <div className="scenario-body">
        <nav aria-label="Preview a chapter" className="scenario-chapters">
          {chapters.map((ch, i) => <button type="button" key={ch.name} aria-pressed={i===index} onClick={()=>select(i)}>
            <span>{String(i+1).padStart(2,"0")}</span>{ch.name}
          </button>)}
        </nav>
        <div className="scenario-roles">
          <h2 aria-live="polite">{chapter.name}</h2>
          {theme === "signals" && <div role="group" aria-label="Squad">
            {chapter.sides.map(({orders:[o]}, i)=><button type="button" key={o.team} aria-pressed={i===side} onClick={()=>switchSide(i)}>{o.team} · {o.role.split(" · ").at(-1)}</button>)}
          </div>}
        </div>
        <MissionOrders key={index+"-"+side} mission={{...mission, recipient}}/>
        <CampaignAchievements badges={data.achievements} preview/>
        <div className="scenario-controls">
          <button type="button" disabled={!index} onClick={()=>select(index-1)}><ChevronLeft size={16}/> Previous</button>
          {index+1<chapters.length
            ? <button type="button" onClick={()=>select(index+1)}>Next chapter <ChevronRight size={16}/></button>
            : <Link href="/events?filter=campaign">All campaigns <ChevronRight size={16}/></Link>}
        </div>
      </div>
    </article>
  </div>;
}
