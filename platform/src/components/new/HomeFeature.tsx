"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Play } from "@/components/icons";
import type { HomeCardGame } from "@/lib/discoverListing";
import { launcherPlayUrl } from "@/lib/launcher";
import { openPlayboundDeepLink } from "@/lib/openPlayboundDeepLink";
import { useCompatibilityFilter } from "@/hooks/useCompatibilityFilter";
import { isGameCompatible } from "@/lib/compatibility/compatibility";
import { NewHomeFeature } from "./NewHomeCatalog";
import { cardInfo } from "@/components/catalog/CardInfo";
import { CatalogShelf } from "@/components/catalog/CatalogShelf";

type Resume = {
  slug: string; title: string; editionName: string; editionSlug: string | null;
  cover: string; wide?:string[]; tagline?: string; platforms?: string[];
};

function ResumeArtwork({game}:{game:Resume}) {
  const sources=[...new Set([...(game.wide || []),game.cover].filter(Boolean))];
  const [index,advance]=useState(0);
  if(!sources[index]) return null;
  return <span aria-hidden className="resume-cover">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={sources[index]} alt={(game.editionName || game.title)+" cover art"} decoding="async" referrerPolicy="no-referrer"
      style={{width:"100%",height:"100%",objectFit:"cover",objectPosition:"right center"}}
      onLoad={({currentTarget:img})=>{img.style.objectFit=img.naturalWidth<1.25*img.naturalHeight ? "contain":"cover";}}
      onError={()=>advance(i=>i+1)} />
  </span>;
}

export function HomeFeature({ games, resume, children }: {
  games: HomeCardGame[]; resume: Resume[]; children: ReactNode;
}) {
  const [selected, setSelected] = useState("");
  const [opening, setOpening] = useState(false);
  const {device} = useCompatibilityFilter();
  const recent = resume.filter(game => isGameCompatible(game, device.type));
  const current = recent.find(game => game.slug+"/"+game.editionSlug === selected) ?? recent[0];
  const href = current && "/games/" + current.slug + (current.editionSlug ? "/editions/" + current.editionSlug : "");
  function play(game: Resume) {
    setOpening(true);
    openPlayboundDeepLink(launcherPlayUrl(game.slug, game.editionSlug), {
      autoDownload: false,
      onResult: () => setOpening(false),
    });
  }
  return <>
    <div className="home-lead">
      {current ? <section className="new-home-feature" aria-label="Jump right in">
        <ResumeArtwork key={current.slug+"/"+current.editionSlug} game={current}/>
        <div className="new-feature-copy">
          <p className="new-eyebrow">Jump right in</p>
          <h2><Link href={href}>{current.editionName || current.title}</Link></h2>
          <p>{current.editionName ? current.title : current.tagline}</p>
          <div className="new-actions">
            <button type="button" className="new-button primary" onClick={()=>play(current)} disabled={opening}>
              <Play size={17}/>{opening ? "Opening…" : "Play"}
            </button>
            <Link className="new-button" href={href}>Game details</Link>
          </div>
        </div>
      </section> : <NewHomeFeature games={games} />}
      {children}
    </div>
    {recent.length > 1 && <CatalogShelf label="recently played games" trackClassName="home-recent phone-shelf"
      heading={<h2>Recently played</h2>} hideHeadingWhenFit>
      {recent.map(game => <button key={game.slug+"/"+game.editionSlug} type="button" aria-pressed={game === current}
        onClick={()=>setSelected(game.slug+"/"+game.editionSlug)} data-pb-info={cardInfo({ title: game.editionName || game.title, kind: "Recently played",
          parent: game.title, about: game.tagline, platforms: game.platforms })}>
        <span style={game.cover ? {backgroundImage:"url("+JSON.stringify(game.cover)+")"} : undefined}/>
        <strong>{game.editionName || game.title}</strong>
      </button>)}
    </CatalogShelf>}
  </>;
}
