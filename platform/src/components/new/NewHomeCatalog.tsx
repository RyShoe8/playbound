"use client";

import { useLayoutEffect, useRef } from "react";
import { inPreview } from "@/lib/preview";
import { continueWelcome } from "@/lib/welcomeAnimation";
import Link from "next/link";
import type { HomeCardGame } from "@/lib/discoverListing";
import { useFilteredGames } from "@/components/compatibility/useFilteredGames";
import { CatalogShelf } from "@/components/catalog/CatalogShelf";
import { GameCard } from "@/components/GameCard";
import { GameArt } from "@/components/GameArt";

export function NewHomeHeading({username}:{username?:string|null}) {
  const greeting=username ? "Welcome back, "+username : "Good to see you, Commander";
  const heading=useRef<HTMLHeadingElement>(null);
  useLayoutEffect(()=>{if(heading.current)continueWelcome(heading.current)},[]);
  return <header className="new-page-heading"><div><p className="new-eyebrow">YOUR GAMEROOM</p><h1 ref={heading} className="pb-welcome" aria-label={greeting}>{Array.from(greeting,(letter,i)=><span aria-hidden="true" key={i} style={{animationDelay:Math.min(1600,42*i)+"ms"}}>{letter}</span>)}</h1>{!inPreview("navigation") && <p>Great games, Good Company. One place to play.</p>}</div></header>;
}

export function NewHomeFeature({ games }: { games: HomeCardGame[] }) {
  const [game] = useFilteredGames(games);
  if (!game) return <section className="new-panel new-pad"><h2>A game for your kind of evening</h2><p>Adjust Discovery and Compatibility to explore more of the catalog.</p><Link href="/discover" className="new-button">Explore games</Link></section>;
  return <section className="new-home-feature"><GameArt game={game} shape="wide" sizes="(max-width: 800px) 100vw, 70vw" showTitle={false} className="new-feature-art" /><div className="new-feature-copy"><p className="new-eyebrow">Latest release</p><h2>{game.title}</h2><p>{game.tagline}</p><div className="new-actions"><Link href={`/games/${game.slug}`} className="new-button primary">Explore the game</Link><Link href="/discover" className="new-button">Find something else</Link></div></div></section>;
}

export function NewHomeGames({ games, title, counts }: { games: HomeCardGame[]; title: string; counts: Record<string, number> }) {
  const visible = useFilteredGames(games, { limit: 12 });
  if (!visible.length) return null;
  return <section>
    <CatalogShelf label={title} trackClassName="pb-card-grid new-card-grid home-card-row"
      heading={<div className="new-section-heading"><h2>{title}</h2><Link href={title === "Your library" ? "/library" : "/discover"}>See all</Link></div>}>
      {visible.map(game => <GameCard key={game.slug} game={game} playingNow={counts[game.slug] ?? 0} />)}
    </CatalogShelf>
  </section>;
}
