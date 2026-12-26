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

type Resume = {
  slug: string; title: string; editionName: string; editionSlug: string | null;
  cover: string; tagline?: string; platforms?: string[];
};

export function HomeFeature({ games, resume, children }: {
  games: HomeCardGame[]; resume: Resume[]; children: ReactNode;
}) {
  const [selected, setSelected] = useState("");
  const [opening, setOpening] = useState(false);
  const {device} = useCompatibilityFilter();
  const recent = resume.filter(game => isGameCompatible(game, device.type));
  const current = recent.find(game => game.slug === selected) ?? recent[0];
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
        {current.cover && <span aria-hidden className="resume-cover" style={{backgroundImage:"url("+JSON.stringify(current.cover)+")"}} />}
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
    <nav className="home-links" aria-label="Quick links">
      <Link href="/deals">Game deals</Link><a href="#this-week">This week</a><Link href="/library">Full library</Link>
    </nav>
    {recent.length > 1 && <div className="home-recent" role="group" aria-label="Recently played games">
      {recent.map(game => <button key={game.slug} type="button" aria-pressed={game === current}
        onClick={()=>setSelected(game.slug)} title={game.editionName || game.title}>
        <span style={game.cover ? {backgroundImage:"url("+JSON.stringify(game.cover)+")"} : undefined}/>
        <strong>{game.editionName || game.title}</strong>
      </button>)}
    </div>}
  </>;
}
