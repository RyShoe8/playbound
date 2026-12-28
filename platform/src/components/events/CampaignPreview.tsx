"use client";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useState,useEffect,useRef } from "react";
import { useRouter } from "next/navigation";
import {isTrial,trialGameLink} from "../../../public/library-owned/campaignTrials.mjs";
import {mountTrial} from "../../../public/library-owned/campaignScorecard.mjs";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import type { CampaignPreviewData } from "@/lib/events/campaignPreview";
import { CampaignAchievements } from "../GamingProfile";
import { campaignFacts, campaignPart, missionMap, recapSample } from "../../../public/library-owned/campaignSamples.mjs";
import { MissionOrders } from "./MissionOrders";
import { PlayFirstWhenOpen } from "./CampaignDesk";

function Playtest({data,select}:{data:CampaignPreviewData;select:(i:number)=>void}){
  const host=useRef<HTMLElement>(null);
  const router=useRouter();
  useEffect(()=>{
    if(host.current)return mountTrial(host.current,data.card,data.chapters,async body=>{
      const res=await fetch("/api/campaigns",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      return res.json();
    },id=>router.push("/party/"+id),select);
  },[data,router,select]);
  return <section ref={host} className="pb-trial" aria-live="polite">Loading your party…</section>;
}

function ExampleBoard({title,board}:{title:string;board:CampaignPreviewData["stats"]["total"]}) {
  return <div className="pb-example-board">
    <div><h3>{title}</h3><strong>{board.headline}</strong></div>
    <div className="pb-example-scroll" tabIndex={0} role="region" aria-label={title}>
      <table aria-label={title}>
        <thead><tr>{board.columns.map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{board.rows.map(([name,...cells])=><tr key={name}>
          <th scope="row">{name}</th>{cells.map((cell,i)=><td key={board.columns[i+1]}>{cell}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
  </div>;
}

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
      <Link href={trialGameLink(card)}>{card.edition && card.edition!=="official"?"View edition":"View game"} <ChevronRight size={16}/></Link>
    </div>
    <article data-campaign={theme} className="pb-campaign">
      <header className="pb-briefing" data-mural={mission.art} data-scene={mission.chapter}>
        <div>
          <span>{card.game} · {card.label}</span>
          <h1><small>{card.title} · {part.title} {index+1} of {chapters.length}</small>{mission.title}</h1>
          <p>{card.story}</p>
        </div>
      </header>
      {isTrial(card) && (session?.user ? <Playtest data={data} select={select}/> :
        <div className="pb-trial"><Link href={"/login?callbackUrl="+encodeURIComponent("/events/campaigns/"+card.key)}>Sign in to playtest with your party</Link></div>)}
      {(!card.previewOnly || card.collection) && <PlayFirstWhenOpen card={card}/>}
      <dl className="pb-campaign-facts">
        {campaignFacts(card).map(([label,text])=><div key={label}><dt>{label}</dt><dd>{text}</dd></div>)}
      </dl>
      <div className="pb-mission-media">
        {map && <figure>
          <figcaption>{part.title} map<span> · {chapter.name}</span></figcaption>
          <nav className="pb-route" data-route={card.key} data-collection={card.collection} aria-label={"Select a "+part.one+" on the map"}>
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
          <small role="status">{failed ? <a href={sample.path}>Can’t play here? Open video</a> : sample.note}
            {card.collection==="freedoom"&&<> · <a href="/library-owned/freedoom-COPYING.txt">License</a></>}</small>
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
          {(chapter.sides[0].orders[0].team !== chapter.sides[1].orders[0].team && card.players?.[1] !== 2) && <div role="group" aria-label="Squad">
            {chapter.sides.map(({orders:[o]}, i)=><button type="button" key={o.team} aria-pressed={i===side} onClick={()=>switchSide(i)}>{o.team} · {o.role.split(" · ").at(-1)}</button>)}
          </div>}
        </div>
        <MissionOrders key={index+"-"+side} part={part.one} mission={{...mission, recipient}}/>
        <section className="pb-example-stats" aria-label="Example stats">
          <h2>Example stats</h2>
          <p>Sample results for all {chapters.length} {part.many}. Choose a {part.one} to compare it with the full campaign.</p>
          <div className="pb-example-picks" role="group" aria-label="Show example results">
            {chapters.map((ch,i)=><button type="button" key={ch.name} aria-pressed={index===i} onClick={()=>select(i)}>{i+1}. {ch.name}</button>)}
          </div>
          <div className="pb-example-pair">
            <ExampleBoard title={chapter.name} board={data.stats.missions[index]}/>
            <ExampleBoard title="Campaign totals" board={data.stats.total}/>
          </div>
        </section>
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
