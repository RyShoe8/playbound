"use client";
import Link from "next/link";
import { CatalogShelf } from "@/components/catalog/CatalogShelf";
import { CoverImage } from "@/components/CoverImage";
import { campaignPart, savedCampaignLabel, type MissionCard } from "../../../public/library-owned/campaignSamples.mjs";
import { accessChoices, campaignGameList, campaignPicture, campaignReady, countWith, filtersActive, noFilters, partySizes, playStyles, type CampaignFilters, type CampaignRooms, type CampaignShelf } from "../../../public/library-owned/campaignBrowse.mjs";

const params = {game:"game", search:"q", access:"show", players:"players", style:"style"} as const;

/** Filters live in the address, so a filtered list can be shared or reopened. */
export function readFilters(query:{get(name:string):string|null}):CampaignFilters {
  const listed = (choices:[string,string][], value:string|null) => choices.some(([key])=>key===value) ? value! : "";
  const game = query.get(params.game);
  return {
    game: campaignGameList(undefined).some(row=>row.game===game) ? game! : "",
    search: (query.get(params.search) ?? "").slice(0,80),
    access: listed(accessChoices, query.get(params.access)),
    players: listed(partySizes, query.get(params.players)),
    style: listed(playStyles, query.get(params.style)),
    ready: query.get("ready") === "1",
  };
}
export function writeFilters(filters:CampaignFilters) {
  const url = new URL(window.location.href);
  for (const [name,param] of Object.entries(params) as [keyof typeof params,string][]) {
    if (filters[name].trim()) url.searchParams.set(param, filters[name]);
    else url.searchParams.delete(param);
  }
  if (filters.ready) url.searchParams.set("ready","1");
  else url.searchParams.delete("ready");
  window.history.replaceState(null,"",url);
}

export function CampaignArt({card,eager}:{card:MissionCard;eager?:boolean}) {
  const picture = campaignPicture(card);
  return picture ? <img src={picture} alt={"Scene from "+card.title} loading={eager?"eager":"lazy"} decoding="async" data-art={card.key}/>
    : <span className="pb-camp-mural" data-art={card.key}/>;
}

type Saved = {id:string;name:string;total:number;next:number;game:string};
export function SavedCampaigns({items}:{items:Saved[]}) {
  const rows = [...items].sort((a,b)=>Number(a.next>=a.total)-Number(b.next>=b.total));
  return <section className="pb-camp-saved" aria-label="Your campaigns">
    <CatalogShelf label="saved campaigns" trackClassName="pb-camp-resume" heading={<h2>Pick up where you left off</h2>}>
    {rows.map(row=><Link key={row.id} href={"/events/"+row.id} aria-label={savedCampaignLabel(row)}>
      <strong>{row.name}</strong>
      <span className="pb-camp-track" aria-hidden="true">{Array.from({length:row.total},(_,i)=><i key={i} data-done={i<row.next||undefined}/>)}</span>
      <span>{row.next>=row.total?"Finished · View results":`Continue to ${campaignPart(row.game).title} ${row.next+1} of ${row.total}`}</span>
    </Link>)}</CatalogShelf>
  </section>;
}

export function CampaignFilterBar({filters,change,shelf,rooms,cards,covers,found}:{
  filters:CampaignFilters;change:(next:Partial<CampaignFilters>)=>void;shelf?:CampaignShelf;rooms?:CampaignRooms;
  cards:readonly MissionCard[];covers?:Record<string,string>;found:number;
}) {
  const count = (next:Partial<CampaignFilters>) => countWith(next,filters,shelf,rooms,cards);
  // "Your library" is noise for a guest, as is a choice that every campaign fits.
  const shown = accessChoices.filter(([access]) => {
    const total = countWith({access},noFilters,shelf,rooms,cards);
    return !access || (total > 0 && total < cards.length);
  });
  const choice = (name:"access"|"players"|"style",label:string,choices:[string,string][],counted=false) =>
    <div className="pb-camp-choice" role="group" aria-label={label}><span aria-hidden="true">{label}</span>
      {choices.map(([value,text])=>{
        const total=count({[name]:value});
        const on=filters[name]===value;
        return <button type="button" key={value} aria-pressed={on} disabled={!total&&!on} onClick={()=>change({[name]:value})}>{text}{counted&&<small>{total}</small>}</button>;
      })}
    </div>;
  return <div className="pb-camp-filters" role="search" aria-label="Filter campaigns">
    <CatalogShelf label="campaign games" groupLabel="Game" trackClassName="pb-camp-games" heading={<strong>Games</strong>} hideHeadingWhenFit>
      <button type="button" aria-pressed={!filters.game} onClick={()=>change({game:""})}><strong>All games</strong><small>{count({game:""})}</small></button>
      {campaignGameList(shelf,cards).map(({slug,game})=>{
        const total=count({game});
        const on=filters.game===game;
        return <button type="button" key={slug} aria-pressed={on} disabled={!total&&!on} onClick={()=>change({game:on?"":game})}>
          {covers?.[slug]&&<span className="pb-camp-cover" aria-hidden="true"><CoverImage src={covers[slug]} alt={game+" cover"} sizes="48px"/></span>}
          <strong>{game}</strong><small>{total}</small></button>;
      })}
    </CatalogShelf>
    <div className="pb-camp-row">
      <input type="search" aria-label="Search campaigns" placeholder="Find a campaign" value={filters.search} onChange={e=>change({search:e.target.value})}/>
      {choice("access","Show",shown,true)}
      {choice("players","Players",partySizes)}
      {choice("style","Style",playStyles)}
      {cards.some(card=>campaignReady(card,rooms))&&<button type="button" className="pb-camp-ready" aria-pressed={filters.ready} onClick={()=>change({ready:!filters.ready})}>Open to start now</button>}
      <p aria-live="polite">{found} {found===1?"campaign":"campaigns"}{filtersActive(filters)&&<button type="button" onClick={()=>change(noFilters)}>Clear filters</button>}</p>
    </div>
  </div>;
}
